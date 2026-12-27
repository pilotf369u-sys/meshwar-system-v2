-- REVIEW ONLY: do not apply to production until isolated database tests pass.
-- APNs device registration for the four existing role sessions; no event or order writes.
begin;
create table private.kinto_ios_devices_v3 (
  environment text not null check (environment in ('sandbox','production')),
  device_token text not null check (device_token ~ '^[0-9a-f]+),
  owner_role text not null check (owner_role in ('customer','vendor','employee','admin')),
  owner_id text not null,
  session_hash bytea not null check (octet_length(session_hash)=32),
  offers boolean not null default false check (owner_role='customer' or not offers),
  registered_at timestamptz not null default now(),
  primary key(environment,device_token)
);
create index kinto_ios_devices_v3_owner on private.kinto_ios_devices_v3(owner_role,owner_id);
alter table private.kinto_ios_devices_v3 enable row level security;
revoke all on private.kinto_ios_devices_v3 from public,anon,authenticated,service_role;

create function private.kinto_ios_owner_v3(p_role text,p_session_token text)
returns text language plpgsql security definer
set search_path=pg_catalog,public,private,extensions,pg_temp as $$
begin
  case p_role
    when 'customer' then return private.require_customer_review_session(p_session_token)::text;
    when 'vendor' then return private.require_vendor_session(p_session_token)::text;
    when 'employee' then return private.require_employee_session_v143(p_session_token);
    when 'admin' then return private.require_admin_session_v147(p_session_token);
    else raise exception 'PUSH_ROLE_INVALID' using errcode='22023';
  end case;
end; $$;
revoke all on function private.kinto_ios_owner_v3(text,text) from public,anon,authenticated,service_role;

-- Bind exactly one role/account to each device per APNs environment.
-- No supplied account ID is accepted. Caller must prove a current role session.
create function public.kinto_register_ios_v3(p_role text,p_session_token text,p_device text,p_environment text,p_offers boolean default false)
returns boolean language plpgsql security definer
set search_path=pg_catalog,public,private,extensions,pg_temp as $$
declare v_owner text; v_device text:=lower(p_device);
begin
  if p_environment is null or p_environment not in ('sandbox','production')
    or v_device is null or v_device !~ '^[0-9a-f]+ then
    raise exception 'PUSH_DEVICE_INVALID' using errcode='22023';
  end if;
  v_owner:=private.kinto_ios_owner_v3(p_role,p_session_token);
  insert into private.kinto_ios_devices_v3(environment,device_token,owner_role,owner_id,session_hash,offers)
    values(p_environment,v_device,p_role,v_owner,extensions.digest(p_session_token,'sha256'),p_role='customer' and coalesce(p_offers,false))
    on conflict(environment,device_token) do update set
      owner_role=excluded.owner_role, owner_id=excluded.owner_id, session_hash=excluded.session_hash,
      offers=excluded.offers,registered_at=now()
    where (kinto_ios_devices_v3.owner_role,kinto_ios_devices_v3.owner_id,kinto_ios_devices_v3.session_hash,kinto_ios_devices_v3.offers)
      is distinct from (excluded.owner_role,excluded.owner_id,excluded.session_hash,excluded.offers);
  return true;
end; $$;
revoke all on function public.kinto_register_ios_v3(text,text,text,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.kinto_register_ios_v3(text,text,text,text,boolean) to anon,authenticated;

create function public.kinto_stop_ios_v3(p_role text,p_session_token text)
returns boolean language plpgsql security definer
set search_path=pg_catalog,public,private,extensions,pg_temp as $$
declare v_owner text;
begin
  v_owner:=private.kinto_ios_owner_v3(p_role,p_session_token);
  delete from private.kinto_ios_devices_v3 where owner_role=p_role and owner_id=v_owner;
  return true;
end; $$;
revoke all on function public.kinto_stop_ios_v3(text,text) from public,anon,authenticated,service_role;
grant execute on function public.kinto_stop_ios_v3(text,text) to anon,authenticated;

-- Compatibility with installed RC6 customer native bridge.
create function public.kinto_register_ios_v2(p_session_token text,p_device text,p_environment text,p_offers boolean)
returns boolean language sql security definer
set search_path=pg_catalog,public,private,extensions,pg_temp as $$
  select public.kinto_register_ios_v3('customer',p_session_token,p_device,p_environment,p_offers);
$$;
create function public.kinto_stop_ios_v2(p_session_token text)
returns boolean language sql security definer
set search_path=pg_catalog,public,private,extensions,pg_temp as $$
  select public.kinto_stop_ios_v3('customer',p_session_token);
$$;
revoke all on function public.kinto_register_ios_v2(text,text,text,boolean) from public,anon,authenticated,service_role;
revoke all on function public.kinto_stop_ios_v2(text) from public,anon,authenticated,service_role;
grant execute on function public.kinto_register_ios_v2(text,text,text,boolean) to anon,authenticated;
grant execute on function public.kinto_stop_ios_v2(text) to anon,authenticated;
-- No delivery RPC and no scheduled job in this registration-only stage.
-- A future sender MUST re-check session hash, owner and expiry/revocation,
-- store active status, consent and recipient scope immediately before sending.
commit;
 and length(device_token) between 32 and 512 and length(device_token)%2=0),
  owner_role text not null check (owner_role in ('customer','vendor','employee','admin')),
  owner_id text not null,
  session_hash bytea not null check (octet_length(session_hash)=32),
  offers boolean not null default false check (owner_role='customer' or not offers),
  registered_at timestamptz not null default now(),
  primary key(environment,device_token)
);
create index kinto_ios_devices_v3_owner on private.kinto_ios_devices_v3(owner_role,owner_id);
alter table private.kinto_ios_devices_v3 enable row level security;
revoke all on private.kinto_ios_devices_v3 from public,anon,authenticated,service_role;

