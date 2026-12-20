import {test,expect} from '@playwright/test';
import {installMocks} from './helpers.mjs';
for(const mobile of [false,true])test(`price alert inside product details (${mobile?'mobile':'desktop'})`,async({page})=>{
 if(mobile)await page.setViewportSize({width:393,height:851});
 await installMocks(page);await page.goto('/login.html');
 await page.setContent('<div id="localStoreProductsGrid"><article class="local-v3-card" data-product-card="p1"><button class="local-v3-img-wrap"><img class="local-v3-img"></button><div class="local-v3-name">منتج</div><div class="local-v3-desc">الوصف المختصر</div><div class="local-v3-price">46000 IQD</div><button class="local-v3-order" data-pid="p1">عرض التفاصيل والطلب</button></article></div>');
 await page.addStyleTag({url:'/css/storefront-premium-v145.css'});
 await page.evaluate(()=>{
  window.__cartCalls=[];window.__stockCalls=[];
  window.__product={id:'p1',stock_quantity:10,options:{colors:['ذهبي'],detailed_description:'وصف تفصيلي كامل\nالسطر الثاني <b>نص آمن</b>'}};
  window.KintoLocalCartV93={async loadStockProduct(id){__stockCalls.push(id);return __product},stockLimit:()=>10,getItems:()=>[]};
  window.KintoLocalStoreCardV3={getProduct:()=>__product,productOptions:()=>({colors:['ذهبي'],sizes:[],volumes:[]}),async addToCart(...args){__cartCalls.push(args);return true}};
  window.MeshwarDetailedDescriptionV8={applyModalDetailedDescription(){throw Error('LEGACY_DESCRIPTION_HYDRATION_MUST_NOT_REPLACE_SHORT_TEXT')}};
 });
 await page.evaluate(()=>{
  const original=window.fetch;
  window.fetch=(url,...args)=>{
   if(String(url).endsWith('/product_review_summaries_v140'))return Promise.resolve(Response.json([]));
   if(String(url).endsWith('/product_reviews_public_v141'))return Promise.resolve(Response.json({
    count:1,items:[{rating:5,images:[{data_url:'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"/>'}]}]
   }));
   return original(url,...args);
  };
 });
 await page.addStyleTag({url:'/css/store-product-reviews-v140.css'});
 await page.addScriptTag({url:'/js/store-product-reviews-v140.js'});
 await page.addScriptTag({url:'/js/storefront-product-modal-v145.js'});
 await page.addScriptTag({url:'/js/kinto-local-product-image-zoom-v1.js'});
 await page.evaluate(()=>{
   document.querySelector('.local-v3-img').src='data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"/>';
   document.body.style.paddingBlock='1300px';
   window.scrollTo(0,1100);
 });
 await page.evaluate(()=>{
  window.KintoCustomerSessionV150={read:()=>({token:'test'})};
  const original=window.fetch;
  window.fetch=(url,opts)=>{
   if(!String(url).endsWith('customer_price_watch_v1'))return original(url,opts);
   const {p_action,p_product_id}=JSON.parse(opts.body);
   if(p_product_id!=='p1')throw Error('wrong product');
   return Promise.resolve(Response.json({enabled:p_action==='enable',baseline:46000}));
  };
 });
 await page.addScriptTag({url:'/js/price-watch.js'});
 await page.locator('.local-v3-img-wrap').click();
 const button=page.locator('#kintoProductModalV145 .kinto-watch button');
 await expect(page.locator('.local-v3-card .kinto-watch')).toHaveCount(0);
 await expect(button).toContainText('التخفيض');
 await button.click();
 await expect(button).toContainText('إلغاء');
 await expect(page.locator('.kinto-watch small')).toContainText('46,000');
 await button.click();
 await expect(button).toContainText('التخفيض');
 await expect(page.locator('.kinto-detail-add')).toBeEnabled();
});
test('price inbox links to the correct product without replacing order notifications',async({page})=>{
 await page.setContent('<div id="activeOrders"></div><div id="notificationsContainer">orders</div>');
 await page.evaluate(()=>{
  window.KintoCustomerSessionV150={read:()=>({token:'test'})};
  window.fetch=async()=>Response.json([{id:'one',store_id:'shop',product_name:'Cream',store_name:'KINTO',baseline:5000,price:4000}]);
 });
 await page.addScriptTag({path:'js/price-watch.js'});
 await expect(page.locator('.kinto-watch-inbox a')).toHaveAttribute('href','store.html?storeId=shop&productId=one');
 await expect(page.locator('#notificationsContainer')).toHaveText('orders');
});
test('no personal inbox for delegated staff',async({page})=>{
 await installMocks(page);await page.goto('/login.html?viewedBy=employee');
 await page.setContent('<div id="notificationsContainer"></div>');
 await page.evaluate(()=>{
  window.KintoCustomerSessionV150={read:()=>({token:'test'})};
  window.fetch=async()=>{window.called=true;return Response.json([])};
 });
 await page.addScriptTag({path:'js/price-watch.js'});
 expect(await page.evaluate(()=>!!window.called)).toBe(false);
});
test('opening notifications refreshes expired offers with both prices',async({page})=>{
 await page.setContent('<button data-tab="notifications">alerts</button><div id="activeOrders"></div><div id="notificationsContainer">orders</div>');
 await page.evaluate(()=>{
  window.KintoCustomerSessionV150={read:()=>({token:'test'})};
  let reads=0;
  window.fetch=async()=>Response.json(reads++?[{id:'one',store_id:'shop',product_name:'Cream',store_name:'KINTO',baseline:5000,reduced:4000,price:5100}]:[]);
 });
 await page.addScriptTag({path:'js/price-watch.js'});
 await page.locator('[data-tab="notifications"]').click();
 const link=page.locator('.kinto-watch-inbox a');
 await expect(link).toContainText('انتهى التخفيض');
 await expect(link).toContainText('4,000');
 await expect(link).toContainText('5,100');
});
for(const width of [360,1280]) test('drawer sum and independent notice tabs '+width,async({page})=>{
 await page.setViewportSize({width,height:800});
 await installMocks(page);await page.goto('/login.html');
 await page.setContent(`<body dir="rtl"><header class="kinto-customer-header"><div class="customer-header-actions"></div></header>
 <nav class="tabs-nav"><button data-tab="notifications"><span id="notificationUnreadBadge">3</span></button></nav>
 <section id="notifications" class="tab-panel active"><div id="notificationsContainer">orders</div></section>`);
 await page.evaluate(()=>{
  window.KintoCustomerSessionV150={read:()=>({token:'mock'})};
  window.ensureCustomerPortalSupabase=async()=>({rpc:async()=>({data:{unread:2,total:2,items:[]}})});
  window.reads=0;
  window.fetch=async(url,o)=>{
   if(JSON.parse(o.body).p_seen.length){window.reads++;return Response.json({ok:true})}
   return Response.json([{id:'x',alerted_at:'2026-12-10',unread:!window.reads,store_name:'shop',product_name:'cream',baseline:7000,price:5000}]);
  };
 });
 for(const name of ['customer-navigation-drawer-v156','price-watch','customer-admin-notices-v416'])await page.addScriptTag({path:'js/'+name+'.js'});
 const buttons=page.locator('#kintoNoticeSubtabsV430 button');
 const total=page.locator('[data-nav-key="notifications"] .kinto-drawer-badge');
 await expect(buttons.locator('b')).toHaveText(['2','3','1','0']);
 await expect(total).toHaveText('6');
 await buttons.nth(1).click();
 await expect(page.locator('#notificationsContainer')).toBeVisible();
 await expect(page.locator('#kintoPricePanel')).toBeHidden();
 expect(await page.evaluate(()=>window.reads)).toBe(0);
 await buttons.nth(2).click();
 await expect(page.locator('#notificationsContainer')).toBeHidden();
 await expect(page.locator('#kintoPricePanel a')).toBeVisible();
 await expect(total).toHaveText('6');
 expect(await page.evaluate(()=>window.reads)).toBe(0);
 await page.locator('#kintoPricePanel a').evaluate(a=>{
  a.addEventListener('click',e=>e.preventDefault());a.click();
 });
 await expect(total).toHaveText('5');
 await expect(buttons.locator('b')).toHaveText(['2','3','1','0']);
 await page.evaluate(()=>{
  document.getElementById('notificationUnreadBadge').textContent='0';
  document.getElementById('kintoAdminNoticeBadgeV416').textContent='0';
 });
 await expect(total).toHaveText('0');
 await expect(total).toHaveClass(/is-visible/);
 await buttons.first().click();
 await expect(page.locator('#kintoPricePanel')).toBeHidden();
 expect(await page.locator('#kintoNoticeSubtabsV430').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
});
for(const width of [360,1280])test('follow store from details, group new products '+width,async({page})=>{
 await page.setViewportSize({width,height:800});
 await installMocks(page);await page.goto('/login.html?storeId=shop');
 await page.setContent('<div class="local-v3-card"></div><div id="detail"><div class="kinto-product-price"></div></div><nav class="tabs-nav"><button data-tab="notifications"></button></nav><section id="notifications"><div id="notificationsContainer"></div></section>');
 await page.evaluate(()=>{
  window.KintoCustomerSessionV150={read:()=>({token:'mock'})};
  window.ensureCustomerPortalSupabase=async()=>({rpc:async()=>({data:{unread:0,total:0,items:[]}})});
  let on=false;
  window.fetch=async(url,o)=>{
   const {p_action:a,p_store_id:id}=JSON.parse(o.body);
   if(a==='inbox')return Response.json(on?[{store_id:'shop',store_name:'KINTO',qty:3,newest:'Cream',latest:'2026-12-20'}]:[]);
   if(id!=='shop')throw Error('store');
   if(a==='enable')on=true;
   if(a==='disable')on=false;
   return Response.json({following:on,store_name:'KINTO'});
  };
 });
 for(const name of ['customer-admin-notices-v416','store-follow'])await page.addScriptTag({path:'js/'+name+'.js'});
 await page.evaluate(()=>document.querySelector('#detail').dispatchEvent(new CustomEvent('kinto:detail-open',{bubbles:true})));
 await expect(page.locator('.local-v3-card button')).toHaveCount(0);
 const btn=page.locator('#detail .kf-action');
 await btn.click();
 await expect(btn).toContainText('إلغاء المتابعة');
 await page.locator('#kintoFollowTab').click();
 await expect(page.locator('#kintoFollowPanel a')).toContainText('3');
 await expect(page.locator('#kintoFollowPanel a')).toHaveAttribute('href','store.html?storeId=shop');
 await expect(page.locator('#kintoNoticeTotal')).toHaveText('1');
 await btn.click();
 await expect(btn).toHaveAttribute('aria-pressed','false');
 await page.locator('#kintoFollowTab').click();
 await expect(page.locator('#kintoNoticeTotal')).toHaveText('0');
});
