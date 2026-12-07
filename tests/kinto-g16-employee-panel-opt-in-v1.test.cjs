const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),
 path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const js=fs.readFileSync(path.join(root,'js/kinto-g16-employee-panel-v1.js'),'utf8');
const html=fs.readFileSync(path.join(root,'employee-dashboard.html'),'utf8');
test('panel script is syntactically valid and uses the dashboard order permission',()=>{
 assert.doesNotThrow(()=>new vm.Script(js,{filename:'g16-panel.js'}));
 assert.match(js,/can\('orders'\)/);
});
test('opt-in script adds a single standalone loader and never overrides existing functions',()=>{
 const tag='js/kinto-g16-employee-panel-v1.js?v=20261207-order-permission';
 assert.equal(html.split(tag).length-1,1);
 for(const name of ['saveOrderRow','openOrderDetailsById','sendChatMessage','setOrderStatus','customer_checkout']){
  assert.equal(js.includes(name+'='),false,'Must not override '+name);
 }
});
test('employee panel only sends the approved customer instruction and never updates orders',()=>{
 for(const pattern of ['.update(','.insert(','.upsert(','.delete(',
  'window.open(','location.replace(','saveOrderRow('])
  assert.equal(js.includes(pattern),false,'Forbidden '+pattern);
 assert.equal((js.match(/fetch\(/g)||[]).length,1,'Only the verified admin card image URL may be fetched');
 assert.match(js,/fetch\(card[.]image_url,\{credentials:'omit',cache:'no-store'\}\)/);
 assert.match(js,/navigator[.]clipboard/);
 assert.match(js,/send[.]addEventListener\('click'/);
 assert.match(js,/root[.]confirm\(/);
 assert.match(js,/employee_chat_send_v61/);
 assert.match(js,/p_file_url:fileUrl/);
 assert.match(js,/KintoAttachmentAccessV1[.]upload\(sb,file,'chat',String\(fresh[.]customerId\)\)/);
 assert.match(js,/root[.]location[.]assign\(url\)/);
 assert.match(js,/تأكيد التسديد يبقى يدوياً/);
 assert.doesNotMatch(js,/mark_as_paid|stock_deduct|saveOrderRow/);
 assert.match(js,/requiresEmployeeSend|KintoG16EmployeeInstructionsReadV1/);
});
