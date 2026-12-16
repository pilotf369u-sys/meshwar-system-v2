-- Review and apply manually only. Not an automatic migration.
begin;
set local lock_timeout='2s';
create schema kinto_signup;
revoke all on schema kinto_signup from public,anon,authenticated;
alter default privileges in schema kinto_signup revoke all on tables from public,anon,authenticated;
create table kinto_signup.config(
 singleton boolean primary key default true check(singleton),
 mode text not null default 'off' check(mode in ('off','test','open')),
 cap int not null default 30 check(cap between 1 and 10000),
 allowed text[] not null default '{}', epoch bigint not null default 0);
insert into kinto_signup.config default values;
create table kinto_signup.requests(
 id uuid primary key default gen_random_uuid(), phone text not null, ip text not null, device text not null,
 epoch bigint not null, ts timestamptz default now(), tries int not null default 0,
 status text not null default 'sending');
create index signup_time on kinto_signup.requests(ts);
create table kinto_signup.verified(customer uuid primary key references public.customers(id) on delete cascade, created_at timestamptz default now());

create function kinto_signup.canonical(p text) returns text language sql immutable strict as $$
 with t as (select regexp_replace(translate(p,'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789'),'[^0-9]','','g') d)
 select case when d ~ '^(00964|964|0)?7[0-9]{9}$' then '964'||right(d,10)
 else regexp_replace(d,'^00','') end from t
$$;
-- Stop on existing conflicts; never rewrite records.
create unique index signup_iq_unique on public.customers(kinto_signup.canonical(phone))
 where kinto_signup.canonical(phone) ~ '^9647[0-9]{9}$';
create unique index signup_code_unique on public.customers(lower(trim(code))) where nullif(trim(code),'') is not null;

-- Only new MW-C registrations participate. Existing customers and edits are untouched.
create function kinto_signup.allocate_code() returns trigger
language plpgsql security definer set search_path=pg_catalog,kinto_signup as $$
declare candidate numeric;
begin
 perform pg_advisory_xact_lock(412906, 105);
 if new.code = 'MW-C-AUTO' or exists(
  select from public.customers where lower(trim(code))=lower(trim(new.code))
 ) then
  select greatest(1000,max(substring(upper(trim(code)) from '^MW-C([0-9]+)$')::numeric))+1
  into candidate from public.customers;
  new.code:='MW-C'||candidate::text;
 end if;
 return new;
end $$;
revoke all on function kinto_signup.allocate_code() from public,anon,authenticated;
create trigger kinto_new_customer_code before insert on public.customers
 for each row when (new.code = 'MW-C-AUTO' or new.code ~* '^MW-C[0-9]+$')
 execute function kinto_signup.allocate_code();

revoke all on all tables in schema kinto_signup from public,anon,authenticated;
alter table kinto_signup.verified add column contact_email text,
 add column age_group text check(age_group in ('under18','18-24','25-34','35-44','45-54','55+')),
 add column gender text check(gender in ('male','female','unspecified'));
