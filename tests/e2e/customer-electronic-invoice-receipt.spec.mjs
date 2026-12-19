import {test,expect} from '@playwright/test';
import fs from 'node:fs';
const html=fs.readFileSync('dashboard.html','utf8');
const functions=['parseOrderDetails','customerDecisionPageStyle','customerReceiptState','confirmCustomerReceipt','openCustomerReviewsFromInvoice','appendCustomerDeliveryPage'].map(name=>html.split('\n').find(line=>line.startsWith('function '+name+'(')||line.startsWith('async function '+name+'('))).join('\n');
for(const mobile of [false,true])test(`electronic invoice receipt and review ${mobile?'mobile':'desktop'}`,async({page})=>{
 await page.setViewportSize(mobile?{width:390,height:844}:{width:1200,height:900});
 await page.goto('/');
 await page.setContent('<button class="review-tab-btn">تقييماتي</button><main class="invoice"><div class="actions">طباعة</div></main>');
 await page.evaluate(()=>{
  window.currentCustomerOrdersGlobal=[];window.calls=[];window.receipt={confirmed:false};window.failConfirm=false;
  window.KintoCustomerSessionV150={read:()=>({token:'test-session'})};
  window.ensureCustomerPortalSupabase=async()=>({rpc:async(name,args)=>{calls.push({name,args});if(name==='customer_confirm_order_receipt_v60'){if(failConfirm)return {error:{message:'rejected'}};receipt={confirmed:true};}return {data:receipt}}});
  window.KintoBundleV93={printInvoice:async()=>window};
  document.querySelector('.review-tab-btn').onclick=()=>window.reviewOpened=true;
  window.close=()=>{};Object.defineProperty(window,'opener',{value:window,configurable:true});
 });
 await page.evaluate(css=>{
   const style=document.createElement('style');style.id='customerGuidance';style.textContent=css;document.head.append(style);
 },html.split('<style id="customerGuidance">')[1].split('</style>')[0]);
 await page.addScriptTag({content:functions});
 await page.addScriptTag({path:'js/customer-invoice-receipt.js'});
 await page.evaluate(()=>KintoBundleV93.printInvoice({id:'paid-order',status:'تم الشحن'}));
 await expect(page.locator('.customer-delivery-confirm')).toHaveCount(0);
 await page.evaluate(()=>KintoBundleV93.printInvoice({id:'paid-order',status:'تم التسليم'}));
 await expect(page.locator('.customer-delivery-confirm')).toBeVisible();
 await expect(page.locator('.customer-delivery-review')).toHaveCount(0);
 expect(await page.locator('.customer-delivery-confirm').evaluate(el=>getComputedStyle(el,'::after').getPropertyValue('animation-name'))).toBe('kintoGuide');
 await page.emulateMedia({reducedMotion:'reduce'});
 expect(await page.locator('.customer-delivery-confirm').evaluate(el=>getComputedStyle(el,'::after').getPropertyValue('animation-name'))).toBe('none');
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.evaluate(()=>window.failConfirm=true);
 page.once('dialog',dialog=>dialog.accept());
 await page.locator('.customer-delivery-confirm').click();
 await expect(page.locator('.customer-delivery-confirm')).toBeEnabled();
 await expect(page.locator('.customer-delivery-review')).toHaveCount(0);
 await page.evaluate(()=>window.failConfirm=false);
 // No index lookup: this order is from My Payments and absent from the My Orders array.
 await page.locator('.customer-delivery-confirm').click();
 await expect(page.locator('.customer-delivery-review')).toBeVisible();
 expect(await page.locator('.customer-delivery-review').evaluate(el=>getComputedStyle(el,'::after').getPropertyValue('animation-iteration-count'))).toBe('2');
 await expect(page.locator('#customerDeliveryConfirmation')).toContainText('رأيك يسعدنا');
 await expect(page.locator('.customer-delivery-confirm')).toHaveCount(0);
 expect(await page.evaluate(()=>calls.find(c=>c.name==='customer_confirm_order_receipt_v60').args)).toEqual({p_session_token:'test-session',p_order_id:'paid-order'});
 await page.evaluate(()=>KintoBundleV93.printInvoice({id:'paid-order',status:'تم التسليم'}));
 await expect(page.locator('#customerDeliveryConfirmation')).toHaveCount(1);
 await page.locator('.customer-delivery-review').click();
 expect(await page.evaluate(()=>reviewOpened)).toBe(true);
});

