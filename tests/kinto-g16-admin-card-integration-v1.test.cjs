const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const admin=read('js/kinto-g16-admin-card-image-panel-v1.js');
const image=read('supabase/functions/kinto-card-images-v1/index.ts');
const sql=read('sql/kinto-g16-card-assets-isolated-v2.additive.review.sql');
const legacy=read('js/admin-payment-methods-g16.js');
const html=read('admin-dashboard.html');
test('admin image panel syntax is valid and only has local upload and OTP action',()=>{
 assert.doesNotThrow(()=>new vm.Script(admin));
 assert.match(admin,/KintoCardImagePrepareV1[.]prepare/);
 assert.match(admin,/adminRequestOtp/);assert.match(admin,/adminCommitImage/);
 assert.doesNotMatch(admin,/\.update\(|\.insert\(|\.delete\(|setOrderStatus|payment_mode_transition|markPaid/);
 assert.match(admin,/200/);
});
test('one image button is additive to existing G16 account verification',()=>{
 assert.match(legacy,/إضافة \/ تغيير صورة البطاقة/);
 for(const token of ['verifyDestination','change(\'toggle\'','kinto_payment_mode_transition_p4'])
  assert.ok(legacy.includes(token));
 for(const script of ['js/kinto-card-image-prepare-v1.js','js/kinto-g16-card-api-v1.js','js/kinto-g16-admin-card-image-panel-v1.js'])
  assert.ok(html.includes(script));
});
test('image endpoint performs OTP preflight before any storage upload',()=>{
 const pre=image.indexOf("kinto_g16_card_image_code_valid_v1");
 const upload=image.indexOf(".upload(objectPath,");
 assert.ok(pre>=0&&upload>pre);
 assert.match(image,/action==='admin_image'/);
 assert.match(image,/admin_session_identity_v147/);
 assert.match(image,/KINTO_G16_CARD_IMAGES_APPROVED/);
});
test('image migration is private, additive and never touches operational order tables',()=>{
 for(const t of ['kinto_g16_card_assets_v1','kinto_g16_card_image_challenges_v1','enable row level security',
  'private.require_admin_session_v147','employee_session_identity_v143','revoke all','grant execute','storage.buckets'])
  assert.ok(sql.includes(t),t);
 assert.doesNotMatch(sql,/\b(?:update|delete|truncate|drop)\s+(?:public[.]orders|public[.]kinto_payment_methods_g16|public[.]invoices)/i);
 assert.doesNotMatch(sql,/public\s*,\s*true|\bpublic\s*=\s*true/i);
});

test('server validates the opaque WebP container and bounds',()=>{
 const {stripTypeScriptTypes}=require('node:module');
 const source=stripTypeScriptTypes(image.replace(/^import .*;\n/gm,''));
 const decode=new Function('Deno',source+'\nreturn decodeBase64;')({env:{get(){}},serve(){}});
 const encoded='UklGRkgAAABXRUJQVlA4IDwAAAAwAwCdASoUAAoAPm0skUWkIqGYBABABsSgC7LoB+AACEUAAP7wm0P/kFywuuRr/8gP+QH/ID/+PguzAAA=';
 assert.equal(decode(encoded).length,80);
 const wrongChunk=Buffer.from(encoded,'base64');wrongChunk.writeUInt32LE(10,16);
 assert.throws(()=>decode(wrongChunk.toString('base64')),/INVALID_WEBP_LENGTH/);
 const oversized=Buffer.from(encoded,'base64');oversized.writeUInt16LE(1201,26);
 assert.throws(()=>decode(oversized.toString('base64')),/IMAGE_DIMENSIONS_INVALID/);
});

test('image endpoint is stopped by default and bounds requests before any backend call',async()=>{
 const {stripTypeScriptTypes}=require('node:module');
 const source=stripTypeScriptTypes(image.replace(/^import .*;\n/gm,''));
 let handle,stop,clients=0;
 const env={PAYMENT_SECURITY_ALLOWED_ORIGINS:'https://example.invalid',KINTO_G16_CARD_IMAGES_APPROVED:'true',
  SUPABASE_URL:'https://unused.invalid',SUPABASE_SERVICE_ROLE_KEY:'mock'};
 const runtime={env:{get:key=>key==='KINTO_G16_EMERGENCY_STOP'?stop:env[key]},serve:fn=>{handle=fn}};
 new Function('Deno','createClient',source)(runtime,()=>{clients++;return{}});
 const request=body=>new Request('https://example.invalid',{method:'POST',body,headers:{Origin:'https://example.invalid'}});
 for(const value of [undefined,'true']){
  stop=value;
  assert.equal((await handle(request('{}'))).status,503);
 }
 assert.equal(clients,0);
 stop='false';
 const response=await handle(request('x'.repeat(280001)));
 assert.equal(response.status,413);
 assert.equal((await response.json()).error,'REQUEST_TOO_LARGE');
});

test('image Edge rejects global and verified-actor limits before protected operations',async()=>{
 const guards=require('../supabase/functions/_shared/kinto-g16-request-guards-v1.mjs');
 const {stripTypeScriptTypes}=require('node:module');
 const source=stripTypeScriptTypes(image.replace(/^import .*;\n/gm,''));
 let handle,deny,role='employee',permissions;
 const calls=[];
 const env={PAYMENT_SECURITY_ALLOWED_ORIGINS:'https://example.invalid',KINTO_G16_EMERGENCY_STOP:'false',
  KINTO_G16_CARD_IMAGES_APPROVED:'true',SUPABASE_URL:'https://unused.invalid',SUPABASE_SERVICE_ROLE_KEY:'mock'};
 const runtime={env:{get:key=>env[key]},serve:fn=>{handle=fn}};
 const client={async rpc(name,args){
  calls.push({name,args});
  if(name==='kinto_g16_take_edge_budget_v1')return {data:args.p_actor!==deny};
  if(name==='admin_session_identity_v147')return {data:{ok:true,admin:{id:'admin-id'}}};
  if(name==='employee_session_identity_v143')return {data:{ok:true,employee:{id:'employee-id',role,permissions}}};
  throw Error('unexpected protected operation');
 }};
 new Function('Deno','createClient',...Object.keys(guards),source)(runtime,()=>client,...Object.values(guards));
 const request=action=>new Request('https://example.invalid',{method:'POST',headers:{Origin:'https://example.invalid'},
  body:JSON.stringify({action,session_token:'x'.repeat(40)})});
 deny=null;
 assert.equal((await handle(request('admin_image'))).status,429);
 assert.deepEqual(calls.map(c=>c.name),['kinto_g16_take_edge_budget_v1']);
 calls.length=0;deny='admin-id';
 assert.equal((await handle(request('admin_image'))).status,429);
 assert.deepEqual(calls.map(c=>c.name),['kinto_g16_take_edge_budget_v1','admin_session_identity_v147','kinto_g16_take_edge_budget_v1']);
 calls.length=0;deny='employee-id';permissions={manage_orders:'true'};
 assert.equal((await handle(request('employee_image'))).status,403);
 assert.deepEqual(calls.map(c=>c.name),['kinto_g16_take_edge_budget_v1','employee_session_identity_v143']);
 permissions={manage_orders:true};
 assert.equal((await handle(request('employee_image'))).status,429);
 role='viewer';
 assert.equal((await handle(request('employee_image'))).status,403);
});
