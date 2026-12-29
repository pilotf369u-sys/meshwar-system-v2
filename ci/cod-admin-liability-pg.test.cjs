const {PGlite}=require('@electric-sql/pglite');
const {readFileSync}=require('node:fs');
const assert=require('node:assert/strict');
const dir='supabase/';
const migration=readFileSync(dir+'migrations/20261229190000_vendor_cod_finance_direction.sql','utf8');
const rollback=readFileSync(dir+'rollback/20261229190000_vendor_cod_finance_direction.sql','utf8');
(async()=>{
 const db=new PGlite();
 try {
 await db.exec(`
 create schema private;
 create role anon; create role authenticated; create role service_role;
 create table public.local_stores(id uuid primary key,store_name text,logo_url text);
 create table public.orders(id uuid primary key,order_code text,created_at timestamptz,status text,customer_id text,delivery_payment_type text);
 create table public.order_store_segments(id uuid primary key,order_id uuid,store_id uuid,store_name_snapshot text,subtotal_local numeric,currency text,commission_snapshot jsonb,items_snapshot jsonb,payment_confirmed boolean,store_status text,vendor_payment_status text,vendor_settlement_archive_id uuid,updated_at timestamptz);
 create table public.vendor_settlement_archives_v163(id uuid primary key,statement_no text,store_id uuid,store_name_snapshot text,store_logo_url_snapshot text,platform_logo_url_snapshot text,currency text,gross_amount numeric,commission_amount numeric,other_deductions numeric,net_amount numeric,order_count integer,segment_ids jsonb,created_by text);
 create table private.kinto_payments_p5(attempt_id uuid,customer_id text,order_ids uuid[],status text,payment_kind text);
 create table private.kinto_payment_attempts_p4(id uuid,customer_id text,status text);
 create table private.vendor_profit_costs_v164(segment_id uuid,store_id uuid,total_cost_local numeric);
 create table private.vendor_profit_expenses_v164(segment_id uuid,store_id uuid,amount numeric);
 create function private.require_admin_session_v147(token text) returns uuid language plpgsql as $$
 begin if token='admin' then return '00000000-0000-0000-0000-000000000001'::uuid; end if; raise exception 'ADMIN_SESSION_INVALID'; end $$;
 create function private.require_vendor_session(token text) returns uuid language plpgsql as $$
 begin if token='store-a' then return '00000000-0000-0000-0000-000000000001'::uuid; end if; raise exception 'VENDOR_SESSION_INVALID'; end $$;
 `);
 const canonical=readFileSync(dir+'migrations/20261010_v165_vendor_profit_pagination.sql','utf8');
 const start=canonical.indexOf('create or replace function private.vendor_profit_rows_v165');
 assert.ok(start>=0);await db.exec(canonical.slice(start,canonical.indexOf('$;',start)+3));
 await db.exec(rollback); // Install exact old production definitions.
 const sid='00000000-0000-0000-0000-000000000001';
 const uuid=n=>'10000000-0000-0000-0000-'+String(n).padStart(12,'0');
 await db.query('insert into local_stores values($1,$2,null)',[sid,'A']);
 async function row(n,kind,commission=50,paid=false){
  const id=uuid(n),snap={version:'v161',gross_amount:1000,commission_rate:commission/10,commission_amount:commission,other_deductions:0,net_amount:1000-commission};
  await db.query("insert into orders values($1,$2,now(),'تم التسليم','cust',$3)",[id,'KN-'+n,kind]);
  await db.query("insert into order_store_segments values($1,$1,$2,'A',1000,'IQD',$3,'[{}]',true,'تم التسليم',$4,null,now())",[id,sid,JSON.stringify(snap),paid?'paid':'pending']);
  await db.query('insert into private.vendor_profit_costs_v164 values($1,$2,500)',[id,sid]);
 }
 await row(204,'cod_full');await row(205,'cod_full');await row(206,'paid_prepaid');await row(207,'product_paid_delivery_cod');await row(208,'cod_full',0);
 await db.query("insert into private.kinto_payment_attempts_p4 values($1,'cust','succeeded')",[uuid(999)]);
 await db.query("insert into private.kinto_payments_p5 values($1,'cust',array[$2::uuid],'paid','cart')",[uuid(999),uuid(205)]);
 const get=async(sql,params=[])=>(await db.query(sql,params)).rows[0].r;
 const list=()=>get("select admin_list_vendor_finance_v163('admin') r");
 const summary=async()=>(await get("select vendor_dashboard_summary_v166('store-a') r")).currencies[0];
 const data=()=>get("select jsonb_agg(to_jsonb(s) order by s.id) r from order_store_segments s");
 const before=await summary(),original=await data();
 assert.equal((await list()).length,5);assert.equal(before.pending,4800);
 await db.exec(migration);
 assert.deepEqual(await data(),original,'Migration must not rewrite rows');
 assert.deepEqual((await list()).map(x=>x.order_code).sort(),['KN-205','KN-206','KN-207']);
 assert.deepEqual((await get("select admin_list_vendor_finance_v161('admin') r")).map(x=>x.order_code).sort(),['KN-205','KN-206','KN-207']);
 const cod=await get("select admin_list_vendor_cod_commission_v1('admin') r");
 assert.deepEqual(cod.map(x=>x.order_code),['KN-204']);assert.equal(cod[0].commission_amount,50);
 assert.equal(await get("select has_function_privilege('anon','private.vendor_merchant_collects_cod_v1(uuid,text,text)','execute') r"),false);
 await assert.rejects(get("select admin_list_vendor_cod_commission_v1('bad') r"),/ADMIN_SESSION_INVALID/);
 await assert.rejects(get("select admin_save_vendor_finance_v161('admin',$1,0,'paid') r",[uuid(204)]),/COD_MERCHANT_COLLECTION_NOT_VENDOR_PAYOUT/);
 const after=await summary();assert.equal(after.pending,2850);
 for(const key of ['sales','commission','profit','orders','paid'])assert.equal(after[key],before[key],key);
 // Simulate stale/preexisting paid status in the isolated DB. Archive must still refuse COD.
 await db.query("update order_store_segments set vendor_payment_status='paid' where id=$1",[uuid(204)]);
 await assert.rejects(get("select admin_archive_vendor_settlement_v163('admin',$1,array[$2::uuid]) r",[sid,uuid(204)]),/V163_ONLY_UNARCHIVED_PAID_V161_SEGMENTS_ALLOWED/);
 await db.query("update order_store_segments set vendor_payment_status='pending' where id=$1",[uuid(204)]);
 // The same existing payout path still works for actual electronic payment.
 await get("select admin_save_vendor_finance_v161('admin',$1,0,'paid') r",[uuid(205)]);
 const archive=await get("select admin_archive_vendor_settlement_v163('admin',$1,array[$2::uuid]) r",[sid,uuid(205)]);
 assert.equal(archive.net_amount,950);
 const beforeRollback=await data();
 await db.exec(rollback);
 assert.deepEqual(await data(),beforeRollback,'Rollback must not rewrite rows');
 assert.equal((await list()).length,4);
 assert.equal(await get("select to_regprocedure('public.admin_list_vendor_cod_commission_v1(text)') is null r"),true);
 console.log('PASS: exact SQL migration/rollback, actual COD, electronic proof, zero commission, session/privilege checks, save/archive guards, normal payout archive, unchanged sales and profits');
 } finally {await db.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
