const {test,expect}=require('@playwright/test');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..');
const ORDER='11111111-2222-3333-4444-555555555555';
const CARD='22222222-3333-4444-5555-666666666666';
let server,port;
test.beforeAll(async()=>{
 server=http.createServer((req,res)=>{
  const pathname=String(new URL(req.url||'/','http://localhost').pathname);
  if(pathname.startsWith('/js/kinto-g16-')&&pathname.endsWith('.js')){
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
window.__g16Test={changed:false,invocations:[],chat:[]};
function employeeChatTokenV61(){return 'x'.repeat(40)}
async function ensureEmployeeSupabase(){
 return {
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
     const amount=window.__g16Test.changed?240000:233000;
     const account=window.__g16Test.changed?'ALTERED-ACCOUNT':'TEST-12345';
     return {data:{ok:true,orderCode:'KN-000160',customerId:'customer-fixture',mode:b.mode,
      message:'KINTO | تسديد الطلب KN-000160\\nالمبلغ المعتمد '+amount+' IQD\\nالحساب '+account,
      card:{id:'${CARD}',method_type:'manual',is_enabled:true,provider:'مصرف تجريبي',
       label:'بطاقة معتمدة للتجربة',recipient_name:'مستفيد تجريبي',account_reference:account,
       destination_verified_at:'2026-11-27T10:00:00Z'},
      invoice:{orderCode:'KN-000160',version:'2026-11-27T10:00:00Z',currency:'IQD',
       amountMinor:amount,prepaidMinor:amount,goodsMinor:218000,deliveryDueMinor:15000,
       source:'server_readonly_v94_parity',serverVerified:true,orderEligible:true,mode:b.mode},
      amountMinor:amount,currency:'IQD',amountIncluded:true,requiresEmployeeSend:true,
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
 await expect(page.locator('textarea')).toHaveValue(/233000 IQD/);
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
test('freshness gate blocks sending if approved amount/account changes',async({page})=>{
 await openPanel(page);
 await page.getByRole('button',{name:'عرض رسالة الدفع'}).click();
 await page.evaluate(()=>{window.__g16Test.changed=true});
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
 expect(sent[0].params.p_message).toMatch(/KN-000160/);
 expect(sent[0].params.p_file_url).toBe('https://chat.example.test/card.webp');
 expect(await page.evaluate(()=>window.__g16Test.uploaded)).toEqual({name:'KINTO-bank-card.webp',type:'image/webp',customer:'customer-fixture'});
});
