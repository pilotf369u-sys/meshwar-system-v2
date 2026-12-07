/* KINTO G16 employee manual instruction client — isolated and read-only.
 * Requires an authenticated employee session plus an existing Supabase
 * functions.invoke reference. No customer/admin status or price writes.
 * The order and destination come from the server. The amount is copied from the invoice display.
 */
(function(root,factory){const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.KintoG16EmployeeInstructionsReadV1=api;
})(typeof globalThis!=='undefined'?globalThis:null,function(){
 'use strict';
 const endpoint='kinto-g16-employee-instructions-read-v1';
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 const modes=['card_full','goods_now_shipping_cod','full_cod'];
 async function prepare(input){
  if(typeof input?.invoke!=='function')throw Error('SUPABASE_FUNCTION_CLIENT_REQUIRED');
  const token=input.employeeSessionToken,orderId=input.orderId,mode=input.mode;
  if(typeof token!=='string'||token.length<20||token.length>512)throw Error('EMPLOYEE_SESSION_REQUIRED');
  if(typeof orderId!=='string'||!uuid.test(orderId))throw Error('ORDER_ID_REQUIRED');
  if(!modes.includes(mode))throw Error('INVALID_INSTRUCTION_MODE');
  const cardId=mode==='full_cod'?null:input.cardId;
  if(mode!=='full_cod'&&(!cardId||!uuid.test(cardId)))throw Error('VERIFIED_CARD_ID_REQUIRED');
  const {data,error}=await input.invoke(endpoint,{body:{action:'prepare_manual_instructions',
   session_token:token,order_id:orderId,mode,card_id:cardId}});
  if(error||data?.ok!==true||data.mode!==mode||data.orderId!==orderId||
   data.requiresEmployeeSend!==true||data.paymentConfirmed!==false||data.changesOrder!==false||
   typeof data.message!=='string'||!data.message.trim()||data.message.length>3500||
   !/^(?:KN|MW)-[0-9]{4,12}$/.test(String(data.orderCode||'')))
   throw Error('APPROVED_INSTRUCTIONS_UNAVAILABLE');
  if(mode!=='full_cod'&&(!data.card||String(data.card.id)!==cardId||
   typeof data.card.account_reference!=='string'||!data.card.account_reference.trim()))
   throw Error('CARD_ACCOUNT_MISMATCH');
  const customerId=data.customerId;
  if(typeof customerId!=='string'||!customerId.trim()||customerId.length>128||
   /[\x00-\x1f\x7f]/.test(customerId))
   throw Error('APPROVED_ORDER_CUSTOMER_UNAVAILABLE');
  if(typeof input.readInvoiceTotal!=='function')throw Error('APPROVED_INVOICE_TOTAL_UNAVAILABLE');
  const total=await input.readInvoiceTotal({orderId,orderCode:data.orderCode,customerId,mode});
  if(typeof total!=='string'||!total.trim()||total.length>160||/[\x00-\x1f\x7f]/.test(total))
   throw Error('APPROVED_INVOICE_TOTAL_UNAVAILABLE');
  const message=['KINTO | تعليمات الطلب '+data.orderCode,'الإجمالي: '+total,data.message,
   'أجرة التوصيل الداخلي تُدفع عند الاستلام، حسب الأجور المتعارف عليها.'].join('\n');
  return Object.freeze({
   message,orderId,orderCode:data.orderCode,customerId,mode,total,
   card:mode==='full_cod'?null:Object.freeze({...data.card}),
   employeeMustSend:true,amountIncluded:true,
   paymentConfirmed:false,changesInvoice:false,changesOrder:false
  });
 }
 async function copy(result,clipboard){
  if(!result||result.employeeMustSend!==true||result.amountIncluded!==true||
   typeof result.message!=='string'||typeof clipboard?.writeText!=='function')
   throw Error('MANUAL_COPY_UNAVAILABLE');
  await clipboard.writeText(result.message);
  return Object.freeze({copied:true,sent:false,paymentConfirmed:false});
 }
 return Object.freeze({prepare,copy,endpoint});
});
