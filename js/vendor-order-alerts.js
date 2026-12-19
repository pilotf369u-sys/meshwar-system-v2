(()=>{
 'use strict';
 let audio, nextTone=0, store, seen=new Set(), muted=false;
 const el=id=>document.getElementById(id);
 const waiting=new Map();
 const keyOf=o=>String(o._v95OrderId||o.id);
 function pending(o){
   const status=String(o.status||'').replace(/[\u200e\u200f\u061c]/g,'').trim().replace(/\s+/g,' ');
   // Paid store segments can retain the original payment label until the merchant acts.
   if(/^(بانتظار التسديد|بانتظار الدفع|تم التسديد|تم الدفع)$/.test(status)){
     return Boolean(o._v95SegmentId&&o.confirmed_at)||o._v94Paid===true;
   }
   return /^(?:ب?انتظار (?:الموافقة|موافقة التاجر|موافقة المتجر|رد الموظف|رد التاجر)|طلب جديد|جديد|pending(?:[ _-]approval)?)$/i.test(status);
 }
 let queued=false;
 function scheduleTick(){
   if(queued)return;
   queued=true;
   queueMicrotask(()=>{queued=false;tick()});
 }
 const preference=key=>'kinto.vendor.'+store+'.'+key;
 function save(key,value){try{localStorage.setItem(preference(key),value)}catch{}}
 function read(key){try{return localStorage.getItem(preference(key))}catch{return null}}
 window.showWaitingOrders=()=>{
   const input=el('vendorOrderSmartSearch');
   if(input){input.value='';input.dispatchEvent(new Event('input',{bubbles:true}))}
   window.setVendorTab('orders');window.setVendorOrderFilter('pending');
   el('vendorSound').scrollIntoView({block:'center'});
 };
 document.addEventListener('change',e=>{
   if(e.target.id==='orderTone')save('tone',e.target.value);
   if(e.target.id==='repeatTone')save('repeat',String(e.target.checked));
 });
 const toggle=()=>document.getElementById('vendorSound');
 function update(){
   const button=toggle();
   if(!button)return;
   const on=!muted&&audio?.state==='running';
   button.textContent=on?'🔔 صوت الطلبات مفعّل':'🔕 تفعيل صوت الطلبات';
   button.setAttribute('aria-pressed',String(on));
 }
 async function unlock(force=false){
   if((muted&&!force)||audio?.state==='running')return;
   try{
     if(!audio){
       audio=new (window.AudioContext||window.webkitAudioContext)();
       audio.onstatechange=()=>{update();if(audio?.state==='running')scheduleTick()};
     }
     await audio.resume();
   }catch{ if(!audio)toggle().textContent='الصوت غير مدعوم';return }
   update();
 }
 function ring(strong=false,test=false){
   if((muted&&!test)||audio?.state!=='running')return;
   const start=Math.max(audio.currentTime,nextTone);
   const toneName=el('orderTone').value;
   const loud=toneName==='loud';
   const notes=loud?[[0,880],[0.21,1175],[0.42,880]]:toneName==='soft'?[[0,440],[0.16,554]]:[[0,659],[0.16,880]];
   const peak=loud?(strong?0.55:0.42):(strong?0.26:0.16);
   nextTone=start+(loud?0.9:0.65);
   for(const [offset,hz] of notes){
     const at=start+offset, tone=audio.createOscillator(), volume=audio.createGain();
     tone.frequency.value=hz;
     volume.gain.setValueAtTime(0,at);
     volume.gain.linearRampToValueAtTime(peak,at+0.015);
     volume.gain.exponentialRampToValueAtTime(0.0001,at+0.35);
     tone.connect(volume).connect(audio.destination);
     tone.start(at);tone.stop(at+0.36);
   }
 }
 document.addEventListener('click',async event=>{
   if(event.target.closest('#laterAlerts')){
     el('alertWelcome').hidden=true;
     try{sessionStorage.setItem(preference('later'),'1')}catch{}
     return;
   }
   if(event.target.closest('#startAlerts')){
     el('alertWelcome').hidden=true;
     save('welcome','done');save('mute','false');muted=false;
     el('alertOptions').open=true;
     const ready=unlock(true);
     window.KintoDeviceAlerts?.enable();
     await ready;ring(false,true);return;
   }
   if(event.target.closest('#testTone')){await unlock(true);ring(false,true);return}
   if(!event.target.closest('#vendorSound'))return unlock();
   muted=Boolean(!muted&&audio?.state==='running');save('mute',String(muted));
   if(muted){await audio.close();audio=null;nextTone=0}
   else{await unlock();ring()}
   update();
 });
 function tick(){
   if(!store||el('dashboardView').classList.contains('hidden'))return;
   const now=Date.now(),due=[];
   const enabled=el('repeatTone').checked&&!muted;
   for(const item of waiting.values()){
     const minutes=Math.max(0,Math.floor((now-item.start)/60000));
     const elapsed=now-item.arrived;
     const level=elapsed>=180000?2:elapsed>=60000?1:0;
     if(level>item.level){
       if(!enabled)item.level=level;
       else due.push({item,level});
     }
     const badge=el('wait-'+item.id);
     if(badge){
       badge.dataset.age=minutes>=10?'10':minutes>=5?'5':'0';
       const label=minutes?'بانتظار الموافقة · '+minutes+' د':'بانتظار الموافقة · الآن';
       if(badge.textContent!==label)badge.textContent=label;
     }
   }
   if(!due.length)return;
   if(audio?.state!=='running'){
     if(audio?.state==='suspended'&&!document.hidden)audio.resume().catch(()=>{});
     return;
   }
   ring(due.some(entry=>entry.level===2));
   for(const {item,level} of due)item.level=level;
 }
 setInterval(tick,5000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)scheduleTick()});
 window.addEventListener('pageshow',scheduleTick);
 window.vendorOrderSnapshot=(id,rows)=>{
   const initial=store!==id;
   if(initial){
     store=id;seen.clear();waiting.clear();
     muted=read('mute')==='true';
     let later=false;
     try{later=sessionStorage.getItem(preference('later'))==='1'}catch{}
     el('alertWelcome').hidden=muted||later||read('welcome')==='done';
     const selected=read('tone');
     el('orderTone').value=['soft','loud'].includes(selected)?selected:'bell';
     el('repeatTone').checked=read('repeat')!=='false';
     update();
   }
   const current=new Set();
   let newest=null,newestTime=-1;
   for(const row of rows){
     const key=keyOf(row);
     if(!seen.has(key)&&!initial){ring();window.KintoDeviceAlerts?.notify(key)}
     seen.add(key);
     if(!pending(row))continue;
     const confirmed=Date.parse(row.confirmed_at||row.created_at)||0;
     if(row.order_code&&confirmed>newestTime){newestTime=confirmed;newest=row.order_code}
     current.add(key);
     if(!waiting.has(key)){
       const now=Date.now();
       const start=Math.min(now,Date.parse(row.confirmed_at||row.created_at)||now);
       const arrived=initial?start:now;
       const age=now-arrived;
       waiting.set(key,{id:row.id,start,arrived,level:age>=180000?2:age>=60000?1:0});
     }else waiting.get(key).id=row.id;
   }
   for(const key of waiting.keys())if(!current.has(key))waiting.delete(key);
   const bar=el('waitingOrders');
   bar.hidden=!waiting.size;
   const name=window.MeshwarVendorRuntime.getStore()?.store_name?.trim();
   bar.textContent=(name?'KINTO | '+name:'KINTO')+' · بانتظار الموافقة ('+waiting.size+')'+(newest?' · الأحدث \u2066'+newest+'\u2069':'')+' — عرض الطلبات';
   scheduleTick();
   window.KintoDeviceAlerts?.snapshot(id,rows);
 };
 window.vendorOrderContact=(order,all,esc,isDeliveredOrder)=>{
   const status=String(order.status||'').trim();
   let stage='';
   if(all&&!isDeliveredOrder(status)&&!/رفض|مرفوض|مرتجع|إرجاع|ارجاع|ملغي|ملغى|cancel|return|reject/i.test(status)){
     stage=/تم الشحن|مخزن محلي|مندوب|توزيع داخلي|قيد التوصيل|shipped|in_transit|out_for_delivery/i.test(status)?'shipped':'pending';
   }
   const age=pending(order)?`<span class="wait-age" id="wait-${esc(order.id)}">بانتظار الموافقة</span>`:'';
   if(age)scheduleTick();
   return `${age}<button type="button" class="vendor-whatsapp" data-stage="${stage}" data-contact="${esc(order.id)}">واتساب</button>`;
 };
 document.addEventListener('click',event=>{
   const button=event.target.closest('[data-contact].vendor-whatsapp');
   if(!button)return;
   event.stopPropagation();
   const runtime=window.MeshwarVendorRuntime;
   const row=runtime.getOrders().find(o=>String(o.id)===button.dataset.contact);
   if(!row)return;
   const merchant=runtime.getStore();
   if(!merchant?.id)return;
   const dialog=el('merchantContact');
   el('contactStore').textContent=merchant.store_name||'KINTO';
   el('contactOrder').textContent=row.order_code||String(row.id).slice(0,8);
   el('contactPhone').textContent=String(merchant.phone||'').trim()||'غير متوفر';
   const proceed=el('openCustomerChat');
   dialog.onclose=()=>{proceed.onclick=null;el('contactPhone').textContent=''};
   proceed.onclick=()=>{
     dialog.close();
     if(!button.isConnected||runtime.getStore()?.id!==merchant.id||!runtime.getOrders().includes(row)){
       runtime.showNotice('تغيّرت بيانات الطلب، يرجى إعادة فتح المحادثة.',true);return;
     }
     openChat(runtime,row,button);
   };
   dialog.showModal();
 },true);
 async function openChat(runtime,row,button){
   const tab=window.open('about:blank','_blank');
   if(!tab)return runtime.showNotice('اسمح بفتح نافذة واتساب ثم أعد المحاولة.',true);
   tab.opener=null;
   button.disabled=true;
   try{
     const {normalizeOrderDetails}=runtime.labelHelpers;
     const d=normalizeOrderDetails(row.details);
     let c=row._v95SegmentId?await window.KintoVendorLabelCustomer(row):normalizeOrderDetails(d.customer_snapshot||d.customer);
     if(!row._v95SegmentId&&!c.phone&&!c.customer_phone&&!d.phone&&!d.customer_phone){
       c=await window.KintoBundleV93?.hydrateCustomer?.(row)||c;
     }
     if(!button.isConnected||!runtime.getOrders().includes(row)){tab.close();return}
     const number=window.KintoCustomerPhone.whatsapp(c.phone||c.customer_phone||d.customer_phone||d.phone||row.customer_phone,c.country||c.country_name||d.country||d.customer_country);
     if(!number){tab.close();runtime.showNotice('رقم الزبون غير متاح أو غير صالح لواتساب.',true);return}
     tab.location.replace('https://wa.me/'+number);
   }catch{tab.close();runtime.showNotice('تعذّر فتح واتساب. تحقق من جلسة المتجر وأعد المحاولة.',true)}
   finally{button.disabled=false}
 }
})();
