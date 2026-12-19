import {test,expect} from '@playwright/test';
import fs from 'node:fs';
const cart=fs.readFileSync('js/local-cart-v93.js','utf8');
const dashboard=fs.readFileSync('dashboard.html','utf8');
const checkout=cart.slice(cart.indexOf('async function removeSubmitted'),cart.indexOf('function ensureUi'));
const panels=dashboard.slice(dashboard.indexOf('let checkoutRefs'),dashboard.indexOf('function renderCloudNotifications'));
for(const mode of ['single','multi','failed','electronic'])test('checkout to orders '+mode,async({page})=>{
 const n=mode==='multi'?2:1;
 const orders=Array.from({length:n},(_,i)=>({id:'order'+i,order_code:'KN-00000'+i,status:'انتظار رد الموظف'}));
 await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:`
  <section id="activeOrders"><div class="panel-card"><div class="panel-head"></div></div></section><div hidden id="checkoutNotice"></div><span id="activeOrdersCount"></span><span id="historyOrdersCount"></span>
  <table><tbody id="activeOrdersTableBody"></tbody><tbody id="historyOrdersTableBody"></tbody></table>`}));
 await page.goto('/store.html');
 await page.addScriptTag({content:`
 const mode=${JSON.stringify(mode)},orders=${JSON.stringify(orders)},scope={userId:'user'};
 let checkoutBusy=false,cloudReady=true,cloudConflict=false,cloudDirty=false,cloudSyncing=false,cloudConfirmedItems,cloudServerRevision,cloudSavingSnapshot;
 const stateItems=orders.map(o=>({store_id:o.id,product_id:o.id,quantity:1})).concat({selected:false,product_id:'keep'});
 let state=stateItems;
 const noop=()=>{},render=noop,notifyCart=noop,syncScope=noop,close=noop,open=()=>window.opened=true,alert=m=>window.error=m,
 requireCustomerShopping=()=>true,selectedItems=()=>state.filter(x=>x.selected!==false),validateCheckoutStock=noop,
 loadCustomer=()=>({id:'user'}),itemKey=x=>x.product_id,valid=()=>true,normalize=x=>x,cloudCustomerId=()=>scope.userId,
 cloudSessionToken=()=>'session',shippingDestination=noop,group=items=>items.map(x=>[x]),subtotal=()=>0;
 window.KintoPaymentP5V1={getMode:()=>mode==='electronic'?mode:'manual',checkout:({onPaid})=>onPaid({order_ids:orders.map(x=>x.id)})};
 async function rest(path,{body}){
  if(path.includes('checkout')){if(mode==='failed')throw Error('stock');return {orders}}
  if(path.includes('get'))return {items:stateItems,revision:1};
  sessionStorage.remaining=JSON.stringify(body.p_items);return {revision:2};
 }
 ${checkout}
 `});
 await page.evaluate(()=>{void checkout()});
 if(mode==='failed'){
  await expect.poll(()=>page.evaluate(()=>window.error)).toContain('stock');
  expect(await page.evaluate(()=>[window.opened,state.length,sessionStorage.length])).toEqual([true,2,0]);
  await expect(page).toHaveURL(/store.html$/);return;
 }
 await page.waitForURL('**/dashboard.html?customerId=user&tab=activeOrders&orderScope=local',{timeout:4000});
 expect(await page.evaluate(()=>JSON.parse(sessionStorage.remaining))).toEqual([{selected:false,product_id:'keep'}]);
 await page.addScriptTag({content:`
 const staffCustomerReadOnlyV151=false,currentCustomerOrdersGlobal=[{id:'old'},...${JSON.stringify(orders)}],
 isHistoryStatus=()=>false,isCustomerVisibleOrder=()=>true,getOrderParcelsCount=()=>1,renderCustomerOrderBarcodes=()=>{},
 activeOrderRow=(o,i)=>'<tr><td>'+i+' '+o.status+'</td></tr>';
 ${panels}
 receiveCheckout('user');renderOrdersPanels();renderOrdersPanels();
 `});
 await page.addStyleTag({path:'css/kinto-world-panels-v1.css'});
 await page.addScriptTag({path:'js/kinto-world-panels-v1.js'});
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('kinto-world-orders-loaded',{detail:{count:3}})));
 await expect(page.locator('[data-scope=local]')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('#kintoWorldEmbedded')).toBeHidden();
 await page.locator('[data-scope=all]').click();
 await expect(page.locator('[data-scope=all]')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('#checkoutNotice')).toContainText('بنجاح');
 await expect(page.locator('.checkout-new')).toHaveCount(n);
 await expect(page.locator('tr').first()).toContainText('1 انتظار رد الموظف');
 if(n===2)await expect(page.locator('.checkout-new')).toHaveCount(0,{timeout:6500});
});

