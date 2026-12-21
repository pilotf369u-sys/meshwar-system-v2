import {test,expect} from '@playwright/test';
for(const width of [390,320,360,1280])test('store header '+width,async({page})=>{
 await page.setViewportSize({width,height:850});
 const id='11111111-1111-4111-8111-111111111111';
 const products=[2,1,0,7].map((n,i)=>({id:id.slice(0,-1)+i,store_id:id,product_name:i?'كريم لوريال النهاري':'L’ORÉAL PARIS Yeni YAŞ UZMANI KIRIŞIKLIK long product',description:'وصف المنتج',base_price:15,discount_price:i?null:12,stock_quantity:n,image_url:'/mock.svg',options:{}}));
 await page.route('**/*',r=>{
  const url=new URL(r.request().url()),path=url.pathname;
  if(path==='/mock.svg')return r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="white"/><rect x="50" y="70" width="200" height="150" fill="#d4b887"/><text x="70" y="130" font-size="36">KINTO</text></svg>'});
  if(url.hostname==='127.0.0.1')return r.continue();
  return r.fulfill({json:path.includes('local_products')?products:path.includes('stores_public')?[{id,store_name:'محلات الفواز',specialty:'سيارات',governorate:'الموصل',logo_url:'/mock.svg',status:'active',commission_rate:10,exchange_rate:1450}]:path.includes('review_summaries')?[{product_id:products[0].id,review_count:23,average_rating:4.8}]:[]});
 });
 await page.addInitScript(()=>sessionStorage.setItem('kinto_customer_review_session_v132',JSON.stringify({token:'mock'})));
 const actions=[];
 await page.route('**/customer_store_follow_v1',r=>{
   const a=r.request().postDataJSON().p_action;actions.push(a);
   return r.fulfill({json:{following:a==='enable',store_name:'محلات الفواز'}});
 });
 await page.goto('/store.html?storeId='+id);
 const hero=page.locator('.store-hero'),btn=hero.locator('#storeFollow button');
 await expect(btn).toHaveAttribute('aria-pressed','false');
 await expect(hero.locator('h1')).toContainText('الفواز');
 await hero.screenshot({path:'/tmp/head'+width+'.png'});
 const bounds=await hero.boundingBox();
 console.log(width,bounds.height);
 expect(await hero.evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBeTruthy();
 await btn.click();
 await expect(btn).toHaveAttribute('aria-pressed','true');
 await page.evaluate(()=>{
   const detail=document.createElement('div');detail.innerHTML='<div class="kinto-product-price"></div>';document.body.prepend(detail);
   detail.dispatchEvent(new CustomEvent('kinto:detail-open',{bubbles:true}));
 });
 const detail=page.locator('.kf-detail button');
 await expect(detail).toHaveAttribute('aria-pressed','true');
 await detail.click();
 await expect(btn).toHaveAttribute('aria-pressed','false');
 expect(actions).toEqual(['status','enable','disable']);
});
