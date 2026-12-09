-- Apply after the existing image-isolation SQL in the authorized test environment.
begin;
create role kinto_g16_transfer_edge_v1 login noinherit nosuperuser nocreatedb nocreaterole
 noreplication nobypassrls connection limit 12;
grant usage on schema public to kinto_g16_transfer_edge_v1;

create function public.kinto_g16_customer_image_method_allowed_v1(p_session_token text,p_method_id uuid)
returns boolean language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
 perform private.require_admin_session_v147(p_session_token);
 return exists(
  select 1 from public.kinto_payment_methods_g16
  where id=p_method_id and method_type='manual' and is_enabled and destination_verified_at is not null
 );
end $$;

revoke all on function public.kinto_g16_customer_image_method_allowed_v1(text,uuid)
 from public,anon,authenticated,service_role;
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
commit;
