(()=>{
 const box=document.getElementById('productInterest');
 if(!box)return;
 box.insertAdjacentHTML('beforeend',`
 <style>
 #productInterest .choices{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px}
 #productInterest button{border:1px solid #bb943e;border-radius:12px;padding:7px 4px;min-height:44px;font-weight:700;font-size:13px}
 #productInterest button[aria-pressed=true]{background:#f3cf70;color:#132c26}
 #productInterest li{display:flex;gap:10px;align-items:center;justify-content:space-between;border-bottom:1px solid #9995;padding:10px 4px;overflow-wrap:anywhere}
 #productInterest small{display:block;opacity:.8}
 #productInterest p{font-size:13px;margin:9px 0}
 </style>
 <div class="choices"><button data-key="favorites">❤️ المفضلة</button><button data-key="waiting">🔔 بانتظار تخفيض</button><button data-key="viewers">👁 المشاهدون</button></div>
 <p class="definition"></p>
 <div style="display:flex;gap:8px"><input type="search" class="field" style="flex:1;min-width:0" aria-label="بحث عن منتج" placeholder="اسم المنتج أو الباركود"><button class="refresh">تحديث</button></div>
 <p role="status"></p><ol></ol><button class="more" hidden>عرض المزيد</button>`);
 const el=s=>box.querySelector(s),tabs=box.querySelectorAll('[data-key]'),status=el('[role=status]');
 const descriptions={
   favorites:'عدد العملاء الذين يحتفظون بالمنتج في المفضلة حالياً، ولو أضافوه لأكثر من قائمة.',
   waiting:'عدد العملاء الذين ينتظرون تنبيه تخفيض الآن. يخرج العميل من العدد عند التنبيه أو إلغاء المتابعة.',
   viewers:'العملاء المسجّلون الذين فتحوا تفاصيل المنتج منذ تفعيل العدّاد. يُحسب كل عميل مرة واحدة لكل منتج.'
 };
 let key='favorites',rows=null,limit=15,owner='',seq=0,busy=false;
 function session(){
   try{
     const s=JSON.parse(sessionStorage.getItem('meshwar_vendor_session_v95'));
     const id=window.MeshwarVendorRuntime?.getStore()?.id;
     if(s?.token&&id&&(!s.expiresAt||Date.parse(s.expiresAt)>Date.now()))return {token:s.token,id};
   }catch{}
   return {};
 }
 function clear(){
   seq++;busy=false;owner='';rows=null;limit=15;el('input').value='';
   el('ol').replaceChildren();el('.more').hidden=true;status.textContent='';
 }
 function render(){
   tabs.forEach(b=>b.setAttribute('aria-pressed',String(key===b.dataset.key)));
   el('.definition').textContent=descriptions[key]+' مستقل عن فترة المبيعات أدناه.';
   const list=el('ol');list.replaceChildren();
   const q=el('input').value.trim().toLowerCase();
   const found=(rows||[]).filter(r=>(r.name+' '+(r.barcode||'')).toLowerCase().includes(q))
     .sort((a,b)=>b[key]-a[key]||a.name.localeCompare(b.name,'ar'));
   for(const r of found.slice(0,limit)){
     const li=document.createElement('li'),name=document.createElement('span'),count=document.createElement('strong');
     name.textContent=r.name;
     const code=document.createElement('small');code.textContent=r.barcode||r.id;name.append(code);
     count.textContent=r[key].toLocaleString('en-US');
     count.setAttribute('aria-label',count.textContent+' عميل');
     li.append(name,count);list.append(li);
   }
   if(rows&&!found.length)list.textContent=q?'لا توجد نتائج مطابقة':'لا توجد منتجات';
   el('.more').hidden=found.length<=limit;
 }
 async function load(){
   const {token,id}=session(),identity=id+'|'+token;
   if(owner!==identity)clear();
   if(!token){status.textContent='سجّل الدخول لعرض الأعداد';return}
   if(busy)return;
   owner=identity;busy=true;const request=++seq;
   status.textContent='جارٍ تحديث الأعداد…';
   try{
     const {data,error}=await window.MeshwarVendorRuntime.sb.rpc('kinto_vendor_interest_v1',{p_session_token:token});
     if(request!==seq)return;
     const now=session();
     if(now.token!==token||now.id!==id)return clear();
     if(error&&/session|unauthor|expired/i.test(error.message||'')){clear();status.textContent='أعد تسجيل الدخول';return}
     if(error||data?.store!==id||!Array.isArray(data.items)||!data.items.every(r=>r?.id&&typeof r.name==='string'&&Object.keys(descriptions).every(k=>Number.isSafeInteger(r[k])&&r[k]>=0)))throw Error();
     rows=data.items;render();status.textContent='مرتّبة من الأعلى إلى الأقل · '+rows.length+' منتج';
   }catch{
     if(request===seq)status.textContent=rows?'تعذر التحديث، الأعداد المعروضة من آخر تحميل.':'تعذر التحميل، اضغط تحديث.';
   }finally{if(request===seq)busy=false}
 }
 tabs.forEach(b=>b.onclick=()=>{key=b.dataset.key;limit=15;render()});
 el('input').oninput=()=>{limit=15;render()};
 el('.more').onclick=()=>{limit+=15;render()};
 el('.refresh').onclick=load;
 box.ontoggle=()=>{if(box.open){render();load()}else clear()};
 function reset(){box.open=false;clear()}
 window.addEventListener('meshwar:vendor-session-ready',reset);
 window.addEventListener('pagehide',reset);
 document.addEventListener('click',e=>{if(e.target.closest('[onclick*="vendorLogout"]'))reset()},true);
 new MutationObserver(()=>{if(!box.parentElement.classList.contains('active'))reset()})
   .observe(box.parentElement,{attributes:true,attributeFilter:['class']});
})();
