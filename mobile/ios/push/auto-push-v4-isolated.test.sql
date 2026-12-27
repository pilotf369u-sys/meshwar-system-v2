\set ON_ERROR_STOP on
-- Disposable CI database only. Never connect this test to the production project.
create role anon;
create role authenticated;
create role service_role;
create schema private;
create schema extensions;
create extension pgcrypto with schema extensions;
create table private.kinto_ios_devices_v3(
 environment text not null,
 device_token text not null,
 owner_role text not null,
 owner_id text not null,
 session_hash bytea not null,
 offers boolean not null default false,
 registered_at timestamptz not null default now(),
 primary key(environment,device_token)
);
alter table private.kinto_ios_devices_v3 enable row level security;
revoke all on private.kinto_ios_devices_v3 from public,anon,authenticated,service_role;
create function private.kinto_ios_owner_v3(p_role text,p_session_token text) returns text
language plpgsql as $$
begin
 if p_role not in ('customer','vendor','employee','admin') or p_session_token not in (p_role||'-a',p_role||'-b') then
   raise exception 'INVALID_SESSION';
 end if;
 return p_session_token;
end; $$;
\ir auto-push-v4-review.sql
create function pg_temp.check_true(x boolean,label text) returns void language plpgsql as $$
begin
 if x is distinct from true then raise exception 'FAIL: %',label;end if;
 raise notice 'PASS: %',label;
end; $$;
select pg_temp.check_true(has_function_privilege('anon','public.kinto_register_ios_v4(text,text,text,text,text,boolean)','execute'),'anon can call verified register');
select pg_temp.check_true(not has_table_privilege('anon','private.kinto_ios_devices_v3','select'),'anon cannot read tokens');
do $$
declare
 d text:=repeat('a',64); d2 text:=repeat('b',64); proof1 text:=repeat('1',64); proof2 text:=repeat('2',64); proof3 text:=repeat('3',64); prev timestamptz;
begin
 perform pg_temp.check_true(public.kinto_register_ios_v4('customer','customer-a',d,'production',proof1),'customer auto registration');
 perform pg_temp.check_true((select not offers from private.kinto_ios_devices_v3 where device_token=d),'automatic customer marketing off');
 perform pg_temp.check_true(public.kinto_register_ios_v4('customer','customer-a',d,'production',proof1,true),'customer explicit marketing opt-in');
 select registered_at into prev from private.kinto_ios_devices_v3 where device_token=d;
 perform public.kinto_register_ios_v4('customer','customer-a',d,'production',proof1);
 perform pg_temp.check_true((select offers and registered_at=prev from private.kinto_ios_devices_v3 where device_token=d),'idempotent registration preserves opt-in and snapshot');
 perform public.kinto_register_ios_v4('customer','customer-a',d2,'production',proof3);
 perform public.kinto_register_ios_v4('employee','employee-a',d,'production',proof2);
 perform pg_temp.check_true((select owner_role='employee' and owner_id='employee-a' and not offers from private.kinto_ios_devices_v3 where device_token=d),'employee replaces customer atomically');
 perform public.kinto_detach_ios_v4(d,'production',proof1);
 perform pg_temp.check_true((select owner_role='employee' from private.kinto_ios_devices_v3 where device_token=d),'stale proof cannot detach new role');
 perform public.kinto_register_ios_v4('vendor','vendor-a',d,'production',proof1,true);
 perform pg_temp.check_true((select owner_role='vendor' and not offers from private.kinto_ios_devices_v3 where device_token=d),'vendor never gets promotional consent');
 perform public.kinto_register_ios_v4('admin','admin-a',d,'production',proof2);
 perform pg_temp.check_true((select owner_role='admin' from private.kinto_ios_devices_v3 where device_token=d),'admin binding');
 begin
   perform public.kinto_register_ios_v4('employee','customer-a',d,'production',proof3);
   raise exception 'UNEXPECTED_SUCCESS';
 exception when others then
   if sqlerrm<>'INVALID_SESSION' then raise;end if;
 end;
 perform pg_temp.check_true((select owner_role='admin' from private.kinto_ios_devices_v3 where device_token=d),'invalid session cannot overwrite');
 perform public.kinto_detach_ios_v4(d,'sandbox',proof2);
 perform pg_temp.check_true(exists(select 1 from private.kinto_ios_devices_v3 where device_token=d),'wrong environment cannot detach');
 perform public.kinto_detach_ios_v4(d,'production',proof3);
 perform pg_temp.check_true(exists(select 1 from private.kinto_ios_devices_v3 where device_token=d),'wrong proof cannot detach');
 perform public.kinto_detach_ios_v4(d,'production',proof2);
 perform pg_temp.check_true(not exists(select 1 from private.kinto_ios_devices_v3 where device_token=d),'correct proof detaches only device');
 perform pg_temp.check_true(exists(select 1 from private.kinto_ios_devices_v3 where device_token=d2),'other device left intact');
 perform pg_temp.check_true(public.kinto_detach_ios_v4(d,'production',proof2),'repeat detach idempotent');
 perform public.kinto_register_ios_v4('vendor','vendor-b',d,'production',proof1);
 update private.kinto_ios_devices_v3 set owner_role='employee',registered_at=clock_timestamp()+interval '1 second' where device_token=d;
 perform public.kinto_detach_ios_v4(d,'production',proof1);
 perform pg_temp.check_true((select owner_role='employee' from private.kinto_ios_devices_v3 where device_token=d),'older v4 proof cannot detach later legacy v3 registration');
end; $$;
