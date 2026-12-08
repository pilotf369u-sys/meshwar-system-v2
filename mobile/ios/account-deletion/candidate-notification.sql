-- TEST-ONLY: manual confirmation workflow. No notification is sent by SQL.
-- Contact is held privately only until an admin records successful contact.
BEGIN;
CREATE TABLE private.kinto_ios_deletion_confirmation_v1 (
 request_id bigint PRIMARY KEY REFERENCES private.kinto_ios_deletion_requests_v1(id),
 contact_phone text,
 state text NOT NULL DEFAULT 'prepared' CHECK (state IN ('prepared','ready','sent')),
 verified_by text,
 verified_at timestamptz,
 sent_by text,
 sent_at timestamptz,
 CHECK ((state IN ('prepared','ready') AND contact_phone IS NOT NULL AND sent_at IS NULL)
     OR (state='sent' AND contact_phone IS NULL AND sent_at IS NOT NULL AND sent_by IS NOT NULL))
);
REVOKE ALL ON private.kinto_ios_deletion_confirmation_v1 FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.kinto_ios_prepare_deletion_notice_v1(p_admin_session_token text, p_request_id bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,private,public,pg_temp AS $$
DECLARE v_admin text; v_customer uuid; v_phone text;
BEGIN
 v_admin := private.require_admin_session_v147(p_admin_session_token);
 IF coalesce(v_admin,'')='' THEN RAISE EXCEPTION 'INVALID_ADMIN_SESSION' USING ERRCODE='28000'; END IF;
 SELECT customer_id INTO v_customer FROM private.kinto_ios_deletion_requests_v1
  WHERE id=p_request_id AND status='pending' FOR UPDATE;
 IF v_customer IS NULL THEN RAISE EXCEPTION 'DELETION_REQUEST_NOT_FOUND'; END IF;
 SELECT trim(phone) INTO v_phone FROM public.customers WHERE id=v_customer FOR UPDATE;
 IF coalesce(v_phone,'')='' OR length(v_phone)>40 THEN RETURN jsonb_build_object('ok',false,'error','CONTACT_UNAVAILABLE'); END IF;
 INSERT INTO private.kinto_ios_deletion_confirmation_v1(request_id,contact_phone)
  VALUES(p_request_id,v_phone) ON CONFLICT(request_id) DO NOTHING;
 RETURN jsonb_build_object('ok',true,'state','prepared','account_deleted',false);
END $$;

-- Conservative test-only gate. Any remaining customer_id reference blocks
-- completion, including financial records that may require lawful retention.
-- The queue is excluded because it is needed to track this request.
CREATE FUNCTION private.kinto_ios_has_remaining_customer_refs_v1(p_customer uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,private,public,pg_temp AS $$
DECLARE v_row record; v_found boolean;
BEGIN
 FOR v_row IN
  SELECT n.nspname AS schema_name,c.relname AS table_name
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  JOIN pg_attribute a ON a.attrelid=c.oid
  WHERE n.nspname IN ('public','private') AND c.relkind IN ('r','p')
   AND a.attname='customer_id' AND a.attnum>0 AND NOT a.attisdropped
   AND NOT(n.nspname='private' AND c.relname='kinto_ios_deletion_requests_v1')
 LOOP
  EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I.%I WHERE customer_id::text = $1)',
   v_row.schema_name,v_row.table_name) INTO v_found USING p_customer::text;
  IF v_found THEN RETURN true; END IF;
 END LOOP;
 RETURN false;
