-- G16 PHOTO EXTENSION rollback — REVIEW ONLY / NEVER RUN AUTOMATICALLY.
-- Does not touch existing G16 payment methods, invoices, orders, payment functions or stock.
-- If bank-photo records or storage objects exist, abort rather than delete customer financial media.
begin;
do $$
begin
 if to_regclass('public.kinto_g16_card_assets_v1') is not null and
    exists(select 1 from public.kinto_g16_card_assets_v1) then
   raise exception 'G16_IMAGE_ASSETS_EXIST_MANUAL_REVIEW_REQUIRED';
 end if;
 if exists(select 1 from storage.objects where bucket_id='kinto-g16-card-images-v1') then
   raise exception 'G16_PRIVATE_IMAGES_EXIST_MANUAL_REVIEW_REQUIRED';
 end if;
end $$;
drop function if exists public.kinto_g16_card_asset_commit_v1(text,uuid,text,uuid,text);
drop function if exists public.kinto_g16_card_image_code_valid_v1(text,uuid,text,uuid);
drop function if exists public.kinto_g16_employee_card_catalogue_v1(text);
drop table if exists public.kinto_g16_card_image_challenges_v1;
drop table if exists public.kinto_g16_card_assets_v1;
delete from storage.buckets
 where id='kinto-g16-card-images-v1'
 and not exists(select 1 from storage.objects where bucket_id='kinto-g16-card-images-v1');
commit;