create function private.kinto_ios_owner_v3(p_role text,p_session_token text)
returns text language plpgsql security definer
set search_path=pg_catalog,public,private,extensions,pg_temp as $$
begin
  case p_role
    when 'customer' then return private.require_customer_review_session(p_session_token)::text;
    when 'vendor' then return private.require_vendor_session(p_session_token)::text;
    when 'employee' then return private.require_employee_session_v143(p_session_token);
    when 'admin' then return private.require_admin_session_v147(p_session_token);
    else raise exception 'PUSH_ROLE_INVALID' using errcode='22023';
  end case;
end; $$;
revoke all on function private.kinto_ios_owner_v3(text,text) from public,anon,authenticated,service_role;

-- Bind exactly one role/account to each device per APNs environment.
-- No supplied account ID is accepted. Caller must prove a current role session.
create function public.kinto_register_ios_v3(p_role text,p_session_token text,p_device text,p_environment text,p_offers boolean default false)
returns boolean language plpgsql security definer
set search_path=pg_catalog,public,private,extensions,pg_temp as $$
declare v_owner text; v_device text:=lower(p_device);
begin
  if p_environment is null or p_environment not in ('sandbox','production')
    or v_device is null or v_device !~ '^[0-9a-f]{32,512}$' or length(v_device)%2<>0 then
    raise exception 'PUSH_DEVICE_INVALID' using errcode='22023';
  end if;
  v_owner:=private.kinto_ios_owner_v3(p_role,p_session_token);
  insert into private.kinto_ios_devices_v3(environment,device_token,owner_role,owner_id,session_hash,offers)
    values(p_environment,v_device,p_role,v_owner,extensions.digest(p_session_token,'sha256'),p_role='customer' and coalesce(p_offers,false))
    on conflict(environment,device_token) do update set
      owner_role=excluded.owner_role, owner_id=excluded.owner_id, session_hash=excluded.session_hash,
      offers=excluded.offers,registered_at=now()
    where (kinto_ios_devices_v3.owner_role,kinto_ios_devices_v3.owner_id,kinto_ios_devices_v3.session_hash,kinto_ios_devices_v3.offers)
      is distinct from (excluded.owner_role,excluded.owner_id,excluded.session_hash,excluded.offers);
  return true;
