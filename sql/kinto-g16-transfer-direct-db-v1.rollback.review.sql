-- Stop both Edge functions and let in-flight requests finish before running.
begin;
drop function public.kinto_g16_customer_image_method_allowed_v1(text,uuid);
revoke execute on function public.admin_session_identity_v147(text),
 public.kinto_g16_customer_take_budget_v1(text,text),
 public.kinto_g16_destination_read_v1(text),
 public.kinto_g16_destination_admin_list_v1(text),
 public.kinto_g16_customer_otp_reserve_v2(text,uuid,text),
 public.kinto_g16_customer_otp_finalize_v2(text,uuid,text),
 public.kinto_g16_destination_activate_v1(text,uuid,text),
 public.kinto_g16_customer_image_preview_v1(text,uuid),
 public.kinto_g16_customer_image_commit_v3(text,uuid,uuid,text,text,text)
 from kinto_g16_transfer_edge_v1;
revoke usage on schema public from kinto_g16_transfer_edge_v1;
drop role kinto_g16_transfer_edge_v1;
commit;
