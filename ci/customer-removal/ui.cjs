const {chromium}=require('playwright'),fs=require('fs'),assert=require('assert');
const html=fs.readFileSync('admin-dashboard.html','utf8'),js=fs.readFileSync('js/admin-ios-deletion.js','utf8');
(async()=>{
const b=await chromium.launch({executablePath:'/usr/bin/chromium'});
try{
for(const width of [360,1366]){
const p=await b.newPage({viewport:{width,height:800},hasTouch:true});
await p.setContent('<html dir="rtl"><meta name="viewport" content="width=device-width">'+html.match(/<details id="iosDeletionQueue".*?<\/details>/)[0]+'<button id="remove" onclick="deleteCustomer(1)">حذف</button>');
await p.addScriptTag({content:`
window.KintoAdminSessionV147={read:()=>({token:'admin-session'})};
let accept=false, problem=false, removed=false,calls=0,refresh=0,msg='',paths=['reviews/'+'a'.repeat(36)+'/'+'b'.repeat(36)+'.webp'];
window.confirm=()=>accept;window.alert=t=>msg=t;
const editCustomerIndex={value:''},getCloudCustomerById=()=>({name:'Test',code:'C1'}),loadCustomers=()=>refresh++;
window.ensureCustomerSupabase=async()=>({
 rpc:async(name,args)=>{
 if(name==='admin_remove_customer_v1'){if(args.p_confirm)calls++;return {data:problem?{ok:false,error:'OPEN_ORDER'}:{ok:true,preview:!args.p_confirm}}}
 if(name==='admin_customer_media_retry_v1')return {data:{ok:true,paths}};
 return {data:{ok:true,items:[]}} },
 storage:{from:()=>({remove:async()=>{if(!removed)return {error:'offline'};paths=[];return {}}})}
});
`+html.slice(html.indexOf('async function deleteCustomer('),html.indexOf('function resetCustomerForm()',html.indexOf('async function deleteCustomer(')))});
await p.addScriptTag({content:js});
await p.tap('#remove');assert.equal(await p.evaluate(()=>calls),0);
await p.evaluate(()=>{accept=true;problem=true});await p.tap('#remove');assert.match(await p.evaluate(()=>msg),/مفتوح/);
await p.evaluate(()=>problem=false);await p.tap('#remove');assert.match(await p.evaluate(()=>msg),/تنظيف الصور/);
await p.tap('summary');await p.evaluate(()=>removed=true);await p.tap('#retryCustomerMediaBtn');
assert.deepEqual(await p.evaluate(()=>[calls,refresh,paths.length,document.documentElement.scrollWidth<=innerWidth]),[1,1,0,true]);
console.log(width,'PASS');
}
}finally{await b.close()}
})()
