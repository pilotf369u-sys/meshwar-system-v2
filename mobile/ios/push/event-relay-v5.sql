
SET LOCAL lock_timeout='3s';
CREATE TABLE private.kinto_ios_event_control_v5 (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 active boolean NOT NULL DEFAULT false,
 previous_cron text NOT NULL,
 anon_key text NOT NULL
);
ALTER TABLE private.kinto_ios_event_control_v5 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.kinto_ios_event_control_v5 FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO private.kinto_ios_event_control_v5(previous_cron,anon_key)
 SELECT command,substring(command from 'Bearer (eyJ[A-Za-z0-9_.-]+)') FROM cron.job WHERE jobname='kinto-ios-push-global-v4';
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM private.kinto_ios_event_control_v5 WHERE anon_key LIKE 'eyJ%') THEN RAISE EXCEPTION 'Previous worker config missing'; END IF; END $$;
CREATE FUNCTION private.kinto_ios_wake_event_v5() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE k text; s text;
BEGIN
 IF current_setting('kinto.ios_wake_v5',true)='1' THEN RETURN; END IF;
 IF NOT EXISTS(SELECT 1 FROM private.kinto_ios_push_control_v4 WHERE singleton AND mode IN ('global','pilot')) THEN RETURN; END IF;
 SELECT anon_key INTO k FROM private.kinto_ios_event_control_v5 WHERE singleton;
 SELECT decrypted_secret INTO s FROM vault.decrypted_secrets WHERE name='kinto_ios_push_worker_v3';
 IF k IS NULL OR s IS NULL THEN RETURN; END IF;
 PERFORM net.http_post(url:='https://hsmmbloouskqdnptiiad.supabase.co/functions/v1/kinto-ios-push-v3',
 headers:=jsonb_build_object('Authorization','Bearer '||k,'apikey',k,'content-type','application/json','x-kinto-push-worker',s),body:='{}'::jsonb,timeout_milliseconds:=30000);
 PERFORM set_config('kinto.ios_wake_v5','1',true);
EXCEPTION WHEN OTHERS THEN RAISE WARNING 'KINTO APNs wake failed: %',SQLSTATE;
END $$;
CREATE FUNCTION private.kinto_ios_queue_event_v5(p_role text,p_ids text[],p_section text,p_offers boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE added integer;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM private.kinto_ios_event_control_v5 WHERE singleton AND active) THEN RETURN; END IF;
 IF NOT (p_role IN ('customer','vendor','employee','admin') AND p_section IN ('orders','admin','prices','stores','messages','alerts')) THEN RETURN; END IF;
 INSERT INTO private.kinto_ios_outbox_v3(environment,device_token,registered_at,owner_role,section)
 SELECT d.environment,d.device_token,d.registered_at,d.owner_role,p_section FROM private.kinto_ios_devices_v3 d
 WHERE d.environment='production' AND d.owner_role=p_role
 AND ((p_role='admin' AND p_ids IS NULL) OR d.owner_id=ANY(p_ids))
 AND (NOT p_offers OR d.offers)
 AND private.kinto_ios_push_allowed_v4(d) AND private.kinto_ios_session_live_v3(d)
 AND NOT EXISTS(SELECT 1 FROM private.kinto_ios_outbox_v3 q WHERE q.environment=d.environment AND q.device_token=d.device_token
 AND q.registered_at=d.registered_at AND q.owner_role=d.owner_role AND q.section=p_section AND q.created_at=now() AND q.lease IS NULL);
 GET DIAGNOSTICS added=ROW_COUNT;
 IF added>0 THEN PERFORM private.kinto_ios_wake_event_v5(); END IF;
