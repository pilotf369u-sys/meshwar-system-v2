const {test,expect}=require('@playwright/test');
test.describe.configure({mode:'serial'});
let preview;
test.beforeAll(async()=>{preview=await (await import('../../previews/g16-customer-destination/server.mjs')).startPreview()});
test.afterAll(async()=>{if(preview)await new Promise(resolve=>preview.server.close(resolve))});
test('optional customer view on mobile and desktop with no polling or retained card',async({page,context})=>{
 await context.grantPermissions(['clipboard-read','clipboard-write'],{origin:preview.origin});
 await page.goto(preview.origin+'/guest');
 await expect(page.getByRole('button',{name:'تعليمات التحويل'})).toHaveCount(0);
 await page.goto(preview.origin+'/customer');
 await page.getByRole('button',{name:'قائمة',exact:true}).click();
 expect(preview.state.reads).toBe(0);
 await page.setViewportSize({width:360,height:680});
 await page.getByRole('button',{name:'تعليمات التحويل'}).click();
 await expect(page.getByText(/واتساب أو الدردشة/)).toBeVisible();
 await expect(page.getByAltText('صورة بطاقة التحويل المعتمدة')).toHaveJSProperty('naturalWidth',180);
 await expect(page.getByAltText('شعار KINTO الرسمي')).toBeVisible();
 await page.getByRole('button',{name:'نسخ رقم التحويل'}).click();
 expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe('TEST-1');
 const dialog=page.getByRole('dialog');
 const copied=dialog.getByRole('button',{name:'تم النسخ'});
 await expect(copied).toBeVisible();
 expect(await copied.evaluate(b=>getComputedStyle(b,'::before').borderBottomWidth)).toBe('3px');
 await expect(dialog.getByRole('button',{name:'نسخ رقم التحويل'})).toBeVisible();
 await dialog.getByText('نسخ الاسم').click();
 await expect.poll(()=>page.evaluate(()=>navigator.clipboard.readText())).toBe('مستفيد اختبار 1');
 await expect(copied).toBeVisible();
 await expect(dialog.getByText(/حساب معتمد من إدارة/)).toBeVisible();
 const photo=dialog.getByAltText('صورة بطاقة التحويل المعتمدة');
 const width=await photo.evaluate(img=>img.clientWidth);
 await dialog.getByText('تكبير الصورة').click();
 expect(await photo.evaluate(img=>img.clientWidth)).toBeGreaterThan(width);
 await dialog.getByText('تصغير الصورة').click();
 await dialog.locator('summary').click();
 await expect(dialog.locator('ol li')).toHaveCount(5);
 await dialog.locator('footer').scrollIntoViewIfNeeded();
 await expect(dialog.locator('footer')).toContainText('CVV');
 await expect(dialog.getByRole('button',{name:'إغلاق'})).toBeInViewport();
 await expect(page.getByRole('dialog')).toBeVisible();
 expect(await page.getByRole('dialog').evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true);
 await page.getByRole('button',{name:'إغلاق',exact:true}).click();
 await expect(dialog.locator('textarea,img')).toHaveCount(0);
 await expect(page.getByText('مستفيد اختبار 1')).toHaveCount(0);
 expect(preview.state.reads).toBe(2);
 await page.setViewportSize({width:1280,height:780});
 await page.getByRole('button',{name:'تعليمات التحويل'}).click();
 await expect(page.getByLabel('رقم التحويل')).toHaveValue('TEST-1');
 await expect(dialog.getByAltText('شعار KINTO الرسمي')).toBeVisible();
 expect(await dialog.evaluate(node=>node.scrollHeight<=node.clientHeight)).toBe(true);
 for(const btn of await dialog.locator('.g16-destination-value button').all()){
  await expect(btn).toHaveCSS('white-space','nowrap');
  expect(await btn.evaluate(b=>b.scrollWidth<=b.clientWidth&&b.clientHeight===44)).toBe(true);
 }
 await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:undefined}));
 await dialog.getByRole('button',{name:'نسخ رقم التحويل',exact:true}).click();
 await expect(dialog.getByRole('status')).toContainText('يدويًا');
 await expect(page.getByLabel('رقم التحويل')).toHaveJSProperty('selectionEnd',6);
 await expect(copied).toHaveCount(0);
 await dialog.locator('h2').click();
 await expect(dialog).toBeVisible();
 await page.mouse.click(5,5);
 await expect(dialog).toBeHidden();
 await expect(page.locator('dialog.g16-destination-dialog textarea')).toHaveCount(0);
});
test('address row is split equally with no change to menu height or address behavior',async({page})=>{
 for(const width of [360,1280]){
  await page.setViewportSize({width,height:760});
  await page.goto(preview.origin+'/guest');
  await page.getByRole('button',{name:'قائمة',exact:true}).click();
  const old=await page.getByRole('button',{name:'عنواني',exact:true}).boundingBox();
  const oldHeight=await page.locator('#kintoCustomerDrawer .kinto-drawer-scroll').evaluate(node=>node.scrollHeight);
  await page.goto(preview.origin+'/customer');
  await page.getByRole('button',{name:'قائمة',exact:true}).click();
  const address=page.getByRole('button',{name:'عنواني',exact:true});
  const transfer=page.getByRole('button',{name:'تعليمات التحويل',exact:true});
  await expect(transfer.locator('.fa-credit-card')).toHaveCSS('color','rgb(244, 212, 114)');
  const a=await address.boundingBox(),b=await transfer.boundingBox();
  expect(a.x).toBeGreaterThan(b.x);
  expect(a.y).toBeCloseTo(b.y,0);
  expect(a.width).toBeCloseTo(b.width,0);
  expect(a.height).toBe(old.height);
  expect(b.height).toBe(old.height);
  expect(await page.locator('#kintoCustomerDrawer .kinto-drawer-scroll').evaluate(node=>node.scrollHeight)).toBe(oldHeight);
  expect(await transfer.evaluate(node=>[
   node.previousElementSibling?.dataset.navKey,node.nextElementSibling?.dataset.navKey,
   Boolean(node.previousElementSibling?.previousElementSibling?.querySelector('[data-account-warehouse]'))
  ])).toEqual(['#userAddress','#kintoPasswordOpen',true]);
  await address.click();
  await expect(page.locator('#userAddress')).toBeFocused();
 }
});
test('admin activates second destination with OTP; reopening shows only the new card',async({page,context})=>{
 const customer=await context.newPage();
 await customer.goto(preview.origin+'/customer');
 await customer.getByRole('button',{name:'قائمة',exact:true}).click();
 await customer.getByRole('button',{name:'تعليمات التحويل'}).click();
 await expect(customer.getByLabel('رقم التحويل')).toHaveValue('TEST-1');
 await page.goto(preview.origin+'/admin');
 await page.getByRole('button',{name:'عرض بطاقات التحويل وتحديثها'}).click();
 const row=page.locator('article').filter({hasText:'TEST-2'});
 await row.getByLabel(/أؤكد أن الصورة/).check();
 await row.getByRole('button',{name:'طلب رمز اعتماد الوجهة'}).click();
 await expect(row.getByLabel('رمز الحماية',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'عرض رمز البريد التجريبي'}).click();
 await expect(page.locator("#otp")).toHaveText(/^\d{6}$/);
 const code=await page.locator('#otp').textContent();
 await row.getByLabel('رمز الحماية',{exact:true}).fill(code);
 await row.getByRole('button',{name:'تأكيد اعتماد الوجهة'}).click();
 await expect(row.getByText('الوجهة النشطة')).toBeVisible();
 await customer.getByRole('button',{name:'إغلاق',exact:true}).click();
 await customer.getByRole('button',{name:'تعليمات التحويل'}).click();
 await expect(customer.getByLabel('رقم التحويل')).toHaveValue('TEST-2');
 await customer.close();
});
test('admin add-on compresses a selected image and sends it through the OTP form',async({page})=>{
 await page.goto(preview.origin+'/admin');
 await page.getByRole('button',{name:'عرض بطاقات التحويل وتحديثها'}).click();
 const row=page.locator('article').filter({hasText:'TEST-1'});
 await row.getByRole('button',{name:'إضافة أو تغيير صورة البطاقة'}).click();
 const source=await page.evaluate(()=>{
  const canvas=document.createElement('canvas');canvas.width=1800;canvas.height=900;
  const context=canvas.getContext('2d');context.fillStyle='green';context.fillRect(0,0,1800,900);
  return canvas.toDataURL('image/png').split(',')[1];
 });
 await page.getByLabel('اختر صورة البطاقة').setInputFiles({name:'sample.png',mimeType:'image/png',buffer:Buffer.from(source,'base64')});
 await expect(page.getByRole('button',{name:'حفظ الصورة — طلب رمز الحماية'})).toBeDisabled();
 const clean=page.getByAltText('معاينة الصورة النهائية');
 await expect(clean).toHaveJSProperty('naturalWidth',1200);
 const toggle=page.getByText('حجب بيانات حساسة (اختياري)');
 await expect(page.locator('#g16ImageCardPanel fieldset')).toBeHidden();
 await toggle.click();
 await page.getByRole('button',{name:'أضف حجبًا وأنشئ المعاينة النهائية'}).click();
 const sanitized=page.getByAltText('المعاينة النهائية بعد الحجب');
 await expect(sanitized).toHaveJSProperty('naturalWidth',1200);
 await expect(page.getByRole('button',{name:'حفظ الصورة — طلب رمز الحماية'})).toBeDisabled();
 const pixels=await sanitized.evaluate(img=>{
  const can=document.createElement('canvas');can.width=img.naturalWidth;can.height=img.naturalHeight;
  const ctx=can.getContext('2d');ctx.drawImage(img,0,0);
  return [ctx.getImageData(20,20,1,1).data[1],ctx.getImageData(600,300,1,1).data[1]];
 });
 expect(pixels[0]).toBeLessThan(12);expect(pixels[1]).toBeGreaterThan(75);
 await page.getByLabel(/راجعت الصورة النهائية/).check();
 await page.getByRole('button',{name:'حفظ الصورة — طلب رمز الحماية'}).click();
 const field=page.locator('#g16ImageCode');
 await expect(field).toBeVisible();
 await page.getByRole('button',{name:'عرض رمز البريد التجريبي'}).click();
 await expect(page.locator('#otp')).toHaveText('456321');
 await field.fill('456321');
 await page.getByRole('button',{name:'تأكيد وحفظ صورة البطاقة'}).click();
 await expect(page.locator('#g16ImageNotice')).toHaveText(/تم حفظ صورة البطاقة/);
 const {webpDimensions}=await import('../../supabase/functions/_shared/kinto-g16-static-webp-v1.mjs');
 const bytes=Buffer.from(preview.state.cards[0].image,'base64');
 expect(bytes.length).toBeLessThanOrEqual(204800);
 expect(webpDimensions(bytes)).toEqual({width:1200,height:600});
});

