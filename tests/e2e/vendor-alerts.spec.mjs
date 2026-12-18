import {test,expect} from '@playwright/test';
import {installMocks,openVendor,frameWindow} from './helpers.mjs';

test('vendor order borders, contact and sound',async({page})=>{
 await installMocks(page);
 const vendor=await openVendor(page);
 const row=vendor.locator('#ordersBody tr').filter({hasText:'MW-5664'});
 await expect(row).toHaveCSS('outline-color','rgb(220, 20, 60)');
 await vendor.locator('[data-order-filter="pending"]').click();
 await expect(row).toHaveCSS('outline-style','none');
 await vendor.locator('[data-order-filter="all"]').click();
 await frameWindow(page,()=>{
   const order=window.MeshwarVendorRuntime.getOrders().find(o=>o.order_code==='MW-5664');
   window.MeshwarVendorRuntime.getStore().phone='07709999999';
   order.details.customer={phone:'٠٧٧٠١٢٣٤٥٦٧'};
   window.open=()=>({location:{replace:url=>window.contact=url}});
 });
 await vendor.locator("#vendorOrderSmartSearch").fill("MW-5664");
 await row.locator('.vendor-whatsapp').click();
 await expect(vendor.locator('#contactPhone')).toHaveText('07709999999');
 await vendor.locator('#merchantContact button[value="cancel"]').click();
 expect(await frameWindow(page,()=>window.contact)).toBeUndefined();
 await row.locator('.vendor-whatsapp').click();
 await vendor.locator('#openCustomerChat').click();
 expect(await frameWindow(page,()=>window.contact)).toBe('https://wa.me/9647701234567');
 for(const [status,stage] of [['تجهيز شحن','pending'],['تم الشحن','shipped'],['تم التسليم','']]){
   await frameWindow(page,status=>{
     window.MeshwarVendorRuntime.getOrders().find(o=>o.order_code==='MW-5664').status=status;
     window.renderVendorOrders();
   },status);
   await expect(row.locator('.vendor-whatsapp')).toHaveAttribute('data-stage',stage);
 }
 await expect(vendor.locator('#vendorSound')).toHaveAttribute('aria-pressed','true');
 expect(await frameWindow(page,()=>{
   const api=window.MeshwarVendorRuntime;
   let tones=0;
   const original=AudioContext.prototype.createOscillator;
   AudioContext.prototype.createOscillator=function(){tones++;return original.call(this)};
   const rows=api.getOrders();
   api.setOrders(rows);
   api.setOrders([...rows,{id:'new1'},{id:'new2'}]);
   api.setOrders([...rows,{id:'new1',status:'تم الشحن'}]);
   return tones;
 })).toBe(4);
});

test('contact uses the authorized segment customer',async({page})=>{
 await installMocks(page);
 const vendor=await openVendor(page,{authenticated:true});
 await frameWindow(page,()=>{
   window.open=()=>({location:{replace:url=>window.contact=url}});
 });
 await vendor.locator('#ordersBody tr').filter({hasText:'KN-009501'}).locator('.vendor-whatsapp').click();
 await expect(vendor.locator('#contactOrder')).toHaveText('KN-009501');
 await vendor.locator('#openCustomerChat').click();
 await expect.poll(()=>frameWindow(page,()=>window.contact)).toBe('https://wa.me/9647700000000');
});

test('store name and late indicator remain available across tabs',async({page})=>{
 await installMocks(page);
 const vendor=await openVendor(page);
 await expect(vendor.locator('#waitingOrders')).toContainText('KINTO | MeshWar E2E Store');
 await vendor.locator('#vendorTabBtn-products').click();
 await vendor.locator('#waitingOrders').click();
 await expect(vendor.locator('[data-order-filter="pending"]')).toHaveClass(/active/);
 await expect(vendor.locator('#wait-o-pending')).toHaveAttribute('data-age','0');
 await vendor.locator('#alertOptions summary').click();
 await vendor.locator('#orderTone').selectOption('soft');
 await vendor.locator('#testTone').click();
 await vendor.locator('#repeatTone').uncheck();
 await frameWindow(page,()=>{
  const api=window.MeshwarVendorRuntime;
  api.setOrders(api.getOrders().map(o=>({...o,status:'تم الشحن'})));
 });
 await expect(vendor.locator('#waitingOrders')).toBeHidden();
});

