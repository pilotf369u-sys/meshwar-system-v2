const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname,'..');
const source = fs.readFileSync(path.join(root,'js/admin-vendor-finance-v161.js'),'utf8');
const migration = fs.readFileSync(path.join(root,'supabase/migrations/20261229190000_vendor_cod_finance_direction.sql'),'utf8');
const rollback = fs.readFileSync(path.join(root,'supabase/rollback/20261229190000_vendor_cod_finance_direction.sql'),'utf8');
const fixtures = {
 payout: [{segment_id:'electronic',order_code:'KN-ELECTRONIC',store_id:'a',currency:'IQD',commission_snapshot:{gross_amount:1000,commission_amount:50,net_amount:950}}],
 cod: [{segment_id:'direct',order_code:'KN-000204',store_id:'a',store_name_snapshot:'A',currency:'IQD',commission_amount:712.5},
       {segment_id:'two',order_code:'KN-OTHER',store_id:'b',store_name_snapshot:'<script>',currency:'IQD',commission_amount:100}],
 stores: [{id:'a'},{id:'b'}]
};
function harness(){
 const elements = new Map(), calls=[], alerts=[], listeners={};
 const body = {innerHTML:''}, filter = {value:'all',addEventListener:(n,fn)=>{listeners[n]=fn}};
 const parent = {append:e=>elements.set(e.id,e),insertBefore:e=>elements.set(e.id,e)};
 elements.set('adminVendorFinanceBody',body);elements.set('vendor-finance',parent);elements.set('adminVendorStoreFilter',filter);
 const state={failCod:false,failFinance:false};
 const sb={rpc:async(n,args)=>{
  calls.push([n,args]);
  if(n==='admin_list_vendor_finance_v163')return state.failFinance?{error:{message:'denied'}}:{data:fixtures.payout};
  if(n==='admin_list_vendor_cod_commission_v1')return state.failCod?{error:{message:'unavailable'}}:{data:fixtures.cod};
  throw Error('Unexpected write '+n);
 },from:()=>({select:()=>({limit:async()=>({data:fixtures.stores})})})};
 const context={window:{KintoAdminSessionV147:{read:()=>({token:'test-only'})}},document:{getElementById:id=>elements.get(id),createElement:()=>({style:{},innerHTML:''})},checkAdminRole:async()=>{},ensureCustomerSupabase:async()=>sb,adminVendorStoresMap:new Map(),adminVendorFinanceOrders:[],populateAdminVendorStoreFilter:()=>{},renderAdminVendorFinance:()=>{},esc:v=>String(v).replaceAll('<','&lt;').replaceAll('>','&gt;'),adminVendorFinanceMoney:(n,c)=>Number(n||0).toLocaleString('en-US')+' '+c,alert:x=>alerts.push(x)};
 vm.createContext(context);vm.runInContext(source,context);
 return {context,elements,calls,alerts,listeners,filter,state};
}
async function run(){
 let h=harness();
 await h.context.window.loadAdminVendorFinance();
 const panel=h.elements.get('adminCodCommissionsV1');
 assert.equal(h.context.adminVendorFinanceOrders.length,1);
 assert.equal(h.context.adminVendorFinanceOrders[0].order_code,'KN-ELECTRONIC');
 assert.match(panel.innerHTML,/KN-000204/);assert.match(panel.innerHTML,/712\.5 IQD/);
 assert.match(panel.innerHTML,/812\.5 IQD/);assert.match(panel.innerHTML,/&lt;script&gt;/);
 assert.doesNotMatch(panel.innerHTML,/13,537\.5|KN-ELECTRONIC|saveAdminVendorSettlement/);
 h.filter.value='a';h.listeners.change();
 assert.doesNotMatch(panel.innerHTML,/KN-OTHER/);assert.match(panel.innerHTML,/712\.5 IQD/);
 await h.context.window.saveAdminVendorSettlement(encodeURIComponent('v161:direct'));
 assert.equal(h.calls.filter(([n])=>n==='admin_save_vendor_finance_v161').length,0);
 assert.equal(h.alerts.length,1);
 h.state.failCod=true;await h.context.window.loadAdminVendorFinance();
 assert.match(panel.innerHTML,/تعذر التحميل/);assert.doesNotMatch(panel.innerHTML,/712\.5 IQD/);
 assert.equal(h.context.adminVendorFinanceOrders.length,1);
 // Migration must not modify persisted business rows except original guarded save/archive RPC bodies.
 assert.match(migration,/COD_MERCHANT_COLLECTION_NOT_VENDOR_PAYOUT/);
 assert.match(migration,/and not merchant_collects_cod/);
 assert.match(migration,/p\.status='paid' and p\.payment_kind='cart'/);
 assert.match(migration,/a\.status='succeeded'/);
 assert.match(migration,/revoke all on function private\.vendor_merchant_collects_cod_v1/);
 assert.match(rollback,/drop function if exists public\.admin_list_vendor_cod_commission_v1/);
 assert.match(rollback,/drop function if exists private\.vendor_merchant_collects_cod_v1/);
 console.log('PASS: COD commissions separate, payout untouched, store filter, safe failure, no COD payout save, migration/rollback guard checks');
}
run().catch(e=>{console.error(e);process.exitCode=1});
