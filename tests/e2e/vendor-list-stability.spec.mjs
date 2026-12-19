import {test,expect} from '@playwright/test';
import {installMocks,openVendor,frameWindow} from './helpers.mjs';

for(const key of ['orders','products']){
 test(key+' keeps a late filter match visible across pages',async({page})=>{
  await page.goto('/__vendor_performance_fixture__');
  await page.setContent(`<section id="vendorTab-${key}"><div class="vendor-table-wrap"><table><tbody id="${key}Body">${'<tr><td>item</td></tr>'.repeat(21)}</tbody></table></div></section><div id="mwCatList"></div>`);
  await page.addScriptTag({path:'js/vendor-theme-pagination-v16.js'});
  await page.evaluate(()=>window.MeshwarVendorThemePaginationV16.install(window));
  await page.waitForTimeout(500);
  await page.evaluate(()=>document.querySelectorAll('tr').forEach((row,i)=>row.style.display=i===20?'':'none'));
  await expect(page.locator('tr').last()).toBeVisible({timeout:1200});
  await expect(page.locator(`#mwVendorPager-${key} [data-pager-info]`)).toContainText('1–1');
 });
}

test('a failed or malformed refresh keeps the current merchant lists',async({page})=>{
 await installMocks(page);
 const vendor=await openVendor(page,{authenticated:true});
 for(const selector of ['#ordersBody tr','#productsBody tr'])await expect(vendor.locator(selector).first()).toBeAttached();
 const result=await frameWindow(page,async()=>{
  const rt=window.MeshwarVendorRuntime;
  const before=['ordersBody','productsBody'].map(id=>document.getElementById(id).firstElementChild);
  const rpc=rt.sb.rpc,from=rt.sb.from;
  rt.sb.rpc=async name=>name.includes('list_order_segments')?{data:null,error:null}:rpc(name,{});
  rt.sb.from=name=>name==='local_products'?{select:()=>({eq:()=>({order:async()=>({data:null,error:null})})})}:from(name);
  await Promise.all([window.loadOrders(),rt.loadProducts()]);
  return before.map(row=>row?.isConnected);
 });
 expect(result).toEqual([true,true]);
});

test('slow responses retain rows until a valid empty result wins',async({page})=>{
 await installMocks(page);
 const vendor=await openVendor(page,{authenticated:true});
 for(const selector of ['#ordersBody tr','#productsBody tr'])await expect(vendor.locator(selector).first()).toBeAttached();
 const outcome=await frameWindow(page,async()=>{
  const rt=window.MeshwarVendorRuntime,db=window.__MESH_E2E_DB;
  const old=rt.getProducts().slice(),from=rt.sb.from,rpc=rt.sb.rpc;
  let release;
  const gate=new Promise(resolve=>release=resolve);
  rt.sb.from=name=>name==='local_products'?{select:()=>({eq:()=>({order:async()=>{await gate;return {data:old}}})})}:from(name);
  rt.sb.rpc=async(...args)=>{if(args[0]==='vendor_list_order_segments_v163')await gate;return rpc(...args)};
  db.orders=[];db.order_store_segments=[];
  const pending=Promise.all([rt.loadProducts(),window.loadOrders()]);
  await new Promise(resolve=>setTimeout(resolve,300));
  const retained=['ordersBody','productsBody'].every(id=>document.getElementById(id).querySelector('tr'));
  rt.sb.from=from;
  db.local_products=[];
  await rt.loadProducts();
  release();await pending;
  return [retained,rt.getProducts().length,rt.getOrders().length];
 });
 expect(outcome).toEqual([true,0,0]);
});

test('reordered snapshot keys do not trigger bulk product writes',async({page})=>{
 await installMocks(page);
 const vendor=await openVendor(page);
 await expect(vendor.locator('#productsBody tr').first()).toBeAttached();
 const counts=await frameWindow(page,async()=>{
  const rt=window.MeshwarVendorRuntime,store=rt.getStore(),rows=window.__MESH_E2E_DB.local_products;
  for(const row of rows){
   const snapshot=window.MeshwarLocalPricing.pricingSnapshot(row.discount_price??row.base_price,store.commission_rate,store.exchange_rate,store.exchange_target_currency);
   row.options={...row.options,pricing:Object.fromEntries(Object.entries(snapshot).reverse())};
  }
  const from=rt.sb.from;
  let writes=0;
  rt.sb.from=name=>{
   const query=from(name);
   if(name==='local_products')query.update=()=>{writes++;throw Error('unexpected price write')};
   return query;
  };
  await rt.loadProducts();
  return [rt.getProducts().length,writes];
 });
 expect(counts[0]).toBeGreaterThan(0);
 expect(counts[1]).toBe(0);
});