test('local approvals stay separate and invoice opens the individual decision',async({page})=>{
 await page.setContent('<table><tbody></tbody></table>');
 const extract=(from,to)=>dashboard.slice(dashboard.indexOf(from),dashboard.indexOf(to,dashboard.indexOf(from)));
 await page.addScriptTag({content:`
 const currentCustomerOrdersGlobal=[1,2].map(id=>({id,status:'بانتظار موافقة العميل',local_customer_first:true,total_price:100}));
 const orderStatusStyle=()=>['red','white'],getOrderQuantity=()=>1,getOrderParcelsCount=()=>1,escapeHtml=String,
 canCustomerEditStatus=()=>true,customerOrderMoneyBreakdown=()=>({grandTotal:100}),
 openCustomerDecisionPage=(i,action)=>window.lastDecision=[i,action];
 ${extract('function isWaitingCustomerApprovalStatus','\n')}
 ${extract('function customerDecisionHtml','/* CUSTOMER_TRANSPARENT')}
 ${extract('function activeOrderRow','function customerHistoryMoneyHtml')}
 function paint(){document.querySelector('tbody').innerHTML=currentCustomerOrdersGlobal.map(activeOrderRow).join('')}
 paint();
 `});
 await page.addScriptTag({path:'js/customer-my-orders-paid-invoice.js'});
 await expect(page.locator('.awaiting-my-approval')).toHaveCount(2);
 await page.locator('.btn-details').nth(1).click();
 expect(await page.evaluate(()=>window.lastDecision)).toEqual([1,'approve']);
 await page.evaluate(()=>{currentCustomerOrdersGlobal[1].status='انتظار رد الموظف';paint()});
 await expect(page.locator('.awaiting-my-approval')).toHaveCount(1);
 await expect(page.locator('tr').last().locator('.btn-approve')).toHaveCount(0);
 await expect(page.locator('tr').first()).toContainText('بانتظار موافقتك');
});

test('approval guidance follows each individual pending order',async({page})=>{
 const css=dashboard.split('<style id="customerGuidance">')[1].split('</style>')[0];
 await page.setContent(`<style id="customerGuidance">${css}</style><div id="approvalHint"></div>
 <span id="activeOrdersCount"></span><span id="historyOrdersCount"></span>
 <table><tbody id="activeOrdersTableBody"></tbody><tbody id="historyOrdersTableBody"></tbody></table>
 <main class="invoice"></main>`);
 const lines=dashboard.split('\n').filter(l=>/^(async )?function (customerDecisionPageStyle|appendCustomerDecisionPage|isWaitingCustomerApprovalStatus)\(/.test(l));
 await page.addScriptTag({content:`
 const currentCustomerOrdersGlobal=[1,2].map(id=>({id,status:'بانتظار موافقة العميل',local_customer_first:true,reward_discount_amount:1}));
 const isHistoryStatus=()=>false,isCustomerVisibleOrder=()=>true,getOrderParcelsCount=()=>1,renderCustomerOrderBarcodes=()=>{},
 activeOrderRow=o=>'<tr class="'+(isWaitingCustomerApprovalStatus(o.status)?'awaiting-my-approval':'')+'"><td><button class="btn-approve">مراجعة</button></td></tr>',
 customerOrderMoneyBreakdown=()=>({grandTotal:50}),escapeHtml=String;
 ${lines.join('\n')}
 ${panels}
 renderOrdersPanels();
 `});
 const hint=page.locator('#approvalHint');
 await expect(hint).toContainText('طلبان');
 expect(await page.locator('.btn-approve').first().evaluate(el=>getComputedStyle(el,'::after').getPropertyValue('animation-duration'))).toBe('2.5s');
 await page.evaluate(()=>appendCustomerDecisionPage(window,currentCustomerOrdersGlobal[0],0,'approve'));
 expect(await page.locator('.customer-decision-approve').evaluate(el=>getComputedStyle(el,'::after').getPropertyValue('animation-name'))).toBe('kintoGuide');
 expect(await page.locator('.customer-decision-cancel').evaluate(el=>getComputedStyle(el,'::after').getPropertyValue('animation-name'))).toBe('none');
 await page.evaluate(()=>{currentCustomerOrdersGlobal[0].status='انتظار رد الموظف';renderOrdersPanels()});
 await expect(hint).toContainText('طلب واحد');
 await page.evaluate(()=>{currentCustomerOrdersGlobal[1].status='انتظار رد الموظف';renderOrdersPanels()});
 await expect(hint).toBeHidden();
});