test('shows only attached photos and resolves private proof when opened',async({page})=>{
 await page.goto('/');
 await page.setContent('<main class="invoice"><header class="invoice-head"></header><div class="actions">طباعة</div></main>');
 await page.evaluate(()=>{
  window.KintoBundleV93={printInvoice:async()=>window};
  window.resolved=[];
  window.KintoAttachmentAccessV1={resolve:async url=>{
   resolved.push(url);
   return 'https://example.test/signed.jpg';
  }};
 });
 await page.route('https://example.test/signed.jpg',route=>route.fulfill({
  contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'
 }));
 await page.evaluate(css=>{
   const style=document.createElement('style');style.id='customerGuidance';style.textContent=css;document.head.append(style);
 },html.split('<style id="customerGuidance">')[1].split('</style>')[0]);
 await page.addScriptTag({content:functions});
 await page.addScriptTag({path:'js/customer-invoice-receipt.js'});
 await page.evaluate(()=>KintoBundleV93.printInvoice({id:'order'}));
 await expect(page.locator('.customer-invoice-photos')).toHaveCount(0);
 await page.evaluate(()=>KintoBundleV93.printInvoice({
  id:'order',details:JSON.stringify({proof_of_delivery_url:'https://example.test/proof.jpg'})
 }));
 await expect(page.getByRole('button',{name:'عرض صورة الطرد'})).toHaveCount(0);
 expect(await page.evaluate(()=>resolved)).toEqual([]);
 await page.getByRole('button',{name:'عرض صورة إثبات التسليم'}).click();
 await expect(page.getByRole('dialog')).toBeVisible();
 await expect(page.getByRole('img',{name:'صورة إثبات التسليم'})).toHaveAttribute('src','https://example.test/signed.jpg');
 expect(await page.evaluate(()=>resolved)).toEqual(['https://example.test/proof.jpg']);
 await page.getByRole('button',{name:'إغلاق'}).click();
 await expect(page.getByRole('dialog')).toBeHidden();

 await page.evaluate(()=>{
  document.querySelector('.customer-invoice-photos').remove();
  return KintoBundleV93.printInvoice({id:'order',parcel_image_url:'https://example.test/parcel.jpg',
   delivery_proof_url:'https://example.test/proof.jpg'});
 });
 await expect(page.locator('.customer-invoice-photos > button')).toHaveCount(2);
});

for(const width of [360,1200])test('delivered card receipt '+width,async({page})=>{
 await page.setViewportSize({width,height:820});
 await page.setContent('<section id="activeOrders"><table><tbody id="activeOrdersTableBody"></tbody></table></section>');
 await page.addStyleTag({path:'css/customer-mobile-commerce-v178.css'});
 await page.addStyleTag({content:html.split('<style id="customerGuidance">')[1].split('</style>')[0]});
 await page.addScriptTag({content:functions});
 await page.addScriptTag({path:'js/customer-card-receipt.js'});
 await page.addScriptTag({content:`
 const currentCustomerOrdersGlobal=['new','done','shipping'].map(id=>({id,status:id==='shipping'?'تم الشحن':'تم التسليم'}));
 const getOrderQuantity=()=>1,escapeHtml=String,orderStatusStyle=()=>['red','white'],customerOrderMoneyBreakdown=()=>({grandTotal:1}),
 customerDecisionHtml=()=>'---',siparisDisplayHtml=()=>'',getOrderSiparisNo=()=>'',getOrderParcelsCount=()=>1;
 ${html.slice(html.indexOf('function activeOrderRow('),html.indexOf('function customerHistoryMoneyHtml('))}
 window.saved=[];
 window.KintoCustomerSessionV150={read:()=>({token:'test'})};
 window.ensureCustomerPortalSupabase=async()=>({rpc:async(name,args)=>{
   if(name==='customer_confirm_order_receipt_v60')saved.push(args.p_order_id);
   return {data:{confirmed:args.p_order_id==='done'||saved.includes(args.p_order_id)}};
 }});
 window.KintoCustomerReviewsV135={hasPendingReview:id=>id==='new',activateReviewsTab:()=>window.review=true};
 document.querySelector('tbody').innerHTML=currentCustomerOrdersGlobal.map(activeOrderRow).join('');
 KintoCardReceipt.refresh();
 `});
 const button=page.locator('.card-confirm');
 await expect(button).toHaveCount(1);
 await expect(button).toBeVisible();
 await expect(page.locator('tr').nth(1)).toContainText('أكّدت الاستلام');
 await expect(page.locator('tr').nth(2).locator('.receipt-step')).toHaveCount(0);
 expect(await button.evaluate(b=>getComputedStyle(b,'::after').animationName)).toBe('kintoGuide');
 await page.evaluate(()=>{
   window.currentCustomerCloud={};
   window.KintoBundleV93={printInvoice:async order=>{
     const popup=window.open('','_blank');
     popup.document.body.innerHTML='<main class="invoice"><strong>'+order.id+'</strong></main>';
     return popup;
   }};
   currentCustomerOrdersGlobal.reverse();
 });
 await page.addScriptTag({path:'js/customer-invoice-receipt.js'});
 await page.addScriptTag({path:'js/customer-my-orders-paid-invoice.js'});
 const open=async()=>{
   const [popup]=await Promise.all([page.waitForEvent('popup'),button.click()]);
   await expect(popup.locator('strong')).toHaveText('new');
   await expect(popup.locator('.customer-delivery-confirm')).toBeVisible();
   return popup;
 };
 const first=await open();
 await first.close();
 expect(await page.evaluate(()=>saved)).toEqual([]);
 const invoice=await open();
 await invoice.locator('.customer-delivery-confirm').click();
 await expect(invoice.locator('.customer-delivery-review')).toBeVisible();
 await invoice.close();
 await expect(page.locator('.card-review')).toBeVisible();
 await expect(button).toHaveCount(0);
 expect(await page.evaluate(()=>saved)).toEqual(['new']);
 await page.locator('.card-review').click();
 expect(await page.evaluate(()=>window.review)).toBe(true);
});
