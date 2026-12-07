const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const test=require('node:test');
const load=async()=>({
 ...await import('../prototypes/kinto-g16-server-invoice/handler.mjs'),
 ...await import('../prototypes/kinto-g16-server-invoice/render.mjs'),
 ...await import('../prototypes/kinto-g16-server-invoice/fixtures.mjs')
});
const request=body=>new Request('http://127.0.0.1/g16/prepare',{method:'POST',body:JSON.stringify(body)});
function prepare(api,repo=api.repository(),input={},settings=api.switches){
 return api.createLocalHandler({switches:settings,repository:repo})(
  request({order_id:api.orderId,session_token:api.sessionToken,...input}));
}

test('pinned copy equals the original and refuses modified bytes before evaluation',async()=>{
 const api=await load();
 const copy=readFileSync('prototypes/kinto-g16-server-invoice/invoice-renderer-v94.js');
 assert.deepEqual(copy,readFileSync('js/kinto-bundle-ui-v93.js'));
 const {order,stock}=api.context();
 assert.throws(()=>api.renderInvoiceTotal(order,stock,{source:Buffer.concat([copy,Buffer.from('\nthrow Error("tampered")')])}),/RENDERER_HASH_MISMATCH/);
});

test('server fixture prepares each supported literal and refuses nonpayable invoice modes',async()=>{
 const api=await load();
 for(const [name,patch,total,supported] of api.invoiceCases){
  const response=await prepare(api,api.repository(api.context(patch)));
  assert.equal(response.status,supported?200:409,name);
  const body=await response.json();
  if(supported){
   assert.equal(body.total,total,name);
   assert.ok(body.message.includes('رقم التحويل: TEST-0001'));
   assert.ok(body.message.includes('الإجمالي: '+total));
  }else assert.equal(body.message,undefined,name);
 }
});

test('rejects browser amount, account, recipient, card, customer, revision and display-mode fields',async()=>{
 const api=await load();
 for(const key of ['amount','total','account_reference','recipient','card_id','customer_id','revision','mode','evidence']){
  const repo=api.repository();
  repo.rpc=()=>assert.fail('Unexpected backend access for malformed request');
  assert.equal((await prepare(api,repo,{[key]:'forged'})).status,400,key);
 }
 const repo=api.repository();
 const oversized=await api.createLocalHandler({switches:api.switches,repository:repo})(request({junk:'x'.repeat(4096)}));
 assert.equal(oversized.status,413);
});

test('rejects swapped binding and snapshot, unknown or historical views and missing offline dependencies',async()=>{
 const api=await load();
 const contexts=[
  api.context({id:api.productId}),api.context({customer_id:'other-customer'}),
  api.context({status:'تمت الموافقة'}),api.context({details:{stock_adjustment_v58:{}}}),
  ...['historical','inventory-preview','coupon-rewritten','paid-invoice','unknown'].map(mode=>api.context({}, {mode})),
  api.context({},{revision:'wrong'}),api.context({},{rendererHash:'wrong'}),
  {...api.context({details:{source:'local_store',product_id:api.productId}}),stock:[]}
 ];
 for(const snapshot of contexts){
  const response=await prepare(api,api.repository(snapshot));
  assert.equal(response.status,409);
  assert.equal((await response.json()).message,undefined);
 }
 const repo=api.repository();
 repo.readOrderBinding=async()=>({orderId:api.productId,customerId:api.customerId});
 assert.equal((await prepare(api,repo)).status,404);
});

test('refuses order, customer and bank changes before emitting the message',async()=>{
 const api=await load();
 for(const mutation of [
  value=>{value.order.total_price++},
  value=>{value.revision='r2'},
  value=>{value.order.customer_id='reassigned'},
  value=>{value.stock[0].stock_quantity--}
 ]){
  const repo=api.repository();
  const saved=api.context();
  let reads=0;
  repo.readInvoiceContext=async()=>{if(++reads===2)mutation(saved);return saved};
  const res=await prepare(api,repo);
  assert.equal((await res.json()).error,'INSTRUCTIONS_CHANGED');
 }
 const repo=api.repository();
 const cards=await repo.readVerifiedCards();
 let reads=0;
 repo.readVerifiedCards=async()=>{if(++reads===2)cards[0].account_reference='CHANGED';return cards};
 assert.equal((await (await prepare(api,repo)).json()).error,'INSTRUCTIONS_CHANGED');
 for(const change of [row=>row.is_enabled=false,row=>row.account_reference='fake\namount',row=>row.method_type='gateway']){
  const repo=api.repository();
  change((await repo.readVerifiedCards())[0]);
  assert.equal((await (await prepare(api,repo)).json()).error,'CARD_NOT_VERIFIED');
 }
});

test('shares the existing budget and permission guards and defaults to stopped',async()=>{
 const api=await load();
 const repo=api.repository();
 const employee=await repo.readEmployee(api.sessionToken);
 assert.equal((await prepare(api,repo,{},{})).status,503);
 assert.equal((await prepare(api,repo,{session_token:'not-authenticated-0123456789'})).status,403);
 employee.permissions={orders:'true'};
 assert.equal((await prepare(api,repo)).status,403);
 employee.permissions={};
 for(const role of [null,employee.id]){
  const seen=[];
  repo.rpc=async(name,args)=>{seen.push([name,args.p_scope,args.p_actor]);return {data:args.p_actor!==role}};
  assert.equal((await prepare(api,repo)).status,429);
  assert.deepEqual(seen.map(row=>row[2]),role===null?[null]:[null,employee.id]);
 }
 repo.rpc=async()=>({error:new Error('Unavailable')});
 assert.equal((await prepare(api,repo)).status,503);
});
