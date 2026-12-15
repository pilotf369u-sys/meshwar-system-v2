-- Stop both functions and disconnect the Edge login before rollback.
-- This restores the direct-db-v1 access model, including inherited PUBLIC USAGE.
begin;
set local search_path = pg_catalog, pg_temp;

do $$
begin
 if exists (select 1 from pg_stat_activity where usesysid = 'kinto_g16_transfer_edge_v1'::regrole) then
  raise exception 'Disconnect existing G16 Edge database sessions before rollback';
 end if;
end $$;

grant usage on schema public to public, kinto_g16_transfer_edge_v1;
grant execute on function public.admin_session_identity_v147(text),
 public.kinto_g16_customer_take_budget_v1(text,text),
 public.kinto_g16_destination_read_v1(text),
 public.kinto_g16_destination_admin_list_v1(text),
 public.kinto_g16_customer_otp_reserve_v2(text,uuid,text),
 public.kinto_g16_customer_otp_finalize_v2(text,uuid,text),
 public.kinto_g16_destination_activate_v1(text,uuid,text),
 public.kinto_g16_customer_image_preview_v1(text,uuid),
 public.kinto_g16_customer_image_commit_v3(text,uuid,uuid,text,text,text),
 public.kinto_g16_customer_image_method_allowed_v1(text,uuid)
 to kinto_g16_transfer_edge_v1;

do $$
declare
 recipient name;
begin
 for recipient in
  select r.rolname from kinto_g16_transfer_api_v1.public_usage_grants g
  join pg_roles r on r.oid = g.role_oid
 loop
  execute format('revoke usage on schema public from %I', recipient);
 end loop;
end $$;

drop function kinto_g16_transfer_api_v1.admin_session_identity_v147(text),
 kinto_g16_transfer_api_v1.kinto_g16_customer_take_budget_v1(text,text),
 kinto_g16_transfer_api_v1.kinto_g16_destination_read_v1(text),
 kinto_g16_transfer_api_v1.kinto_g16_destination_admin_list_v1(text),
 kinto_g16_transfer_api_v1.kinto_g16_customer_otp_reserve_v2(text,uuid,text),
 kinto_g16_transfer_api_v1.kinto_g16_customer_otp_finalize_v2(text,uuid,text),
 kinto_g16_transfer_api_v1.kinto_g16_destination_activate_v1(text,uuid,text),
 kinto_g16_transfer_api_v1.kinto_g16_customer_image_preview_v1(text,uuid),
 kinto_g16_transfer_api_v1.kinto_g16_customer_image_commit_v3(text,uuid,uuid,text,text,text),
 kinto_g16_transfer_api_v1.kinto_g16_customer_image_method_allowed_v1(text,uuid);
drop table kinto_g16_transfer_api_v1.public_usage_grants;
drop schema kinto_g16_transfer_api_v1;

commit;
