(()=>{
 if(['admin','employee'].includes(new URLSearchParams(location.search).get('viewedBy')))return;
 const token=()=>window.KintoCustomerSessionV150?.read()?.token;
 const url='https://hsmmbloouskqdnptiiad.supabase.co/rest/v1/rpc/customer_price_watch_v1';
 async function request(session,action,id,seen=[]){
  const feed=action==="inbox";
  const res=await fetch(feed?url.replace('customer_price_watch_v1','price_notice_inbox_v1'):url,{method:'POST',priority:action==='status'||action==='inbox'?'low':'auto',keepalive:seen.length>0,headers:{apikey:'sb_publishable_6_IDhNRdtxboDuCfBeAulQ_RRrBqpFH','Content-Type':'application/json'},
   body:JSON.stringify(feed?{p_session_token:session,p_seen:seen}:{p_session_token:session,p_action:action,p_product_id:id})});
  if(!res.ok)throw Error('price watch');
  return res.json();
 }
 const money=n=>Number(n).toLocaleString('en-US')+' د.ع';
 const style='display:block;background:#093d34;color:#ffe497;border:1px solid #b69950;border-radius:12px;padding:10px;margin:8px 0;font-family:inherit;font-weight:600;font-size:14px;line-height:1.5;cursor:pointer';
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
  entry.result=request(user,action,id).then(value=>{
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
 document.addEventListener('kinto:detail-open',event=>{
  const modal=event.target,id=event.detail.id,session=token();
  modal.querySelector('.kinto-watch')?.remove();
  const price=modal.querySelector('.kinto-product-price');
  if(!session||!price||!id)return;
  const box=document.createElement('div'),btn=document.createElement('button'),note=document.createElement('small');
  box.className='kinto-watch';
  btn.type='button';btn.style.cssText=style+';font-family:inherit;font-size:14px;min-height:44px';
  note.setAttribute('role','status');
  box.append(btn,note);box.hidden=true;price.after(box);
  let action='status';
  async function update(){
   if(token()!==session)return box.remove();
   btn.disabled=true;
   try{
    const state=await preference(session,action,id);
    if(!box.isConnected||token()!==session||!state)return box.remove();
    action=state.enabled?'disable':'enable';
    btn.textContent=state.enabled?'🔔 التنبيه مفعّل · إلغاء':'🔔 نبّهني عند التخفيض';
    note.textContent=state.enabled?'تنبيه واحد في حسابك إذا نزل السعر عن '+money(state.baseline):'يصلك التنبيه داخل حسابك في KINTO';
    box.hidden=false;
   }catch{
    if(action==='status')return box.remove();
    note.textContent='تعذر تأكيد التغيير. حاول مجدداً.';
   }finally{btn.disabled=false}
  }
  btn.onclick=update;
  update();
 });
 const list=document.querySelector('#notificationsContainer');
 let seq=0,pending,signature,latest=[],owner='';
 const panel=()=>document.getElementById('kintoPricePanel');
 function count(){
  const n=latest.filter(r=>r.unread).length;
  if(panel()){
   panel().dataset.total=String(latest.length);
   panel().dataset.unread=String(n);
  }
  if(!n)document.querySelector('button.kinto-watch-inbox')?.remove();
 }
 async function markOne(row,tag){
  const session=token();
  if(!session||session!==owner||!row.unread||row.pending)return;
  row.pending=true;
  try{
   const result=await request(session,'inbox',null,[{id:row.id,alerted_at:row.alerted_at}]);
   if(!result?.ok||session!==token()||session!==owner)return;
   for(const item of latest)if(item.id===row.id&&item.alerted_at===row.alerted_at)item.unread=false;
   signature=null;tag.remove();
   count();
  }catch{}finally{row.pending=false}
 }
 document.addEventListener('kinto:notice-ready',()=>{
  const section=document.querySelector('section.kinto-watch-inbox');
  if(section)panel().replaceChildren(section);
  count();
 });
 function clear(){
  seq++;pending=null;signature=null;latest=[];owner="";count();
  document.querySelectorAll('.kinto-watch,.kinto-watch-inbox').forEach(el=>el.remove());
 }
 async function inbox(){
  if(!list||document.hidden)return;
  const session=token();
  if(owner&&owner!==session)clear();
  if(!session)return clear();
  if(pending===session)return;
  pending=session;
  const version=++seq;
  try{
   const rows=await request(session,'inbox');
   if(version!==seq||session!==token()||!Array.isArray(rows))return;
   const next=JSON.stringify(rows);
   if(signature===next&&panel())return;
   signature=next;
   document.querySelectorAll('.kinto-watch-inbox').forEach(el=>el.remove());
   latest=rows;owner=session;count();
   const area=panel();
   if(!rows.length){if(area)area.textContent='لا توجد تخفيضات تتابعها حالياً.';return}
   const section=document.createElement('section');
   section.className='kinto-watch-inbox';
   if(!area)section.textContent='🔔 تخفيضات تتابعها';
   for(const row of rows){
    const link=document.createElement('a');
    link.style.cssText=style;
    link.href='store.html?'+new URLSearchParams({storeId:row.store_id,productId:row.id});
    const reduced=row.reduced??row.price;
    const current=Number(row.price)===Number(reduced)?'':
     (Number(row.price)>=Number(row.baseline)?' · انتهى التخفيض':'')+' · السعر الآن '+money(row.price);
    link.textContent=row.store_name+' · '+row.product_name+' — نزل من '+money(row.baseline)+' إلى '+money(reduced)+current+' · عرض المنتج';
    if(row.unread){
     const tag=document.createElement('strong');
     tag.textContent='جديد';
     tag.style.cssText='display:inline-block;background:#b52238;color:white;border-radius:12px;padding:1px 8px;margin-inline-end:6px';
     link.prepend(tag);
     link.addEventListener('click',()=>markOne(row,tag));
    }
    section.append(link);
   }
   if(area)area.replaceChildren(section);else list.before(section);

   const unread=rows.filter(row=>row.unread).length;
   if(!unread)return;
   const notice=document.createElement('button');
   notice.type='button';notice.className='kinto-watch-inbox';notice.style.cssText=style;
   notice.textContent='🔔 تنبيهات أسعار المنتجات ('+unread+') · عرض';
   notice.onclick=()=>{
    const tab=document.querySelector('[data-tab="notifications"]');
    if(!tab)return;
    tab.click();
    document.getElementById('kintoPriceTab')?.click();
    notice.remove();
   };
   const orders=document.querySelector('#activeOrders');
   if(orders&&!list.closest('.tab-panel.active'))orders.before(notice);
  }catch{
   if(version===seq&&panel()&&!latest.length)panel().textContent='تعذر تحميل التخفيضات. سنعيد المحاولة تلقائياً.';
  }finally{if(version===seq)pending=null}
 }
 window.addEventListener('storage',e=>{if(!e.key||/customer|loggedInUser/i.test(e.key)){clear();inbox()}});
 if(list){
  inbox();
  window.addEventListener('pagehide',clear);
  window.addEventListener('pageshow',e=>{if(e.persisted)inbox()});
  document.addEventListener('visibilitychange',inbox);
  document.querySelector('[data-tab="notifications"]')?.addEventListener('click',inbox);
  setInterval(inbox,30000);
 }
})();
