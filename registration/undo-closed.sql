set local lock_timeout='2s';
do $$ begin
 if not exists(select from pg_constraint where conname='signup_preparation_only' and conrelid='kinto_signup.config'::regclass and convalidated)
 or not exists(select from kinto_signup.config where mode='off' and epoch=0)
 or exists(select from kinto_signup.requests) or exists(select from kinto_signup.verified)
 then raise exception 'EXPECTED_EMPTY_LOCKED_PREPARATION'; end if;
end $$;
do $$ begin if exists(select from kinto_signup.guard_log) then raise exception 'AUDIT_PRESENT'; end if; end $$;
drop function public.kinto_signup_admin(text,jsonb);
drop function public.kinto_signup_step(text,jsonb);
drop table kinto_signup.guard_log;
alter table kinto_signup.verified drop column contact_email,drop column age_group,drop column gender;
alter table kinto_signup.config drop column manual_pause,drop column emergency_until;
alter table kinto_signup.requests drop column challenge_hash,drop column emergency,drop column timed_pause;
create function public.kinto_signup_step(op text,p jsonb)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
 select case when op='status' then jsonb_build_object('enabled',false,'mode',mode)
 else '{}'::jsonb end from kinto_signup.config where singleton
$$;
revoke all on function public.kinto_signup_step(text,jsonb) from public,anon,authenticated;
grant execute on function public.kinto_signup_step(text,jsonb) to service_role;
