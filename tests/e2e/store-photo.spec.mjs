import {test,expect} from '@playwright/test';
for(const width of [390,320,1280])test('store product cards '+width,async({page})=>{
 await page.setViewportSize({width,height:850});
 const id='11111111-1111-4111-8111-111111111111';
 const products=[2,1,0,7].map((n,i)=>({id:id.slice(0,-1)+i,store_id:id,product_name:i?'كريم لوريال النهاري':'L’ORÉAL PARIS Yeni YAŞ UZMANI KIRIŞIKLIK long product',description:'وصف المنتج',base_price:15,discount_price:i?null:12,stock_quantity:n,image_url:'/mock.svg',options:{}}));
 await page.route('**/*',r=>{
  const url=new URL(r.request().url()),path=url.pathname;
  if(path==='/mock.svg')return r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="white"/><rect x="50" y="70" width="200" height="150" fill="#d4b887"/><text x="70" y="130" font-size="36">KINTO</text></svg>'});
  if(url.hostname==='127.0.0.1')return r.continue();
  return r.fulfill({json:path.includes('local_products')?products:path.includes('stores_public')?[{id,store_name:'متجر',status:'active',commission_rate:10,exchange_rate:1450}]:path.includes('review_summaries')?[{product_id:products[0].id,review_count:8,average_rating:4.8}]:[]});
 });
 await page.goto('/store.html?storeId='+id);
 const grid=page.locator('#localStoreProductsGrid'),cards=grid.locator('.local-v3-card'),first=cards.first();
 await expect(cards).toHaveCount(4);
 await expect(first.locator('.kinto-rating-stars')).toBeVisible();
 await expect(first.locator('.kinto-product-share')).toBeVisible();
 await expect(first.locator('.kinto-favorite-btn')).toBeVisible();
 await expect(first.locator('.local-v3-img')).toHaveCSS('object-fit','contain');
 await expect(first.locator('.local-v3-desc')).toBeHidden();
 const dimensions=await first.evaluate(c=>{
  const rect=selector=>c.querySelector(selector).getBoundingClientRect();
  return {height:c.offsetHeight,image:rect('.local-v3-img').height,
    gap:rect('.local-v3-discount-badge').left-rect('.local-v3-low-stock').right};
 });
 expect(dimensions.gap).toBeGreaterThanOrEqual(0);
 if(width===390){expect(dimensions.height).toBeLessThan(370);expect(dimensions.image).toBeGreaterThan(160)}
 if(width<500)expect((await cards.nth(1).boundingBox()).y).toBeCloseTo((await first.boundingBox()).y,0);
 for(const card of await cards.all()){
  expect(await card.evaluate(c=>{
   const rect=s=>c.querySelector(s).getBoundingClientRect();
   const image=rect('.local-v3-img'),order=rect('.local-v3-order');
   const heart=rect('.kinto-favorite-btn'),share=rect('.kinto-product-share');
   const badges=c.querySelector('.kinto-photo-labels')?.getBoundingClientRect();
   return heart.right<=order.left && order.right<=share.left &&
    heart.top>=image.bottom && share.top>=image.bottom &&
    Math.abs(order.top-share.top)<2 && (!badges||badges.top>=image.bottom-1);
  })).toBe(true);
 }
 await grid.screenshot({path:test.info().outputPath('cards.png')});
 console.log(width,await first.evaluate(c=>[c.offsetHeight,c.offsetWidth,c.querySelector('.local-v3-img').offsetHeight]));
 await expect(first.locator('.local-v3-discount-badge')).toHaveCount(1);
 await expect(first.locator('.local-v3-low-stock')).toContainText('متبقي 2');
 await expect(first.locator('.local-v3-order')).toHaveText('عرض المنتج');
 await expect(cards.nth(2).locator('.local-v3-order')).toBeDisabled();
 await expect(cards.nth(1).locator('.kinto-rating-summary')).toBeHidden();
 await expect(first.locator('.kinto-rating-summary')).toContainText('4.8');
 await first.locator('.kinto-product-share').click();
 await expect(page.locator('.kinto-share-dialog')).toBeVisible();
 await expect(page.locator('.kinto-share-whatsapp')).toHaveAttribute('href',/productId/);
 await page.locator('.kinto-share-close').click();
 await first.locator(width===320?'.local-v3-order':width===390?'.local-v3-img':'.local-v3-name').click();
 await expect(page.locator('#kintoProductTitle')).toContainText('KIRIŞIKLIK');
 await expect(page.locator('.kinto-product-description')).toContainText('وصف المنتج');
 await expect(page.locator('.kinto-product-price')).toContainText('التوصيل');
});
