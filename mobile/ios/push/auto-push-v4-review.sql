-- REVIEW CANDIDATE ONLY: isolated Build 8 push change. Do not apply before tests.
-- Two nullable device-scoped columns; existing Build 6/7 RPC and worker remain compatible.
begin;
alter table private.kinto_ios_devices_v3
 add column detach_hash_v4 bytea check (detach_hash_v4 is null or octet_length(detach_hash_v4)=32),
 add column detach_registered_at_v4 timestamptz;

create function public.kinto_register_ios_v4(
 p_role text,p_session_token text,p_device text,p_environment text,p_proof text,p_offers boolean default null
) returns boolean language plpgsql security definer
set search_path=pg_catalog,public,private,extensions,pg_temp as $$
declare
 v_owner text;
 v_device text:=lower(p_device);
 v_now timestamptz:=clock_timestamp();
 v_hash bytea;
begin
 if p_environment is null or p_environment not in ('sandbox','production')
   or v_device is null or v_device !~ '^[0-9a-f]+$' or length(v_device) not between 32 and 512 or length(v_device)%2<>0
   or p_proof is null or p_proof !~ '^[0-9a-f]{64}$' then
   raise exception 'PUSH_DEVICE_INVALID' using errcode='22023';
 end if;
 v_owner:=private.kinto_ios_owner_v3(p_role,p_session_token);
 v_hash:=extensions.digest(p_proof,'sha256');
 insert into private.kinto_ios_devices_v3 as d
   (environment,device_token,owner_role,owner_id,session_hash,offers,registered_at,detach_hash_v4,detach_registered_at_v4)
 values(p_environment,v_device,p_role,v_owner,extensions.digest(p_session_token,'sha256'),
   p_role='customer' and coalesce(p_offers,false),v_now,v_hash,v_now)
 on conflict(environment,device_token) do update set
   owner_role=excluded.owner_role,owner_id=excluded.owner_id,session_hash=excluded.session_hash,
   offers=excluded.owner_role='customer' and coalesce(p_offers,
     case when d.owner_role=excluded.owner_role and d.owner_id=excluded.owner_id then d.offers else false end),
   registered_at=v_now,detach_hash_v4=v_hash,detach_registered_at_v4=v_now
 where (d.owner_role,d.owner_id,d.session_hash,d.offers,d.detach_hash_v4)
   is distinct from (excluded.owner_role,excluded.owner_id,excluded.session_hash,
     excluded.owner_role='customer' and coalesce(p_offers,
       case when d.owner_role=excluded.owner_role and d.owner_id=excluded.owner_id then d.offers else false end),v_hash)
   or d.detach_registered_at_v4 is distinct from d.registered_at;
 return true;
end; $$;
revoke all on function public.kinto_register_ios_v4(text,text,text,text,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.kinto_register_ios_v4(text,text,text,text,text,boolean) to anon,authenticated;

-- A device capability is independent of the login session, so logout may finish
-- normally even if the old user token has already been revoked. Never stop other devices.
-- A stale proof cannot unlink a subsequent binding (including a v3 account switch).
create function public.kinto_detach_ios_v4(p_device text,p_environment text,p_proof text)
returns boolean language plpgsql security definer
set search_path=pg_catalog,public,private,extensions,pg_temp as $$
begin
 if p_environment is null or p_environment not in ('sandbox','production')
   or p_device is null or lower(p_device) !~ '^[0-9a-f]+$' or length(p_device) not between 32 and 512 or length(p_device)%2<>0
   or p_proof is null or p_proof !~ '^[0-9a-f]{64}$' then
   raise exception 'PUSH_DEVICE_INVALID' using errcode='22023';
 end if;
 delete from private.kinto_ios_devices_v3 d
 where d.environment=p_environment and d.device_token=lower(p_device)
   and d.detach_hash_v4=extensions.digest(p_proof,'sha256')
   and d.detach_registered_at_v4=d.registered_at;
 -- Idempotent; do not disclose whether a device or proof existed.
 return true;
end; $$;
revoke all on function public.kinto_detach_ios_v4(text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.kinto_detach_ios_v4(text,text,text) to anon,authenticated;
commit;
