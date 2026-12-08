-- Review only. Requires the previously reviewed private image schema and image guards.
begin;
do $$
declare legacy_commit oid:=to_regprocedure('public.kinto_g16_card_asset_commit_v1(text,uuid,text,uuid,text)');
begin
 if to_regclass('public.kinto_g16_customer_edge_budgets_v1') is null or legacy_commit is null
  or to_regprocedure('public.kinto_g16_card_image_code_valid_v1(text,uuid,text,uuid)') is null
  or to_regprocedure('private.require_admin_session_v147(text)') is null
  or to_regprocedure('private.require_customer_review_session(text)') is null
  or not has_function_privilege('service_role',legacy_commit,'execute')
  or has_function_privilege('anon',legacy_commit,'execute')
  or has_function_privilege('authenticated',legacy_commit,'execute')
  or not coalesce((select relrowsecurity from pg_class where oid=to_regclass('public.kinto_g16_card_assets_v1')),false)
  or not coalesce((select relrowsecurity from pg_class where oid=to_regclass('public.kinto_g16_card_image_challenges_v1')),false)
 then raise exception 'G16_DESTINATION_LEGACY_CONTRACT_MISMATCH';end if;
end $$;

create table public.kinto_g16_destination_challenges_v1 (
 id uuid primary key default gen_random_uuid(), admin_id text not null, method_id uuid not null,
 purpose text not null check(purpose in ('image','destination')), fingerprint text, code_hash text, expires_at timestamptz not null,
 created_at timestamptz not null default now(), attempts integer not null default 0 check(attempts between 0 and 5),
 used_at timestamptz
);
create index kinto_g16_destination_otp_admin_time_v1 on public.kinto_g16_destination_challenges_v1(admin_id,created_at desc);
create table public.kinto_g16_destination_reviewed_images_v1 (
 method_id uuid not null, image_object_key text not null, sha256 text not null,
 primary key(method_id,image_object_key)
);
alter table public.kinto_g16_destination_reviewed_images_v1 enable row level security;
revoke all on public.kinto_g16_destination_reviewed_images_v1 from public,anon,authenticated,service_role;
create table public.kinto_g16_destination_active_v1 (
 singleton boolean primary key check(singleton), method_id uuid not null, fingerprint text not null,
 revision uuid not null
);
create table public.kinto_g16_destination_audit_v1 (
 revision uuid primary key, admin_id text not null, previous_method_id uuid, method_id uuid not null,
 image_object_key text not null, activated_at timestamptz not null default now()
);
alter table public.kinto_g16_destination_challenges_v1 enable row level security;
alter table public.kinto_g16_destination_active_v1 enable row level security;
alter table public.kinto_g16_destination_audit_v1 enable row level security;
revoke all on public.kinto_g16_destination_challenges_v1,public.kinto_g16_destination_active_v1,public.kinto_g16_destination_audit_v1 from public,anon,authenticated,service_role;

create function private.kinto_g16_destination_candidates_v1()
returns table(method_id uuid,label text,recipient_name text,account_reference text,image_object_key text,fingerprint text,image_sha256 text)
language sql stable security invoker set search_path=pg_catalog,pg_temp as $$
 select m.id,m.label,m.recipient_name,m.account_reference,a.image_object_key,
 encode(sha256(convert_to(jsonb_build_array(m.id,m.label,m.provider,m.recipient_name,m.account_reference,
  extract(epoch from m.destination_verified_at),extract(epoch from m.updated_at),a.image_object_key,extract(epoch from a.updated_at),r.sha256)::text,'UTF8')),'hex'),r.sha256
 from public.kinto_payment_methods_g16 m join public.kinto_g16_card_assets_v1 a on a.method_id=m.id
 join public.kinto_g16_destination_reviewed_images_v1 r on r.method_id=m.id and r.image_object_key=a.image_object_key
 where m.method_type='manual' and m.is_enabled and m.destination_verified_at is not null
  and a.image_object_key ~ ('^g16-cards/'||m.id::text||'/[a-f0-9]{32}[.]webp$')
  and length(btrim(m.recipient_name)) between 1 and 100
  and length(btrim(m.account_reference)) between 1 and 150
  and m.recipient_name !~ '[[:cntrl:]]' and m.account_reference !~ '[[:cntrl:]]'
  and exists(select 1 from storage.buckets b where b.id='kinto-g16-card-images-v1'
   and b.public=false and b.file_size_limit<=204800 and b.allowed_mime_types=array['image/webp'])
  and exists(select 1 from storage.objects o where o.bucket_id='kinto-g16-card-images-v1' and o.name=a.image_object_key)
$$;

