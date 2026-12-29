-- COD settlement direction only: preserve order rows, snapshot, rates, costs and archived statements.
begin;

-- Actual full collection by the merchant; p5 electronic proof takes precedence.
create function private.vendor_merchant_collects_cod_v1(
  p_order_id uuid, p_customer_id text, p_delivery_payment_type text
) returns boolean
language sql stable
set search_path=pg_catalog,public,private,pg_temp
as $$
  select coalesce(p_delivery_payment_type='cod_full',false)
    and not exists (
      select 1 from private.kinto_payments_p5 p
      join private.kinto_payment_attempts_p4 a
        on a.id=p.attempt_id and a.customer_id=p.customer_id and a.status='succeeded'
      where p.status='paid' and p.payment_kind='cart'
        and p.customer_id=p_customer_id and p_order_id=any(p.order_ids)
    );
$$;
revoke all on function private.vendor_merchant_collects_cod_v1(uuid,text,text) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.admin_list_vendor_finance_v161(p_session_token text)
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
  with actor as (
    select private.require_admin_session_v147(p_session_token)
  ),
  rows as (
    select
      s.id as segment_id,
      s.store_id,
      s.store_name_snapshot,
      o.id as order_id,
      o.order_code,
      o.created_at,
      s.subtotal_local,
      s.currency,
      s.vendor_payment_status,
      s.commission_snapshot
    from public.order_store_segments s
    join public.orders o on o.id = s.order_id
    cross join actor
    where o.status = 'تم التسليم'
      and not private.vendor_merchant_collects_cod_v1(o.id, o.customer_id, o.delivery_payment_type)
      and s.commission_snapshot ->> 'version' = 'v161'
  )
  select coalesce(
    jsonb_agg(to_jsonb(rows) order by created_at desc),
    '[]'::jsonb
  )
  from rows;
$function$;

CREATE OR REPLACE FUNCTION public.admin_list_vendor_finance_v163(p_session_token text)
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
  with actor as (
    select private.require_admin_session_v147(p_session_token)
  ),
  rows as (
    select
      s.id segment_id,
      s.store_id,
      s.store_name_snapshot,
      o.id order_id,
      o.order_code,
      o.created_at,
      s.subtotal_local,
      s.currency,
      s.vendor_payment_status,
      s.commission_snapshot,
      s.vendor_settlement_archive_id
    from public.order_store_segments s
    join public.orders o on o.id = s.order_id
    cross join actor
    where o.status = 'تم التسليم'
      and not private.vendor_merchant_collects_cod_v1(o.id, o.customer_id, o.delivery_payment_type)
      and s.commission_snapshot->>'version' = 'v161'
      and s.vendor_settlement_archive_id is null
  )
  select coalesce(jsonb_agg(to_jsonb(rows) order by created_at desc), '[]'::jsonb)
  from rows
$function$;

