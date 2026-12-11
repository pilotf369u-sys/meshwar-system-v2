\set ON_ERROR_STOP on
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE SCHEMA private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
CREATE TABLE public.customers (id uuid PRIMARY KEY, name text, phone text, code text);
INSERT INTO public.customers VALUES
 ('11111111-1111-4111-8111-111111111111', 'Test One', '1001', 'C1'),
 ('22222222-2222-4222-8222-222222222222', 'Test Two', '1002', 'C2'),
 ('33333333-3333-4333-8333-333333333333', 'Test Three', '1003', 'C3'),
 ('44444444-4444-4444-8444-444444444444', 'Test Four', '1004', 'C4');
CREATE FUNCTION private.require_customer_review_session(text) RETURNS uuid LANGUAGE plpgsql AS $$
BEGIN
 IF $1='session-a' THEN RETURN '11111111-1111-4111-8111-111111111111'; END IF;
 IF $1='session-b' THEN RETURN '22222222-2222-4222-8222-222222222222'; END IF;
 IF $1='session-c' THEN RETURN '33333333-3333-4333-8333-333333333333'; END IF;
 IF $1='session-d' THEN RETURN '44444444-4444-4444-8444-444444444444'; END IF;
 IF $1='session-e' THEN RETURN '55555555-5555-4555-8555-555555555555'; END IF;
 RAISE EXCEPTION 'CUSTOMER_SESSION_INVALID';
END $$;
CREATE FUNCTION private.require_admin_session_v147(text) RETURNS text LANGUAGE sql AS $$
 SELECT CASE WHEN $1 IN ('admin-session','synthetic-admin-session-token') THEN 'admin-1' ELSE NULL END
$$;
\i mobile/ios/account-deletion/candidate-queue.sql
SET ROLE anon;
DO $$ DECLARE a jsonb; b jsonb; BEGIN
 a:=public.kinto_ios_request_account_deletion_v1('session-a');
 b:=public.kinto_ios_request_account_deletion_v1('session-a');
 IF a->>'request_id' IS DISTINCT FROM b->>'request_id' THEN RAISE EXCEPTION 'duplicate pending requests'; END IF;
 IF a->>'status' <> 'pending' THEN RAISE EXCEPTION 'wrong status'; END IF;
 PERFORM public.kinto_ios_request_account_deletion_v1('session-b');
 BEGIN
  PERFORM public.kinto_ios_request_account_deletion_v1('invalid');
  RAISE EXCEPTION 'invalid session accepted';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM = 'invalid session accepted' THEN RAISE; END IF;
 END;
 BEGIN
  PERFORM public.kinto_ios_admin_deletion_queue_v1('invalid');
  RAISE EXCEPTION 'invalid admin accepted';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM = 'invalid admin accepted' THEN RAISE; END IF;
 END;
 a:=public.kinto_ios_admin_deletion_queue_v1('admin-session');
 IF jsonb_array_length(a->'items') <> 2 THEN RAISE EXCEPTION 'wrong queue count'; END IF;
 IF (a->>'pending_count')::int <> 2 THEN RAISE EXCEPTION 'wrong pending badge count'; END IF;
 IF (a->'items'->0->>'customer_name') <> 'Test One' THEN RAISE EXCEPTION 'wrong customer details'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF has_table_privilege('anon','private.kinto_ios_deletion_requests_v1','SELECT') THEN
  RAISE EXCEPTION 'queue is publicly readable';
 END IF;
 IF (SELECT count(DISTINCT customer_id) FROM private.kinto_ios_deletion_requests_v1) <> 2 THEN
  RAISE EXCEPTION 'customer binding failed';
 END IF;
END $$;

-- Model the repository's V131 review foreign key and V307 customer deletion.
-- This is an isolated database and proves why deleting only the customer row
-- must not be advertised as a complete privacy deletion.
CREATE TABLE public.product_reviews (
  id uuid PRIMARY KEY,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT
);
INSERT INTO public.product_reviews VALUES
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111');
\i supabase/migrations/20260928_v307_admin_secure_account_delete.sql
SET ROLE anon;
DO $$ BEGIN
 BEGIN
  PERFORM public.admin_delete_account_v307('admin-session','customer','11111111-1111-4111-8111-111111111111');
  RAISE EXCEPTION 'customer with review unexpectedly deleted';
 EXCEPTION WHEN foreign_key_violation THEN NULL;
 END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.customers WHERE id='11111111-1111-4111-8111-111111111111') THEN
  RAISE EXCEPTION 'customer row disappeared despite blocked deletion';
 END IF;
END $$;

