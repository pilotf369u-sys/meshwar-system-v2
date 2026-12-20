(()=>{
 if(['admin','employee'].includes(new URLSearchParams(location.search).get('viewedBy')))return;
 const token=()=>window.KintoCustomerSessionV150?.read()?.token;
 const url='https://hsmmbloouskqdnptiiad.supabase.co/rest/v1/rpc/customer_price_watch_v1';
 async function request(session,action,id){
  const res=await fetch(url,{method:'POST',headers:{apikey:'sb_publishable_6_IDhNRdtxboDuCfBeAulQ_RRrBqpFH','Content-Type':'application/json'},
   body:JSON.stringify({p_session_token:session,p_action:action,p_product_id:id})});
  if(!res.ok)throw Error('price watch');
  return res.json();
 }
 const money=n=>Number(n).toLocaleString('en-US')+' د.ع';
 const style='display:block;background:#093d34;color:#ffe497;border:1px solid #b69950;border-radius:12px;padding:10px;margin:8px 0;font-family:inherit;font-weight:600;font-size:14px;line-height:1.5;cursor:pointer';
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
    const state=await request(session,action,id);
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
 let seq=0;
 function clear(){
  seq++;
  document.querySelectorAll('.kinto-watch,.kinto-watch-inbox').forEach(el=>el.remove());
 }
 async function inbox(){
  if(!list||document.hidden)return;
  const session=token(),version=++seq;
  if(!session)return clear();
  try{
   const rows=await request(session,'inbox');
   if(version!==seq||session!==token()||!Array.isArray(rows))return;
   document.querySelectorAll('.kinto-watch-inbox').forEach(el=>el.remove());
   if(!rows.length)return;
   const section=document.createElement('section');
   section.className='kinto-watch-inbox';
   section.textContent='🔔 تخفيضات تتابعها';
   for(const row of rows){
    const link=document.createElement('a');
    link.style.cssText=style;
    link.href='store.html?'+new URLSearchParams({storeId:row.store_id,productId:row.id});
    const reduced=row.reduced??row.price;
    const current=Number(row.price)===Number(reduced)?'':
     (Number(row.price)>=Number(row.baseline)?' · انتهى التخفيض':'')+' · السعر الآن '+money(row.price);
    link.textContent=row.store_name+' · '+row.product_name+' — نزل من '+money(row.baseline)+' إلى '+money(reduced)+current+' · عرض المنتج';
    section.append(link);
   }
   list.before(section);
   const stamp=rows[0].alerted_at;
   try{if(stamp&&sessionStorage.getItem('kinto-price-seen')===stamp)return}catch{}
   const notice=document.createElement('button');
   notice.type='button';notice.className='kinto-watch-inbox';notice.style.cssText=style;
   notice.textContent='🔔 تنبيهات أسعار المنتجات ('+rows.length+') · عرض';
   notice.onclick=()=>{
    const tab=document.querySelector('[data-tab="notifications"]');
    if(!tab)return;
    tab.click();
    try{sessionStorage.setItem('kinto-price-seen',stamp)}catch{}
    notice.remove();
   };
   const orders=document.querySelector('#activeOrders');
   if(orders&&!list.closest('.tab-panel.active'))orders.before(notice);
  }catch{}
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
