-- Restore the prior scanner without changing business data. Historical snapshot deltas might be sent after restoring.
BEGIN;
UPDATE private.kinto_ios_event_control_v5 SET active=false WHERE singleton;
SELECT cron.alter_job(job_id:=(SELECT jobid FROM cron.job WHERE jobname='kinto-ios-push-global-v4'),command:=(SELECT previous_cron FROM private.kinto_ios_event_control_v5 WHERE singleton));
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
end;$function$
;
DROP TRIGGER IF EXISTS kinto_ios_event_v5 ON public.orders;
DROP TRIGGER IF EXISTS kinto_ios_event_v5 ON public.product_reviews;
DROP TRIGGER IF EXISTS kinto_ios_event_v5 ON public.order_store_segments;
DROP TRIGGER IF EXISTS kinto_ios_event_v5 ON private.employee_tasks_v1;
DROP TRIGGER IF EXISTS kinto_ios_event_v5 ON public.messages;
DROP TRIGGER IF EXISTS kinto_ios_event_v5 ON public.kinto_customer_admin_notice_recipients;
DROP TRIGGER IF EXISTS kinto_ios_event_v5 ON public.kinto_admin_notification_recipients;
DROP TRIGGER IF EXISTS kinto_ios_event_v5 ON private.price_watch_v1;
DROP TRIGGER IF EXISTS kinto_ios_event_v5 ON public.local_products;
DROP TRIGGER IF EXISTS kinto_ios_event_v5 ON private.kinto_ios_deletion_requests_v1;
DROP FUNCTION private.kinto_ios_retry_tick_v5();
DROP FUNCTION private.kinto_ios_event_relay_v5();
DROP FUNCTION private.kinto_ios_queue_event_v5(text,text[],text,boolean);
DROP FUNCTION private.kinto_ios_wake_event_v5();
DROP TABLE private.kinto_ios_event_control_v5;
COMMIT;
