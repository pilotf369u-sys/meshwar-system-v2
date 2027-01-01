/* V416 — additive admin notices in the EXISTING customer notification panel. */
(()=>{
'use strict';
const $=id=>document.getElementById(id);
let page=1, total=0, unread=0, pending=false, request=0, lastToken='', lastLoad=0, lastSignature='', displayedPage=0;
function token(){try{
 const s=window.KintoCustomerSessionV150?.read?.();
 if(s?.token)return String(s.token);
 const raw=sessionStorage.getItem('kinto_customer_review_session_v132');
 const legacy=raw?JSON.parse(raw):null;
 return legacy?.token?String(legacy.token):'';
 }catch{return''}}
function badge(){
 const tab=document.querySelector('[data-tab="notifications"]');if(!tab)return;
 let b=$('kintoAdminNoticeBadgeV416');
 if(!b){b=document.createElement('span');b.id='kintoAdminNoticeBadgeV416';b.className='tab-badge';b.title='إشعارات الإدارة غير المقروءة';tab.appendChild(b)}
 b.textContent=unread>99?'99+':String(unread);b.hidden=!unread;b.classList.toggle('show',unread>0);
}
function noticeSubtabKey(){return 'kinto_notice_subtab_v432:'+String(token()?'customer':'guest')}
function mountSubtabs(){
 const container=$('notificationsContainer'),pager=$('notificationsPager');
 if(!container||!container.parentElement)return null;
 let admin=$('kintoAdminNoticePanelV430');
 if(admin)return admin;
 const host=container.parentElement;
 const nav=document.createElement('nav');nav.id='kintoNoticeSubtabsV430';nav.setAttribute('aria-label','تصنيف إشعارات العميل');
 nav.style.cssText='display:flex;gap:8px;flex-wrap:wrap;margin:10px 0 14px';
 const adminBtn=document.createElement('button'),orderBtn=document.createElement('button');
 for(const b of [adminBtn,orderBtn]){b.type='button';b.style.cssText='border:1px solid #b99b52;border-radius:10px;padding:9px 14px;cursor:pointer;font-weight:700;font-size:13px;background:transparent;color:inherit'}
 adminBtn.textContent='تبليغات الإدارة';orderBtn.textContent='إشعارات الطلبات';
 admin=document.createElement('div');admin.id='kintoAdminNoticePanelV430';
 const orders=document.createElement('div');orders.id='kintoOrderNoticePanelV430';
 host.insertBefore(nav,container);host.insertBefore(admin,container);
 host.insertBefore(orders,container);orders.append(container);if(pager)orders.append(pager);
 const price=document.createElement('div');price.id='kintoPricePanel';
 price.textContent='جاري تحميل التخفيضات…';
 host.insertBefore(price,orders);
 const priceBtn=orderBtn.cloneNode(false);
 priceBtn.textContent='تخفيضات تتابعها';priceBtn.id='kintoPriceTab';
 const follow=document.createElement('div'),followBtn=orderBtn.cloneNode(false);
 follow.id='kintoFollowPanel';follow.textContent='جاري تحميل المتاجر…';
 followBtn.textContent='متاجر تتابعها';followBtn.id='kintoFollowTab';
 host.insertBefore(follow,orders);
 const buttons=[adminBtn,orderBtn,priceBtn,followBtn],panels=[admin,orders,price,follow],keys=['admin','orders','prices','stores'];
 nav.style.cssText='display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px;margin:10px 0 14px';
 const counters=buttons.map((btn,i)=>{
  btn.style.cssText+=';padding:8px 3px;font-size:clamp(11px,3vw,14px);line-height:1.45;white-space:normal;min-height:48px';
  btn.setAttribute('aria-controls',panels[i].id);
  const count=document.createElement('b');
  count.style.cssText='display:block;margin:4px auto 0;width:fit-content;min-width:21px;padding:1px 6px;border-radius:20px;font-size:12px;direction:ltr';
  btn.append(count);nav.append(btn);
  return count;
 });
 const tab=document.querySelector('.tabs-nav [data-tab="notifications"]');
 const sum=document.createElement('span');sum.id='kintoNoticeTotal';sum.className='tab-badge';tab?.append(sum);
 const css=document.createElement('style');
 css.textContent='@media(max-width:650px){#kintoNoticeSubtabsV430{grid-template-columns:repeat(2,minmax(0,1fr))!important}}#notificationUnreadBadge,#kintoAdminNoticeBadgeV416,#kintoNoticeTotal[hidden],#notifications [hidden]:is(#kintoFollowPanel,#kintoPricePanel,#kintoOrderNoticePanelV430,#kintoAdminNoticePanelV430){display:none!important}';
 document.head.append(css);
 function refresh(){
  const counts=['kintoAdminNoticeBadgeV416','notificationUnreadBadge','kintoPricePanel'].map((id,i)=>i===2?Number(price.dataset.unread||0):parseInt($(id)?.textContent,10)||0);
  counts.push(Number(follow.dataset.unread||0));
  counters.forEach((c,i)=>{
   const n=counts[i];
   if(i===2){
    const total=Number(price.dataset.total||0);
    c.textContent=String(total);
    c.title=total+' تخفيضات، '+n+' غير مقروءة';
    c.setAttribute('aria-label',c.title);
    c.style.background=n?'#b52238':'#173e38';c.style.color='#fff';
    return;
   }
   c.textContent=n>99?'99+':String(n);
   c.style.background=n?'#b52238':'#173e38';c.style.color='#fff';
   c.setAttribute('aria-label',n+' غير مقروء');
  });
  const n=counts.reduce((a,b)=>a+b,0),value=n>99?'99+':String(n);
  if(sum.textContent!==value)sum.textContent=value;
  sum.hidden=false;sum.classList.add('show');sum.title=n+' غير مقروءة';
 }
 if(tab)new MutationObserver(refresh).observe(tab,{childList:true,characterData:true,subtree:true});
 new MutationObserver(refresh).observe(follow,{attributes:true,attributeFilter:['data-unread']});
 new MutationObserver(refresh).observe(price,{attributes:true,attributeFilter:['data-unread','data-total']});
 refresh();
 const activate=which=>{
  try{sessionStorage.setItem(noticeSubtabKey(),which)}catch{}
  buttons.forEach((btn,i)=>{
   const selected=which===keys[i];
   panels[i].hidden=!selected;btn.setAttribute('aria-pressed',String(selected));
   btn.style.background=selected?'#d8b554':'transparent';btn.style.color=selected?'#0a2f23':'inherit';
  });

 };
 adminBtn.onclick=()=>{activate('admin');load(page)};
 orderBtn.onclick=()=>activate('orders');
 followBtn.onclick=()=>activate('stores');
 priceBtn.onclick=()=>activate('prices');
 let saved;try{saved=sessionStorage.getItem(noticeSubtabKey())}catch{}
 activate(keys.includes(saved)?saved:'admin');
 document.dispatchEvent(new Event('kinto:notice-ready'));
 return admin;
}
function row(n){
 const el=document.createElement('article');el.className='notification-item';
 el.style.cssText='display:block!important;visibility:visible!important;opacity:1!important;margin:8px 0;padding:10px 12px;max-width:100%;min-width:0;background:#103d31;color:#f8eed0;border:1px solid #b99b52;border-radius:12px';
 const details=document.createElement('details');details.style.cssText='display:block!important;visibility:visible!important;width:100%;color:inherit';
 const summary=document.createElement('summary');
 summary.style.cssText='display:flex!important;visibility:visible!important;cursor:pointer;align-items:center;gap:8px;min-width:0;list-style-position:inside;color:inherit';
 const title=document.createElement('strong');title.textContent=n.title||'إشعار الإدارة';
 title.style.cssText='flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px';
 const date=document.createElement('small');date.textContent=new Date(n.created_at).toLocaleDateString('en-GB');
 date.style.cssText='flex-shrink:0;font-size:10px;opacity:.75';
 const arrow=document.createElement('span');arrow.textContent='⌄';arrow.setAttribute('aria-hidden','true');
 summary.append(title,date,arrow);details.append(summary);
 const content=document.createElement('div');content.style.cssText='padding:9px 4px 3px;overflow-wrap:anywhere';
 const source=document.createElement('small');source.textContent='إدارة KINTO · '+(n.kind||'announcement');
 const body=document.createElement('div');body.textContent=n.body||'';body.style.cssText='white-space:pre-wrap;margin:7px 0;font-size:13px;line-height:1.65';
 content.append(source,body);
 if(Array.isArray(n.stores)&&n.stores.length){
  const h=document.createElement('strong');h.textContent='المتاجر المرتبطة:';content.append(h);
  const wrap=document.createElement('div');wrap.style.cssText='display:flex;flex-wrap:wrap;gap:6px;margin-top:7px';
  for(const store of n.stores){
   const chip=document.createElement('a');chip.style.cssText='display:inline-flex;align-items:center;gap:7px;border:1px solid currentColor;border-radius:9px;padding:5px 8px;font-size:12px;max-width:100%;overflow-wrap:anywhere;text-decoration:none;color:inherit';
   if(typeof store.logo_url==='string'&&(/^(https:\/\/[^\s"<>]+)$/i.test(store.logo_url)||/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(store.logo_url))){
    const logo=document.createElement('img');logo.src=store.logo_url;logo.alt='';logo.loading='lazy';logo.referrerPolicy='no-referrer';logo.style.cssText='width:28px;height:28px;object-fit:cover;border-radius:50%;flex-shrink:0';logo.onerror=()=>logo.remove();chip.append(logo);
   }
   const name=document.createElement('span');name.textContent=store.name||'متجر';chip.append(name);
   if(/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(String(store.id||''))){chip.href='store.html?storeId='+encodeURIComponent(String(store.id));chip.title='فتح المتجر'}else{chip.removeAttribute('href')}
   
   wrap.append(chip);
  }
  content.append(wrap);
 }
 if(!n.read_at){
  const btn=document.createElement('button');btn.type='button';btn.textContent='تعليم كمقروء';btn.className='btn-details';
  btn.addEventListener('click',async()=>{
   if(!token()||btn.disabled)return;btn.disabled=true;
   try{const sb=await ensureCustomerPortalSupabase();const {error}=await sb.rpc('customer_read_admin_notice_v414',{p_session_token:token(),p_notice_id:n.id});if(error)throw error;await load(page)}
   catch(e){btn.disabled=false;console.warn('Customer admin notice read:',e)}
  });content.append(btn);
 }
 details.append(content);el.append(details);
 function localMedia(key,value){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open('kinto-notices-25',1);
  req.onupgradeneeded=()=>req.result.createObjectStore('images');
  req.onerror=req.onblocked=()=>reject(Error('storage unavailable'));
  req.onsuccess=()=>{
   const db=req.result,tx=db.transaction('images',value?'readwrite':'readonly'),items=tx.objectStore('images');
   const call=value?items.put(value,key):items.get(key);
   tx.oncomplete=()=>{db.close();resolve(call.result)};
   tx.onabort=()=>{db.close();reject(tx.error)};
  };
 });
}
 let mediaLoaded=false;
 const retry=document.createElement('button');
 retry.type='button';retry.className='btn-details';retry.textContent='إعادة تحميل المرفق';
 retry.onclick=()=>{retry.remove();loadMedia()};
 details.addEventListener('toggle',loadMedia);
 async function loadMedia(){
  if(!details.open||mediaLoaded||!token())return;
  retry.remove();mediaLoaded=true;
  try{
   const active=token(),sb=await ensureCustomerPortalSupabase(),form=new FormData();
   form.append('action','read');form.append('session_token',active);form.append('notice_id',n.id);
   const {data,error}=await sb.functions.invoke('customer-notice-media-v427',{body:form});
   if(error||data?.ok!==true)throw error||new Error(data?.error||'MEDIA_FAILED');
   if(active!==token())return;
   let src=data.url?.startsWith('https://')?data.url:'',cacheKey;
   if(data.version&&data.recipient){
    cacheKey=JSON.stringify([data.recipient,n.id,data.version]);
    src=data.src||await localMedia(cacheKey);
    if(!src){const note=document.createElement('small');note.textContent='انتهت مدة تنزيل الصورة وهي غير محفوظة على هذا الجهاز.';content.append(note);return}
    if(!/^data:image\/(jpeg|png|webp|gif);base64,/.test(src))throw Error('INVALID_MEDIA');
   }
   if(data.has_media&&src&&active===token()){

    const img=document.createElement('img');img.alt='صورة الإشعار';img.loading='eager';img.onerror=()=>{img.remove();mediaLoaded=false;content.append(retry)};img.referrerPolicy='no-referrer';img.style.cssText='display:block;max-width:100%;max-height:380px;width:auto;height:auto;object-fit:contain;border-radius:10px;margin:8px 0';if(cacheKey)img.onload=async()=>{
      try{
       if(data.src)await localMedia(cacheKey,src);
       if(active!==token())return;
       form.set('action','ack');form.set('version',data.version);
       await sb.functions.invoke('customer-notice-media-v427',{body:form});
      }catch{const note=document.createElement('small');note.textContent='تعذر حفظ الصورة على الجهاز.';content.append(note)}
    };
    img.src=src;
    content.insertBefore(img,content.children[2]||null);
   }
   else mediaLoaded=false;
  }catch(e){mediaLoaded=false;content.append(retry);console.warn('Notice media unavailable',e)}
 }return el;
}
async function load(p=1){
 const t=token(),container=$('notificationsContainer');if(!container||pending)return;
 if(!t){const old=$('kintoAdminNoticeAreaV416');if(old)old.remove();unread=0;lastToken='';lastSignature='';displayedPage=0;badge();return;}
 const seq=++request;pending=true;page=p;lastToken=t;lastLoad=Date.now();
 let area=$('kintoAdminNoticeAreaV416');
 if(!area){area=document.createElement('section');area.id='kintoAdminNoticeAreaV416';area.style.cssText='display:block;visibility:visible;opacity:1;margin:12px 0;padding:10px;border:1px solid #b99b52;border-radius:12px;background:#0a2f23;color:#f8eed0';(mountSubtabs()||container.parentElement).append(area)}
 if(!lastSignature||displayedPage!==p)area.textContent='جاري تحميل تبليغات الإدارة...';
 try{
 const sb=await ensureCustomerPortalSupabase();
 let {data,error}=await sb.rpc('customer_admin_notices_v420',{p_session_token:t,p_page:p,p_page_size:8});
 if(error)throw error;if(seq!==request)return;
 if(!data||data.ok===false)throw new Error(data?.message||'استجابة الإشعارات غير متاحة');
 total=Number(data?.total||0);unread=Number(data?.unread||0);badge();
 const signature=JSON.stringify([t,p,total,unread,data?.items]);
 if(signature===lastSignature&&displayedPage===p)return;
 lastSignature=signature;displayedPage=p;
 const expanded=new Set([...area.querySelectorAll('details[open]')].map(d=>d.dataset.noticeId).filter(Boolean));
 area.textContent='';
 if(total){
 const h=document.createElement('h3');h.textContent='تبليغات إدارة KINTO';area.append(h);
 const items=Array.isArray(data?.items)?data.items:[];
 if(!items.length){const warning=document.createElement('p');warning.textContent='عدد الإشعارات موجود لكن تفاصيلها لم تصل؛ يرجى تحديث الصفحة أو إبلاغ الدعم.';area.append(warning);console.warn('Customer notice feed count/items mismatch',{total,page:p})}
 for(const n of items){const card=row(n);const detail=card.querySelector('details');detail.dataset.noticeId=String(n.id);if(expanded.has(String(n.id)))detail.open=true;area.append(card)}
 const nav=document.createElement('nav');nav.className='customer-pagination';
 const prev=document.createElement('button');prev.type='button';prev.textContent='السابق';prev.disabled=p<=1;prev.onclick=()=>load(p-1);
 const count=document.createElement('span');count.textContent=' '+p+' / '+Math.max(1,Math.ceil(total/8))+' ';
 const next=document.createElement('button');next.type='button';next.textContent='التالي';next.disabled=p*8>=total;next.onclick=()=>load(p+1);
 nav.append(prev,count,next);area.append(nav);
 }
 }catch(e){area.textContent='تعذر تحميل تبليغات الإدارة حالياً: '+String(e?.message||'خطأ اتصال');console.warn('Customer admin notices:',e)}
 finally{pending=false}
}
function init(){
 const panel=$('notifications');if(!panel)return;
 // Mount outside #notificationsContainer: renderCloudNotifications clears its innerHTML.
 // This preserves both independent feeds without a mutation race.
 if(!$('notificationsContainer'))return;
 mountSubtabs();
 $('kintoNoticeCloseV431')?.addEventListener('click',()=>{
  const button=document.querySelector('.tabs-nav [data-tab="activeOrders"]');
  if(button)button.click();
  document.getElementById('activeOrders')?.scrollIntoView({block:'start'});
 });
 document.addEventListener('click',e=>{if(e.target.closest('[data-tab="notifications"]')||e.target.closest('#notifications .panel-head .chip'))setTimeout(()=>load(1),150)});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)load(page)});
 // Customer session may be established asynchronously after DOMContentLoaded.
 load(1);
 let attempts=0;
 const bootstrap=setInterval(()=>{
  if(!document.body.isConnected||attempts++>=30){clearInterval(bootstrap);return}
  const t=token();
  if(t&&(!lastToken||lastToken!==t)){clearInterval(bootstrap);load(1)}
 },1000);
 setInterval(()=>{
  if(document.hidden)return;
  const t=token();
  if(t!==lastToken){load(1);return}
  if(t&&Date.now()-lastLoad>60000)load(page);
 },15000);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();