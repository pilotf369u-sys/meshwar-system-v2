-- TEST-ONLY candidate, never apply to a live database without further review.
-- Scope: remove only review rows belonging to one verified pending request.
-- This does NOT delete the account, any order/invoice, or a Storage object.
BEGIN;
CREATE FUNCTION public.kinto_ios_cleanup_db_only_reviews_v1(p_admin_session_token text, p_request_id bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, private, public, pg_temp AS $$
DECLARE v_admin text; v_customer uuid; v_count integer;
BEGIN
  v_admin := private.require_admin_session_v147(p_admin_session_token);
  IF coalesce(v_admin, '') = '' THEN RAISE EXCEPTION 'INVALID_ADMIN_SESSION' USING ERRCODE = '28000'; END IF;
  SELECT q.customer_id INTO v_customer
  FROM private.kinto_ios_deletion_requests_v1 q
  WHERE q.id = p_request_id AND q.status = 'pending' FOR UPDATE;
  IF v_customer IS NULL THEN RAISE EXCEPTION 'DELETION_REQUEST_NOT_FOUND'; END IF;

  -- Block new FK-backed reviews while this transaction checks dependencies.
  PERFORM 1 FROM public.customers c WHERE c.id = v_customer FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CUSTOMER_NOT_FOUND'; END IF;
  PERFORM 1 FROM public.product_reviews r WHERE r.customer_id = v_customer ORDER BY r.id FOR UPDATE;

  -- Never infer that an uploaded file was removed. A separate verified Storage
  -- API workflow is required before these cases may be completed.
  IF EXISTS (SELECT 1 FROM public.product_review_images i
    JOIN public.product_reviews r ON r.id = i.review_id
    WHERE r.customer_id = v_customer AND (i.storage_path IS NULL OR i.storage_path NOT LIKE 'database://%'))
  OR EXISTS (SELECT 1 FROM private.product_review_upload_tickets_v150 t
    JOIN public.product_reviews r ON r.id = t.review_id WHERE r.customer_id = v_customer)
  THEN RETURN jsonb_build_object('ok', false, 'error', 'REVIEW_STORAGE_REQUIRES_SAFE_CLEANUP'); END IF;

  DELETE FROM public.product_reviews r WHERE r.customer_id = v_customer;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN jsonb_build_object('ok', true, 'removed_reviews', v_count, 'account_deleted', false);
END $$;
REVOKE ALL ON FUNCTION public.kinto_ios_cleanup_db_only_reviews_v1(text,bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.kinto_ios_cleanup_db_only_reviews_v1(text,bigint) TO anon, authenticated;
COMMIT;
