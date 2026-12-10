begin;

create or replace function public.vendor_order_goods_amounts_v1(p_session_token text, p_order_ids uuid[])
returns jsonb
language sql volatile security definer
set search_path=pg_catalog,public,private,pg_temp
as $$
  with merchant as materialized (
    select private.require_vendor_session(p_session_token) as id
  ), scoped as (
    select o.id,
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
    'customer_name',customer_name
  )), '{}'::jsonb)
  from scoped;
$$;

revoke all on function public.vendor_order_goods_amounts_v1(text,uuid[]) from public,anon,authenticated;
grant execute on function public.vendor_order_goods_amounts_v1(text,uuid[]) to anon,authenticated;
notify pgrst,'reload schema';
commit;
