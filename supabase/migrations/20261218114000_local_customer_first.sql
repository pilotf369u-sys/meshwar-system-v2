-- Additive opt-in for manual local checkout. Existing orders and electronic
-- checkout continue through the original entry point and original transitions.
set local lock_timeout = '3s';
alter table public.orders
  add column local_customer_first boolean not null default false,
  add column local_customer_approved_at timestamptz;

create function private.route_local_customer_first_v1()
returns trigger language plpgsql security invoker set search_path = pg_catalog as $$
begin
  if tg_op = 'INSERT' then
    new.local_customer_first := false;
    new.local_customer_approved_at := null;
    if current_user = 'postgres'
       and current_setting('kinto.manual_checkout_customer_v1',true) = new.customer_id
       and new.status = 'انتظار رد الموظف'
       and new.details::jsonb->>'source' = 'local_cart_bundle'
       and new.details::jsonb->>'checkout_contract' = 'independent_vendor_orders' then
      new.local_customer_first := true;
      new.status := 'بانتظار موافقة العميل';
    end if;
    return new;
  end if;
  if new.local_customer_first is distinct from old.local_customer_first
     or new.local_customer_approved_at is distinct from old.local_customer_approved_at then
    raise exception 'CUSTOMER_FIRST_MARKER_IMMUTABLE';
  end if;
  if not old.local_customer_first or new.status is not distinct from old.status then
    return new;
  end if;
  if old.local_customer_approved_at is null then
    if old.status='بانتظار موافقة العميل' and new.status='تمت الموافقة - بانتظار الدفع'
       and current_setting('kinto.invoice_approval_v58',true)=old.id::text then
      -- Only after the original locked invoice and revision checks have succeeded.
      new.status := 'انتظار رد الموظف';
      new.local_customer_approved_at := clock_timestamp();
    elsif new.status is null or new.status not in ('ملغي من قبل العميل','ملغية من قبل العميل','ملغي','ملغى','مرفوض','رفض الطلب') then
      raise exception 'CUSTOMER_FIRST_APPROVAL_REQUIRED';
    end if;
  elsif new.status in ('بانتظار موافقة العميل','بانتظار موافقة الزبون','بانتظار التسعير','تم التسعير / بانتظار موافقة العميل') then
    raise exception 'CUSTOMER_FIRST_ALREADY_APPROVED';
  end if;
  return new;
end
$$;
revoke all on function private.route_local_customer_first_v1() from public,anon,authenticated;
-- Run after the original validation triggers, before employee task tracking.
create trigger zz_local_customer_first_insert_v1 before insert on public.orders
for each row execute function private.route_local_customer_first_v1();
create trigger zz_local_customer_first_update_v1 before update on public.orders
for each row when (old.local_customer_first or new.local_customer_first
  or old.local_customer_approved_at is distinct from new.local_customer_approved_at)
execute function private.route_local_customer_first_v1();

create function public.kinto_checkout_session_v1_customer_first(
  p_session_token text,p_customer_shipping jsonb,p_items jsonb
) returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  cid uuid := private.require_customer_review_session(p_session_token);
  result jsonb;
begin
  perform set_config('kinto.manual_checkout_customer_v1',cid::text,true);
  result := public.kinto_checkout_session_v1(p_session_token,p_customer_shipping,p_items);
  perform set_config('kinto.manual_checkout_customer_v1','',true);
  if coalesce(jsonb_array_length(result->'orders'),0)=0 or exists (
    select 1 from jsonb_array_elements(result->'orders') x
    where x->>'status' is distinct from 'بانتظار موافقة العميل'
  ) then
    raise exception 'CUSTOMER_FIRST_CHECKOUT_INCOMPLETE';
  end if;
  return result;
end
$$;
revoke all on function public.kinto_checkout_session_v1_customer_first(text,jsonb,jsonb) from public;
grant execute on function public.kinto_checkout_session_v1_customer_first(text,jsonb,jsonb) to anon,authenticated;
