const {test,expect}=require('@playwright/test');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..');
const ORDER='11111111-2222-3333-4444-555555555555';
const CARD='22222222-3333-4444-5555-666666666666';
const signedImage='https://preview.supabase.co/storage/v1/object/sign/kinto-g16-card-images-v1/test.webp';
let server,port;
test.beforeAll(async()=>{
 server=http.createServer((req,res)=>{
  const pathname=String(new URL(req.url||'/','http://localhost').pathname);
  if((pathname.startsWith('/js/kinto-g16-')&&pathname.endsWith('.js'))||['/js/kinto-bundle-ui-v93.js','/js/kinto-card-image-prepare-v1.js'].includes(pathname)){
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
const practical=location.search.includes('preview=1');
const signedImage='${signedImage}';
let savedCard='',challengeOpen=false;
const cardData={id:'${CARD}',label:'بطاقة اختبار',method_type:'manual',is_enabled:true,destination_verified_at:'2026-12-07T10:00:00Z'};
window.KintoAdminSessionV147={read:()=>({token:'a'.repeat(40)})};
window.ensureCustomerSupabase=ensureEmployeeSupabase;
window.KintoOrderDataSessionV1={fetch:async()=>new Response('[]')};
if(practical)Object.assign(cloudOrders[0],{currency:'IQD',external_shipping_fee:12000,
 delivery_fee:4000,shipping_company_name:'شركة اختبار',_kintoCustomerLoaded:true});
function can(permission){return permission==='orders'&&!location.search.includes('denyOrders=1')}
window.KintoAttachmentAccessV1={async upload(sb,file,scope,customer){if(scope!=='chat')throw Error('WRONG_ATTACHMENT_SCOPE');window.__g16Test.uploaded={name:file.name,type:file.type,customer};return practical?signedImage:'https://chat.example.test/card.webp'}};
window.__g16Test={orderReads:0,patchOnRead:null,total:'233,001 IQD',label:'الإجمالي',invocations:[],chat:[]};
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
   },async maybeSingle(){
    window.__g16Test.orderReads++;
    const patch=window.__g16Test.patchOnRead;
    return {data:{...cloudOrders[0],total_price:practical?175001:1,...(patch?.read===window.__g16Test.orderReads?patch.fields:{})},error:null};
   }};
  },
  functions:{
   invoke:async(name,request)=>{
    const b=request.body;
    window.__g16Test.invocations.push({name,action:b.action});
    if(name==='kinto-card-images-v1'&&practical){
     const fail=error=>({data:null,error:{context:new Response(JSON.stringify({ok:false,error}))}});
     if(b.session_token!=='a'.repeat(40)||b.method_id!==cardData.id)return fail('ADMIN_DENIED');
     const challenge='33333333-4444-5555-6666-777777777777';
     if(b.action==='admin_image')return savedCard?{data:{ok:true,signed_url:signedImage},error:null}:fail('IMAGE_NOT_AVAILABLE');
     if(b.action==='admin_request_image_otp'){challengeOpen=true;return {data:{ok:true,challenge_id:challenge},error:null}}
     if(b.action==='admin_commit_image'){
      if(!challengeOpen||b.challenge_id!==challenge||b.code!=='123456')return fail('OTP_INVALID');
      const bytes=atob(b.webp_base64);
      if(bytes.slice(0,4)!=='RIFF'||bytes.slice(8,12)!=='WEBP'||bytes.length>204800)return fail('INVALID_WEBP');
      challengeOpen=false;savedCard=b.webp_base64;
      return {data:{ok:true},error:null};
     }
    }
    if(name==='kinto-g16-employee-manual-cards-read-v1')return {data:{ok:true,cards:[{
     id:'${CARD}',label:'بطاقة معتمدة للتجربة',provider:'مصرف تجريبي',recipient_name:'مستفيد تجريبي',
     account_reference:'TEST-12345',method_type:'manual',is_enabled:true,
     destination_verified_at:'2026-11-27T10:00:00Z',image_available:!practical||!!savedCard,image_url:practical?(savedCard?signedImage:''):'https://example.com/card.webp'
    }]},error:null};
    if(name==='kinto-g16-employee-instructions-read-v1'){
     const account='TEST-12345';
     return {data:{ok:true,orderId:cloudOrders[0].id,orderCode:'KN-000160',customerId:'customer-fixture',mode:b.mode,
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
   if(practical){
    const sent=document.getElementById('previewChat');
    sent.replaceChildren(document.createTextNode(params.p_message));
    const image=document.createElement('img');image.alt='البطاقة المرفقة في دردشة الاختبار';
    image.src=params.p_file_url;image.width=180;sent.append(document.createElement('br'),image);
   }
   return {data:{id:'msg-demo'},error:null};
  }
 };
}
</script><section id="previewTools" hidden>
<h1>معاينة تعليمات التحويل</h1>
<p>بيانات اختبار محلية. رمز البريد التجريبي 123456. بعد حفظ الصورة، افتح تعليمات التحويل واختر الدردشة الداخلية.</p>
<div><button id="previewAdmin">إضافة / تغيير صورة البطاقة</button><div id="g16List"></div></div>
<button id="previewInvoice">عرض فاتورة الاختبار</button>
<h2>دردشة الاختبار</h2><pre id="previewChat"></pre>
</section><table><tbody><tr><td></td><td></td><td></td><td></td><td></td><td><select id="status-${ORDER}"><option>تمت الموافقة - بانتظار الدفع</option></select></td><td><a>واتساب</a><button>دردشة</button></td></tr></tbody></table>
<script src="/js/kinto-card-image-prepare-v1.js"></script>
<script src="/js/kinto-g16-card-api-v1.js"></script>
<script src="/js/kinto-g16-admin-card-image-panel-v1.js"></script>
<script src="/js/kinto-g16-employee-panel-v1.js"></script>
<script>
if(practical){
 document.getElementById('previewTools').hidden=false;
 document.getElementById('previewAdmin').onclick=()=>KintoG16AdminCardImagePanelV1.open(cardData);
 document.getElementById('previewInvoice').onclick=()=>{
  KintoBundleV93.printInvoice({...cloudOrders[0],total_price:175001});
 };
}
</script></body></html>`);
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
 await page.locator('textarea').evaluate(node=>{node.value='الإجمالي: 1 IQD'});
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
test('practical preview uploads and changes the admin image, then sends the exact invoice total and latest image',async({page})=>{
 await page.route('https://**/*',route=>route.abort());
 await page.route('https://*.supabase.co/**',route=>route.fulfill({json:[]}));
 await page.route(signedImage,async route=>{
  const image=await page.evaluate(()=>savedCard);
  return route.fulfill({contentType:'image/webp',headers:{'access-control-allow-origin':'*'},body:Buffer.from(image,'base64')});
 });
 await page.goto('http://127.0.0.1:'+port+'/employee-dashboard.html?preview=1');
 await page.addScriptTag({url:'/js/kinto-bundle-ui-v93.js'});
 if(process.env.G16_MANUAL_PREVIEW==='1'){await page.pause();return}
 const upload=page.getByLabel('اختر صورة البطاقة');
 await page.getByRole('button',{name:'إضافة / تغيير صورة البطاقة'}).click();
 await expect(page.locator('#g16ImageCode')).toBeHidden();
 const createPng=color=>page.evaluate(color=>{
  const canvas=document.createElement('canvas');canvas.width=1600;canvas.height=800;
  const context=canvas.getContext('2d');context.fillStyle=color;context.fillRect(0,0,1600,800);
  return canvas.toDataURL('image/png').split(',')[1];
 },color);
 const save=async(color,wrongCode=false)=>{
  const png=await createPng(color);
  await upload.setInputFiles({name:'sample.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await expect(page.getByAltText('معاينة الصورة قبل حفظها')).toHaveJSProperty('naturalWidth',1200);
  await page.getByRole('button',{name:'حفظ الصورة — طلب رمز الحماية'}).click();
  const code=page.locator('#g16ImageCode');
  const confirm=page.getByRole('button',{name:'تأكيد وحفظ صورة البطاقة'});
  if(wrongCode){
   await code.fill('654321');await confirm.click();
   await expect(page.getByRole('status')).toHaveText(/OTP_INVALID/);
   expect(await page.evaluate(()=>savedCard)).toBe('');
  }
  await code.fill('123456');await confirm.click();
  await expect(page.getByRole('status')).toHaveText(/تم حفظ صورة البطاقة/);
  await expect(page.getByAltText('الصورة المصرفية المحفوظة لهذه البطاقة')).toHaveJSProperty('naturalWidth',1200);
  return page.evaluate(()=>savedCard);
 };
 const first=await save('red',true);
 const latest=await save('blue');
 expect(latest).not.toBe(first);
 await page.locator('#g16ImageCardPanel').getByRole('button',{name:'إغلاق'}).click();
 const popupPromise=page.waitForEvent('popup');
 await page.getByRole('button',{name:'عرض فاتورة الاختبار'}).click();
 const invoice=await popupPromise;
 const value=await invoice.locator('.totals .grand b').textContent();
 expect(value).toBe('191,001 IQD');
 await invoice.close();
 await page.getByRole('button',{name:'تعليمات التحويل'}).click();
 await page.getByRole('button',{name:'عرض رسالة الدفع'}).click();
 await expect(page.locator('textarea')).toHaveValue(new RegExp(value));
 await page.getByRole('combobox',{name:'قناة إرسال تعليمات الدفع'}).selectOption('internal_chat');
 page.on('dialog',dialog=>dialog.accept());
 await page.getByRole('button',{name:'إرسال تعليمات الدفع للعميل'}).click();
 await expect(page.locator('#previewChat')).toContainText('الإجمالي: '+value);
 await expect(page.getByAltText('البطاقة المرفقة في دردشة الاختبار')).toHaveJSProperty('naturalWidth',1200);
 expect(await page.evaluate(()=>window.__g16Test.chat.map(row=>row.name))).toEqual(['employee_chat_send_v61']);
});

for(const [name,fields,read] of [
 ['order',{id:'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'},1],
 ['customer',{customer_id:'other-customer'},1],
 ['amount during rendering',{total_price:2},2],
 ['customer during rendering',{customer_id:'other-customer'},2]
]){
 test('rejects swapped '+name,async({page})=>{
  await openPanel(page);
  await page.evaluate(patch=>{window.__g16Test.patchOnRead=patch},{read,fields});
  await page.getByRole('button',{name:'عرض رسالة الدفع'}).click();
  await expect(page.getByText(/APPROVED_INVOICE_(UNAVAILABLE|CHANGED_DURING_PREPARATION)/)).toBeVisible();
  await expect(page.getByRole('button',{name:'إرسال تعليمات الدفع للعميل'})).toBeDisabled();
 });
}
