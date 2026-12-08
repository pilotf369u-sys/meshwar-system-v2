-- Review only. Disable the new endpoints before running.
begin;
create or replace function public.kinto_g16_reserve_image_otp_v1(
 p_admin_session_token text, p_method_id uuid, p_code_hash text)
 returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
 v_admin text;
 v_now timestamptz;
 v_challenge uuid;
begin
 v_admin := private.require_admin_session_v147(p_admin_session_token);
 if nullif(btrim(v_admin),'') is null then
  return jsonb_build_object('ok',false,'error','ADMIN_DENIED');
 end if;
 if p_method_id is null or p_code_hash is null or p_code_hash !~ '^[a-f0-9]{64}$' then
  return jsonb_build_object('ok',false,'error','INVALID_CHALLENGE_INPUT');
 end if;
 if not exists(select 1 from public.kinto_payment_methods_g16
  where id=p_method_id and method_type='manual' and is_enabled and destination_verified_at is not null) then
  return jsonb_build_object('ok',false,'error','METHOD_NOT_APPROVED');
 end if;
 perform pg_advisory_xact_lock(hashtextextended('kinto-g16-image-otp:' || v_admin,0));
 v_now := clock_timestamp();
 if exists(select 1 from public.kinto_g16_card_image_challenges_v1
  where admin_id=v_admin and created_at > v_now - interval '15 minutes'
  order by created_at desc offset 2 limit 1) then
  return jsonb_build_object('ok',false,'error','OTP_RATE_LIMIT');
 end if;
 insert into public.kinto_g16_card_image_challenges_v1(admin_id,method_id,code_hash,created_at,expires_at)
 values(v_admin,p_method_id,p_code_hash,v_now,v_now + interval '10 minutes')
 returning id into v_challenge;
 return jsonb_build_object('ok',true,'challenge_id',v_challenge);
end $$;
drop function public.kinto_g16_destination_read_v1(text);
drop function public.kinto_g16_destination_activate_v1(text,uuid,text);
drop function public.kinto_g16_destination_issue_v1(text,uuid,text);
drop function public.kinto_g16_destination_admin_list_v1(text);
drop function private.kinto_g16_destination_candidates_v1();
drop table public.kinto_g16_destination_active_v1,public.kinto_g16_destination_challenges_v1,public.kinto_g16_destination_audit_v1;
commit;