-- TEST-ONLY review cleanup with synthetic assets and requests.
CREATE TABLE public.product_review_images (
 id uuid PRIMARY KEY,
 review_id uuid NOT NULL REFERENCES public.product_reviews(id) ON DELETE CASCADE,
 storage_path text NOT NULL
);
CREATE TABLE private.product_review_upload_tickets_v150 (
 id uuid PRIMARY KEY,
 review_id uuid NOT NULL REFERENCES public.product_reviews(id) ON DELETE CASCADE,
 storage_path text
);
INSERT INTO public.product_reviews VALUES
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','22222222-2222-4222-8222-222222222222');
INSERT INTO public.product_review_images VALUES
 ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','reviews/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee.webp');
\i mobile/ios/account-deletion/candidate-review-cleanup.sql
SET ROLE anon;
DO $$ DECLARE request_id bigint; response jsonb; BEGIN
 request_id := (public.kinto_ios_request_account_deletion_v1('session-a')->>'request_id')::bigint;
 BEGIN
  PERFORM public.kinto_ios_cleanup_db_only_reviews_v1('invalid',request_id);
  RAISE EXCEPTION 'invalid admin accepted';
 EXCEPTION WHEN SQLSTATE '28000' THEN NULL;
 END;
 response:=public.kinto_ios_cleanup_db_only_reviews_v1('admin-session', request_id);
 IF response->>'error' <> 'REVIEW_STORAGE_REQUIRES_SAFE_CLEANUP' THEN
  RAISE EXCEPTION 'external object was not blocked';
 END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.product_reviews) <> 2 THEN RAISE EXCEPTION 'reviews changed after blocked cleanup'; END IF;
END $$;

\i mobile/ios/account-deletion/candidate-review-media-manifest.sql
SET ROLE anon;
DO $$ DECLARE request_id bigint; result jsonb; BEGIN
 request_id := (public.kinto_ios_request_account_deletion_v1('session-a')->>'request_id')::bigint;
 BEGIN
  PERFORM public.kinto_ios_admin_review_media_manifest_v1('invalid',request_id);
  RAISE EXCEPTION 'invalid admin accessed manifest';
 EXCEPTION WHEN SQLSTATE '28000' THEN NULL;
 END;
 result:=public.kinto_ios_admin_review_media_manifest_v1('admin-session',request_id);
 IF result->>'ok' <> 'true' OR result->>'bucket' <> 'product-review-images' OR
    jsonb_array_length(result->'paths') <> 1 OR
    result->'paths'->>0 <> 'reviews/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee.webp'
 THEN RAISE EXCEPTION 'wrong authorized manifest'; END IF;
END $$;
RESET ROLE;
UPDATE public.product_review_images SET storage_path='reviews/another-review/unknown.webp'
 WHERE id='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
SET ROLE anon;
DO $$ DECLARE request_id bigint; result jsonb; BEGIN
 request_id := (public.kinto_ios_request_account_deletion_v1('session-a')->>'request_id')::bigint;
 result:=public.kinto_ios_admin_review_media_manifest_v1('admin-session',request_id);
 IF result->>'error' <> 'REVIEW_MEDIA_PATH_UNRECOGNIZED' THEN RAISE EXCEPTION 'unsafe path accepted'; END IF;
END $$;
RESET ROLE;
UPDATE public.product_review_images SET storage_path='database://synthetic/image' WHERE id='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
INSERT INTO private.product_review_upload_tickets_v150 VALUES
 ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','reviews/upload.webp');
SET ROLE anon;
DO $$ DECLARE request_id bigint; response jsonb; BEGIN
 request_id := (public.kinto_ios_request_account_deletion_v1('session-a')->>'request_id')::bigint;
 response:=public.kinto_ios_cleanup_db_only_reviews_v1('admin-session', request_id);
 IF response->>'error' <> 'REVIEW_STORAGE_REQUIRES_SAFE_CLEANUP' THEN RAISE EXCEPTION 'ticket was not blocked'; END IF;
 response:=public.kinto_ios_admin_review_media_manifest_v1('admin-session', request_id);
 IF response->>'error' <> 'REVIEW_UPLOAD_TICKET_PRESENT' THEN RAISE EXCEPTION 'manifest failed to block ticket'; END IF;
