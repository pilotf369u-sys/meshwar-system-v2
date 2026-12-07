/* KINTO G16 opt-in employee panel, isolated from operational workflows.
 * Available on eligible rows for staff who can manage orders.
 * NEVER changes invoice, order status, prices, chat attachments or stock.
 * No auto-send. Actual bank details require server release switches.
 */
(function(root){
 'use strict';
 if(typeof document==='undefined')return;
 function el(tag,text,props={}){
  const node=document.createElement(tag);
  if(text!=null)node.textContent=text;
  for(const [k,v] of Object.entries(props))node[k]=v;
  return node;
 }
 function addCss(){
  const style=el('style');
  style.textContent='.g16float{position:fixed;right:18px;bottom:24px;z-index:7000;background:#0a2f23;color:#f4d684;border:1px solid #d9b862;border-radius:16px;padding:12px 16px;font-weight:900;cursor:pointer}.g16shade{position:fixed;inset:0;z-index:7001;background:#00150dba;display:grid;place-items:center;padding:12px}.g16panel{direction:rtl;background:#0a2f23;color:#fff;border:1px solid #cbb170;border-radius:20px;max-width:600px;max-height:92vh;overflow:auto;width:100%;padding:18px;font:15px/1.7 Tahoma,sans-serif}.g16panel select,.g16panel textarea,.g16panel button{font:inherit}.g16panel select,.g16panel textarea{width:100%;margin:6px 0 12px;padding:9px;background:#09261c;color:#fff;border:1px solid #71957e;border-radius:10px}.g16panel button{padding:9px 14px;background:#e6c677;color:#082c20;border:0;border-radius:10px;margin:5px;cursor:pointer;font-weight:bold}.g16panel button:disabled{opacity:.5}.g16panel label{display:block;font-weight:bold}.g16panel .g16note{color:#eed691;font-size:13px}';

  style.textContent+=`
.g16panel{max-width:680px;padding:22px;background:radial-gradient(circle at top right,#176644 0%,#062c20 65%);box-shadow:0 18px 60px #0009}
.g16panel h3{color:#f5d985;font-size:24px;text-align:center;margin:4px 0 8px}
.g16panel .g16trust{margin:14px 0;border:1px solid #d3b766;border-radius:17px;padding:14px;background:linear-gradient(135deg,#115737,#073524);color:#fff;text-align:center;font-weight:800;font-size:18px}
.g16panel .g16brand{color:#eed488;text-align:center;font-size:23px;font-weight:900;letter-spacing:2px}
.g16panel .g16bankcard{background:linear-gradient(145deg,#18854c,#063e2a);border:1px solid #e4c36a;color:#f6edcb;border-radius:18px;padding:22px;min-height:174px;position:relative;box-shadow:inset 0 1px 14px #a3d3a51c,0 14px 24px #001b1577}
.g16bankcard:before{content:"";position:absolute;width:160px;height:160px;left:12%;top:5%;border:1px solid #a3c59a46;border-radius:50%;pointer-events:none}
.g16bankcard .g16banktitle{font-size:20px;font-weight:900;color:#fce397;position:relative}
.g16bankcard .g16banknumber{font-size:18px;font-weight:800;letter-spacing:1px;direction:ltr;text-align:left;overflow-wrap:anywhere;position:relative;margin-top:28px}
.g16bankcard .g16bankholder{font-size:16px;margin-top:9px;position:relative}
.g16facts{border:1px solid #477e63;border-radius:18px;margin:15px 0;background:#0b4a33;padding:7px 14px}
.g16fact{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:69px;padding:10px 2px;border-bottom:1px solid #62907380}
.g16fact:last-child{border-bottom:0}
.g16fact .g16factlabel{color:#c5dbcf;font-size:13px}
.g16fact .g16factvalue{color:#fff;font-weight:850;overflow-wrap:anywhere}
.g16fact button{flex-shrink:0;min-width:70px;padding:6px 10px!important;margin:0!important;border:1px solid #e5c66e!important;background:transparent!important;color:#fce098!important}
.g16panel .g16security{background:#0c4732;border:1px solid #e8cc79;border-radius:18px;padding:14px;margin-top:12px;color:#e8f5ec}
.g16security strong{color:#f7d984;display:block;text-align:center;font-size:19px}
.g16security p{font-size:13px;margin:7px 0}
.g16panel .g16controls{display:flex;gap:9px;flex-wrap:wrap;margin-top:12px}
.g16panel .g16controls button{flex:1;min-width:145px}
.g16panel .g16note{color:#dfdebc}
@media(max-width:520px){.g16panel{padding:13px}.g16fact{gap:7px}.g16bankcard{padding:15px}.g16fact .g16factvalue{font-size:13px}}
`;
  document.head.append(style);
 }
 function scripts(){
  const paths=['js/kinto-g16-verified-manual-cards-read-v1.js',
   'js/kinto-g16-employee-instructions-read-v1.js?v=20261207-invoice-total',
   'js/kinto-g16-destination-card-artwork-v1.js'];
  return paths.reduce((prior,src)=>prior.then(()=>new Promise((resolve,reject)=>{
   const script=el('script');script.src=src;script.onload=resolve;
   script.onerror=()=>reject(Error('DEPENDENCY_UNAVAILABLE'));document.head.append(script);
  })),Promise.resolve());
 }
 function currentOrders(){
  if(typeof currentEmployee==='undefined'||!currentEmployee||typeof can!=='function'||!can('orders'))return [];
  const all=typeof cloudOrders!=='undefined'&&Array.isArray(cloudOrders)?cloudOrders:[];
  return all.filter(o=>['تمت الموافقة - بانتظار الدفع','تمت الموافقة'].includes(String(o?.status||'').trim())&&
   ['paid_prepaid','product_paid_delivery_cod','cod_full'].includes(String(o?.delivery_payment_type||''))&&
   /^[a-f0-9-]{36}$/i.test(String(o?.id||'')));
 }
 function modeFor(paymentType){
  return ({paid_prepaid:'card_full',product_paid_delivery_cod:'goods_now_shipping_cod',cod_full:'full_cod'})[paymentType]||'';
 }
 async function open(selectedOrderId){
  const shade=el('div',null,{className:'g16shade'}),panel=el('section',null,{className:'g16panel'});
  panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');
  const header=el('h3','KINTO | إرسال تعليمات الدفع');
  const note=el('p','راجع المبلغ والبطاقة قبل إرسال التعليمات للعميل.',{className:'g16note'});
  const close=el('button','إغلاق');close.type='button';close.onclick=()=>shade.remove();
  const status=el('p','جارٍ التحقق من وسيلة الدفع...', {className:'g16note'});
  const orderLabel=el('label','الطلب الموافق عليه');
  const orderSelect=el('select');orderSelect.setAttribute('aria-label','سياق الطلب الحالي');
  // The order is supplied by the button on its own employee order row.
  orderLabel.hidden=true;orderSelect.hidden=true;
  // Staff only uses the admin-approved card; never choose an account here.
  const approvedCardId=()=>verifiedCards.length===1?verifiedCards[0].id:null;
  const prepare=el('button','عرض رسالة الدفع');prepare.disabled=true;
  const copy=el('button','نسخ التعليمات');copy.disabled=true;
  const artwork=el('button','حفظ صورة البطاقة المعتمدة');artwork.disabled=true;
  const message=el('textarea');message.rows=10;message.readOnly=true;

  // The approved KINTO green/gold layout: one card and three contextual copy
  // actions for the employee, never a second customer checkout interface.
  const brand=el('div','KINTO',{className:'g16brand'});
  const trust=el('div','طلبك جاهز لاستكمال الدفع',{className:'g16trust'});
  const bankCard=el('div',null,{className:'g16bankcard'});bankCard.hidden=true;
  const bankTitle=el('div','',{className:'g16banktitle'});
  const bankNumber=el('div','',{className:'g16banknumber'});
  const bankHolder=el('div','',{className:'g16bankholder'});
  const bankPhoto=el('img');bankPhoto.alt='صورة البطاقة المعتمدة من الأدمن';bankPhoto.hidden=true;
  bankPhoto.style.cssText='max-width:100%;max-height:190px;object-fit:contain;border-radius:13px;display:block;margin:auto auto 14px';
  bankCard.append(bankPhoto,bankTitle,bankNumber,bankHolder);
  const facts=el('div',null,{className:'g16facts'});facts.hidden=true;
  const fields={};
  for(const [key,label] of [['recipient','اسم الحساب'],['account','رقم التحويل'],['amount','المبلغ المطلوب']]){
   const row=el('div',null,{className:'g16fact'}),content=el('div');
   const heading=el('div',label,{className:'g16factlabel'});
   const value=el('div','—',{className:'g16factvalue'});
   const button=el('button','نسخ');button.type='button';button.disabled=true;
   content.append(heading,value);row.append(content);facts.append(row);
   fields[key]={row,value,button};
  }
  const security=el('div',null,{className:'g16security'});
  const safetyTitle=el('strong','💚 تسوّق بثقة مع KINTO');
  const safetyBody=el('p','يرجى إتمام التحويل بعد مطابقة اسم ورقم الحساب. لن نطلب كلمة المرور أو الرقم السري أو رمز التحقق.');
  const safetyFinish=el('p','بعد التحويل أرسل إشعار العملية ليُراجع فريقنا وصول المبلغ ويؤكد تسديد الطلب.');
  security.append(safetyTitle,safetyBody,safetyFinish);
  const channelLabel=el('label','إرسال للعميل عبر');
  const channel=el('select');channel.setAttribute('aria-label','قناة إرسال تعليمات الدفع');
  for(const [value,label] of [['whatsapp','واتساب'],['internal_chat','الدردشة الداخلية']]){
   const option=el('option',label);option.value=value;channel.append(option);
  }
  const send=el('button','إرسال تعليمات الدفع للعميل');send.type='button';send.disabled=true;
  const controls=el('div',null,{className:'g16controls'});

  controls.append(prepare,copy,send,artwork);
  panel.append(brand,header,note,close,orderLabel,orderSelect,
   trust,bankCard,facts,security,channelLabel,channel,controls,message,status);shade.append(panel);document.body.append(shade);
  shade.addEventListener('click',e=>{if(e.target===shade)shade.remove()});
  let verifiedCards=[],last=null;
  const clear=()=>{last=null;message.value='';copy.disabled=true;artwork.disabled=true;send.disabled=true;bankPhoto.hidden=true;bankPhoto.removeAttribute('src');
   bankCard.hidden=true;facts.hidden=true;
   for(const entry of Object.values(fields)){entry.button.disabled=true;entry.value.textContent='—'}
  };
  async function readInvoiceTotal({orderId,orderCode,customerId,mode}){
   const sb=await ensureEmployeeSupabase();
   const lookup=()=>sb.from('orders').select('*').eq('id',orderId).maybeSingle();
   const {data:order,error}=await lookup();
   const matchesContext=row=>row?.id===orderId&&row.order_code===orderCode&&row.customer_id===customerId&&
    ['تمت الموافقة - بانتظار الدفع','تمت الموافقة'].includes(String(row.status||'').trim())&&
    modeFor(row.delivery_payment_type)===mode;
   if(error||!matchesContext(order))throw Error('APPROVED_INVOICE_UNAVAILABLE');
   const fields=Object.keys(order).sort();
   const snapshot=row=>JSON.stringify(fields.map(key=>row[key]));
   const original=snapshot(order);
   const invoiceOrder=structuredClone(order);

   // Capture the shared invoice output without opening a window or running its scripts.
   const markup=el('template');
   const invoiceWindow={document:{
    open(){markup.innerHTML=''},
    write(html){markup.innerHTML=html},
    close(){}
   }};
   const page=await root.KintoBundleV93?.printInvoice(invoiceOrder,{invoiceWindow});
   const latest=await lookup();
   if(latest.error||!matchesContext(latest.data)||!matchesContext(invoiceOrder)||
    snapshot(invoiceOrder)!==original||snapshot(latest.data)!==original)
    throw Error('APPROVED_INVOICE_CHANGED_DURING_PREPARATION');
   const row=markup.content.querySelector('main.invoice .totals .grand');
   if(!page||page._invoiceErrorV58||row?.querySelector('span')?.textContent.trim()!=='الإجمالي')
    throw Error('APPROVED_INVOICE_TOTAL_UNAVAILABLE');
   return row.querySelector('b')?.textContent;
  }
  async function approvedCardImageFile(result){
   // Refresh the admin-approved card catalogue immediately before image fetch;
   // signed image URLs are short-lived and must never be reused from an old preview.
   const sb=await ensureEmployeeSupabase();
   const latest=await root.KintoG16VerifiedManualCardsReadV1.list({
    invoke:sb.functions.invoke.bind(sb.functions),employeeSessionToken:employeeChatTokenV61()});
   const card=latest.find(c=>c.id===result.card?.id);
   if(!card||card.account_reference!==result.card?.account_reference||
    card.recipient_name!==result.card?.recipient_name||!card.image_available||
    typeof card.image_url!=='string'||!card.image_url.startsWith('https://'))throw Error('APPROVED_CARD_IMAGE_UNAVAILABLE');
   verifiedCards=latest;
   const response=await fetch(card.image_url,{credentials:'omit',cache:'no-store'});
   if(!response.ok)throw Error('CARD_IMAGE_FETCH_FAILED');
   const blob=await response.blob();
   if(!blob.type.startsWith('image/'))throw Error('CARD_IMAGE_INVALID');
   return new File([blob],'KINTO-bank-card.webp',{type:blob.type});
  }
  function populate(result){
   trust.textContent='تمت الموافقة على طلبك '+result.orderCode+' — تعليمات التسديد المعتمدة';
   const isCod=result.mode==='full_cod';
   bankCard.hidden=isCod;
   facts.hidden=false;
   fields.recipient.row.hidden=isCod;
   fields.account.row.hidden=isCod;
   if(!isCod){
    const selected=verifiedCards.find(c=>c.id===result.card.id);
    if(selected?.image_available&&typeof selected.image_url==='string'&&selected.image_url.startsWith('https://')){
     bankPhoto.src=selected.image_url;bankPhoto.hidden=false;
    }
    bankTitle.textContent=String(result.card.provider||'KINTO');
    bankNumber.textContent=result.card.account_reference;
    bankHolder.textContent=result.card.recipient_name;
    fields.recipient.value.textContent=result.card.recipient_name;
    fields.account.value.textContent=result.card.account_reference;
   }
   fields.amount.value.textContent=result.total;
   for(const [key,entry] of Object.entries(fields))entry.button.disabled=isCod&&key!=='amount';
  }

  const orders=currentOrders();
  for(const o of orders){
   const opt=el('option',String(o.order_code||o.id)+' — '+String(o.status));
   opt.value=String(o.id);orderSelect.append(opt);
  }
  orderSelect.value=String(selectedOrderId||'');
  function refresh(){
   clear();
   const order=orders.find(x=>String(x.id)===orderSelect.value);
   const mode=order?modeFor(order.delivery_payment_type):'';
   const isCod=mode==='full_cod';
   prepare.disabled=!order||(!isCod&&!approvedCardId());
   status.textContent=!order?'لا توجد طلبات موافق عليها في الصفحة الحالية.':isCod?
    'الدفع الكامل عند الباب — لا بطاقة مصرفية.':
    approvedCardId()?'البطاقة المعتمدة جاهزة.':verifiedCards.length>1?'حدد بطاقة معتمدة واحدة في الأدمن أولاً.':'لا توجد بطاقة معتمدة متاحة.';
  }
  orderSelect.addEventListener('change',refresh);
  prepare.addEventListener('click',async()=>{
   clear();prepare.disabled=true;
   try{
    const order=orders.find(x=>String(x.id)===orderSelect.value);
    if(!order)throw Error('ORDER_MISSING');
    const sb=await ensureEmployeeSupabase();
    const token=employeeChatTokenV61();
    const mode=modeFor(order.delivery_payment_type);
    const result=await root.KintoG16EmployeeInstructionsReadV1.prepare({
     invoke:sb.functions.invoke.bind(sb.functions),employeeSessionToken:token,
     orderId:String(order.id),mode,cardId:mode==='full_cod'?null:approvedCardId(),readInvoiceTotal
    });
    last=result;message.value=result.message;populate(result);copy.disabled=false;send.disabled=false;
    artwork.disabled=mode==='full_cod';
    status.textContent='تم تجهيز التعليمات. راجعها قبل النسخ أو الإرسال.';
   }catch(e){status.textContent='تعذر التجهيز: '+String(e.message||e)}
   finally{refreshButtons()}
  });
  function refreshButtons(){prepare.disabled=!orders.some(x=>String(x.id)===orderSelect.value)||(!approvedCardId()&&modeFor(orders.find(x=>String(x.id)===orderSelect.value)?.delivery_payment_type)!=='full_cod')}
  async function currentConfirmed(){
   const prepared=last;
   if(!prepared)throw Error('NO_PREPARED_INSTRUCTIONS');
   const order=orders.find(x=>String(x.id)===orderSelect.value);
   if(!order||String(order.id)!==prepared.orderId)throw Error('ORDER_MISSING');
   const sb=await ensureEmployeeSupabase();
   const fresh=await root.KintoG16EmployeeInstructionsReadV1.prepare({
    invoke:sb.functions.invoke.bind(sb.functions),
    employeeSessionToken:employeeChatTokenV61(),orderId:String(order.id),
    mode:modeFor(order.delivery_payment_type),
    cardId:prepared.mode==='full_cod'?null:approvedCardId(),readInvoiceTotal
   });
   const identity=x=>JSON.stringify({orderId:x.orderId,orderCode:x.orderCode,customerId:x.customerId,mode:x.mode,
    total:x.total,
    cardId:x.card?.id,recipient:x.card?.recipient_name,
    account:x.card?.account_reference,label:x.card?.label,
    bank:x.card?.provider,verifiedAt:x.card?.destination_verified_at,
    message:x.message});
   if(prepared!==last)throw Error('INSTRUCTIONS_STALE_PREPARE_AGAIN');
   if(identity(fresh)!==identity(prepared)){
    clear();throw Error('INSTRUCTIONS_STALE_PREPARE_AGAIN');
   }
   return fresh;
  }
  send.addEventListener('click',async()=>{
   if(!last)return;
   send.disabled=true;
   try{
    const fresh=await currentConfirmed();
    const order=orders.find(o=>String(o.id)===fresh.orderId&&o.customer_id===fresh.customerId);
    if(!order)throw Error('APPROVED_ORDER_CUSTOMER_UNAVAILABLE');
    if(!root.confirm('تأكيد إرسال تعليمات التسديد للعميل '+fresh.orderCode+'؟'))return;
    if(channel.value==='whatsapp'){
     const phone=String(order._customer_phone||order.customer_phone||'').replace(/[^0-9]/g,'');
     if(phone.length<10||phone.length>15)throw Error('CUSTOMER_PHONE_UNAVAILABLE');
     const file=fresh.mode==='full_cod'?null:await approvedCardImageFile(fresh);
     if(file&&typeof navigator.share==='function'&&typeof navigator.canShare==='function'&&navigator.canShare({files:[file]})){
      await navigator.share({title:'تعليمات الدفع من KINTO',text:fresh.message,files:[file]});
      status.textContent='تم فتح مشاركة واتساب/النظام مع صورة البطاقة والنص؛ الموظف يؤكد الإرسال بنفسه. لم نؤكد التسديد.';
     }else{
      const url='https://wa.me/'+phone+'?text='+encodeURIComponent(fresh.message);
      root.location.assign(url);
      status.textContent=file?'جهازك لا يدعم مشاركة الصورة مباشرة؛ فُتحت مسودة النص فقط ولم تُرفق الصورة.':'تم فتح مسودة واتساب؛ لم نؤكد تسديد الطلب.';
     }
    }else if(channel.value==='internal_chat'){
     const sb=await ensureEmployeeSupabase();
     let fileUrl=null;
     if(fresh.mode!=='full_cod'){
      const file=await approvedCardImageFile(fresh);
      fileUrl=await root.KintoAttachmentAccessV1.upload(sb,file,'chat',String(fresh.customerId));
      if(!fileUrl)throw Error('CARD_IMAGE_UPLOAD_FAILED');
     }
     const {data,error}=await sb.rpc('employee_chat_send_v61',{
      p_session_token:employeeChatTokenV61(),
      p_customer_id:fresh.customerId,p_message:fresh.message,p_file_url:fileUrl
     });
     if(error||!data)throw Error('CHAT_SEND_FAILED');
     status.textContent='تم إرسال التعليمات وصورة البطاقة المعتمدة في الدردشة الداخلية؛ تأكيد التسديد يبقى يدوياً.';
    }else throw Error('CHANNEL_INVALID');
   }catch(e){status.textContent='تعذر إرسال التعليمات: '+String(e.message||e)}
   finally{send.disabled=!last}
  });
  copy.addEventListener('click',async()=>{
   if(!last)return;
   try{
    const fresh=await currentConfirmed();
    await root.KintoG16EmployeeInstructionsReadV1.copy(fresh,navigator.clipboard);
    status.textContent='تم النسخ فقط. الصق النص في المحادثة الداخلية أو واتساب بعد مراجعته.';
   }catch(e){status.textContent='تعذر النسخ: '+String(e.message||e)}
  });

  for(const [key,entry] of Object.entries(fields)){
   entry.button.addEventListener('click',async()=>{
    if(!last)return;
    try{
     const fresh=await currentConfirmed();
     const copied=key==='amount'?fresh.total:
      key==='recipient'?fresh.card?.recipient_name:fresh.card?.account_reference;
     if(typeof copied!=='string'||!copied||typeof navigator.clipboard?.writeText!=='function')
      throw Error('COPY_UNAVAILABLE');
     await navigator.clipboard.writeText(copied);
     status.textContent='تم نسخ '+({recipient:'اسم الحساب',account:'رقم التحويل',amount:'المبلغ'}[key])+' فقط. لم نرسل شيئاً إلى العميل.';
    }catch(e){status.textContent='تعذر النسخ: '+String(e.message||e)}
   });
  }
  artwork.addEventListener('click',async()=>{
   if(!last?.card)return;
   try{
    const fresh=await currentConfirmed();
    const file=await approvedCardImageFile(fresh);
    const local=URL.createObjectURL(file);
    try{const a=el('a');a.download=file.name;a.href=local;
     document.body.append(a);a.click();a.remove();
    }finally{URL.revokeObjectURL(local)}
    status.textContent='تم حفظ صورة البطاقة الأصلية المعتمدة من الأدمن. أرفقها يدوياً في واتساب إذا لم يدعم جهازك مشاركة الملفات.';
   }catch(e){status.textContent='تعذر حفظ صورة البطاقة: '+String(e.message||e)}
  });
  try{
   const sb=await ensureEmployeeSupabase();
   const token=employeeChatTokenV61();
   verifiedCards=await root.KintoG16VerifiedManualCardsReadV1.list({
    invoke:sb.functions.invoke.bind(sb.functions),employeeSessionToken:token});
   refresh();
  }catch(e){status.textContent='قراءة البطاقات غير متاحة: '+String(e.message||e);
   refreshButtons()}
 }
 function attachRowButtons(){
  const orders=currentOrders();
  if(!orders.length)return;
  for(const row of document.querySelectorAll('tr')){
   const status=row.querySelector('[id^="status-"]');if(!status)continue;
   const encoded=status.id.slice(7);let orderId='';try{orderId=decodeURIComponent(encoded)}catch{continue}
   if(!orders.some(o=>String(o.id)===orderId))continue;
   const actions=row.cells?.[6];if(!actions||actions.querySelector('[data-g16-order-id]'))continue;
   const button=el('button','تعليمات التحويل',{className:'btn btn-dark'});
   button.type='button';button.dataset.g16OrderId=orderId;
   button.style.cssText='margin:5px 2px;background:#0a2f23;color:#f4d684;border:1px solid #c9aa55';
   button.addEventListener('click',()=>open(orderId));actions.append(' ',button);
  }
 }
 function init(){
  addCss();attachRowButtons();
  const observer=new MutationObserver(()=>attachRowButtons());
  observer.observe(document.body,{childList:true,subtree:true});
  root.addEventListener('focus',attachRowButtons);
 }
 const begin=()=>scripts().then(init).catch(()=>{});
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',begin,{once:true});
 else begin();
})(typeof window!=='undefined'?window:null);
