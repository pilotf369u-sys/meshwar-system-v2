#!/usr/bin/env node
/* KINTO G16 isolated card safety gate. Run locally against a checked-out PR.
 * No network access, no writes, no production Supabase contact.
 * Usage: node scripts/kinto-g16-card-safety-gate-v1.cjs [base-ref]
 */
'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..');
const ref=process.argv[2]||'origin/main';
const permitted=[
 /^prototypes\/kinto-g16-server-invoice\/(?:handler[.]mjs|render[.]mjs|fixtures[.]mjs|invoice-renderer-v94[.]js)$/,
 /^tests\/kinto-g16-server-invoice-prototype[.]test[.]cjs$/,
 /^tests\/e2e\/kinto-g16-server-invoice-prototype[.]spec[.]cjs$/,
 /^employee-dashboard[.]html$/,
 /^admin-dashboard[.]html$/,
 /^js\/admin-payment-methods-g16[.]js$/,
 /^js\/kinto-g16-admin-card-image-panel-v1[.]js$/,
 /^supabase\/config[.]toml$/,
 /^[.]github\/workflows\/kinto-g16-isolated-gate[.]yml$/,
 /^docs\/KINTO_G16_[^/]+[.]md$/,
 /^js\/kinto-(?:card-image-(?:prepare|share)|g16-card-api|g16-verified-manual-cards-read|g16-employee-chat-handoff|g16-employee-instructions-read|g16-employee-panel|g16-instruction-freshness|g16-destination-card-artwork|manual-card-policy|manual-dispatch-preflight|manual-payment-message|manual-instruction-assembly|payment-brand|payment-instruction-snapshot|payment-whatsapp-handoff|invoice-readonly)-v1[.]js$/,
 /^previews\/kinto-(?:admin-card-image|employee-payment-instruction|manual-payment-card)-isolated-v1[.]html$/,
 /^tests\/kinto-g16-card-extension-security-contract[.]test[.]cjs$/,
 /^tests\/kinto-g16-employee-manual-cards-edge-v1[.]test[.]cjs$/,
 /^tests\/kinto-g16-employee-manual-cards-edge-runtime-v1[.]test[.]cjs$/,
 /^tests\/kinto-g16-employee-chat-handoff-v1[.]test[.]cjs$/,
 /^tests\/kinto-g16-instruction-freshness-v1[.]test[.]cjs$/,
 /^tests\/kinto-g16-destination-card-artwork-v1[.]test[.]cjs$/,
 /^tests\/kinto-g16-employee-order-context-runtime-v1[.]test[.]cjs$/,
 /^tests\/kinto-g16-employee-instructions-read-runtime-v1[.]test[.]cjs$/,
 /^tests\/kinto-g16-employee-instructions-read-v1[.]test[.]cjs$/,
 /^tests\/kinto-g16-employee-panel-opt-in-v1[.]test[.]cjs$/,
 /^tests\/kinto-g16-invoice-quote-v1[.]test[.]cjs$/,
 /^tests\/e2e\/kinto-g16-isolated-ui[.]spec[.]cjs$/,
 /^tests\/kinto-(?:g16-card-api|g16-verified-manual-cards-read|manual-card-policy|manual-dispatch-preflight|manual-payment-isolated|manual-payment-preview-scope|manual-instruction-assembly|manual-payment-flow-matrix|payment-brand|payment-instruction-snapshot|payment-whatsapp-handoff|card-image-share|invoice-readonly)-v1[.]test[.]cjs$/,
 /^sql\/kinto-g16-final-hardening-v1[.](?:additive|rollback)[.]review[.]sql$/,
 /^tests\/kinto-g16-final-hardening-postgres[.]test[.]cjs$/,
 /^supabase\/functions\/_shared\/kinto-g16-request-guards-v1[.]mjs$/,
 /^sql\/kinto-g16-card-assets-isolated-v1[.](?:review|verify-readonly|rollback[.]review)[.]sql$/,
 /^sql\/kinto-g16-card-assets-isolated-v2[.]additive[.]review[.]sql$/,
 /^sql\/kinto-g16-card-assets-isolated-v2[.]rollback[.]review[.]sql$/,
 /^supabase\/functions\/kinto-card-images-v1\/index[.]ts$/,
 /^supabase\/functions\/kinto-g16-employee-manual-cards-read-v1\/index[.]ts$/,
 /^supabase\/functions\/kinto-g16-employee-order-context-read-v1\/index[.]ts$/,
 /^supabase\/functions\/kinto-g16-employee-instructions-read-v1\/index[.]ts$/,
 /^supabase\/functions\/_shared\/kinto-g16-invoice-quote-v1[.]mjs$/,
 /^supabase\/functions\/_shared\/kinto-g16-emergency-stop-v1[.]ts$/,
 /^tests\/kinto-g16-emergency-stop-v1[.]test[.]cjs$/,
 /^tests\/kinto-g16-admin-card-integration-v1[.]test[.]cjs$/,
 /^scripts\/kinto-g16-card-safety-gate-v1[.]cjs$/,
 /^scripts\/kinto-g16-live-disabled-probe-v1[.]cjs$/,
 /^scripts\/kinto-g16-only-edge-rollback[.]sh$/
];
function run(){
 let files;
 try{
  files=cp.execFileSync('git',['diff','--name-only',ref+'...HEAD'],{
   cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim().split('\n').filter(Boolean);
 }catch(e){throw Error('Unable to compare PR to '+ref+'; cannot assert isolation')}
 const forbidden=files.filter(f=>!permitted.some(re=>re.test(f)));
 if(forbidden.length)throw Error('Protected operational files changed: '+forbidden.join(', '));
 // Exactly ONE additive optional loader is permitted; all preexisting employee
 // logic must remain byte-for-byte equal to the protected base ref.
 if(files.includes('employee-dashboard.html')){
  const original=cp.execFileSync('git',['show',ref+':employee-dashboard.html'],{
   cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']});
  const current=fs.readFileSync(path.join(root,'employee-dashboard.html'),'utf8');
  const suffix="\n<!-- G16 add-on: available on eligible rows for staff with order permission -->\n<script src=\"js/kinto-g16-employee-panel-v1.js?v=20261207-invoice-total\" defer></script>\n";
  if(current!==original+suffix)throw Error('G16 altered protected employee dashboard beyond one optional script loader');
 }


 // Admin additions must be EXACTLY the card-image loader plus one photo button;
 // all original admin payment/OTP/simulator logic must be preserved.
 if(files.includes('admin-dashboard.html')){
  const original=cp.execFileSync('git',['show',ref+':admin-dashboard.html'],{cwd:root,encoding:'utf8'});
  const current=fs.readFileSync(path.join(root,'admin-dashboard.html'),'utf8');
  const addition='\n<!-- Card-photo extension: separate, no writes to order/invoice/payment flows. -->\n<script defer src="js/kinto-card-image-prepare-v1.js"></script>\n<script defer src="js/kinto-g16-card-api-v1.js"></script>\n<script defer src="js/kinto-g16-admin-card-image-panel-v1.js"></script>';
  if(current.replace(addition,'')!==original)throw Error('Protected admin dashboard changed beyond three image helper scripts');
 }
 if(files.includes('js/admin-payment-methods-g16.js')){
  const original=cp.execFileSync('git',['show',ref+':js/admin-payment-methods-g16.js'],{cwd:root,encoding:'utf8'});
  const current=fs.readFileSync(path.join(root,'js/admin-payment-methods-g16.js'),'utf8');
  const addition="actions.append(preview);\n   const image= document.createElement('button');image.type='button';\n   image.textContent='إضافة / تغيير صورة البطاقة';\n   image.onclick=()=>{if(!window.KintoG16AdminCardImagePanelV1)\n    return message('إدارة صور البطاقات غير متاحة حالياً.',true);\n    window.KintoG16AdminCardImagePanelV1.open(m).catch(error=>message(error?.message||'تعذر فتح إدارة صورة البطاقة.',true));\n   };\n   actions.append(image);";
  if(current.replace(addition,'actions.append(preview);')!==original)
   throw Error('Protected payment admin module changed beyond photo action');
 }
 const additive=fs.readFileSync(path.join(root,'sql/kinto-g16-card-assets-isolated-v2.additive.review.sql'),'utf8');
 for(const check of ['enable row level security','revoke all on','public=false','private.require_admin_session_v147','employee_session_identity_v143']){
  if(!additive.includes(check))throw Error('Image extension migration security marker missing '+check);
 }
 if(/\b(?:drop|truncate)\s+(?:table|function)/i.test(additive.replace(/^--[^\n]*$/gm,'')))
  throw Error('Image migration must be additive only');
 // Ensure only isolated G16 sections were appended to Supabase config.
 if(files.includes('supabase/config.toml')){
  const original=cp.execFileSync('git',['show',ref+':supabase/config.toml'],{
   cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']});
  const current=fs.readFileSync(path.join(root,'supabase/config.toml'),'utf8');
  const suffix="\n# Isolated G16 employee functions authenticate KINTO's verified V143 session\n# internally. Each is additionally disabled without a server-only release flag\n# and explicit Origin allowlist. These settings do NOT deploy or enable them.\n[functions.kinto-g16-employee-manual-cards-read-v1]\nverify_jwt = false\n\n[functions.kinto-g16-employee-order-context-read-v1]\nverify_jwt = false\n\n[functions.kinto-g16-employee-instructions-read-v1]\nverify_jwt = false\n\n[functions.kinto-card-images-v1]\nverify_jwt = false\n";
  if(current!==original+suffix)throw Error('Existing Supabase function settings must remain byte-for-byte unchanged');
 }

 const proposed=path.join(root,'sql/kinto-g16-card-assets-isolated-v1.review.sql');
 const sql=fs.readFileSync(proposed,'utf8');
 if(!sql.includes('DO NOT RUN')||/\b(?:create|alter|drop|insert|update|delete|commit)\s+(?:table|function|into|from|[a-z_])/i.test(sql.replace(/^--[^\n]*/gm,'')))
  throw Error('G16 image SQL deployment must remain disabled');
 const edge=fs.readFileSync(path.join(root,'supabase/functions/kinto-card-images-v1/index.ts'),'utf8');
 if(!edge.includes("Deno.env.get('KINTO_G16_CARD_IMAGES_APPROVED')!=='true'"))
  throw Error('Edge endpoint release safety lock missing');
 const preview=fs.readFileSync(path.join(root,'previews/kinto-employee-payment-instruction-isolated-v1.html'),'utf8');
 for(const requirement of ['kinto-invoice-readonly-v1.js','card_full','goods_now_shipping_cod','full_cod'])
  if(!preview.includes(requirement))throw Error('Employee preview guard missing '+requirement);
 process.stdout.write('G16 isolated safety gate PASS: '+files.length+' changed files; protected operations untouched.\n');
}
try{run()}catch(e){process.stderr.write('G16 isolated safety gate BLOCKED: '+e.message+'\n');process.exitCode=1}