END $$;
RESET ROLE;
DELETE FROM private.product_review_upload_tickets_v150 WHERE id='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
SET ROLE anon;
DO $$ DECLARE request_id bigint; response jsonb; BEGIN
 request_id := (public.kinto_ios_request_account_deletion_v1('session-a')->>'request_id')::bigint;
 response:=public.kinto_ios_cleanup_db_only_reviews_v1('admin-session', request_id);
 IF response->>'ok' <> 'true' OR response->>'removed_reviews' <> '1' OR response->>'account_deleted' <> 'false' THEN
  RAISE EXCEPTION 'invalid cleanup result';
 END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.customers WHERE id='11111111-1111-4111-8111-111111111111') THEN RAISE EXCEPTION 'account unexpectedly deleted'; END IF;
 IF EXISTS(SELECT 1 FROM public.product_reviews WHERE customer_id='11111111-1111-4111-8111-111111111111') THEN RAISE EXCEPTION 'review remains'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.product_reviews WHERE customer_id='22222222-2222-4222-8222-222222222222') THEN RAISE EXCEPTION 'another customer was affected'; END IF;
END $$;

-- Synthetic metadata only: production objects must be deleted via Storage API.
CREATE ROLE service_role NOLOGIN;
CREATE SCHEMA storage;
CREATE TABLE storage.objects(bucket_id text NOT NULL, name text NOT NULL);
INSERT INTO public.product_review_images VALUES
 ('ffffffff-ffff-4fff-8fff-ffffffffffff','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','reviews/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee.webp');
INSERT INTO storage.objects VALUES ('product-review-images','reviews/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee.webp');
\i mobile/ios/account-deletion/candidate-review-media-finalize.sql
DO $$ BEGIN
 IF has_function_privilege('anon','public.kinto_ios_finalize_review_media_v1(text,bigint)','EXECUTE') THEN
   RAISE EXCEPTION 'anon can finalize reviews';
 END IF;
END $$;
SELECT set_config('fixture.request_id', public.kinto_ios_request_account_deletion_v1('session-b')->>'request_id', false);
SET ROLE service_role;
DO $$ DECLARE response jsonb; request_id bigint; BEGIN
 SELECT current_setting('fixture.request_id')::bigint INTO request_id;
 response := public.kinto_ios_finalize_review_media_v1('admin-session', request_id);
 IF response->>'error' <> 'REVIEW_STORAGE_OBJECT_PRESENT' THEN RAISE EXCEPTION 'existing storage object was not blocked'; END IF;
END $$;
RESET ROLE;
-- Simulate only a successful Storage API result in this disposable database.
DELETE FROM storage.objects WHERE bucket_id='product-review-images';
SET ROLE service_role;
DO $$ DECLARE response jsonb; request_id bigint; BEGIN
 SELECT current_setting('fixture.request_id')::bigint INTO request_id;
 response := public.kinto_ios_finalize_review_media_v1('admin-session', request_id);
 IF response->>'ok' <> 'true' OR response->>'removed_reviews' <> '1' OR response->>'account_deleted' <> 'false' THEN
  RAISE EXCEPTION 'invalid finalize result';
 END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.customers WHERE id='22222222-2222-4222-8222-222222222222') THEN
   RAISE EXCEPTION 'account unexpectedly deleted';
 END IF;
END $$;

-- Synthetic records for the Node/Postgres/Storage-mock integration test.
INSERT INTO public.product_reviews VALUES
 ('99999999-9999-4999-8999-999999999999','33333333-3333-4333-8333-333333333333');
INSERT INTO public.product_review_images VALUES
 ('88888888-8888-4888-8888-888888888888','99999999-9999-4999-8999-999999999999','reviews/99999999-9999-4999-8999-999999999999/77777777-7777-4777-8777-777777777777.webp');
INSERT INTO storage.objects VALUES
 ('product-review-images','reviews/99999999-9999-4999-8999-999999999999/77777777-7777-4777-8777-777777777777.webp');

-- Synthetic records for the server adapter integration test.
INSERT INTO public.product_reviews VALUES
 ('66666666-6666-4666-8666-666666666666','44444444-4444-4444-8444-444444444444');
INSERT INTO public.product_review_images VALUES
 ('55555555-5555-4555-8555-555555555555','66666666-6666-4666-8666-666666666666','reviews/66666666-6666-4666-8666-666666666666/11111111-1111-4111-8111-111111111111.webp');
INSERT INTO storage.objects VALUES
 ('product-review-images','reviews/66666666-6666-4666-8666-666666666666/11111111-1111-4111-8111-111111111111.webp');

