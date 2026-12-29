-- Immediate reversible disable before reverting frontend: no previous orders are touched.
BEGIN;
UPDATE public.local_stores SET fixed_price_addition=0 WHERE fixed_price_addition<>0;
REVOKE EXECUTE ON FUNCTION public.vendor_set_fixed_price_addition_v1(text,numeric) FROM PUBLIC,anon,authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
-- Additive zero-valued column and compatible functions remain to avoid breaking cached clients.
