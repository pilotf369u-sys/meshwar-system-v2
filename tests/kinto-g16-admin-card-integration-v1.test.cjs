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
