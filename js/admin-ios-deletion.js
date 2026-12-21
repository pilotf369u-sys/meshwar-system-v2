(()=>{
 const box=document.querySelector('#iosDeletionQueue');
 if(!box)return;
 const count=box.querySelector('b'),status=box.querySelector('p'),list=box.querySelector('section');
 const token=()=>window.KintoAdminSessionV147?.read()?.token;
 let seq=0,owner='';
 const clear=()=>{seq++;owner='';count.textContent='';status.textContent='';list.replaceChildren()};
 const format=v=>new Date(v).toLocaleString('ar-IQ',{timeZone:'Asia/Baghdad'});
 const node=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n};
 async function load(){
  const t=token();
  if(!t||owner!==t)clear();
  if(!t)return;
  owner=t;
  const request=++seq;
  status.textContent='جارٍ تحميل الطلبات…';
  try{
   const client=await window.ensureCustomerSupabase();
   const {data,error}=await client.rpc('kinto_ios_admin_deletion_queue_v1',{p_admin_session_token:t});
   if(request!==seq)return;
   if(token()!==t||/session|expired/i.test(error?.message||''))return clear();
   if(error||!data?.ok||!Array.isArray(data.items))throw Error();
   count.textContent=String(data.items.length);
   const cards=data.items.map(item=>{
    const card=node('article','');
    card.style.cssText='border:1px solid #be9044;padding:12px;border-radius:12px;margin:10px 0;overflow-wrap:anywhere';
    card.append(node('strong','طلب رقم '+item.request_id+' · '+(item.code||'بانتظار إبلاغ العميل')),
      node('p','تاريخ الطلب '+format(item.requested_at)+' · المهلة حتى '+format(item.due)+' بتوقيت بغداد'));
    if(Date.parse(item.due)<Date.now())card.append(node('strong','تجاوز مهلة ٧ أيام'));
    const b=node('button',item.present?'البحث عن العميل':'تأكيد إتمام الحذف وإبلاغ العميل');
    b.type='button';
    if(item.present){
     card.append(node('p','تحقق من الهوية والطلبات والحقوق المالية. راجع البيانات والصور المرتبطة واحذف ما لا يلزم الاحتفاظ به قانوناً قبل إبلاغ العميل.'));
     if(item.reviews||item.deals)card.append(node('p','الحذف يشمل التقييمات وصورها. وجود سجل عرض يوقف الحذف للمراجعة. الارتباطات الحالية '+(item.reviews?'تقييمات ':'')+(item.deals?'عروض':'')));
     b.disabled=!item.code;
     b.onclick=()=>{
      if(token()!==t)return clear();
      const search=document.getElementById('customerSearchInput');
      document.getElementById('customerFilterSelect').value='all';
      search.value=item.code;window.resetCustomerPageAndLoad();search.focus();
     };
    }else{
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
 box.querySelector('button').onclick=load;
 box.addEventListener('toggle',()=>{if(box.open)load()});
 document.addEventListener('click',e=>{
   if(e.target.closest('[data-admin-section="customers"]'))setTimeout(load,0);
   if(e.target.closest('[onclick*="logout" i]'))clear();
 },true);
 window.addEventListener('pagehide',clear);
 window.addEventListener('storage',()=>{if(token()!==owner)clear()});
})();

// Paths are supplied only by the admin RPC for committed removals.
window.retryCustomerMedia=async function(client,session){
 const pending=async()=>{
  if(!session||window.KintoAdminSessionV147.read()?.token!==session)throw Error();
  const {data,error}=await client.rpc('admin_customer_media_retry_v1',{p_admin_session_token:session});
  if(error||!data?.ok||!Array.isArray(data.paths))throw Error();
  return data.paths;
 };
 const paths=await pending();
 if(!paths.length)return true;
 if(paths.some(path=>!/^reviews\/[a-f0-9-]{36}\/[a-f0-9-]{36}\.(jpg|png|webp)$/.test(path)))return false;
 for(let i=0;i<paths.length;i+=50){
  if(window.KintoAdminSessionV147.read()?.token!==session)return false;
  const {error}=await client.storage.from('product-review-images').remove(paths.slice(i,i+50));
  if(error)return false;
 }
 return !(await pending()).length;
};
document.getElementById('retryCustomerMediaBtn')?.addEventListener('click',async e=>{
 const button=e.currentTarget;
 button.disabled=true;
 try{
  const session=window.KintoAdminSessionV147.read()?.token;
  if(!await window.retryCustomerMedia(await window.ensureCustomerSupabase(),session))throw Error();
  alert('لا توجد صور تقييمات معلّقة للحسابات المحذوفة.');
 }catch{alert('تعذر تأكيد إزالة الصور. أعد المحاولة قبل إغلاق الطلب.')}
 finally{button.disabled=false}
});
