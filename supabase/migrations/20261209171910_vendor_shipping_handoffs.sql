begin;

create table private.vendor_shipping_handoffs (
  id uuid primary key,
  store_id uuid not null references public.local_stores(id),
  number bigint generated always as identity unique,
  company_id uuid not null,
  company_name text not null,
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  confirmed_at timestamptz
);
create index vendor_shipping_handoffs_store on private.vendor_shipping_handoffs(store_id, created_at desc);

create table private.vendor_shipping_handoff_items (
  handoff_id uuid not null references private.vendor_shipping_handoffs(id) on delete cascade,
  order_id uuid not null unique references public.orders(id),
  snapshot jsonb not null,
  primary key (handoff_id, order_id)
);
alter table private.vendor_shipping_handoffs enable row level security;
alter table private.vendor_shipping_handoff_items enable row level security;
revoke all on private.vendor_shipping_handoffs, private.vendor_shipping_handoff_items from public, anon, authenticated;

create function private.vendor_shipping_handoff_candidates(p_store uuid, p_token text, p_orders uuid[] default null)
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
  )
  from amounts a
  left join public.vendor_shipping_companies c on c.id=a.carrier_id and c.store_id=p_store;
$$;
revoke all on function private.vendor_shipping_handoff_candidates(uuid,text,uuid[]) from public, anon, authenticated;

create function public.vendor_shipping_handoff_v1(
  p_session_token text, p_action text, p_id uuid default null, p_company uuid default null,
  p_orders uuid[] default null, p_revision integer default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_store uuid := private.require_vendor_session(p_session_token);
  v_batch private.vendor_shipping_handoffs%rowtype;
  v_orders uuid[];
  v_items jsonb;
  v_result jsonb;
begin
  if p_action='badges' then
    if coalesce(cardinality(p_orders),0)>500 then raise exception 'HANDOFF_ORDER_LIMIT'; end if;
    return coalesce((
      select jsonb_object_agg(i.order_id,jsonb_build_object('id',h.id,'number',h.number,'confirmed_at',h.confirmed_at))
      from private.vendor_shipping_handoff_items i join private.vendor_shipping_handoffs h on h.id=i.handoff_id
      where h.store_id=v_store and i.order_id=any(p_orders)
    ),'{}'::jsonb);
  elsif p_action='list' then
    return jsonb_build_object('ready',coalesce((
      select jsonb_agg(c.snapshot order by c.snapshot->>'order_code' desc)
      from private.vendor_shipping_handoff_candidates(v_store,p_session_token) c
      where not exists (select 1 from private.vendor_shipping_handoff_items i where i.order_id=c.order_id)
    ),'[]'::jsonb),'batches',coalesce((
      select jsonb_agg(to_jsonb(h)-'store_id' order by h.number desc)
      from private.vendor_shipping_handoffs h where h.store_id=v_store
    ),'[]'::jsonb));
  end if;

  if p_action not in ('get','save','confirm','delete') or p_action is null or p_id is null then
    raise exception 'HANDOFF_ACTION_INVALID';
  end if;
  if p_action<>'get' then
    perform pg_advisory_xact_lock(hashtextextended('vendor_shipping_handoff:'||v_store::text,0));
  end if;
  select * into v_batch from private.vendor_shipping_handoffs where id=p_id and store_id=v_store;

  if p_action='delete' then
    if v_batch.id is null then return null; end if;
    if v_batch.confirmed_at is not null or v_batch.revision is distinct from p_revision then
      raise exception 'HANDOFF_DRAFT_CHANGED';
    end if;
    delete from private.vendor_shipping_handoffs where id=p_id and store_id=v_store;
    return null;
  end if;

  if p_action='save' or (p_action='confirm' and v_batch.confirmed_at is null) then
    if v_batch.id is null and (p_action='confirm' or p_revision is not null) then raise exception 'HANDOFF_NOT_FOUND'; end if;
    if v_batch.id is not null and (v_batch.confirmed_at is not null or
      (v_batch.revision is distinct from p_revision and not (p_action='save' and p_revision is null and v_batch.revision=1))) then
      raise exception 'HANDOFF_DRAFT_CHANGED';
    end if;
    if p_action='confirm' then
      p_company := v_batch.company_id;
      select array_agg(order_id) into p_orders from private.vendor_shipping_handoff_items where handoff_id=p_id;
    end if;
    if p_company is null or coalesce(cardinality(p_orders),0) not between 1 and 200 then
      raise exception 'HANDOFF_SELECTION_INVALID';
    end if;
    select array_agg(distinct id order by id) into v_orders from unnest(p_orders) id where id is not null;
    if cardinality(v_orders) is distinct from cardinality(p_orders) then raise exception 'HANDOFF_SELECTION_INVALID'; end if;
    if exists(select 1 from private.vendor_shipping_handoff_items where order_id=any(v_orders) and handoff_id<>p_id) then
      raise exception 'HANDOFF_ORDER_ALREADY_ASSIGNED';
    end if;
    if p_action='confirm' then
      perform 1 from public.orders where id=any(v_orders) order by id for share;
    end if;
    select jsonb_agg(snapshot order by order_id) into v_items
    from private.vendor_shipping_handoff_candidates(v_store,p_session_token,v_orders) where company_id=p_company;
    if coalesce(jsonb_array_length(v_items),0)<>cardinality(v_orders) then
      raise exception 'HANDOFF_ORDER_NOT_READY';
    end if;
    if p_action='confirm' then
      if v_items is distinct from (select jsonb_agg(snapshot order by order_id)
        from private.vendor_shipping_handoff_items where handoff_id=p_id) then
        raise exception 'HANDOFF_REVIEW_UPDATED';
      end if;
      update private.vendor_shipping_handoffs set confirmed_at=now(),revision=revision+1 where id=p_id;
    elsif v_batch.id is not null and p_revision is null then
      if p_company<>v_batch.company_id or v_items is distinct from (select jsonb_agg(snapshot order by order_id)
        from private.vendor_shipping_handoff_items where handoff_id=p_id) then
        raise exception 'HANDOFF_DRAFT_CHANGED';
      end if;
    else
      if v_batch.id is null then
        insert into private.vendor_shipping_handoffs(id,store_id,company_id,company_name)
        values(p_id,v_store,p_company,v_items#>>'{0,company_name}');
      else
        update private.vendor_shipping_handoffs set company_id=p_company,
          company_name=v_items#>>'{0,company_name}',revision=revision+1 where id=p_id;
        delete from private.vendor_shipping_handoff_items where handoff_id=p_id;
      end if;
      insert into private.vendor_shipping_handoff_items(handoff_id,order_id,snapshot)
      select p_id,(item->>'order_id')::uuid,item from jsonb_array_elements(v_items) item;
    end if;
  end if;

  select to_jsonb(h)-'store_id'||jsonb_build_object('items',coalesce((
    select jsonb_agg(i.snapshot order by i.snapshot->>'order_code') from private.vendor_shipping_handoff_items i where i.handoff_id=h.id
  ),'[]'::jsonb)) into v_result
  from private.vendor_shipping_handoffs h where h.id=p_id and h.store_id=v_store;
  if v_result is null then raise exception 'HANDOFF_NOT_FOUND'; end if;
  return v_result;
end;
$$;
revoke all on function public.vendor_shipping_handoff_v1(text,text,uuid,uuid,uuid[],integer) from public, anon, authenticated;
grant execute on function public.vendor_shipping_handoff_v1(text,text,uuid,uuid,uuid[],integer) to anon, authenticated;

notify pgrst,'reload schema';
commit;
