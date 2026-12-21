create table private.product_viewers_v1(
 store_id uuid not null,
 product_id uuid not null references public.local_products(id) on delete cascade,
 customer_id uuid not null references public.customers(id) on delete cascade,
 primary key(store_id,product_id,customer_id)
);
alter table private.product_viewers_v1 enable row level security;
revoke all on private.product_viewers_v1 from public,anon,authenticated;
create index product_viewers_customer on private.product_viewers_v1(customer_id);
create index product_viewers_product on private.product_viewers_v1(product_id);

create function public.kinto_product_view_v1(p_session_token text,p_product_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare uid uuid:=private.require_customer_review_session(p_session_token);
begin
 if uid is null then raise exception 'Invalid session'; end if;
 insert into private.product_viewers_v1(store_id,product_id,customer_id)
 select store_id,id,uid from private.watch_prices_v1 where id=p_product_id
 on conflict do nothing;
end $$;

create function public.kinto_vendor_interest_v1(p_session_token text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare sid uuid:=private.require_vendor_session(p_session_token);
begin
 if sid is null then raise exception 'Invalid session'; end if;
 return jsonb_build_object('store',sid,'items',(
 with f as (select product_id,count(distinct customer_id) n from public.customer_favorite_items where store_id=sid group by product_id),
 w as (select product_id,count(*) n from private.price_watch_v1 where store_id=sid and alerted_at is null group by product_id),
 v as (select product_id,count(*) n from private.product_viewers_v1 where store_id=sid group by product_id)
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.product_name,'barcode',p.barcode,
 'favorites',coalesce(f.n,0),'waiting',coalesce(w.n,0),'viewers',coalesce(v.n,0))),'[]'::jsonb)
 from public.local_products p left join f on p.id=f.product_id left join w on p.id=w.product_id
 left join v on p.id=v.product_id where p.store_id=sid));
end $$;
revoke all on function public.kinto_product_view_v1(text,uuid),public.kinto_vendor_interest_v1(text) from public;
grant execute on function public.kinto_product_view_v1(text,uuid),public.kinto_vendor_interest_v1(text) to anon,authenticated;
