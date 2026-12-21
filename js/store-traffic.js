(()=>{
 const box=document.getElementById('storeTraffic');
 if(!box)return;
 const labels={today:'اليوم',yesterday:'أمس',week:'آخر ٧ أيام',month:'آخر ٣٠ يوم'};
 const start='2026-12-21';
 box.insertAdjacentHTML('beforeend',`
 <style>
 #storeTraffic .periods,#storeTraffic .totals{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px;margin:10px 0}
 #storeTraffic button,#storeTraffic article{border:1px solid #bb943e88;border-radius:12px;padding:9px 4px;min-height:44px;text-align:center;font-size:13px}
 #storeTraffic button[aria-pressed=true]{background:#f3cf70;color:#142c26;font-weight:bold}
 #storeTraffic strong{display:block;font-size:20px;direction:ltr}
 #storeTraffic p{font-size:13px;margin:7px 0}
 @media(max-width:650px){#storeTraffic .periods,#storeTraffic .totals{grid-template-columns:repeat(2,minmax(0,1fr))}}
 </style>
 <div class="periods"></div>
 <div class="totals"><article>إجمالي الزيارات<strong>—</strong></article><article>زوار مختلفون تقريباً<strong>—</strong></article><article>من الإعلانات<strong>—</strong></article><article>تغيّر الزيارات<strong>—</strong></article></div>
 <p class="compare"></p><p role="status"></p><button type="button" class="reload">تحديث الأعداد</button>
 <p>بتوقيت بغداد. كل دخول جديد يُحسب زيارة، وتحديث الصفحة لا يضيف زيارة. نعدّ المتصفح مرة واحدة في الفترة، وقد يستخدم الشخص أكثر من جهاز.</p>
 <p class="history"></p><p>نسبة التحوّل غير متاحة حالياً لعدم وجود ربط موثوق بين الزائر والمشتري.</p>`);
 const el=s=>box.querySelector(s),status=el('[role=status]'),buttons=el('.periods');
 let key='today',report,seq=0,loading=false,owner='',expiry;
 const fmt=n=>n.toLocaleString('en-US');
 function render(){
   for(const b of buttons.children)b.setAttribute('aria-pressed',String(b.value===key));
   const x=report?.periods[key];
   if(!x)return;
   const change=x.previous?((x.total-x.previous)*100/x.previous):null;
   const values=[fmt(x.total),report.day===start&&key==='yesterday'?'—':fmt(x.unique),fmt(x.ads),
     change===null?'—':(change>0?'+':'')+change.toFixed(1)+'%'];
   box.querySelectorAll('strong').forEach((e,i)=>e.textContent=values[i]);
   const prior={today:'أمس',yesterday:'أول أمس',week:'الأيام السبعة السابقة',month:'الثلاثين يوماً السابقة'};
   el('.compare').textContent='زيارات '+prior[key]+' · '+fmt(x.previous)+(key==='yesterday'?'':' · تشمل الفترة اليوم حتى الآن')+(change===null?' · لا توجد زيارات سابقة لحساب النسبة':'');
   el('.history').textContent=report.day<'2027-02-20'?'بدأ عدّ المتصفحات المختلفة في ٢١ ديسمبر ٢٠٢٦. الزيارات الأقدم كانت تجمع دخولات نفس التبويب خلال اليوم.':'';
 }
 for(const [value,label] of Object.entries(labels)){
   const b=document.createElement('button');b.type='button';b.value=value;b.textContent=label;
   b.onclick=()=>{key=value;render()};buttons.append(b);
 }
 function session(){
   try{
     const s=JSON.parse(sessionStorage.getItem('meshwar_vendor_session_v95')),id=window.MeshwarVendorRuntime?.getStore()?.id;
     if(s?.token&&id&&(!s.expiresAt||Date.parse(s.expiresAt)>Date.now()))return {...s,id};
   }catch{}
   return {};
 }
 function clear(){
   clearTimeout(expiry);seq++;loading=false;owner='';report=null;
   box.querySelectorAll('strong').forEach(e=>e.textContent='—');
   el('.compare').textContent=el('.history').textContent=status.textContent='';
 }
 async function load(){
   const {token,id,expiresAt}=session();
   if(owner!==id+token)clear();
   if(!token){status.textContent='سجّل الدخول من جديد';return}
   if(loading)return;
   owner=id+token;loading=true;
   const request=++seq;
   if(expiresAt){
     clearTimeout(expiry);
     expiry=setTimeout(()=>{if(!session().token)clear()},Math.min(2147483647,Date.parse(expiresAt)-Date.now()+10));
   }
   status.textContent='جارٍ تحديث الزيارات…';
   try{
     const {data,error}=await window.MeshwarVendorRuntime.sb.rpc('kinto_store_traffic_v1',{p_session_token:token});
     if(request!==seq)return;
     const current=session();
     if(current.id!==id||current.token!==token||/session|expired|unauthor/i.test(error?.message||''))return clear();
     if(error||data?.store!==id||!data.day||!Object.keys(labels).every(k=>['total','unique','ads','previous'].every(m=>{
       const n=data.periods?.[k]?.[m];return Number.isSafeInteger(n)&&n>=0;
     })))throw Error();
     report=data;render();status.textContent='';
   }catch{
     if(request===seq)status.textContent=report?'تعذر التحديث. تظهر آخر أعداد متاحة.':'تعذر التحميل. اضغط تحديث الأعداد.';
   }finally{if(request===seq)loading=false}
 }
 el('.reload').onclick=load;
 box.ontoggle=()=>{if(box.open){render();load()}else clear()};
 const reset=()=>{box.open=false;clear()};
 window.addEventListener('meshwar:vendor-session-ready',reset);
 window.addEventListener('pagehide',reset);
 document.addEventListener('click',e=>{if(e.target.closest('[onclick*="vendorLogout"]'))reset()},true);
 new MutationObserver(()=>{if(!box.parentElement.classList.contains('active'))reset()}).observe(box.parentElement,{attributes:true,attributeFilter:['class']});
})();
