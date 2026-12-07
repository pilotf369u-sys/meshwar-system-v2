const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');

const connection=process.env.G16_LOCAL_POSTGRES_URL;
const method='11111111-2222-3333-4444-555555555555';
const code='a'.repeat(64);
const wrong='b'.repeat(64);
const sqlFile=name=>fs.readFileSync(path.resolve(__dirname,'../sql',name),'utf8');

test('shared limits and existing OTP protections on disposable local PostgreSQL',{skip:!connection},async t=>{
 const url=new URL(connection);
 assert.equal(url.hostname,'127.0.0.1');
 assert.equal(url.pathname,'/g16_hardening_test');
 const {Pool}=require('pg');
 const pool=new Pool({connectionString:connection,max:24});
 t.after(()=>pool.end());
 await pool.query([
  'create role anon; create role authenticated; create role service_role;',
  'create schema private; create schema storage;',
  'create table storage.buckets(id text primary key,name text,public boolean,file_size_limit integer,allowed_mime_types text[]);',
  'create table storage.objects(bucket_id text,name text);',
  'create table public.kinto_payment_methods_g16(id uuid primary key,method_type text,is_enabled boolean,destination_verified_at timestamptz,label text,provider text,recipient_name text,account_reference text,instructions text,created_at timestamptz);',
  "create function private.require_admin_session_v147(p text) returns text language sql as $$ select case when p in ('admin-a','admin-b','admin-c','admin-d') then p end $$;",
  "create function public.employee_session_identity_v143(text) returns jsonb language sql as $$ select '{}'::jsonb $$;"
 ].join('\n'));
 await pool.query(sqlFile('kinto-g16-card-assets-isolated-v2.additive.review.sql'));
 await pool.query(sqlFile('kinto-g16-final-hardening-v1.additive.review.sql'));
 await pool.query("insert into public.kinto_payment_methods_g16(id,method_type,is_enabled,destination_verified_at) values($1,'manual',true,now())",[method]);
 const value=async(sql,params)=>(await pool.query(sql,params)).rows[0].result;
 const reserve=actor=>value('select public.kinto_g16_reserve_image_otp_v1($1,$2,$3) result',[actor,method,code]);
 const preflight=(actor,id,hash)=>value('select public.kinto_g16_card_image_code_valid_v1($1,$2,$3,$4) result',[actor,id,hash,method]);
 const budget=(scope,actor)=>value('select public.kinto_g16_take_edge_budget_v1($1,$2) result',[scope,actor]);
 const concurrent=(count,action)=>Promise.all(Array.from({length:count},()=>action()));

 await t.test('exactly three OTP reservations survive concurrent requests per verified admin',async()=>{
  const requests=await concurrent(24,()=>reserve('admin-a'));
  assert.equal(requests.filter(result=>result.ok).length,3);
  assert.equal(requests.filter(result=>result.error==='OTP_RATE_LIMIT').length,21);
  assert.equal((await reserve('admin-b')).ok,true);
  await pool.query("update public.kinto_g16_card_image_challenges_v1 set created_at=now()-interval '16 minutes' where admin_id='admin-a'");
  assert.equal((await reserve('admin-a')).ok,true);
 });

 await t.test('wrong-admin, expiration, five concurrent failed attempts, and concurrent replay',async()=>{
  const locked=(await reserve('admin-c')).challenge_id;
  assert.equal((await preflight('admin-d',locked,code)).error,'CHALLENGE_INVALID');
  const wrongAttempts=await concurrent(12,()=>preflight('admin-c',locked,wrong));
  assert.equal(wrongAttempts.filter(result=>result.error==='OTP_INVALID').length,5);
  assert.equal((await preflight('admin-c',locked,code)).error,'CHALLENGE_INVALID');
  const expired=(await reserve('admin-c')).challenge_id;
  await pool.query("update public.kinto_g16_card_image_challenges_v1 set expires_at=now()-interval '1 second' where id=$1",[expired]);
  assert.equal((await preflight('admin-c',expired,code)).error,'CHALLENGE_INVALID');
  const valid=(await reserve('admin-d')).challenge_id;
  const object='g16-cards/'+method+'/'+'1'.repeat(32)+'.webp';
  await pool.query("insert into storage.objects values('kinto-g16-card-images-v1',$1)",[object]);
  assert.equal((await preflight('admin-d',valid,code)).ok,true);
  const commits=await concurrent(16,()=>value('select public.kinto_g16_card_asset_commit_v1($1,$2,$3,$4,$5) result',['admin-d',valid,code,method,object]));
  assert.equal(commits.filter(result=>result.ok).length,1);
  assert.equal(commits.filter(result=>result.error==='CHALLENGE_INVALID').length,15);
  assert.equal((await preflight('admin-d',valid,code)).error,'CHALLENGE_INVALID');
 });

 await t.test('separate replicas contend on shared per-actor and global windows',async()=>{
  assert.equal((await concurrent(45,()=>budget('images','actor-a'))).filter(Boolean).length,30);
  assert.equal((await concurrent(75,()=>budget('cards','actor-a'))).filter(Boolean).length,60);
  assert.equal(await budget('images','actor-b'),true);
  assert.equal(await budget('instructions','actor-a'),true);
  assert.equal(await budget('order-context','actor-a'),true);
  assert.equal((await concurrent(200,()=>budget('images',null))).filter(Boolean).length,180);
  assert.equal(await budget('images',''),false);
  assert.equal(await budget('other','actor-a'),false);
  await pool.query("update public.kinto_g16_edge_budgets_v1 set window_start=now()-interval '61 seconds' where scope='images' and subject='global'");
  assert.equal(await budget('images',null),true);
 });

 await t.test('RPC grants and isolated rollback',async()=>{
  for(const role of ['anon','authenticated']){
   assert.equal(await value("select has_function_privilege($1,'public.kinto_g16_take_edge_budget_v1(text,text)','execute') result",[role]),false);
   assert.equal(await value("select has_function_privilege($1,'public.kinto_g16_reserve_image_otp_v1(text,uuid,text)','execute') result",[role]),false);
  }
  assert.equal(await value("select has_function_privilege('service_role','public.kinto_g16_take_edge_budget_v1(text,text)','execute') result"),true);
  await pool.query(sqlFile('kinto-g16-final-hardening-v1.rollback.review.sql'));
  assert.equal(await value("select to_regclass('public.kinto_g16_edge_budgets_v1') result"),null);
  assert.equal(await value("select count(*)::int result from public.kinto_g16_card_assets_v1"),1);
 });
});
