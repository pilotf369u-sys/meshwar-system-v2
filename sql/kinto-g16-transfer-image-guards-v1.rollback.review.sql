-- Review only. Stop the four endpoints and restore their prior sources before rollback.
begin;
drop function if exists public.kinto_g16_reserve_image_otp_v1(text,uuid,text);
drop function if exists public.kinto_g16_take_edge_budget_v1(text,text);
drop index if exists public.kinto_g16_image_challenges_admin_created_v1;
drop table if exists public.kinto_g16_edge_budgets_v1;
commit;
