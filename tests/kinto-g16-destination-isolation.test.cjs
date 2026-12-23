const test=require('node:test');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {readFileSync}=require('node:fs');
const base='0fd94c094232fb9354052f9f02df6ad93c8f89af';
const admin='<script defer src="js/admin-payment-methods-g16.js?v=20261020-p5-admin-audit-v1"></script>';
const common='<link rel="stylesheet" href="css/kinto-g16-destination-v1.css">\n';
const adminAddition=common+
 '<script defer src="js/kinto-card-image-prepare-v1.js"></script>\n'+
 '<script defer src="js/kinto-g16-card-api-v1.js"></script>\n'+
 '<script defer src="js/kinto-g16-admin-card-image-panel-v1.js"></script>\n'+
 '<script defer src="js/kinto-g16-destination-ui-v1.js" data-role="admin"></script>';
const customerAddition=common+'<script defer src="js/kinto-g16-destination-ui-v1.js" data-role="customer"></script>\n';
const configAddition='\n# Isolated G16 add-ons verify existing KINTO sessions internally.\n[functions.kinto-g16-customer-card-images-v2]\nverify_jwt = false\n\n[functions.kinto-transfer-destination-v1]\nverify_jwt = false\n';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'});
test('protected baseline permits only the exact dashboard loaders and new Edge declarations',()=>{
 // Check the original rollout independently of subsequent, unrelated main releases.
 const rollout='412819996ada6d82fef0eddb445e3f34baf9e3cb';
 const released=file=>git('show',rollout+':'+file);
 const original=file=>git('show',base+':'+file);
 assert.equal(released('admin-dashboard.html'),original('admin-dashboard.html').replace(admin,admin+'\n'+adminAddition));
 const customer=original('dashboard.html'),index=customer.lastIndexOf('</body>');
 assert.equal(released('dashboard.html'),customer.slice(0,index)+customerAddition+customer.slice(index));
 assert.equal(released('supabase/config.toml'),original('supabase/config.toml')+configAddition);
 const allowed=[
  /^(?:admin-dashboard|dashboard)\.html$/, /^supabase\/config\.toml$/,
  /^\.github\/workflows\/kinto-g16-customer-destination\.yml$/,
  /^docs\/KINTO_G16_CUSTOMER_DESTINATION\.md$/,
  /^css\/kinto-g16-destination-v1\.css$/,
  /^js\/kinto-(?:card-image-prepare|g16-card-api|g16-admin-card-image-panel|g16-destination-ui)-v1\.js$/,
  /^sql\/kinto-g16-transfer-(?:destination|image-guards|image-isolation|direct-db|schema-isolation)-v1\.(?:additive|rollback)\.review\.sql$/,
  /^supabase\/functions\/(?:kinto-g16-customer-card-images-v2|kinto-transfer-destination-v1)\/index\.ts$/,
  /^supabase\/functions\/deno\.lock$/,
  /^supabase\/functions\/_shared\/kinto-g16-direct-db-v1\.ts$/,
  /^supabase\/functions\/_shared\/kinto-g16-(?:request-guards|static-webp|transfer-destination)-v1\.mjs$/,
  /^tests\/kinto-g16-destination(?:-isolation|-postgres)?\.test\.cjs$/,
  /^tests\/e2e\/kinto-g16-customer-destination\.spec\.cjs$/,
  /^previews\/g16-customer-destination\/(?:server\.mjs|preview\.html)$/
 ];
 for(const file of git('diff','--name-only',base,rollout).trim().split('\n').filter(Boolean))
  assert.ok(allowed.some(rule=>rule.test(file)),'Unexpected changed file: '+file);
});

test('customer dialog changes leave deployed dashboards, configuration and other application code untouched',()=>{
 const event=process.env.GITHUB_EVENT_PATH&&JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8'));
 const main=event?.pull_request?.base?.sha||'9cdbecac221a9d78c2f75b7ca71dad0cf39ffda7';
 const allowed=new Set([
  'js/kinto-g16-destination-ui-v1.js','css/kinto-g16-destination-v1.css',
  'tests/kinto-g16-destination-isolation.test.cjs','tests/e2e/kinto-g16-customer-destination.spec.cjs'
 ]);
 for(const file of git('diff','--name-only','--no-renames',main).trim().split('\n').filter(Boolean))
  assert.ok(allowed.has(file),'Unexpected changed file: '+file);
});

test('official logo and customer session use existing contracts without live calls',()=>{
 const customer=readFileSync('dashboard.html','utf8');
 const addon=readFileSync('js/kinto-g16-destination-ui-v1.js','utf8');
 const identity=readFileSync('supabase/migrations/20260922_v150_customer_session_identity.sql','utf8');
 const migration=readFileSync('sql/kinto-g16-transfer-destination-v1.additive.review.sql','utf8');
 for(const source of [customer,addon]){
  assert.match(source,/brand_logo_url/);
  assert.match(source,/\.rpc\('get_site_settings'\)/);
  assert.match(source,/KintoCustomerSessionV150/);
 }
 assert.match(identity,/private\.require_customer_review_session\(p_session_token\)/);
 assert.match(migration,/actor:=private\.require_customer_review_session\(p_session_token\)/);
 assert.match(addon,/staffCustomerReadOnlyV151/);
});
