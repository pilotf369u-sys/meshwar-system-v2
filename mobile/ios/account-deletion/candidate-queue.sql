-- ISOLATED CANDIDATE. Do not deploy until reviewed and integration-tested.
-- Additive queue only: no changes to customers, orders, invoices, sessions or existing RPCs.
BEGIN;
CREATE TABLE private.kinto_ios_deletion_requests_v1 (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id uuid NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','completed')),
  completed_at timestamptz,
  completed_by text,
  CHECK ((status = 'pending' AND completed_at IS NULL AND completed_by IS NULL)
      OR (status = 'completed' AND completed_at IS NOT NULL AND completed_by IS NOT NULL))
);
REVOKE ALL ON private.kinto_ios_deletion_requests_v1 FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE private.kinto_ios_deletion_requests_v1_id_seq FROM PUBLIC, anon, authenticated;
CREATE UNIQUE INDEX kinto_ios_deletion_one_pending_v1
  ON private.kinto_ios_deletion_requests_v1 (customer_id) WHERE status = 'pending';

CREATE FUNCTION public.kinto_ios_request_account_deletion_v1(p_session_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, private, public, pg_temp AS $$
DECLARE v_customer uuid; v_id bigint; v_at timestamptz;
BEGIN
  v_customer := private.require_customer_review_session(p_session_token);
  IF v_customer IS NULL OR NOT EXISTS (SELECT 1 FROM public.customers WHERE id = v_customer) THEN
    RAISE EXCEPTION 'CUSTOMER_SESSION_INVALID' USING ERRCODE='28000';
  END IF;
  INSERT INTO private.kinto_ios_deletion_requests_v1(customer_id)
    VALUES(v_customer)
    ON CONFLICT (customer_id) WHERE status = 'pending'
    DO NOTHING
    RETURNING id, requested_at INTO v_id, v_at;
  IF v_id IS NULL THEN
    SELECT id, requested_at INTO v_id, v_at FROM private.kinto_ios_deletion_requests_v1
      WHERE customer_id = v_customer AND status = 'pending';
  END IF;
  IF v_id IS NULL THEN RAISE EXCEPTION 'DELETION_REQUEST_RETRY'; END IF;
  RETURN jsonb_build_object('ok',true,'request_id',v_id,'requested_at',v_at,'status','pending');
END $$;

CREATE FUNCTION public.kinto_ios_admin_deletion_queue_v1(p_admin_session_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, private, public, pg_temp AS $$
DECLARE v_admin text; v_items jsonb; v_total bigint;
BEGIN
  v_admin := private.require_admin_session_v147(p_admin_session_token);
  IF coalesce(v_admin,'') = '' THEN RAISE EXCEPTION 'INVALID_ADMIN_SESSION' USING ERRCODE='28000'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('request_id', q.id, 'customer_id', q.customer_id,
    'requested_at', q.requested_at, 'customer_name', c.name, 'customer_phone', c.phone,
    'customer_code', c.code) ORDER BY q.requested_at, q.id), '[]'::jsonb)
    INTO v_items FROM (SELECT id, customer_id, requested_at
      FROM private.kinto_ios_deletion_requests_v1 WHERE status='pending'
      ORDER BY requested_at, id LIMIT 100) q
    LEFT JOIN public.customers c ON c.id = q.customer_id;
  SELECT count(*) INTO v_total FROM private.kinto_ios_deletion_requests_v1 WHERE status='pending';
  RETURN jsonb_build_object('ok',true,'items',v_items,'pending_count',v_total);
END $$;

REVOKE ALL ON FUNCTION public.kinto_ios_request_account_deletion_v1(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.kinto_ios_admin_deletion_queue_v1(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.kinto_ios_request_account_deletion_v1(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kinto_ios_admin_deletion_queue_v1(text) TO anon, authenticated;
COMMIT;
