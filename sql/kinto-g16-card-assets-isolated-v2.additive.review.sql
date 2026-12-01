-- KINTO G16: private card image storage, additive and isolated.
-- DOES NOT ALTER orders, invoices, checkout, payments, stock, or pre-existing G16 payment methods.
-- Approval gate: review + CI + explicit production migration authorization.
begin;
create table if not exists public.kinto_g16_card_assets_v1 (
 method_id uuid primary key references public.kinto_payment_methods_g16(id) on delete cascade,
 image_object_key text not null check (image_object_key ~ '^g16-cards/[a-f0-9-]{36}/[a-f0-9]{32}[.]webp$'),
 updated_at timestamptz not null default now(),
 verified_by text not null
);
create table if not exists public.kinto_g16_card_image_challenges_v1 (
 id uuid primary key default gen_random_uuid(),
 admin_id text not null,
 method_id uuid not null references public.kinto_payment_methods_g16(id),
 make_default boolean not null default false,
 code_hash text not null,
 expires_at timestamptz not null,
 attempts smallint not null default 0 check (attempts between 0 and 5),
 consumed_at timestamptz,
 created_at timestamptz not null default now()
);
alter table public.kinto_g16_card_assets_v1 enable row level security;
alter table public.kinto_g16_card_image_challenges_v1 enable row level security;
revoke all on table public.kinto_g16_card_assets_v1 from public,anon,authenticated;
revoke all on table public.kinto_g16_card_image_challenges_v1 from public,anon,authenticated;
-- Bucket remains PRIVATE. No anonymous, public or authenticated storage policies.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values ('kinto-g16-card-images-v1','kinto-g16-card-images-v1',false,204800,array['image/webp'])
 on conflict(id) do nothing;
do $$
begin
 if not exists(select 1 from storage.buckets where id='kinto-g16-card-images-v1'
  and public=false and file_size_limit<=204800
  and allowed_mime_types @> array['image/webp']::text[]) then
  raise exception 'G16_IMAGE_BUCKET_NOT_PRIVATE_OR_NOT_LIMITED';
 end if;
end $$;
-- All RPCs are SERVICE_ROLE ONLY. Browser never receives direct grants.
create or replace function public.kinto_g16_employee_card_catalogue_v1(p_employee_session_token text)
 returns jsonb language plpgsql security definer set search_path=public,private,pg_temp as $$
declare v_identity jsonb; v_permissions jsonb; v_cards jsonb;
begin
 v_identity:=public.employee_session_identity_v143(p_employee_session_token);
 if coalesce(v_identity->>'ok','false')<>'true'
 or lower(btrim(coalesce(v_identity->'employee'->>'role',''))) not in ('employee','موظف')
 then return jsonb_build_object('ok',false,'error','EMPLOYEE_DENIED'); end if;
 v_permissions:=v_identity->'employee'->'permissions';
 if jsonb_typeof(v_permissions)='string' then
  begin v_permissions:=(v_identity->'employee'->>'permissions')::jsonb;
  exception when others then return jsonb_build_object('ok',false,'error','ORDER_PERMISSION_DENIED'); end;
 end if;
 if v_permissions is not null and v_permissions<>'null'::jsonb and
 (jsonb_typeof(v_permissions)<>'object'
  or v_permissions->>'orders'='false' or v_permissions->>'manage_orders'='false')
 then return jsonb_build_object('ok',false,'error','ORDER_PERMISSION_DENIED'); end if;
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',m.id,'label',m.label,'provider',m.provider,
   'recipient_name',m.recipient_name,'account_reference',m.account_reference,
   'instructions',m.instructions,'image_object_key',a.image_object_key,
   'image_available',(a.image_object_key is not null),'is_default',false
 ) order by m.created_at),'[]'::jsonb) into v_cards
 from public.kinto_payment_methods_g16 m
 left join public.kinto_g16_card_assets_v1 a on a.method_id=m.id
 where m.method_type='manual' and m.is_enabled=true and m.destination_verified_at is not null
 and nullif(btrim(coalesce(m.recipient_name,'')),'') is not null
 and nullif(btrim(coalesce(m.account_reference,'')),'') is not null;
 return jsonb_build_object('ok',true,'cards',v_cards);
end $$;

-- Preflight checks OTP before any image is uploaded. Failed codes count towards lockout.
create or replace function public.kinto_g16_card_image_code_valid_v1(
 p_admin_session_token text,p_challenge_id uuid,p_otp_hash text,p_method_id uuid)
 returns jsonb language plpgsql security definer set search_path=public,private,pg_temp as $$
