import {test,expect} from '@playwright/test';
const id='11111111-1111-4111-8111-111111111111';
for(const width of [390,1280])test('overlap network and startup, stable background refresh '+width,async({page})=>{
 await page.setViewportSize({width,height:820});
 let reads=0,stores=0,fail=false;
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url()),p=u.pathname;
  if(u.hostname==='127.0.0.1'){
   if(p.endsWith('/local-cart-v93.js'))await wait(700);
   return route.continue();
  }
  if(p.endsWith('/local_products')&&u.searchParams.get('select')?.includes('low_stock_threshold')){
   reads++;await wait(600);
   return route.fulfill({json:fail?{}:[{id,product_name:'Cream',stock_quantity:4,base_price:12,options:{}}]});
  }
  if(p.endsWith('/kinto_local_stores_public_v1')&&u.searchParams.get('select')?.includes('store_name')){
   stores++;await wait(350);
   return route.fulfill({json:[{id,store_name:'shop',status:'active',commission_rate:10,exchange_rate:1400}]});
  }
  return route.fulfill({json:[]});
 });
 await page.addInitScript(()=>{
  new MutationObserver(()=>{
   if(!window.firstCard&&document.querySelector('#localStoreProductsGrid .local-v3-card'))window.firstCard=performance.now();
  }).observe(document,{subtree:true,childList:true});
 });
 await page.goto('/store.html?storeId='+id);
 const card=page.locator('#localStoreProductsGrid .local-v3-card').first();
 await expect(card).toBeVisible();
 await wait(850);
 console.log('METRIC',JSON.stringify({width,ms:Math.round(await page.evaluate(()=>window.firstCard)),reads,stores}));
 expect(reads).toBe(1);
 expect(stores).toBe(1);
 fail=true;
 await page.evaluate(()=>{window.oldCard=document.querySelector('.local-v3-card');window.refreshes=Promise.all([loadLocalStoreProductsV3(),loadLocalStoreProductsV3()])});
 expect(await page.evaluate(()=>window.oldCard.isConnected)).toBe(true);
 await page.evaluate(()=>window.refreshes);
 expect(await page.evaluate(()=>window.oldCard.isConnected)).toBe(true);
 expect(reads).toBe(2);
 fail=false;
 await page.locator('.local-v3-retry').click();
 await expect(page.locator('.local-v3-retry')).toHaveCount(0);
 await expect(card).toBeVisible();
});

test('late store response cannot replace another store or revive inactive products',async({page})=>{
 let release;
 const gate=new Promise(resolve=>release=resolve);
 await page.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(u.hostname==='127.0.0.1')return r.continue();
  const store=(u.searchParams.get('store_id')||u.searchParams.get('id')||'').slice(3);
  if(u.pathname.endsWith('/local_products')&&store==='slow')await gate;
  return r.fulfill({json:u.pathname.endsWith('/local_products')?[{id:store,product_name:store,stock_quantity:1,base_price:5}]:u.pathname.endsWith('/kinto_local_stores_public_v1')&&store!=='inactive'?[{id:store,store_name:store,status:'active',exchange_rate:1200,commission_rate:10}]:[]});
 });
 await page.goto('/store.html?storeId='+id);
 await expect(page.locator('.local-v3-name').first()).toHaveText(id);
 await page.evaluate(()=>{window.late=loadLocalStoreProductsV3('slow');return loadLocalStoreProductsV3('fast')});
 release();
 await page.evaluate(()=>window.late);
 await expect(page.locator('.local-v3-name').first()).toHaveText('fast');
 await page.evaluate(()=>loadLocalStoreProductsV3('inactive'));
 await expect(page.locator('#localStoreProductsGrid .local-v3-card')).toHaveCount(0);
 await expect(page.locator('#localStoreProductsGrid')).toContainText('غير متاح');
});

test('directory primes photos and featured items share the current catalog',async({page})=>{
 let reads=0;
 const rows=[1,2].map(n=>({id:id.slice(0,-1)+n,store_id:id,product_name:'Cream '+n,barcode:'123456'+n,category_id:null,is_featured:n===1,image_url:'https://hsmmbloouskqdnptiiad.supabase.co/storage/v1/object/public/product-images/'+n+'.webp',stock_quantity:3,base_price:12,options:{}}));
 await page.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(u.hostname==='127.0.0.1')return r.continue();
  if(u.pathname.includes('/storage/'))return r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"/>'});
  if(u.pathname.endsWith('/kinto_local_stores_public_v1'))return r.fulfill({json:[{id,store_name:'KINTO',status:'active',commission_rate:10,exchange_rate:1400}]});
  if(u.pathname.endsWith('/local_products')){
   if(u.searchParams.get('select')==='image_url')return r.fulfill({json:rows.map(({image_url})=>({image_url}))});
   reads++;
   return r.fulfill({json:rows});
  }
  return r.fulfill({json:[]});
 });
 await page.goto('/local-stores.html');
 await expect.poll(()=>page.evaluate(id=>!!sessionStorage.getItem('kinto-photo-hints:'+id),id)).toBe(true);
 await page.goto('/store.html?storeId='+id);
 await expect(page.locator('.local-v3-name')).toHaveCount(2);
 await expect(page.locator('.kfs-item img').first()).toHaveAttribute('src',rows[0].image_url);
 expect(reads).toBe(1);
});
