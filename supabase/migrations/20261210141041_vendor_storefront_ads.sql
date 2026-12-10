begin;

create table private.vendor_storefront_ads (
  store_id uuid primary key references public.local_stores(id) on delete cascade,
  revision integer not null default 1,
  ads jsonb not null
);
alter table private.vendor_storefront_ads enable row level security;
revoke all on private.vendor_storefront_ads from public, anon, authenticated;

create function private.vendor_storefront_ad_category(p_store uuid, p_category uuid)
returns text language sql stable set search_path=pg_catalog,public,private,pg_temp
as $$
  select case when c.parent_id is null then c.slug else 'cat:'||c.id::text end
  from public.store_categories c
  where c.id=p_category and c.store_id=p_store and c.is_visible
    and (c.parent_id is null or exists (
      select 1 from public.store_categories root
      where root.id=c.parent_id and root.store_id=p_store and root.parent_id is null and root.is_visible
    ));
$$;
revoke all on function private.vendor_storefront_ad_category(uuid,uuid) from public,anon,authenticated;

create function public.vendor_storefront_ads_v1(
  p_session_token text, p_ads jsonb default null, p_revision integer default null
) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,private,pg_temp
as $$
declare
  v_store uuid := private.require_vendor_session(p_session_token);
  v_revision integer;
  v_ads jsonb;
  v_ad jsonb;
  v_clean jsonb := '[]'::jsonb;
  v_title text;
  v_text text;
  v_image text;
  v_path text;
  v_product uuid;
  v_category uuid;
  v_expires timestamptz;
  v_base constant text := 'https://hsmmbloouskqdnptiiad.supabase.co/storage/v1/object/public/product-images/';
begin
  if p_ads is not null then
    if jsonb_typeof(p_ads)<>'array' or jsonb_array_length(p_ads)>2 then
      raise exception 'STOREFRONT_AD_LIMIT';
    end if;
    perform pg_advisory_xact_lock(hashtextextended('vendor_storefront_ads:'||v_store,0));
  end if;

  select revision,ads into v_revision,v_ads from private.vendor_storefront_ads where store_id=v_store;
  if p_ads is null then
    return jsonb_build_object('revision',coalesce(v_revision,0),'ads',coalesce(v_ads,'[]'::jsonb),
      'categories',coalesce((
        select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) order by c.name,c.id)
        from public.store_categories c where c.store_id=v_store
          and private.vendor_storefront_ad_category(v_store,c.id) is not null
      ),'[]'::jsonb));
  end if;
  if coalesce(v_revision,0) is distinct from p_revision then
    raise exception 'STOREFRONT_AD_REVISION';
  end if;

  for v_ad in select value from jsonb_array_elements(p_ads) loop
    v_title := trim(coalesce(v_ad->>'title',''));
    v_text := trim(coalesce(v_ad->>'text',''));
    v_image := trim(coalesce(v_ad->>'image_url',''));
    if char_length(v_title) not between 1 and 55 or char_length(v_text)>140 then
      raise exception 'STOREFRONT_AD_TEXT';
    end if;
    if v_image<>'' then
      v_path := substr(v_image,length(v_base)+1);
      if not starts_with(v_image,v_base||v_store::text||'/') or
        v_path !~ '^[a-f0-9-]+/[a-f0-9-]+\.(jpg|png|webp|gif|avif|bmp)$' or
        not exists(select 1 from storage.objects where bucket_id='product-images' and name=v_path) then
        raise exception 'STOREFRONT_AD_IMAGE';
      end if;
    end if;
    v_product := private.v94_uuid(v_ad->>'product_id');
    v_category := private.v94_uuid(v_ad->>'category_id');
    if (coalesce(v_ad->>'product_id','')<>'' and v_product is null)
      or (coalesce(v_ad->>'category_id','')<>'' and v_category is null)
      or (v_product is not null and v_category is not null)
      or (v_product is not null and not exists(select 1 from public.local_products where id=v_product and store_id=v_store))
      or (v_category is not null and private.vendor_storefront_ad_category(v_store,v_category) is null) then
      raise exception 'STOREFRONT_AD_DESTINATION';
    end if;
    v_expires := nullif(v_ad->>'expires_at','')::timestamptz;
    if v_expires is not null and not isfinite(v_expires) then raise exception 'STOREFRONT_AD_EXPIRY'; end if;
    v_clean := v_clean||jsonb_build_array(jsonb_build_object(
      'title',v_title,'text',v_text,'image_url',nullif(v_image,''),'product_id',v_product,
      'category_id',v_category,'enabled',coalesce(v_ad->'enabled'='true'::jsonb,false),'expires_at',v_expires
    ));
  end loop;

  insert into private.vendor_storefront_ads(store_id,revision,ads)
  values(v_store,coalesce(v_revision,0)+1,v_clean)
  on conflict(store_id) do update set revision=excluded.revision,ads=excluded.ads;
  return jsonb_build_object('revision',coalesce(v_revision,0)+1,'ads',v_clean);
end;
$$;

create function public.storefront_ads_v1(p_store uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog,public,private,pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'title',entry.ad->>'title','text',entry.ad->>'text','image_url',entry.ad->>'image_url',
    'product_id',product.id,'category',private.vendor_storefront_ad_category(p_store,private.v94_uuid(entry.ad->>'category_id'))
  ) order by entry.position),'[]'::jsonb)
  from private.vendor_storefront_ads config
  join public.local_stores store on store.id=config.store_id
  cross join lateral jsonb_array_elements(config.ads) with ordinality as entry(ad,position)
  left join public.local_products product on product.id=private.v94_uuid(entry.ad->>'product_id') and product.store_id=p_store
  where config.store_id=p_store and store.status='active' and coalesce(store.is_active,true)
    and entry.ad->'enabled'='true'::jsonb
    and (entry.ad->>'expires_at' is null or (entry.ad->>'expires_at')::timestamptz>now());
$$;

revoke all on function public.vendor_storefront_ads_v1(text,jsonb,integer),public.storefront_ads_v1(uuid) from public,anon,authenticated;
grant execute on function public.vendor_storefront_ads_v1(text,jsonb,integer),public.storefront_ads_v1(uuid) to anon,authenticated;
notify pgrst,'reload schema';
commit;
