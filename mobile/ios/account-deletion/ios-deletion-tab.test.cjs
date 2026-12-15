const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('mobile/ios/account-deletion/ios-deletion-tab.js','utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function setup({session=true,count=3,error=false}={}) {
 class El {
  constructor(tag='div'){this.tagName=tag;this.children=[];this.events={};this.hidden=false;this.textContent='';this.attrs={};}
  setAttribute(k,v){this.attrs[k]=v}
  append(...items){this.children.push(...items)}
  insertBefore(item,before){const idx=this.children.indexOf(before);if(idx<0)this.children.push(item);else this.children.splice(idx,0,item)}
  querySelector(sel){if(sel==='[data-deletion-tab]')return this.children.find(c=>c.attrs['data-deletion-tab']!==undefined)||null;if(sel==='[data-deletion-admin] button')return this.refresh||null;return null}
  addEventListener(name,fn){this.events[name]=fn}
  get nextSibling(){return null}
 }
 const customers=new El(),heading=new El('h3');customers.children=[heading];
 const sectionLink=new El('a');let calls=0,refreshes=0;
 const document={readyState:'complete',getElementById:id=>id==='customers'?customers:null,createElement:t=>new El(t),querySelectorAll:()=>[sectionLink]};
 const window={KintoAdminSessionV147:{read:()=>session?{token:'admin'}:null},ensureCustomerSupabase:async()=>({rpc:async(name,args)=>{calls++;assert.equal(name,'kinto_ios_admin_deletion_queue_v1');assert.equal(args.p_admin_session_token,'admin');return error?{error:{message:'offline'}}:{data:{ok:true,pending_count:count}}}}),KintoDeletionAdminCandidate:{mount:({container})=>{container.refresh={click:()=>{refreshes++}}}}};
 vm.runInNewContext(source,{window,document});
 return {customers,sectionLink,get calls(){return calls},get refreshes(){return refreshes}};
}
test('badge reports server count and opens requests using administrator session',async()=>{
 const env=setup();await flush();const tab=env.customers.children.find(x=>x.attrs['data-deletion-tab']!==undefined);
 assert.equal(tab.children[0].textContent,'3');await tab.events.click();assert.equal(env.refreshes,1);assert.equal(env.calls,2);
});
test('failure never displays an incorrect zero count',async()=>{
 const env=setup({error:true});await flush();const tab=env.customers.children.find(x=>x.attrs['data-deletion-tab']!==undefined);
 assert.equal(tab.children[0].textContent,'—');assert.ok(env.customers.children.some(x=>x.textContent.includes('تعذر جلب')));
});
test('missing admin session never sends request',async()=>{const env=setup({session:false});await flush();assert.equal(env.calls,0)});
