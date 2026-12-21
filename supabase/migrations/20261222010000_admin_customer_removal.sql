set local lock_timeout='2s';
-- Keep active foreign keys and per-customer idempotency. Archive only closed links.
alter table private.kinto_deals_v1_checkout_requests_g5d
 drop constraint kinto_deals_v1_checkout_requests_g5d_pkey,
 add column archive_id uuid,
 add constraint checkout_customer_request_unique unique(customer_id,request_id),
 add column owner_key uuid generated always as (coalesce(customer_id,archive_id)) stored,
 add constraint kinto_checkout_owner_pk primary key(owner_key,request_id);
alter table private.kinto_deals_v1_checkout_requests_g5d alter column customer_id drop not null,
 add constraint checkout_owner check ((archive_id is null) <> (customer_id is null));
alter table public.kinto_deals_v1_redemptions add column archive_id uuid,
 alter column customer_id drop not null,
 add constraint redemption_owner check ((archive_id is null) <> (customer_id is null));

-- Never substitute a different buyer on an order. Only the deletion routine
-- may detach the original link, after validation and while holding the row.
create function private.archive_deal_owner_v1() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' and new.archive_id is null then return new; end if;
 if tg_op='UPDATE' and old.archive_id is null and new.archive_id is not null
 and current_user=pg_get_userbyid((select proowner from pg_proc where oid='public.admin_remove_customer_v1(text,uuid)'::regprocedure))
 and current_setting('kinto.archive_owner',true)=old.customer_id::text||'/'||new.archive_id::text then
   new.customer_id:=null;
   return new;
 end if;
 raise exception 'ARCHIVE_WRITE_DENIED';
end $$;
revoke all on function private.archive_deal_owner_v1() from public,anon,authenticated;
create trigger archive_owner before insert or update of archive_id on public.kinto_deals_v1_redemptions
 for each row execute function private.archive_deal_owner_v1();
create trigger archive_owner before insert or update of archive_id on private.kinto_deals_v1_checkout_requests_g5d
 for each row execute function private.archive_deal_owner_v1();

