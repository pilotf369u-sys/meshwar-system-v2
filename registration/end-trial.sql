set local lock_timeout='2s';
update kinto_signup.config set mode='off',allowed='{}',epoch=epoch+1;
alter table kinto_signup.config drop constraint signup_test_only,drop column trial_end,add constraint signup_preparation_only check(mode='off');
create or replace function public.kinto_signup_step(op text, p jsonb)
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
