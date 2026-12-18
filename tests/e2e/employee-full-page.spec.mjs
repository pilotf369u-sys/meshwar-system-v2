import {test,expect} from '@playwright/test';
const eid='00000000-0000-4000-8000-000000000010';
for(const coupon of [false,true])for(const mobile of [false,true])test(`employee full shell loads orders (${mobile?'mobile':'desktop'}, coupon=${coupon})`,async({page})=>{
 if(mobile)await page.setViewportSize({width:393,height:851});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 await page.addInitScript(({eid})=>{sessionStorage.setItem('kinto_employee_session_v143',JSON.stringify({token:'fullpage-test-token',expiresAt:'2099-01-01',employee:{id:eid}}))},{eid});
 await page.route('**/*',async route=>{
  const u=route.request().url();if(u.startsWith('http://127.0.0.1:4173'))return route.continue();
  if(u.includes('@supabase/supabase-js@2/+esm'))return route.fulfill({contentType:'text/javascript',body:`export function createClient(){
  const rows=[{id:'00000000-0000-4000-8000-000000000020',order_code:'KN-FULLPAGE',customer_id:'c1',customer_name:'Test customer',status:'انتظار رد الموظف',total_price:${coupon?46000:100},reward_discount_amount:${coupon?3000:0},reward_discount_currency:'IQD',currency:'IQD',details:${coupon?JSON.stringify(JSON.stringify({customer_location:{country:'العراق',province:'أربيل'}})):"'{}'"},created_at:'2026-10-17'}];
  class Query{constructor(table){this.table=table}select(){return this}order(){return this}limit(){return this}in(){return this}eq(){return this}or(){return this}range(){return this}then(a,b){return Promise.resolve({data:this.table==='orders'?rows:[],count:this.table==='orders'?rows.length:0,error:null}).then(a,b)}}
  return {from:t=>new Query(t),rpc:async(name,args)=>{if(name==='kinto_employee_tasks_v1'){
    window.taskTime??=Date.now();
    window.task??={id:rows[0].id,code:'KN-FULLPAGE',kind:'reply',revision:'1',since:new Date(window.taskTime).toISOString()};
    return {data:{actor:'${eid}',tasks:[window.task],server_time:new Date(window.taskTime).toISOString()}}
  }
  if(name==='kinto_employee_task_action_v1'){
    const t=window.task;
    if(args.p_action==='take')t.holder='${eid}';
    if(args.p_action==='proof')t.kind='proof';
    if(args.p_action==='release')t.holder=null;
    t.revision+='1';return {data:null}
  }
  if(name==='employee_session_identity_v143')return {data:{ok:true,employee:{id:'${eid}',name:'Test employee',role:' موظف',permissions:{orders:true,branches:true,pricing:true,rewards:true}}}};if(name==='kinto_staff_directory_session_v1')return {data:[]};if(name==='kinto_customer_directory_session_v1')return {data:{rows:[{id:'c1',name:'Test customer',code:'C1',country:'تركيا',state:'إسطنبول'}],count:1}};if(name==='employee_chat_list_v61')return {data:{items:[]}};return {data:{}}},channel:()=>({on(){return this},subscribe(){return this}})}
 }`});
  if(u.includes('jsbarcode'))return route.fulfill({contentType:'text/javascript',body:'window.JsBarcode=()=>{}'});
  return route.abort();
 });
 await page.goto('/external-shipping-shell.html?screen=employee&employeeId='+eid);
 const frame=page.frameLocator('#app');
 await expect(frame.locator('#pipelineOrdersBody')).toContainText('KN-FULLPAGE',{timeout:12000});
 await expect(frame.locator('#count-all')).toHaveText('1');
 await expect(frame.locator('#employeeIdentity')).toContainText('Test employee');
 if(coupon){await expect(frame.locator('#price-00000000-0000-4000-8000-000000000020')).toHaveValue('46000');await expect(frame.locator('.collect-due')).toContainText('43000.00')}
 const panel=frame.locator('#staffTasks');
 await expect(panel).toBeVisible();
 await expect(panel.locator('[data-list=reply]')).toContainText('(1)');
 const row=frame.locator('#pipelineOrdersBody tr[data-task-order]').first();
 await expect(row).toHaveAttribute('data-task-kind','reply');
 const checks=await row.evaluate(el=>{
   const win=el.ownerDocument.defaultView;
   function render(status,approved){
     const holder=el.ownerDocument.createElement('tbody');
     holder.innerHTML=win.orderRowHtml({id:'demo',status,created_at:'2026-01-01T00:00:00Z',
       local_customer_first:true,local_customer_approved_at:approved,currency:'IQD',total_price:100,details:'{}'});
     const select=holder.querySelector('select[id^="status-"]');
     return [select.disabled,holder.querySelector('button[onclick^="saveOrderRow"]').disabled,
       holder.querySelector('[data-task-start]')?.dataset.taskStart||null,
       [...select.options].some(x=>x.value==='بانتظار موافقة العميل')];
   }
   return [render('بانتظار موافقة العميل',null),render('انتظار رد الموظف',new Date().toISOString())];
 });
 expect(checks[0]).toEqual([true,true,null,true]);
 expect(checks[1]).toEqual([false,false,expect.any(String),false]);
 const destination=row.locator('.emp-destination');
 await expect(destination).toBeVisible();
 await expect(row.locator('select[id^="status-"] + .emp-destination')).toBeVisible();
 await expect(row).toHaveCSS("display",mobile?"grid":"table-row");
 if(mobile){
   for(const width of [320,768,393]){
     await page.setViewportSize({width,height:851});
     await expect(row).toHaveCSS("display","grid");
     expect(await row.evaluate(el=>{
       const wrap=el.closest(".table-wrap");
       const root=el.ownerDocument.documentElement;
       const card=el.getBoundingClientRect();
       const bounds=[...el.querySelectorAll('button,select,input,a')].filter(c=>c.offsetWidth)
         .map(c=>c.getBoundingClientRect());
       return Math.max(root.scrollWidth-root.clientWidth,wrap.scrollWidth-wrap.clientWidth,
         ...bounds.map(b=>Math.max(card.left-b.left,b.right-card.right)));
     })).toBeLessThanOrEqual(1);
   }
 }
 await expect(destination).toContainText(coupon?'العراق · أربيل':'تركيا · إسطنبول');
 await expect(destination.locator('small')).toHaveCount(coupon?0:1);
 if(!mobile&&!coupon){
   const result=await destination.evaluate(el=>{
     const render=el.ownerDocument.defaultView.employeeDeliveryLocation;
     return render({details:{customer_location:{country:'العراق'}},_deliveryProfile:{country:'تركيا',state:'إسطنبول'}});
   });
   expect(result).toContain('المحافظة غير محددة');
   expect(result).not.toContain('إسطنبول');
 }
 await row.locator('[data-action=take]').click();
 await expect(row).toContainText('قيد معالجتك');
 await expect(panel.locator('[data-list=mine]')).toContainText('(1)');
 await row.locator('[data-action=release]').click();
 await expect(row.locator('[data-action=take]')).toBeVisible();
 if(!mobile&&!coupon){
   const win=page.frames().find(f=>f.url().includes('employee-dashboard.html'));
   await win.evaluate(()=>{
     const original=AudioContext.prototype.createOscillator;
     window.tones=0;AudioContext.prototype.createOscillator=function(){window.tones++;return original.call(this)};
     window.taskTime+=61000;window.KintoTaskRefresh();
   });
   await expect.poll(()=>win.evaluate(()=>window.tones)).toBe(3);
   await win.evaluate(()=>{window.task.holder='other';window.task.name='Other';window.task.revision+='A';window.taskTime+=125000;window.KintoTaskRefresh()});
   await expect(row).toContainText('Other');
   await expect(row.locator('button[onclick^="saveOrderRow"]')).toBeDisabled();
   expect(await win.evaluate(()=>window.tones)).toBe(3);
   await win.evaluate(()=>{window.task.holder=null;window.task.kind='payment';window.task.revision+='B';window.KintoTaskRefresh()});
   await expect(row).toHaveAttribute('data-task-kind','payment');
   page.once('dialog',dialog=>dialog.accept());
   await row.locator('[data-action=proof]').click();
   await expect(row).toHaveAttribute('data-task-kind','proof');
   await expect(panel.locator('[data-list=proof]')).toContainText('(1)');
   await expect(frame.locator('#messageNotificationDropdown')).toBeHidden();
   await panel.locator('summary').click();
   const previews=panel.locator('.task-options button').filter({hasText:'تجربة'});
   for(const [i,pattern] of [[988,988,988],[659,440],[1319,1760,1319,1760],[392,494,587,784]].entries()){
     await win.evaluate(()=>{
       window.preview=[];
       const proto=OscillatorNode.prototype;
       if(!window.originalStart)window.originalStart=proto.start;
       proto.start=function(at){
         window.preview.push(this.frequency.value);
         return window.originalStart.call(this,at);
       };
     });
     await previews.nth(i).click();
     await expect.poll(()=>win.evaluate(()=>window.preview)).toEqual(pattern);
   }
 }
 // Exercise navigation and reloading in the complete shipped iframe, with every late override loaded.
 await frame.locator('[data-pipeline="all"]').click();
 await expect(frame.locator('#pipelineOrdersBody')).toContainText('KN-FULLPAGE');
 await page.reload();
 await expect(frame.locator('#pipelineOrdersBody')).toContainText('KN-FULLPAGE');
 await expect(frame.locator('#count-all')).toHaveText('1');
 expect(errors.filter(x=>!x.includes('Failed to load resource'))).toEqual([]);
});

