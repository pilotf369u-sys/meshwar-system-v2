const {test,expect}=require('@playwright/test');
const {readFileSync}=require('node:fs');
const path=require('node:path');

const root=path.resolve(__dirname,'../..');
const original=path.join(root,'js/kinto-bundle-ui-v93.js');
const dashboard=readFileSync(path.join(root,'dashboard.html'),'utf8');
const customerInvoiceEntry=dashboard.match(/^function openCustomerStockInvoiceV53\(index\).*$/m)?.[0];
const fixtures=()=>import('../../prototypes/kinto-g16-server-invoice/fixtures.mjs');
const service=()=>import('../../prototypes/kinto-g16-server-invoice/handler.mjs');

test('server and unchanged customer Chromium invoice agree on every supported fixture',async({page,context:browser})=>{
 expect(customerInvoiceEntry).toBeTruthy();
 const {context,invoiceCases,repository,switches,orderId,sessionToken,productId}=await fixtures();
 const {createLocalHandler}=await service();
 let snapshot;
 await browser.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.hostname==='fixture.test'&&url.pathname==='/customer'){
   await route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><button id="invoice">Invoice</button>'});
   return;
  }
  if(url.hostname==='hsmmbloouskqdnptiiad.supabase.co'){
   const fixturesByPath={'/rest/v1/orders':[snapshot.order],'/rest/v1/settings':[],'/rest/v1/local_products':snapshot.stock};
   if(Object.hasOwn(fixturesByPath,url.pathname)){
    await route.fulfill({json:fixturesByPath[url.pathname],headers:{'access-control-allow-origin':'*'}});
    return;
   }
  }
  await route.abort();
 });
 await page.goto('http://fixture.test/customer');
 await page.addScriptTag({path:original});
 await page.addScriptTag({content:customerInvoiceEntry});
 const browserCases=[...invoiceCases,['live inventory preview',{
  status:'تمت الموافقة',total_price:3000,details:{source:'local_store',product_id:productId,quantity:30}
 },null,false,'stock-preview']];
 for(const [name,patch,total,supported,kind] of browserCases){
  await test.step(name,async()=>{
   snapshot=context(patch);
   await page.evaluate(order=>{
    window.currentCustomerOrdersGlobal=[{...order,_kintoCustomerLoaded:true}];
    window.KintoOrderDataSessionV1={fetch:window.fetch.bind(window)};
    document.querySelector('#invoice').onclick=()=>window.openCustomerStockInvoiceV53(0);
   },snapshot.order);
   const popupEvent=page.waitForEvent('popup');
   await page.locator('#invoice').click();
   const popup=await popupEvent;
   await expect(popup.locator('main.invoice')).toBeVisible();
   const row=popup.locator('.card.totals .grand');
   const prepare=createLocalHandler({switches,repository:repository(snapshot)});
   const response=await prepare(new Request('http://127.0.0.1/g16/prepare',{method:'POST',
    body:JSON.stringify({order_id:orderId,session_token:sessionToken})}));
   const server=await response.json();
   if(supported){
    expect(response.status).toBe(200);
    expect(await row.locator('span').textContent()).toBe(server.label);
    expect(await row.locator('b').textContent()).toBe(server.total);
    expect(server.total).toBe(total);
   }else{
    expect(response.status).toBe(409);
    expect(server.message).toBeUndefined();
    if(kind==='stock-preview')await expect(row.locator('span')).toHaveText('الإجمالي حسب المتوفر حاليًا');
    else if(total)await expect(row.locator('b')).toHaveText(total);
    else {
     await expect(row).toHaveCount(0);
     await expect(popup.locator('.paid-goods-net')).toBeVisible();
    }
   }
   await popup.close();
  });
 }
});
