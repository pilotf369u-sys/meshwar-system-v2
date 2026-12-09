const test=require('node:test');
const assert=require('node:assert/strict');
const load=async()=>({
 ...await import('../previews/g16-customer-destination/server.mjs'),
 ...await import('../supabase/functions/_shared/kinto-g16-transfer-destination-v1.mjs')
});
const origin='http://127.0.0.1';
function harness(api,options={}){
 const {sb,state}=api.fixture();
 const handler=api.createDestinationHandler({origins:[origin],stop:'false',approve:'true',client:()=>sb,
  otpKey:'fixture-secret',mail:async code=>{state.mail=code;return true},...options});
 const call=(action,session_token,extra={},requestOrigin=origin)=>handler(new Request(origin+'/api',{
  method:'POST',headers:{Origin:requestOrigin},body:JSON.stringify({action,session_token,...extra})}));
 return {state,call,sb};
}
test('customer gets only approved destination, and staff, guests and alternate origins are denied',async()=>{
 const api=await load(),{call,state}=harness(api);
 const result=await call('customer_read',api.customer),data=await result.json();
 assert.equal(result.status,200);
 assert.match(result.headers.get('Cache-Control'),/no-store/);
 assert.deepEqual(Object.keys(data.destination).sort(),['account_reference','image','recipient_name']);
 assert.match(data.destination.image,/^data:image\/webp;base64,/);
 assert.equal(state.reads,2);
 for(const token of [api.admin,'staff-fixture-session-explicit','guest-fixture-session-explicit'])
  assert.equal((await call('customer_read',token)).status,403);
 assert.equal((await call('admin_list',api.customer)).status,403);
 assert.equal((await call('customer_read',api.customer,{amount:100})).status,400);
 assert.equal((await call('customer_read',api.customer,{},'https://untrusted.test')).status,403);
});
test('OTP activates one card, rejects replay and stale customer requests',async()=>{
 const api=await load(),{call,state,sb}=harness(api);
 const target=state.cards[1].id;
 assert.equal((await call('admin_issue',api.admin,{method_id:target,image_attested:false})).status,400);
 const reservation=await call('admin_issue',api.admin,{method_id:target,image_attested:true});
 assert.equal(reservation.status,200);
 const challenge=(await reservation.json()).challenge_id;
 assert.equal((await call('admin_activate',api.admin,{challenge_id:challenge,code:'000000'})).status,409);
 const saved=await call('admin_activate',api.admin,{challenge_id:challenge,code:state.mail});
 assert.equal(saved.status,200);
 assert.equal((await call('admin_activate',api.admin,{challenge_id:challenge,code:state.mail})).status,409);
 assert.equal((await (await call('customer_read',api.customer)).json()).destination.account_reference,'TEST-2');
 const from=sb.storage.from;
 sb.storage.from=(bucket)=>{
  const storage=from(bucket);
  return {async download(key){const loaded=await storage.download(key);state.active=state.cards[0];return loaded}};
 };
 const stale=await call('customer_read',api.customer);
 assert.equal(stale.status,409);
 assert.equal((await stale.json()).destination,undefined);
});
test('emergency switch, rate guard and invalid approved image fail closed',async()=>{
 const api=await load();
 const stopped=harness(api,{stop:'true',client:()=>assert.fail('Emergency stop reached storage')});
 assert.equal((await stopped.call('customer_read',api.customer)).status,503);
 const {call,state}=harness(api);
 state.deniedScope='destination-customer';
 assert.equal((await call('customer_read',api.customer)).status,429);
 state.deniedScope=null;
 state.active.image=Buffer.from('not WebP').toString('base64');
 assert.equal((await call('customer_read',api.customer)).status,404);
});

test('existing security sender is supported, and rejected or failed mail releases an unusable reservation',async()=>{
 const api=await load();
 const {configuredMail}=await import('../supabase/functions/_shared/kinto-g16-transfer-destination-v1.mjs');
 const sendFor=expected=>async(_url,request)=>{
  assert.equal(JSON.parse(request.body).from,expected);
  return {ok:true};
 };
 const send=sendFor('KINTO Security <security@example.test>');
 for(const sender of ['security@preview.resend.dev','Other <security@example.test>'])
  assert.equal(configuredMail({sender,email:'recipient@example.test',key:'fixture',send}),null);
 assert.equal(await configuredMail({sender:'',email:'recipient@example.test',key:'fixture',send:sendFor('KINTO Security <onboarding@resend.dev>')})('111111','image'),true);
 assert.equal(await configuredMail({sender:'security@example.test',email:'recipient@example.test',key:'fixture',send})('111111','image'),true);
 for(const mail of [async()=>false,async()=>{throw Error('timeout')}]) {
  const {call,state}=harness(api,{mail});
  for(let i=0;i<4;i++){
   const res=await call('admin_issue',api.admin,{method_id:state.cards[0].id,image_attested:true});
   assert.equal(res.status,502);
   assert.equal((await res.json()).challenge_id,undefined);
  }
 }
});

test('valid WebP bytes substituted under the existing key are withheld',async()=>{
 const api=await load(),{call,state,sb}=harness(api);
 sb.storage.from=()=>({download:async()=>({data:new Blob([Buffer.from(state.cards[1].image,'base64')])})});
 const result=await call('customer_read',api.customer);
 assert.equal(result.status,409);
 assert.equal((await result.json()).destination,undefined);
});

test('old image-read and OTP RPC contracts do not fall back to weaker behavior',async()=>{
 const api=await load(),{call,state,sb}=harness(api,{mail:async()=>assert.fail('Old reservation triggered email')});
 const rpc=sb.rpc;
 sb.rpc=async(name,args)=>{
  if(name==='kinto_g16_customer_otp_reserve_v2')return {error:{code:'PGRST202'}};
  const response=await rpc(name,args);
  if(name==='kinto_g16_destination_read_v1')delete response.data.destination.image_sha256;
  return response;
 };
 sb.storage.from=()=>assert.fail('Old destination triggered an image read');
 assert.equal((await call('customer_read',api.customer)).status,404);
 assert.equal((await call('admin_issue',api.admin,{method_id:state.cards[0].id,image_attested:true})).status,503);
});
