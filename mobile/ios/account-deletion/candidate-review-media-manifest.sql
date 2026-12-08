-- Isolated candidate: server-side media inventory only. No deletion here.
BEGIN;
CREATE FUNCTION public.kinto_ios_admin_review_media_manifest_v1(p_admin_session_token text, p_request_id bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, private, public, pg_temp AS $$
DECLARE v_admin text; v_customer uuid; v_paths jsonb; v_count bigint;
BEGIN
  v_admin := private.require_admin_session_v147(p_admin_session_token);
  IF coalesce(v_admin, '') = '' THEN RAISE EXCEPTION 'INVALID_ADMIN_SESSION' USING ERRCODE='28000'; END IF;
  SELECT q.customer_id INTO v_customer FROM private.kinto_ios_deletion_requests_v1 q
    WHERE q.id=p_request_id AND q.status='pending';
  IF v_customer IS NULL THEN RAISE EXCEPTION 'DELETION_REQUEST_NOT_FOUND'; END IF;
  -- Never race an old or in-flight review-image upload.
  IF EXISTS (SELECT 1 FROM private.product_review_upload_tickets_v150 t
    JOIN public.product_reviews r ON r.id=t.review_id WHERE r.customer_id=v_customer) THEN
    RETURN jsonb_build_object('ok',false,'error','REVIEW_UPLOAD_TICKET_PRESENT');
  END IF;
  IF EXISTS (SELECT 1 FROM public.product_review_images i
    JOIN public.product_reviews r ON r.id=i.review_id
    WHERE r.customer_id=v_customer AND (i.storage_path IS NULL OR
      (i.storage_path NOT LIKE 'database://%' AND
       i.storage_path !~ ('^reviews/' || r.id::text || '/[0-9a-f-]{36}\\.(jpg|png|webp)$'))))
  THEN RETURN jsonb_build_object('ok',false,'error','REVIEW_MEDIA_PATH_UNRECOGNIZED'); END IF;
  SELECT count(DISTINCT i.storage_path) INTO v_count FROM public.product_review_images i
    JOIN public.product_reviews r ON r.id=i.review_id
    WHERE r.customer_id=v_customer AND i.storage_path NOT LIKE 'database://%';
  IF v_count > 100 THEN RETURN jsonb_build_object('ok',false,'error','REVIEW_MEDIA_LIMIT'); END IF;
  SELECT coalesce(jsonb_agg(x.path ORDER BY x.path),'[]'::jsonb) INTO v_paths FROM (
    SELECT DISTINCT i.storage_path AS path FROM public.product_review_images i
      JOIN public.product_reviews r ON r.id=i.review_id
      WHERE r.customer_id=v_customer AND i.storage_path NOT LIKE 'database://%'
  ) x;
  RETURN jsonb_build_object('ok',true,'bucket','product-review-images','paths',v_paths);
END $$;
REVOKE ALL ON FUNCTION public.kinto_ios_admin_review_media_manifest_v1(text,bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.kinto_ios_admin_review_media_manifest_v1(text,bigint) TO anon, authenticated;
COMMIT;