END $$;
CREATE FUNCTION private.kinto_ios_event_relay_v5() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE n jsonb; o jsonb; ids text[]; offer_only boolean; changed boolean;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM private.kinto_ios_event_control_v5 WHERE singleton AND active) THEN RETURN NEW; END IF;
 IF NOT EXISTS(SELECT 1 FROM private.kinto_ios_push_control_v4 WHERE singleton AND mode IN ('pilot','global')) THEN RETURN NEW; END IF;
 n:=to_jsonb(NEW); o:=CASE WHEN TG_OP='UPDATE' THEN to_jsonb(OLD) ELSE '{}'::jsonb END;
 CASE TG_ARGV[0]
 WHEN 'customer_order' THEN
 IF TG_OP='INSERT' OR (n->'customer_id',n->'status',n->'total_price',n->'currency') IS DISTINCT FROM (o->'customer_id',o->'status',o->'total_price',o->'currency') THEN
 PERFORM private.kinto_ios_queue_event_v5('customer',ARRAY[n->>'customer_id'],'orders'); END IF;
 WHEN 'review' THEN
 IF n->>'moderation_status' IN ('published','rejected') AND (n->>'moderated_at')::timestamptz>now()-interval '30 days'
 AND (TG_OP='INSERT' OR (n->'customer_id',n->'moderation_status',n->'moderated_at') IS DISTINCT FROM (o->'customer_id',o->'moderation_status',o->'moderated_at')) THEN
 PERFORM private.kinto_ios_queue_event_v5('customer',ARRAY[n->>'customer_id'],'orders'); END IF;
 WHEN 'vendor_order' THEN
 IF TG_OP='INSERT' OR (n->'store_id',n->'store_status',n->'payment_confirmed',n->'vendor_payment_status') IS DISTINCT FROM (o->'store_id',o->'store_status',o->'payment_confirmed',o->'vendor_payment_status') THEN
 PERFORM private.kinto_ios_queue_event_v5('vendor',ARRAY[n->>'store_id'],'orders'); END IF;
 WHEN 'task' THEN
 IF n->>'stage' IN ('reply','payment','customer','paid') THEN
 changed:=TG_OP='INSERT' OR (n->'stage',n->'revision',n->'proof_at') IS DISTINCT FROM (o->'stage',o->'revision',o->'proof_at');
 IF changed OR n->'holder' IS DISTINCT FROM o->'holder' THEN
 PERFORM private.kinto_ios_queue_event_v5('employee',ARRAY[n->>'holder'],'orders'); END IF;
 IF changed THEN PERFORM private.kinto_ios_queue_event_v5('admin',NULL,'orders'); END IF;
 END IF;
 WHEN 'message' THEN
 IF lower(n->>'sender_type')='customer' AND (n->>'read_by_employee')::boolean IS NOT TRUE AND (n->>'created_at')::timestamptz>now()-interval '7 days' THEN
 PERFORM private.kinto_ios_queue_event_v5('employee',ARRAY[n->>'employee_id'],'messages'); END IF;
 WHEN 'customer_notice' THEN
 IF n->>'read_at' IS NULL THEN
 SELECT NOT (a.kind IN ('warning','policy')) INTO offer_only FROM public.kinto_customer_admin_notices a
 WHERE a.id::text=n->>'notice_id' AND a.created_at>now()-interval '30 days' AND a.media_delete_pending_at IS NULL;
 IF FOUND THEN PERFORM private.kinto_ios_queue_event_v5('customer',ARRAY[n->>'customer_id'],'admin',coalesce(offer_only,true)); END IF; END IF;
 WHEN 'vendor_notice' THEN
 IF n->>'read_at' IS NULL AND EXISTS(SELECT 1 FROM public.kinto_admin_notifications a WHERE a.id::text=n->>'notification_id' AND a.created_at>now()-interval '30 days') THEN
 PERFORM private.kinto_ios_queue_event_v5('vendor',ARRAY[n->>'store_id'],'admin'); END IF;
 WHEN 'price' THEN
 IF n->>'alerted_at' IS NOT NULL AND n->'seen_alert' IS DISTINCT FROM n->'alerted_at' AND (TG_OP='INSERT' OR n->'alerted_at' IS DISTINCT FROM o->'alerted_at')
 AND EXISTS(SELECT 1 FROM private.watch_prices_v1 p WHERE p.id=(n->>'product_id')::uuid AND p.store_id=(n->>'store_id')::uuid AND p.price>0) THEN
 PERFORM private.kinto_ios_queue_event_v5('customer',ARRAY[n->>'customer_id'],'prices',true); END IF;
 WHEN 'store' THEN
 IF (n->>'created_at')::timestamptz<=now() THEN
 SELECT array_agg(DISTINCT f.customer_id::text) INTO ids FROM private.store_follow_v1 f
 JOIN public.kinto_local_stores_public_v1 s ON s.id=f.store_id
 JOIN private.kinto_ios_devices_v3 d ON d.owner_id=f.customer_id::text AND d.owner_role='customer' AND d.offers AND d.environment='production'
 WHERE f.store_id=(n->>'store_id')::uuid AND s.status='active' AND s.is_active IS NOT FALSE AND (n->>'created_at')::timestamptz>coalesce(f.seen_at,f.followed_at);
 IF ids IS NOT NULL THEN PERFORM private.kinto_ios_queue_event_v5('customer',ids,'stores',true); END IF; END IF;
 WHEN 'deletion' THEN
 IF n->>'status'='pending' AND (TG_OP='INSERT' OR (n->'status',n->'requested_at') IS DISTINCT FROM (o->'status',o->'requested_at')) THEN
 PERFORM private.kinto_ios_queue_event_v5('admin',NULL,'alerts'); END IF;
 ELSE NULL;
 END CASE;
 RETURN NEW;
