begin;
do $$ begin
 if exists(select from kinto_signup.requests) or exists(select from kinto_signup.verified)
 or not exists(select from kinto_signup.config where mode='off' and epoch=0)
 or to_regprocedure('public.kinto_signup_admin(text,jsonb)') is not null then
 raise exception 'NOT_EMPTY_PREPARATION';
 end if;
end $$;
drop function public.kinto_signup_step(text,jsonb);
drop function kinto_signup.canonical(text);
drop table kinto_signup.verified, kinto_signup.requests, kinto_signup.config;
drop schema kinto_signup;
commit;
