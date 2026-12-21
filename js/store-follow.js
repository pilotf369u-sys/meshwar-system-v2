(()=>{
 const params=new URLSearchParams(location.search);
 if(['admin','employee'].includes(params.get('viewedBy')))return;
 const session=()=>window.KintoCustomerSessionV150?.read()?.token;
 async function rpc(token,action,id,seen){
  const response=await fetch('https://hsmmbloouskqdnptiiad.supabase.co/rest/v1/rpc/customer_store_follow_v1',{
   method:'POST',priority:action==='status'||action==='inbox'?'low':'auto',keepalive:action==='seen',headers:{apikey:'sb_publishable_6_IDhNRdtxboDuCfBeAulQ_RRrBqpFH','Content-Type':'application/json'},
   body:JSON.stringify({p_session_token:token,p_action:action,p_store_id:id,p_seen:seen})
  });
  if(!response.ok)throw Error('follow');
  const data=await response.json();
  if(!data||session()!==token)throw Error('stale');
  return data;
 }
 const style=document.createElement('style');
 style.textContent=`
 .kf-action,.kf-link{font-weight:600;font-family:inherit;font-size:14px;line-height:1.5;cursor:pointer;border:1px solid #c9a452;border-radius:12px;padding:9px 13px;min-height:44px;background:#093d34;color:#ffe497}
 .kf-action[aria-pressed=true]{background:#f5d579;color:#11372e}
 .kf-detail{margin:8px 0}.kf-detail small{display:block;margin-top:4px}
 #kintoFollowPanel .kf-link{display:block;margin:10px 0;text-decoration:none;overflow-wrap:anywhere}
 #kintoFollowPanel .kf-link strong{display:block;color:white}
 #kintoFollowPanel .kf-link[data-new=true]{border-inline-start:5px solid #ffd15d}`;
 document.head.append(style);
 let active;
 // Short-lived, in-memory preference reads only. Never reuse inventory or pricing.
 const preferences=new Map();
 let account;
 function invalidate(){preferences.clear();account=null}
 window.addEventListener('pagehide',invalidate);
 window.addEventListener('storage',invalidate);
 function preference(user,action,id){
  if(user!==account){invalidate();account=user}
  const hit=preferences.get(id);
  if(action==='status'&&hit&&hit.expires>Date.now())return hit.result;
  const entry={expires:Date.now()+30000};
  entry.result=rpc(user,action,id).then(value=>{
   if(!value&&preferences.get(id)===entry)preferences.delete(id);
   return value;
  },error=>{
   if(preferences.get(id)===entry)preferences.delete(id);
   throw error;
  });
  if(preferences.size>=32)preferences.delete(preferences.keys().next().value);
  preferences.set(id,entry);
  return entry.result;
 }
 const header=document.getElementById('storeFollow'),id=params.get('storeId');
 const message=document.getElementById('storeFollowStatus');
 let headerToken;
 function followLabel(button){
  button.innerHTML='＋ متابعة<span class="kf-long"> المتجر</span>';
 }
 function paint(wrap,data){
  const button=wrap.querySelector('button'),on=data.following;
  button.setAttribute('aria-pressed',String(on));
  button.textContent=wrap===header?(on?'✓ متابَع':'＋ متابعة المتجر'):(on?'✓ تتابع المتجر · إلغاء المتابعة':'＋ متابعة المتجر');
  if(wrap===header&&!on)followLabel(button);
  button.title=on?'إلغاء متابعة المتجر':'متابعة المتجر';
  button.setAttribute('aria-label',button.title);
  if(wrap!==header)wrap.querySelector('small').textContent=on?'تابع جديد '+data.store_name+' في إشعاراتك':'يصلك إشعار داخل حسابك عند إضافة منتجات جديدة';
  wrap.hidden=false;
 }
 async function update(token,action,source){
  if(!token||session()!==token){mount();return}
  const controls=[header,active].filter(w=>w?.isConnected);
  controls.forEach(w=>w.querySelector('button').disabled=true);
  if(message)message.textContent='';
  try{
   const data=await preference(token,action,id);
   if(session()!==token||account!==token)return;
   for(const w of controls)if(w.isConnected)paint(w,data);
  }catch{
   if(session()!==token)return;
   if(action==='status'){
    if(source===header){header.hidden=false;header.firstChild.textContent='إعادة المحاولة'}
    else source.remove();
   }else (source===header?message:source.querySelector('small')).textContent='تعذر تأكيد التغيير. حاول مجدداً.';
  }finally{controls.forEach(w=>{if(w.firstChild)w.firstChild.disabled=false})}
 }
 function attach(wrap,token){
  const b=document.createElement('button');b.type='button';b.className='kf-action';
  b.onclick=()=>update(token,!b.hasAttribute('aria-pressed')?'status':b.getAttribute('aria-pressed')==='true'?'disable':'enable',wrap);
  wrap.append(b);
 }
 function mount(){
  if(!header||!id)return;
  const token=session();
  if(token===headerToken&&header.firstChild)return;
  headerToken=token;header.replaceChildren();header.hidden=true;message.textContent='';
  active?.remove();
  if(!token){
   const b=document.createElement('button');b.type='button';b.className='kf-action';followLabel(b);b.setAttribute('aria-label','متابعة المتجر');
   b.onclick=()=>{location.href='login.html'};header.append(b);header.hidden=false;return;
  }
  attach(header,token);update(token,'status',header);
 }
 if(header){
  mount();window.addEventListener('pageshow',mount);
  window.addEventListener('storage',mount);
  window.addEventListener('pagehide',()=>{header.replaceChildren();header.hidden=true});
 }
 document.addEventListener('kinto:detail-open',e=>{
  active?.remove();
  const token=session(),price=e.target.querySelector('.kinto-product-price');
  if(!id||!token||!price)return;
  const wrap=document.createElement('div'),note=document.createElement('small');
  active=wrap;wrap.className='kf-detail';wrap.hidden=true;attach(wrap,token);
  note.setAttribute('role','status');wrap.append(note);price.after(wrap);
  update(token,'status',wrap);
 });
 function start(){
 const panel=document.getElementById('kintoFollowPanel');
 let seq=0,owner,pending,signature;
 function reset(){
  seq++;owner=null;pending=null;signature=null;active?.remove();
  if(panel){panel.replaceChildren();panel.dataset.unread='0'}
 }
 async function load(){
  if(!panel||document.hidden)return;
  const token=session();
  if(owner!==token)reset();
  if(!token)return;
  if(pending===token)return;
  owner=pending=token;
  const version=++seq;
  try{
   const rows=await rpc(token,'inbox');
   if(version!==seq||!Array.isArray(rows))return;
   const next=JSON.stringify(rows);
   if(signature===next)return;
   const fragment=document.createDocumentFragment();
   if(!rows.length)fragment.append('لم تتابع أي متجر بعد. افتح منتجاً واضغط «متابعة المتجر».');
   for(const row of rows){
    const link=document.createElement('a'),name=document.createElement('strong');
    link.className='kf-link';link.dataset.new=String(row.qty>0);
    link.href='store.html?'+new URLSearchParams({storeId:row.store_id});
    name.textContent=row.store_name;
    link.append(name,row.qty?'وصل جديد · عدد المنتجات '+row.qty+' · أحدثها '+row.newest:'لا توجد منتجات جديدة · عرض المتجر');
    if(row.qty)link.addEventListener('click',()=>rpc(token,'seen',row.store_id,row.latest).catch(()=>{}));
    fragment.append(link);
   }
   panel.replaceChildren(fragment);signature=next;
   panel.dataset.unread=String(rows.filter(r=>r.qty>0).length);
  }catch{
   if(version===seq&&!panel.querySelector('a'))panel.textContent='تعذر تحميل المتاجر. سنعيد المحاولة تلقائياً.';
  }finally{if(version===seq)pending=null}
 }
 window.addEventListener('storage',e=>{if(!e.key||/customer|loggedInUser/i.test(e.key)){reset();load()}});
 if(panel){
  load();
  window.addEventListener('pagehide',reset);
  window.addEventListener('pageshow',e=>{if(e.persisted)load()});
  document.addEventListener('visibilitychange',load);
  document.getElementById('kintoFollowTab')?.addEventListener('click',load);
  setInterval(load,60000);
 }
 }
 if(document.readyState==='loading'||(document.getElementById('notifications')&&!document.getElementById('kintoFollowPanel')))document.addEventListener('DOMContentLoaded',start,{once:true});
 else start();
})();
