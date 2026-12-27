-- REVIEW ONLY. Apply AFTER device-registration-review.sql in an isolated DB.
-- Sources are SELECT-only; do not attach triggers or alter order/auth/payment tables.
begin;
create function private.kinto_ios_session_live_v3(d private.kinto_ios_devices_v3)
returns boolean language sql stable security definer set search_path='' as $$
select case d.owner_role
 when 'customer' then exists(select 1 from public.customer_review_sessions s where s.customer_id::text=d.owner_id and s.token_hash=d.session_hash and s.revoked_at is null and s.expires_at>now())
 when 'vendor' then exists(select 1 from public.vendor_sessions s join public.local_stores v on v.id=s.store_id where s.store_id::text=d.owner_id and s.token_hash=d.session_hash and s.revoked_at is null and s.expires_at>now() and lower(trim(v.status))='active' and v.is_active is not false)
 when 'employee' then exists(select 1 from public.employee_sessions_v143 s join public.employees e on e.id::text=s.employee_id where s.employee_id=d.owner_id and s.token_hash=d.session_hash and s.revoked_at is null and s.expires_at>now() and lower(trim(e.role)) in ('employee','موظف') and e.is_active is not false and lower(coalesce(e.status,'')) not in ('disabled','inactive','معطل','موقوف') and jsonb_typeof(coalesce(e.permissions,'{}'::jsonb))='object' and coalesce(e.permissions->>'orders','true')<>'false' and coalesce(e.permissions->>'manage_orders','true')<>'false')
 when 'admin' then exists(select 1 from public.admin_sessions_v147 s join public.employees e on e.id::text=s.admin_id where s.admin_id=d.owner_id and s.token_hash=d.session_hash and s.revoked_at is null and s.expires_at>now() and lower(trim(e.role)) in ('admin','أدمن','ادمن') and e.is_active is not false and lower(coalesce(e.status,'')) not in ('disabled','inactive','معطل','موقوف'))
 else false end;
$$;

-- Return only source keys and fingerprints. No customer content, amounts, or text leaves SQL.
create function private.kinto_ios_snapshot_v3(d private.kinto_ios_devices_v3)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not private.kinto_ios_session_live_v3(d) then return null;end if;
 if d.owner_role='customer' then
  select coalesce(jsonb_object_agg(k,v),'{}'::jsonb) into result from (
   select 'orders:order:'||o.id k, md5(jsonb_build_array(o.status,o.total_price,o.currency)::text) v
    from (select id,status,total_price,currency from public.orders where customer_id=d.owner_id order by created_at desc,id desc limit 100) o
   union all
   select 'orders:review:'||r.id,md5(jsonb_build_array(r.moderation_status,r.moderated_at)::text)
    from public.product_reviews r where r.customer_id::text=d.owner_id and r.moderation_status in ('published','rejected') and r.moderated_at>now()-interval '30 days'
   union all
   select 'admin:notice:'||n.id,md5(n.created_at::text)
    from public.kinto_customer_admin_notice_recipients x join public.kinto_customer_admin_notices n on n.id=x.notice_id
    where x.customer_id=d.owner_id and x.read_at is null and n.created_at>now()-interval '30 days'
      and (d.offers or n.kind in ('warning','policy'))
      and n.media_delete_pending_at is null
   union all
   select 'prices:watch:'||w.product_id,md5(w.alerted_at::text)
    from private.price_watch_v1 w join private.watch_prices_v1 p on p.id=w.product_id and p.store_id=w.store_id
    where d.offers and w.customer_id::text=d.owner_id and w.alerted_at is not null and w.seen_alert is distinct from w.alerted_at and p.price>0
   union all
   select 'stores:follow:'||f.store_id,md5(max(p.created_at)::text)
    from private.store_follow_v1 f join public.kinto_local_stores_public_v1 s on s.id=f.store_id
    join public.local_products p on p.store_id=f.store_id and p.created_at>coalesce(f.seen_at,f.followed_at) and p.created_at<=now()
    where d.offers and f.customer_id::text=d.owner_id and s.status='active' and s.is_active is not false group by f.store_id
  ) x;
 elsif d.owner_role='vendor' then
  select coalesce(jsonb_object_agg(k,v),'{}'::jsonb) into result from (
   select 'orders:segment:'||o.id k,md5(jsonb_build_array(o.store_status,o.payment_confirmed,o.vendor_payment_status)::text) v
    from (select id,store_status,payment_confirmed,vendor_payment_status from public.order_store_segments where store_id::text=d.owner_id order by created_at desc,id desc limit 100) o
   union all select 'admin:notice:'||n.id,md5(n.created_at::text) from public.kinto_admin_notification_recipients x join public.kinto_admin_notifications n on n.id=x.notification_id
    where x.store_id=d.owner_id and x.read_at is null and n.created_at>now()-interval '30 days'
  ) x;
 elsif d.owner_role='employee' then
  select coalesce(jsonb_object_agg(k,v),'{}'::jsonb) into result from (
   select 'orders:task:'||t.order_id k,md5(jsonb_build_array(t.stage,t.revision,t.proof_at)::text) v
    from private.employee_tasks_v1 t where t.holder=d.owner_id and t.stage in ('reply','payment','customer','paid')
   union all select 'messages:chat:'||m.id,md5(m.created_at::text) from public.messages m
    where m.employee_id::text=d.owner_id and lower(m.sender_type)='customer' and m.read_by_employee is not true and m.created_at>now()-interval '7 days'
  ) x;
 elsif d.owner_role='admin' then
  select coalesce(jsonb_object_agg(k,v),'{}'::jsonb) into result from (
   select 'orders:task:'||t.order_id k,md5(jsonb_build_array(t.stage,t.revision,t.proof_at)::text) v
    from private.employee_tasks_v1 t where t.stage in ('reply','payment','customer','paid')
   union all select 'alerts:deletion:'||q.id,md5(q.requested_at::text) from private.kinto_ios_deletion_requests_v1 q where q.status='pending'
  ) x;
 end if;
 return result;
