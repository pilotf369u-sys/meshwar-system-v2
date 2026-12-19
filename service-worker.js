/* KINTO PWA isolated foundation v275
 * Only the dedicated offline fallback and KINTO logo are cached.
 * Commerce, auth, customer, store and API responses are never cached.
 */
const VERSION='kinto-pwa-v275-offline-fallback-20261022-r3';
const OFFLINE=new URL('offline.html',self.registration.scope).href;
const LOGO=new URL('images/meshwar-logo.png',self.registration.scope).href;
const OFFLINE_ASSETS=[OFFLINE,LOGO];
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(VERSION);
  await cache.addAll(OFFLINE_ASSETS);
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  const keys=await caches.keys();
  await Promise.all(keys.filter(key=>key.startsWith('kinto-pwa-')&&key!==VERSION).map(key=>caches.delete(key)));
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);
  if(url.origin!==self.location.origin)return;
  const relative=url.href.split('?')[0].slice(self.registration.scope.length);
  if(url.href.startsWith(self.registration.scope)&&['','index.html','login.html','customer-signup.html','js/public-customer-navigation-v157.js'].includes(relative)){
    const fresh=fetch(req,{cache:'no-cache'});
    event.respondWith(req.mode==='navigate'?fresh.catch(async()=>await caches.match(OFFLINE)||Response.error()):fresh);
    return;
  }
  if(req.mode==='navigate'){
    event.respondWith(fetch(req).catch(async()=>{
      const cached=await caches.match(OFFLINE);
      return cached||Response.error();
    }));
    return;
  }
  if(url.href===LOGO){
    event.respondWith(caches.match(LOGO).then(cached=>cached||fetch(req)));
  }
});

// Only route merchant messages to the local dashboard. It verifies the order against the signed-in store.
self.addEventListener('push',event=>{
  let data;
  try{data=event.data.json()}catch{return}
  if(data?.kind!=='vendor-order'||!/^[a-f0-9-]{36}$/i.test(data.order))return;
  const name=String(data.store||'').trim().slice(0,80);
  event.waitUntil(self.registration.showNotification(name?'KINTO | '+name:'KINTO',{
    body:'طلب جديد — اضغط لعرض التفاصيل',dir:'rtl',lang:'ar',icon:LOGO,
    tag:'vendor-'+data.order,data:{vendorOrder:data.order}
  }));
});
self.addEventListener('notificationclick',event=>{
  const id=event.notification.data?.vendorOrder;
  if(!id)return;
  event.notification.close();
  const url=new URL('vendor-dashboard.html',self.registration.scope);
  url.searchParams.set('vendorOrder',id);
  event.waitUntil(self.clients.openWindow(url.href));
});
