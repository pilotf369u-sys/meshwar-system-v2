const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const guards=require('../supabase/functions/_shared/kinto-g16-request-guards-v1.mjs');
const {stripTypeScriptTypes}=require('node:module');
const source=fs.readFileSync(path.join(__dirname,'../supabase/functions/kinto-g16-employee-order-context-read-v1/index.ts'),'utf8');
function boot(){
 const js=stripTypeScriptTypes(source.replace(/^import .*;\n/gm,''));
 let handler,enabled=false,role='employee',orderStatus='تمت الموافقة - بانتظار الدفع',reads=0,
 permissions=undefined,
 customerId='99999999-2222-3333-4444-555555555555';
 let emergencyStop='false',denyBudget=undefined,rateError=false;
 const budgets=[];
 let pilotEmployee='',pilotOrder='';
 const origin='https://shopkinto.com',id='11111111-2222-3333-4444-555555555555';
 class ResponseMock{constructor(body,opts){this.body=body;this.status=opts.status}}
 const deno={env:{get(key){return({KINTO_G16_ORDER_CONTEXT_APPROVED:enabled?'true':'false',
  KINTO_G16_ORDER_CONTEXT_ALLOWED_ORIGINS:origin,
  KINTO_G16_EMERGENCY_STOP:emergencyStop,KINTO_G16_PILOT_EMPLOYEE_ID:pilotEmployee,
  KINTO_G16_PILOT_ORDER_ID:pilotOrder,SUPABASE_URL:'https://example.invalid',
  SUPABASE_SERVICE_ROLE_KEY:'mock'})[key]}},serve(fn){handler=fn}};
 const sb={rpc:async()=>({data:{ok:true,employee:{id:'employee-fixture',role,permissions}},error:null}),from(table){
  assert.equal(table,'orders');reads++;
  return {select(fields){assert.doesNotMatch(fields,/total_price|delivery_fee|discount/);return this},
   eq(){return this},async maybeSingle(){return {data:{id,order_code:'KN-000160',
    customer_id:customerId,status:orderStatus,currency:'IQD',
    delivery_payment_type:'cod_full'},error:null}}};
 }};
 const verifyIdentity=sb.rpc;
 sb.rpc=async(name,args)=>{
  if(name!=='kinto_g16_take_edge_budget_v1')return verifyIdentity(name,args);
  budgets.push(args);
  return {data:args.p_actor!==denyBudget,error:rateError?{}:null};
 };
 new Function('Deno','createClient','Response',...Object.keys(guards),js)(deno,()=>sb,ResponseMock,...Object.values(guards));
 const request=(at=origin)=>({method:'POST',headers:{get(k){return k==='origin'?at:null}},
  text:async()=>JSON.stringify({action:'read_approved_order_context',
   session_token:'x'.repeat(40),order_id:id})});
 return {call:at=>handler(request(at)),enable(){enabled=true},setRole:v=>{role=v},
  setStatus:v=>{orderStatus=v},setCustomerId:v=>{customerId=v},setPermissions:v=>{permissions=v},setEmergencyStop:value=>{emergencyStop=value},setBudgetDeny:value=>{denyBudget=value},setBudgetError:()=>{rateError=true},budgets:()=>budgets,setPilotEmployee:v=>{pilotEmployee=v},setPilotOrder:v=>{pilotOrder=v},reads:()=>reads};
}
test('disabled by default; no DB read',async()=>{
 const r=boot();assert.equal((await r.call()).status,503);assert.equal(r.reads(),0);
});
test('wrong origin denied without querying orders',async()=>{
 const r=boot();r.enable();assert.equal((await r.call('https://evil.invalid')).status,403);
 assert.equal(r.reads(),0);
});
test('approved order and verified staff return ONLY identity, never invoice amounts',async()=>{
 const r=boot();r.enable();const out=await r.call();assert.equal(out.status,200);
 const b=JSON.parse(out.body);assert.equal(b.ok,true);assert.equal(b.canSendInstructions,false);
 assert.equal(b.invoiceAmountAuthorized,false);assert.equal(b.order.code,'KN-000160');
 assert.equal(JSON.stringify(b).includes('total_price'),false);
});
test('wrong role and non-approved order status fail closed',async()=>{
 const r=boot();r.enable();r.setRole('viewer');assert.equal((await r.call()).status,403);
 r.setRole('employee');r.setStatus('تم التسديد');
 assert.equal((await r.call()).status,409);
});

test('legacy TEXT customer ID is accepted while customer context never authorizes transfer',async()=>{
 const r=boot();r.enable();r.setCustomerId('customer_legacy-1024');
 const result=await r.call(),body=JSON.parse(result.body);
 assert.equal(result.status,200);assert.equal(body.order.customer_id,'customer_legacy-1024');
 assert.equal(body.invoiceAmountAuthorized,false);
 assert.equal(body.canSendInstructions,false);
});
test('bad customer identifiers block order-context release',async()=>{
 for(const identifier of ['', '  ', String.fromCharCode(0), 'a'.repeat(129), 74, null]){
  const r=boot();r.enable();r.setCustomerId(identifier);
  const result=await r.call();
  assert.equal(result.status,409,JSON.stringify(identifier));
  assert.equal(JSON.parse(result.body).error,'ORDER_NOT_ELIGIBLE');
 }
});

test('read-only order context denies employee lacking order permissions without data reads',async()=>{
 for(const p of [{orders:false},{manage_orders:false},'no-json',[]]){
  const h=boot();h.enable();h.setPermissions(p);
  const response=await h.call();
  assert.equal(response.status,403,JSON.stringify(p));
  assert.equal(JSON.parse(response.body).error,'ORDER_PERMISSION_DENIED');
  assert.equal(h.reads(),0);
 }
});

test('context CORS OPTIONS 204 has no body (Deno Response contract)',()=>{
 assert.match(source,/if\([^\n]*method==='OPTIONS'\)/);
 assert.ok(source.includes('new Response(status===204?null:JSON.stringify('));
 assert.throws(()=>new Response(JSON.stringify({ok:true}),{status:204}),TypeError);
 assert.equal(new Response(null,{status:204}).status,204);
});

test('emergency stop blocks approved service before data access',async()=>{
 const h=boot();h.enable();
 for(const value of [undefined,'true']){
  h.setEmergencyStop(value);
  assert.equal((await h.call()).status,503);
 }

});

test('G16 pilot rejects unapproved employee account before sensitive reads',async()=>{
 const h=boot();h.enable();
 h.setPilotEmployee('different-employee');
 const result=await h.call();
 assert.equal(result.status,403);
 assert.equal(JSON.parse(result.body).error,'PILOT_EMPLOYEE_DENIED');
 assert.equal(h.reads(),0);
});

test('G16 pilot rejects unapproved order before checking session or reading rows',async()=>{
 const h=boot();h.enable();
 h.setPilotOrder('22222222-3333-4444-5555-666666666666');
 const result=await h.call();
 assert.equal(result.status,403);
 assert.equal(JSON.parse(result.body).error,'PILOT_SCOPE_DENIED');
 assert.equal(h.reads(),0);
});

test('global and verified-actor budgets reject overlimit and fail closed',async()=>{
 for(const actor of [null,'employee-fixture']){
  const env=boot();env.enable();env.setBudgetDeny(actor);
  assert.equal((await env.call()).status,429);
  assert.deepEqual(env.budgets().map(entry=>entry.p_actor),actor===null?[null]:[null,actor]);
 }
 const env=boot();env.enable();env.setBudgetError();
 assert.equal((await env.call()).status,503);
});
