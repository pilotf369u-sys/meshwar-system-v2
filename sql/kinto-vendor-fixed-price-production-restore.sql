-- Captured before migration; restore price code, leaving the additive field and public view for cached clients.
BEGIN;
UPDATE public.local_stores SET fixed_price_addition=0 WHERE fixed_price_addition<>0;
REVOKE EXECUTE ON FUNCTION public.vendor_set_fixed_price_addition_v1(text,numeric) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION private.kinto_deals_v1_gift_line_g5e(p_campaign_id uuid, p_store_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
 v_c public.kinto_deals_v1_campaigns%rowtype;
 v_p public.local_products%rowtype;
 v_s public.local_stores%rowtype;
 v_price numeric;
begin
 select * into v_c from public.kinto_deals_v1_campaigns
 where id=p_campaign_id;
 if not found or v_c.store_id is distinct from p_store_id
  or v_c.gift_product_id is null or v_c.kind not in ('choose_n','buy_n') then
  raise exception 'DEALS_GIFT_CAMPAIGN_INVALID' using errcode='22023';end if;
 select * into v_p from public.local_products
 where id=v_c.gift_product_id and store_id=v_c.store_id;
 if not found or coalesce(v_p.is_out_of_stock,false)
  or (v_p.stock_quantity is not null and v_p.stock_quantity<1) then
  raise exception 'DEALS_GIFT_OUT_OF_STOCK' using errcode='P0001';end if;
 select * into v_s from public.local_stores where id=v_c.store_id;
 if not found or lower(coalesce(v_s.status,''))<>'active'
  or coalesce(v_s.exchange_rate,0)<=0
  or coalesce(v_s.commission_rate,10)<0
  or coalesce(v_s.commission_rate,10)>=100
  or coalesce(v_p.discount_price,v_p.base_price) is null
  or coalesce(v_p.discount_price,v_p.base_price)<0 then
  raise exception 'DEALS_GIFT_PRICING_UNAVAILABLE' using errcode='P0001';end if;
 v_price:=ceil(((coalesce(v_p.discount_price,v_p.base_price)::numeric/
  (1-coalesce(v_s.commission_rate,10)::numeric/100))*
  v_s.exchange_rate::numeric)/250)*250;
 return jsonb_build_object(
  'store_id',v_c.store_id,'store_name',v_s.store_name,
  'product_id',v_p.id,'product_name',v_p.product_name,
  'product_image',v_p.image_url,
  'selected_options',v_c.gift_selected_options,
  'quantity',1,'unit_price_local',0,'line_total_local',0,
  'currency',coalesce(nullif(v_s.exchange_target_currency,''),
   nullif(v_s.default_currency,''),'IQD'),
  'is_deal_gift',true,'deal_campaign_id',v_c.id,
  'gift_original_unit_price_local',v_price,
  'gift_discount_local',v_price,
  'pricing_snapshot',jsonb_build_object(
   'pricing_version','iqd_ceil_250_v2',
   'original_customer_price_local',v_price,
   'gift_discount_percent',100,'gift_net_price_local',0,
   'captured_at',now()));
end;
$function$
;

CREATE OR REPLACE FUNCTION private.kinto_payment_p5_quote_v1(p_customer uuid, p_items jsonb, p_coupon_points jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private', 'auth', 'extensions', 'pg_temp'
AS $function$
declare v_lines jsonb; v_currencies jsonb; v_currency_count integer; v_total numeric; v_coupon_total numeric:=0; v_currency text; v_store record; v_points bigint; v_coupon_count integer; v_coupon_unit bigint; v_need integer; v_coupons jsonb:='{}'::jsonb;
begin
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items)<1 or jsonb_array_length(p_items)>100
   or jsonb_typeof(coalesce(p_coupon_points,'{}'::jsonb)) is distinct from 'object' then raise exception 'PAYMENT_P5_INVALID_CART' using errcode='22023'; end if;
 if exists(select 1 from jsonb_array_elements(p_items) x(item) where private.v94_uuid(x.item->>'store_id') is null
   or private.v94_uuid(x.item->>'product_id') is null or private.v94_numeric(x.item->>'quantity',0)<>trunc(private.v94_numeric(x.item->>'quantity',0))
   or private.v94_numeric(x.item->>'quantity',0)<1 or private.v94_numeric(x.item->>'quantity',0)>1000
   or jsonb_typeof(coalesce(x.item->'selected_options','{}'::jsonb)) is distinct from 'object') then raise exception 'PAYMENT_P5_INVALID_LINE' using errcode='22023'; end if;
 if exists(select 1 from jsonb_array_elements(p_items) x(item) join public.local_products p on p.id=private.v94_uuid(x.item->>'product_id')
      and p.store_id=private.v94_uuid(x.item->>'store_id') where not private.kinto_payment_options_valid_p4(p.options,coalesce(x.item->'selected_options','{}'::jsonb)))
   or exists(select 1 from jsonb_array_elements(p_items) x(item) left join public.local_products p on p.id=private.v94_uuid(x.item->>'product_id')
      and p.store_id=private.v94_uuid(x.item->>'store_id') where p.id is null) then raise exception 'PAYMENT_P5_INVALID_VARIANT' using errcode='22023'; end if;

 with priced as (
  select s.id store_id,s.store_name,upper(coalesce(nullif(s.exchange_target_currency,''),nullif(s.default_currency,''),'IQD')) currency,
   p.id product_id,p.product_name,p.image_url,coalesce(x.item->'selected_options','{}'::jsonb) selected_options,
   private.v94_numeric(x.item->>'quantity',1)::integer quantity,
   (coalesce(p.discount_price,p.base_price)::numeric/(1-coalesce(s.commission_rate,10)::numeric/100)) customer_price_usd,
   ceil(((coalesce(p.discount_price,p.base_price)::numeric/(1-coalesce(s.commission_rate,10)::numeric/100))*s.exchange_rate::numeric)/250)*250 unit_price_local
  from jsonb_array_elements(p_items) x(item) join public.local_products p on p.id=private.v94_uuid(x.item->>'product_id') and p.store_id=private.v94_uuid(x.item->>'store_id')
  join public.local_stores s on s.id=p.store_id where lower(coalesce(s.status,''))='active' and not coalesce(p.is_out_of_stock,false)
    and coalesce(s.commission_rate,10)>=0 and coalesce(s.commission_rate,10)<100 and coalesce(s.exchange_rate,0)>0
    and coalesce(p.discount_price,p.base_price)>=0
 )
 select jsonb_agg(jsonb_build_object('store_id',store_id,'store_name',store_name,'product_id',product_id,'product_name',product_name,
       'product_image',image_url,'selected_options',selected_options,'quantity',quantity,'unit_price_local',unit_price_local,
       'line_total_local',unit_price_local*quantity,'currency',currency,'pricing_snapshot',jsonb_build_object('pricing_version','iqd_ceil_250_v2',
       'customer_price_usd',customer_price_usd)) order by store_id,product_id),
       jsonb_agg(distinct currency),sum(unit_price_local*quantity)
 into v_lines,v_currencies,v_total from priced;
 if v_lines is null or jsonb_array_length(v_lines)<>jsonb_array_length(p_items) then raise exception 'PAYMENT_P5_PRODUCT_UNAVAILABLE' using errcode='P0001'; end if;
 select count(distinct upper(coalesce(nullif(s.exchange_target_currency,''),nullif(s.default_currency,''),'IQD')))
 into v_currency_count from jsonb_array_elements(p_items) x(item) join public.local_products p on p.id=(x.item->>'product_id')::uuid
 join public.local_stores s on s.id=p.store_id;
 if v_currency_count<>1 then raise exception 'PAYMENT_P5_MIXED_CURRENCY_MANUAL_REQUIRED' using errcode='P0001'; end if;
 v_currency:=v_currencies->>0;
 if exists(select 1 from jsonb_object_keys(coalesce(p_coupon_points,'{}'::jsonb)) k where private.v94_uuid(k) is null) then raise exception 'PAYMENT_P5_COUPON_STORE_INVALID'; end if;
 for v_store in select distinct (x->>'store_id')::uuid store_id from jsonb_array_elements(v_lines) x loop
   v_points:=coalesce((p_coupon_points->>v_store.store_id::text)::bigint,0);
   if v_points not in (0,1000,3000,5000) then raise exception 'PAYMENT_P5_COUPON_TIER_INVALID'; end if;
   if v_points>0 then
     if v_currency<>'IQD' then raise exception 'PAYMENT_P5_COUPON_CURRENCY_INVALID'; end if;
     if v_points>floor((select sum((x->>'line_total_local')::numeric) from jsonb_array_elements(v_lines) x where (x->>'store_id')::uuid=v_store.store_id)*0.10) then raise exception 'PAYMENT_P5_COUPON_CAP'; end if;
     select coupon_unit into v_coupon_unit from public.kinto_loyalty_settings where id=1;
     if coalesce(v_coupon_unit,0)<1 then raise exception 'PAYMENT_P5_COUPON_SETTINGS_INVALID'; end if;
     v_need:=(v_points/v_coupon_unit)::integer;
     if v_points%v_coupon_unit<>0 then raise exception 'PAYMENT_P5_COUPON_TIER_INVALID'; end if;
     select count(*) into v_coupon_count from public.kinto_loyalty_coupons q where q.customer_id=p_customer::text
       and q.currency=v_currency and q.status='active' and q.expires_at>now()
       and not exists(select 1 from private.kinto_payment_coupon_holds_p5 h where h.coupon_id=q.id)
       and ((q.campaign_id is null and q.store_id=v_store.store_id::text) or (q.campaign_id is not null and exists(
         select 1 from public.kinto_campaign_stores cs join public.kinto_campaigns ca on ca.id=cs.campaign_id
         where cs.campaign_id=q.campaign_id and cs.store_id=v_store.store_id::text and ca.status<>'cancelled')));
     if v_coupon_count<v_need then raise exception 'PAYMENT_P5_COUPON_NOT_AVAILABLE' using errcode='P0001'; end if;
     v_coupon_total:=v_coupon_total+v_points;
   end if;
   v_coupons:=v_coupons||jsonb_build_object(v_store.store_id::text,v_points);
 end loop;
 return jsonb_build_object('currency',v_currency,'amount',v_total-v_coupon_total,'lines',v_lines,'coupon_points',v_coupons,
   'input_items',p_items,'shipping_included',false,'shipping_note','الشحن غير مشمول ويُحدد لاحقاً');
end;
$function$
;

CREATE OR REPLACE FUNCTION public.checkout_independent_vendor_orders(p_customer_id uuid, p_customer_name text, p_customer_phone text, p_items jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_checkout_group_id uuid := gen_random_uuid();
  v_customer jsonb := '{}'::jsonb;
  v_customer_name text;
  v_customer_phone text;
  v_store record;
  v_order public.orders%rowtype;
  v_result jsonb := '[]'::jsonb;
  v_input_count integer;
  v_valid_count integer;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'CHECKOUT_ITEMS_MUST_BE_ARRAY' using errcode = '22023';
  end if;

  v_input_count := jsonb_array_length(p_items);
  if v_input_count < 1 or v_input_count > 100 then
    raise exception 'CHECKOUT_ITEM_COUNT_INVALID' using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_items) x(item)
    where private.v94_uuid(x.item ->> 'store_id') is null
       or private.v94_uuid(x.item ->> 'product_id') is null
       or private.v94_numeric(x.item ->> 'quantity', 0) <> trunc(private.v94_numeric(x.item ->> 'quantity', 0))
       or private.v94_numeric(x.item ->> 'quantity', 0) < 1
       or private.v94_numeric(x.item ->> 'quantity', 0) > 1000
  ) then
    raise exception 'CHECKOUT_ITEM_INVALID' using errcode = '22023';
  end if;

  select count(*)
    into v_valid_count
  from jsonb_array_elements(p_items) x(item)
  join public.local_products p
    on p.id = private.v94_uuid(x.item ->> 'product_id')
   and p.store_id = private.v94_uuid(x.item ->> 'store_id')
  join public.local_stores s
    on s.id = p.store_id
   and lower(coalesce(s.status, '')) = 'active'
  where coalesce(p.is_out_of_stock, false) = false
    and coalesce(p.discount_price, p.base_price) is not null
    and coalesce(p.discount_price, p.base_price) >= 0
    and coalesce(s.commission_rate, 10) >= 0
    and coalesce(s.commission_rate, 10) < 100
    and coalesce(s.exchange_rate, 0) > 0;

  if v_valid_count <> v_input_count then
    raise exception 'CHECKOUT_PRODUCT_OR_STORE_UNAVAILABLE' using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from (
      select
        p.id,
        p.stock_quantity,
        sum(private.v94_numeric(x.item ->> 'quantity', 0)) as requested
      from jsonb_array_elements(p_items) x(item)
      join public.local_products p
        on p.id = private.v94_uuid(x.item ->> 'product_id')
       and p.store_id = private.v94_uuid(x.item ->> 'store_id')
      group by p.id, p.stock_quantity
    ) q
    where q.stock_quantity is not null and q.requested > q.stock_quantity
  ) then
    raise exception 'CHECKOUT_INSUFFICIENT_STOCK' using errcode = 'P0001';
  end if;

  if p_customer_id is not null then
    select coalesce(to_jsonb(c), '{}'::jsonb)
      into v_customer
    from public.customers c
    where c.id = p_customer_id
    limit 1;

    if v_customer is null or v_customer = '{}'::jsonb then
      raise exception 'CHECKOUT_CUSTOMER_NOT_FOUND' using errcode = 'P0002';
    end if;
  end if;

  v_customer_name := coalesce(
    nullif(trim(v_customer ->> 'name'), ''),
    nullif(trim(p_customer_name), ''),
    'ضيف'
  );
  v_customer_phone := coalesce(
    nullif(trim(v_customer ->> 'phone'), ''),
    nullif(trim(p_customer_phone), ''),
    ''
  );

  for v_store in
    with priced as (
      select
        x.ordinality,
        s.id as store_id,
        s.store_name,
        coalesce(nullif(s.exchange_target_currency, ''), nullif(s.default_currency, ''), 'IQD') as currency,
        coalesce(s.commission_rate, 10)::numeric as commission_rate,
        s.exchange_rate::numeric as exchange_rate,
        p.id as product_id,
        p.product_name,
        p.image_url,
        p.options,
        private.v94_numeric(x.item ->> 'quantity', 1)::integer as quantity,
        coalesce(p.discount_price, p.base_price)::numeric as vendor_price,
        (coalesce(p.discount_price, p.base_price)::numeric /
          (1 - coalesce(s.commission_rate, 10)::numeric / 100)) as customer_price_usd,
        ceil(((coalesce(p.discount_price, p.base_price)::numeric /
          (1 - coalesce(s.commission_rate, 10)::numeric / 100)) * s.exchange_rate::numeric) / 250) * 250 as unit_price_local,
        coalesce(x.item -> 'selected_options', '{}'::jsonb) as selected_options
      from jsonb_array_elements(p_items) with ordinality x(item, ordinality)
      join public.local_products p
        on p.id = private.v94_uuid(x.item ->> 'product_id')
       and p.store_id = private.v94_uuid(x.item ->> 'store_id')
      join public.local_stores s on s.id = p.store_id
    )
    select
      store_id,
      max(store_name) as store_name,
      max(currency) as currency,
      count(*)::integer as item_count,
      sum(quantity)::integer as quantity_total,
      sum(unit_price_local * quantity)::numeric as subtotal_local,
      jsonb_agg(
        jsonb_build_object(
          'store_id', store_id,
          'store_name', store_name,
          'product_id', product_id,
          'product_name', product_name,
          'product_image', image_url,
          'selected_options', selected_options,
          'quantity', quantity,
          'unit_price_local', unit_price_local,
          'line_total_local', unit_price_local * quantity,
          'currency', currency,
          'pricing_snapshot', jsonb_build_object(
            'pricing_version', 'iqd_ceil_250_v2',
            'vendor_price_usd', vendor_price,
            'customer_price_usd', customer_price_usd,
            'commission_rate', commission_rate,
            'exchange_rate', exchange_rate,
            'captured_at', now()
          )
        ) order by ordinality
      ) as items,
      (jsonb_agg(image_url order by ordinality) ->> 0) as first_image
    from priced
    group by store_id
    order by min(ordinality)
  loop
    insert into public.orders (
      customer_id,
      customer_name,
      customer_phone,
      total_price,
      currency,
      details,
      order_url,
      image_url,
      status
    ) values (
      p_customer_id,
      v_customer_name,
      v_customer_phone,
      v_store.subtotal_local,
      v_store.currency,
      jsonb_build_object(
        'source', 'local_cart_bundle',
        'bundle_version', 'v97-independent-vendor-order-1',
        'checkout_contract', 'independent_vendor_orders',
        'checkout_group_id', v_checkout_group_id,
        'multi_store', false,
        'store_id', v_store.store_id,
        'store_name', v_store.store_name,
        'customer_scope_id', coalesce(p_customer_id::text, 'guest'),
        'customer_scope_type', case when p_customer_id is null then 'guest' else 'customer' end,
        'items', v_store.items,
        'stores', jsonb_build_array(jsonb_build_object(
          'store_id', v_store.store_id,
          'store_name', v_store.store_name,
          'item_count', v_store.item_count,
          'quantity', v_store.quantity_total,
          'subtotal_local', v_store.subtotal_local,
          'currency', v_store.currency
        )),
        'store_statuses', jsonb_build_object(v_store.store_id::text, 'بانتظار التسديد'),
        'item_count', v_store.item_count,
        'quantity', v_store.quantity_total,
        'requested_quantity', v_store.quantity_total,
        'customer_total_local', v_store.subtotal_local,
        'local_currency', v_store.currency,
        'shipping_mode', 'vendor_managed_phase2',
        'delivery_fee_local', 0,
        'cancellation_policy', 'pre_payment_only',
        'submitted_at', now(),
        'bundle_locked', true
      ),
      'customer-dashboard.html',
      v_store.first_image,
      'انتظار رد الموظف'
    )
    returning * into v_order;

    v_result := v_result || jsonb_build_array(jsonb_build_object(
      'id', v_order.id,
      'order_code', v_order.order_code,
      'store_id', v_store.store_id,
      'store_name', v_store.store_name,
      'total_price', v_store.subtotal_local,
      'currency', v_store.currency,
      'status', v_order.status
    ));
  end loop;

  return jsonb_build_object(
    'checkout_group_id', v_checkout_group_id,
    'order_count', jsonb_array_length(v_result),
    'orders', v_result
  );
