import {test,expect} from '@playwright/test';
test.use({hasTouch:true,isMobile:true,viewport:{width:390,height:844}});
test('featured strip allows vertical drags, stops offscreen and resumes',async({page})=>{
 await page.route('**/fixture?*',r=>r.fulfill({contentType:'text/html',body:`<!doctype html><html dir="rtl"><meta name="viewport" content="width=device-width"><body style="padding-top:320px;height:3000px"><div id="localStoreProductsGrid"></div>
 <script>window.kintoOpeningCatalog=()=>Array.from({length:10},(_,i)=>({id:i+1,is_featured:true,image_url:'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs='}))</script>
 <script src="/js/kinto-featured-products-strip-v1.js"></script></body></html>`}));
 await page.goto('/fixture?storeId=1');
 const row=page.locator('.kfs-row');
 const x=()=>row.evaluate(e=>Math.abs(e.scrollLeft));
 await expect.poll(x).toBeGreaterThan(2);
 const client=await page.context().newCDPSession(page);
 const box=await row.boundingBox();
 for(let i=0;i<=12;i++){
  await client.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:[{x:180,y:box.y+40-i*20}]});
  await page.waitForTimeout(18);
 }
 await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 const moved=await page.evaluate(()=>scrollY);
 console.log('vertical distance',moved);
 expect(moved).toBeGreaterThan(100);
 await page.evaluate(()=>scrollTo(0,1500));
 await page.waitForTimeout(1100);
 const paused=await x();
 await page.waitForTimeout(250);
 expect(await x()).toBe(paused);
 await page.evaluate(()=>scrollTo(0,0));
 await expect.poll(x).not.toBe(paused);
});
