const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const guards=require('../supabase/functions/_shared/kinto-g16-request-guards-v1.mjs');
const {stripTypeScriptTypes}=require('node:module');
const source=fs.readFileSync(path.join(root,'supabase/functions/kinto-g16-employee-instructions-read-v1/index.ts'),'utf8');
function harness(){
 const js=stripTypeScriptTypes(source.replace(/^import .*;\n/gm,''));
 let handler,enabled=false,role='employee',status='تمت الموافقة - بانتظار الدفع',
 paymentType='paid_prepaid',cardEnabled=true,queries=[],
 permissions=undefined,authFailure=false,orderReadFailure=false,cardReadFailure=false,
 customerId='99999999-2222-3333-4444-555555555555';
 let emergencyStop='false',denyBudget=undefined,rateError=false;
 const budgets=[];
 let pilotEmployee='',pilotOrder='';
 const origin='https://shopkinto.com',id='11111111-2222-3333-4444-555555555555';
 class MockResponse{constructor(body,init){this.body=body;this.status=init.status}}
 const deno={env:{get(name){return({
  KINTO_G16_INSTRUCTIONS_APPROVED:enabled?'true':'false',
  KINTO_G16_INSTRUCTIONS_ALLOWED_ORIGINS:origin,
  KINTO_G16_EMERGENCY_STOP:emergencyStop,KINTO_G16_PILOT_EMPLOYEE_ID:pilotEmployee,
  KINTO_G16_PILOT_ORDER_ID:pilotOrder,
  SUPABASE_URL:'https://example.invalid',SUPABASE_SERVICE_ROLE_KEY:'mock'
 })[name]}},serve(fn){handler=fn}};
 const sb={rpc:async()=>authFailure?({data:null,error:{code:'PGRST303'}}):({data:{ok:true,employee:{id:'employee-fixture',role,permissions}},error:null}),
  from(table){queries.push(table);return{select(){return this},eq(){return this},
   async maybeSingle(){
    if((table==='orders'&&orderReadFailure)||(table!=='orders'&&cardReadFailure))
     return {data:null,error:{code:'PGRST303',message:'JWT issued in future'}};
    return{data:table==='orders'?{id,order_code:'KN-000160',status,
     customer_id:customerId,delivery_payment_type:paymentType}:
     {id,method_type:'manual',is_enabled:cardEnabled,destination_verified_at:'2026-11-27T10:00:00Z',
      label:'بطاقة KINTO',provider:'مصرف',recipient_name:'المستفيد',account_reference:'ACCOUNT-123'},error:null};
   }}}
 };
 const verifyIdentity=sb.rpc;
 sb.rpc=async(name,args)=>{
  if(name!=='kinto_g16_take_edge_budget_v1')return verifyIdentity(name,args);
  budgets.push(args);
  return {data:args.p_actor!==denyBudget,error:rateError?{}:null};
 };
 new Function('Deno','createClient','Response',...Object.keys(guards),js)(deno,()=>sb,MockResponse,...Object.values(guards));
 const call=async({at=origin,mode='card_full',card_id=id}={})=>handler({
  method:'POST',headers:{get:k=>k==='origin'?at:null},
  text:async()=>JSON.stringify({action:'prepare_manual_instructions',
   session_token:'x'.repeat(40),order_id:id,mode,card_id:mode==='full_cod'?null:card_id})
 });
 return {call,enable(){enabled=true},role:x=>{role=x},status:x=>{status=x},
  paymentType:x=>{paymentType=x},cardEnabled:x=>{cardEnabled=x},
  customerId:x=>{customerId=x},queries:()=>queries,
  failAuth:()=>{authFailure=true},failOrderRead:()=>{orderReadFailure=true},
  failCardRead:()=>{cardReadFailure=true},permissions:x=>{permissions=x},setEmergencyStop:value=>{emergencyStop=value},setBudgetDeny:value=>{denyBudget=value},setBudgetError:()=>{rateError=true},budgets:()=>budgets,setPilotEmployee:x=>{pilotEmployee=x},setPilotOrder:x=>{pilotOrder=x}};
}
test('disabled by default with no database reads',async()=>{
 const h=harness();assert.equal((await h.call()).status,503);assert.equal(h.queries().length,0);
});
test('verified employee gets verified bank details without an invoice quote',async()=>{
 const h=harness();h.enable();const r=await h.call(),payload=JSON.parse(r.body);
 assert.equal(r.status,200);assert.match(payload.message,/ACCOUNT-123/);
 assert.equal(payload.invoice,undefined);assert.equal(payload.amountMinor,undefined);
 assert.equal(payload.paymentConfirmed,false);
 assert.equal(payload.requiresEmployeeSend,true);
 assert.deepEqual(h.queries(),['orders','kinto_payment_methods_g16']);
});
test('no customer routing, no state mutation, no storage upload',()=>{
 for(const word of ['.insert(','.update(','.delete(','.upsert(','.upload('])
  assert.equal(source.includes(word),false,word);
});
test('wrong origin and invalid staff role blocked without reading financial rows',async()=>{
 const h=harness();h.enable();assert.equal((await h.call({at:'https://evil.invalid'})).status,403);
 h.role('viewer');assert.equal((await h.call()).status,403);
 assert.equal(h.queries().length,0);
});
test('paid order and mismatched mode are blocked',async()=>{
 const h=harness();h.enable();h.status('تم التسديد');assert.equal((await h.call()).status,409);
 h.status('تمت الموافقة - بانتظار الدفع');h.paymentType('cod_full');
 assert.equal((await h.call()).status,409);

});
test('disabled bank destination denied even if invoice is valid',async()=>{
 const h=harness();h.enable();h.cardEnabled(false);
 assert.equal((await h.call()).status,403);
});
test('COD returns its message context without a bank account',async()=>{
 const h=harness();h.enable();h.paymentType('cod_full');
 const r=await h.call({mode:'full_cod'}),payload=JSON.parse(r.body);
 assert.equal(r.status,200);assert.doesNotMatch(payload.message,/ACCOUNT-123/);
 assert.equal(payload.amountMinor,undefined);
 assert.deepEqual(h.queries(),['orders']);
});

