begin;

create table private.vendor_handoff_deductions (
  order_id uuid not null references public.orders(id) on delete cascade,
  store_id uuid not null references public.local_stores(id) on delete cascade,
  amount numeric(16,4) not null check (amount>=0),
  primary key(store_id,order_id)
);
alter table private.vendor_handoff_deductions enable row level security;
revoke all on private.vendor_handoff_deductions from public,anon,authenticated;

create function public.vendor_handoff_deductions_v1(
  p_session_token text, p_order_id uuid, p_amount numeric
) returns jsonb
language plpgsql volatile security definer
set search_path=pg_catalog,public,private,pg_temp
as $$
declare
  v_store uuid := private.require_vendor_session(p_session_token);
begin
  if p_order_id is null or p_amount is null or p_amount<0
    or p_amount>=1000000000000 or p_amount<>round(p_amount,4) then
    raise exception 'HANDOFF_DEDUCTION_INVALID';
  end if;
  if not exists (
    select 1 from public.order_store_segments s where s.store_id=v_store and s.order_id=p_order_id
      and not exists (select 1 from public.order_store_segments other where other.order_id=s.order_id and other.id<>s.id)
  ) then raise exception 'HANDOFF_DEDUCTION_ORDER_INVALID'; end if;

  -- Serialize writes with handoff save and confirmation for the same store.
  perform pg_advisory_xact_lock(hashtextextended('vendor_shipping_handoff:'||v_store::text,0));
  if exists (
    select 1 from private.vendor_shipping_handoff_items i
    join private.vendor_shipping_handoffs h on h.id=i.handoff_id
    where i.order_id=p_order_id and h.store_id=v_store and h.confirmed_at is not null
  ) then raise exception 'HANDOFF_DEDUCTION_LOCKED'; end if;

  if p_amount=0 then
    delete from private.vendor_handoff_deductions where store_id=v_store and order_id=p_order_id;
  else
    insert into private.vendor_handoff_deductions(store_id,order_id,amount)
    values(v_store,p_order_id,p_amount)
    on conflict(store_id,order_id) do update set amount=excluded.amount;
  end if;
  return jsonb_build_object('amount',nullif(p_amount,0),'locked',false);
end;
$$;
revoke all on function public.vendor_handoff_deductions_v1(text,uuid,numeric) from public,anon,authenticated;
grant execute on function public.vendor_handoff_deductions_v1(text,uuid,numeric) to anon,authenticated;

