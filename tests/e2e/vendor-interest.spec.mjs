import {test,expect} from '@playwright/test';
import {installMocks,openVendor,frameWindow} from './helpers.mjs';
for(const width of [390,1280])test('vendor interest '+width,async({page})=>{
 await page.setViewportSize({width,height:850});await installMocks(page);
 const v=await openVendor(page,{authenticated:true});
 await frameWindow(page,()=>{
   const rt=window.MeshwarVendorRuntime,prior=rt.sb.rpc.bind(rt.sb);
   window.interestCalls=0;
   rt.sb.rpc=(k,a)=>{
     if(k!=='kinto_vendor_interest_v1')return prior(k,a);
     window.interestCalls++;
     if(window.interestCalls===2)return {error:{message:'offline'}};
     return {data:{store:rt.getStore().id,items:[{id:'a',barcode:'123',name:'Coffee',favorites:3,waiting:1,viewers:2},{id:'b',name:'Tea',favorites:1,waiting:4,viewers:8}]}};
   };
   window.setVendorTab('growth');
 });
 const box=v.locator('#productInterest');
 expect(await frameWindow(page,()=>window.interestCalls)).toBe(0);
 await box.locator('summary').click();
 await expect(box.locator('li').first()).toContainText('Coffee');
 await box.locator('[data-key=waiting]').click();
 await expect(box.locator('li').first()).toContainText('Tea');
 await box.locator('[data-key=viewers]').click();
 await expect(box.locator('strong').first()).toHaveText('8');
 await box.locator('input').fill('123');
 await expect(box.locator('strong')).toHaveText('2');
 expect(await frameWindow(page,()=>window.interestCalls)).toBe(1);
 await box.locator('.refresh').click();
 await expect(box.locator('strong')).toHaveText('2');
 await expect(box.locator('[role=status]')).toContainText('تعذر');
 await frameWindow(page,()=>window.setVendorTab('products'));
 await expect(box.locator('li')).toHaveCount(0);
});
test('only signed-in detail opens count, once per product and account',async({page})=>{
 await page.goto('/robots.txt');
 await page.route('**/kinto_product_view_v1',r=>r.fulfill({json:null}));
 await page.addScriptTag({path:'js/product-view.js'});
 expect(await page.evaluate(()=>{
  const ids=[];window.fetch=async(_,o)=>{ids.push(JSON.parse(o.body).p_product_id);return {ok:true}};
  const open=id=>document.dispatchEvent(new CustomEvent('kinto:detail-open',{detail:{id}}));
  open('guest');let token='1';window.KintoCustomerSessionV150={read:()=>({token})};
  open('a');open('a');open('b');token='2';open('a');return ids;
 })).toEqual(['a','b','a']);
});
