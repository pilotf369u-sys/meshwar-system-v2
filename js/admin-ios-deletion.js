(()=>{
 const box=document.querySelector('#iosDeletionQueue');
 if(!box)return;
 const count=box.querySelector('b'),status=box.querySelector('p'),list=box.querySelector('section');
 const token=()=>window.KintoAdminSessionV147?.read()?.token;
 const menu=document.querySelector('[data-admin-section="customers"]');
 const badge=document.createElement('span'),alertBox=document.createElement('div');
 menu?.append(badge);
 alertBox.setAttribute('role','status');alertBox.hidden=true;
 alertBox.style.cssText='position:fixed;bottom:20px;left:16px;max-width:calc(100vw - 32px);z-index:9999;background:#103f32;color:white;padding:8px 12px;border:1px solid #efd185;border-radius:14px;box-shadow:0 4px 18px #0003;direction:rtl';
 const show=document.createElement('button'),dismiss=document.createElement('button');
 for(const b of [show,dismiss]){
  b.type='button';b.style.cssText='color:#ffdf96;background:transparent;border:none;min-height:44px;min-width:44px;font-weight:bold;cursor:pointer';
  alertBox.append(b)
 }
 dismiss.textContent='×';dismiss.setAttribute('aria-label','إغلاق التنبيه');
 dismiss.onclick=()=>alertBox.hidden=true;
 show.onclick=()=>{
  if(!owner||token()!==owner)return clear();
  alertBox.hidden=true;menu?.click();box.open=true;box.scrollIntoView({block:'center'});
 };
 document.body.append(alertBox);
 let seq=0,owner='',previous='',inFlight=false,known=new Set();
 function updateNotice(items){
  const pending=items.filter(x=>x.present);
  const fresh=pending.filter(x=>!known.has(x.request_id));
  known=new Set(pending.map(x=>x.request_id));
  badge.textContent=items.length?' · طلبات الحذف ('+items.length+')':'';
  if(!pending.length||box.open&&box.getClientRects().length)alertBox.hidden=true;
  else if(fresh.length){show.textContent='طلبات حذف الحسابات ('+pending.length+') · عرض';alertBox.hidden=false}
  if(!alertBox.hidden)show.textContent='طلبات حذف الحسابات ('+pending.length+') · عرض';
 }
 const clear=()=>{seq++;owner='';previous='';known.clear();badge.textContent='';alertBox.hidden=true;count.textContent='';status.textContent='';list.replaceChildren()};
 const format=v=>new Date(v).toLocaleString('ar-IQ',{timeZone:'Asia/Baghdad'});
 const node=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n};
 let busy=false;
 const reasons={
 OPEN_ORDER:'يوجد طلب غير مكتمل. انتظر التسليم أو الإلغاء.',
 FINANCIAL_REVIEW:'راجع المدفوعات وتسويات المتجر قبل الحذف.',
 SHIPPING_REVIEW:'راجع مرفقات الشحن والطلبات العالمية والقديمة.',
 ATTACHMENT_REVIEW:'تحقق من ملكية مرفقات المحادثة قبل الحذف.',
 UPLOAD_PENDING:'يوجد رفع قيد التنفيذ. أعد المحاولة لاحقاً.',
 MEDIA_REVIEW:'تحقق من صور التقييمات المشتركة.',
 REQUEST_REQUIRED:'لا يوجد طلب حذف معلّق لهذا العميل.',
 ACCOUNT_NOT_FOUND:'الحساب غير موجود. حدّث القائمة.'
 };
 async function media(client,t){
  if(!t||token()!==t)return false;
  const {data,error}=await client.rpc('admin_customer_media_retry_v1',{p_admin_session_token:t});
  if(error||!data?.ok||!Array.isArray(data.paths)||token()!==t)return false;
  if(!data.chat_pending&&!data.paths.length)return true;
  const res=await client.functions.invoke('kinto-removal-media-v1',{body:{token:t}});
  return !res.error&&res.data?.ok===true;
 }
 async function remove(item,client,t){
  if(busy||!t||token()!==t)return;
  busy=true;
  let deleted=false;
  try{
   for(const confirm of [false,true]){
    if(token()!==t)return clear();
    const {data,error}=await client.rpc('admin_remove_customer_v1',{p_admin_session_token:t,p_customer:item.customer_id,p_confirm:confirm});
    if(token()!==t)return clear();
    if(error)throw Error();
    if(!data?.ok)return alert(reasons[data?.error]||'تعذر الحذف. راجع الطلب.');
    if(!confirm&&(!data.preview||!window.confirm('حذف نهائي للعميل '+(item.code||item.customer_id)+' ضمن الطلب '+item.request_id+'؟\nستُحذف الرسائل ('+data.messages+') والتقييمات ('+data.reviews+') وتنتهي المكافآت. تبقى سجلات المبيعات. لا يمكن التراجع.')))return;
   }
   deleted=true;
   const done=await media(client,t);
   if(token()!==t)return clear();
   if(typeof window.loadCustomers==='function')await window.loadCustomers();
   alert(done?'تم حذف الحساب. راجع البيانات المتبقية ثم أبلغ العميل ووثّق الإبلاغ.':'حُذف الحساب. أعد محاولة تنظيف المرفقات قبل الإبلاغ.');
  }catch{alert(deleted?'حُذف الحساب. تحقّق من المرفقات قبل الإبلاغ.':'تعذر التحقق من النتيجة. حدّث القائمة قبل المحاولة مجدداً.')}
  finally{busy=false;if(token()===t)await load();else clear()}
 }
 async function load(quiet=false){
  const t=token();
  if(!t||owner!==t)clear();
  if(!t)return;
  owner=t;
  const request=++seq;
  if(quiet!==true)status.textContent='جارٍ تحميل الطلبات…';
  try{
   const client=await window.ensureCustomerSupabase();
   const {data,error}=await client.rpc('kinto_ios_admin_deletion_queue_v1',{p_admin_session_token:t});
   if(request!==seq)return;
   if(token()!==t||/session|expired/i.test(error?.message||''))return clear();
   if(error||!data?.ok||!Array.isArray(data.items))throw Error();
   updateNotice(data.items);
   const signature=JSON.stringify(data.items.map(x=>[x.request_id,x.present,x.reviews,x.deals,Date.parse(x.due)<Date.now()]));
   if(quiet===true&&previous===signature)return;
   previous=signature;
   count.textContent=String(data.items.length);
   const cards=data.items.map(item=>{
    const card=node('article','');
    card.style.cssText='border:1px solid #be9044;padding:12px;border-radius:12px;margin:10px 0;overflow-wrap:anywhere';
    card.append(node('strong','طلب رقم '+item.request_id+' · '+(item.code||'بانتظار إبلاغ العميل')),
      node('p','تاريخ الطلب '+format(item.requested_at)+' · المهلة حتى '+format(item.due)+' بتوقيت بغداد'));
    if(Date.parse(item.due)<Date.now())card.append(node('strong','تجاوز مهلة ٧ أيام'));
    const b=node('button',item.present?'حذف الحساب نهائياً':'تأكيد إتمام الحذف وإبلاغ العميل');
    b.type='button';b.style.minHeight='44px';
    if(item.present){
     card.append(node('p','تحقق من هوية صاحب الطلب. يتأجل الحذف للطلبات المفتوحة. تنتهي المكافآت والقسائم غير المستخدمة عند الحذف.'));
     b.disabled=!item.customer_id;
     b.onclick=()=>remove(item,client,t);
    }else{
     const retry=node('button','تحقق من تنظيف المرفقات');
     retry.type='button';retry.style.minHeight='44px';
     retry.onclick=async()=>{
      retry.disabled=true;
      try{if(await media(client,t)){b.disabled=false;retry.textContent='تم التحقق من المرفقات';return}}catch{}
      retry.disabled=false;status.textContent='تعذر إكمال تنظيف المرفقات. أعد المحاولة قبل الإبلاغ.';
     };
     b.disabled=true;
     card.append(retry);
     card.append(node('p','بعد التحقق من إزالة البيانات والصور غير المطلوب حفظها، أبلغ العميل يدوياً على الرقم المسجّل '+(item.phone||'غير متاح')+'. الزر يوثّق الإبلاغ فقط.'));
     b.onclick=async()=>{
      if(token()!==t)return clear();
      if(!confirm('هل تحققت من اكتمال حذف البيانات وأبلغت العميل فعلاً؟ سيُمسح رقم الاتصال من سجل الطلب.'))return;
      b.disabled=true;
      try{
       const result=await client.rpc('kinto_ios_finish_manual_notice_v1',{p_admin_session_token:t,p_request_id:item.request_id,p_confirmed:true});
       if(result.error||!result.data?.ok)throw Error();
       card.remove();await load();
      }catch{status.textContent='تعذر توثيق الإبلاغ. حدّث القائمة وتحقق مجدداً.';b.disabled=false}
     };
    }
    card.append(b);return card;
   });
   list.replaceChildren(...cards);
   status.textContent=cards.length?'تُراجع الطلبات يدوياً خلال ٧ أيام. بعد حذف الحساب حدّث القائمة لإتمام الإبلاغ.':'لا توجد طلبات معلقة.';
  }catch{if(request===seq)status.textContent='تعذر تحديث طلبات الحذف. أعد المحاولة.'}
 }
 // The list action only opens the verified request queue.
 window.deleteCustomer=()=>{box.open=true;box.scrollIntoView({block:'start'});load()};
 async function poll(){
  if(document.hidden||inFlight||busy||!token())return;
  inFlight=true;try{await load(true)}finally{inFlight=false}
 }
 window.setInterval(poll,60000);
 document.addEventListener('visibilitychange',poll);
 window.addEventListener('pageshow',poll);
 setTimeout(poll,1500);
 box.querySelector('button').onclick=()=>load();
 box.addEventListener('toggle',()=>{if(box.open)load()});
 document.addEventListener('click',e=>{
   if(e.target.closest('[data-admin-section="customers"]'))setTimeout(load,0);
   if(e.target.closest('[onclick*="logout" i]'))clear();
 },true);
 window.addEventListener('pagehide',clear);
 window.addEventListener('storage',()=>{if(token()!==owner)clear()});
})();