end; $$;

-- Pilot enrollment stays empty until a specific account is explicitly approved.
create table private.kinto_ios_rollout_v3 (
 owner_role text not null check(owner_role in ('customer','vendor','employee','admin')),
 owner_id text not null,
 primary key(owner_role,owner_id)
);
alter table private.kinto_ios_rollout_v3 enable row level security;
revoke all on private.kinto_ios_rollout_v3 from public,anon,authenticated,service_role;
create table private.kinto_ios_scan_v3 (
 environment text not null, device_token text not null, registered_at timestamptz not null,
 snapshot jsonb not null, scanned_at timestamptz not null default now(),
 primary key(environment,device_token),
 foreign key(environment,device_token) references private.kinto_ios_devices_v3(environment,device_token) on delete cascade
);
create table private.kinto_ios_outbox_v3 (
 id uuid primary key default gen_random_uuid(), environment text not null, device_token text not null,
 registered_at timestamptz not null, owner_role text not null, section text not null, created_at timestamptz not null default now(),
 available_at timestamptz not null default now(), lease uuid, attempts integer not null default 0,
 foreign key(environment,device_token) references private.kinto_ios_devices_v3(environment,device_token) on delete cascade
);
create index kinto_ios_outbox_v3_due on private.kinto_ios_outbox_v3(available_at);
alter table private.kinto_ios_scan_v3 enable row level security;
alter table private.kinto_ios_outbox_v3 enable row level security;
revoke all on private.kinto_ios_scan_v3,private.kinto_ios_outbox_v3 from public,anon,authenticated,service_role;
revoke all on function private.kinto_ios_session_live_v3(private.kinto_ios_devices_v3),private.kinto_ios_snapshot_v3(private.kinto_ios_devices_v3) from public,anon,authenticated,service_role;

