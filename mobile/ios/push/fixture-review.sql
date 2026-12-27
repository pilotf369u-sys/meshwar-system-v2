\set ON_ERROR_STOP on
-- Run only in a newly created disposable database. These are fake records.
create role anon;
create role authenticated;
create role service_role;
create schema private;
create schema extensions;
create extension pgcrypto with schema extensions;
create table public.customer_review_sessions(customer_id text, token_hash bytea, revoked_at timestamptz, expires_at timestamptz);
create table public.vendor_sessions(store_id text, token_hash bytea, revoked_at timestamptz, expires_at timestamptz);
create table public.employee_sessions_v143(employee_id text, token_hash bytea, revoked_at timestamptz, expires_at timestamptz);
create table public.admin_sessions_v147(admin_id text, token_hash bytea, revoked_at timestamptz, expires_at timestamptz);
create table public.local_stores(id text, status text, is_active boolean);
create view public.kinto_local_stores_public_v1 as select * from public.local_stores;
create table public.employees(id text, role text, is_active boolean, status text, permissions jsonb);
create table public.orders(id text, customer_id text, status text, total_price numeric, currency text, created_at timestamptz default now());
create table public.product_reviews(id text, customer_id text, moderation_status text, moderated_at timestamptz);
create table public.kinto_customer_admin_notices(id text, kind text, created_at timestamptz default now(), media_delete_pending_at timestamptz);
create table public.kinto_customer_admin_notice_recipients(customer_id text, notice_id text, read_at timestamptz);
create table private.price_watch_v1(customer_id text, product_id text, store_id text, alerted_at timestamptz, seen_alert timestamptz);
create table private.watch_prices_v1(id text, store_id text, price numeric);
create table private.store_follow_v1(customer_id text, store_id text, seen_at timestamptz, followed_at timestamptz);
create table public.local_products(store_id text, created_at timestamptz);
create table public.order_store_segments(id text, store_id text, store_status text, payment_confirmed boolean, vendor_payment_status text, created_at timestamptz default now());
create table public.kinto_admin_notifications(id text, created_at timestamptz default now());
create table public.kinto_admin_notification_recipients(store_id text, notification_id text, read_at timestamptz);
create table private.employee_tasks_v1(order_id text, holder text, stage text, revision int, proof_at timestamptz);
create table public.messages(id text, employee_id text, sender_type text, read_by_employee boolean, created_at timestamptz default now());
create table private.kinto_ios_deletion_requests_v1(id text,status text,requested_at timestamptz default now());

-- Mock existing session validators. The real procedures are not replaced or tested here.
create function private.fixture_owner(token text, expected text, owner text) returns text language plpgsql as $$
begin if token is distinct from expected then raise exception 'INVALID_FIXTURE_SESSION'; end if; return owner; end; $$;
create function private.require_customer_review_session(text) returns text language sql as $$ select private.fixture_owner($1,'customer-token','C1') $$;
create function private.require_vendor_session(text) returns text language sql as $$ select private.fixture_owner($1,'vendor-token','V1') $$;
create function private.require_employee_session_v143(text) returns text language sql as $$ select private.fixture_owner($1,'employee-token','E1') $$;
create function private.require_admin_session_v147(text) returns text language sql as $$ select private.fixture_owner($1,'admin-token','A1') $$;

\ir device-registration-review.sql
\ir source-outbox-review.sql
insert into public.customer_review_sessions values('C1',extensions.digest('customer-token','sha256'),null,now()+interval '1 hour');
insert into public.vendor_sessions values('V1',extensions.digest('vendor-token','sha256'),null,now()+interval '1 hour');
insert into public.employee_sessions_v143 values('E1',extensions.digest('employee-token','sha256'),null,now()+interval '1 hour');
insert into public.admin_sessions_v147 values('A1',extensions.digest('admin-token','sha256'),null,now()+interval '1 hour');
insert into public.local_stores values('V1','active',true),('V2','active',true);
insert into public.employees values('E1','employee',true,'active','{}'),('A1','admin',true,'active','{}');
select public.kinto_register_ios_v3('customer','customer-token',repeat('aa',32),'production',true);
select public.kinto_register_ios_v3('vendor','vendor-token',repeat('bb',32),'production',false);
select public.kinto_register_ios_v3('employee','employee-token',repeat('cc',32),'production',false);
select public.kinto_register_ios_v3('admin','admin-token',repeat('dd',32),'production',false);
create function private.assert_fixture(ok boolean,label text) returns void language plpgsql as $$ begin if ok is distinct from true then raise exception 'FAILED: %',label;end if;raise notice 'PASS: %',label;end;$$;

