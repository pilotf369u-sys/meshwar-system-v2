-- Review only. Stop the two new endpoints and preserve the activation audit first.
begin;
drop function public.kinto_g16_customer_image_commit_v2(text,uuid,uuid,text,text,text);
drop function public.kinto_g16_customer_otp_finalize_v2(text,uuid,text);
drop function public.kinto_g16_customer_otp_reserve_v2(text,uuid,text);
drop function public.kinto_g16_destination_read_v1(text);
drop function public.kinto_g16_destination_activate_v1(text,uuid,text);
drop function public.kinto_g16_destination_admin_list_v1(text);
drop function private.kinto_g16_destination_candidates_v1();
drop table public.kinto_g16_destination_active_v1,public.kinto_g16_destination_challenges_v1,
 public.kinto_g16_destination_reviewed_images_v1,public.kinto_g16_destination_audit_v1;
commit;
