-- TEST-ONLY candidate. Invoke only from a verified privileged backend after
-- Storage API confirms removal; not from an iOS app or administrator browser.
BEGIN;
CREATE FUNCTION public.kinto_ios_finalize_review_media_v1(p_admin_session_token text, p_request_id bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, private, public, pg_temp AS $$
DECLARE v_admin text; v_customer uuid; v_count integer;
BEGIN
  v_admin := private.require_admin_session_v147(p_admin_session_token);
  IF coalesce(v_admin,'') = '' THEN RAISE EXCEPTION 'INVALID_ADMIN_SESSION' USING ERRCODE='28000'; END IF;
  SELECT q.customer_id INTO v_customer FROM private.kinto_ios_deletion_requests_v1 q
    WHERE q.id=p_request_id AND q.status='pending' FOR UPDATE;
  IF v_customer IS NULL THEN RAISE EXCEPTION 'DELETION_REQUEST_NOT_FOUND'; END IF;
  PERFORM 1 FROM public.customers c WHERE c.id=v_customer FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CUSTOMER_NOT_FOUND'; END IF;
  PERFORM 1 FROM public.product_reviews r WHERE r.customer_id=v_customer ORDER BY r.id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM private.product_review_upload_tickets_v150 t
    JOIN public.product_reviews r ON r.id=t.review_id WHERE r.customer_id=v_customer)
  THEN RETURN jsonb_build_object('ok',false,'error','REVIEW_UPLOAD_TICKET_PRESENT'); END IF;
  -- storage.objects is READ ONLY. Removal of actual bytes uses the Storage API.
  IF EXISTS (SELECT 1 FROM public.product_review_images i
    JOIN public.product_reviews r ON r.id=i.review_id
    JOIN storage.objects o ON o.bucket_id='product-review-images' AND o.name=i.storage_path
    WHERE r.customer_id=v_customer AND i.storage_path NOT LIKE 'database://%')
  THEN RETURN jsonb_build_object('ok',false,'error','REVIEW_STORAGE_OBJECT_PRESENT'); END IF;
  DELETE FROM public.product_reviews WHERE customer_id=v_customer;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN jsonb_build_object('ok',true,'removed_reviews',v_count,'account_deleted',false);
END $$;
REVOKE ALL ON FUNCTION public.kinto_ios_finalize_review_media_v1(text,bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kinto_ios_finalize_review_media_v1(text,bigint) TO service_role;
COMMIT;