test('replacement and removing masks require fresh review and OTP before saving clean WebP',async({page})=>{
 await page.goto(preview.origin+'/admin');
 await page.getByRole('button',{name:'عرض بطاقات التحويل وتحديثها'}).click();
 await page.locator('article').filter({hasText:'TEST-1'}).getByRole('button',{name:'إضافة أو تغيير صورة البطاقة'}).click();
 const panel=page.locator('#g16ImageCardPanel'),input=panel.locator('input[type=file]');
 const review=panel.getByRole('checkbox'),request=panel.getByText('حفظ الصورة — طلب رمز الحماية');
 const code=panel.locator('#g16ImageCode'),save=panel.getByText('تأكيد وحفظ صورة البطاقة');
 const clean=panel.getByAltText('معاينة الصورة النهائية');
 async function select(width){
  const data=await page.evaluate(w=>{
   const c=document.createElement('canvas');c.width=w;c.height=400;
   const ctx=c.getContext('2d');ctx.fillStyle='red';ctx.fillRect(0,0,w,400);
   return c.toDataURL('image/jpeg').split(',')[1];
  },width);
  await input.setInputFiles({name:width+'.jpg',mimeType:'image/jpeg',buffer:Buffer.from(data,'base64')});
  await expect(clean).toHaveJSProperty('naturalWidth',width);
 }
 async function fresh(){
  await expect(review).not.toBeChecked();await expect(request).toBeDisabled();
  await expect(code).toBeHidden();await expect(code).toHaveValue('');await expect(save).toBeHidden();
 }
 await select(640);await fresh();
 await review.check();await request.click();await code.fill('456321');
 await panel.locator('summary').click();
 await panel.getByText('أضف حجبًا وأنشئ المعاينة النهائية').click();
 await expect(panel.getByAltText('المعاينة النهائية بعد الحجب')).toBeVisible();await fresh();
 await panel.getByText('إزالة الحجب والبدء من جديد').click();
 await expect(clean).toBeVisible();await fresh();
 await review.check();await request.click();await code.fill('456321');
 await select(800);await fresh();await expect(panel.locator('fieldset')).toBeHidden();
 const before=preview.state.cards[0].image;
 await review.check();await request.click();await code.fill('123');
 await save.click();await expect(panel.getByRole('status')).toContainText('6 أرقام');
 await code.fill('123456');await save.click();await expect(panel.getByRole('status')).toContainText('تعذر حفظ');
 expect(preview.state.cards[0].image).toBe(before);
 await code.fill('456321');await review.uncheck();await expect(save).toBeDisabled();
 await review.check();
 const expected=await clean.evaluate(async img=>{
  const blob=await (await fetch(img.src)).blob();
  return {type:blob.type,bytes:Array.from(new Uint8Array(await blob.arrayBuffer()))};
 });
 expect(expected.type).toBe('image/webp');expect(expected.bytes.length).toBeLessThanOrEqual(204800);
 const bytes=Buffer.from(expected.bytes);
 expect(bytes.toString('ascii',12,16)).toMatch(/^VP8[ L]$/);
 expect(20+bytes.readUInt32LE(16)+(bytes.readUInt32LE(16)%2)).toBe(bytes.length);
 await save.click();await expect(panel.getByRole('status')).toContainText('تم حفظ');
 expect(preview.state.cards[0].image).toBe(bytes.toString('base64'));
 await fresh();await expect(clean).toHaveCount(0);
 await input.setInputFiles({name:'bad.png',mimeType:'image/png',buffer:Buffer.from('invalid')});
 await expect(panel.getByRole('status')).toContainText('تعذر تجهيز');await expect(review).toBeDisabled();await fresh();
});