-- Minimal synthetic tables for the read-only dependency assessment.
CREATE TABLE public.messages(customer_id uuid, file_url text);
CREATE TABLE public.customer_portal_sessions(customer_id uuid);
CREATE TABLE public.customer_review_sessions(customer_id uuid);
CREATE TABLE public.orders(customer_id text, id uuid DEFAULT gen_random_uuid());
CREATE TABLE public.order_store_segments(order_id uuid, customer_snapshot jsonb);
CREATE TABLE public.local_orders(customer_phone text);
CREATE TABLE private.customer_password_change_attempts_v1(customer_id uuid);
CREATE TABLE public.customer_local_carts(customer_id uuid);
CREATE TABLE public.customer_favorite_lists(customer_id uuid);
CREATE TABLE public.customer_favorite_items(customer_id uuid);
CREATE TABLE public.customer_notification_reads_v155(customer_id uuid);
CREATE TABLE private.kinto_payments_p5(customer_id text);
CREATE TABLE private.kinto_payment_campaign_holds_p5(customer_id text);
CREATE TABLE private.kinto_payment_finalize_permits_p5(customer_id text);
CREATE TABLE public.order_customer_receipts_v60(customer_id text);
CREATE TABLE private.kinto_world_orders_v1(customer_id uuid);
CREATE TABLE public.kinto_deals_v1_redemptions(customer_id uuid);
CREATE TABLE private.kinto_deals_v1_checkout_requests_g5d(customer_id uuid);
CREATE TABLE private.kinto_payment_attempts_p4(customer_id text);
CREATE TABLE public.kinto_loyalty_wallets(customer_id text);
CREATE TABLE public.kinto_loyalty_coupons(customer_id text);
CREATE TABLE public.kinto_loyalty_ledger(customer_id text);
INSERT INTO public.messages VALUES
 ('33333333-3333-4333-8333-333333333333','https://fixture.invalid/file'),
 ('44444444-4444-4444-8444-444444444444',null);
INSERT INTO public.orders(customer_id) VALUES ('33333333-3333-4333-8333-333333333333');
INSERT INTO public.order_store_segments SELECT id, '{"name":"synthetic"}'::jsonb FROM public.orders;
INSERT INTO public.local_orders VALUES ('1003'),('1004');
INSERT INTO public.customer_local_carts VALUES ('33333333-3333-4333-8333-333333333333');
INSERT INTO private.kinto_payments_p5 VALUES ('33333333-3333-4333-8333-333333333333');
INSERT INTO private.kinto_world_orders_v1 VALUES ('33333333-3333-4333-8333-333333333333');
INSERT INTO public.kinto_deals_v1_redemptions VALUES ('33333333-3333-4333-8333-333333333333');
INSERT INTO public.customer_portal_sessions VALUES ('33333333-3333-4333-8333-333333333333');
\i mobile/ios/account-deletion/candidate-assessment.sql
SET ROLE anon;
DO $$ DECLARE request_id bigint; response jsonb; BEGIN
 request_id := (public.kinto_ios_request_account_deletion_v1('session-c')->>'request_id')::bigint;
 BEGIN
   PERFORM public.kinto_ios_deletion_assess_v1('invalid',request_id);
   RAISE EXCEPTION 'invalid admin assessed private data';
 EXCEPTION WHEN SQLSTATE '28000' THEN NULL;
 END;
 response := public.kinto_ios_deletion_assess_v1('admin-session',request_id);
 IF response->>'ok' <> 'true' OR response->>'complete_inventory' <> 'false'
    OR response->>'account_deleted' <> 'false'
    OR response->'counts'->>'messages' <> '1'
    OR response->'counts'->>'message_attachments' <> '1'
    OR response->'counts'->>'orders' <> '1'
    OR response->'counts'->>'order_customer_snapshots' <> '1'
    OR response->'counts'->>'local_orders_phone_matches' <> '1'
    OR response->'counts'->>'local_carts' <> '1'
    OR response->'counts'->>'payments' <> '1'
    OR response->'counts'->>'world_orders' <> '1'
    OR response->'counts'->>'campaign_redemptions' <> '1'
    OR response->'counts'->>'portal_sessions' <> '1'
 THEN RAISE EXCEPTION 'incorrect or unsafe assessment'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.orders) <> 1 OR (SELECT count(*) FROM public.messages) <> 2 THEN
  RAISE EXCEPTION 'assessment changed business data';
 END IF;
END $$;

