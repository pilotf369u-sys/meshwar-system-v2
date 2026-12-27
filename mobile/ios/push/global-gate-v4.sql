-- KINTO iOS server-only global push gate. Default OFF; no business-data changes.
create table private.kinto_ios_push_control_v4 (
 singleton boolean primary key default true check(singleton),
 mode text not null default 'off' check(mode in ('off','pilot','global'))
);
alter table private.kinto_ios_push_control_v4 enable row level security;
revoke all on private.kinto_ios_push_control_v4 from public, anon, authenticated, service_role;
insert into private.kinto_ios_push_control_v4(singleton,mode) values(true,'off');
create function private.kinto_ios_push_allowed_v4(d private.kinto_ios_devices_v3) returns boolean
language sql stable set search_path='' as $gate$
 select coalesce(d.environment='production'
 and d.detach_hash_v4 is not null and d.detach_registered_at_v4=d.registered_at
 and exists(select 1 from private.kinto_ios_push_control_v4 c where c.singleton and
  (c.mode='global' or (c.mode='pilot' and exists(select 1 from private.kinto_ios_rollout_v3 r where r.owner_role=d.owner_role and r.owner_id=d.owner_id)))),false)
$gate$;
revoke all on function private.kinto_ios_push_allowed_v4(private.kinto_ios_devices_v3) from public,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.kinto_ios_authorize_v3(p_id uuid, p_lease uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select exists(select 1 from private.kinto_ios_outbox_v3 q
 join private.kinto_ios_devices_v3 a using(environment,device_token)
 where q.id=p_id and q.lease=p_lease and q.available_at>now()
 and q.created_at>now()-interval '15 minutes'
 and q.registered_at=a.registered_at and q.owner_role=a.owner_role
 and a.environment='production' and private.kinto_ios_push_allowed_v4(a) and private.kinto_ios_session_live_v3(a))
$function$;
CREATE OR REPLACE FUNCTION public.kinto_ios_claim_v3()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare d private.kinto_ios_devices_v3; old jsonb; fresh jsonb; delta text; jobs jsonb;
begin
 if not exists(select 1 from private.kinto_ios_push_control_v4 where singleton and mode <> 'off') then return '[]'::jsonb;end if;
 if not pg_try_advisory_xact_lock(763211403) then return '[]'::jsonb;end if;
 delete from private.kinto_ios_outbox_v3 q where q.created_at<now()-interval '15 minutes'
   or q.attempts>=4 or not exists(select 1 from private.kinto_ios_devices_v3 a where a.environment=q.environment and a.device_token=q.device_token and a.registered_at=q.registered_at);
 for d in select a.* from private.kinto_ios_devices_v3 a left join private.kinto_ios_scan_v3 s using(environment,device_token)
  where a.environment='production' and private.kinto_ios_push_allowed_v4(a)
  and (s.scanned_at is null or s.scanned_at<now()-interval '60 seconds' or s.registered_at<>a.registered_at)
  order by s.scanned_at nulls first limit 25 for update of a skip locked
 loop
  old:=null;select s.snapshot into old from private.kinto_ios_scan_v3 s where s.environment=d.environment and s.device_token=d.device_token and s.registered_at=d.registered_at;
  fresh:=private.kinto_ios_snapshot_v3(d);
  if fresh is null then
   delete from private.kinto_ios_devices_v3 a where a.environment=d.environment and a.device_token=d.device_token;
   continue;
  end if;
  if old is not null then
   for delta in select distinct split_part(x.key,':',1) from jsonb_each(fresh) x where old->x.key is distinct from x.value
   loop
    insert into private.kinto_ios_outbox_v3(environment,device_token,registered_at,owner_role,section)
     values(d.environment,d.device_token,d.registered_at,d.owner_role,delta);
   end loop;
  end if;
  insert into private.kinto_ios_scan_v3(environment,device_token,registered_at,snapshot,scanned_at)
   values(d.environment,d.device_token,d.registered_at,fresh,now())
   on conflict(environment,device_token) do update set registered_at=excluded.registered_at,snapshot=excluded.snapshot,scanned_at=excluded.scanned_at;
 end loop;
 with due as (
  select q.id from private.kinto_ios_outbox_v3 q join private.kinto_ios_devices_v3 a using(environment,device_token)
  where q.available_at<=now() and q.registered_at=a.registered_at and q.owner_role=a.owner_role and private.kinto_ios_session_live_v3(a)
  and a.environment='production' and private.kinto_ios_push_allowed_v4(a)
  order by q.created_at limit 25 for update of q skip locked
 ), leased as (
  update private.kinto_ios_outbox_v3 q set lease=gen_random_uuid(),available_at=now()+interval '2 minutes',attempts=q.attempts+1
  from due where q.id=due.id returning q.*
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'lease',l.lease,'role',l.owner_role,'section',l.section,'environment',l.environment,'deviceToken',l.device_token,'offers',a.offers)),'[]'::jsonb) into jobs
 from leased l join private.kinto_ios_devices_v3 a using(environment,device_token);
 return jobs;
end;$function$;
