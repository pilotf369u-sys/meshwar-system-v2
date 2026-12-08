-- TEST-ONLY: read-only account dependency assessment; no deletion or changes to business records.
-- Counts do not decide retention obligations or prove this inventory is exhaustive.
BEGIN;
CREATE FUNCTION public.kinto_ios_deletion_assess_v1(p_admin_session_token text, p_request_id bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, private, public, pg_temp AS $$
DECLARE v_admin text; v_customer uuid; v_counts jsonb;
BEGIN
  v_admin := private.require_admin_session_v147(p_admin_session_token);
  IF coalesce(v_admin, '') = '' THEN RAISE EXCEPTION 'INVALID_ADMIN_SESSION' USING ERRCODE='28000'; END IF;
  SELECT q.customer_id INTO v_customer FROM private.kinto_ios_deletion_requests_v1 q
    WHERE q.id=p_request_id AND q.status='pending';
  IF v_customer IS NULL THEN RAISE EXCEPTION 'DELETION_REQUEST_NOT_FOUND'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.customers c WHERE c.id=v_customer) THEN RAISE EXCEPTION 'CUSTOMER_NOT_FOUND'; END IF;
  SELECT jsonb_build_object(
    'reviews', (SELECT count(*) FROM public.product_reviews r WHERE r.customer_id=v_customer),
    'messages', (SELECT count(*) FROM public.messages m WHERE m.customer_id=v_customer),
    'message_attachments', (SELECT count(*) FROM public.messages m WHERE m.customer_id=v_customer AND nullif(trim(m.file_url),'') IS NOT NULL),
    'portal_sessions', (SELECT count(*) FROM public.customer_portal_sessions s WHERE s.customer_id=v_customer),
    'review_sessions', (SELECT count(*) FROM public.customer_review_sessions s WHERE s.customer_id=v_customer),
    'orders', (SELECT count(*) FROM public.orders o WHERE o.customer_id=v_customer::text),
    -- Linked order segments can contain customer snapshots even after an
    -- order's direct customer fields are cleared. Count only, never expose them.
    'order_customer_snapshots', (SELECT count(*) FROM public.order_store_segments s
      JOIN public.orders o ON o.id=s.order_id WHERE o.customer_id=v_customer::text),
    -- A phone-only match is ambiguous and requires manual review, not deletion.
    'local_orders_phone_matches', (SELECT count(*) FROM public.local_orders l
      JOIN public.customers c ON c.id=v_customer
      WHERE nullif(trim(c.phone),'') IS NOT NULL AND l.customer_phone=c.phone),
    'world_orders', (SELECT count(*) FROM private.kinto_world_orders_v1 w WHERE w.customer_id=v_customer),
    'password_change_attempts', (SELECT count(*) FROM private.customer_password_change_attempts_v1 a WHERE a.customer_id=v_customer),
    'local_carts', (SELECT count(*) FROM public.customer_local_carts a WHERE a.customer_id=v_customer),
    'favorite_lists', (SELECT count(*) FROM public.customer_favorite_lists a WHERE a.customer_id=v_customer),
    'favorite_items', (SELECT count(*) FROM public.customer_favorite_items a WHERE a.customer_id=v_customer),
    'notification_reads', (SELECT count(*) FROM public.customer_notification_reads_v155 a WHERE a.customer_id=v_customer),
    'payments', (SELECT count(*) FROM private.kinto_payments_p5 a WHERE a.customer_id=v_customer::text),
    'payment_holds', (SELECT count(*) FROM private.kinto_payment_campaign_holds_p5 a WHERE a.customer_id=v_customer::text),
    'payment_finalize_permits', (SELECT count(*) FROM private.kinto_payment_finalize_permits_p5 a WHERE a.customer_id=v_customer::text),
    'order_receipts', (SELECT count(*) FROM public.order_customer_receipts_v60 a WHERE a.customer_id=v_customer::text),
    'campaign_redemptions', (SELECT count(*) FROM public.kinto_deals_v1_redemptions d WHERE d.customer_id=v_customer),
    'campaign_checkout_requests', (SELECT count(*) FROM private.kinto_deals_v1_checkout_requests_g5d d WHERE d.customer_id=v_customer),
    'payment_attempts', (SELECT count(*) FROM private.kinto_payment_attempts_p4 p WHERE p.customer_id=v_customer::text),
    'loyalty_wallets', (SELECT count(*) FROM public.kinto_loyalty_wallets p WHERE p.customer_id=v_customer::text),
    'loyalty_coupons', (SELECT count(*) FROM public.kinto_loyalty_coupons p WHERE p.customer_id=v_customer::text),
    'loyalty_ledger', (SELECT count(*) FROM public.kinto_loyalty_ledger p WHERE p.customer_id=v_customer::text)
  ) INTO v_counts;
  RETURN jsonb_build_object('ok',true,'counts',v_counts,'complete_inventory',false,'account_deleted',false);
END $$;
REVOKE ALL ON FUNCTION public.kinto_ios_deletion_assess_v1(text,bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.kinto_ios_deletion_assess_v1(text,bigint) TO anon, authenticated;
COMMIT;
