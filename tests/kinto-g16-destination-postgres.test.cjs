const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {execFileSync}=require('node:child_process');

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
  'create role anon; create role authenticated; create role service_role; create role legacy_public_only;',
  'grant usage on schema public to anon, authenticated, service_role;',
  "create function public.customer_password_login(text,text) returns text language sql as $$ select 'legacy fixture'::text $$;",
  "create function public.customer_password_login_v2(text,text) returns text language sql as $$ select 'legacy fixture v2'::text $$;",

  'create schema private; create schema storage;',
  'create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);',
  'create table storage.objects(bucket_id text,name text);',
  'create table public.customers(id uuid primary key);',
  'create table public.kinto_payment_methods_g16(id uuid primary key, method_type text, is_enabled boolean, label text, provider text, recipient_name text, account_reference text, instructions text, created_at timestamptz default now(), destination_verified_at timestamptz, updated_at timestamptz default now());',
  "create function private.require_admin_session_v147(p text) returns text language plpgsql as $$ begin if p not in ('admin-a','admin-b','admin-c','upload-a','upload-b') then raise exception 'denied';end if;return p;end; $$;",
  "create function public.admin_session_identity_v147(p text) returns jsonb language sql security definer as $$ select jsonb_build_object('ok',true,'admin',jsonb_build_object('id',private.require_admin_session_v147(p))) $$;",
  'revoke all on function public.admin_session_identity_v147(text) from public;',
  "create function public.employee_session_identity_v143(p text) returns jsonb language sql as $$ select jsonb_build_object('ok',p='employee','employee',jsonb_build_object('role','employee')) $$;",
  "create function private.require_customer_review_session(p text) returns uuid language plpgsql as $$ begin if p<>'customer' then raise exception 'denied';end if;return '11111111-1111-4111-8111-111111111111';end; $$;"
 ].join('\n'));
 const archived=path=>execFileSync('git',['show','f0d4a5af:'+path],{encoding:'utf8'});
 await pool.query(archived('sql/kinto-g16-card-assets-isolated-v2.additive.review.sql'));
 const withLegacyReserve=process.env.G16_PREEXISTING_IMAGE_GUARD!=='0';
 if(withLegacyReserve)await pool.query(archived('sql/kinto-g16-final-hardening-v1.additive.review.sql'));
 const baseline=async label=>{
  const snapshot=(await pool.query([
   "select p.proname, pg_get_functiondef(p.oid) definition, p.proacl::text grants,",
   " (select array_agg(pg_describe_object(d.refclassid,d.refobjid,d.refobjsubid)||':'||d.deptype::text order by d.refclassid,d.refobjid) from pg_depend d where d.objid=p.oid and d.classid='pg_proc'::regclass) dependencies",
   "from pg_proc p join pg_namespace n on n.oid=p.pronamespace",
   "where n.nspname='public' and p.proname in ('kinto_g16_reserve_image_otp_v1','kinto_g16_card_image_code_valid_v1','kinto_g16_card_asset_commit_v1') order by p.proname"
  ].join(' '))).rows;
  for(const row of snapshot)t.diagnostic(label+' '+row.proname+' '+row.grants+' deps='+row.dependencies+'\n'+row.definition);
  assert.equal(snapshot.length,withLegacyReserve?3:2);
  const tables=(await pool.query("select relname,relrowsecurity,relacl::text grants from pg_class where oid in ('public.kinto_g16_card_assets_v1'::regclass,'public.kinto_g16_card_image_challenges_v1'::regclass) order by relname")).rows;
  for(const row of tables)t.diagnostic(label+' '+JSON.stringify(row));
  assert.ok(tables.every(row=>row.relrowsecurity));
  return {snapshot,tables};
 };
 const before=await baseline('before');
 await pool.query(sql('image-guards-v1.additive'));
 assert.deepEqual(await baseline('after-budget'),before);
 await pool.query('grant execute on function public.kinto_g16_card_asset_commit_v1(text,uuid,text,uuid,text) to anon');
 await assert.rejects(()=>pool.query(sql('destination-v1.additive')),/G16_DESTINATION_LEGACY_CONTRACT_MISMATCH/);
 // A failed multi-statement file leaves its connection in an aborted transaction.
 await pool.query('rollback');
 await pool.query('revoke execute on function public.kinto_g16_card_asset_commit_v1(text,uuid,text,uuid,text) from anon');
 await pool.query(sql('destination-v1.additive'));
 assert.deepEqual(await baseline('after-destination'),before);
 await pool.query('insert into public.customers values($1)',[first]);
 for(const [id,reference] of [[first,'A'],[second,'B']]){
  await pool.query("insert into public.kinto_payment_methods_g16(id,method_type,is_enabled,label,provider,recipient_name,account_reference,destination_verified_at) values($1,'manual',true,$2,'bank','customer',$2,now())",[id,reference]);
  const key='g16-cards/'+id+'/'+ '0'.repeat(32)+'.webp';
  await pool.query('insert into public.kinto_g16_card_assets_v1(method_id,image_object_key,verified_by) values($1,$2,$3)',[id,key,'admin-a']);
  await pool.query("insert into storage.objects values('kinto-g16-card-images-v1',$1)",[key]);
  await pool.query('insert into public.kinto_g16_destination_reviewed_images_v1 values($1,$2,$3)',[id,key,hash]);
 }
 const value=async(query,values)=>(await pool.query(query,values)).rows[0].result;
 const legacyState=async()=>({
  assets:await value('select jsonb_agg(a order by method_id) result from public.kinto_g16_card_assets_v1 a'),
  methods:await value('select jsonb_agg(m order by id) result from public.kinto_payment_methods_g16 m'),
  customers:await value('select jsonb_agg(c order by id) result from public.customers c'),
  catalogue:await value("select public.kinto_g16_employee_card_catalogue_v1('employee') result"),
  challenges:await value('select count(*)::int result from public.kinto_g16_card_image_challenges_v1')
 });
 const request=(actor,method,purpose)=>value('select public.kinto_g16_customer_otp_reserve_v2($1,$2,$3) result',[actor,method,purpose]);
 const finalize=(actor,id,code)=>value('select public.kinto_g16_customer_otp_finalize_v2($1,$2,$3) result',[actor,id,code]);
 const issue=async(actor,method=first,purpose='destination')=>{
  const pending=await request(actor,method,purpose);
  if(pending.ok)assert.equal((await finalize(actor,pending.challenge_id,hash)).ok,true);
  return pending;
 };
 const imageOtp=(actor,id)=>request(actor,id,'image');
 const activate=(actor,challenge,code=hash)=>value('select public.kinto_g16_destination_activate_v1($1,$2,$3) result',[actor,challenge,code]);
 const read=()=>value("select public.kinto_g16_destination_read_v1('customer') result");
 const preview=method=>value("select public.kinto_g16_customer_image_preview_v1('admin-a',$1) result",[method]);
 const commitImage=(actor,challenge,method,key,digest=hash)=>value(
  'select public.kinto_g16_customer_image_commit_v3($1,$2,$3,$4,$5,$6) result',[actor,challenge,method,hash,key,digest]);
 const storeImage=async(method,version)=>{
  const key='g16-customer-transfer/'+method+'/'+version.repeat(32)+'.webp';
  await pool.query("insert into storage.objects values('kinto-g16-card-images-v1',$1)",[key]);
  return key;
 };
 const prior=(await issue('upload-a')).challenge_id;
 assert.equal((await activate('upload-a',prior)).ok,true);
 assert.equal((await read()).destination.account_reference,'A');
 const unchanged=await legacyState();
 assert.equal(unchanged.catalogue.ok,true);
 assert.ok(unchanged.catalogue.cards.every(card=>card.image_object_key.startsWith('g16-cards/')));
 await pool.query(sql('image-isolation-v1.additive'));
 await pool.query(sql('direct-db-v1.additive'));
 const role='kinto_g16_transfer_edge_v1';
 const api='kinto_g16_transfer_api_v1';
 const publicAcl=()=>value("select array(select acl::text from unnest(nspacl) acl order by acl::text) result from pg_namespace where nspname='public'");
 const effectiveUsage=()=>value(`select jsonb_object_agg(rolname, has_schema_privilege(oid,'public','USAGE')) result
  from pg_roles where rolname <> 'kinto_g16_transfer_edge_v1'`);
 const legacyLogins=()=>value(`select jsonb_agg(jsonb_build_array(oid,pg_get_functiondef(oid),proacl) order by oid) result
  from pg_proc where pronamespace='public'::regnamespace and proname in ('customer_password_login','customer_password_login_v2')`);
 const beforeIsolation={acl:await publicAcl(),usage:await effectiveUsage(),logins:await legacyLogins()};
 // Reproduce PUBLIC usage and EXECUTE before applying the correction.
 assert.equal(await value("select has_function_privilege($1,'public.customer_password_login(text,text)','execute') result",[role]),true);
 await pool.query(sql('schema-isolation-v1.additive'));
 assert.deepEqual(await effectiveUsage(),beforeIsolation.usage);
 assert.deepEqual(await legacyLogins(),beforeIsolation.logins);
 assert.equal(await value("select has_schema_privilege($1,'public','usage') result",[role]),false);
 assert.equal(await value("select has_schema_privilege('legacy_public_only',$1,'usage') result",[api]),false);
 const callable=await value(`select count(*)::int result from pg_proc
  where pronamespace=$1::regnamespace and has_function_privilege($2,oid,'execute')`,[api,role]);
 assert.equal(callable,10);

 const isolated=await pool.connect();
 try{
  await isolated.query('set session authorization '+role);
  const query=async(sql,args)=>(await isolated.query(sql,args)).rows[0]?.result;
  assert.equal(await query('select current_user result'),role);
  assert.equal((await query('select kinto_g16_transfer_api_v1.admin_session_identity_v147($1) result',['admin-a'])).admin.id,'admin-a');
  assert.equal((await query('select kinto_g16_transfer_api_v1.kinto_g16_destination_read_v1($1) result',['customer'])).ok,true);
  assert.equal(await query('select kinto_g16_transfer_api_v1.kinto_g16_customer_image_method_allowed_v1($1,$2) result',['admin-a',first]),true);
  for(const actor of ['employee','admin-a','invalid']){
   await assert.rejects(()=>query('select kinto_g16_transfer_api_v1.kinto_g16_destination_read_v1($1) result',[actor]),/denied/);
  }
  for(const actor of ['employee','customer','invalid']){
   await assert.rejects(()=>query('select kinto_g16_transfer_api_v1.admin_session_identity_v147($1) result',[actor]),/denied/);
   await assert.rejects(()=>query('select kinto_g16_transfer_api_v1.kinto_g16_customer_image_method_allowed_v1($1,$2) result',[actor,first]),/denied/);
  }
  await assert.rejects(()=>query('select id from public.kinto_payment_methods_g16'),/permission denied/);
  await assert.rejects(()=>query('select * from public.customers'),/permission denied/);
  await assert.rejects(()=>query('select * from storage.objects'),/permission denied/);
  await assert.rejects(()=>query('set role service_role'),/permission denied/);
  await assert.rejects(()=>query('select * from kinto_g16_transfer_api_v1.public_usage_grants'),/permission denied/);
  for(const name of ['customer_password_login','customer_password_login_v2']){
   await assert.rejects(()=>query(`select public.${name}($1,$2)`,['fixture','fixture']),/permission denied for schema public/);
  }
  await assert.rejects(()=>query('select public.admin_session_identity_v147($1)',['admin-a']),/permission denied for schema public/);
  await assert.rejects(()=>query('select public.kinto_g16_card_image_code_valid_v1($1,$2,$3,$4)',['admin-a',first,hash,first]),/permission denied/);
  const budget=()=>query("select kinto_g16_transfer_api_v1.kinto_g16_customer_take_budget_v1('images','actor-test') result");
  assert.deepEqual(await Promise.all(Array.from({length:32},budget)),[...Array(30).fill(true),false,false]);
  const global=()=>query("select kinto_g16_transfer_api_v1.kinto_g16_customer_take_budget_v1('images',null) result");
  assert.deepEqual(await Promise.all(Array.from({length:182},global)),[...Array(180).fill(true),false,false]);
  await isolated.query('reset session authorization');
  await isolated.query('set session authorization legacy_public_only');
  assert.equal(await query('select public.customer_password_login($1,$2) result',['fixture','fixture']),'legacy fixture');
  assert.equal(await query('select public.customer_password_login_v2($1,$2) result',['fixture','fixture']),'legacy fixture v2');
  await assert.rejects(()=>query('select kinto_g16_transfer_api_v1.admin_session_identity_v147($1)',['admin-a']),/permission denied/);
 }finally{
  await isolated.query('reset session authorization');
  isolated.release();
 }

 assert.deepEqual(await baseline('after-image-isolation'),before);
 assert.deepEqual(await legacyState(),unchanged);
 assert.equal((await read()).destination,null);
 assert.equal((await preview(first)).image_object_key,null);
 assert.equal(await value("select has_table_privilege('service_role','public.kinto_g16_destination_image_pointers_v1','select') result"),false);
 assert.equal(await value("select has_function_privilege('anon','public.kinto_g16_customer_image_preview_v1(text,uuid)','execute') result"),false);
 assert.equal(await value("select has_function_privilege('authenticated','public.kinto_g16_customer_image_commit_v3(text,uuid,uuid,text,text,text)','execute') result"),false);
 await assert.rejects(()=>value("select public.kinto_g16_customer_image_preview_v1('customer',$1) result",[first]),/denied/);
 for(const method of [first,second]){
  const challenge=(await issue('upload-b',method,'image')).challenge_id;
  const key=await storeImage(method,'1');
  assert.equal((await value('select public.kinto_g16_customer_image_commit_v2($1,$2,$3,$4,$5,$6) result',
   ['upload-b',challenge,method,hash,null,null])).error,'ISOLATED_IMAGE_CONTRACT_REQUIRED');
  assert.equal((await commitImage('upload-b',challenge,method,unchanged.assets.find(a=>a.method_id===method).image_object_key)).error,'IMAGE_INVALID');
  assert.equal((await commitImage('upload-b',challenge,method,key)).ok,true);
  assert.equal((await preview(method)).image_object_key,key);
 }
 assert.deepEqual(await legacyState(),unchanged);
 assert.equal((await read()).destination,null);
 const issued=await Promise.all(Array.from({length:15},(_,i)=>i%2?issue('admin-a'):imageOtp('admin-a',first)));
 assert.equal(issued.filter(r=>r.ok).length,3);
 assert.equal(issued.filter(r=>r.error==='OTP_RATE_LIMIT').length,12);
 const abandoned=(await request('admin-c',first,'destination')).challenge_id;
 assert.equal((await activate('admin-c',abandoned)).error,'CHALLENGE_INVALID');
 assert.equal((await finalize('admin-c',abandoned,null)).ok,true);
 assert.equal((await finalize('admin-c',abandoned,hash)).ok,false);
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
 assert.equal(await value('select count(*)::int result from public.kinto_g16_destination_audit_v1'),3);
 assert.equal(await value('select previous_method_id result from public.kinto_g16_destination_audit_v1 where method_id=$1',[second]),first);
 const image=(await request('admin-c',second,'image')).challenge_id;
 assert.equal((await finalize('admin-c',image,hash)).ok,true);
 assert.equal((await activate('admin-c',image)).error,'CHALLENGE_INVALID');
 const previousKey=(await read()).destination.image_object_key;
 const imagePath=await storeImage(second,'2');
 assert.equal((await commitImage('admin-c',image,second,null,null)).ok,true);
 const imageWrites=await Promise.all(Array.from({length:8},()=>commitImage('admin-c',image,second,imagePath)));
 assert.equal(imageWrites.filter(row=>row.ok).length,1);
 assert.equal((await read()).destination,null);
 assert.equal((await preview(second)).image_object_key,imagePath);
 assert.equal(await value('select count(*)::int result from storage.objects where name=$1',[previousKey]),1);
 assert.equal(await value('select sha256 result from public.kinto_g16_destination_reviewed_images_v1 where image_object_key=$1',[previousKey]),hash);
 const renewal=(await issue('upload-a',second)).challenge_id;
 assert.equal((await activate('upload-a',renewal)).ok,true);
 assert.equal((await read()).destination.image_object_key,imagePath);
 assert.deepEqual(await legacyState(),unchanged);
 const stale=(await issue('admin-b',second)).challenge_id;
 await pool.query("update public.kinto_payment_methods_g16 set instructions='changed' where id=$1",[second]);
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
 await pool.query(sql('schema-isolation-v1.rollback'));
 assert.deepEqual(await publicAcl(),beforeIsolation.acl);
 assert.deepEqual(await effectiveUsage(),beforeIsolation.usage);
 assert.deepEqual(await legacyLogins(),beforeIsolation.logins);
 assert.equal(await value("select to_regnamespace($1) result",[api]),null);
 assert.equal(await value("select has_function_privilege($1,'public.kinto_g16_customer_take_budget_v1(text,text)','execute') result",[role]),true);
 await pool.query(sql('direct-db-v1.rollback'));
 assert.equal(await value("select count(*)::int result from pg_roles where rolname='kinto_g16_transfer_edge_v1'"),0);
 assert.equal(await value("select to_regprocedure('public.kinto_g16_customer_image_method_allowed_v1(text,uuid)') result"),null);
 await pool.query(sql('image-isolation-v1.rollback'));
 assert.deepEqual(await baseline('after-image-isolation-rollback'),before);
 assert.equal(await value("select to_regprocedure('public.kinto_g16_customer_image_commit_v3(text,uuid,uuid,text,text,text)') result"),null);
 assert.equal(await value("select to_regclass('public.kinto_g16_destination_image_pointers_v1') result"),null);
 assert.equal(await value('select sha256 result from public.kinto_g16_destination_reviewed_images_v1 where image_object_key=$1',[imagePath]),hash);
 assert.equal(await value('select count(*)::int result from storage.objects where name=$1',[imagePath]),1);
 assert.deepEqual((await legacyState()).assets,unchanged.assets);
 await pool.query(sql('destination-v1.rollback'));
 assert.deepEqual(await baseline('after-destination-rollback'),before);
 await pool.query(sql('image-guards-v1.rollback'));
 assert.deepEqual(await baseline('after-budget-rollback'),before);
 const legacyId=withLegacyReserve?
  (await value('select public.kinto_g16_reserve_image_otp_v1($1,$2,$3) result',['admin-b',first,hash])).challenge_id:
  (await pool.query("insert into public.kinto_g16_card_image_challenges_v1(admin_id,method_id,code_hash,expires_at) values('admin-b',$1,$2,now()+interval '10 minutes') returning id",[first,hash])).rows[0].id;
 assert.ok(legacyId);
 const legacyArgs=['admin-b',legacyId,hash,first];
 assert.equal((await value('select public.kinto_g16_card_image_code_valid_v1($1,$2,$3,$4) result',legacyArgs)).ok,true);
 const legacyPath='g16-cards/'+first+'/'+'0'.repeat(32)+'.webp';
 assert.equal((await value('select public.kinto_g16_card_asset_commit_v1($1,$2,$3,$4,$5) result',[...legacyArgs,legacyPath])).ok,true);
 assert.equal(await value("select relrowsecurity result from pg_class where oid='public.kinto_g16_card_assets_v1'::regclass"),true);
 assert.equal(await value("select has_table_privilege('anon','public.kinto_g16_card_assets_v1','select') result"),false);
 assert.equal(await value("select to_regclass('public.kinto_g16_destination_active_v1') result"),null);
 assert.equal(await value('select count(*)::int result from public.kinto_g16_card_assets_v1'),2);
});
