import {test,expect} from '@playwright/test';
import {installMocks} from './helpers.mjs';
for(const width of [390,1280])test('instant modal gates checkout and ignores late stock '+width,async({page})=>{
 await page.setViewportSize({width,height:850});
 await installMocks(page);await page.goto('/login.html?storeId=shop');
 await page.setContent('<div id="localStoreProductsGrid">'+['one','two'].map(id=>'<article class="local-v3-card" id="'+id+'"><img class="local-v3-img"><span class="local-v3-name">'+id+'</span><button class="local-v3-order" data-pid="'+id+'"></button></article>').join('')+'</div>');
 await page.evaluate(()=>{
  window.token='abc';window.KintoCustomerSessionV150={read:()=>({token:window.token})};
  window.requests=0;window.purchases=0;window.pending=[];
  window.fetch=async()=>{requests++;return Response.json({following:false,enabled:false})};
  const products={one:{id:'one'},two:{id:'two'}};
  window.KintoLocalStoreCardV3={getProduct:id=>products[id],addToCart:()=>{purchases++}};
  window.KintoLocalCartV93={loadStockProduct:id=>new Promise((ok,no)=>pending.push({ok:n=>ok({id,stock_quantity:n}),no})),getItems:()=>[],stockLimit:p=>p.stock_quantity};
 });
 for(const file of ['price-watch','store-follow','storefront-product-modal-v145'])await page.addScriptTag({path:'js/'+file+'.js'});
 const open=id=>page.evaluate(id=>{KintoProductModalV145.open(document.getElementById(id))},id);
 const button=page.locator('.kinto-detail-add');
 await open('one');
 await expect(page.locator('#kintoProductModalV145')).toHaveClass(/open/);
 await expect(button).toBeDisabled();
 await button.dispatchEvent('click');
 expect(await page.evaluate(()=>purchases)).toBe(0);
 await open('two');
 await page.evaluate(()=>pending[0].ok(20));
 await expect(button).toBeDisabled();
 await page.evaluate(()=>pending[1].no(Error('offline')));
 await expect(button).toBeDisabled();
 await page.locator('.kinto-detail-retry').click();
 await page.evaluate(()=>pending[2].ok(0));
 await expect(button).toBeDisabled();
 await open('two');
 await page.evaluate(()=>pending[3].ok(5));
 await expect(button).toBeEnabled();
 expect(await page.evaluate(()=>requests)).toBe(3);
 await page.evaluate(()=>{window.token='other'});
 await open('two');
 expect(await page.evaluate(()=>requests)).toBe(5);
 await page.evaluate(()=>{KintoProductModalV145.close();pending[4].ok(9)});
 await expect(page.locator('#kintoProductModalV145')).not.toHaveClass(/open/);
});
test('notification sync groups 205 keys, excludes expired rows and preserves reads on failure',async({page})=>{
 await installMocks(page);await page.goto('/login.html');
 await page.setContent('<span id="notificationUnreadBadge"></span><div id="notificationsContainer"></div>');
 await page.evaluate(()=>{
  sessionStorage.setItem('kinto_customer_review_session_v132',JSON.stringify({token:'mock'}));
  const box=document.getElementById('notificationsContainer');
  for(let i=0;i<206;i++){
   const item=document.createElement('div');
   item.className='notification-item review-notification';
   item.dataset.notificationKey='mock:'+i;item.dataset.notificationTime=String(i===205?1:Date.now());
   box.append(item);
  }
  window.batchCalls=[];
  window.ensureCustomerPortalSupabase=async()=>({rpc:async(name,{p_notification_keys:keys})=>{
   if(name!=='customer_read_keys_v1')throw Error('unexpected RPC');
   window.batchCalls.push(keys.length);
   if(window.fail)return {error:'offline'};
   return {data:keys.filter(k=>Number(k.split(':')[1])%2===0)};
  }});
 });
 await page.addScriptTag({path:'js/customer-dashboard-deeplink-v158.js'});
 await expect(page.locator('#notificationUnreadBadge')).toHaveText('102');
 expect(await page.evaluate(()=>batchCalls.slice(0,3))).toEqual([100,100,5]);
 await expect(page.locator('.kinto-notification-read')).toHaveCount(104);
 await page.evaluate(()=>{window.fail=true;document.dispatchEvent(new Event('kinto:customer-notifications-refresh'))});
 await expect.poll(()=>page.evaluate(()=>batchCalls.length)).toBeGreaterThan(3);
 await expect(page.locator('#notificationUnreadBadge')).toHaveText('102');
});
test('rapid bottom navigation follows the last tap and coalesces badge work',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await installMocks(page);await page.goto('/login.html');
 await page.setContent('<nav class="tabs-nav"><button class="tab-btn" data-tab="activeOrders"></button><button class="tab-btn" data-tab="customerFavorites"></button></nav><span id="kintoLocalCartCount">5</span>');
 await page.evaluate(()=>{
  const nav=document.querySelector('.tabs-nav');
  nav.onclick=e=>nav.querySelectorAll('button').forEach(b=>b.classList.toggle('active',b===e.target));
 });
 await page.addScriptTag({path:'js/customer-mobile-app-shell-v178.js'});
 const result=await page.evaluate(async()=>{
  const nav=document.getElementById('kintoMobileAppNav');
  let mutations=0;
  const badge=nav.querySelector('[data-badge="cart"]');
  new MutationObserver(records=>mutations+=records.length).observe(badge,{childList:true});
  for(let i=0;i<24;i++)nav.querySelector(i%2?'[data-tab="activeOrders"]':'[data-tab="customerFavorites"]').click();
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  return [nav.querySelector('.is-active').dataset.tab,badge.textContent,mutations];
 });
 expect(result).toEqual(['activeOrders','5',0]);
});
