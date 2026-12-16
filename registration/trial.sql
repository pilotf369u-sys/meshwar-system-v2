set local lock_timeout='2s';
do $$ begin
 if not exists(select from kinto_signup.config where mode='off' and epoch=0 and cardinality(allowed)=0 and not manual_pause and emergency_until is null)
 or exists(select from kinto_signup.requests) or exists(select from kinto_signup.verified)
 then raise exception 'EXPECTED_EMPTY_CLOSED'; end if;
end $$;
alter table kinto_signup.config drop constraint signup_preparation_only,
 add column trial_end timestamptz not null default (clock_timestamp()+interval '48 hours'),
 add constraint signup_test_only check(mode in ('off','test') and not manual_pause and emergency_until is null
 and (mode='off' or (cardinality(allowed)=1 and array_ndims(allowed)=1 and array_lower(allowed,1)=1 and allowed[1] is not null and allowed[1] ~ '^9647[0-9]{9}$')));
create or replace function public.kinto_signup_step(op text, p jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,kinto_signup as $$
declare c config; r requests; ph text:=p->>'phone'; uid uuid;
begin
 if op='status' then return (select jsonb_build_object('enabled',mode='test' and trial_end>clock_timestamp(),'emergency',manual_pause or coalesce(emergency_until>clock_timestamp(),false)) from config); end if;
 select * into strict c from config for update;
 if c.mode<>'test' or c.trial_end<=clock_timestamp() or ph is null or ph !~ '^9647[0-9]{9}$' or (c.mode='test' and not(ph=any(c.allowed))) then return '{}'::jsonb; end if;
 if op='start' then
  if p->>'emergency'='true' or coalesce(p->>'challenge_hash','') !~ '^[a-f0-9]{64}$' then return '{}'::jsonb; end if;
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
  -- Serialize only the final test insert with manual writes.
  lock table public.customers in share row exclusive mode nowait;
  if exists(select from public.customers where canonical(phone)=ph or canonical(secondary_phone)=ph)
    or exists(select from verified) then return '{}'::jsonb; end if;
  insert into public.customers(name,phone,password,code,country,state,address,secondary_phone)
  values(p->>'name','0'||right(ph,10),extensions.crypt(p->>'password',extensions.gen_salt('bf',10)),(select 'MW-C'||(greatest(1000,max(substring(upper(trim(code)) from '^MW-C([0-9]+)$')::numeric))+1)::text from public.customers),
  p->>'country',nullif(p->>'state',''),p->>'address',nullif(p->>'secondary','')) returning id into uid;
  insert into verified(customer,contact_email,age_group,gender) values(uid,nullif(trim(p->>'email'),''),nullif(p->>'ageGroup',''),nullif(p->>'gender',''));
  update requests set status='created' where id=r.id;
  update config set mode='off',allowed='{}',epoch=epoch+1
   where singleton=true and mode='test' and epoch=c.epoch and allowed=array[ph];
  if not found then raise exception 'SIGNUP_TRIAL_CHANGED'; end if;
 else return '{}'::jsonb; end if;
 return '{"ok":true}'::jsonb;
end $$;
