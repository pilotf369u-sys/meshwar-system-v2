-- Review only. Adds a shared budget and atomic OTP admission for the four G16 Edge endpoints.
begin;
create table public.kinto_g16_edge_budgets_v1 (
 scope text not null,
 subject text not null,
 window_start timestamptz not null,
 hits integer not null check (hits > 0),
 primary key (scope, subject)
);
alter table public.kinto_g16_edge_budgets_v1 enable row level security;
revoke all on public.kinto_g16_edge_budgets_v1 from public, anon, authenticated;
create index kinto_g16_image_challenges_admin_created_v1
 on public.kinto_g16_card_image_challenges_v1 (admin_id, created_at desc);

create function public.kinto_g16_take_edge_budget_v1(p_scope text, p_actor text)
 returns boolean language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
 v_now timestamptz := clock_timestamp();
 v_subject text;
 v_limit integer;
 v_admitted boolean;
begin
 if p_scope is null or p_scope not in ('images', 'destination-admin', 'destination-customer') then
  return false;
 end if;
 if p_actor is not null and (length(p_actor) not between 1 and 128 or btrim(p_actor) <> p_actor or p_actor ~ '[[:cntrl:]]') then
  return false;
 end if;
 -- Global envelopes cover authentication attempts. Stable verified actors share
 -- a separate allowance per endpoint, independent of sessions and replicas.
 v_subject := case when p_actor is null then 'global' else 'actor:' || p_actor end;
 v_limit := case
  when p_actor is null and p_scope = 'images' then 180
  when p_actor is null then 600
  when p_scope = 'images' then 30
  else 60
 end;
 insert into public.kinto_g16_edge_budgets_v1 as budget(scope,subject,window_start,hits)
 values(p_scope,v_subject,v_now,1)
 on conflict(scope,subject) do update
 set window_start = case when budget.window_start <= v_now - interval '1 minute' then v_now else budget.window_start end,
     hits = case when budget.window_start <= v_now - interval '1 minute' then 1 else budget.hits + 1 end
 where budget.window_start <= v_now - interval '1 minute' or budget.hits < v_limit
 returning true into v_admitted;
 return coalesce(v_admitted,false);
end $$;

create function public.kinto_g16_reserve_image_otp_v1(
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
revoke all on function public.kinto_g16_take_edge_budget_v1(text,text) from public, anon, authenticated;
revoke all on function public.kinto_g16_reserve_image_otp_v1(text,uuid,text) from public, anon, authenticated;
grant execute on function public.kinto_g16_take_edge_budget_v1(text,text) to service_role;
grant execute on function public.kinto_g16_reserve_image_otp_v1(text,uuid,text) to service_role;
commit;