test('one and three minute reminders stop on acceptance',async({page})=>{
 await installMocks(page);
 await page.addInitScript(()=>{
  const schedule=window.setInterval;
  window.setInterval=(fn,ms,...rest)=>{
   if(fn.name==='tick'&&ms===5000)window.alertTick=fn;
   return schedule(fn,ms,...rest);
  };
 });
 const vendor=await openVendor(page);
 await vendor.locator('#alertOptions summary').click();
 await expect(vendor.locator('#vendorSound')).toHaveAttribute('aria-pressed','true');
 expect(await frameWindow(page,()=>{
   const api=window.MeshwarVendorRuntime,now=Date.now(),rows=api.getOrders();
   const counts=[];
   const original=AudioContext.prototype.createOscillator;
   let n=0;
   AudioContext.prototype.createOscillator=function(){n++;return original.call(this)};
   const fresh={id:'temp',created_at:new Date(now).toISOString(),status:'بانتظار الموافقة'};
   api.setOrders([fresh]);
   for(const seconds of [0,61,70,181,650]){
     Date.now=()=>now+seconds*1000;
     window.alertTick();
     counts.push(n);
   }
   api.setOrders([{...fresh,id:'new',created_at:new Date(now+650000).toISOString()}]);
   api.setOrders([{...fresh,id:'new',status:'تمت الموافقة'}]);
   Date.now=()=>now+900000;
   window.alertTick();
   counts.push(n);
   return counts;
 })).toEqual([2,4,4,6,6,8]);
});

test('admin sees overdue stores and response rates',async({page})=>{
 await page.setContent('<div class="active-section" id="orders"><h3>الطلبات</h3></div>');
 await page.evaluate(()=>{
   window.KintoAdminSessionV147={read:()=>({token:'admin'})};
   window.ensureCustomerSupabase=async()=>({rpc:async()=>({data:[{name:'متجر النور',store_id:'one',accepted:3,rejected:1,late:1,codes:['A20'],minutes:4}]})});
 });
 await page.addScriptTag({path:'js/admin-vendor-alerts.js'});
 await page.evaluate(()=>window.dispatchEvent(new Event('load')));
 await page.getByRole('button',{name:/متجر النور/}).click();
 await expect(page.locator('table')).toContainText('A20');
 await expect(page.locator('table')).toContainText('75٪');
});

test('notification opens only an order in the current merchant list',async({page})=>{
 await installMocks(page);
 const vendor=await openVendor(page,{authenticated:true});
 await expect(vendor.locator('#ordersBody')).toContainText('KN-009501');
 const link=async id=>{
   await page.evaluate(id=>history.replaceState({},'', '?vendorOrder='+encodeURIComponent(id)),id);
   await frameWindow(page,()=>{
     const api=window.MeshwarVendorRuntime;
     window.KintoDeviceAlerts.snapshot(api.getStore().id,api.getOrders());
   });
 };
 await link('not-in-this-store');
 await expect(vendor.locator('#vendorOrderDetailsModal')).toBeHidden();
 await link('global-e2e-1');
 await expect(vendor.locator('#vendorOrderDetailsModal')).toHaveClass(/flex/);
 await expect(vendor.frameLocator('#vendorStoreInvoiceFrame').locator('body')).toContainText('SIP-9501');
});

test('welcome plays sound even when notification permission is denied',async({page})=>{
 await installMocks(page);
 await page.addInitScript(()=>{
   window.asks=0;
   Notification.requestPermission=async()=>{window.asks++;return 'denied'};
 });
 const vendor=await openVendor(page);
 await expect(vendor.locator('#alertWelcome')).toBeVisible();
 expect(await frameWindow(page,()=>window.asks)).toBe(0);
 await vendor.locator('#startAlerts').click();
 await expect(vendor.locator('#vendorSound')).toHaveAttribute('aria-pressed','true');
 await expect(vendor.locator('#pushState')).toContainText('السماح');
 expect(await frameWindow(page,()=>window.asks)).toBe(1);
 await page.reload();
 await expect(vendor.locator('#ordersBody tr').first()).toBeAttached();
 await expect(vendor.locator('#alertWelcome')).toBeHidden();
});

test('desktop fallback notifies only on new orders when minimized',async({page})=>{
 await installMocks(page);
 await page.addInitScript(()=>{
   Object.defineProperty(Notification,'permission',{value:'granted'});
   Notification.requestPermission=async()=>'granted';
   window.alerts=[];
   const worker={active:true,pushManager:{getSubscription:async()=>null},showNotification:async(title,options)=>window.alerts.push([title,options.tag])};
   Object.defineProperty(navigator,'serviceWorker',{value:{register:async()=>worker,getRegistration:async()=>worker,ready:Promise.resolve(worker)}});
 });
 const vendor=await openVendor(page);
 await vendor.locator('#startAlerts').click();
 await expect(vendor.locator('#pushState')).toContainText('اللوحة مفتوحة');
 await frameWindow(page,()=>{
   const api=window.MeshwarVendorRuntime;
   Object.defineProperty(document,'hidden',{value:true});
   const rows=[...api.getOrders(),{id:'new-order',status:'جديد'}];
   api.setOrders(rows);api.setOrders(rows);
 });
 await expect.poll(()=>frameWindow(page,()=>window.alerts)).toEqual([['KINTO | MeshWar E2E Store','vendor-new-order']]);
});