EXCEPTION WHEN OTHERS THEN RAISE WARNING 'KINTO APNs relay % failed: %',TG_ARGV[0],SQLSTATE; RETURN NEW;
END $$;
CREATE FUNCTION private.kinto_ios_retry_tick_v5() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE previous text;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM private.kinto_ios_event_control_v5 WHERE singleton AND active) THEN
 SELECT previous_cron INTO previous FROM private.kinto_ios_event_control_v5 WHERE singleton;
 IF previous IS NOT NULL THEN EXECUTE previous; END IF;
 ELSIF EXISTS(SELECT 1 FROM private.kinto_ios_outbox_v3 WHERE available_at<=now() OR created_at<now()-interval '15 minutes') THEN
 PERFORM private.kinto_ios_wake_event_v5();
 END IF;
END $$;
REVOKE ALL ON FUNCTION private.kinto_ios_wake_event_v5(),private.kinto_ios_queue_event_v5(text,text[],text,boolean),private.kinto_ios_event_relay_v5(),private.kinto_ios_retry_tick_v5() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER kinto_ios_event_v5 AFTER INSERT OR UPDATE OF customer_id,status,total_price,currency ON public.orders FOR EACH ROW EXECUTE FUNCTION private.kinto_ios_event_relay_v5('customer_order');
CREATE TRIGGER kinto_ios_event_v5 AFTER INSERT OR UPDATE OF customer_id,moderation_status,moderated_at ON public.product_reviews FOR EACH ROW EXECUTE FUNCTION private.kinto_ios_event_relay_v5('review');
CREATE TRIGGER kinto_ios_event_v5 AFTER INSERT OR UPDATE OF store_id,store_status,payment_confirmed,vendor_payment_status ON public.order_store_segments FOR EACH ROW EXECUTE FUNCTION private.kinto_ios_event_relay_v5('vendor_order');
CREATE TRIGGER kinto_ios_event_v5 AFTER INSERT OR UPDATE OF holder,stage,revision,proof_at ON private.employee_tasks_v1 FOR EACH ROW EXECUTE FUNCTION private.kinto_ios_event_relay_v5('task');
CREATE TRIGGER kinto_ios_event_v5 AFTER INSERT ON public.messages FOR EACH ROW EXECUTE FUNCTION private.kinto_ios_event_relay_v5('message');
CREATE TRIGGER kinto_ios_event_v5 AFTER INSERT ON public.kinto_customer_admin_notice_recipients FOR EACH ROW EXECUTE FUNCTION private.kinto_ios_event_relay_v5('customer_notice');
CREATE TRIGGER kinto_ios_event_v5 AFTER INSERT ON public.kinto_admin_notification_recipients FOR EACH ROW EXECUTE FUNCTION private.kinto_ios_event_relay_v5('vendor_notice');
CREATE TRIGGER kinto_ios_event_v5 AFTER INSERT OR UPDATE OF alerted_at ON private.price_watch_v1 FOR EACH ROW EXECUTE FUNCTION private.kinto_ios_event_relay_v5('price');
CREATE TRIGGER kinto_ios_event_v5 AFTER INSERT ON public.local_products FOR EACH ROW EXECUTE FUNCTION private.kinto_ios_event_relay_v5('store');
CREATE TRIGGER kinto_ios_event_v5 AFTER INSERT OR UPDATE OF status,requested_at ON private.kinto_ios_deletion_requests_v1 FOR EACH ROW EXECUTE FUNCTION private.kinto_ios_event_relay_v5('deletion');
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
 if not exists(select 1 from private.kinto_ios_event_control_v5 where singleton and active) then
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
 end if;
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