create function public.kinto_g16_destination_admin_list_v1(p_session_token text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
 perform private.require_admin_session_v147(p_session_token);
 return jsonb_build_object('ok',true,'cards',coalesce((
   select jsonb_agg(jsonb_build_object('id',m.id,'label',m.label,'recipient_name',m.recipient_name,
    'account_reference',m.account_reference,'method_type',m.method_type,'is_enabled',m.is_enabled,
    'destination_verified_at',m.destination_verified_at,'image_ready',c.method_id is not null,
    'active',a.method_id is not null) order by m.label,m.id)
   from public.kinto_payment_methods_g16 m left join private.kinto_g16_destination_candidates_v1() c on c.method_id=m.id
   left join public.kinto_g16_destination_active_v1 a on a.method_id=c.method_id and a.fingerprint=c.fingerprint
   where m.method_type='manual' and m.is_enabled and m.destination_verified_at is not null),'[]'::jsonb));
end $$;

create function public.kinto_g16_destination_activate_v1(p_session_token text,p_challenge_id uuid,p_code_hash text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare actor text; ch public.kinto_g16_destination_challenges_v1%rowtype; card record; old_id uuid; rev uuid:=gen_random_uuid();
begin
 actor:=private.require_admin_session_v147(p_session_token);
 select * into ch from public.kinto_g16_destination_challenges_v1 where id=p_challenge_id for update;
 if not found or ch.purpose<>'destination' or ch.code_hash is null or ch.admin_id<>actor or ch.used_at is not null or ch.attempts>=5 or ch.expires_at<=clock_timestamp() then
  return jsonb_build_object('ok',false,'error','CHALLENGE_INVALID');end if;
 if p_code_hash is distinct from ch.code_hash then
  update public.kinto_g16_destination_challenges_v1 set attempts=attempts+1 where id=ch.id;
  return jsonb_build_object('ok',false,'error','OTP_INVALID');
 end if;
 perform pg_advisory_xact_lock(hashtextextended('kinto-g16-destination-active',0));
 perform 1 from public.kinto_payment_methods_g16 where id=ch.method_id for update;
 perform 1 from public.kinto_g16_card_assets_v1 where method_id=ch.method_id for update;
 select * into card from private.kinto_g16_destination_candidates_v1() c where c.method_id=ch.method_id;
 if not found or card.fingerprint<>ch.fingerprint then
  return jsonb_build_object('ok',false,'error','CARD_CHANGED');end if;
 if ch.expires_at<=clock_timestamp() then return jsonb_build_object('ok',false,'error','CHALLENGE_INVALID');end if;
 select method_id into old_id from public.kinto_g16_destination_active_v1 where singleton;
 insert into public.kinto_g16_destination_active_v1(singleton,method_id,fingerprint,revision)
 values(true,ch.method_id,ch.fingerprint,rev)
 on conflict(singleton) do update set method_id=excluded.method_id,fingerprint=excluded.fingerprint,revision=excluded.revision;
 insert into public.kinto_g16_destination_audit_v1 values(rev,actor,old_id,ch.method_id,card.image_object_key,clock_timestamp());
 update public.kinto_g16_destination_challenges_v1 set used_at=clock_timestamp() where id=ch.id;
 return jsonb_build_object('ok',true);
end $$;

create function public.kinto_g16_destination_read_v1(p_session_token text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare actor uuid; payload jsonb;
begin
 actor:=private.require_customer_review_session(p_session_token);
 if not exists(select 1 from public.customers where id=actor) then raise exception 'CUSTOMER_DENIED';end if;
 select jsonb_build_object('revision',a.revision,'recipient_name',c.recipient_name,'account_reference',c.account_reference,
  'image_object_key',c.image_object_key,'image_sha256',c.image_sha256) into payload
 from public.kinto_g16_destination_active_v1 a join private.kinto_g16_destination_candidates_v1() c
 on c.method_id=a.method_id and c.fingerprint=a.fingerprint;
 return jsonb_build_object('ok',true,'customer_id',actor,'destination',payload);
end $$;

revoke all on function private.kinto_g16_destination_candidates_v1() from public,anon,authenticated,service_role;
revoke all on function public.kinto_g16_destination_admin_list_v1(text),public.kinto_g16_destination_activate_v1(text,uuid,text),public.kinto_g16_destination_read_v1(text) from public,anon,authenticated;
grant execute on function public.kinto_g16_destination_admin_list_v1(text),public.kinto_g16_destination_activate_v1(text,uuid,text),public.kinto_g16_destination_read_v1(text) to service_role;

-- The pre-existing image reserve, preflight and commit RPCs are never replaced.
-- Both new purposes share one pending/armed reservation window. Historical
-- reservations from the old image route are counted without editing them.
create function public.kinto_g16_customer_otp_reserve_v2(p_session_token text,p_method_id uuid,p_purpose text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare actor text; stamp timestamptz; pin text; challenge uuid;
begin
 actor:=private.require_admin_session_v147(p_session_token);
 if p_purpose is null or p_purpose not in ('image','destination') then return jsonb_build_object('ok',false);end if;
 perform pg_advisory_xact_lock(hashtextextended('kinto-g16-image-otp:'||actor,0));
 stamp:=clock_timestamp();
 if (select count(*) from (
  select 1 from public.kinto_g16_destination_challenges_v1 where admin_id=actor and created_at>stamp-interval '15 minutes'
  union all select 1 from public.kinto_g16_card_image_challenges_v1 where admin_id=actor and created_at>stamp-interval '15 minutes'
 ) recent)>=3 then return jsonb_build_object('ok',false,'error','OTP_RATE_LIMIT');end if;
 if p_purpose='destination' then
  select c.fingerprint into pin from private.kinto_g16_destination_candidates_v1() c where c.method_id=p_method_id;
  if pin is null then return jsonb_build_object('ok',false,'error','CARD_NOT_APPROVED');end if;
 elsif not exists(select 1 from public.kinto_payment_methods_g16
  where id=p_method_id and method_type='manual' and is_enabled and destination_verified_at is not null) then
  return jsonb_build_object('ok',false,'error','CARD_NOT_APPROVED');
 end if;
 insert into public.kinto_g16_destination_challenges_v1(admin_id,method_id,purpose,fingerprint,created_at,expires_at)
 values(actor,p_method_id,p_purpose,pin,stamp,stamp+interval '10 minutes') returning id into challenge;
 return jsonb_build_object('ok',true,'challenge_id',challenge);
end $$;

create function public.kinto_g16_customer_otp_finalize_v2(p_session_token text,p_challenge_id uuid,p_code_hash text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare actor text;
begin
 actor:=private.require_admin_session_v147(p_session_token);
 if p_code_hash is null then
  delete from public.kinto_g16_destination_challenges_v1 where id=p_challenge_id and admin_id=actor and code_hash is null;
 elsif p_code_hash ~ '^[a-f0-9]{64}$' then
  update public.kinto_g16_destination_challenges_v1 set code_hash=p_code_hash,expires_at=clock_timestamp()+interval '10 minutes'
  where id=p_challenge_id and admin_id=actor and code_hash is null and expires_at>clock_timestamp();
 end if;
 return jsonb_build_object('ok',found);
end $$;

create function public.kinto_g16_customer_image_commit_v2(
 p_session_token text,p_challenge_id uuid,p_method_id uuid,p_code_hash text,p_image_object_key text,p_sha256 text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare actor text; ch public.kinto_g16_destination_challenges_v1%rowtype; bridge uuid; result jsonb;
begin
 actor:=private.require_admin_session_v147(p_session_token);
 select * into ch from public.kinto_g16_destination_challenges_v1 where id=p_challenge_id for update;
 if not found or ch.purpose<>'image' or ch.code_hash is null or ch.admin_id<>actor or ch.method_id is distinct from p_method_id
  or ch.used_at is not null or ch.attempts>=5 or ch.expires_at<=clock_timestamp() then
  return jsonb_build_object('ok',false,'error','CHALLENGE_INVALID');end if;
 if ch.code_hash is distinct from p_code_hash then
  update public.kinto_g16_destination_challenges_v1 set attempts=attempts+1 where id=ch.id;
  return jsonb_build_object('ok',false,'error','OTP_INVALID');
 end if;
 if p_image_object_key is null then return jsonb_build_object('ok',true);end if;
 if p_sha256 is null or p_sha256 !~ '^[a-f0-9]{64}$' then return jsonb_build_object('ok',false,'error','IMAGE_INVALID');end if;
 perform pg_advisory_xact_lock(hashtextextended('kinto-g16-destination-active',0));
 perform 1 from public.kinto_payment_methods_g16 where id=p_method_id for update;
 perform 1 from public.kinto_g16_card_assets_v1 where method_id=p_method_id for update;
 if ch.expires_at<=clock_timestamp() then return jsonb_build_object('ok',false,'error','CHALLENGE_INVALID');end if;
 -- Private transaction-local bridge reuses the real v2 commit contract.
 insert into public.kinto_g16_card_image_challenges_v1(admin_id,method_id,code_hash,expires_at)
 values(actor,p_method_id,p_code_hash,ch.expires_at) returning id into bridge;
 result:=public.kinto_g16_card_asset_commit_v1(p_session_token,bridge,p_code_hash,p_method_id,p_image_object_key);
 delete from public.kinto_g16_card_image_challenges_v1 where id=bridge;
 if result->>'ok' is distinct from 'true' then return result;end if;
 insert into public.kinto_g16_destination_reviewed_images_v1 values(p_method_id,p_image_object_key,p_sha256);
 update public.kinto_g16_destination_challenges_v1 set used_at=clock_timestamp() where id=ch.id;
 return jsonb_build_object('ok',true);
end $$;

revoke all on function public.kinto_g16_customer_otp_reserve_v2(text,uuid,text),public.kinto_g16_customer_otp_finalize_v2(text,uuid,text),public.kinto_g16_customer_image_commit_v2(text,uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.kinto_g16_customer_otp_reserve_v2(text,uuid,text),public.kinto_g16_customer_otp_finalize_v2(text,uuid,text),public.kinto_g16_customer_image_commit_v2(text,uuid,uuid,text,text,text) to service_role;
commit;
