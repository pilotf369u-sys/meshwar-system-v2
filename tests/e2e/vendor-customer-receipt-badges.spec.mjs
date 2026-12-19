import {test,expect} from '@playwright/test';
import {installMocks,openVendor,frameWindow} from './helpers.mjs';
for(const segments of [false,true])test('vendor receipt badge in actual '+(segments?'segment':'legacy')+' rows',async({page})=>{
 await page.setViewportSize(segments?{width:390,height:844}:{width:1200,height:800});
 await installMocks(page);
 await page.addInitScript(()=>{window.__E2E_CUSTOMER_RECEIPT_IDS=['o-paid','global-e2e-1']});
 const frame=await openVendor(page,{authenticated:segments});
 await frameWindow(page,()=>{
  // Persist the campaign in the mock source too: initial/background reads must retain it.
  const seeded=window.__MESH_E2E_DB.orders.find(o=>o.id==='o-paid');
  if(seeded)seeded.details={...(typeof seeded.details==='string'?JSON.parse(seeded.details):seeded.details),deal_campaign_id:'receipt-test-campaign'};
  const rt=window.MeshwarVendorRuntime;
  rt.setOrders(rt.getOrders().filter(o=>['o-paid','o-unpaid','global-e2e-1'].includes(o._v95OrderId||o.id)).map(o=>o.id==='o-paid'?{...o,details:{...(typeof o.details==='string'?JSON.parse(o.details):o.details),deal_campaign_id:'receipt-test-campaign'}}:o));
  window.renderVendorOrders();window.MeshwarVendorOrderIndicatorsV66?.decorate();
 });
 await expect(frame.locator('[data-vendor-order-id="o-paid"] .customer-receipt-confirmed')).toHaveCount(1);
 await expect(frame.locator('[data-vendor-order-id="o-unpaid"] .customer-receipt-confirmed')).toHaveCount(0);
 if(segments)await expect(frame.locator('[data-vendor-order-id="global-e2e-1"] .customer-receipt-confirmed')).toHaveCount(1);
 await expect(frame.locator('[data-vendor-order-id="o-paid"] .kinto-order-indicators')).toContainText('🎁');
 await frame.locator('[data-vendor-order-id="o-paid"] .customer-receipt-confirmed').click();
 await expect(frame.getByRole('tooltip')).toContainText('أكّد العميل');
 const calls=await frameWindow(page,()=>window.__MESH_E2E_RPC_CALLS.filter(c=>c.name==='vendor_customer_receipts_v1'));
 expect(calls.length).toBeGreaterThan(0);
 expect(calls.every(c=>!c.args.p_order_ids.includes('seg-e2e-1')&&!('p_role' in c.args))).toBe(true);
 // Receipt updates leave an in-progress status choice untouched.
 await frameWindow(page,()=>{
  const select=document.querySelector('[data-vendor-segment-status]');
  if(select){select.value='تم الشحن';select.dataset.receiptTestValue=select.value}
  document.body.appendChild(document.createElement('aside'));
 });
 if(segments)await expect(frame.locator('[data-vendor-segment-status]').first()).toHaveValue('تم الشحن');
});

for(const mobile of [true,false])test('delivered receipt filters and live counts '+(mobile?'mobile':'desktop'),async({page})=>{
 await page.setViewportSize(mobile?{width:390,height:844}:{width:1280,height:800});
 await installMocks(page);
 await page.addInitScript(()=>{
  window.__E2E_CUSTOMER_RECEIPT_IDS=['o-paid'];
  const interval=window.setInterval;
  window.setInterval=(fn,ms,...args)=>{
   if(ms===30000&&String(fn).includes('stamp='))window.pollReceipts=fn;
   return interval(fn,ms,...args);
  };
 });
 const f=await openVendor(page,{authenticated:mobile});
 const count=k=>f.locator('[data-order-count="'+k+'"]');
 const button=k=>f.locator('[data-order-filter="'+k+'"]');
 await expect(count('received')).toHaveText('1');
 await expect(count('awaitingReceipt')).toHaveText('1');
 await expect(count('delivered')).toHaveText('2');
 await button('received').click();
 await expect(f.locator('#ordersBody [data-vendor-order-id]')).toHaveCount(1);
 const code=f.locator('[data-vendor-order-id="o-paid"] [data-label="رقم الطلب"]');
 await expect(code.locator('.font-bold')).toHaveText('MW-5666');
 await code.locator('.customer-receipt-confirmed').click();
 await expect(f.getByRole('tooltip')).toContainText(/٢٠٢٦|2026/);
 await button('awaitingReceipt').click();
 await expect(f.locator('[data-vendor-order-id="o-unpaid"]')).toBeVisible();
 await frameWindow(page,async()=>{window.__E2E_CUSTOMER_RECEIPT_IDS.push('o-unpaid');window.pollReceipts()});
 await expect(count('awaitingReceipt')).toHaveText('0');
 await expect(count('received')).toHaveText('2');
 await expect(f.locator('#ordersBody [data-vendor-order-id]')).toHaveCount(0);
 await button('delivered').click();
 await expect(f.locator('#ordersBody .customer-receipt-confirmed')).toHaveCount(2);
});
