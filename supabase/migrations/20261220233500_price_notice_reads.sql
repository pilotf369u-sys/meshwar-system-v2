alter table private.price_watch_v1 add column seen_alert timestamptz;
create function public.price_notice_inbox_v1(p_session_token text,p_seen jsonb default '[]'::jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,extensions as $$
declare uid uuid:=private.require_customer_review_session(p_session_token);
begin
 if uid is null or jsonb_array_length(p_seen)>100 then raise exception 'Invalid request'; end if;
 if jsonb_array_length(p_seen)>0 then
  update private.price_watch_v1 w set seen_alert=w.alerted_at
  from jsonb_to_recordset(p_seen) as r(id uuid,alerted_at timestamptz)
  where w.customer_id=uid and w.product_id=r.id and w.alerted_at=r.alerted_at
   and w.seen_alert is distinct from w.alerted_at;
  return jsonb_build_object('ok',true);
 end if;
 return coalesce((select jsonb_agg(to_jsonb(t) order by t.alerted_at desc) from (
  select p.id,p.store_id,p.product_name,p.store_name,w.baseline,p.price,w.reduced,w.alerted_at,
   w.seen_alert is distinct from w.alerted_at as unread
  from private.price_watch_v1 w join private.watch_prices_v1 p on p.id=w.product_id and p.store_id=w.store_id
  where w.customer_id=uid and w.alerted_at is not null and p.price>0
 ) t),'[]'::jsonb);
end; $$;
revoke all on function public.price_notice_inbox_v1(text,jsonb) from public;
grant execute on function public.price_notice_inbox_v1(text,jsonb) to anon,authenticated;
