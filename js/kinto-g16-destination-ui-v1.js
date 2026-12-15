/* Optional G16 account and admin add-on. The existing application owns authentication. */
(()=>{
 'use strict';
 const role=document.currentScript?.dataset.role;
 const warning='اعتمد بيانات التحويل داخل KINTO حصراً. لا تحوّل إلى أي حساب يُرسل إليك عبر واتساب أو الدردشة، حتى لو أرسله أحد موظفينا.';
 const steps=[
  'راجع المبلغ المستحق في فاتورتك.',
  'انسخ رقم التحويل وطابق الرقم واسم المستفيد.',
  'حوّل المبلغ عبر تطبيقك المصرفي.',
  'أرسل إشعار التحويل إلى الموظف المختص.',
  'انتظر تأكيد الفريق وصول المبلغ. إرسال الإشعار وحده لا يؤكد التسديد.'
 ];
 function element(tag,text){
  const node=document.createElement(tag);
  if(text!==undefined)node.textContent=text;
  return node;
 }
 function button(label,action){
  const node=element('button',label);node.type='button';node.onclick=action;return node;
 }
 function fieldLabel(text,control){
  const label=element('label',text);label.append(control);return label;
 }
 function session(){
  if(role==='customer'&&typeof staffCustomerReadOnlyV151!=='undefined'&&staffCustomerReadOnlyV151)return null;
  return role==='admin'?window.KintoAdminSessionV147?.read?.()?.token:
   window.KintoCustomerSessionV150?.read?.()?.token;
 }
 async function client(){
  return role==='admin'?window.ensureCustomerSupabase():ensureCustomerPortalSupabase();
 }
 async function invoke(action,input={}){
  const token=session();
  if(!token)throw Error('SESSION_REQUIRED');
  const sb=await client();
  const {data,error}=await sb.functions.invoke('kinto-transfer-destination-v1',{body:{action,session_token:token,...input}});
  if(error){
   let code;
   try{code=(await error.context?.json()).error}catch{}
   throw Error(code||'UNAVAILABLE');
  }
  if(data?.ok!==true)throw Error(data?.error||'UNAVAILABLE');
  return data;
 }
 const messages={
  OTP_INVALID:'رمز الحماية غير صحيح.',CHALLENGE_INVALID:'انتهت صلاحية الرمز. اطلب رمزًا جديدًا.',
  OTP_RATE_LIMIT:'بلغت حد طلب الرموز. حاول لاحقًا.',CARD_CHANGED:'تغيّرت البطاقة. راجعها واطلب رمزًا جديدًا.',
  DESTINATION_CHANGED:'تغيّرت بيانات التحويل. أغلق التعليمات وافتحها من جديد.',
  FEATURE_DISABLED:'تعليمات التحويل غير متاحة حاليًا.'
 };
 function message(error){return messages[error.message]||'تعذّر الحصول على بيانات التحويل المعتمدة حاليًا.'}
 function logoSetting(value){
  if(Array.isArray(value))return logoSetting(value[0]);
  if(typeof value==='string'){try{return logoSetting(JSON.parse(value))}catch{return ''}}
  return value?.value!=null?logoSetting(value.value):value?.brand_logo_url||'';
 }
 async function officialLogo(node,signal){
  try{
   const sb=await client();
   const {data,error}=await sb.rpc('get_site_settings');
   if(error||signal.aborted)return;
   const setting=logoSetting(data);
   if(typeof setting!=='string'||!setting.trim())return;
   const url=new URL(setting,location.href);
   if(url.protocol!=='https:'&&url.origin!==location.origin)return;
   const image=element('img');image.alt='شعار KINTO الرسمي';image.src=url.href;
   image.className='g16-destination-logo';node.prepend(image);
  }catch{}
 }
 function mountCustomer(){
  const address=document.querySelector('#kintoCustomerDrawer [data-group="account"] > button[data-nav-key="#userAddress"]');
  if(!address||document.getElementById('g16CustomerInstructions'))return;
  // Delegated staff views use a separate session and must not display the action.
  if(!session())return;
  const modal=element('dialog');modal.className='g16-destination-dialog';modal.dir='rtl';
  modal.setAttribute('aria-label','تعليمات التحويل');
  let lifetime,startedOutside=false;
  function outside(event){
   if(event.target!==modal)return false;
   const rect=modal.getBoundingClientRect();
   return event.clientX<rect.left||event.clientX>=rect.right||
    event.clientY<rect.top||event.clientY>=rect.bottom;
  }
  modal.addEventListener('pointerdown',event=>{startedOutside=outside(event)});
  modal.addEventListener('click',event=>{
   if(startedOutside&&outside(event))modal.close();
   startedOutside=false;
  });
  modal.addEventListener('close',()=>{lifetime?.abort();modal.replaceChildren()});
  const open=button('تعليمات التحويل',async()=>{
   const token=session();
   if(!token||modal.open)return;
   lifetime=new AbortController();
   const signal=lifetime.signal;
   const content=element('section'), status=element('p','جارٍ التحقق من بيانات التحويل…');
   status.setAttribute('role','status');
   const header=element('header'),title=element('div');
   title.append(element('h2','بيانات التحويل البنكي المعتمدة'));
   header.append(title,button('إغلاق',()=>modal.close()));
   modal.append(header,content);
   content.append(status);
   modal.showModal();
   try{
    const {destination}=await invoke('customer_read');
    if(signal.aborted||session()!==token)return;
    if(!destination||!/^data:image\/webp;base64,[A-Za-z0-9+/]+=*$/.test(destination.image))throw Error('UNAVAILABLE');
    status.textContent='';
    title.append(element('small','✓ حساب معتمد من إدارة KINTO'));
    const banner=element('aside');banner.className='g16-destination-warning';
    banner.append(element('strong','حماية أموالك مسؤوليتنا'),element('span',warning));
    const details=element('div'),fields=element('div'),figure=element('figure');
    details.className='g16-bank-details';
    const photo=element('img');photo.className='g16-destination-photo';photo.alt='صورة بطاقة التحويل المعتمدة';photo.src=destination.image;
    const hint=element('span','تكبير الصورة');
    const zoom=button('',()=>{
     const expanded=details.classList.toggle('g16-expanded');
     zoom.setAttribute('aria-expanded',String(expanded));
     hint.textContent=expanded?'تصغير الصورة':'تكبير الصورة';
     zoom.scrollIntoView({block:'nearest'});
    });
    zoom.setAttribute('aria-expanded','false');zoom.append(photo,hint);figure.append(zoom);
    const caption=[destination.provider,destination.card_type].filter(v=>typeof v==='string'&&v.trim()).join(' · ');
    if(caption)figure.append(element('figcaption',caption));
    details.append(figure,fields);
    content.append(banner,details);
    for(const [label,value] of [['الاسم',destination.recipient_name],['رقم التحويل',destination.account_reference]]){
     const row=element('div');row.className='g16-destination-value';
     const input=element('textarea');input.rows=2;input.value=value;input.readOnly=true;input.dir='auto';
     const original='نسخ '+label;
     let timer;
     function resetCopy(){
      clearTimeout(timer);
      copy.classList.remove('g16-copied');
      copy.textContent=original;
     }
     const copy=button(original,async()=>{
      if(signal.aborted||session()!==token)return;
      resetCopy();
      try{
       await navigator.clipboard.writeText(value);
       if(signal.aborted)return;
       clearTimeout(timer);
       copy.classList.add('g16-copied');
       copy.textContent='تم النسخ';status.textContent='';
       timer=setTimeout(resetCopy,3000);
      }catch{
       if(signal.aborted)return;
       resetCopy();input.select();status.textContent='حدد النص وانسخه يدويًا.';
      }
     });
     copy.setAttribute('aria-live','polite');
     signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
     row.append(fieldLabel(label,input),copy);
     fields.append(row);
    }
    const guide=element('details'),list=element('ol');
    for(const step of steps)list.append(element('li',step));
    guide.append(element('summary','كيف أكمل عملية التحويل؟'),list);
    const delivery=element('p','أجرة التوصيل الداخلي تُدفع عند الاستلام، حسب الأجور المتعارف عليها.');
    const safety=element('footer','لن يطلب منك أي موظف في KINTO كلمة المرور أو الرقم السري للبطاقة أو رمز التحقق (OTP) أو رمز الأمان (CVV).');
    content.append(guide,delivery,safety);
    void officialLogo(header,signal);
   }catch(error){if(!signal.aborted)status.textContent=message(error)}
  });
  open.id='g16CustomerInstructions';
  open.className='kinto-drawer-item kinto-drawer-item--profile g16-destination-menu-half';
  const icon=element('i');icon.className='fa-solid fa-credit-card';icon.setAttribute('aria-hidden','true');
  open.replaceChildren(icon,element('span','تعليمات التحويل'));
  address.classList.remove('kinto-drawer-item--wide');
  address.classList.add('g16-destination-menu-half');
  address.after(open);document.body.append(modal);
 }

 function mountAdmin(){
  const root=document.getElementById('g16PaymentMethods');
  if(!root||document.getElementById('g16DestinationAdmin'))return;
  const section=element('section');section.id='g16DestinationAdmin';section.dir='rtl';
  const cards=element('div'),status=element('p');status.setAttribute('role','status');
  let busy=false;
  async function run(action){
   if(busy)return;
   busy=true;
   try{await action()}catch(error){status.textContent=message(error)}
   finally{busy=false}
  }
  async function list(){
   cards.replaceChildren();
   const {cards:rows}=await invoke('admin_list');
   status.textContent=rows.length?'اختر بطاقة معتمدة للعرض في حساب العميل.':'لا توجد بطاقات تحويل موثقة ومفعّلة.';
   for(const card of rows){
    const row=element('article'),code=element('input'),check=element('input');
    code.inputMode='numeric';code.autocomplete='one-time-code';code.maxLength=6;
    check.type='checkbox';
    row.append(element('strong',card.label+' — '+card.recipient_name+' — '+card.account_reference));
    row.append(element('p',card.active?'الوجهة النشطة':card.image_ready?'صورة محفوظة':'الصورة مطلوبة قبل الاعتماد'));
    row.append(button('إضافة أو تغيير صورة البطاقة',()=>{
     void run(async()=>{await window.KintoG16AdminCardImagePanelV1.open(card);
      status.textContent='بعد حفظ الصورة، حدّث القائمة ثم اعتمد الوجهة.'});
    }));
    if(card.image_ready){
     const confirmation=element('div');confirmation.hidden=true;
     let challenge;
     confirmation.append(fieldLabel('رمز الحماية',code),button('تأكيد اعتماد الوجهة',()=>run(async()=>{
      await invoke('admin_activate',{challenge_id:challenge,code:code.value.trim()});
      await list();status.textContent='تم اعتماد الوجهة وتسجيل العملية.';
     })));
     row.append(fieldLabel('أؤكد أن الصورة خالية من CVV والرقم السري وتاريخ الانتهاء.',check),
      button('طلب رمز اعتماد الوجهة',()=>run(async()=>{
       confirmation.hidden=true;challenge=undefined;code.value='';
       if(!check.checked){status.textContent='أكد خلو الصورة من البيانات الحساسة أولًا.';return}
       const data=await invoke('admin_issue',{method_id:card.id,image_attested:true});
       challenge=data.challenge_id;confirmation.hidden=false;
       status.textContent='أرسل رمز الاعتماد إلى البريد الأمني.';
      })),confirmation);
    }
    cards.append(row);
   }
  }
  section.append(element('h4','وجهة التحويل المعتمدة للعملاء'),
   button('عرض بطاقات التحويل وتحديثها',()=>run(list)),status,cards);
  root.append(section);
 }
 function start(){
  if(role==='customer')mountCustomer();
  if(role==='admin'){
   mountAdmin();
   const observer=new MutationObserver(mountAdmin);
   observer.observe(document.body,{childList:true,subtree:true});
  }
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