end; $$;
revoke all on function public.kinto_register_ios_v3(text,text,text,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.kinto_register_ios_v3(text,text,text,text,boolean) to anon,authenticated;

create function public.kinto_stop_ios_v3(p_role text,p_session_token text)
returns boolean language plpgsql security definer
set search_path=pg_catalog,public,private,extensions,pg_temp as $$
declare v_owner text;
begin
  v_owner:=private.kinto_ios_owner_v3(p_role,p_session_token);
  delete from private.kinto_ios_devices_v3 where owner_role=p_role and owner_id=v_owner;
  return true;
end; $$;
revoke all on function public.kinto_stop_ios_v3(text,text) from public,anon,authenticated,service_role;
grant execute on function public.kinto_stop_ios_v3(text,text) to anon,authenticated;

-- Compatibility with installed RC6 customer native bridge.
create function public.kinto_register_ios_v2(p_session_token text,p_device text,p_environment text,p_offers boolean)
returns boolean language sql security definer
set search_path=pg_catalog,public,private,extensions,pg_temp as $$
  select public.kinto_register_ios_v3('customer',p_session_token,p_device,p_environment,p_offers);
$$;
create function public.kinto_stop_ios_v2(p_session_token text)
returns boolean language sql security definer
set search_path=pg_catalog,public,private,extensions,pg_temp as $$
  select public.kinto_stop_ios_v3('customer',p_session_token);
$$;
revoke all on function public.kinto_register_ios_v2(text,text,text,boolean) from public,anon,authenticated,service_role;
revoke all on function public.kinto_stop_ios_v2(text) from public,anon,authenticated,service_role;
grant execute on function public.kinto_register_ios_v2(text,text,text,boolean) to anon,authenticated;
grant execute on function public.kinto_stop_ios_v2(text) to anon,authenticated;
-- No delivery RPC and no scheduled job in this registration-only stage.
-- A future sender MUST re-check session hash, owner and expiry/revocation,
-- store active status, consent and recipient scope immediately before sending.
commit;
 or length(v_device) not between 32 and 512 or length(v_device)%2<>0 then
    raise exception 'PUSH_DEVICE_INVALID' using errcode='22023';
  end if;
  v_owner:=private.kinto_ios_owner_v3(p_role,p_session_token);
  insert into private.kinto_ios_devices_v3(environment,device_token,owner_role,owner_id,session_hash,offers)
    values(p_environment,v_device,p_role,v_owner,extensions.digest(p_session_token,'sha256'),p_role='customer' and coalesce(p_offers,false))
    on conflict(environment,device_token) do update set
      owner_role=excluded.owner_role, owner_id=excluded.owner_id, session_hash=excluded.session_hash,
      offers=excluded.offers,registered_at=now()
    where (kinto_ios_devices_v3.owner_role,kinto_ios_devices_v3.owner_id,kinto_ios_devices_v3.session_hash,kinto_ios_devices_v3.offers)
      is distinct from (excluded.owner_role,excluded.owner_id,excluded.session_hash,excluded.offers);
  return true;
end; $$;
revoke all on function public.kinto_register_ios_v3(text,text,text,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.kinto_register_ios_v3(text,text,text,text,boolean) to anon,authenticated;

create function public.kinto_stop_ios_v3(p_role text,p_session_token text)
returns boolean language plpgsql security definer
set search_path=pg_catalog,public,private,extensions,pg_temp as $$
declare v_owner text;
begin
  v_owner:=private.kinto_ios_owner_v3(p_role,p_session_token);
  delete from private.kinto_ios_devices_v3 where owner_role=p_role and owner_id=v_owner;
  return true;
end; $$;
revoke all on function public.kinto_stop_ios_v3(text,text) from public,anon,authenticated,service_role;
grant execute on function public.kinto_stop_ios_v3(text,text) to anon,authenticated;

-- Compatibility with installed RC6 customer native bridge.
create function public.kinto_register_ios_v2(p_session_token text,p_device text,p_environment text,p_offers boolean)
returns boolean language sql security definer
set search_path=pg_catalog,public,private,extensions,pg_temp as $$
  select public.kinto_register_ios_v3('customer',p_session_token,p_device,p_environment,p_offers);
$$;
create function public.kinto_stop_ios_v2(p_session_token text)
returns boolean language sql security definer
set search_path=pg_catalog,public,private,extensions,pg_temp as $$
  select public.kinto_stop_ios_v3('customer',p_session_token);
$$;
revoke all on function public.kinto_register_ios_v2(text,text,text,boolean) from public,anon,authenticated,service_role;
revoke all on function public.kinto_stop_ios_v2(text) from public,anon,authenticated,service_role;
grant execute on function public.kinto_register_ios_v2(text,text,text,boolean) to anon,authenticated;
grant execute on function public.kinto_stop_ios_v2(text) to anon,authenticated;
-- No delivery RPC and no scheduled job in this registration-only stage.
-- A future sender MUST re-check session hash, owner and expiry/revocation,
-- store active status, consent and recipient scope immediately before sending.
commit;
 and length(device_token) between 32 and 512 and length(device_token)%2=0),
  owner_role text not null check (owner_role in ('customer','vendor','employee','admin')),
  owner_id text not null,
  session_hash bytea not null check (octet_length(session_hash)=32),
  offers boolean not null default false check (owner_role='customer' or not offers),
  registered_at timestamptz not null default now(),
  primary key(environment,device_token)
);
create index kinto_ios_devices_v3_owner on private.kinto_ios_devices_v3(owner_role,owner_id);
alter table private.kinto_ios_devices_v3 enable row level security;
revoke all on private.kinto_ios_devices_v3 from public,anon,authenticated,service_role;

