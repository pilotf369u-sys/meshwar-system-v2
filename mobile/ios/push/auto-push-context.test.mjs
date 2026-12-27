import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../Sources/KintoPreview.swift',import.meta.url),'utf8');
const js=source.match(/private let context = #"""\n([\s\S]*?)\n    """#/)[1];
const script=new vm.Script('(function(previousRole){'+js+'})(previousRole)');
const exp='2099-01-01T00:00:00Z';
const data=(token,expiresAt=exp)=>JSON.stringify({token,expiresAt});
const keys={customer:'kinto_customer_review_session_v132',employee:'kinto_employee_session_v143',admin:'kinto_admin_session_v147',vendor:'meshwar_vendor_session_v95'};
function check({path='/dashboard.html',search='',origin='https://shopkinto.com',sessions={},local={},previousRole='',frame=null,delegated=false,child=false}={}){
 const window={};
 const ctx={window,top:child?{}:window,previousRole,URLSearchParams,location:{origin,pathname:path,search},sessionStorage:{getItem:k=>sessions[k]??null},localStorage:{getItem:k=>local[k]??null},staffCustomerReadOnlyV151:delegated,document:{getElementById:id=>['vendorFrame','app'].includes(id)&&frame?{contentWindow:{location:frame}}:null}};
 return JSON.parse(JSON.stringify(script.runInNewContext(ctx)));
}
for(const role of ['customer','employee','admin','vendor']){
 const path=role==='customer'?'/dashboard.html':role==='vendor'?'/vendor-dashboard-v2.html':'/'+role+'-dashboard.html';
 const sessions={[keys[role]]:data(role+'-session')};
 assert.deepEqual(check({path,sessions,previousRole:role}),{role,token:role+'-session',previous:role+'-session'});
}
assert.equal(check({search:'?customerId=123',sessions:{[keys.customer]:data('customer-session')}}).token,'customer-session');
assert.equal(check({search:'?VIEWEDBY=employee&customerId=123',sessions:{[keys.customer]:data('customer-session')}}).role,'');
assert.equal(check({delegated:true,sessions:{[keys.customer]:data('customer-session')}}).role,'');
assert.equal(check({local:{kinto_customer_session_v150:data('persistent')}}).token,'persistent');
assert.equal(check({local:{kinto_customer_logged_out_v150:'1',kinto_customer_session_v150:data('persistent')}}).token,'');
assert.equal(check({path:'/employee-dashboard.html',sessions:{[keys.employee]:data('expired','2000-01-01')}}).token,'');
assert.equal(check({path:'/vendor-dashboard.html',sessions:{[keys.vendor]:data('vendor')},frame:{origin:'https://shopkinto.com',pathname:'/vendor-dashboard-v2.html'}}).token,'vendor');
assert.equal(check({path:'/vendor-dashboard.html',sessions:{[keys.vendor]:data('vendor')},frame:{origin:'https://wrong.invalid',pathname:'/vendor-dashboard-v2.html'}}).role,'');
assert.equal(check({path:'/vendor-dashboard.html',sessions:{[keys.vendor]:data('vendor')}}).role,'');
for(const role of ['employee','admin']){
 const frame={origin:'https://shopkinto.com',pathname:'/'+role+'-dashboard.html'};
 const sessions={[keys[role]]:data(role+'-shell-session')};
 assert.equal(check({path:'/external-shipping-shell.html',search:'?screen='+role,frame,sessions}).token,role+'-shell-session');
 assert.equal(check({path:'/external-shipping-shell.html',search:'?screen='+role,frame:{...frame,origin:'https://wrong.invalid'},sessions}).role,'');
}
assert.equal(check({path:'/external-shipping-shell.html',search:'?screen=world_employee',frame:{origin:'https://shopkinto.com',pathname:'/employee-dashboard.html'},sessions:{[keys.employee]:data('employee')}}).role,'');
assert.equal(check({path:'/external-shipping-shell.html',search:'?screen=admin&screen=employee',frame:{origin:'https://shopkinto.com',pathname:'/employee-dashboard.html'},sessions:{[keys.employee]:data('employee')}}).role,'');
assert.equal(check({path:'/login.html',previousRole:'vendor'}).previous,'');
assert.equal(check({path:'/local-stores.html',previousRole:'customer',sessions:{[keys.customer]:data('still-live')}}).previous,'still-live');
assert.deepEqual(check({path:'/employee-dashboard.html',previousRole:'customer',sessions:{[keys.employee]:data('employee-new'),[keys.customer]:data('customer-old')}}),{role:'employee',token:'employee-new',previous:'customer-old'});
assert.equal(check({origin:'https://evil.invalid'}),null);
assert.equal(check({child:true}),null);
assert(!source.includes("append(byId('messageBell') || document.querySelector('.admin-brand-header'),'iosNotify'"));
assert(!source.includes("append(byId('vendorTabBtn-notifications'),'iosNotify'"));
assert(source.includes("action == \"pushLogout\""));
assert(source.includes("guard save(b) else { return }"));
assert(source.includes("kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly"));
assert(source.includes("if b.confirmed && offer == nil { return }"));
console.log('Automatic push context: 28 checks passed; no network or production accounts.');
