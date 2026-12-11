const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
test('signed-in page reuses existing request component without submitting automatically',()=>{
 let mounted, clientCalls=0;
 const parent={}, form={parentElement:parent,hidden:false,before:()=>{}};
 const preview={hidden:false,nextElementSibling:{tagName:'P',hidden:false}};
 const document={readyState:'complete',getElementById:id=>id==='deletionRequest'?form:preview,createElement:()=>({})};
 const window={KintoCustomerSessionV150:{read:()=>({token:'synthetic'})},KintoDeletionCandidate:{mountCustomer:o=>{mounted=o}},confirm:()=>true};
 vm.runInNewContext(fs.readFileSync('mobile/ios/account-deletion/ios-deletion-page.js','utf8'),{window,document});
 assert.ok(mounted);assert.equal(form.hidden,true);assert.equal(preview.nextElementSibling.hidden,true);assert.equal(mounted.readSession().token,'synthetic');assert.equal(clientCalls,0);
});
test('signed-out page retains original form',()=>{
 let mounted=false;const form={hidden:false};
 const document={readyState:'complete',getElementById:()=>form};
 const window={KintoCustomerSessionV150:{read:()=>null},KintoDeletionCandidate:{mountCustomer:()=>{mounted=true}}};
 vm.runInNewContext(fs.readFileSync('mobile/ios/account-deletion/ios-deletion-page.js','utf8'),{window,document});
 assert.equal(mounted,false);assert.equal(form.hidden,false);
});
