create table private.price_watch_v1(
 customer_id uuid not null references public.customers(id) on delete cascade,
 product_id uuid not null references public.local_products(id) on delete cascade,
 store_id uuid not null,
 baseline numeric not null check(baseline>0),
 reduced numeric,
 alerted_at timestamptz,
 primary key(customer_id,product_id)
);
alter table private.price_watch_v1 enable row level security;
revoke all on private.price_watch_v1 from public,anon,authenticated;
create index price_watch_product on private.price_watch_v1(product_id);

-- Mirror storefrontPriceIqd for live products, including the validated price snapshot.
create view private.watch_prices_v1 as
with rates as (
 select p.id,p.store_id,p.product_name,s.store_name,p.options->'pricing' snap,
 coalesce(p.discount_price,p.base_price) v,
 case when s.commission_rate>=0 and s.commission_rate<100 then s.commission_rate else 10 end c,
 case when s.exchange_rate>0 then s.exchange_rate else 1 end r
 from public.local_products p join public.kinto_local_stores_public_v1 s on s.id=p.store_id
 where s.status='active' and s.is_active is not false
)
select id,store_id,product_name,store_name,
case when snap->>'pricing_version'='iqd_ceil_250_v2'
 and snap->'vendor_price_usd'=to_jsonb(v) and snap->'commission_rate'=to_jsonb(c)
 and snap->'exchange_rate'=to_jsonb(r) and jsonb_typeof(snap->'customer_price_local')='number'
 then ceil((snap->>'customer_price_local')::numeric)
 else ceil(v*100/((100-c)*250)*r)*250 end price
from rates where v>0;
revoke all on private.watch_prices_v1 from public,anon,authenticated;

create function private.check_price_watch_v1() returns void language sql set search_path='' as $$
 update private.price_watch_v1 w set reduced=p.price,alerted_at=now()
 from private.watch_prices_v1 p where w.alerted_at is null and p.id=w.product_id
 and p.store_id=w.store_id and p.price>0 and p.price<w.baseline;
$$;
revoke all on function private.check_price_watch_v1() from public,anon,authenticated;

create function public.customer_price_watch_v1(p_session_token text,p_action text,p_product_id uuid default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,extensions as $$
declare uid uuid:=private.require_customer_review_session(p_session_token);
begin
 if uid is null then raise exception 'Invalid session'; end if;
 if p_action='inbox' then
  return coalesce((select jsonb_agg(to_jsonb(t) order by t.alerted_at desc) from (
    select p.id,p.store_id,p.product_name,p.store_name,w.baseline,p.price,w.alerted_at
    from private.price_watch_v1 w join private.watch_prices_v1 p on p.id=w.product_id and p.store_id=w.store_id
    where w.customer_id=uid and w.alerted_at is not null and p.price>0 and p.price<w.baseline
    order by w.alerted_at desc limit 30
  ) t),'[]'::jsonb);
 elsif p_action='enable' then
  insert into private.price_watch_v1(customer_id,product_id,store_id,baseline)
  select uid,id,store_id,price from private.watch_prices_v1 where id=p_product_id and price>0
  on conflict(customer_id,product_id) do update set baseline=excluded.baseline,store_id=excluded.store_id,reduced=null,alerted_at=null
  where price_watch_v1.alerted_at is not null or price_watch_v1.store_id<>excluded.store_id;
 elsif p_action='disable' then
  delete from private.price_watch_v1 where customer_id=uid and product_id=p_product_id;
 elsif p_action is distinct from 'status' then raise exception 'Unknown action';
 end if;
 return (select jsonb_build_object('enabled',w.product_id is not null and w.alerted_at is null,'baseline',coalesce(w.baseline,p.price),'price',p.price)
 from private.watch_prices_v1 p left join private.price_watch_v1 w on w.product_id=p.id and w.store_id=p.store_id and w.customer_id=uid
 where p.id=p_product_id and p.price>0);
end; $$;
revoke all on function public.customer_price_watch_v1(text,text,uuid) from public;
grant execute on function public.customer_price_watch_v1(text,text,uuid) to anon,authenticated;
select cron.schedule('kinto-price-watch-v1','*/5 * * * *','select private.check_price_watch_v1()');