select private.assert_fixture(not has_function_privilege('anon','public.kinto_ios_claim_v3()','execute'),'anon cannot claim');
select private.assert_fixture(not has_table_privilege('anon','private.kinto_ios_devices_v3','select'),'device privacy');
select private.assert_fixture(public.kinto_ios_claim_v3()='[]','empty allowlist blocks all delivery');
insert into private.kinto_ios_rollout_v3(owner_role,owner_id) values ('customer','C1'),('vendor','V1'),('employee','E1'),('admin','A1');
insert into public.orders values('old','C1','new',100,'IQD',now());
select private.assert_fixture(public.kinto_ios_claim_v3()='[]','silent baseline');
create temp table fixture_registered as select device_token,registered_at from private.kinto_ios_devices_v3;
select public.kinto_register_ios_v3('customer','customer-token',repeat('aa',32),'production',true);
select private.assert_fixture(not exists(select 1 from fixture_registered f join private.kinto_ios_devices_v3 d using(device_token) where f.registered_at<>d.registered_at),'identical re-registration preserves baseline');
update public.orders set status='paid' where id='old';
insert into public.orders values('other','C2','new',200,'IQD',now());
insert into public.order_store_segments(id,store_id,store_status,payment_confirmed,vendor_payment_status) values('s1','V1','new',false,'pending'),('other','V2','new',false,'pending');
insert into private.employee_tasks_v1 values('t1','E1','reply',1,null),('t2','E2','reply',1,null);
insert into public.messages(id,employee_id,sender_type,read_by_employee) values('m1','E1','customer',false),('m2','E2','customer',false);
insert into private.kinto_ios_deletion_requests_v1(id,status) values('q1','pending');
insert into public.kinto_customer_admin_notices(id,kind) values('n1','warning');
insert into public.kinto_customer_admin_notice_recipients values('C1','n1',null);
insert into private.price_watch_v1 values('C1','p1','V1',now(),null);
insert into private.watch_prices_v1 values('p1','V1',100);
insert into private.store_follow_v1 values('C1','V1',null,now()-interval '1 day');
insert into public.local_products values('V1',now());
update private.kinto_ios_scan_v3 set scanned_at=now()-interval '2 minutes';
create temp table fixture_jobs as select * from jsonb_to_recordset(public.kinto_ios_claim_v3()) as j(id uuid,lease uuid,role text,section text);
select private.assert_fixture((select count(*)=9 from fixture_jobs),'nine role/category notifications');
select private.assert_fixture((select count(*)=4 from fixture_jobs where role='customer'),'all four customer categories');
select private.assert_fixture((select count(*)=1 from fixture_jobs where role='vendor'),'vendor scoped orders');
select private.assert_fixture((select count(*)=2 from fixture_jobs where role='employee'),'employee assigned task and message');
select private.assert_fixture((select count(*)=2 from fixture_jobs where role='admin'),'admin task and deletion');
select private.assert_fixture(not exists(select 1 from private.kinto_ios_scan_v3 where snapshot ? 'orders:order:other' or snapshot ? 'orders:segment:other' or snapshot ? 'messages:chat:m2'),'other accounts excluded');
select private.assert_fixture((select bool_and(public.kinto_ios_authorize_v3(id,lease)) from fixture_jobs),'all leases valid before sending');
update public.employee_sessions_v143 set revoked_at=now();
select private.assert_fixture((select bool_and(not public.kinto_ios_authorize_v3(id,lease)) from fixture_jobs where role='employee'),'revocation blocks leased notifications');
delete from private.kinto_ios_rollout_v3 where owner_role='vendor';
select private.assert_fixture((select bool_and(not public.kinto_ios_authorize_v3(id,lease)) from fixture_jobs where role='vendor'),'removing allowlist blocks leased notifications');
select public.kinto_ios_finish_v3(id,lease,'accepted') from fixture_jobs;
select private.assert_fixture(public.kinto_ios_claim_v3()='[]','no duplicated delivery');
select public.kinto_stop_ios_v3('customer','customer-token');
select private.assert_fixture(not exists(select 1 from private.kinto_ios_devices_v3 where owner_role='customer'),'account stop removes registration');
