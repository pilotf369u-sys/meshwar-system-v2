-- Review only. Adds a shared budget and atomic OTP admission for the isolated customer destination endpoints.
begin;
create table public.kinto_g16_customer_edge_budgets_v1 (
 scope text not null,
 subject text not null,
 window_start timestamptz not null,
 hits integer not null check (hits > 0),
 primary key (scope, subject)
);
alter table public.kinto_g16_customer_edge_budgets_v1 enable row level security;
revoke all on public.kinto_g16_customer_edge_budgets_v1 from public, anon, authenticated;
create function public.kinto_g16_customer_take_budget_v1(p_scope text, p_actor text)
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
 insert into public.kinto_g16_customer_edge_budgets_v1 as budget(scope,subject,window_start,hits)
 values(p_scope,v_subject,v_now,1)
 on conflict(scope,subject) do update
 set window_start = case when budget.window_start <= v_now - interval '1 minute' then v_now else budget.window_start end,
     hits = case when budget.window_start <= v_now - interval '1 minute' then 1 else budget.hits + 1 end
 where budget.window_start <= v_now - interval '1 minute' or budget.hits < v_limit
 returning true into v_admitted;
 return coalesce(v_admitted,false);
end $$;

revoke all on function public.kinto_g16_customer_take_budget_v1(text,text) from public,anon,authenticated;
grant execute on function public.kinto_g16_customer_take_budget_v1(text,text) to service_role;
commit;
