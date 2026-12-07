import {budgetError,canReadOrders,edgeBudgetStatus} from '../../supabase/functions/_shared/kinto-g16-request-guards-v1.mjs';
import {renderInvoiceTotal,rendererHash} from './render.mjs';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const orderCode=/^(?:KN|MW)-[0-9]{4,12}$/;
function reply(status,body){
 return Response.json(body,{status,headers:{'Cache-Control':'no-store',...(status===429?{'Retry-After':'60'}:{})}});
}
function failure(status,error){return reply(status,{ok:false,error})}
function same(left,right){return JSON.stringify(left)===JSON.stringify(right)}
function clean(value,max){
 return typeof value==='string'&&value.trim()&&value.length<=max&&
  !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value)?value.trim():null;
}

async function readRequest(request){
 const reader=request.body?.getReader();
 if(!reader)throw Error('BODY_INVALID');
 let bytes=0,json='';
 const decoder=new TextDecoder('utf-8',{fatal:true});
 try{
  while(true){
   const {done,value}=await reader.read();
   if(done)break;
   bytes+=value.byteLength;
   if(bytes>2048){await reader.cancel();throw Error('BODY_TOO_LARGE')}
   json+=decoder.decode(value,{stream:true});
  }
  return JSON.parse(json+decoder.decode());
 }finally{reader.releaseLock()}
}

function verifiedSnapshot(context,orderId,customerId){
 const {order,evidence,stock}=context??{};
 if(!order||!evidence||!Array.isArray(stock)||order.id!==orderId||order.customer_id!==customerId||
  evidence.orderId!==orderId||evidence.customerId!==customerId||
  evidence.rendererHash!==rendererHash||evidence.mode!=='canonical-approved-current'||
  !clean(context.revision,160)||evidence.revision!==context.revision||
  order.status!=='تمت الموافقة - بانتظار الدفع'||!orderCode.test(order.order_code)||
  order.delivery_payment_type!=='paid_prepaid'||!['IQD','USD','TRY'].includes(order.currency))
  return false;
 const details=typeof order.details==='string'?JSON.parse(order.details):order.details;
 return details&&typeof details==='object'&&!Array.isArray(details)&&
  !details.stock_adjustment_v58&&!details._invoiceRequestedV57&&!details._invoiceAvailableV57;
}

function verifiedCard(cards){
 if(!Array.isArray(cards)||cards.length!==1)return null;
 const card=cards[0];
 if(!card||typeof card.id!=='string'||!uuid.test(card.id)||card.method_type!=='manual'||
  card.is_enabled!==true||!Number.isFinite(Date.parse(card.destination_verified_at)))return null;
 const label=clean(card.label,100),bank=clean(card.provider,80);
 const recipient=clean(card.recipient_name,100),account=clean(card.account_reference,150);
 return label&&bank&&recipient&&account?{label,bank,recipient,account}:null;
}

// Local proof only. The repository and rate-budget contract are server-owned
// injected fixtures. There is no production adapter, environment or route.
export function createLocalHandler({switches,repository}){
 return async request=>{
  if(switches.KINTO_G16_EMERGENCY_STOP!=='false'||switches.KINTO_G16_INSTRUCTIONS_APPROVED!=='true')
   return failure(503,'FEATURE_DISABLED');
  if(request.method!=='POST')return failure(405,'METHOD_DENIED');
  let input;
  try{input=await readRequest(request)}catch(error){
   return error.message==='BODY_TOO_LARGE'?failure(413,'BODY_TOO_LARGE'):failure(400,'BODY_INVALID');
  }
  if(!input||typeof input!=='object'||Object.keys(input).length!==2||
   typeof input.order_id!=='string'||!uuid.test(input.order_id)||
   typeof input.session_token!=='string'||input.session_token.length<20||input.session_token.length>512)
   return failure(400,'BODY_INVALID');
  const {order_id:orderId,session_token:session}=input;
  try{
   const global=await edgeBudgetStatus(repository,'instructions');
   if(global)return reply(global,budgetError(global));
   const employee=await repository.readEmployee(session);
   if(!clean(employee?.id,128)||!['employee','موظف'].includes(employee?.role)||!canReadOrders(employee.permissions))
    return failure(403,'EMPLOYEE_DENIED');
   const actor=await edgeBudgetStatus(repository,'instructions',employee.id);
   if(actor)return reply(actor,budgetError(actor));

   const link=await repository.readOrderBinding(employee.id,orderId);
   if(link?.orderId!==orderId||!clean(link.customerId,128))return failure(404,'ORDER_NOT_AVAILABLE');
   const customerId=link.customerId;
   const context=structuredClone(await repository.readInvoiceContext(orderId,customerId));
   if(!verifiedSnapshot(context,orderId,customerId))return failure(409,'INVOICE_TOTAL_UNPROVED');
   const cards=structuredClone(await repository.readVerifiedCards());
   const card=verifiedCard(cards);
   if(!card)return failure(409,'CARD_NOT_VERIFIED');

   const result=renderInvoiceTotal(context.order,context.stock);
   // Reject composite currency labels and zero. Keep the literal renderer text.
   const pattern=new RegExp('^(?:[1-9][0-9]{0,2}(?:,[0-9]{3})+|[1-9][0-9]*|0(?=\\.[0-9]*[1-9]))(?:\\.[0-9]{1,2})? '+context.order.currency+'$');
   if(result.currencyUnproved||!pattern.test(result.total))return failure(409,'INVOICE_TOTAL_NOT_SINGLE_PAYABLE_AMOUNT');

   const finalContext=await repository.readInvoiceContext(orderId,customerId);
   const finalCards=await repository.readVerifiedCards();
   const finalLink=await repository.readOrderBinding(employee.id,orderId);
   if(!same(context,finalContext)||!same(cards,finalCards)||!same(link,finalLink))
    return failure(409,'INSTRUCTIONS_CHANGED');

   const message=[
    'KINTO | تعليمات الطلب '+context.order.order_code,
    result.label+': '+result.total,
    'البطاقة المعتمدة: '+card.label+' — '+card.bank,
    'اسم الحساب: '+card.recipient,
    'رقم التحويل: '+card.account,
    'أجرة التوصيل الداخلي تُدفع عند الاستلام، حسب الأجور المتعارف عليها.'
   ].join('\n');
   return reply(200,{ok:true,orderId,customerId,revision:context.revision,label:result.label,total:result.total,message});
  }catch(error){
   if(['INVOICE_RENDER_UNAVAILABLE','INVOICE_TOTAL_UNPROVED','INVOICE_INPUT_TOO_LARGE','RENDERER_HASH_MISMATCH'].includes(error.message))
    return failure(409,'INVOICE_TOTAL_UNPROVED');
   return failure(503,'INSTRUCTIONS_UNAVAILABLE');
  }
 };
}
