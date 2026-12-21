create table private.store_browser_days_v1(
 store_id uuid not null references public.local_stores(id) on delete cascade,
 day date not null,
 browser_hash text not null,
 primary key(store_id,day,browser_hash)
);
alter table private.store_browser_days_v1 enable row level security;
revoke all on private.store_browser_days_v1 from public,anon,authenticated;
create index store_browser_expiry_v1 on private.store_browser_days_v1(day);
select cron.schedule('kinto_expire_store_browser_days_v1','10 21 * * *',
 $$delete from private.store_browser_days_v1 where day < (now() at time zone 'Asia/Baghdad')::date-29$$);

create function public.kinto_store_entry_v1(p_store_id uuid,p_session_id uuid,p_browser_id uuid,p_ad_source text)
returns void language plpgsql security definer set search_path='' as $$
declare d date:=(now() at time zone 'Asia/Baghdad')::date;
begin
 if p_browser_id is null or p_session_id is null then return;end if;
 if not exists(select from public.local_stores where id=p_store_id and status='active') then return;end if;
 if exists(select from public.kinto_store_visits_daily_v171 where store_id=p_store_id and visit_day=d and visits>=10000) then return;end if;
 perform public.kinto_record_store_visit_v171(p_store_id,p_session_id,p_browser_id,p_ad_source);
 insert into private.store_browser_days_v1 values(p_store_id,d,md5(p_store_id::text||p_browser_id::text)) on conflict do nothing;
end $$;

create function public.kinto_store_traffic_v1(p_session_token text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare sid uuid:=private.require_vendor_session(p_session_token);
 d date:=(now() at time zone 'Asia/Baghdad')::date;
begin
 if sid is null then raise exception 'Invalid session';end if;
 return jsonb_build_object('store',sid,'day',d,'periods',(
 with spans(k,a,b) as (values ('today',d,d),('yesterday',d-1,d-1),('week',d-6,d),('month',d-29,d)),
 counts as (select k,a,b,
 coalesce(sum(visits) filter(where visit_day between a and b),0) total,
 coalesce(sum(visits) filter(where visit_day between a-(b-a+1) and a-1),0) previous,
 coalesce(sum(ad_visits) filter(where visit_day between a and b),0) ads
 from spans left join public.kinto_store_visits_daily_v171 on store_id=sid and visit_day between d-59 and d group by k,a,b)
 select jsonb_object_agg(k,jsonb_build_object('total',total,'previous',previous,'ads',ads,'unique',
 (select count(distinct browser_hash) from private.store_browser_days_v1 where store_id=sid and day between a and b))) from counts));
end $$;
revoke all on function public.kinto_store_entry_v1(uuid,uuid,uuid,text),public.kinto_store_traffic_v1(text) from public;
grant execute on function public.kinto_store_entry_v1(uuid,uuid,uuid,text),public.kinto_store_traffic_v1(text) to anon,authenticated;
