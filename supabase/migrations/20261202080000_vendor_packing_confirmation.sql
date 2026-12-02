BEGIN;

CREATE TABLE private.vendor_packing_confirmations (
  segment_id uuid PRIMARY KEY REFERENCES public.order_store_segments(id) ON DELETE CASCADE,
  items_digest text NOT NULL,
  confirmed_at timestamptz
);
ALTER TABLE private.vendor_packing_confirmations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.vendor_packing_confirmations FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.vendor_invoice_packing_v1(
  p_session_token text, p_segment_id uuid, p_items jsonb, p_action text DEFAULT 'read',
  p_expected_at timestamptz DEFAULT NULL
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  store uuid := private.require_vendor_session(p_session_token);
  items jsonb;
  digest text;
  saved_at timestamptz;
BEGIN
  IF p_action IS NULL OR p_action NOT IN ('read','confirm','reopen') THEN
    RAISE EXCEPTION 'PACKING_ACTION_INVALID';
  END IF;
  SELECT s.items_snapshot INTO items
  FROM public.order_store_segments s WHERE s.id=p_segment_id AND s.store_id=store;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_SEGMENT_NOT_FOUND'; END IF;
  IF items IS DISTINCT FROM p_items OR jsonb_array_length(items)=0 THEN
    RAISE EXCEPTION 'PACKING_ITEMS_CHANGED';
  END IF;
  digest := encode(sha256(convert_to(items::text,'UTF8')),'hex');

  IF p_action='confirm' THEN
    INSERT INTO private.vendor_packing_confirmations AS current_confirmation(segment_id,items_digest,confirmed_at)
    VALUES (p_segment_id,digest,clock_timestamp())
    ON CONFLICT (segment_id) DO UPDATE
      SET items_digest=excluded.items_digest,
          confirmed_at=CASE WHEN current_confirmation.items_digest=excluded.items_digest
            THEN coalesce(current_confirmation.confirmed_at,excluded.confirmed_at)
            ELSE excluded.confirmed_at END;
  ELSIF p_action='reopen' THEN
    UPDATE private.vendor_packing_confirmations
    SET confirmed_at=NULL
    WHERE segment_id=p_segment_id AND items_digest=digest AND confirmed_at=p_expected_at;
  END IF;

  SELECT c.confirmed_at INTO saved_at FROM private.vendor_packing_confirmations c
  WHERE c.segment_id=p_segment_id AND c.items_digest=digest;
  RETURN jsonb_build_object('confirmed_at',saved_at);
END $$;

REVOKE ALL ON FUNCTION public.vendor_invoice_packing_v1(text,uuid,jsonb,text,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.vendor_invoice_packing_v1(text,uuid,jsonb,text,timestamptz) TO anon,authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
