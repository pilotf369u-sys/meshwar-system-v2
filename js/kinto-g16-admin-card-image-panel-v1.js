/* KINTO G16: additive card-photo control for EXISTING admin G16 methods.
 * Only a verified admin can upload (email OTP); private WebP <=200KB.
 * Never changes bank fields, payment mode, order, invoice or stock.
 */
(function(root){
 'use strict';
 let busy=false,photo=null,challengeId='',method=null,localUrl='',container=null;
 const id=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
 function el(name,label){const n=document.createElement(name);if(label!=null)n.textContent=label;return n}
 const active=()=>String(root.KintoAdminSessionV147?.read?.()?.token||'');
 async function api(){
  if(!root.KintoG16CardApiV1||!root.KintoCardImagePrepareV1)
   throw Error('IMAGE_TOOLS_NOT_LOADED');
  const sb=await root.ensureCustomerSupabase();
  return root.KintoG16CardApiV1.create(sb.functions.invoke.bind(sb.functions));
 }
 function report(msg,error=false){const box=container?.querySelector('#g16ImageNotice');if(box){
  box.textContent=msg;box.style.color=error?'#ffb6a1':'#e6d598';
 }}
 function resetPreview(){
  if(localUrl){URL.revokeObjectURL(localUrl);localUrl=''}
  photo=null;
  const view=container?.querySelector('#g16ImagePreview');if(view)view.replaceChildren();
  const code=container?.querySelector('#g16ImageCode');if(code)code.value='';
  challengeId='';
 }
 async function storedImage(){
  try{
   const result=await(await api()).adminImage(active(),method.id);
   const src=String(result.signed_url||'');
   const u=new URL(src);
   if(u.protocol!=='https:'||!u.hostname.endsWith('.supabase.co')||
     !u.pathname.includes('/storage/v1/object/sign/'))throw Error('IMAGE_LINK_INVALID');
   const img=el('img');img.src=src;img.alt='الصورة المصرفية المحفوظة لهذه البطاقة';
   img.style.cssText='max-width:100%;max-height:220px;object-fit:contain;border-radius:12px';
   container.querySelector('#g16ImageCurrent').replaceChildren(img);
  }catch{container?.querySelector('#g16ImageCurrent')?.replaceChildren(el('small','لا توجد صورة محفوظة لهذه البطاقة حتى الآن.'))}
 }
 async function open(card){
  if(!card||!id.test(String(card.id))||card.method_type!=='manual'||
   card.is_enabled!==true||!card.destination_verified_at)return;
  if(busy)return;
  resetPreview();method=card;
  if(container)container.remove();
  container=el('section');container.id='g16ImageCardPanel';container.dir='rtl';
  container.style.cssText='margin:12px 0;padding:15px;border:1px solid #cfb86b;background:#0c372b;color:#fff;border-radius:15px;max-width:680px';
  const title=el('h4','صورة بطاقة التحويل — '+String(card.label||''));title.style.color='#f0d78b';
  const help=el('p','اختر صورة وجه البطاقة فقط، من دون الرقم السري أو CVV أو تاريخ الانتهاء. تُضغط محلياً إلى WebP بحد أقصى 200 كيلوبايت. رفع الصورة يتطلب رمز البريد الأمني.');
  const current=el('div');current.id='g16ImageCurrent';
  const input=el('input');input.type='file';input.accept='image/jpeg,image/png,image/webp';input.setAttribute('aria-label','اختر صورة البطاقة');
  const preview=el('div');preview.id='g16ImagePreview';
  const request=el('button','حفظ الصورة — طلب رمز الحماية');request.type='button';request.disabled=true;
  const otp=el('input');otp.id='g16ImageCode';otp.placeholder='رمز الحماية من البريد (6 أرقام)';otp.inputMode='numeric';otp.maxLength=6;otp.autocomplete='off';otp.hidden=true;
  const confirm=el('button','تأكيد وحفظ صورة البطاقة');confirm.type='button';confirm.hidden=true;
  const cancel=el('button','إغلاق');cancel.type='button';cancel.onclick=()=>{resetPreview();container.remove();container=null};
  const state=el('p');state.id='g16ImageNotice';state.setAttribute('role','status');
  for(const b of [request,confirm,cancel])b.style.cssText='margin:6px;padding:9px 13px;border:0;border-radius:9px;background:#edd07d;color:#183b2c;cursor:pointer';
  input.style.cssText='display:block;margin:12px 0';
  otp.style.cssText='max-width:230px;padding:8px;margin:8px 0';
  container.append(title,help,current,input,preview,request,otp,confirm,cancel,state);
  const list=document.getElementById('g16List');list?.parentNode?.insertBefore(container,list);
  function setBusy(value){
   busy=value;input.disabled=value;cancel.disabled=value;
  }
  input.addEventListener('change',async()=>{
   resetPreview();request.disabled=true;otp.hidden=true;confirm.hidden=true;
   if(!input.files?.[0])return;
   setBusy(true);
   try{
    report('جارٍ ضغط الصورة داخل المتصفح...');
    photo=await root.KintoCardImagePrepareV1.prepare(input.files[0],root);
    localUrl=URL.createObjectURL(photo);
    const img=el('img');img.src=localUrl;img.alt='معاينة الصورة قبل حفظها';
    img.style.cssText='max-width:100%;max-height:200px;object-fit:contain;border-radius:12px';
    preview.replaceChildren(img);
    request.disabled=false;
    report('جاهزة: '+Math.ceil(photo.size/1024)+' KB — لم تُرفع بعد.');
   }catch(e){report('تعذر تجهيز الصورة: '+String(e.message||e),true)}
   finally{setBusy(false)}
  });
  request.onclick=async()=>{
   if(busy||!photo)return;setBusy(true);request.disabled=true;
   try{
    const result=await(await api()).adminRequestOtp(active(),method.id,false);
    challengeId=String(result.challenge_id||'');
    otp.hidden=false;confirm.hidden=false;
    report('تم طلب رمز البريد الأمني. أدخله ثم اضغط تأكيد وحفظ.');
   }catch(e){report('تعذر طلب الرمز: '+String(e.message||e),true)}
   finally{setBusy(false);request.disabled=false}
  };
  confirm.onclick=async()=>{
   if(busy||!photo||!challengeId||!/^[0-9]{6}$/.test(otp.value.trim())){
    report('أدخل رمز الحماية الصحيح من 6 أرقام.',true);return;
   }
   setBusy(true);confirm.disabled=true;request.disabled=true;
   try{
    await(await api()).adminCommitImage(active(),method.id,challengeId,otp.value.trim(),photo);
    report('تم حفظ صورة البطاقة في التخزين الخاص بنجاح.');
    resetPreview();request.disabled=true;input.value='';otp.hidden=true;confirm.hidden=true;
    await storedImage();
   }catch(e){report('تعذر حفظ الصورة: '+String(e.message||e),true)}
   finally{setBusy(false);confirm.disabled=false;request.disabled=!photo}
  };
  setBusy(true);
  try{await storedImage()}finally{setBusy(false)}
 }
 root.KintoG16AdminCardImagePanelV1=Object.freeze({open});
})(typeof window!=='undefined'?window:null);
