\set ON_ERROR_STOP on
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE SCHEMA private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
CREATE TABLE public.customers (id uuid PRIMARY KEY, name text, phone text, code text);
INSERT INTO public.customers VALUES
 ('11111111-1111-4111-8111-111111111111', 'Test One', '1001', 'C1'),
 ('22222222-2222-4222-8222-222222222222', 'Test Two', '1002', 'C2');
CREATE FUNCTION private.require_customer_review_session(text) RETURNS uuid LANGUAGE plpgsql AS $$
BEGIN
 IF $1='session-a' THEN RETURN '11111111-1111-4111-8111-111111111111'; END IF;
 IF $1='session-b' THEN RETURN '22222222-2222-4222-8222-222222222222'; END IF;
 RAISE EXCEPTION 'CUSTOMER_SESSION_INVALID';
END $$;
CREATE FUNCTION private.require_admin_session_v147(text) RETURNS text LANGUAGE sql AS $$
 SELECT CASE WHEN $1='admin-session' THEN 'admin-1' ELSE NULL END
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
