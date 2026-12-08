-- Review only. Apply after the existing G16 destination SQL with both G16
-- customer-transfer Edge functions stopped. Leave the legacy image stack intact.
begin;

-- Start empty. Old approvals refer to shared legacy images and must be renewed.
-- Reviewed keys and digests remain in the existing history table.
create table public.kinto_g16_destination_image_pointers_v1 (
 method_id uuid primary key,
 image_object_key text not null,
 check (image_object_key ~ ('^g16-customer-transfer/'||method_id::text||'/[a-f0-9]{32}[.]webp$')),
 foreign key (method_id,image_object_key)
  references public.kinto_g16_destination_reviewed_images_v1(method_id,image_object_key)
);
alter table public.kinto_g16_destination_image_pointers_v1 enable row level security;
revoke all on public.kinto_g16_destination_image_pointers_v1 from public,anon,authenticated,service_role;

create or replace function private.kinto_g16_destination_candidates_v1()
returns table(method_id uuid,label text,recipient_name text,account_reference text,image_object_key text,fingerprint text,image_sha256 text)
language sql stable security invoker set search_path=pg_catalog,pg_temp set timezone='UTC' as $$
 select m.id,m.label,m.recipient_name,m.account_reference,a.image_object_key,
 encode(sha256(convert_to(jsonb_build_array(to_jsonb(m),a.image_object_key,r.sha256)::text,'UTF8')),'hex'),r.sha256
 from public.kinto_payment_methods_g16 m join public.kinto_g16_destination_image_pointers_v1 a on a.method_id=m.id
 join public.kinto_g16_destination_reviewed_images_v1 r on r.method_id=m.id and r.image_object_key=a.image_object_key
 where m.method_type='manual' and m.is_enabled and m.destination_verified_at is not null
  and a.image_object_key ~ ('^g16-customer-transfer/'||m.id::text||'/[a-f0-9]{32}[.]webp$')
  and length(btrim(m.recipient_name)) between 1 and 100
  and length(btrim(m.account_reference)) between 1 and 150
  and m.recipient_name !~ '[[:cntrl:]]' and m.account_reference !~ '[[:cntrl:]]'
  and exists(select 1 from storage.buckets b where b.id='kinto-g16-card-images-v1'
   and b.public=false and b.file_size_limit<=204800 and b.allowed_mime_types=array['image/webp'])
  and exists(select 1 from storage.objects o where o.bucket_id='kinto-g16-card-images-v1' and o.name=a.image_object_key)
$$;

create or replace function public.kinto_g16_destination_activate_v1(p_session_token text,p_challenge_id uuid,p_code_hash text)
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
 perform 1 from public.kinto_payment_methods_g16 where id=ch.method_id for share;
 select * into card from private.kinto_g16_destination_candidates_v1() c where c.method_id=ch.method_id;
 if not found or card.fingerprint is distinct from ch.fingerprint then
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

create function public.kinto_g16_customer_image_commit_v3(
 p_session_token text,p_challenge_id uuid,p_method_id uuid,p_code_hash text,p_image_object_key text,p_sha256 text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare actor text; ch public.kinto_g16_destination_challenges_v1%rowtype;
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
 perform pg_advisory_xact_lock(hashtextextended('kinto-g16-destination-active',0));
 perform 1 from public.kinto_payment_methods_g16
 where id=p_method_id and method_type='manual' and is_enabled and destination_verified_at is not null
 for share;
 if not found then return jsonb_build_object('ok',false,'error','CARD_NOT_APPROVED');end if;
 if ch.expires_at<=clock_timestamp() then return jsonb_build_object('ok',false,'error','CHALLENGE_INVALID');end if;
 if p_image_object_key is null then return jsonb_build_object('ok',true);end if;
 if p_sha256 is null or p_sha256 !~ '^[a-f0-9]{64}$'
  or p_image_object_key !~ ('^g16-customer-transfer/'||p_method_id::text||'/[a-f0-9]{32}[.]webp$')
 then return jsonb_build_object('ok',false,'error','IMAGE_INVALID');end if;
 if not exists(select 1 from storage.buckets b join storage.objects o on o.bucket_id=b.id
  where b.id='kinto-g16-card-images-v1' and b.public=false
   and b.file_size_limit<=204800 and b.allowed_mime_types=array['image/webp']
   and o.name=p_image_object_key)
 then return jsonb_build_object('ok',false,'error','IMAGE_NOT_UPLOADED');end if;
 insert into public.kinto_g16_destination_reviewed_images_v1(method_id,image_object_key,sha256)
 values(p_method_id,p_image_object_key,p_sha256);
 insert into public.kinto_g16_destination_image_pointers_v1(method_id,image_object_key)
 values(p_method_id,p_image_object_key)
 on conflict(method_id) do update set image_object_key=excluded.image_object_key;
 update public.kinto_g16_destination_challenges_v1 set used_at=clock_timestamp() where id=ch.id;
 return jsonb_build_object('ok',true);
end $$;

create function public.kinto_g16_customer_image_preview_v1(p_session_token text,p_method_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare image_path text;
begin
 perform private.require_admin_session_v147(p_session_token);
 select c.image_object_key into image_path
 from private.kinto_g16_destination_candidates_v1() c where c.method_id=p_method_id;
 return jsonb_build_object('image_object_key',image_path);
end $$;

revoke all on function public.kinto_g16_customer_image_preview_v1(text,uuid),
 public.kinto_g16_customer_image_commit_v3(text,uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.kinto_g16_customer_image_preview_v1(text,uuid),
 public.kinto_g16_customer_image_commit_v3(text,uuid,uuid,text,text,text) to service_role;

-- Reject writes from the previous Edge image implementation.
create or replace function public.kinto_g16_customer_image_commit_v2(
 p_session_token text,p_challenge_id uuid,p_method_id uuid,p_code_hash text,p_image_object_key text,p_sha256 text)
returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $$
 select jsonb_build_object('ok',false,'error','ISOLATED_IMAGE_CONTRACT_REQUIRED');
$$;
commit;
