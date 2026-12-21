create schema private;
create schema storage;
create table storage.objects(bucket_id text,name text);
create table public.customer_favorite_items(id uuid,list_id uuid,customer_id uuid,store_id uuid,product_id uuid,created_at timestamp with time zone);
create table private.product_review_storage_deletions_v150(expires_at timestamp with time zone,created_at timestamp with time zone,storage_path text);
create table private.kinto_payments_p5(attempt_id uuid,amount numeric,order_ids text,quote_snapshot jsonb,created_at timestamp with time zone,updated_at timestamp with time zone,kp_number text,customer_id text,payment_kind text,currency text,status text);
create table private.kinto_deals_v1_checkout_requests_g5d(customer_id uuid,request_id uuid,campaign_id uuid,result jsonb,created_at timestamp with time zone,payload_hash text);
create table private.product_review_upload_tickets_v150(used_at timestamp with time zone,created_at timestamp with time zone,id uuid,review_id uuid,customer_id uuid,byte_size integer,expires_at timestamp with time zone,storage_path text,mime_type text);
create table public.product_review_images(id uuid,review_id uuid,byte_size integer,width integer,height integer,sort_order smallint,created_at timestamp with time zone,moderated_at timestamp with time zone,moderated_by uuid,storage_path text,mime_type text,moderation_status text);
create table public.kinto_customer_admin_notice_recipients(notice_id uuid,read_at timestamp with time zone,customer_id text);
create table private.kinto_world_orders_v1(order_no bigint,customer_id uuid,request_key uuid,request jsonb,estimates jsonb,id uuid,revision bigint,quote jsonb,payment jsonb,purchase jsonb,created_at timestamp with time zone,updated_at timestamp with time zone,state text);
create table public.kinto_loyalty_coupons(id uuid,points bigint,issued_at timestamp with time zone,expires_at timestamp with time zone,used_at timestamp with time zone,campaign_id uuid,customer_id text,store_id text,currency text,source_order_id text,status text,used_order_id text,funded_by text);
create table public.orders(id uuid,created_at timestamp with time zone,total_price numeric,delivery_fee numeric,settlement_id bigint,delivery_agent_id uuid,postponed_date timestamp with time zone,is_settled boolean,cost_price numeric,snapshot_cost_price numeric,vendor_settlement_id bigint,vendor_settled_at timestamp with time zone,external_shipping_fee numeric,shipping_snapshot jsonb,shipping_version bigint,reward_discount_amount numeric,reward_discount_snapshot jsonb,loyalty_points_earned bigint,loyalty_points_redeemed bigint,kinto_campaign_id uuid,kinto_campaign_discount_amount numeric,kinto_campaign_discount_snapshot jsonb,local_customer_first boolean,local_customer_approved_at timestamp with time zone,tracking_number text,customer_phone text,details text,status text,assigned_agent text,branch text,customer_id text,customer_name text,order_code text,items text,order_url text,image_url text,currency text,branch_id text,branch_name text,courier_id text,courier_name text,rejection_reason text,settlement_status text,reference_order_no text,delivery_payment_type text,parcel_image_url text,delivery_rejection_reason text,external_shipping_currency character varying,delivery_currency text,shipping_company_name text,reward_discount_currency text,kinto_campaign_discount_currency text);
create table public.customer_portal_sessions(customer_id uuid,expires_at timestamp with time zone,created_at timestamp with time zone,token_hash text);
create table public.customers(id uuid,created_at timestamp with time zone,cart_items jsonb,rewards_log jsonb,wallet_balance numeric,rewards_count integer,current_cycle_delivered integer,reward_balances jsonb,secondary_phone text,wallet_currency text,name text,phone text,email text,country text,address text,code text,password text,state text);
create table public.order_store_segments(id uuid,order_id uuid,store_id uuid,items_snapshot jsonb,quantity_total integer,subtotal_local numeric,payment_confirmed boolean,confirmed_at timestamp with time zone,customer_snapshot jsonb,commission_snapshot jsonb,created_at timestamp with time zone,updated_at timestamp with time zone,vendor_settlement_archive_id uuid,vendor_payment_status text,invoice_version text,store_name_snapshot text,currency text,store_status text);
create table public.product_review_image_payloads(image_id uuid,image_bytes bytea,content_sha256 bytea,created_at timestamp with time zone);
create table public.kinto_loyalty_wallets(progress_points bigint,fractional_carry numeric,updated_at timestamp with time zone,customer_id text,store_id text,currency text);
create table private.kinto_payment_finalize_permits_p5(transaction_id bigint,attempt_id uuid,created_at timestamp with time zone,customer_id text);
create table public.kinto_deals_v1_campaigns(id uuid,store_id uuid,starts_at timestamp with time zone,ends_at timestamp with time zone,threshold_units integer,gift_product_id uuid,gift_selected_options jsonb,max_uses_per_customer integer,max_units_per_customer integer,max_total_redemptions integer,terms_snapshot jsonb,created_at timestamp with time zone,updated_at timestamp with time zone,submitted_at timestamp with time zone,title text,description text,kind text,status text);
create table private.kinto_ios_deletion_requests_v1(id bigint,customer_id uuid,requested_at timestamp with time zone,completed_at timestamp with time zone,notice_phone text,status text,completed_by text);
create table private.kinto_payment_attempts_p4(id uuid,amount numeric,quote_snapshot jsonb,created_at timestamp with time zone,expires_at timestamp with time zone,updated_at timestamp with time zone,customer_id text,idempotency_key text,provider_key text,provider_reference text,currency text,status text);
create table private.kinto_payment_campaign_holds_p5(attempt_id uuid,campaign_id uuid,expires_at timestamp with time zone,created_at timestamp with time zone,updated_at timestamp with time zone,customer_id text,status text,request_hash text);
create table public.kinto_deals_v1_redemptions(id uuid,campaign_id uuid,store_id uuid,customer_id uuid,order_id uuid,qualifying_units integer,gift_product_id uuid,frozen_snapshot jsonb,created_at timestamp with time zone,updated_at timestamp with time zone,state text);
create table private.customer_password_change_attempts_v1(customer_id uuid,failed_attempts integer,window_start timestamp with time zone,locked_until timestamp with time zone);
create table public.product_reviews(updated_at timestamp with time zone,id uuid,customer_id uuid,order_id uuid,order_store_segment_id uuid,store_id uuid,product_id uuid,rating smallint,verified_purchase boolean,moderated_at timestamp with time zone,moderated_by uuid,created_at timestamp with time zone,moderation_note text,product_reference text,product_name_snapshot text,product_image_snapshot text,moderation_status text,comment text);
CREATE FUNCTION private.require_admin_session_v147(text) RETURNS text LANGUAGE sql AS $$
 SELECT CASE WHEN $1 IN ('admin-session','synthetic-admin-session-token') THEN 'admin-1' ELSE NULL END
$$;
alter table customers add primary key(id);
alter table private.kinto_deals_v1_checkout_requests_g5d add primary key(customer_id,request_id),add foreign key(customer_id) references customers;
alter table kinto_deals_v1_redemptions alter column customer_id set not null,add foreign key(customer_id) references customers on delete restrict;
alter table product_reviews add primary key(id),add foreign key(customer_id) references customers;
alter table product_review_images add foreign key(review_id) references product_reviews on delete cascade;
alter table private.product_review_storage_deletions_v150 add primary key(storage_path);
create function public.admin_delete_account_v307(p_admin_session_token text,p_account_type text,p_account_id text) returns jsonb language plpgsql as $$
begin
 if p_account_type='customer' then delete from public.customers where id::text = p_account_id; end if;
 return '{}'::jsonb;
end $$;
create table public.messages(customer_id uuid);
