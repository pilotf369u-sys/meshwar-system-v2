-- KINTO fixed price addition: per store, final displayed currency units, default disabled (zero).
-- Run only after validation in staging. Existing orders, product prices, exchange and commission untouched.
BEGIN;
ALTER TABLE public.local_stores ADD COLUMN IF NOT EXISTS fixed_price_addition numeric(12,0) NOT NULL DEFAULT 0;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.local_stores'::regclass AND conname='kinto_fixed_price_addition_bounds_v1') THEN
  ALTER TABLE public.local_stores ADD CONSTRAINT kinto_fixed_price_addition_bounds_v1 CHECK(fixed_price_addition BETWEEN 0 AND 1000000000);
 END IF;
END $$;
GRANT SELECT (fixed_price_addition) ON public.local_stores TO anon,authenticated;
CREATE OR REPLACE VIEW public.kinto_local_stores_public_v1 WITH (security_invoker=true) AS
 SELECT id,store_name,logo_url,username,phone,country,governorate,store_type,specialty,default_currency,
 commission_rate,status,created_at,exchange_rate,exchange_base_currency,exchange_target_currency,store_url,
 profit_margin_percent,is_active,fixed_price_addition FROM public.local_stores;
GRANT SELECT ON public.kinto_local_stores_public_v1 TO anon,authenticated;
-- Existing vendor session determines the store. No browser-supplied store identifier.
CREATE OR REPLACE FUNCTION public.vendor_set_fixed_price_addition_v1(p_session_token text,p_amount numeric)
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,private,pg_temp AS $$
DECLARE sid uuid; saved numeric;
BEGIN
 sid:=private.require_vendor_session(p_session_token);
 IF p_amount IS NULL OR p_amount::text IN ('NaN','Infinity','-Infinity') OR p_amount<0 OR p_amount>1000000000 OR p_amount<>trunc(p_amount) THEN
  RAISE EXCEPTION 'FIXED_PRICE_ADDITION_INVALID' USING ERRCODE='22023';
 END IF;
 UPDATE public.local_stores SET fixed_price_addition=p_amount WHERE id=sid RETURNING fixed_price_addition INTO saved;
 IF NOT FOUND THEN RAISE EXCEPTION 'STORE_NOT_FOUND'; END IF;
 RETURN saved;
END $$;
REVOKE ALL ON FUNCTION public.vendor_set_fixed_price_addition_v1(text,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.vendor_set_fixed_price_addition_v1(text,numeric) TO anon,authenticated;

-- Patch the exact current pricing expression, never overwrite other function logic.
DO $patch$ DECLARE f regprocedure; d text; marker text; replacement text; BEGIN
 f:='public.checkout_independent_vendor_orders(uuid,text,text,jsonb)'::regprocedure;
 d:=pg_get_functiondef(f); marker:=') / 250) * 250 as unit_price_local'; replacement:=') / 250) * 250 + coalesce(s.fixed_price_addition,0) as unit_price_local';
 IF strpos(d,replacement)=0 THEN
  IF (length(d)-length(replace(d,marker,'')))<>length(marker) THEN RAISE EXCEPTION 'FIXED_PRICE_SOURCE_DRIFT: %',f; END IF;
  EXECUTE replace(d,marker,replacement);
 END IF;
 f:='private.kinto_payment_p5_quote_v1(uuid,jsonb,jsonb)'::regprocedure;
 d:=pg_get_functiondef(f); marker:=')/250)*250 unit_price_local'; replacement:=')/250)*250 + coalesce(s.fixed_price_addition,0) unit_price_local';
 IF strpos(d,replacement)=0 THEN
  IF (length(d)-length(replace(d,marker,'')))<>length(marker) THEN RAISE EXCEPTION 'FIXED_PRICE_SOURCE_DRIFT: %',f; END IF;
  EXECUTE replace(d,marker,replacement);
 END IF;
 f:='private.kinto_deals_v1_gift_line_g5e(uuid,uuid)'::regprocedure;
 d:=pg_get_functiondef(f); marker:='v_s.exchange_rate::numeric)/250)*250;'; replacement:='v_s.exchange_rate::numeric)/250)*250 + coalesce(v_s.fixed_price_addition,0);';
 IF strpos(d,replacement)=0 THEN
  IF (length(d)-length(replace(d,marker,'')))<>length(marker) THEN RAISE EXCEPTION 'FIXED_PRICE_SOURCE_DRIFT: %',f; END IF;
  EXECUTE replace(d,marker,replacement);
 END IF;
END $patch$;

-- Existing price watch remains based on the same final price; base product snapshots stay unchanged.
CREATE OR REPLACE VIEW private.watch_prices_v1 AS
 WITH rates AS (
 SELECT p.id,p.store_id,p.product_name,s.store_name,p.options->'pricing' AS snap,
 coalesce(p.discount_price,p.base_price) AS v,
 CASE WHEN s.commission_rate>=0 AND s.commission_rate<100 THEN s.commission_rate ELSE 10 END AS c,
 CASE WHEN s.exchange_rate>0 THEN s.exchange_rate ELSE 1 END AS r, s.fixed_price_addition AS extra
 FROM public.local_products p JOIN public.kinto_local_stores_public_v1 s ON s.id=p.store_id
 WHERE s.status='active' AND s.is_active IS NOT FALSE
 )
 SELECT id,store_id,product_name,store_name,
 (CASE WHEN (snap->>'pricing_version')='iqd_ceil_250_v2' AND (snap->'vendor_price_usd')=to_jsonb(v)
 AND (snap->'commission_rate')=to_jsonb(c) AND (snap->'exchange_rate')=to_jsonb(r)
 AND jsonb_typeof(snap->'customer_price_local')='number' THEN ceil((snap->>'customer_price_local')::numeric)
 ELSE ceil(v*100/((100-c)*250)*r)*250 END)+coalesce(extra,0) AS price
 FROM rates WHERE v>0;
NOTIFY pgrst,'reload schema';
COMMIT;
