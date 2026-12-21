\set ON_ERROR_STOP on
-- Disposable local database only. Existing private schema must not be reused.
begin;
do $$ begin
 if inet_server_addr() is not null or current_database()<>'remove_fixture' or to_regnamespace('private') is not null then
 raise exception 'Use a fresh local remove_fixture database over Unix socket'; end if;
end $$;
\i ci/customer-removal/fixture.sql
\i supabase/migrations/20261222020000_isolated_customer_removal.sql
do $$
declare u uuid:=gen_random_uuid(); r uuid:=gen_random_uuid(); d uuid:=gen_random_uuid(); p text:='reviews/'||r||'/'||gen_random_uuid()||'.webp';
begin
 insert into customers(id) values(u);
 insert into private.kinto_ios_deletion_requests_v1(customer_id,status) values(u,'pending');
 begin perform admin_remove_customer_v1('bad',u);raise exception 'unsafe';exception when others then assert sqlerrm='INVALID_ADMIN_SESSION';end;
 insert into orders(customer_id,status) values(u::text,'تم الشحن');
 assert admin_remove_customer_v1('admin-session',u)->>'error'='OPEN_ORDER';
 update orders set status='تم التسليم';
 update customers set wallet_balance=1;
 assert admin_remove_customer_v1('admin-session',u)->>'error'='FINANCIAL_REVIEW';
 update customers set wallet_balance=0;
 insert into kinto_deals_v1_campaigns(id,ends_at) values(d,now()+interval '1 day');
 insert into kinto_deals_v1_redemptions(customer_id,campaign_id,state) values(u,d,'confirmed');
 insert into private.kinto_deals_v1_checkout_requests_g5d(customer_id,request_id,campaign_id,result) values(u,gen_random_uuid(),d,'{}') on conflict(customer_id,request_id) do nothing;
 assert admin_remove_customer_v1('admin-session',u)->>'error'='LINKED_DEAL';
 update kinto_deals_v1_campaigns set ends_at=now()-interval '1 day';
 assert admin_remove_customer_v1('admin-session',u,true)->>'error'='LINKED_DEAL';
 assert exists(select from kinto_deals_v1_redemptions where customer_id=u);
 u:=gen_random_uuid();
 insert into customers(id) values(u);
 insert into private.kinto_ios_deletion_requests_v1(customer_id,status) values(u,'pending');
 insert into orders(customer_id,status) values(u::text,'تم التسليم');
 insert into product_reviews(id,customer_id) values(r,u);
 insert into product_review_images(review_id,storage_path) values(r,p);
 insert into storage.objects values('product-review-images',p);
 assert admin_remove_customer_v1('admin-session',u)->>'preview'='true';
 assert exists(select from customers where id=u);
 update customers set wallet_balance=2 where id=u;
 assert admin_remove_customer_v1('admin-session',u,true)->>'error'='FINANCIAL_REVIEW';
 update customers set wallet_balance=0 where id=u;
 assert admin_remove_customer_v1('admin-session',u,true)->>'ok'='true';
 assert not exists(select from customers where id=u) and not exists(select from product_reviews) and not exists(select from product_review_images);
 assert exists(select from orders where customer_id=u::text);
 assert admin_customer_media_retry_v1('admin-session')->'paths'->>0=p;
 begin update private.kinto_ios_deletion_requests_v1 set status='completed';raise exception 'unsafe';exception when others then assert sqlerrm='MEDIA_CLEANUP_REQUIRED';end;
 delete from storage.objects;
 assert admin_customer_media_retry_v1('admin-session')->'paths'='[]'::jsonb;
 update private.kinto_ios_deletion_requests_v1 set status='completed';
end $$;
rollback;