create or replace function private.vendor_shipping_handoff_candidates(p_store uuid, p_token text, p_orders uuid[] default null)
returns table(order_id uuid, company_id uuid, snapshot jsonb)
language sql stable set search_path = pg_catalog, public, private, pg_temp
as $$
  with eligible as (
    select o.*, s.id as segment_id, s.currency as goods_currency, s.subtotal_local, s.customer_snapshot,
      private.v94_jsonb_object(to_jsonb(o.details)) as d,
      private.v94_uuid(o.shipping_snapshot->>'company_id') as carrier_id,
      private.v94_uuid(to_jsonb(o)->>'external_shipping_collector_segment_id') as external_collector
    from public.order_store_segments s
    join public.orders o on o.id=s.order_id
    where s.store_id=p_store and s.payment_confirmed
      and (p_orders is null or o.id=any(p_orders))
      and coalesce(o.status,'') !~ 'تم التسليم|مرتجع|مرفوض|رفض|ملغي|ملغى|إرجاع|ارجاع'
      and coalesce(s.store_status,'') !~ 'تم التسليم|مرتجع|مرفوض|رفض|ملغي|ملغى|إرجاع|ارجاع'
      and not exists (
        select 1 from public.order_store_segments other
        where other.order_id=s.order_id and other.id<>s.id
      )
  ), prepared as (
    select e.*, coalesce(nullif(trim(e.customer_snapshot->>'name'),''),
      nullif(trim(e.customer_snapshot->>'customer_name'),''),
      nullif(trim(e.d#>>'{customer,name}'),''),
      nullif(trim(to_jsonb(e)->>'customer_name'),'')) as recipient,
      coalesce(nullif(trim(e.customer_snapshot->>'province'),''),
        nullif(trim(e.customer_snapshot->>'governorate'),''),
        nullif(trim(e.d#>>'{customer,governorate}'),''),
        nullif(trim(e.d#>>'{customer,province}'),''),nullif(trim(e.d#>>'{customer,state}'),''),
        nullif(trim(e.d->>'governorate'),''),nullif(trim(e.d->>'province'),'')) as province,
      coalesce(nullif(trim(e.customer_snapshot->>'city'),''),
        nullif(trim(e.d#>>'{customer,city}'),''),nullif(trim(e.d->>'city'),'')) as city,
      upper(trim(coalesce(nullif(e.goods_currency,''),e.currency))) as goods_code,
      upper(trim(coalesce(nullif(e.delivery_currency,''),e.shipping_snapshot->>'currency',e.currency))) as delivery_code,
      upper(trim(coalesce(nullif(e.external_shipping_currency,''),e.currency))) as external_code,
      case upper(trim(coalesce(e.reward_discount_currency,'')))
        when 'TL' then 'TRY' when '$' then 'USD' else upper(trim(coalesce(e.reward_discount_currency,''))) end as reward_code,
      coalesce(e.reward_discount_amount,0) as discount,
      case when e.external_collector is not null
        and e.external_collector<>e.segment_id then 0
        else coalesce(e.external_shipping_fee,0) end as external_fee
    from eligible e
    where e.carrier_id is not null and e.d->>'store_id'=p_store::text
      and (e.d->>'source'='local_store' or
        (e.d->>'source'='local_cart_bundle' and e.d->>'checkout_contract'='independent_vendor_orders'
          and coalesce(e.d->>'multi_store','false')='false'))
  ), cod_groups as (
    select array_agg(id) as ids from (
      select id,(row_number() over (order by id)-1)/500 as batch
      from prepared where delivery_payment_type='cod_full'
    ) candidates group by batch
  ), paid as (
    select proof.order_id from cod_groups
    cross join lateral public.vendor_paid_electronic_invoice_orders_v1(p_token,cod_groups.ids) proof
  ), payment as (
    select p.*, case when paid.order_id is not null then 'product_paid_delivery_cod'
      else p.delivery_payment_type end as payment_mode
    from prepared p left join paid on paid.order_id=p.id
  ), amounts as (
    select p.*, case when p.payment_mode='cod_full' then
      greatest(p.subtotal_local-case when p.reward_code=p.goods_code then p.discount else 0 end,0)
      else 0 end as goods_due,
      case when p.payment_mode='cod_full' and p.reward_code=p.goods_code
        and p.external_code=p.goods_code then greatest(p.discount-p.subtotal_local,0) else 0 end as external_discount
    from payment p
    where p.recipient is not null and coalesce(p.province,p.city) is not null
      and p.goods_code ~ '^[A-Z]{3,5}$'
      and (
        p.payment_mode='paid_prepaid' or
        (p.payment_mode in ('cod_full','product_paid_delivery_cod')
          and p.delivery_fee>=0 and p.delivery_code ~ '^[A-Z]{3,5}$'
          and p.external_fee>=0 and (p.external_fee=0 or
            (p.external_collector=p.segment_id and p.external_code ~ '^[A-Z]{3,5}$'))
          and (p.payment_mode<>'cod_full' or
            (p.subtotal_local>=0 and p.total_price=p.subtotal_local
              and (p.discount=0 or p.reward_code in (p.goods_code,p.delivery_code))
              and (p.discount=0 or p.external_fee=0 or p.external_code=p.goods_code))))
      )
  )
  select a.id,a.carrier_id,jsonb_build_object(
    'order_id',a.id,'segment_id',a.segment_id,
    'order_code',coalesce(a.order_code::text,a.id::text),
    'company_id',a.carrier_id,'company_name',coalesce(nullif(a.shipping_snapshot->>'company_name',''),c.company_name,'شركة الشحن'),
    'recipient',a.recipient,'location',concat_ws(' / ',a.province,nullif(a.city,a.province)),
    'parcels',case when a.d->>'parcels_count' ~ '^[1-9][0-9]{0,5}$' then (a.d->>'parcels_count')::int else 1 end,
    'goods',jsonb_build_object('amount',a.goods_due,'currency',a.goods_code),
    'shipping',case when a.payment_mode='paid_prepaid' then '[]'::jsonb else
      jsonb_build_array(jsonb_build_object('currency',a.delivery_code,'amount',
        greatest(a.delivery_fee-case
          when a.payment_mode<>'cod_full' or a.reward_code<>a.delivery_code then 0
          when a.reward_code=a.goods_code then greatest(a.discount-a.subtotal_local-a.external_fee,0)
          else a.discount end,0))) ||
      case when a.external_fee>0 then jsonb_build_array(jsonb_build_object('currency',a.external_code,
        'amount',greatest(a.external_fee-a.external_discount,0))) else '[]'::jsonb end
    end
  ) || case when adjustment.amount>0 then jsonb_build_object('settlement_deduction',
    jsonb_build_object('amount',adjustment.amount,'currency',a.goods_code))
    else '{}'::jsonb end
  from amounts a
  left join private.vendor_handoff_deductions adjustment on adjustment.order_id=a.id and adjustment.store_id=p_store
  left join public.vendor_shipping_companies c on c.id=a.carrier_id and c.store_id=p_store;
$$;
revoke all on function private.vendor_shipping_handoff_candidates(uuid,text,uuid[]) from public, anon, authenticated;

create or replace function public.vendor_order_goods_amounts_v1(p_session_token text, p_order_ids uuid[])
returns jsonb
language sql volatile security definer
set search_path=pg_catalog,public,private,pg_temp
as $$
  with merchant as materialized (
    select private.require_vendor_session(p_session_token) as id
  ), scoped as (
    select o.id,
      case when s.id is not null and not exists (
        select 1 from public.order_store_segments other where other.order_id=o.id and other.id<>s.id
      ) then jsonb_build_object('amount',deduction.amount,'locked',handoff.confirmed_at is not null) end as handoff_deduction,
      coalesce(nullif(btrim(s.customer_snapshot->>'name'),''),
        nullif(btrim(s.customer_snapshot->>'customer_name'),''),
        nullif(btrim(d.details#>>'{customer,name}'),''),
        nullif(btrim(d.details->>'customer_name'),''),
        nullif(btrim(to_jsonb(o)->>'customer_name'),'')) as customer_name,
      case when s.id is null then o.total_price else s.subtotal_local end as subtotal,
      upper(trim(coalesce(nullif(s.currency,''),o.currency))) as currency,
      greatest(coalesce(o.reward_discount_amount,0),0) as discount,
      case upper(trim(coalesce(o.reward_discount_currency,'')))
        when 'TL' then 'TRY' when '$' then 'USD'
        else upper(trim(coalesce(o.reward_discount_currency,'')))
      end as discount_currency,
      (d.details->>'store_id'=m.id::text and (
        d.details->>'source'='local_store' or (
          d.details->>'source'='local_cart_bundle'
          and d.details->>'checkout_contract'='independent_vendor_orders'
          and coalesce(d.details->>'multi_store','false')='false'
        ))) is true and (
          s.id is null or (
            o.total_price=s.subtotal_local and not exists (
              select 1 from public.order_store_segments other
              where other.order_id=o.id and other.id<>s.id
            )
          )
        ) as owns_full_order
    from merchant m
    join public.orders o on o.id=any(p_order_ids[1:700])
    left join public.order_store_segments s on s.order_id=o.id and s.store_id=m.id
    left join private.vendor_handoff_deductions deduction on deduction.order_id=o.id and deduction.store_id=m.id
    left join private.vendor_shipping_handoff_items item on item.order_id=o.id
    left join private.vendor_shipping_handoffs handoff on handoff.id=item.handoff_id and handoff.store_id=m.id
    cross join lateral (select private.v94_jsonb_object(to_jsonb(o.details)) as details) d
    where s.id is not null or (
      d.details->>'source'='local_store' and d.details->>'store_id'=m.id::text
      and not exists (select 1 from public.order_store_segments other where other.order_id=o.id)
    )
  )
  select coalesce(jsonb_object_agg(id::text,jsonb_build_object(
    'amount', case when subtotal>=0 and currency ~ '^[A-Z]{3,5}$'
      and (discount=0 or discount_currency<>currency or owns_full_order)
      then greatest(subtotal-case when discount_currency=currency then discount else 0 end,0) end,
    'currency',currency,
    'customer_name',customer_name,
    'handoff_deduction',handoff_deduction
  )), '{}'::jsonb)
  from scoped;
$$;

revoke all on function public.vendor_order_goods_amounts_v1(text,uuid[]) from public,anon,authenticated;
grant execute on function public.vendor_order_goods_amounts_v1(text,uuid[]) to anon,authenticated;
notify pgrst,'reload schema';
commit;