END $$;
REVOKE ALL ON FUNCTION private.kinto_ios_has_remaining_customer_refs_v1(uuid) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.kinto_ios_verify_deletion_notice_v1(p_admin_session_token text,p_request_id bigint,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,private,public,pg_temp AS $$
DECLARE v_admin text; v_customer uuid; v_phone text; v_state text;
BEGIN
 v_admin := private.require_admin_session_v147(p_admin_session_token);
 IF coalesce(v_admin,'')='' THEN RAISE EXCEPTION 'INVALID_ADMIN_SESSION' USING ERRCODE='28000'; END IF;
 IF p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION 'CONFIRMATION_REQUIRED'; END IF;
 SELECT customer_id INTO v_customer FROM private.kinto_ios_deletion_requests_v1
   WHERE id=p_request_id AND status='pending' FOR UPDATE;
 IF v_customer IS NULL THEN RAISE EXCEPTION 'DELETION_REQUEST_NOT_FOUND'; END IF;
 SELECT contact_phone,state INTO v_phone,v_state FROM private.kinto_ios_deletion_confirmation_v1
   WHERE request_id=p_request_id FOR UPDATE;
 IF v_state IS DISTINCT FROM 'prepared' THEN RAISE EXCEPTION 'NOTICE_NOT_PREPARED'; END IF;
 IF EXISTS(SELECT 1 FROM public.customers WHERE id=v_customer)
 OR EXISTS(SELECT 1 FROM public.product_reviews WHERE customer_id=v_customer)
 OR EXISTS(SELECT 1 FROM public.messages WHERE customer_id=v_customer)
 OR EXISTS(SELECT 1 FROM public.customer_portal_sessions WHERE customer_id=v_customer)
 OR EXISTS(SELECT 1 FROM public.customer_review_sessions WHERE customer_id=v_customer)
 OR private.kinto_ios_has_remaining_customer_refs_v1(v_customer)
 THEN RETURN jsonb_build_object('ok',false,'error','ACCOUNT_DATA_REMAINS'); END IF;
 -- This gate is not proof that every data source or file was cleaned. The admin
 -- must verify the full data inventory and legally justified retention first.
 UPDATE private.kinto_ios_deletion_confirmation_v1 SET state='ready',verified_by=v_admin,verified_at=now() WHERE request_id=p_request_id;
 RETURN jsonb_build_object('ok',true,'state','ready','contact_phone',v_phone);
END $$;

CREATE FUNCTION public.kinto_ios_pending_deletion_notices_v1(p_admin_session_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,private,public,pg_temp AS $$
DECLARE v_admin text; v_items jsonb;
BEGIN
 v_admin := private.require_admin_session_v147(p_admin_session_token);
 IF coalesce(v_admin,'')='' THEN RAISE EXCEPTION 'INVALID_ADMIN_SESSION' USING ERRCODE='28000'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('request_id',n.request_id,'contact_phone',n.contact_phone)
   ORDER BY n.verified_at,n.request_id),'[]'::jsonb) INTO v_items
 FROM (SELECT request_id,contact_phone,verified_at FROM private.kinto_ios_deletion_confirmation_v1
   WHERE state='ready' ORDER BY verified_at,request_id LIMIT 100) n;
 RETURN jsonb_build_object('ok',true,'items',v_items);
END $$;

CREATE FUNCTION public.kinto_ios_ack_deletion_notice_v1(p_admin_session_token text,p_request_id bigint,p_sent boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,private,public,pg_temp AS $$
DECLARE v_admin text; v_customer uuid; v_state text;
BEGIN
 v_admin := private.require_admin_session_v147(p_admin_session_token);
 IF coalesce(v_admin,'')='' THEN RAISE EXCEPTION 'INVALID_ADMIN_SESSION' USING ERRCODE='28000'; END IF;
 IF p_sent IS DISTINCT FROM true THEN RAISE EXCEPTION 'SEND_CONFIRMATION_REQUIRED'; END IF;
 SELECT customer_id INTO v_customer FROM private.kinto_ios_deletion_requests_v1 WHERE id=p_request_id AND status='pending' FOR UPDATE;
 IF v_customer IS NULL THEN RAISE EXCEPTION 'DELETION_REQUEST_NOT_FOUND'; END IF;
 SELECT state INTO v_state FROM private.kinto_ios_deletion_confirmation_v1 WHERE request_id=p_request_id FOR UPDATE;
 IF v_state IS DISTINCT FROM 'ready'
 OR EXISTS(SELECT 1 FROM public.customers WHERE id=v_customer)
 OR EXISTS(SELECT 1 FROM public.product_reviews WHERE customer_id=v_customer)
 OR EXISTS(SELECT 1 FROM public.messages WHERE customer_id=v_customer)
 OR EXISTS(SELECT 1 FROM public.customer_portal_sessions WHERE customer_id=v_customer)
 OR EXISTS(SELECT 1 FROM public.customer_review_sessions WHERE customer_id=v_customer)
 OR private.kinto_ios_has_remaining_customer_refs_v1(v_customer)
 THEN RAISE EXCEPTION 'NOTICE_NOT_READY'; END IF;
 UPDATE private.kinto_ios_deletion_confirmation_v1 SET state='sent',contact_phone=NULL,sent_at=now(),sent_by=v_admin WHERE request_id=p_request_id;
 UPDATE private.kinto_ios_deletion_requests_v1 SET status='completed',completed_at=now(),completed_by=v_admin WHERE id=p_request_id;
 RETURN jsonb_build_object('ok',true,'state','sent');
END $$;
REVOKE ALL ON FUNCTION public.kinto_ios_prepare_deletion_notice_v1(text,bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.kinto_ios_verify_deletion_notice_v1(text,bigint,boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.kinto_ios_ack_deletion_notice_v1(text,bigint,boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.kinto_ios_pending_deletion_notices_v1(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.kinto_ios_prepare_deletion_notice_v1(text,bigint) TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.kinto_ios_verify_deletion_notice_v1(text,bigint,boolean) TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.kinto_ios_ack_deletion_notice_v1(text,bigint,boolean) TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.kinto_ios_pending_deletion_notices_v1(text) TO anon,authenticated;
COMMIT;