test('PGRST303 errors fail closed with no bank data or amount disclosed',async()=>{
 const a=harness();a.enable();a.failAuth();
 const auth=await a.call();
 assert.equal(auth.status,403);
 assert.equal(JSON.parse(auth.body).ok,false);
 assert.deepEqual(a.queries(),[]);
 const b=harness();b.enable();b.failOrderRead();
 const order=await b.call();
 assert.equal(order.status,503);
 assert.equal(JSON.parse(order.body).error,'ORDER_READ_UNAVAILABLE');
 assert.deepEqual(b.queries(),['orders']);
 const c=harness();c.enable();c.failCardRead();
 const bank=await c.call();
 assert.equal(bank.status,503);
 assert.equal(JSON.parse(bank.body).error,'CARD_READ_UNAVAILABLE');
 assert.deepEqual(c.queries(),['orders','kinto_payment_methods_g16']);
});

test('production TEXT customer IDs pass approval for supported transfer and COD modes',async()=>{
 for(const identifier of ['customer_12345','IraqiCustomer-2026','12345','legacy:customer.9']){
  const h=harness();h.enable();h.customerId(identifier);
  const bank=await h.call();assert.equal(bank.status,200,identifier);
  assert.equal(JSON.parse(bank.body).ok,true);
  const cod=harness();cod.enable();cod.customerId(identifier);
  cod.paymentType('cod_full');
  assert.equal((await cod.call({mode:'full_cod'})).status,200,identifier);
 }
});
test('empty, control-character, nonstring and oversized customer IDs fail closed',async()=>{
 for(const identifier of ['', '   ', (String.fromCharCode(10)+'foo'), (String.fromCharCode(0)+'abc'), 'x'.repeat(129), null, 123]){
  const h=harness();h.enable();h.customerId(identifier);
  const response=await h.call();
  assert.equal(response.status,409,JSON.stringify(identifier));
  assert.equal(JSON.parse(response.body).error,'ORDER_NOT_ELIGIBLE');
  assert.deepEqual(h.queries(),['orders']);
 }
});

test('order permissions checked server-side before reading order or bank data',async()=>{
 for(const p of [{orders:false},{manage_orders:false},'{"orders":false}','not-json',[],{orders:'false'},{manage_orders:1},{orders:null},{orders:[]},{branches:'yes'}]){
  const h=harness();h.enable();h.permissions(p);
  const result=await h.call();
  assert.equal(result.status,403,JSON.stringify(p));
  assert.equal(JSON.parse(result.body).error,'ORDER_PERMISSION_DENIED');
  assert.deepEqual(h.queries(),[]);
 }
 for(const p of [null,{orders:true},{manage_orders:true}]){
  const h=harness();h.enable();h.permissions(p);
  assert.equal((await h.call()).status,200,JSON.stringify(p));
 }
});

test('instructions CORS OPTIONS 204 has no body (Deno Response contract)',()=>{
 assert.match(source,/if\([^\n]*method==='OPTIONS'\)/);
 assert.ok(source.includes('new Response(status===204?null:JSON.stringify('));
 assert.throws(()=>new Response(JSON.stringify({ok:true}),{status:204}),TypeError);
 assert.equal(new Response(null,{status:204}).status,204);
});

test('emergency stop blocks approved service before data access',async()=>{
 const h=harness();h.enable();
 for(const value of [undefined,'true']){
  h.setEmergencyStop(value);
  assert.equal((await h.call()).status,503);
 }

});

test('G16 pilot rejects unapproved employee account before sensitive reads',async()=>{
 const h=harness();h.enable();
 h.setPilotEmployee('different-employee');
 const result=await h.call();
 assert.equal(result.status,403);
 assert.equal(JSON.parse(result.body).error,'PILOT_EMPLOYEE_DENIED');
 assert.equal(h.queries().length,0);
});

test('G16 pilot rejects unapproved order before checking session or reading rows',async()=>{
 const h=harness();h.enable();
 h.setPilotOrder('22222222-3333-4444-5555-666666666666');
 const result=await h.call();
 assert.equal(result.status,403);
 assert.equal(JSON.parse(result.body).error,'PILOT_SCOPE_DENIED');
 assert.equal(h.queries().length,0);
});

test('global and verified-actor budgets reject overlimit and fail closed',async()=>{
 for(const actor of [null,'employee-fixture']){
  const env=harness();env.enable();env.setBudgetDeny(actor);
  assert.equal((await env.call()).status,429);
  assert.deepEqual(env.budgets().map(entry=>entry.p_actor),actor===null?[null]:[null,actor]);
 }
 const env=harness();env.enable();env.setBudgetError();
 assert.equal((await env.call()).status,503);
});
