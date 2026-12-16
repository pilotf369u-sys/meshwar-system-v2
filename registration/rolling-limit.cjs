// Isolated PostgreSQL test fixture only. Never run against production.
const assert=require('node:assert/strict')
module.exports=async({step,p,query})=>{
 const phone='9647700000084'
 const start=i=>step('start',{phone,ip:'addr'+i,device:'session'+i})
 const shift=mins=>p.query("update kinto_signup.requests set ts=ts-$2*interval '1 minute' where phone=$1",[phone,mins])
 for(let i=0;i<5;i++){
  assert((await start(i)).id)
  await shift(240)
 }
 const concurrent=await Promise.all([start(5),start(6)])
 assert.equal(concurrent.filter(r=>r.id).length,1)
 await shift(16)
 assert.deepEqual(await start(7),{})
 assert.equal(await query('select count(*) v from kinto_signup.requests where phone=$1',[phone]),'6')
 assert((await step('start',{phone:'9647700000085',ip:'addr7',device:'session7'})).id)
 await shift(223)
 assert.deepEqual(await start(8),{}) // oldest is 23h59m
 await shift(2)
 assert((await start(9)).id)
 await shift(16)
 assert.deepEqual(await start(10),{}) // only one slot reopened
 console.log('PASS six per rolling 24h, simultaneous boundary, independent numbers, 23:59 block, 24:01 single slot')
}