test('admin escalation excludes waiting customer and permits reassignment',async({page})=>{
 await page.setContent('<section id="staffTasks" data-mode="admin" hidden></section>');
 await page.evaluate(()=>{
   window.KintoAdminSessionV147={read:()=>({token:'test'})};
   window.ensureCustomerSupabase=async()=>({rpc:async(name,args)=>{
     if(name==='kinto_employee_task_action_v1'){window.assigned=args;return {data:null}}
     const since=new Date(Date.now()-660000).toISOString();
     return {data:{actor:'boss',server_time:new Date().toISOString(),team:[{id:'b',name:'B'}],tasks:[
       {id:'test',kind:'proof',code:'TEST-PROOF',since,revision:'x'},
       {id:'wait',kind:'customer',code:'WAIT',since,revision:'y'}
     ]}};
   }});
 });
 await page.addScriptTag({path:'js/employee-tasks.js'});
 await page.evaluate(()=>window.KintoTaskRefresh());
 await expect(page.locator('#taskEscalation')).toContainText('(1)');
 await page.locator('#taskEscalation').click();
 await expect(page.locator('.task-list')).not.toContainText('WAIT');
 await page.locator('select').selectOption('b');
 page.once('dialog',d=>d.accept());
 await page.getByText('حفظ الإسناد').click();
 await expect.poll(()=>page.evaluate(()=>window.assigned?.p_target)).toBe('b');
});