create table private.customer_media_cleanup_v1(customer_id uuid not null,path text primary key);
revoke all on private.customer_media_cleanup_v1 from public,anon,authenticated;
create function public.admin_customer_media_retry_v1(p_admin_session_token text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare paths jsonb;
begin
 if coalesce(private.require_admin_session_v147(p_admin_session_token),'')='' then raise exception 'INVALID_ADMIN_SESSION'; end if;
 delete from private.customer_media_cleanup_v1 m where not exists
 (select from storage.objects o where o.bucket_id='product-review-images' and o.name=m.path);
 insert into private.product_review_storage_deletions_v150(storage_path,expires_at)
 select path,now()+interval '1 day' from private.customer_media_cleanup_v1
 on conflict(storage_path) do update set expires_at=excluded.expires_at;
 select coalesce(jsonb_agg(path),'[]') into paths from private.customer_media_cleanup_v1;
 return jsonb_build_object('ok',true,'paths',paths);
end $$;

create function public.admin_remove_customer_v1(p_admin_session_token text,p_customer uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.customers%rowtype; k text:=p_customer::text; a uuid:=gen_random_uuid();
begin
 if coalesce(private.require_admin_session_v147(p_admin_session_token),'')='' then raise exception 'INVALID_ADMIN_SESSION'; end if;
 select * into c from public.customers where id=p_customer for update;
 if not found then return jsonb_build_object('ok',false,'error','ACCOUNT_NOT_FOUND'); end if;
 perform 1 from public.orders where customer_id=k for update;
 perform 1 from public.order_store_segments s join public.orders o on o.id=s.order_id where o.customer_id=k for update of s;
 if exists(select from public.orders where (customer_id=k or customer_id=c.code::text or
 (customer_id is null and customer_phone=c.phone and c.phone<>'')) and
 coalesce(status,'') not in ('تم التسليم','ملغي','ملغى','تم الإلغاء'))
 or exists(select from public.order_store_segments s join public.orders o on o.id=s.order_id
 where o.customer_id=k and coalesce(s.store_status,'') not in ('تم التسليم','ملغي','ملغى','تم الإلغاء'))
 or exists(select from private.kinto_world_orders_v1 where customer_id=p_customer and
 coalesce(state,'') not in ('cancelled','delivered')) then
 return jsonb_build_object('ok',false,'error','OPEN_ORDER'); end if;

 if coalesce(c.wallet_balance,0)<>0 or coalesce(c.rewards_count,0)<>0 or coalesce(c.current_cycle_delivered,0)<>0
 or exists(select from jsonb_each(coalesce(c.reward_balances,'{}')) where value <> '0'::jsonb)
 or exists(select from public.kinto_loyalty_wallets where customer_id=k and (progress_points<>0 or fractional_carry<>0))
 or exists(select from public.kinto_loyalty_coupons where customer_id=k and status='active' and (expires_at is null or expires_at>now()))
 or exists(select from private.kinto_payments_p5 where customer_id=k and status not in ('paid','expired','cancelled'))
 or exists(select from private.kinto_payment_attempts_p4 where customer_id=k and status not in ('succeeded','expired','cancelled'))
 or exists(select from private.kinto_payment_campaign_holds_p5 where customer_id=k and status not in ('released','expired'))
 or exists(select from private.kinto_payment_finalize_permits_p5 where customer_id=k)
 or exists(select from public.order_store_segments s join public.orders o on o.id=s.order_id
 where o.customer_id=k and s.vendor_payment_status is distinct from 'paid' and s.store_status='تم التسليم')
 then return jsonb_build_object('ok',false,'error','FINANCIAL_REVIEW'); end if;

 perform 1 from public.kinto_deals_v1_redemptions where customer_id=p_customer for update;
 perform 1 from private.kinto_deals_v1_checkout_requests_g5d where customer_id=p_customer for update;
 if exists(select from public.kinto_deals_v1_redemptions where customer_id=p_customer and state='pending')
 or exists(select from private.kinto_deals_v1_checkout_requests_g5d where customer_id=p_customer and result is null)
 or exists(select from (
 select campaign_id from public.kinto_deals_v1_redemptions where customer_id=p_customer
 union select campaign_id from private.kinto_deals_v1_checkout_requests_g5d where customer_id=p_customer
 ) d left join public.kinto_deals_v1_campaigns x on x.id=d.campaign_id
 where x.ends_at is null or x.ends_at>now())
 then return jsonb_build_object('ok',false,'error','ACTIVE_DEAL'); end if;

 perform 1 from public.product_reviews where customer_id=p_customer for update;
 if exists(select from private.product_review_upload_tickets_v150 where customer_id=p_customer and used_at is null and expires_at>now())
 then return jsonb_build_object('ok',false,'error','UPLOAD_PENDING'); end if;
 if exists(select from public.product_review_images i join public.product_reviews r on r.id=i.review_id
 join public.product_review_images j on j.storage_path=i.storage_path and j.review_id<>i.review_id
 where r.customer_id=p_customer and i.storage_path not like 'database://%')
 then return jsonb_build_object('ok',false,'error','MEDIA_REVIEW'); end if;
 if exists(select from public.product_review_images i join public.product_reviews r on r.id=i.review_id
 where r.customer_id=p_customer and storage_path not like 'database://%'
 and storage_path !~ ('^reviews/'||r.id::text||'/[0-9a-f-]{36}[.](jpg|png|webp)$'))
 then return jsonb_build_object('ok',false,'error','MEDIA_REVIEW'); end if;
 insert into private.customer_media_cleanup_v1
 select p_customer,i.storage_path from public.product_review_images i join public.product_reviews r on r.id=i.review_id
 where r.customer_id=p_customer and storage_path not like 'database://%';
 perform set_config('kinto.archive_owner',k||'/'||a::text,true);
 update public.kinto_deals_v1_redemptions set archive_id=a where customer_id=p_customer;
 update private.kinto_deals_v1_checkout_requests_g5d set archive_id=a where customer_id=p_customer;
 perform set_config('kinto.archive_owner','',true);
 delete from public.product_reviews where customer_id=p_customer;
 delete from public.customer_portal_sessions where customer_id=p_customer;
 delete from public.customer_favorite_items where customer_id=p_customer;
 delete from public.kinto_customer_admin_notice_recipients where customer_id=k;
 delete from private.customer_password_change_attempts_v1 where customer_id=p_customer;
 delete from public.customers where id=p_customer;
 if not found then raise exception 'DELETE_FAILED'; end if;
 return jsonb_build_object('ok',true);
end $$;
revoke all on function public.admin_remove_customer_v1(text,uuid),public.admin_customer_media_retry_v1(text) from public;
grant execute on function public.admin_remove_customer_v1(text,uuid),public.admin_customer_media_retry_v1(text) to anon,authenticated;

-- Old cached admin pages must not skip financial checks or new confirmation.
do $$
declare original text:=pg_get_functiondef('public.admin_delete_account_v307(text,text,text)'::regprocedure);
 guarded text;
begin
 guarded:=regexp_replace(original,'delete from public[.]customers[[:space:]]+where id::text = p_account_id;',
 'return jsonb_build_object(''ok'',false,''error'',''REFRESH_ADMIN_PAGE'');','i');
 if guarded=original then raise exception 'Unexpected legacy definition'; end if;
 execute guarded;
end $$;

create function private.verify_customer_media_v1() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='completed' and exists(select from private.customer_media_cleanup_v1 m where m.customer_id=old.customer_id)
 then raise exception 'MEDIA_CLEANUP_REQUIRED'; end if;
 return new;
end $$;
revoke all on function private.verify_customer_media_v1() from public,anon,authenticated;
create trigger verify_customer_media before update of status on private.kinto_ios_deletion_requests_v1
 for each row execute function private.verify_customer_media_v1();
