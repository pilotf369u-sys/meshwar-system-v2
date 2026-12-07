const {test,expect}=require('@playwright/test');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..');
const ORDER='11111111-2222-3333-4444-555555555555';
const CARD='22222222-3333-4444-5555-666666666666';
let server,port;
test.beforeAll(async()=>{
 server=http.createServer((req,res)=>{
  const pathname=String(new URL(req.url||'/','http://localhost').pathname);
  if((pathname.startsWith('/js/kinto-g16-')&&pathname.endsWith('.js'))||pathname==='/js/kinto-bundle-ui-v93.js'){
   const source=path.join(root,pathname.slice(1));
   if(!source.startsWith(path.join(root,'js')+path.sep)){res.writeHead(403);res.end();return}
   try{res.writeHead(200,{'content-type':'application/javascript'});res.end(fs.readFileSync(source))}
   catch{res.writeHead(404);res.end()}return;
  }
  if(pathname==='/employee-dashboard.html'){
   res.writeHead(200,{'content-type':'text/html; charset=utf-8'});
   res.end(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"></head><body>
<script>
let cloudOrders=[{id:'${ORDER}',order_code:'KN-000160',status:'تمت الموافقة - بانتظار الدفع',delivery_payment_type:'paid_prepaid',_customer_phone:'9647700000000',customer_id:'customer-fixture'}];
let currentEmployee={id:'staff-fixture'};
function can(permission){return permission==='orders'&&!location.search.includes('denyOrders=1')}
window.KintoAttachmentAccessV1={async upload(sb,file,scope,customer){if(scope!=='chat')throw Error('WRONG_ATTACHMENT_SCOPE');window.__g16Test.uploaded={name:file.name,type:file.type,customer};return 'https://chat.example.test/card.webp'}};
window.__g16Test={total:'233,001 IQD',label:'الإجمالي',invocations:[],chat:[]};
window.KintoBundleV93={async printInvoice(order,{invoiceWindow}){
 if(order.id!==cloudOrders[0].id)throw Error('WRONG_INVOICE_ORDER');
 const {total,label}=window.__g16Test;
 invoiceWindow.document.write('<main class="invoice"><div class="totals"><div class="grand"><span>'+label+'</span><b>'+total+'</b></div></div></main>');
 return invoiceWindow;
}};
function employeeChatTokenV61(){return 'x'.repeat(40)}
async function ensureEmployeeSupabase(){
 return {
  from(table){
   if(table!=='orders')throw Error('WRONG_TABLE');
   return {select(){return this},eq(field,id){
    if(field!=='id'||id!==cloudOrders[0].id)throw Error('WRONG_ORDER');
    return this;
   },async maybeSingle(){return {data:{...cloudOrders[0],total_price:1},error:null}}};
  },
  functions:{
   invoke:async(name,request)=>{
    const b=request.body;
    window.__g16Test.invocations.push({name,action:b.action});
    if(name==='kinto-g16-employee-manual-cards-read-v1')return {data:{ok:true,cards:[{
     id:'${CARD}',label:'بطاقة معتمدة للتجربة',provider:'مصرف تجريبي',recipient_name:'مستفيد تجريبي',
     account_reference:'TEST-12345',method_type:'manual',is_enabled:true,
     destination_verified_at:'2026-11-27T10:00:00Z',image_available:true,image_url:'https://example.com/card.webp'
    }]},error:null};
    if(name==='kinto-g16-employee-instructions-read-v1'){
     const account='TEST-12345';
     return {data:{ok:true,orderCode:'KN-000160',customerId:'customer-fixture',mode:b.mode,
      message:'الحساب '+account,
      card:{id:'${CARD}',method_type:'manual',is_enabled:true,provider:'مصرف تجريبي',
       label:'بطاقة معتمدة للتجربة',recipient_name:'مستفيد تجريبي',account_reference:account,
       destination_verified_at:'2026-11-27T10:00:00Z'},
      requiresEmployeeSend:true,
      paymentConfirmed:false,changesOrder:false},error:null};
    }
    return {error:{message:'UNKNOWN_ENDPOINT'},data:null};
   }
  },
  rpc:async(name,params)=>{
   window.__g16Test.chat.push({name,params});
   return {data:{id:'msg-demo'},error:null};
  }
 };
}
</script><table><tbody><tr><td></td><td></td><td></td><td></td><td></td><td><select id="status-${ORDER}"><option>تمت الموافقة - بانتظار الدفع</option></select></td><td><a>واتساب</a><button>دردشة</button></td></tr></tbody></table>
<script src="/js/kinto-g16-employee-panel-v1.js"></script></body></html>`);
   return;
  }
  res.writeHead(404);res.end();
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));port=server.address().port;
});
test.afterAll(async()=>{if(server)await new Promise(r=>server.close(r))});
async function openPanel(page){
 await page.route('https://example.com/card.webp',route=>route.fulfill({status:200,contentType:'image/webp',headers:{'access-control-allow-origin':'*'},body:Buffer.from('test-image')}));
 await page.goto(`http://127.0.0.1:${port}/employee-dashboard.html`);
 await page.getByRole('button',{name:'تعليمات التحويل'}).click();
 await expect(page.getByRole('dialog')).toBeVisible();
}
test('staff without order permission sees no control and makes no service calls',async({page})=>{
 await page.goto(`http://127.0.0.1:${port}/employee-dashboard.html?denyOrders=1`);
 await expect(page.getByRole('button',{name:'تعليمات التحويل'})).toHaveCount(0);
 expect(await page.evaluate(()=>window.__g16Test.invocations)).toEqual([]);
});
test('employee sees one approved card and only message preview plus channel choice',async({page})=>{
 await openPanel(page);
 await expect(page.getByRole('button',{name:'عرض رسالة الدفع'})).toBeEnabled();
 await expect(page.getByRole('combobox',{name:'سياق الطلب الحالي'})).toHaveCount(0);
 await expect(page.getByRole('combobox',{name:'قناة إرسال تعليمات الدفع'})).toBeVisible();
 await expect(page.locator('.g16controls button')).toHaveCount(4);
 await page.getByRole('button',{name:'عرض رسالة الدفع'}).click();
 await expect(page.locator('textarea')).toHaveValue(/الإجمالي: 233,001 IQD/);
 await expect(page.locator('.g16bankcard')).toBeVisible();
 await expect(page.locator('.g16banknumber')).toHaveText('TEST-12345');
 await expect(page.locator('.g16bankcard img')).toHaveAttribute('src','https://example.com/card.webp');
 await expect(page.getByRole('button',{name:'إرسال تعليمات الدفع للعميل'})).toBeEnabled();
 await expect(page.getByRole('button',{name:'حفظ صورة البطاقة المعتمدة'})).toBeEnabled();
 const downloadPromise=page.waitForEvent('download');
 await page.getByRole('button',{name:'حفظ صورة البطاقة المعتمدة'}).click();
 const download=await downloadPromise;
 expect(download.suggestedFilename()).toBe('KINTO-bank-card.webp');
});
test('freshness gate blocks sending if displayed invoice total changes',async({page})=>{
 await openPanel(page);
 await page.getByRole('button',{name:'عرض رسالة الدفع'}).click();
 await page.evaluate(()=>{window.__g16Test.total='240,001 IQD'});
 await page.getByRole('combobox',{name:'قناة إرسال تعليمات الدفع'}).selectOption('internal_chat');
 page.on('dialog',dialog=>dialog.accept());
 await page.getByRole('button',{name:'إرسال تعليمات الدفع للعميل'}).click();
 await expect(page.getByText(/INSTRUCTIONS_STALE_PREPARE_AGAIN/)).toBeVisible();
 await expect(page.getByRole('button',{name:'إرسال تعليمات الدفع للعميل'})).toBeDisabled();
 expect(await page.evaluate(()=>window.__g16Test.chat)).toEqual([]);
});
test('internal chat sends approved instructions with the admin card image and never confirms payment',async({page})=>{
 await openPanel(page);
 await page.getByRole('button',{name:'عرض رسالة الدفع'}).click();
 await page.getByRole('combobox',{name:'قناة إرسال تعليمات الدفع'}).selectOption('internal_chat');
 page.on('dialog',dialog=>dialog.accept());
 await page.getByRole('button',{name:'إرسال تعليمات الدفع للعميل'}).click();
 await expect(page.getByText(/تم إرسال التعليمات وصورة البطاقة المعتمدة في الدردشة الداخلية/)).toBeVisible();
 const sent=await page.evaluate(()=>window.__g16Test.chat);
 expect(sent).toHaveLength(1);
 expect(sent[0].name).toBe('employee_chat_send_v61');
 expect(sent[0].params.p_customer_id).toBe('customer-fixture');
 expect(sent[0].params.p_message).toContain('الإجمالي: 233,001 IQD');
 expect(sent[0].params.p_message).toContain('أجرة التوصيل الداخلي تُدفع عند الاستلام، حسب الأجور المتعارف عليها.');
 expect(sent[0].params.p_file_url).toBe('https://chat.example.test/card.webp');
 expect(await page.evaluate(()=>window.__g16Test.uploaded)).toEqual({name:'KINTO-bank-card.webp',type:'image/webp',customer:'customer-fixture'});
});
test('a stock preview total cannot replace the approved invoice total',async({page})=>{
 await openPanel(page);
 await page.evaluate(()=>{window.__g16Test.label='الإجمالي حسب المتوفر حاليًا'});
 await page.getByRole('button',{name:'عرض رسالة الدفع'}).click();
 await expect(page.getByText(/APPROVED_INVOICE_TOTAL_UNAVAILABLE/)).toBeVisible();
 await expect(page.getByRole('button',{name:'إرسال تعليمات الدفع للعميل'})).toBeDisabled();
});
test('uses the unchanged shared invoice renderer with intercepted reads',async({page})=>{
 await page.route('https://*.supabase.co/**',route=>route.fulfill({json:[]}));
 await openPanel(page);
 await page.evaluate(()=>{
  Object.assign(cloudOrders[0],{currency:'USD',external_shipping_fee:12.5,delivery_fee:4,
   delivery_currency:'IQD',shipping_company_name:'شركة اختبار',_kintoCustomerLoaded:true});
  window.KintoOrderDataSessionV1={fetch:async()=>new Response('[]',{status:200})};
 });
 await page.addScriptTag({url:'/js/kinto-bundle-ui-v93.js'});
 await page.getByRole('button',{name:'عرض رسالة الدفع'}).click();
 await expect(page.locator('textarea')).toHaveValue(/الإجمالي: 13\.5 USD \+ 4 IQD/);
});
