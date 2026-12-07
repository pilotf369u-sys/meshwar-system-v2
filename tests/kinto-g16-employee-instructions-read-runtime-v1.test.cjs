const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const source=fs.readFileSync(path.join(root,'supabase/functions/kinto-g16-employee-instructions-read-v1/index.ts'),'utf8');
const shared=fs.readFileSync(path.join(root,'supabase/functions/_shared/kinto-g16-invoice-quote-v1.mjs'),'utf8')
 .replace('export const supportedModes=','const supportedModes=')
 .replace('export function derive(order,mode)','function derive(order,mode)');
const derive=new Function(shared+'\nreturn derive;')();
function harness(){
 const js=source.replace('const deployLocked=true;','const deployLocked=false;').replace(/^import .*;\s*/gm,'')
 .replace('const modeTypes:Record<string,string>','const modeTypes')
 .replace('function reply(status:number,payload:unknown,origin:string)','function reply(status,payload,origin)')
 .replace('function formatted(amount:number,currency:string)','function formatted(amount,currency)')
 .replace('const headers:Record<string,string>','const headers')
 .replace('function clean(v:unknown,max:number)','function clean(v,max)')
 .replace('function shippingClarification(quote:{externalShippingMinor:number,localDeliveryMinor:number})','function shippingClarification(quote)')
 .replace('const parts:string[]=[];','const parts=[];')
 .replace('function validCustomerId(v:unknown)','function validCustomerId(v)')
 .replace('function canReadOrders(raw:unknown)','function canReadOrders(raw)')
 .replace('let value:unknown=raw;','let value=raw;')
 .replace('const p=value as Record<string,unknown>;','const p=value;')
 .replace('let body:Record<string,unknown>;','let body;')
 .replace('const value:unknown','const value')
 .replace('body=value as Record<string,unknown>;','body=value;');
 let handler,enabled=false,role='employee',status='تمت الموافقة - بانتظار الدفع',
 paymentType='paid_prepaid',cardEnabled=true,queries=[],deliveryCurrency='IQD',
 permissions=undefined,authFailure=false,orderReadFailure=false,cardReadFailure=false,
 customerId='99999999-2222-3333-4444-555555555555',externalShipping=10000,localDelivery=5000;
 let pilotEmployee='employee-fixture',pilotOrder='11111111-2222-3333-4444-555555555555';
 const origin='https://shopkinto.com',id='11111111-2222-3333-4444-555555555555';
 class MockResponse{constructor(body,init){this.body=body;this.status=init.status}}
 const deno={env:{get(name){return({
  KINTO_G16_INSTRUCTIONS_APPROVED:enabled?'true':'false',
  KINTO_G16_INSTRUCTIONS_ALLOWED_ORIGINS:origin,
  KINTO_G16_PILOT_EMPLOYEE_ID:pilotEmployee,
  KINTO_G16_PILOT_ORDER_ID:pilotOrder,
  SUPABASE_URL:'https://example.invalid',SUPABASE_SERVICE_ROLE_KEY:'mock'
 })[name]}},serve(fn){handler=fn}};
 const sb={rpc:async()=>authFailure?({data:null,error:{code:'PGRST303'}}):({data:{ok:true,employee:{id:'employee-fixture',role,permissions}},error:null}),
  from(table){queries.push(table);return{select(){return this},eq(){return this},
   async maybeSingle(){
    if((table==='orders'&&orderReadFailure)||(table!=='orders'&&cardReadFailure))
     return {data:null,error:{code:'PGRST303',message:'JWT issued in future'}};
    return{data:table==='orders'?{id,order_code:'KN-000160',status,
     customer_id:customerId,currency:'IQD',
     delivery_payment_type:paymentType,updated_at:'2026-11-27T10:00:00Z',
     details:'{}',total_price:218000,external_shipping_fee:externalShipping,delivery_fee:localDelivery,
     delivery_currency:deliveryCurrency}:
     {id,method_type:'manual',is_enabled:cardEnabled,destination_verified_at:'2026-11-27T10:00:00Z',
      label:'بطاقة KINTO',provider:'مصرف',recipient_name:'المستفيد',account_reference:'ACCOUNT-123'},error:null};
   }}}
 };
 new Function('Deno','createClient','Response','derive',js)(deno,()=>sb,MockResponse,derive);
 const call=async({at=origin,mode='card_full',card_id=id}={})=>handler({
  method:'POST',headers:{get:k=>k==='origin'?at:null},
  text:async()=>JSON.stringify({action:'prepare_manual_instructions',
   session_token:'x'.repeat(40),order_id:id,mode,card_id:mode==='full_cod'?null:card_id})
 });
 return {call,enable(){enabled=true},role:x=>{role=x},status:x=>{status=x},
  paymentType:x=>{paymentType=x},cardEnabled:x=>{cardEnabled=x},
  deliveryCurrency:x=>{deliveryCurrency=x},customerId:x=>{customerId=x},
  setExternalShipping:x=>{externalShipping=x},setLocalDelivery:x=>{localDelivery=x},queries:()=>queries,
  failAuth:()=>{authFailure=true},failOrderRead:()=>{orderReadFailure=true},
  failCardRead:()=>{cardReadFailure=true},permissions:x=>{permissions=x},setPilotEmployee:x=>{pilotEmployee=x},setPilotOrder:x=>{pilotOrder=x}};
}
test('disabled by default with no database reads',async()=>{
 const h=harness();assert.equal((await h.call()).status,503);assert.equal(h.queries().length,0);
});
test('verified employee gets V94-equivalent approved invoice total and verified bank',async()=>{
 const h=harness();h.enable();const r=await h.call(),payload=JSON.parse(r.body);
 assert.equal(r.status,200);assert.match(payload.message,/ACCOUNT-123/);
 assert.match(payload.message,/233,000 IQD/);assert.equal(payload.amountIncluded,true);
 assert.equal(payload.invoice.source,'server_readonly_v94_parity');
 assert.equal(payload.amountMinor,233000);assert.equal(payload.paymentConfirmed,false);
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
test('paid order, mismatched mode and unsupported mixed shipping all blocked',async()=>{
 const h=harness();h.enable();h.status('تم التسديد');assert.equal((await h.call()).status,409);
 h.status('تمت الموافقة - بانتظار الدفع');h.paymentType('cod_full');
 assert.equal((await h.call()).status,409);
 h.paymentType('paid_prepaid');h.deliveryCurrency('USD');
 const r=await h.call();assert.equal(r.status,422);
 assert.equal(JSON.parse(r.body).error,'INVOICE_QUOTE_NOT_VERIFIED');
});
test('disabled bank destination denied even if invoice is valid',async()=>{
 const h=harness();h.enable();h.cardEnabled(false);
 assert.equal((await h.call()).status,403);
});
test('COD displays verified amount due at door, without any bank account',async()=>{
 const h=harness();h.enable();h.paymentType('cod_full');
 const r=await h.call({mode:'full_cod'}),payload=JSON.parse(r.body);
 assert.equal(r.status,200);assert.doesNotMatch(payload.message,/ACCOUNT-123/);
 assert.match(payload.message,/233,000 IQD/);assert.equal(payload.amountIncluded,true);
 assert.equal(payload.invoice.prepaidMinor,233000);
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
 for(const p of [{orders:false},{manage_orders:false},'{"orders":false}','not-json',[]]){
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

test('production G16 initial deployment is hard-locked regardless of server secrets',()=>{
 assert.match(source,/const deployLocked=true;/);
 assert.match(source,/if\(deployLocked \|\| Deno\.env\.get\('/);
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

test('zero external and local fees are clarified without altering totals or marking paid',async()=>{
 const h=harness();h.enable();h.setExternalShipping(0);h.setLocalDelivery(0);
 const r=await h.call(),body=JSON.parse(r.body);
 assert.equal(r.status,200);assert.equal(body.invoice.externalShippingMinor,0);
 assert.equal(body.invoice.localDeliveryMinor,0);
 assert.equal(body.invoice.prepaidMinor,218000);
 assert.equal(body.amountMinor,218000);
 assert.match(body.message,/الشحن الخارجي مسجل حالياً بقيمة صفر/);
 assert.match(body.message,/لا يعني بالضرورة أنه مجاني/);
 assert.match(body.message,/أجرة التوصيل الداخلي تُدفع عند الاستلام، حسب الأجور المتعارف عليها./);
 assert.equal(body.paymentConfirmed,false);
 assert.deepEqual(h.queries(),['orders','kinto_payment_methods_g16']);
});
test('already assessed shipping does not show pending zero-fee note',async()=>{
 const h=harness();h.enable();const r=await h.call(),body=JSON.parse(r.body);
 assert.equal(r.status,200);
 assert.equal(body.invoice.externalShippingMinor,10000);
 assert.equal(body.invoice.localDeliveryMinor,5000);
 assert.doesNotMatch(body.message,/الشحن الخارجي مسجل حالياً بقيمة صفر/);
 assert.doesNotMatch(body.message,/أجرة التوصيل الداخلي تُدفع عند الاستلام، حسب الأجور المتعارف عليها./);
});
test('only missing external fee produces external clarification',async()=>{
 const h=harness();h.enable();h.setExternalShipping(0);
 const r=await h.call(),body=JSON.parse(r.body);
 assert.equal(r.status,200);
 assert.match(body.message,/الشحن الخارجي مسجل حالياً بقيمة صفر/);
 assert.doesNotMatch(body.message,/أجرة التوصيل الداخلي تُدفع عند الاستلام، حسب الأجور المتعارف عليها./);
});
test('only missing local fee produces internal clarification, including full COD',async()=>{
 const h=harness();h.enable();h.setLocalDelivery(0);h.paymentType('cod_full');
 const r=await h.call({mode:'full_cod'}),body=JSON.parse(r.body);
 assert.equal(r.status,200);
 assert.match(body.message,/أجرة التوصيل الداخلي تُدفع عند الاستلام، حسب الأجور المتعارف عليها./);
 assert.doesNotMatch(body.message,/الشحن الخارجي مسجل حالياً بقيمة صفر/);
 assert.doesNotMatch(body.message,/ACCOUNT-123/);
});
