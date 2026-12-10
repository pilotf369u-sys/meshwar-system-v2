begin;
-- The session verifier updates last_seen_at, so PostgREST must allow a write transaction.
alter function public.vendor_order_goods_amounts_v1(text,uuid[]) volatile;
notify pgrst,'reload schema';
commit;
