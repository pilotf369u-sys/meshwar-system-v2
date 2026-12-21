import {test,expect} from '@playwright/test';
import {installMocks,openVendor,frameWindow} from './helpers.mjs';
for(const width of [390,1280])test('store visit report '+width,async({page})=>{
 await page.setViewportSize({width,height:850});await installMocks(page);
 const v=await openVendor(page,{authenticated:true});
 await frameWindow(page,()=>{
   const rt=window.MeshwarVendorRuntime,prior=rt.sb.rpc.bind(rt.sb);
   window.calls=0;
   rt.sb.rpc=(k,a)=>{
     if(k!=='kinto_store_traffic_v1')return prior(k,a);
     if(++window.calls===2)return {error:{message:'offline'}};
     const today={total:5,unique:1,previous:4,ads:2};
     return {data:{store:rt.getStore().id,day:'2026-12-23',periods:{today,yesterday:{...today,total:4,previous:0},week:{...today,total:9},month:{...today,total:19}}}};
   };
   window.setVendorTab('growth');
 });
 const box=v.locator('#storeTraffic');
 expect(await frameWindow(page,()=>window.calls)).toBe(0);
 await box.locator('summary').click();
 await expect(box.locator('strong')).toHaveText(['5','1','2','+25.0%']);
 await box.locator('[value=yesterday]').click();
 await expect(box.locator('strong').last()).toHaveText('—');
 await box.locator('[value=week]').click();
 await expect(box.locator('strong').first()).toHaveText('9');
 await box.locator('[value=month]').click();
 await expect(box.locator('strong').first()).toHaveText('19');
 expect(await frameWindow(page,()=>window.calls)).toBe(1);
 await box.locator('.reload').click();
 await expect(box.locator('[role=status]')).toContainText('تعذر');
 await expect(box.locator('strong').first()).toHaveText('19');
 await frameWindow(page,()=>window.setVendorTab('products'));
 await expect(box.locator('strong').first()).toHaveText('—');
});
test('repeat entries share visitor, reload shares entry',async({page})=>{
 await page.goto('/robots.txt');
 const script=async()=>{
   await page.evaluate(()=>{
     window.__KINTO_STORE_ID__='11111111-1111-4111-8111-111111111111';
     window.fetch=async(_,o)=>{window.entry=JSON.parse(o.body)};
   });
   await page.addScriptTag({path:'js/store-visits-v171.js'});
   return page.evaluate(()=>window.entry);
 };
 const first=await script(),second=await script();
 expect(first.p_browser_id).toBe(second.p_browser_id);
 expect(first.p_session_id).not.toBe(second.p_session_id);
 await page.reload();
 expect((await script()).p_session_id).toBe(second.p_session_id);
});
