-- Run as the database owner after direct-db-v1, with both functions stopped
-- and old PostgreSQL sessions for the Edge login disconnected.
begin;
set local search_path = pg_catalog, pg_temp;

do $$
declare
 edge pg_roles%rowtype;
begin
 select * into strict edge from pg_roles where rolname = 'kinto_g16_transfer_edge_v1';
 if edge.rolsuper or edge.rolinherit or edge.rolcreaterole
  or exists (select 1 from pg_auth_members where member = edge.oid or roleid = edge.oid)
 then
  raise exception 'G16 isolation requires the dedicated login with no role memberships';
 end if;
 if exists (select 1 from pg_stat_activity where usesysid = edge.oid) then
  raise exception 'Disconnect existing G16 Edge database sessions before isolation';
 end if;
 if not exists (
  select 1 from pg_namespace n
  cross join lateral aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) a
  where n.nspname = 'public' and a.grantee = 0 and a.privilege_type = 'USAGE'
 ) then
  raise exception 'Expected PUBLIC USAGE on schema public after direct-db-v1';
 end if;
end $$;

create schema kinto_g16_transfer_api_v1;
revoke all on schema kinto_g16_transfer_api_v1 from public;

-- Record only the extra grants this migration adds so rollback can remove them
-- and preserve explicit USAGE grants that predated the migration.
create table kinto_g16_transfer_api_v1.public_usage_grants (role_oid oid primary key);
revoke all on table kinto_g16_transfer_api_v1.public_usage_grants from public;

revoke usage on schema public from public, kinto_g16_transfer_edge_v1;

insert into kinto_g16_transfer_api_v1.public_usage_grants (role_oid)
select oid from pg_roles
where rolname <> 'kinto_g16_transfer_edge_v1' and not has_schema_privilege(oid, 'public', 'USAGE');

do $$
declare
 recipient name;
begin
 for recipient in
  select r.rolname from kinto_g16_transfer_api_v1.public_usage_grants g
  join pg_roles r on r.oid = g.role_oid
 loop
  execute format('grant usage on schema public to %I', recipient);
 end loop;
 if has_schema_privilege('kinto_g16_transfer_edge_v1', 'public', 'USAGE')
  or has_schema_privilege('kinto_g16_transfer_edge_v1', 'public', 'CREATE')
  or exists (
   select 1 from pg_roles where rolname <> 'kinto_g16_transfer_edge_v1'
   and not has_schema_privilege(oid, 'public', 'USAGE')
  )
 then
  raise exception 'G16 isolation failed to preserve the expected schema permissions';
 end if;
end $$;

create function kinto_g16_transfer_api_v1.admin_session_identity_v147(text)
returns jsonb language sql security definer set search_path = pg_catalog, pg_temp
return public.admin_session_identity_v147($1);
create function kinto_g16_transfer_api_v1.kinto_g16_customer_take_budget_v1(text,text)
returns boolean language sql security definer set search_path = pg_catalog, pg_temp
return public.kinto_g16_customer_take_budget_v1($1, $2);
create function kinto_g16_transfer_api_v1.kinto_g16_destination_read_v1(text)
returns jsonb language sql security definer set search_path = pg_catalog, pg_temp
return public.kinto_g16_destination_read_v1($1);
create function kinto_g16_transfer_api_v1.kinto_g16_destination_admin_list_v1(text)
returns jsonb language sql security definer set search_path = pg_catalog, pg_temp
return public.kinto_g16_destination_admin_list_v1($1);
create function kinto_g16_transfer_api_v1.kinto_g16_customer_otp_reserve_v2(text,uuid,text)
returns jsonb language sql security definer set search_path = pg_catalog, pg_temp
return public.kinto_g16_customer_otp_reserve_v2($1, $2, $3);
create function kinto_g16_transfer_api_v1.kinto_g16_customer_otp_finalize_v2(text,uuid,text)
returns jsonb language sql security definer set search_path = pg_catalog, pg_temp
return public.kinto_g16_customer_otp_finalize_v2($1, $2, $3);
create function kinto_g16_transfer_api_v1.kinto_g16_destination_activate_v1(text,uuid,text)
returns jsonb language sql security definer set search_path = pg_catalog, pg_temp
return public.kinto_g16_destination_activate_v1($1, $2, $3);
create function kinto_g16_transfer_api_v1.kinto_g16_customer_image_preview_v1(text,uuid)
returns jsonb language sql security definer set search_path = pg_catalog, pg_temp
return public.kinto_g16_customer_image_preview_v1($1, $2);
create function kinto_g16_transfer_api_v1.kinto_g16_customer_image_commit_v3(text,uuid,uuid,text,text,text)
returns jsonb language sql security definer set search_path = pg_catalog, pg_temp
return public.kinto_g16_customer_image_commit_v3($1, $2, $3, $4, $5, $6);
create function kinto_g16_transfer_api_v1.kinto_g16_customer_image_method_allowed_v1(text,uuid)
returns boolean language sql security definer set search_path = pg_catalog, pg_temp
return public.kinto_g16_customer_image_method_allowed_v1($1, $2);

revoke execute on all functions in schema kinto_g16_transfer_api_v1 from public;
grant usage on schema kinto_g16_transfer_api_v1 to kinto_g16_transfer_edge_v1;
grant execute on all functions in schema kinto_g16_transfer_api_v1 to kinto_g16_transfer_edge_v1;

revoke execute on function public.admin_session_identity_v147(text),
 public.kinto_g16_customer_take_budget_v1(text,text),
 public.kinto_g16_destination_read_v1(text),
 public.kinto_g16_destination_admin_list_v1(text),
 public.kinto_g16_customer_otp_reserve_v2(text,uuid,text),
 public.kinto_g16_customer_otp_finalize_v2(text,uuid,text),
 public.kinto_g16_destination_activate_v1(text,uuid,text),
 public.kinto_g16_customer_image_preview_v1(text,uuid),
 public.kinto_g16_customer_image_commit_v3(text,uuid,uuid,text,text,text),
 public.kinto_g16_customer_image_method_allowed_v1(text,uuid)
 from kinto_g16_transfer_edge_v1;

-- Reject unexpected default grants on newly created objects.
do $$
declare
 api_schema oid := 'kinto_g16_transfer_api_v1'::regnamespace;
 edge oid := 'kinto_g16_transfer_edge_v1'::regrole;
begin
 if exists (
  select 1 from pg_namespace n
  cross join lateral aclexplode(n.nspacl) a
  where n.oid = api_schema
  and (a.grantee not in (n.nspowner, edge) or (a.grantee = edge and (a.privilege_type <> 'USAGE' or a.is_grantable)))
 ) or exists (
  select 1 from pg_proc p
  cross join lateral aclexplode(p.proacl) a
  where p.pronamespace = api_schema
  and (a.grantee not in (p.proowner, edge) or (a.grantee = edge and a.is_grantable))
 ) or exists (
  select 1 from pg_class c
  cross join lateral aclexplode(c.relacl) a
  where c.relnamespace = api_schema and a.grantee <> c.relowner
 ) then
  raise exception 'Unexpected ACL on G16 isolation objects';
 end if;
end $$;

commit;