create function private.kinto_ios_owner_v3(p_role text,p_session_token text)
returns text language plpgsql security definer
set search_path=pg_catalog,public,private,extensions,pg_temp as $$
begin
  case p_role
    when 'customer' then return private.require_customer_review_session(p_session_token)::text;
    when 'vendor' then return private.require_vendor_session(p_session_token)::text;
    when 'employee' then return private.require_employee_session_v143(p_session_token);
    when 'admin' then return private.require_admin_session_v147(p_session_token);
    else raise exception 'PUSH_ROLE_INVALID' using errcode='22023';
  end case;
end; $$;
revoke all on function private.kinto_ios_owner_v3(text,text) from public,anon,authenticated,service_role;

-- Bind exactly one role/account to each device per APNs environment.
-- No supplied account ID is accepted. Caller must prove a current role session.
create function public.kinto_register_ios_v3(p_role text,p_session_token text,p_device text,p_environment text,p_offers boolean default false)
returns boolean language plpgsql security definer
set search_path=pg_catalog,public,private,extensions,pg_temp as $$
declare v_owner text; v_device text:=lower(p_device);
begin
  if p_environment is null or p_environment not in ('sandbox','production')
    or v_device is null or v_device !~ '^[0-9a-f]{32,512}$' or length(v_device)%2<>0 then
    raise exception 'PUSH_DEVICE_INVALID' using errcode='22023';
  end if;
  v_owner:=private.kinto_ios_owner_v3(p_role,p_session_token);
  insert into private.kinto_ios_devices_v3(environment,device_token,owner_role,owner_id,session_hash,offers)
    values(p_environment,v_device,p_role,v_owner,extensions.digest(p_session_token,'sha256'),p_role='customer' and coalesce(p_offers,false))
    on conflict(environment,device_token) do update set
      owner_role=excluded.owner_role, owner_id=excluded.owner_id, session_hash=excluded.session_hash,
      offers=excluded.offers,registered_at=now()
    where (kinto_ios_devices_v3.owner_role,kinto_ios_devices_v3.owner_id,kinto_ios_devices_v3.session_hash,kinto_ios_devices_v3.offers)
      is distinct from (excluded.owner_role,excluded.owner_id,excluded.session_hash,excluded.offers);
  return true;
end; $$;
revoke all on function public.kinto_register_ios_v3(text,text,text,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.kinto_register_ios_v3(text,text,text,text,boolean) to anon,authenticated;

create function public.kinto_stop_ios_v3(p_role text,p_session_token text)
returns boolean language plpgsql security definer
set search_path=pg_catalog,public,private,extensions,pg_temp as $$
declare v_owner text;
begin
  v_owner:=private.kinto_ios_owner_v3(p_role,p_session_token);
  delete from private.kinto_ios_devices_v3 where owner_role=p_role and owner_id=v_owner;
  return true;
end; $$;
revoke all on function public.kinto_stop_ios_v3(text,text) from public,anon,authenticated,service_role;
grant execute on function public.kinto_stop_ios_v3(text,text) to anon,authenticated;

-- Compatibility with installed RC6 customer native bridge.
create function public.kinto_register_ios_v2(p_session_token text,p_device text,p_environment text,p_offers boolean)
returns boolean language sql security definer
set search_path=pg_catalog,public,private,extensions,pg_temp as $$
  select public.kinto_register_ios_v3('customer',p_session_token,p_device,p_environment,p_offers);
$$;
create function public.kinto_stop_ios_v2(p_session_token text)
returns boolean language sql security definer
set search_path=pg_catalog,public,private,extensions,pg_temp as $$
  select public.kinto_stop_ios_v3('customer',p_session_token);
$$;
revoke all on function public.kinto_register_ios_v2(text,text,text,boolean) from public,anon,authenticated,service_role;
revoke all on function public.kinto_stop_ios_v2(text) from public,anon,authenticated,service_role;
grant execute on function public.kinto_register_ios_v2(text,text,text,boolean) to anon,authenticated;
grant execute on function public.kinto_stop_ios_v2(text) to anon,authenticated;
-- No delivery RPC and no scheduled job in this registration-only stage.
-- A future sender MUST re-check session hash, owner and expiry/revocation,
-- store active status, consent and recipient scope immediately before sending.
commit;
