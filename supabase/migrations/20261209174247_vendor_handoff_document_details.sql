begin;

create table private.vendor_shipping_handoff_documents (
  handoff_id uuid primary key references private.vendor_shipping_handoffs(id) on delete cascade,
  document jsonb not null
);
alter table private.vendor_shipping_handoff_documents enable row level security;
revoke all on private.vendor_shipping_handoff_documents from public, anon, authenticated;

create function private.vendor_shipping_handoff_document(p_store uuid, p_id uuid)
returns jsonb
language sql stable set search_path = pg_catalog, public, private, pg_temp
as $$
  select jsonb_build_object(
    'identity', jsonb_build_object(
      'platform_logo_url', nullif(trim(settings.value->>'brand_logo_url'),''),
      'store_name', store.store_name,
      'store_logo_url', nullif(trim(store.logo_url),''),
      'store_phone', nullif(trim(store.phone::text),'')
    ),
    'contacts', coalesce((
      select jsonb_object_agg(item.order_id, jsonb_strip_nulls(jsonb_build_object(
        'phone', coalesce(
          nullif(trim(segment.customer_snapshot->>'phone'),''),
          nullif(trim(segment.customer_snapshot->>'customer_phone'),''),
          nullif(trim(details.customer->>'phone'),''),
          nullif(trim(details.payload->>'customer_phone'),''),
          nullif(trim(details.order_row->>'customer_phone'),'')
        ),
        'secondary_phone', coalesce(
          nullif(trim(segment.customer_snapshot->>'secondary_phone'),''),
          nullif(trim(segment.customer_snapshot->>'phone2'),''),
          nullif(trim(details.customer->>'secondary_phone'),''),
          nullif(trim(details.customer->>'phone2'),''),
          nullif(trim(details.payload->>'customer_secondary_phone'),''),
          nullif(trim(details.payload->>'secondary_phone'),''),
          nullif(trim(details.order_row->>'secondary_phone'),'')
        ),
        'address', coalesce(
          nullif(trim(segment.customer_snapshot->>'address'),''),
          nullif(trim(segment.customer_snapshot->>'address_details'),''),
          nullif(trim(segment.customer_snapshot->>'full_address'),''),
          nullif(trim(details.customer->>'address'),''),
          nullif(trim(details.customer->>'address_details'),''),
          nullif(trim(details.customer->>'full_address'),''),
          nullif(trim(details.payload->>'customer_address'),''),
          nullif(trim(details.payload->>'delivery_address'),''),
          nullif(trim(details.payload->>'address'),''),
          nullif(trim(details.payload->>'address_details'),''),
          nullif(trim(details.order_row->>'delivery_address'),''),
          nullif(trim(details.order_row->>'address'),'')
        )
      )))
      from private.vendor_shipping_handoff_items item
      join public.orders o on o.id=item.order_id
      join public.order_store_segments segment
        on segment.id=private.v94_uuid(item.snapshot->>'segment_id')
        and segment.order_id=item.order_id and segment.store_id=p_store
      cross join lateral (
        select private.v94_jsonb_object(to_jsonb(o.details)) as payload, to_jsonb(o) as order_row
      ) source
      cross join lateral (
        select source.*, private.v94_jsonb_object(source.payload->'customer') as customer
      ) details
      where item.handoff_id=handoff.id
    ), '{}'::jsonb)
  )
  from private.vendor_shipping_handoffs handoff
  join public.local_stores store on store.id=handoff.store_id
  cross join lateral (
    select private.v94_jsonb_object(to_jsonb(public.get_site_settings())) as value
  ) settings
  where handoff.id=p_id and handoff.store_id=p_store;
$$;
revoke all on function private.vendor_shipping_handoff_document(uuid,uuid) from public, anon, authenticated;

create function public.vendor_shipping_handoff_document_v2(
  p_session_token text, p_action text, p_id uuid, p_company uuid default null,
  p_orders uuid[] default null, p_revision integer default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_store uuid := private.require_vendor_session(p_session_token);
  v_was_draft boolean := false;
  v_batch jsonb;
  v_document jsonb;
begin
  if p_action is null or p_action not in ('get','save','confirm') then
    raise exception 'HANDOFF_ACTION_INVALID';
  end if;

  if p_action='confirm' then
    perform pg_advisory_xact_lock(hashtextextended('vendor_shipping_handoff:'||v_store::text,0));
    select exists (
      select 1 from private.vendor_shipping_handoffs
      where id=p_id and store_id=v_store and confirmed_at is null
    ) into v_was_draft;
  end if;

  v_batch := public.vendor_shipping_handoff_v1(p_session_token,p_action,p_id,p_company,p_orders,p_revision);

  if v_batch->>'confirmed_at' is null or v_was_draft then
    v_document := private.vendor_shipping_handoff_document(v_store,p_id);
    if v_was_draft then
      insert into private.vendor_shipping_handoff_documents(handoff_id,document)
      values(p_id,v_document);
    end if;
  else
    select document into v_document from private.vendor_shipping_handoff_documents where handoff_id=p_id;
  end if;
  return v_batch||jsonb_build_object('document',v_document);
end;
$$;
revoke all on function public.vendor_shipping_handoff_document_v2(text,text,uuid,uuid,uuid[],integer) from public, anon, authenticated;
grant execute on function public.vendor_shipping_handoff_document_v2(text,text,uuid,uuid,uuid[],integer) to anon, authenticated;

notify pgrst,'reload schema';
commit;