test('loud chime has three stronger notes and persists after reload',async({page})=>{
 await installMocks(page);
 const vendor=await openVendor(page);
 await vendor.locator('#alertOptions summary').click();
 await frameWindow(page,()=>{
   window.peaks=[];
   const ramp=AudioParam.prototype.linearRampToValueAtTime;
   AudioParam.prototype.linearRampToValueAtTime=function(value,time){
     window.peaks.push(value);return ramp.call(this,value,time);
   };
 });
 for(const tone of ['soft','bell','loud']){
   await vendor.locator('#orderTone').selectOption(tone);
   await vendor.locator('#testTone').click();
 }
 await expect.poll(()=>frameWindow(page,()=>window.peaks)).toEqual([.16,.16,.16,.16,.42,.42,.42]);
 await page.reload();
 await expect(vendor.locator('#orderTone')).toHaveValue('loud');
});

test('confirmed segment with old timestamps rings on arrival, one and three minutes using the live interval',async({page})=>{
 await installMocks(page);
 const vendor=await openVendor(page,{authenticated:true});
 await vendor.locator('#alertOptions summary').click();
 await expect(vendor.locator('#vendorSound')).toHaveAttribute('aria-pressed','true');
 await frameWindow(page,()=>{
   const api=window.MeshwarVendorRuntime;
   const original=AudioContext.prototype.createOscillator;
   window.notes=0;
   AudioContext.prototype.createOscillator=function(){window.notes++;return original.call(this)};
   const now=Date.now();
   const segment=api.getOrders().find(o=>o._v95SegmentId);
   if(!segment)throw Error('missing segment');
   const paid={...segment,id:'seg-new',_v95SegmentId:'seg-new',_v95OrderId:'new-order',status:'بانتظار التسديد',confirmed_at:new Date(now-600000).toISOString()};
   window.goTo=sec=>{Date.now=()=>now+sec*1000};
   api.setOrders([paid]);
   window.refreshPaid=()=>api.setOrders([{...paid}]);
 });
 await expect(vendor.locator('#waitingOrders')).toContainText('(1)');
 expect(await frameWindow(page,()=>window.notes)).toBe(2);
 await frameWindow(page,()=>{window.goTo(40);window.refreshPaid()});
 expect(await frameWindow(page,()=>window.notes)).toBe(2);
 await frameWindow(page,()=>window.goTo(61));
 await expect.poll(()=>frameWindow(page,()=>window.notes),{timeout:9000}).toBe(4);
 await frameWindow(page,()=>window.goTo(181));
 await expect.poll(()=>frameWindow(page,()=>window.notes),{timeout:9000}).toBe(6);
 await frameWindow(page,()=>{
   const api=window.MeshwarVendorRuntime;
   const row=api.getOrders()[0];
   api.setOrders([{...row,status:'مخزن الشركة'}]);
 });
 await expect(vendor.locator('#waitingOrders')).toBeHidden();
});

test('merchant sees a paid segment after reconnecting without a realtime event',async({page})=>{
 await installMocks(page);
 const vendor=await openVendor(page,{authenticated:true});
 await expect(vendor.locator('#ordersBody tr').first()).toBeVisible();
 await frameWindow(page,()=>{
   const rt=window.MeshwarVendorRuntime,original=rt.sb.rpc.bind(rt.sb);
   const fresh={segment_id:'new-paid',order_id:'new-id',order_code:'KN-999192',
     store_status:'بانتظار التسديد',confirmed_at:new Date().toISOString(),
     items_preview:[{product_name:'New item',quantity:1}],quantity_total:1,subtotal_local:100,currency:'IQD'};
   window.fullLoads=0;
   rt.sb.rpc=async(name,args)=>{
     if(name==='vendor_list_order_segments'&&args.p_limit===1)return {data:[fresh]};
     if(name==='vendor_list_order_segments_v163'){
       window.fullLoads++;
       const old=await original('vendor_list_order_segments',args);
       return {data:[fresh,...old.data]};
     }
     return original(name,args);
   };
   window.dispatchEvent(new Event('online'));
 });
 const row=vendor.locator('#ordersBody tr').filter({hasText:'KN-999192'});
 await expect(row).toHaveCount(1);
 await expect(vendor.locator('#waitingOrders')).toContainText('KN-999192');
 await expect(row.locator('select[data-vendor-segment-status] option:checked')).toContainText('بانتظار موافقتك');
 await vendor.locator('[data-order-filter="pending"]').click();
 await expect(row).toBeVisible();
 const before=await frameWindow(page,()=>window.fullLoads);
 await frameWindow(page,()=>window.dispatchEvent(new Event('online')));
 expect(await frameWindow(page,()=>window.fullLoads)).toBe(before);
});