-- One bounded scan per invocation, oldest devices first. First scan is silent.
-- Worker receives a lease, never accepts a client-supplied destination.
create function public.kinto_ios_claim_v3()
returns jsonb language plpgsql security definer set search_path='' as $$
declare d private.kinto_ios_devices_v3; old jsonb; fresh jsonb; delta text; jobs jsonb;
begin
 if not pg_try_advisory_xact_lock(763211403) then return '[]'::jsonb;end if;
 delete from private.kinto_ios_outbox_v3 q where q.created_at<now()-interval '15 minutes'
   or q.attempts>=4 or not exists(select 1 from private.kinto_ios_devices_v3 a where a.environment=q.environment and a.device_token=q.device_token and a.registered_at=q.registered_at);
 for d in select a.* from private.kinto_ios_devices_v3 a left join private.kinto_ios_scan_v3 s using(environment,device_token)
  where a.environment='production' and exists(select 1 from private.kinto_ios_rollout_v3 r where r.owner_role=a.owner_role and r.owner_id=a.owner_id)
  and (s.scanned_at is null or s.scanned_at<now()-interval '60 seconds' or s.registered_at<>a.registered_at)
  order by s.scanned_at nulls first limit 25 for update of a skip locked
 loop
  old:=null;select s.snapshot into old from private.kinto_ios_scan_v3 s where s.environment=d.environment and s.device_token=d.device_token and s.registered_at=d.registered_at;
  fresh:=private.kinto_ios_snapshot_v3(d);
  if fresh is null then
   delete from private.kinto_ios_devices_v3 a where a.environment=d.environment and a.device_token=d.device_token;
   continue;
  end if;
  if old is not null then
   for delta in select distinct split_part(x.key,':',1) from jsonb_each(fresh) x where old->x.key is distinct from x.value
   loop
    insert into private.kinto_ios_outbox_v3(environment,device_token,registered_at,owner_role,section)
     values(d.environment,d.device_token,d.registered_at,d.owner_role,delta);
   end loop;
  end if;
  insert into private.kinto_ios_scan_v3(environment,device_token,registered_at,snapshot,scanned_at)
   values(d.environment,d.device_token,d.registered_at,fresh,now())
   on conflict(environment,device_token) do update set registered_at=excluded.registered_at,snapshot=excluded.snapshot,scanned_at=excluded.scanned_at;
 end loop;
 with due as (
  select q.id from private.kinto_ios_outbox_v3 q join private.kinto_ios_devices_v3 a using(environment,device_token)
  where q.available_at<=now() and q.registered_at=a.registered_at and q.owner_role=a.owner_role and private.kinto_ios_session_live_v3(a)
  and a.environment='production' and exists(select 1 from private.kinto_ios_rollout_v3 r where r.owner_role=a.owner_role and r.owner_id=a.owner_id)
  order by q.created_at limit 25 for update of q skip locked
 ), leased as (
  update private.kinto_ios_outbox_v3 q set lease=gen_random_uuid(),available_at=now()+interval '2 minutes',attempts=q.attempts+1
  from due where q.id=due.id returning q.*
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'lease',l.lease,'role',l.owner_role,'section',l.section,'environment',l.environment,'deviceToken',l.device_token,'offers',a.offers)),'[]'::jsonb) into jobs
 from leased l join private.kinto_ios_devices_v3 a using(environment,device_token);
 return jobs;
end;$$;
-- Re-check every lease near send time. No client can invoke this RPC.
create function public.kinto_ios_authorize_v3(p_id uuid,p_lease uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from private.kinto_ios_outbox_v3 q
 join private.kinto_ios_devices_v3 a using(environment,device_token)
 join private.kinto_ios_rollout_v3 r on r.owner_role=a.owner_role and r.owner_id=a.owner_id
 where q.id=p_id and q.lease=p_lease and q.available_at>now()
 and q.created_at>now()-interval '15 minutes'
 and q.registered_at=a.registered_at and q.owner_role=a.owner_role
 and a.environment='production' and private.kinto_ios_session_live_v3(a))
$$;
revoke all on function public.kinto_ios_authorize_v3(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.kinto_ios_authorize_v3(uuid,uuid) to service_role;
create function public.kinto_ios_finish_v3(p_id uuid,p_lease uuid,p_result text)
returns boolean language plpgsql security definer set search_path='' as $$
declare q private.kinto_ios_outbox_v3;
begin
 select * into q from private.kinto_ios_outbox_v3 where id=p_id and lease=p_lease for update;
 if not found then return false;end if;
 case p_result
 when 'accepted' then delete from private.kinto_ios_outbox_v3 where id=p_id;
 when 'invalidate' then delete from private.kinto_ios_devices_v3 where environment=q.environment and device_token=q.device_token and registered_at=q.registered_at;
 when 'retry-with-backoff' then update private.kinto_ios_outbox_v3 set available_at=now()+make_interval(secs=>60*attempts),lease=null where id=p_id;
 when 'stop-configuration' then update private.kinto_ios_outbox_v3 set available_at=now()+interval '5 minutes',lease=null where id=p_id;
 when 'inspect' then delete from private.kinto_ios_outbox_v3 where id=p_id;
 else raise exception 'INVALID_PUSH_RESULT';
 end case;
 return true;
end;$$;
revoke all on function public.kinto_ios_claim_v3(),public.kinto_ios_finish_v3(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.kinto_ios_claim_v3(),public.kinto_ios_finish_v3(uuid,uuid,text) to service_role;
commit;