alter table kinto_signup.config add column emergency_until timestamptz, add column manual_pause boolean not null default false;
alter table kinto_signup.requests add column timed_pause boolean not null default false, add column emergency boolean not null default false;
create table kinto_signup.guard_log(ts timestamptz default clock_timestamp(),actor text,active_until timestamptz,manual_pause boolean not null);
alter table kinto_signup.guard_log enable row level security;
revoke all on kinto_signup.guard_log from public,anon,authenticated;
create function public.kinto_signup_admin(token text, settings jsonb default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,kinto_signup as $$
declare a jsonb; c config; result jsonb;
begin
 a:=public.admin_session_identity_v147(token);
 if (a->>'ok') is distinct from 'true' or coalesce(lower(trim(a->'admin'->>'role')),'') not in ('admin','أدمن','ادمن') then raise exception 'ADMIN_REQUIRED'; end if;
 if settings?'visible' then
  if jsonb_array_length(settings->'visible')>500 then raise exception 'PAGE_SIZE'; end if;
  return jsonb_build_object('manual_pause',(select manual_pause from config),'verified',(select coalesce(jsonb_agg(customer),'[]') from verified
   where customer in (select value::uuid from jsonb_array_elements_text(settings->'visible'))));
 end if;
 if settings is not null then
  select * into strict c from config for update;
  if settings?'pause' then
   if coalesce(settings->>'pause','') not in ('true','false','manual')
    or (c.mode='off' and settings->>'pause'<>'false')
    or (c.manual_pause and settings->>'pause'='true') then raise exception 'INVALID_MODE'; end if;
   update config set manual_pause=(settings->>'pause'='manual'),emergency_until=case when settings->>'pause'='true' then clock_timestamp()+interval '15 minutes' end,epoch=epoch+1 returning * into c;
  else
  update config set emergency_until=null,mode=settings->>'mode',cap=coalesce((settings->>'cap')::int,cap),
   allowed=case when settings?'allowed' then array(select jsonb_array_elements_text(settings->'allowed')) else allowed end,epoch=epoch+1 returning * into c;
  if exists(select 1 from unnest(c.allowed) p where p !~ '^9647[0-9]{9}$') then raise exception 'INVALID_TEST_PHONE'; end if;
  end if;
  insert into guard_log(actor,active_until,manual_pause) values(coalesce(a->'admin'->>'id',a->'admin'->>'role'),c.emergency_until,c.manual_pause);
 else select * into c from config; end if;
 select to_jsonb(c)||jsonb_build_object('used',count(*),'completed',count(*) filter(where status='created'),
 'paused',coalesce(c.emergency_until>clock_timestamp(),false),
 'events',(select jsonb_agg(t) from (select ts,status,tries from requests order by ts desc limit 15)t))
 into result from requests where ts>=date_trunc('day',now(),'Asia/Baghdad');
 return result;
end $$;

alter table kinto_signup.requests add column challenge_hash text;
create unique index signup_single_challenge on kinto_signup.requests(challenge_hash);
create function public.kinto_signup_step(op text, p jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,kinto_signup as $$
declare c config; r requests; ph text:=p->>'phone'; uid uuid;
begin
 if op='status' then return (select jsonb_build_object('enabled',mode<>'off','emergency',manual_pause or coalesce(emergency_until>clock_timestamp(),false)) from config); end if;
 select * into strict c from config for update;
 if c.mode='off' or ph is null or ph !~ '^9647[0-9]{9}$' or (c.mode='test' and not(ph=any(c.allowed))) then return '{}'::jsonb; end if;
 if op='start' then
  if p->>'emergency'='true' then
   if (not c.manual_pause and (c.emergency_until is null or c.emergency_until<=clock_timestamp()
    or (select count(*) from requests where timed_pause and ts>now()-interval '24 hours')>=5))
    or (select count(*) from requests where emergency and (device=p->>'device' or ip=p->>'ip') and ts>now()-interval '15 min')>=2
    then return '{}'::jsonb; end if;
  elsif coalesce(p->>'challenge_hash','') !~ '^[a-f0-9]{64}$' then return '{}'::jsonb; end if;
  delete from requests where ts<now()-interval '7 days';
  if (select count(*) from requests where ts>=date_trunc('day',now(),'Asia/Baghdad'))>=c.cap
   or exists(select 1 from requests where phone=ph and ts>now()-interval '60 seconds')
   or (select count(*) from requests where phone=ph and ts>now()-interval '15 min')>=3
   or (select count(*) from requests where phone=ph and ts>now()-interval '24 hours')>=6
   or (select count(*) from requests where (ip=p->>'ip' or device=p->>'device') and ts>now()-interval '15 min')>=10
   then return '{}'::jsonb; end if;

  insert into requests(phone,ip,device,epoch,challenge_hash,emergency,timed_pause) values(ph,p->>'ip',p->>'device',c.epoch,p->>'challenge_hash',coalesce(p->>'emergency'='true',false),not c.manual_pause and coalesce(p->>'emergency'='true',false))
   on conflict (challenge_hash) do nothing returning * into r;
  if not found then return '{}'::jsonb; end if;
  update requests set status='expired' where phone=ph and id<>r.id and status in ('sending','sent','checking');
  if exists(select from public.customers where canonical(phone)=ph) then
   update requests set status='blocked' where id=r.id; return '{}'::jsonb;
  end if;
  return jsonb_build_object('id',r.id);
 end if;
 select * into r from requests where id=(p->>'id')::uuid and phone=ph and epoch=c.epoch and (not emergency or c.manual_pause or c.emergency_until>clock_timestamp()) and device=p->>'device' and ts>clock_timestamp()-interval '5 minutes' for update;
 if not found then return '{}'::jsonb; end if;
 if op='sent' and r.status='sending' then update requests set status='sent' where id=r.id;
 elsif op='try' and r.status='sent' and r.tries<5 then update requests set status='checking',tries=tries+1 where id=r.id;
 elsif op='wrong' and r.status='checking' then update requests set status=case when tries>=5 then 'locked' else 'sent' end where id=r.id;
 elsif op='finish' and r.status='checking' then
  if exists(select from public.customers where canonical(phone)=ph) then return '{}'::jsonb; end if;
  insert into public.customers(name,phone,password,code,country,state,address,secondary_phone)
  values(p->>'name','0'||right(ph,10),extensions.crypt(p->>'password',extensions.gen_salt('bf',10)),'MW-C-AUTO',
  p->>'country',nullif(p->>'state',''),p->>'address',nullif(p->>'secondary','')) returning id into uid;
  insert into verified(customer,contact_email,age_group,gender) values(uid,nullif(trim(p->>'email'),''),nullif(p->>'ageGroup',''),nullif(p->>'gender',''));
  update requests set status='created' where id=r.id;
 else return '{}'::jsonb; end if;
 return '{"ok":true}'::jsonb;
end $$;
revoke all on function public.kinto_signup_step(text,jsonb) from public,anon,authenticated;
grant execute on function public.kinto_signup_step(text,jsonb) to service_role;
revoke all on function public.kinto_signup_admin(text,jsonb) from public;
grant execute on function public.kinto_signup_admin(text,jsonb) to anon,authenticated;
CREATE OR REPLACE FUNCTION public.customer_update_profile_session_v1(p_session_token text, p_patch jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
AS $function$
DECLARE customer_id uuid; profile jsonb; field text;
BEGIN
 customer_id:=private.require_customer_review_session(p_session_token);
 IF p_patch IS NULL OR jsonb_typeof(p_patch)<>'object' OR p_patch='{}'::jsonb THEN
  RAISE EXCEPTION 'CUSTOMER_PROFILE_PATCH_REQUIRED' USING ERRCODE='22023';
 END IF;
 FOR field IN SELECT jsonb_object_keys(p_patch) LOOP
  IF field NOT IN ('secondary_phone') THEN
   RAISE EXCEPTION 'CUSTOMER_PROFILE_FIELD_FORBIDDEN: %',field USING ERRCODE='22023';
  END IF;
  IF jsonb_typeof(p_patch->field) NOT IN ('string','null') THEN
   RAISE EXCEPTION 'CUSTOMER_PROFILE_VALUE_INVALID: %',field USING ERRCODE='22023';
  END IF;
  IF length(p_patch->>field)>(CASE WHEN field='address' THEN 4000 WHEN field='state' THEN 200 ELSE 100 END) THEN
   RAISE EXCEPTION 'CUSTOMER_PROFILE_VALUE_TOO_LONG: %',field USING ERRCODE='22023';
  END IF;
 END LOOP;
 UPDATE public.customers c SET
  address=CASE WHEN p_patch?'address' THEN coalesce(btrim(p_patch->>'address'),'') ELSE c.address END,
  state=CASE WHEN p_patch?'state' THEN nullif(btrim(p_patch->>'state'),'') ELSE c.state END,
  secondary_phone=CASE WHEN p_patch?'secondary_phone' THEN nullif(btrim(p_patch->>'secondary_phone'),'') ELSE c.secondary_phone END
 WHERE c.id=customer_id
 RETURNING jsonb_build_object('id',c.id,'address',c.address,'state',c.state,'secondary_phone',c.secondary_phone) INTO profile;
 IF profile IS NULL THEN RAISE EXCEPTION 'CUSTOMER_SESSION_INVALID'; END IF;
 RETURN jsonb_build_object('ok',true,'profile',profile);
END $function$
;
commit;
