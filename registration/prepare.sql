create schema kinto_signup;
revoke all on schema kinto_signup from public,anon,authenticated;

create table kinto_signup.config(
 singleton boolean primary key default true check(singleton),
 mode text not null default 'off' constraint signup_preparation_only check(mode='off'),
 cap int not null default 30 check(cap between 1 and 10000),
 allowed text[] not null default '{}', epoch bigint not null default 0);
insert into kinto_signup.config default values;
create table kinto_signup.requests(
 id uuid primary key default gen_random_uuid(), phone text not null, ip text not null, device text not null,
 epoch bigint not null, ts timestamptz default now(), tries int not null default 0,
 status text not null default 'sending');
create index signup_time on kinto_signup.requests(ts);
create table kinto_signup.verified(customer uuid primary key, created_at timestamptz default now());

create function kinto_signup.canonical(p text) returns text language sql immutable strict as $$
 with t as (select regexp_replace(translate(p,'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789'),'[^0-9]','','g') d)
 select case when d ~ '^(00964|964|0)?7[0-9]{9}$' then '964'||right(d,10)
 else regexp_replace(d,'^00','') end from t
$$;
alter table kinto_signup.config enable row level security;
alter table kinto_signup.requests enable row level security;
alter table kinto_signup.verified enable row level security;
revoke all on function kinto_signup.canonical(text) from public,anon,authenticated;
revoke all on all tables in schema kinto_signup from public,anon,authenticated;
create function public.kinto_signup_step(op text,p jsonb)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
 select case when op='status' then jsonb_build_object('enabled',false,'mode',mode)
 else '{}'::jsonb end from kinto_signup.config where singleton
$$;
revoke all on function public.kinto_signup_step(text,jsonb) from public,anon,authenticated;
grant execute on function public.kinto_signup_step(text,jsonb) to service_role;
