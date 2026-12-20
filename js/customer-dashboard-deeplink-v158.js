(()=>{'use strict';
const allowed=new Set(['activeOrders','orderHistory','myPayments','chatHelp','notifications','drafts','productReviews','customerFavorites']);
const reviewSessionKey='kinto_customer_review_session_v132';
const readClass='kinto-notification-read',unreadClass='kinto-notification-unread';
const UNREAD_WINDOW_MS=24*60*60*1000;
let syncBusy=false,syncQueued=false,observerMute=false,observerTimer=0,restoringHistory=false;
function tabSessionKey(){const params=new URLSearchParams(location.search),customerId=String(params.get('customerId')||params.get('id')||'session').trim();return'kinto_customer_dashboard_tab:'+customerId}
function target(){const value=String(new URLSearchParams(location.search).get('tab')||window.__kintoCustomerInitialTab||sessionStorage.getItem(tabSessionKey())||'').trim();return value==='favorites'?'customerFavorites':value}
function finishTabRestore(){document.documentElement.classList.remove('customer-tab-restoring');document.documentElement.classList.add('customer-tab-ready')}
function revealProfile(id){const input=document.getElementById(id);if(!input)return false;const section=input.closest('.address-section')||input;section.scrollIntoView({behavior:'smooth',block:'center'});setTimeout(()=>{if(!input.readOnly&&!input.disabled)input.focus({preventScroll:true})},350);return true}
function reveal(){const value=target();if(!value){finishTabRestore();return true}if(value==='address'){finishTabRestore();return revealProfile('userAddress')}if(value==='secondaryPhone'){finishTabRestore();return revealProfile('userSecondaryPhone')}if(!allowed.has(value)){finishTabRestore();return true}const button=document.querySelector(`.tabs-nav [data-tab="${value}"]`);if(!button)return false;button.click();finishTabRestore();setTimeout(()=>document.getElementById(value)?.scrollIntoView({behavior:'smooth',block:'start'}),80);return true}
function token(){try{const session=JSON.parse(sessionStorage.getItem(reviewSessionKey)||'null');return session?.token&&(!session.expiresAt||new Date(session.expiresAt)>new Date())?String(session.token):''}catch{return''}}
function orders(){return typeof currentCustomerOrdersGlobal!=='undefined'&&Array.isArray(currentCustomerOrdersGlobal)?currentCustomerOrdersGlobal:[]}
function orderCode(order){return String(order?.order_code||order?.id||'').trim()}
function stamp(value){const n=Date.parse(value||'');return Number.isFinite(n)?n:0}
function identifyOrderNode(node){const text=String(node?.textContent||'');return orders().find(order=>{const code=orderCode(order);return code&&text.includes(code)})||null}
function orderKey(order){return `order:${order.id||order.order_code}:${order.status||''}:${order.updated_at||order.created_at||''}`}
function decorateOrderKeys(){const box=document.getElementById('notificationsContainer');if(!box)return;box.querySelectorAll('.notification-item:not(.review-notification):not(.review-moderation-notification)').forEach(node=>{const order=identifyOrderNode(node);if(!order)return;const key=orderKey(order);if(node.dataset.notificationKey!==key)node.dataset.notificationKey=key;const time=String(stamp(order.updated_at||order.created_at));if(node.dataset.notificationTime!==time)node.dataset.notificationTime=time})}
function notificationTime(node){const key=String(node.dataset.notificationKey||'');if(key.startsWith('order:')){const order=identifyOrderNode(node);return order?stamp(order.updated_at||order.created_at):Number(node.dataset.notificationTime)||0}if(key.startsWith('review-moderation-v1554:')){const match=key.match(/^review-moderation-v1554:[^:]+:[^:]+:(.+)$/);return stamp(match?.[1]||'')}if(key.startsWith('review-ready-v1554:')){const ids=new Set(key.slice('review-ready-v1554:'.length).split('|').map(v=>v.split(':')[0]).filter(Boolean));return orders().reduce((max,order)=>ids.has(String(order.id||''))?Math.max(max,stamp(order.updated_at||order.created_at)):max,Number(node.dataset.notificationTime)||0)}return Number(node.dataset.notificationTime)||0}
function sortNotifications(){const box=document.getElementById('notificationsContainer');if(!box)return;decorateOrderKeys();const nodes=[...box.querySelectorAll('.notification-item')];nodes.forEach(node=>{const time=String(notificationTime(node));if(node.dataset.notificationTime!==time)node.dataset.notificationTime=time});const ordered=[...nodes].sort((a,b)=>Number(b.dataset.notificationTime||0)-Number(a.dataset.notificationTime||0));const changed=ordered.some((node,index)=>node!==nodes[index]);if(changed){observerMute=true;ordered.forEach(node=>box.appendChild(node));queueMicrotask(()=>{observerMute=false})}window.KintoCustomerPagination?.mount?.('notifications',{containerId:'notificationsContainer',pagerId:'notificationsPager',pageSize:8,reset:false})}
async function sb(){return typeof ensureCustomerPortalSupabase==='function'?ensureCustomerPortalSupabase():null}
function injectStyles(){if(document.getElementById('kintoNotificationReadStyles'))return;const style=document.createElement('style');style.id='kintoNotificationReadStyles';style.textContent=`#notificationsContainer .notification-item{position:relative;cursor:pointer;transition:opacity .18s ease,box-shadow .18s ease,background .18s ease}#notificationsContainer .notification-item.${unreadClass}{box-shadow:inset -4px 0 0 #d8b35b;background:rgba(216,179,91,.075)}#notificationsContainer .notification-item.${unreadClass}::before{content:'جديد';position:absolute;left:12px;top:10px;font-size:10px;font-weight:800;padding:2px 7px;border-radius:999px;background:#d8b35b;color:#082d24}#notificationsContainer .notification-item.${readClass}{opacity:.72}#notificationsContainer .notification-item.${readClass}::before{content:'مقروء';position:absolute;left:12px;top:10px;font-size:10px;padding:2px 7px;border-radius:999px;border:1px solid rgba(255,255,255,.18);color:rgba(255,255,255,.72)}#markAllNotificationsRead{display:none!important}`;document.head.appendChild(style)}
function removeMarkAll(){document.getElementById('markAllNotificationsRead')?.remove()}
function paintBadge(count){const badge=document.getElementById('notificationUnreadBadge');if(!badge)return;const n=Math.max(0,Number(count)||0);if(badge.textContent!==String(n))badge.textContent=String(n);badge.classList.toggle('show',n>0)}
function paintRead(node,read){node.classList.toggle(readClass,read);node.classList.toggle(unreadClass,!read);node.dataset.readAcknowledged=read?'1':'0';node.setAttribute('aria-label',read?'إشعار مقروء':'إشعار جديد غير مقروء')}
async function syncAuthoritative(){
 if(syncBusy){syncQueued=true;return}
 const sessionToken=token();
 if(!sessionToken)return;
 syncBusy=true;
 try{
  removeMarkAll();sortNotifications();
  const nodes=[...document.querySelectorAll('#notificationsContainer .notification-item[data-notification-key]')];
  const groups=new Map();
  for(const node of nodes){
   const key=node.dataset.notificationKey.trim(),time=Number(node.dataset.notificationTime);
   if(!key||!time||Date.now()-time>UNREAD_WINDOW_MS){
    if(node.dataset.readAcknowledged!=='1')paintRead(node,true);
    continue;
   }
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(node);
  }
  const keys=[...groups.keys()];
  const client=keys.length?await sb():null;
  if(keys.length&&!client)return;
  for(let offset=0;offset<keys.length;offset+=100){
   const batch=keys.slice(offset,offset+100);
   const {data,error}=await client.rpc('customer_read_keys_v1',{p_session_token:sessionToken,p_notification_keys:batch});
   if(token()!==sessionToken)return;
   if(error||!Array.isArray(data))throw error||Error('Invalid read state');
   const read=new Set(data);
   for(const key of batch)for(const node of groups.get(key)){
    if(!node.isConnected||node.dataset.notificationKey.trim()!==key||node.dataset.readAcknowledged==='pending')continue;
    if(node.dataset.readAcknowledged!==(read.has(key)?'1':'0'))paintRead(node,read.has(key));
   }
  }
  if(nodes.every(node=>node.isConnected))paintBadge(nodes.filter(node=>node.classList.contains(unreadClass)).length);
 }catch(error){console.warn('[KINTO Notifications] read state unavailable',error)}
 finally{syncBusy=false;if(syncQueued){syncQueued=false;setTimeout(syncAuthoritative,0)}}
}
async function markOneRead(node){if(!node||node.dataset.readAcknowledged==='1'||node.dataset.readAcknowledged==='pending')return;decorateOrderKeys();const key=String(node.dataset.notificationKey||'').trim(),sessionToken=token();if(!key||!sessionToken)return;node.dataset.readAcknowledged='pending';try{const client=await sb();if(!client){node.dataset.readAcknowledged='0';return}const{error}=await client.rpc('customer_mark_notifications_read_v155',{p_session_token:sessionToken,p_notification_keys:[key]});if(error)throw error;paintRead(node,true);await syncAuthoritative()}catch(error){node.dataset.readAcknowledged='0';console.warn('[KINTO Notifications] item acknowledgement failed',error);await syncAuthoritative()}}
function observeNotifications(){const box=document.getElementById('notificationsContainer');if(!box||box.__kintoNotificationObserver)return;const observer=new MutationObserver(mutations=>{if(observerMute)return;const relevant=mutations.some(m=>m.type==='childList'||(m.type==='attributes'&&m.attributeName==='data-notification-key'));if(!relevant)return;clearTimeout(observerTimer);observerTimer=setTimeout(syncAuthoritative,30)});observer.observe(box,{childList:true,subtree:false,attributes:true,attributeFilter:['data-notification-key']});box.__kintoNotificationObserver=observer}
function installNotifications(){injectStyles();removeMarkAll();document.addEventListener('kinto:customer-notifications-refresh',()=>{syncAuthoritative()});if(typeof renderCloudNotifications==='function'&&!renderCloudNotifications.__notificationOrderV169){const base=renderCloudNotifications;renderCloudNotifications=function(...args){const result=base.apply(this,args);setTimeout(()=>{observeNotifications();syncAuthoritative()},0);return result};renderCloudNotifications.__notificationOrderV169=true;window.renderCloudNotifications=renderCloudNotifications}document.addEventListener('click',event=>{const notice=event.target.closest('#notificationsContainer .notification-item');if(notice)markOneRead(notice)},true);let attempts=0;const bootTimer=setInterval(()=>{attempts+=1;removeMarkAll();observeNotifications();if(document.getElementById('notificationsContainer'))syncAuthoritative();if(token()&&document.getElementById('notificationsContainer')||attempts>=30)clearInterval(bootTimer)},300);setInterval(()=>{if(!document.hidden)syncAuthoritative()},3000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)setTimeout(syncAuthoritative,100)})}
function rememberTab(){
 document.addEventListener('click',event=>{
  const button=event.target.closest('.tabs-nav [data-tab]');if(!button)return;
  const tab=String(button.dataset.tab||'').trim();if(!allowed.has(tab))return;
  try{sessionStorage.setItem(tabSessionKey(),tab)}catch{}
  if(restoringHistory)return;
  const url=new URL(location.href),previous=url.searchParams.get('tab')||document.querySelector('.tabs-nav .tab-btn.active')?.dataset.tab||'activeOrders';
  if(previous===tab)return;
  if((tab==='notifications'||tab==='productReviews')&&previous!==tab){
   const old=new URL(url.href);old.searchParams.set('tab',previous);
   history.replaceState({...history.state,kintoCustomerTab:previous},'',old.pathname+old.search+old.hash);
   url.searchParams.set('tab',tab);history.pushState({...history.state,kintoCustomerTab:tab},'',url.pathname+url.search+url.hash);
  }else{url.searchParams.set('tab',tab);history.replaceState({...history.state,kintoCustomerTab:tab},'',url.pathname+url.search+url.hash)}
 },true);
 window.addEventListener('popstate',()=>{
  const tab=new URL(location.href).searchParams.get('tab')||'activeOrders';
  if(!allowed.has(tab))return;
  const button=document.querySelector('.tabs-nav [data-tab="'+tab+'"]');if(!button)return;
  restoringHistory=true;button.click();restoringHistory=false;
  document.getElementById(tab)?.scrollIntoView({block:'start'});
 });
}
function start(){installNotifications();rememberTab();let attempts=0;if(reveal())return;const timer=setInterval(()=>{attempts+=1;if(reveal()){clearInterval(timer);return}if(attempts>=40){clearInterval(timer);finishTabRestore()}},125)}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