test('dense JPEG with metadata fits the limit and retains redaction after resizing',async({page})=>{
 await page.goto(preview.origin+'/admin');
 const result=await page.evaluate(async()=>{
  const canvas=document.createElement('canvas');canvas.width=canvas.height=1200;
  const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(1200,1200);
  let seed=42;
  for(let i=0;i<pixels.data.length;i+=4){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=seed>>>24;pixels.data[i+3]=255;
  }
  ctx.putImageData(pixels,0,0);
  const jpg=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.95));
  const marker=new TextEncoder().encode('Exif\0\0PRIVATE_TEST_METADATA');
  const file=new Blob([jpg.slice(0,2),new Uint8Array([255,225,0,marker.length+2]),marker,jpg.slice(2)],{type:'image/jpeg'});
  const blob=await window.KintoCardImagePrepareV1.prepare(file,window,[{x:0,y:0,width:25,height:25}]);
  const img=await createImageBitmap(blob);ctx.drawImage(img,0,0);
  return {width:img.width,type:blob.type,size:blob.size,metadata:(await blob.text()).includes('PRIVATE_TEST_METADATA'),
   black:ctx.getImageData(20,20,1,1).data[0]};
 });
 expect(result.type).toBe('image/webp');expect(result.size).toBeLessThanOrEqual(204800);
 expect(result.width).toBeLessThan(1200);expect(result.black).toBeLessThan(12);expect(result.metadata).toBe(false);
});