-- Synthetic notification workflow; no message is sent by this test.
INSERT INTO public.customers VALUES ('55555555-5555-4555-8555-555555555555','Test Five','905551234567','C5');
\i mobile/ios/account-deletion/candidate-notification.sql
SELECT set_config('fixture.notice_id',public.kinto_ios_request_account_deletion_v1('session-e')->>'request_id',false);
SET ROLE anon;
DO $$ DECLARE rid bigint := current_setting('fixture.notice_id')::bigint; v jsonb; BEGIN
 BEGIN
  PERFORM public.kinto_ios_prepare_deletion_notice_v1('invalid',rid);
  RAISE EXCEPTION 'invalid admin allowed';
 EXCEPTION WHEN SQLSTATE '28000' THEN NULL;
 END;
 v:=public.kinto_ios_prepare_deletion_notice_v1('admin-session',rid);
 IF v->>'state'<>'prepared' OR v->>'account_deleted'<>'false' THEN RAISE EXCEPTION 'bad prepare'; END IF;
 v:=public.kinto_ios_verify_deletion_notice_v1('admin-session',rid,true);
 IF v->>'error'<>'ACCOUNT_DATA_REMAINS' THEN RAISE EXCEPTION 'live account incorrectly verified'; END IF;
 BEGIN
  PERFORM public.kinto_ios_ack_deletion_notice_v1('admin-session',rid,true);
  RAISE EXCEPTION 'early acknowledgement allowed';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM='early acknowledgement allowed' THEN RAISE; END IF;
 END;
END $$;
RESET ROLE;
-- Simulate already-performed account deletion in this disposable database.
DELETE FROM public.customers WHERE id='55555555-5555-4555-8555-555555555555';
INSERT INTO public.messages VALUES ('55555555-5555-4555-8555-555555555555',null);
SET ROLE anon;
DO $$ DECLARE rid bigint := current_setting('fixture.notice_id')::bigint; v jsonb; BEGIN
 v:=public.kinto_ios_verify_deletion_notice_v1('admin-session',rid,true);
 IF v->>'error'<>'ACCOUNT_DATA_REMAINS' THEN RAISE EXCEPTION 'residual messages were ignored'; END IF;
END $$;
RESET ROLE;
DELETE FROM public.messages WHERE customer_id='55555555-5555-4555-8555-555555555555';
INSERT INTO private.kinto_payment_attempts_p4 VALUES ('55555555-5555-4555-8555-555555555555');
SET ROLE anon;
DO $$ DECLARE rid bigint := current_setting('fixture.notice_id')::bigint; v jsonb; BEGIN
 v:=public.kinto_ios_verify_deletion_notice_v1('admin-session',rid,true);
 IF v->>'error'<>'ACCOUNT_DATA_REMAINS' THEN RAISE EXCEPTION 'financial reference was ignored'; END IF;
END $$;
RESET ROLE;
DELETE FROM private.kinto_payment_attempts_p4 WHERE customer_id='55555555-5555-4555-8555-555555555555';
SET ROLE anon;
DO $$ DECLARE rid bigint := current_setting('fixture.notice_id')::bigint; v jsonb; BEGIN
 v:=public.kinto_ios_verify_deletion_notice_v1('admin-session',rid,true);
 IF v->>'state'<>'ready' OR v->>'contact_phone'<>'905551234567' THEN RAISE EXCEPTION 'bad ready notice'; END IF;
 v:=public.kinto_ios_pending_deletion_notices_v1('admin-session');
 IF jsonb_array_length(v->'items')<>1 THEN RAISE EXCEPTION 'notice cannot recover'; END IF;
 BEGIN
  PERFORM public.kinto_ios_ack_deletion_notice_v1('admin-session',rid,false);
  RAISE EXCEPTION 'unsent confirmation accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM='unsent confirmation accepted' THEN RAISE; END IF;
 END;
END $$;
RESET ROLE;
-- A record appearing after verification must still block confirmation.
INSERT INTO public.messages VALUES ('55555555-5555-4555-8555-555555555555',null);
SET ROLE anon;
DO $$ DECLARE rid bigint := current_setting('fixture.notice_id')::bigint; BEGIN
 BEGIN
  PERFORM public.kinto_ios_ack_deletion_notice_v1('admin-session',rid,true);
  RAISE EXCEPTION 'new residual data was ignored';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM='new residual data was ignored' THEN RAISE; END IF;
 END;
END $$;
RESET ROLE;
DELETE FROM public.messages WHERE customer_id='55555555-5555-4555-8555-555555555555';
SET ROLE anon;
DO $$ DECLARE rid bigint := current_setting('fixture.notice_id')::bigint; v jsonb; BEGIN
 v:=public.kinto_ios_ack_deletion_notice_v1('admin-session',rid,true);
 IF v->>'state'<>'sent' THEN RAISE EXCEPTION 'send acknowledgement failed'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM private.kinto_ios_deletion_confirmation_v1 WHERE state='sent' AND contact_phone IS NOT NULL) THEN
   RAISE EXCEPTION 'contact was not erased';
 END IF;
END $$;
