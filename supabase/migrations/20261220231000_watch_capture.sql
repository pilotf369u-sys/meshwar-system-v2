-- Keep the five-minute reconciliation task for missed events.
create function private.capture_price_watch_v1() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists(select from private.price_watch_v1 where product_id=new.id and alerted_at is null) then
  with eligible as (
   select w.customer_id,p.price
   from private.price_watch_v1 w join private.watch_prices_v1 p on p.id=w.product_id and p.store_id=w.store_id
   where w.product_id=new.id and w.alerted_at is null and p.price>0 and p.price<w.baseline
   for update of w skip locked
  )
  update private.price_watch_v1 w set reduced=e.price,alerted_at=clock_timestamp()
  from eligible e where w.customer_id=e.customer_id and w.product_id=new.id and w.alerted_at is null;
 end if;
 return new;
exception when others then
 raise warning 'watch capture skipped (%)',sqlstate;
 return new;
end; $$;
revoke all on function private.capture_price_watch_v1() from public,anon,authenticated;
create trigger kinto_watch_capture_v1 after update of base_price,discount_price on public.local_products
 for each row when (old.base_price is distinct from new.base_price or old.discount_price is distinct from new.discount_price)
 execute function private.capture_price_watch_v1();
create or replace function public.customer_price_watch_v1(p_session_token text,p_action text,p_product_id uuid default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,extensions as $$
declare uid uuid:=private.require_customer_review_session(p_session_token);
begin
 if uid is null then raise exception 'Invalid session'; end if;
 if p_action='inbox' then
  return coalesce((select jsonb_agg(to_jsonb(t) order by t.alerted_at desc) from (
    select p.id,p.store_id,p.product_name,p.store_name,w.baseline,p.price,w.reduced,w.alerted_at
    from private.price_watch_v1 w join private.watch_prices_v1 p on p.id=w.product_id and p.store_id=w.store_id
    where w.customer_id=uid and w.alerted_at is not null and p.price>0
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
