CREATE OR REPLACE FUNCTION private.kinto_ios_event_relay_v5()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 IF nullif(btrim(n->>'holder'),'') IS NULL THEN
 SELECT array_agg(DISTINCT d.owner_id) INTO ids FROM private.kinto_ios_devices_v3 d
 WHERE d.owner_role='employee' AND d.environment='production'
 AND private.kinto_ios_push_allowed_v4(d) AND private.kinto_ios_session_live_v3(d);
 IF ids IS NOT NULL THEN PERFORM private.kinto_ios_queue_event_v5('employee',ids,'orders'); END IF;
 ELSE
 PERFORM private.kinto_ios_queue_event_v5('employee',ARRAY[n->>'holder'],'orders');
 END IF; END IF;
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
END $function$
;