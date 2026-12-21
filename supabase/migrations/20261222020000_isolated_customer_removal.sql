set local lock_timeout='2s';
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

create function public.admin_remove_customer_v1(p_admin_session_token text,p_customer uuid,p_confirm boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.customers%rowtype; k text:=p_customer::text;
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

 if exists(select from public.kinto_deals_v1_redemptions where customer_id=p_customer)
 or exists(select from private.kinto_deals_v1_checkout_requests_g5d where customer_id=p_customer)
 then return jsonb_build_object('ok',false,'error','LINKED_DEAL'); end if;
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
 if p_confirm is not true then
 return jsonb_build_object('ok',true,'preview',true,
 'orders',(select count(*) from public.orders where customer_id=k)+(select count(*) from private.kinto_world_orders_v1 where customer_id=p_customer),
 'reviews',(select count(*) from public.product_reviews where customer_id=p_customer),
 'messages',(select count(*) from public.messages where customer_id=p_customer));
 end if;
 insert into private.customer_media_cleanup_v1
 select p_customer,i.storage_path from public.product_review_images i join public.product_reviews r on r.id=i.review_id
 where r.customer_id=p_customer and storage_path not like 'database://%';
 delete from public.product_reviews where customer_id=p_customer;
 delete from public.customer_portal_sessions where customer_id=p_customer;
 delete from public.customer_favorite_items where customer_id=p_customer;
 delete from public.kinto_customer_admin_notice_recipients where customer_id=k;
 delete from private.customer_password_change_attempts_v1 where customer_id=p_customer;
 delete from public.customers where id=p_customer;
 if not found then raise exception 'DELETE_FAILED'; end if;
 return jsonb_build_object('ok',true);
end $$;
revoke all on function public.admin_remove_customer_v1(text,uuid,boolean),public.admin_customer_media_retry_v1(text) from public;
grant execute on function public.admin_remove_customer_v1(text,uuid,boolean),public.admin_customer_media_retry_v1(text) to anon,authenticated;

create function private.verify_customer_media_v1() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='completed' and exists(select from private.customer_media_cleanup_v1 m where m.customer_id=old.customer_id)
 then raise exception 'MEDIA_CLEANUP_REQUIRED'; end if;
 return new;
end $$;
revoke all on function private.verify_customer_media_v1() from public,anon,authenticated;
create trigger verify_customer_media before update of status on private.kinto_ios_deletion_requests_v1
 for each row execute function private.verify_customer_media_v1();