end;
$function$
;

CREATE OR REPLACE VIEW private.watch_prices_v1 AS  WITH rates AS (
         SELECT p.id,
            p.store_id,
            p.product_name,
            s.store_name,
            p.options -> 'pricing'::text AS snap,
            COALESCE(p.discount_price, p.base_price) AS v,
                CASE
                    WHEN s.commission_rate >= 0::numeric AND s.commission_rate < 100::numeric THEN s.commission_rate
                    ELSE 10::numeric
                END AS c,
                CASE
                    WHEN s.exchange_rate > 0::numeric THEN s.exchange_rate
                    ELSE 1::numeric
                END AS r
           FROM local_products p
             JOIN kinto_local_stores_public_v1 s ON s.id = p.store_id
          WHERE s.status = 'active'::text AND s.is_active IS NOT FALSE
        )
 SELECT id,
    store_id,
    product_name,
    store_name,
        CASE
            WHEN (snap ->> 'pricing_version'::text) = 'iqd_ceil_250_v2'::text AND (snap -> 'vendor_price_usd'::text) = to_jsonb(v) AND (snap -> 'commission_rate'::text) = to_jsonb(c) AND (snap -> 'exchange_rate'::text) = to_jsonb(r) AND jsonb_typeof(snap -> 'customer_price_local'::text) = 'number'::text THEN ceil((snap ->> 'customer_price_local'::text)::numeric)
            ELSE ceil(v * 100::numeric / ((100::numeric - c) * 250::numeric) * r) * 250::numeric
        END AS price
   FROM rates
  WHERE v > 0::numeric;
NOTIFY pgrst,'reload schema';
COMMIT;
-- Original public view (retained with extra zero-valued column for cached clients):
/*  SELECT id,
    store_name,
    logo_url,
    username,
    phone,
    country,
    governorate,
    store_type,
    specialty,
    default_currency,
    commission_rate,
    status,
    created_at,
    exchange_rate,
    exchange_base_currency,
    exchange_target_currency,
    store_url,
    profit_margin_percent,
    is_active
   FROM local_stores; */
