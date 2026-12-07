const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const guards=require('../supabase/functions/_shared/kinto-g16-request-guards-v1.mjs');
const {stripTypeScriptTypes}=require('node:module');
const source=fs.readFileSync(path.join(__dirname,'../supabase/functions/kinto-g16-employee-manual-cards-read-v1/index.ts'),'utf8');
function boot(){
 const js=stripTypeScriptTypes(source.replace(/^import .*;\n/gm,''));
 let handler,enabled=false,role='employee',reads=0,permissions=undefined;
 let emergencyStop='false',denyBudget=undefined,rateError=false;
 const budgets=[];
 let pilotEmployee='';
 const origin='https://shopkinto.com';
 class FakeResponse{constructor(body,options){this.body=body;this.status=options.status}}
 const deno={env:{get(k){return ({KINTO_G16_EMPLOYEE_CARDS_READ_APPROVED:enabled?'true':'false',
  KINTO_G16_CARDS_ALLOWED_ORIGINS:origin,
  KINTO_G16_EMERGENCY_STOP:emergencyStop,KINTO_G16_PILOT_EMPLOYEE_ID:pilotEmployee,SUPABASE_URL:'https://example.invalid',SUPABASE_SERVICE_ROLE_KEY:'not-real'})[k]}},serve(fn){handler=fn}};
 const row={id:'card-1',method_type:'manual',label:'Validated',provider:'Example bank',
  recipient_name:'Verified',account_reference:'NUMBER',
  destination_verified_at:'2026-11-27T05:00:00Z',is_enabled:true};
 const sb={rpc:async()=>({data:{ok:true,employee:{id:'employee-fixture',role,permissions}},error:null}),from(table){
  assert.ok(['kinto_payment_methods_g16','kinto_g16_card_assets_v1'].includes(table));reads++;
  return {select(){return this},eq(){return this},not(){return this},order(){return this},
   in(){return this},
   async limit(){return {data:table==='kinto_payment_methods_g16'?[row]:[],error:null}}};
 },storage:{from(){return {createSignedUrl:async()=>({data:null,error:{message:'no image'}})}}}};
 const verifyIdentity=sb.rpc;
 sb.rpc=async(name,args)=>{
  if(name!=='kinto_g16_take_edge_budget_v1')return verifyIdentity(name,args);
  budgets.push(args);
  return {data:args.p_actor!==denyBudget,error:rateError?{}:null};
 };
 new Function('Deno','createClient','Response',...Object.keys(guards),js)(deno,()=>sb,FakeResponse,...Object.values(guards));
 const request=(at=origin)=>({method:'POST',headers:{get(k){return k==='origin'?at:k==='content-length'?'90':null}},
  text:async()=>JSON.stringify({action:'list_verified_manual_cards',session_token:'x'.repeat(40)})});
 return {call:at=>handler(request(at)),enable:()=>{enabled=true},setRole:x=>{role=x},setPermissions:x=>{permissions=x},setEmergencyStop:value=>{emergencyStop=value},setBudgetDeny:value=>{denyBudget=value},setBudgetError:()=>{rateError=true},budgets:()=>budgets,setPilotEmployee:x=>{pilotEmployee=x},reads:()=>reads};
}
test('new employee catalogue refuses requests while release switch is disabled',async()=>{
 const env=boot();const result=await env.call();
 assert.equal(result.status,503);assert.equal(env.reads(),0);
});
test('cross-origin calls denied before accessing existing G16 rows',async()=>{
 const env=boot();env.enable();assert.equal((await env.call('https://evil.invalid')).status,403);
 assert.equal(env.reads(),0);
});
test('existing verified employee can read current G16 approved bank rows',async()=>{
 const env=boot();env.enable();const result=await env.call();
 assert.equal(result.status,200);assert.equal(JSON.parse(result.body).cards.length,1);
 assert.equal(env.reads(),2);
});
test('valid session without employee role is denied',async()=>{
 const env=boot();env.enable();env.setRole('viewer');
 assert.equal((await env.call()).status,403);assert.equal(env.reads(),0);
});

test('bank account catalogue is denied to staff without order permissions',async()=>{
 for(const p of [{orders:false},{manage_orders:false},'invalid-json',[]]){
  const h=boot();h.enable();h.setPermissions(p);
  const result=await h.call();
  assert.equal(result.status,403,JSON.stringify(p));
  assert.equal(JSON.parse(result.body).error,'ORDER_PERMISSION_DENIED');
  assert.equal(h.reads(),0);
 }
});

test('cards CORS OPTIONS 204 has no body (Deno Response contract)',()=>{
 assert.match(source,/if\([^\n]*method==='OPTIONS'\)/);
 assert.ok(source.includes('new Response(status===204?null:JSON.stringify('));
 assert.throws(()=>new Response(JSON.stringify({ok:true}),{status:204}),TypeError);
 assert.equal(new Response(null,{status:204}).status,204);
});

test('emergency stop blocks approved service before data access',async()=>{
 const h=boot();h.enable();
 for(const value of [undefined,'true']){
  h.setEmergencyStop(value);
  assert.equal((await h.call()).status,503);
 }

});

test('G16 pilot rejects unapproved employee account before sensitive reads',async()=>{
 const h=boot();h.enable();
 h.setPilotEmployee('different-employee');
 const result=await h.call();
 assert.equal(result.status,403);
 assert.equal(JSON.parse(result.body).error,'PILOT_EMPLOYEE_DENIED');
 assert.equal(h.reads(),0);
});

test('global and verified-actor budgets reject overlimit and fail closed',async()=>{
 for(const actor of [null,'employee-fixture']){
  const env=boot();env.enable();env.setBudgetDeny(actor);
  assert.equal((await env.call()).status,429);
  assert.deepEqual(env.budgets().map(entry=>entry.p_actor),actor===null?[null]:[null,actor]);
 }
 const env=boot();env.enable();env.setBudgetError();
 assert.equal((await env.call()).status,503);
});
