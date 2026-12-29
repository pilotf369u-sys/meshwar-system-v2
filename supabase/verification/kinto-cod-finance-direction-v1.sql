-- Read-only checks after migration. Do not insert or alter orders.
-- Expected: no mismatches and no direct grants to browser roles on the private helper.
select has_function_privilege('anon','private.vendor_merchant_collects_cod_v1(uuid,text,text)','execute') as anon_can_exec,
       has_function_privilege('authenticated','private.vendor_merchant_collects_cod_v1(uuid,text,text)','execute') as authenticated_can_exec;
with eligible as (
 select o.id,o.customer_id,o.delivery_payment_type,s.id as segment_id,
   s.vendor_settlement_archive_id,s.currency,
   (s.commission_snapshot->>'net_amount')::numeric as net,
   (s.commission_snapshot->>'commission_amount')::numeric as commission,
   private.vendor_merchant_collects_cod_v1(o.id,o.customer_id,o.delivery_payment_type) as direct_cod,
   exists(select 1 from private.kinto_payments_p5 p
    join private.kinto_payment_attempts_p4 a on a.id=p.attempt_id and a.customer_id=p.customer_id and a.status='succeeded'
    where p.status='paid' and p.payment_kind='cart' and p.customer_id=o.customer_id and o.id=any(p.order_ids)) as paid_proof
 from public.orders o join public.order_store_segments s on s.order_id=o.id
 where o.status='تم التسليم' and s.commission_snapshot->>'version'='v161'
)
select count(*) filter(where direct_cod and paid_proof) as misclassified_paid_proof,
       count(*) filter(where direct_cod and delivery_payment_type is distinct from 'cod_full') as misclassified_non_cod
from eligible;
-- Current balances separated without rewriting any order/snapshot/archive.
select s.currency,
 count(*) filter(where not private.vendor_merchant_collects_cod_v1(o.id,o.customer_id,o.delivery_payment_type)) as payout_rows,
 coalesce(sum((s.commission_snapshot->>'net_amount')::numeric) filter(where not private.vendor_merchant_collects_cod_v1(o.id,o.customer_id,o.delivery_payment_type)),0) as vendor_payout_amount,
 coalesce(sum((s.commission_snapshot->>'commission_amount')::numeric) filter(where private.vendor_merchant_collects_cod_v1(o.id,o.customer_id,o.delivery_payment_type)),0) as direct_cod_commission
from public.orders o join public.order_store_segments s on s.order_id=o.id
where o.status='تم التسليم' and s.commission_snapshot->>'version'='v161' and s.vendor_settlement_archive_id is null
group by s.currency;
