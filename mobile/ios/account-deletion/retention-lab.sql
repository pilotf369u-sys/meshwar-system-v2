\set ON_ERROR_STOP on
-- Synthetic experiment only. Never apply to KINTO schemas or customer data.
BEGIN;
DO $$ BEGIN
 IF current_database() <> 'kinto_deletion_test' THEN
  RAISE EXCEPTION 'Synthetic test database required';
 END IF;
END $$;
CREATE SCHEMA ios_retention_lab;
CREATE TABLE ios_retention_lab.customers(id uuid PRIMARY KEY, phone text NOT NULL);
CREATE TABLE ios_retention_lab.orders(id int PRIMARY KEY, customer_id text, customer_name text, customer_phone text, state text NOT NULL, unknown_personal_snapshot boolean NOT NULL DEFAULT false, total numeric NOT NULL);
CREATE TABLE ios_retention_lab.invoices(id int PRIMARY KEY, order_id int NOT NULL REFERENCES ios_retention_lab.orders(id), total numeric NOT NULL);
CREATE TABLE ios_retention_lab.redemptions(id int PRIMARY KEY, order_id int NOT NULL REFERENCES ios_retention_lab.orders(id), customer_id uuid NOT NULL REFERENCES ios_retention_lab.customers(id) ON DELETE RESTRICT, discount numeric NOT NULL);
INSERT INTO ios_retention_lab.customers VALUES
 ('00000000-0000-0000-0000-000000000001','111'),
 ('00000000-0000-0000-0000-000000000002','222');
INSERT INTO ios_retention_lab.orders VALUES
 (1,'00000000-0000-0000-0000-000000000001','Customer A','111','open',false,100),
 (2,'00000000-0000-0000-0000-000000000002','Customer B','222','closed',false,200),
 (3,NULL,'Unknown','111','closed',false,10);
INSERT INTO ios_retention_lab.invoices VALUES (1,1,100),(2,2,200);
INSERT INTO ios_retention_lab.redemptions VALUES
 (1,1,'00000000-0000-0000-0000-000000000001',5),
 (2,2,'00000000-0000-0000-0000-000000000002',10);
DO $$ BEGIN
 BEGIN
  DELETE FROM ios_retention_lab.customers WHERE phone='111';
  RAISE EXCEPTION 'Expected existing restricted reference to block deletion';
 EXCEPTION WHEN foreign_key_violation THEN NULL;
 END;
END $$;
-- This change is deliberately restricted to the synthetic schema. The real
-- redemptions constraint and existing website flows are not modified here.
ALTER TABLE ios_retention_lab.redemptions DROP CONSTRAINT redemptions_customer_id_fkey;
ALTER TABLE ios_retention_lab.redemptions ALTER COLUMN customer_id DROP NOT NULL;
ALTER TABLE ios_retention_lab.redemptions ADD CONSTRAINT redemptions_customer_id_fkey
 FOREIGN KEY(customer_id) REFERENCES ios_retention_lab.customers(id) ON DELETE SET NULL;
CREATE FUNCTION ios_retention_lab.erase_customer(p_id uuid,p_retention_reviewed boolean)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_phone text;
BEGIN
 SELECT phone INTO v_phone FROM ios_retention_lab.customers WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RETURN 'NOT_FOUND'; END IF;
 IF p_retention_reviewed IS DISTINCT FROM true THEN RETURN 'RETENTION_REVIEW_REQUIRED'; END IF;
 IF EXISTS(SELECT 1 FROM ios_retention_lab.orders WHERE customer_id=p_id::text AND state <> 'closed') THEN RETURN 'OPEN_ORDER_REQUIRES_REVIEW'; END IF;
 IF EXISTS(SELECT 1 FROM ios_retention_lab.orders WHERE customer_id=p_id::text AND unknown_personal_snapshot) THEN RETURN 'SNAPSHOT_REQUIRES_REVIEW'; END IF;
 IF EXISTS(SELECT 1 FROM ios_retention_lab.orders WHERE customer_id IS NULL AND customer_phone=v_phone) THEN RETURN 'AMBIGUOUS_ORDER_REQUIRES_REVIEW'; END IF;
 UPDATE ios_retention_lab.orders SET customer_id=NULL,customer_name=NULL,customer_phone=NULL WHERE customer_id=p_id::text;
 DELETE FROM ios_retention_lab.customers WHERE id=p_id;
 RETURN 'DELETED_IN_LAB';
END $$;
DO $$
DECLARE a uuid := '00000000-0000-0000-0000-000000000001';
BEGIN
 IF ios_retention_lab.erase_customer(a,false) <> 'RETENTION_REVIEW_REQUIRED' THEN RAISE EXCEPTION 'Missing retention gate'; END IF;
 IF ios_retention_lab.erase_customer(a,true) <> 'OPEN_ORDER_REQUIRES_REVIEW' THEN RAISE EXCEPTION 'Missing open-order gate'; END IF;
 UPDATE ios_retention_lab.orders SET state='closed',unknown_personal_snapshot=true WHERE id=1;
 IF ios_retention_lab.erase_customer(a,true) <> 'SNAPSHOT_REQUIRES_REVIEW' THEN RAISE EXCEPTION 'Missing snapshot gate'; END IF;
 UPDATE ios_retention_lab.orders SET unknown_personal_snapshot=false WHERE id=1;
 IF ios_retention_lab.erase_customer(a,true) <> 'AMBIGUOUS_ORDER_REQUIRES_REVIEW' THEN RAISE EXCEPTION 'Missing ambiguous-order gate'; END IF;
 IF NOT EXISTS(SELECT 1 FROM ios_retention_lab.customers WHERE id=a) OR
    NOT EXISTS(SELECT 1 FROM ios_retention_lab.orders WHERE id=1 AND customer_name='Customer A') THEN RAISE EXCEPTION 'Blocked attempts changed customer data'; END IF;
 DELETE FROM ios_retention_lab.orders WHERE id=3;
 IF ios_retention_lab.erase_customer(a,true) <> 'DELETED_IN_LAB' THEN RAISE EXCEPTION 'Lab deletion failed'; END IF;
 IF EXISTS(SELECT 1 FROM ios_retention_lab.customers WHERE id=a) OR
    NOT EXISTS(SELECT 1 FROM ios_retention_lab.orders WHERE id=1 AND customer_id IS NULL AND customer_name IS NULL AND customer_phone IS NULL AND total=100) OR
    NOT EXISTS(SELECT 1 FROM ios_retention_lab.redemptions WHERE id=1 AND customer_id IS NULL AND discount=5) OR
    NOT EXISTS(SELECT 1 FROM ios_retention_lab.invoices WHERE id=1 AND order_id=1 AND total=100) THEN RAISE EXCEPTION 'Customer A deletion or financial preservation failed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM ios_retention_lab.customers WHERE phone='222') OR
    NOT EXISTS(SELECT 1 FROM ios_retention_lab.orders WHERE id=2 AND customer_name='Customer B' AND total=200) OR
    NOT EXISTS(SELECT 1 FROM ios_retention_lab.redemptions WHERE id=2 AND customer_id='00000000-0000-0000-0000-000000000002') OR
    NOT EXISTS(SELECT 1 FROM ios_retention_lab.invoices WHERE id=2 AND total=200) THEN RAISE EXCEPTION 'Other customer changed'; END IF;
END $$;
ROLLBACK;