CREATE OR REPLACE FUNCTION public.admin_save_vendor_finance_v161(p_session_token text, p_segment_id uuid, p_other numeric, p_payment_status text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  snap jsonb;
  gross numeric;
  rate numeric;
  status text := case
    when lower(trim(coalesce(p_payment_status, ''))) in ('paid', 'مدفوع', 'settled')
      then 'paid'
    else 'pending'
  end;
begin
  perform private.require_admin_session_v147(p_session_token);

  if coalesce(p_other, -1) < 0 then
    raise exception 'V161_OTHER_INVALID';
  end if;

  select commission_snapshot
    into snap
  from public.order_store_segments
  where id = p_segment_id
  for update;

  if exists (
    select 1 from public.order_store_segments s join public.orders o on o.id=s.order_id
    where s.id=p_segment_id and private.vendor_merchant_collects_cod_v1(o.id, o.customer_id, o.delivery_payment_type)
  ) then
    raise exception 'COD_MERCHANT_COLLECTION_NOT_VENDOR_PAYOUT';
  end if;

  if coalesce(snap ->> 'version', '') <> 'v161' then
    raise exception 'V161_SEGMENT_NOT_FOUND';
  end if;

  gross := coalesce((snap ->> 'gross_amount')::numeric, 0);
  rate := coalesce((snap ->> 'commission_rate')::numeric, 0);

  snap := snap || jsonb_build_object(
    'other_deductions', p_other,
    'vendor_payment_status', status,
    'net_amount', round(gross - (gross * rate / 100) - p_other, 2),
    'vendor_paid_at', case when status = 'paid' then now() else null end
  );

  update public.order_store_segments
  set
    commission_snapshot = snap,
    vendor_payment_status = status,
    updated_at = now()
  where id = p_segment_id;

  return snap;
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_archive_vendor_settlement_v163(p_session_token text, p_store_id uuid, p_segment_ids uuid[], p_platform_logo_url text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_store record;
  v_rows jsonb;
  v_count integer;
  v_gross numeric;
  v_commission numeric;
  v_other numeric;
  v_net numeric;
  v_id uuid := gen_random_uuid();
  v_no text;
begin
  perform private.require_admin_session_v147(p_session_token);

  if p_store_id is null
     or coalesce(array_length(p_segment_ids, 1), 0) = 0 then
    raise exception 'V163_ARCHIVE_SELECTION_REQUIRED';
  end if;

  select id, store_name, logo_url
  into v_store
  from public.local_stores
  where id = p_store_id;

  if not found then
    raise exception 'V163_STORE_NOT_FOUND';
  end if;

  select
    count(*),
    coalesce(sum(coalesce((commission_snapshot->>'gross_amount')::numeric, subtotal_local, 0)), 0),
    coalesce(sum(coalesce((commission_snapshot->>'commission_amount')::numeric, 0)), 0),
    coalesce(sum(coalesce((commission_snapshot->>'other_deductions')::numeric, 0)), 0)
  into v_count, v_gross, v_commission, v_other
  from (
    select *
    from public.order_store_segments
    where id = any(p_segment_ids)
      and store_id = p_store_id
      and vendor_settlement_archive_id is null
      and vendor_payment_status = 'paid'
      and commission_snapshot->>'version' = 'v161'
      and not exists (
        select 1 from public.orders o
        where o.id=order_store_segments.order_id
          and private.vendor_merchant_collects_cod_v1(o.id, o.customer_id, o.delivery_payment_type)
      )
    for update
  ) locked;

  if v_count <> array_length(p_segment_ids, 1) then
    raise exception 'V163_ONLY_UNARCHIVED_PAID_V161_SEGMENTS_ALLOWED';
  end if;

  v_net := round(v_gross - v_commission - v_other, 2);
  v_no := 'KINTO-STL-' || to_char(now(), 'YYYYMMDD')
    || '-' || upper(substr(replace(v_id::text, '-', ''), 1, 8));

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'segment_id', s.id,
        'order_id', s.order_id,
        'order_code', o.order_code,
        'order_date', o.created_at,
        'paid_at', s.commission_snapshot->>'vendor_paid_at',
        'gross_amount', coalesce((s.commission_snapshot->>'gross_amount')::numeric, s.subtotal_local, 0),
        'commission_rate', coalesce((s.commission_snapshot->>'commission_rate')::numeric, 0),
        'commission_amount', coalesce((s.commission_snapshot->>'commission_amount')::numeric, 0),
        'other_deductions', coalesce((s.commission_snapshot->>'other_deductions')::numeric, 0),
        'net_amount', round(
          coalesce((s.commission_snapshot->>'gross_amount')::numeric, s.subtotal_local, 0)
          - coalesce((s.commission_snapshot->>'commission_amount')::numeric, 0)
          - coalesce((s.commission_snapshot->>'other_deductions')::numeric, 0),
          2
        )
      )
      order by o.created_at
    ),
    '[]'::jsonb
  )
  into v_rows
  from public.order_store_segments s
  join public.orders o on o.id = s.order_id
  where s.id = any(p_segment_ids);

  insert into public.vendor_settlement_archives_v163 (
    id, statement_no, store_id, store_name_snapshot,
    store_logo_url_snapshot, platform_logo_url_snapshot,
    currency, gross_amount, commission_amount,
    other_deductions, net_amount, order_count,
    segment_ids, created_by
  )
  values (
    v_id, v_no, p_store_id, v_store.store_name,
    v_store.logo_url, nullif(trim(coalesce(p_platform_logo_url, '')), ''),
    'IQD', v_gross, v_commission, v_other, v_net,
    v_count, v_rows, null
  );

  update public.order_store_segments
  set vendor_settlement_archive_id = v_id,
      updated_at = now()
  where id = any(p_segment_ids);

  return (
    select to_jsonb(a)
    from public.vendor_settlement_archives_v163 a
    where a.id = v_id
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.vendor_dashboard_summary_v166(p_session_token text)
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
with identity as (
  select private.require_vendor_session(p_session_token) sid
),
rows as (
  select
    r.*,
    s.vendor_payment_status,
    s.vendor_settlement_archive_id,
    private.vendor_merchant_collects_cod_v1(o.id, o.customer_id, o.delivery_payment_type) as merchant_collects_cod,
    (r.financial->>'gross_amount')::numeric sales,
    (r.financial->>'commission_amount')::numeric commission,
    (r.financial->>'other_deductions')::numeric other,
    (r.financial->>'net_amount')::numeric net
  from identity i
  cross join lateral
    private.vendor_profit_rows_v165(i.sid, '', null, null) r
  join public.order_store_segments s
    on s.id = r.segment_id
   and s.store_id = i.sid
  join public.orders o on o.id=s.order_id
),
checked as (
  select *,
    coalesce(
      sales is not null
      and commission is not null
      and other is not null
      and net is not null
      and abs(sales - commission - other - net) <= 0.011,
      false
    ) financial_ready
  from rows
),
totals as (
  select
    currency,
    count(*) orders,
    count(*) filter (
      where not (
        financial_ready
        and cost_frozen
        and coalesce(total_cost_local >= 0, false)
      )
    ) incomplete_orders,
    count(*) filter (
      where not financial_ready
    ) invalid_financial_orders,
    coalesce(sum(sales) filter (
      where financial_ready
    ), 0) sales,
    coalesce(sum(commission) filter (
      where financial_ready
    ), 0) commission,
    coalesce(sum(net) filter (
      where financial_ready
        and (
          vendor_settlement_archive_id is not null
          or (vendor_payment_status = 'paid' and not merchant_collects_cod)
        )
    ), 0) paid,
    coalesce(sum(net) filter (
      where financial_ready
        and vendor_settlement_archive_id is null
        and not merchant_collects_cod
        and vendor_payment_status is distinct from 'paid'
    ), 0) pending,
    coalesce(sum(net - total_cost_local - expense_total) filter (
      where financial_ready
        and cost_frozen
        and total_cost_local >= 0
    ), 0) profit
  from checked
  group by currency
)
select jsonb_build_object(
  'currencies',
  coalesce(
    jsonb_agg(to_jsonb(totals) order by currency),
    '[]'::jsonb
  )
)
from totals
$function$;

-- Separate read-only statement; no payout status or commission collection writes.
create function public.admin_list_vendor_cod_commission_v1(p_session_token text)
returns jsonb
language plpgsql
security definer
set search_path=pg_catalog,public,private,pg_temp
as $$
declare result jsonb;
begin
  perform private.require_admin_session_v147(p_session_token);
  select coalesce(jsonb_agg(to_jsonb(rows) order by rows.created_at desc, rows.segment_id),'[]'::jsonb)
  into result
  from (
    select s.id as segment_id, s.store_id, s.store_name_snapshot, o.order_code,
      o.created_at, s.currency,
      coalesce((s.commission_snapshot->>'commission_amount')::numeric,0) as commission_amount,
      coalesce((s.commission_snapshot->>'kinto_coupon_discount')::numeric,0) as kinto_coupon_discount
    from public.order_store_segments s
    join public.orders o on o.id=s.order_id
    where o.status='تم التسليم'
      and s.commission_snapshot->>'version'='v161'
      and s.vendor_settlement_archive_id is null
      and private.vendor_merchant_collects_cod_v1(o.id,o.customer_id,o.delivery_payment_type)
      and (coalesce((s.commission_snapshot->>'commission_amount')::numeric,0)>0
        or coalesce((s.commission_snapshot->>'kinto_coupon_discount')::numeric,0)>0)
  ) rows;
  return result;
end;
$$;
revoke all on function public.admin_list_vendor_cod_commission_v1(text) from public,anon,authenticated;
grant execute on function public.admin_list_vendor_cod_commission_v1(text) to anon,authenticated,service_role;

notify pgrst,'reload schema';
commit;
