const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');

const url=process.env.G16_DESTINATION_LOCAL_PG;
const first='11111111-1111-4111-8111-111111111111',second='22222222-2222-4222-8222-222222222222';
const hash='a'.repeat(64);
const sql=name=>readFileSync('sql/kinto-g16-transfer-'+name+'.review.sql','utf8');

test('local PG proves atomic activation, OTP limits, auditing, authorization, and rollback',{skip:!url},async t=>{
 const target=new URL(url);
 assert.equal(target.hostname,'127.0.0.1');
 assert.equal(target.pathname,'/g16_destination_test');
 const {Pool}=require('pg');
 const pool=new Pool({connectionString:url,max:15});
 t.after(()=>pool.end());
 await pool.query([
  'create role anon; create role authenticated; create role service_role;',
  'create schema private; create schema storage;',
  'create table storage.buckets(id text primary key,public boolean,file_size_limit bigint,allowed_mime_types text[]);',
  'create table storage.objects(bucket_id text,name text);',
  "insert into storage.buckets values('kinto-g16-card-images-v1',false,204800,array['image/webp']);",
  'create table public.customers(id uuid primary key);',
  'create table public.kinto_payment_methods_g16(id uuid primary key, method_type text, is_enabled boolean, label text, provider text, recipient_name text, account_reference text, destination_verified_at timestamptz, updated_at timestamptz default now());',
  'create table public.kinto_g16_card_assets_v1(method_id uuid primary key, image_object_key text, updated_at timestamptz default now());',
  'create table public.kinto_g16_card_image_challenges_v1(id uuid primary key default gen_random_uuid(), admin_id text, method_id uuid, code_hash text, created_at timestamptz, expires_at timestamptz);',
  "create function private.require_admin_session_v147(p text) returns text language plpgsql as $$ begin if p not in ('admin-a','admin-b','admin-c') then raise exception 'denied';end if;return p;end; $$;",
  "create function private.require_customer_review_session(p text) returns uuid language plpgsql as $$ begin if p<>'customer' then raise exception 'denied';end if;return '11111111-1111-4111-8111-111111111111';end; $$;"
 ].join('\n'));
 await pool.query(sql('image-guards-v1.additive'));
 await pool.query(sql('destination-v1.additive'));
 await pool.query('insert into public.customers values($1)',[first]);
 for(const [id,reference] of [[first,'A'],[second,'B']]){
  await pool.query("insert into public.kinto_payment_methods_g16(id,method_type,is_enabled,label,provider,recipient_name,account_reference,destination_verified_at) values($1,'manual',true,$2,'bank','customer',$2,now())",[id,reference]);
  const key='g16-cards/'+id+'/'+ '0'.repeat(32)+'.webp';
  await pool.query('insert into public.kinto_g16_card_assets_v1(method_id,image_object_key) values($1,$2)',[id,key]);
  await pool.query("insert into storage.objects values('kinto-g16-card-images-v1',$1)",[key]);
 }
 const value=async(query,values)=>(await pool.query(query,values)).rows[0].result;
 const issue=(actor,id=first)=>value('select public.kinto_g16_destination_issue_v1($1,$2,$3) result',[actor,id,hash]);
 const imageOtp=(actor,id=first)=>value('select public.kinto_g16_reserve_image_otp_v1($1,$2,$3) result',[actor,id,hash]);
 const activate=(actor,challenge,code=hash)=>value('select public.kinto_g16_destination_activate_v1($1,$2,$3) result',[actor,challenge,code]);
 const read=()=>value("select public.kinto_g16_destination_read_v1('customer') result");
 assert.equal((await read()).destination,null);
 const issued=await Promise.all(Array.from({length:15},(_,i)=>i%2?issue('admin-a'):imageOtp('admin-a')));
 assert.equal(issued.filter(r=>r.ok).length,3);
 assert.equal(issued.filter(r=>r.error==='OTP_RATE_LIMIT').length,12);
 const firstOtp=(await issue('admin-b')).challenge_id;
 assert.equal((await activate('admin-c',firstOtp)).error,'CHALLENGE_INVALID');
 const compared=await Promise.all(Array.from({length:12},()=>activate('admin-b',firstOtp)));
 assert.equal(compared.filter(x=>x.ok).length,1);
 assert.equal(compared.filter(x=>x.error==='CHALLENGE_INVALID').length,11);
 assert.equal((await read()).destination.account_reference,'A');
 const secondOtp=(await issue('admin-b',second)).challenge_id;
 assert.equal((await activate('admin-b',secondOtp)).ok,true);
 assert.equal((await read()).destination.account_reference,'B');
 await pool.query('update storage.buckets set public=true');
 assert.equal((await read()).destination,null);
 await pool.query('update storage.buckets set public=false');
 assert.equal((await read()).destination.account_reference,'B');
 assert.equal(await value('select count(*)::int result from public.kinto_g16_destination_active_v1'),1);
 assert.equal(await value('select count(*)::int result from public.kinto_g16_destination_audit_v1'),2);
 assert.equal(await value('select previous_method_id result from public.kinto_g16_destination_audit_v1 where method_id=$1',[second]),first);
 const stale=(await issue('admin-b',second)).challenge_id;
 await pool.query('update public.kinto_payment_methods_g16 set is_enabled=false where id=$1',[second]);
 assert.equal((await read()).destination,null);
 await pool.query('update public.kinto_payment_methods_g16 set is_enabled=true,updated_at=clock_timestamp() where id=$1',[second]);
 assert.equal((await read()).destination,null);
 assert.equal((await activate('admin-b',stale)).error,'CARD_CHANGED');
 const bad=(await issue('admin-c')).challenge_id;
 const attempts=await Promise.all(Array.from({length:10},()=>activate('admin-c',bad,'b'.repeat(64))));
 assert.equal(attempts.filter(x=>x.error==='OTP_INVALID').length,5);
 assert.equal((await activate('admin-c',bad)).error,'CHALLENGE_INVALID');
 const expired=(await issue('admin-c')).challenge_id;
 await pool.query("update public.kinto_g16_destination_challenges_v1 set expires_at=now()-interval '1 second' where id=$1",[expired]);
 assert.equal((await activate('admin-c',expired)).error,'CHALLENGE_INVALID');
 await assert.rejects(()=>value("select public.kinto_g16_destination_read_v1('admin-a') result"),/denied/);
 assert.equal(await value("select has_function_privilege('anon','public.kinto_g16_destination_read_v1(text)','execute') result"),false);
 assert.equal(await value("select has_table_privilege('service_role','public.kinto_g16_destination_active_v1','update') result"),false);
 await pool.query(sql('destination-v1.rollback'));
 await pool.query(sql('image-guards-v1.rollback'));
 assert.equal(await value("select to_regclass('public.kinto_g16_destination_active_v1') result"),null);
 assert.equal(await value('select count(*)::int result from public.kinto_g16_card_assets_v1'),2);
});
