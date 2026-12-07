const test=require('node:test'),assert=require('node:assert/strict');
const {prepare,copy,endpoint}=require('../js/kinto-g16-employee-instructions-read-v1.js');
const id='11111111-2222-3333-4444-555555555555',cardId='22222222-3333-4444-5555-666666666666';
const total='14,001.05 USD + 8,000 IQD';
const baseReply=()=>({ok:true,orderId:id,orderCode:'KN-000160',customerId:'customer-fixture',mode:'card_full',
 message:'الحساب: ACCOUNT123',
 card:{id:cardId,account_reference:'ACCOUNT123',recipient_name:'KINTO'},
 requiresEmployeeSend:true,paymentConfirmed:false,changesOrder:false});
function input(extra={}){
 return {employeeSessionToken:'x'.repeat(40),orderId:id,mode:'card_full',cardId,
 readInvoiceTotal:async context=>{
  assert.deepEqual(context,{orderId:id,orderCode:'KN-000160',customerId:'customer-fixture',mode:'card_full'});
  return total;
 },
 invoke:async(name,request)=>{
  assert.equal(name,endpoint);assert.equal(request.body.card_id,cardId);
  return {error:null,data:baseReply()};
 },...extra};
}
test('copy the displayed invoice total verbatim with the fixed delivery note',async()=>{
 const r=await prepare(input());
 assert.equal(r.card.id,cardId);assert.equal(r.total,total);
 assert.ok(r.message.includes('الإجمالي: '+total));
 assert.ok(r.message.includes('أجرة التوصيل الداخلي تُدفع عند الاستلام، حسب الأجور المتعارف عليها.'));
 assert.equal(r.employeeMustSend,true);assert.equal(r.paymentConfirmed,false);
});
test('employee copies verified instructions only; no automatic send or paid status',async()=>{
 let copied='';const r=await prepare(input());
 const x=await copy(r,{writeText:async text=>{copied=text}});
 assert.equal(copied,r.message);assert.equal(x.copied,true);
 assert.equal(x.sent,false);assert.equal(x.paymentConfirmed,false);
});
test('no operation without employee session or selected bank',async()=>{
 await assert.rejects(()=>prepare(input({employeeSessionToken:'x'})),/EMPLOYEE_SESSION_REQUIRED/);
 await assert.rejects(()=>prepare(input({cardId:''})),/VERIFIED_CARD_ID_REQUIRED/);
});
test('reject missing invoice text and invalid server context',async()=>{
 for(const total of [null,'',4000]){
  await assert.rejects(()=>prepare(input({readInvoiceTotal:async()=>total})),/APPROVED_INVOICE_TOTAL_UNAVAILABLE/);
 }
 for(const patch of [{mode:'goods_now_shipping_cod'},{orderId:cardId},{paymentConfirmed:true},{changesOrder:true}]){
  await assert.rejects(()=>prepare(input({invoke:async()=>({data:{...baseReply(),...patch},error:null})})));
 }
});
test('client rejects mismatched bank account id from server response',async()=>{
 await assert.rejects(()=>prepare(input({invoke:async()=>({data:{
  ...baseReply(),card:{id:'not-approved',account_reference:'OTHER'}
 },error:null})})),/CARD_ACCOUNT_MISMATCH/);
});

test('a forged amount returned in an unexpected API field cannot replace the invoice text',async()=>{
 const forged={...baseReply(),total:'1 IQD',amountMinor:1};
 const result=await prepare(input({invoke:async()=>({data:forged,error:null})}));
 assert.equal(result.total,total);
 assert.ok(result.message.includes('الإجمالي: '+total));
});
