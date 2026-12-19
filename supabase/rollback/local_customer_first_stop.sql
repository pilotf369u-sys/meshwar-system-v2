-- Emergency stop for NEW orders, including cached clients. Keep both columns
-- and routing triggers for outstanding individual customer decisions.
-- Website restore point: safety/customer-first-8ba8b64
create or replace function public.kinto_checkout_session_v1_customer_first(
  p_session_token text,p_customer_shipping jsonb,p_items jsonb
) returns jsonb language sql security definer set search_path = pg_catalog as $$
  select public.kinto_checkout_session_v1(p_session_token,p_customer_shipping,p_items);
$$;
