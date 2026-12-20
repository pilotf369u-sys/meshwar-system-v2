create table private.store_follow_v1(
 customer_id uuid not null references public.customers(id) on delete cascade,
 store_id uuid not null references public.local_stores(id) on delete cascade on update cascade,
 followed_at timestamptz not null default clock_timestamp(),
 seen_at timestamptz,
 primary key(customer_id,store_id)
);
alter table private.store_follow_v1 enable row level security;
revoke all on private.store_follow_v1 from public,anon,authenticated;
create index store_follow_store on private.store_follow_v1(store_id);

create function public.customer_store_follow_v1(p_session_token text,p_action text,p_store_id uuid default null,p_seen timestamptz default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,extensions as $$
declare uid uuid:=private.require_customer_review_session(p_session_token);
begin
 if uid is null then raise exception 'Invalid session'; end if;
 if p_action='inbox' then
  return coalesce((select jsonb_agg(to_jsonb(t) order by t.latest desc nulls last,t.store_name) from (
   select f.store_id,s.store_name,x.qty,x.latest,x.newest
   from private.store_follow_v1 f join public.kinto_local_stores_public_v1 s on s.id=f.store_id
   cross join lateral (
    select count(*) filter(where p.created_at>coalesce(f.seen_at,f.followed_at)) qty,
     max(p.created_at) latest,(array_agg(p.product_name order by p.created_at desc,p.id))[1] newest
    from public.local_products p where p.store_id=f.store_id and p.created_at>f.followed_at and p.created_at<=now()
   ) x where f.customer_id=uid and s.status='active' and s.is_active is not false
  ) t),'[]'::jsonb);
 elsif p_action='disable' then
  delete from private.store_follow_v1 where customer_id=uid and store_id=p_store_id;
  return jsonb_build_object('following',false);
 elsif p_action='seen' then
  update private.store_follow_v1 set seen_at=p_seen where customer_id=uid and store_id=p_store_id
   and p_seen>coalesce(seen_at,followed_at) and p_seen<=now()
   and exists(select from public.local_products where store_id=p_store_id and created_at=p_seen);
  return jsonb_build_object('ok',found);
 elsif p_action='enable' then
  insert into private.store_follow_v1(customer_id,store_id)
   select uid,id from public.kinto_local_stores_public_v1 where id=p_store_id and status='active' and is_active is not false
   on conflict do nothing;
 elsif p_action is distinct from 'status' then raise exception 'Invalid action';
 end if;
 return (select jsonb_build_object('store_name',s.store_name,'following',exists(
  select from private.store_follow_v1 where customer_id=uid and store_id=s.id))
  from public.kinto_local_stores_public_v1 s where s.id=p_store_id and s.status='active' and s.is_active is not false);
end; $$;
revoke all on function public.customer_store_follow_v1(text,text,uuid,timestamptz) from public;
grant execute on function public.customer_store_follow_v1(text,text,uuid,timestamptz) to anon,authenticated;