declare v_admin text;v_challenge public.kinto_g16_card_image_challenges_v1%rowtype;
begin
 v_admin:=private.require_admin_session_v147(p_admin_session_token);
 if nullif(btrim(v_admin),'') is null then return jsonb_build_object('ok',false,'error','ADMIN_DENIED');end if;
 select * into v_challenge from public.kinto_g16_card_image_challenges_v1
 where id=p_challenge_id for update;
 if not found or v_challenge.admin_id<>v_admin or v_challenge.method_id<>p_method_id
 or v_challenge.consumed_at is not null or v_challenge.expires_at<=now()
 or v_challenge.attempts>=5 then
 return jsonb_build_object('ok',false,'error','CHALLENGE_INVALID');end if;
 if v_challenge.code_hash<>p_otp_hash then
  update public.kinto_g16_card_image_challenges_v1 set attempts=attempts+1 where id=p_challenge_id;
  return jsonb_build_object('ok',false,'error','OTP_INVALID');
 end if;
 return jsonb_build_object('ok',true);
end $$;

create or replace function public.kinto_g16_card_asset_commit_v1(
 p_admin_session_token text,p_challenge_id uuid,p_otp_hash text,
 p_method_id uuid,p_image_object_key text)
 returns jsonb language plpgsql security definer set search_path=public,private,pg_temp as $$
declare v_admin text;v_challenge public.kinto_g16_card_image_challenges_v1%rowtype;
begin
 v_admin:=private.require_admin_session_v147(p_admin_session_token);
 if nullif(btrim(v_admin),'') is null then return jsonb_build_object('ok',false,'error','ADMIN_DENIED');end if;
 if p_image_object_key !~ ('^g16-cards/'||p_method_id::text||'/[a-f0-9]{32}[.]webp$')
 then return jsonb_build_object('ok',false,'error','IMAGE_PATH_DENIED');end if;
 select * into v_challenge from public.kinto_g16_card_image_challenges_v1
 where id=p_challenge_id for update;
 if not found or v_challenge.admin_id<>v_admin or v_challenge.method_id<>p_method_id
 or v_challenge.consumed_at is not null or v_challenge.expires_at<=now()
 or v_challenge.attempts>=5 then
 return jsonb_build_object('ok',false,'error','CHALLENGE_INVALID');end if;
 if v_challenge.code_hash<>p_otp_hash then
  update public.kinto_g16_card_image_challenges_v1 set attempts=attempts+1 where id=p_challenge_id;
  return jsonb_build_object('ok',false,'error','OTP_INVALID');
 end if;
 if not exists(select 1 from public.kinto_payment_methods_g16
    where id=p_method_id and method_type='manual' and is_enabled=true
    and destination_verified_at is not null)
 then return jsonb_build_object('ok',false,'error','METHOD_NOT_VERIFIED'); end if;
 if not exists(select 1 from storage.objects
    where bucket_id='kinto-g16-card-images-v1' and name=p_image_object_key)
 then return jsonb_build_object('ok',false,'error','IMAGE_NOT_UPLOADED');end if;
 insert into public.kinto_g16_card_assets_v1(method_id,image_object_key,updated_at,verified_by)
  values(p_method_id,p_image_object_key,now(),v_admin)
 on conflict(method_id) do update set image_object_key=excluded.image_object_key,
  updated_at=excluded.updated_at,verified_by=excluded.verified_by;
 update public.kinto_g16_card_image_challenges_v1 set consumed_at=now() where id=p_challenge_id;
 return jsonb_build_object('ok',true,'method_id',p_method_id);
end $$;
revoke all on function public.kinto_g16_employee_card_catalogue_v1(text) from public,anon,authenticated;
revoke all on function public.kinto_g16_card_image_code_valid_v1(text,uuid,text,uuid) from public,anon,authenticated;
revoke all on function public.kinto_g16_card_asset_commit_v1(text,uuid,text,uuid,text) from public,anon,authenticated;
grant execute on function public.kinto_g16_employee_card_catalogue_v1(text) to service_role;
grant execute on function public.kinto_g16_card_image_code_valid_v1(text,uuid,text,uuid) to service_role;
grant execute on function public.kinto_g16_card_asset_commit_v1(text,uuid,text,uuid,text) to service_role;
commit;
