import {handle} from '../supabase/functions/kinto-signup/service.mjs'
import geo from '../js/signup-geo.json' with {type:'json'}
import assert from 'node:assert/strict'
import {readFileSync as read} from 'node:fs'
import {test} from 'node:test'
const origin='https://preview.invalid'
const valid={action:'verify',phone:'9647701234567',device:'device',id:'test',code:'123456',name:'Test',country:'IQ',state:'بغداد',password:'test-only',address:'test',secondary:'07700000002'}
async function run(data,{off=false,verified=true,stop=false,bad=false,disabled=false}={}){
 const calls=[]
 const req=new Request(origin,{method:'POST',headers:{origin,'x-forwarded-for':'192.0.2.1','Content-Type':'application/json'},body:JSON.stringify(data)})
 const resp=await handle(req,geo,k=>disabled&&k==='DWILIO_KEY'?'':k==='SIGNUP_ARMED'?'yes':k==='SIGNUP_PEPPER'?'x'.repeat(32):origin,async (url,o)=>{
  const b=JSON.parse(o.body)
  calls.push(b.op||url.split('/').pop())
  if(b.op)return Response.json(off||stop&&b.op==='finish'?{}:b.op==='start'?{id:'test'}:{ok:true})
  if(url.endsWith('siteverify'))return Response.json({success:!bad,action:'signup',hostname:'preview.invalid'})
  if(url.endsWith('sms'))return Response.json({messageId:'test'},{status:202})
  if(url.endsWith('verify'))return Response.json({verified})
  throw Error()
 })
 return [await resp.json(),calls]
}
test('countries, linked regions',()=>{
 assert.equal(Object.keys(geo).length,249);assert.equal(geo.IQ[1].length,19);assert.equal(geo.TR[1].length,81)
 assert.equal(new Set(Object.values(geo).map(x=>x[0])).size,249)
})
const send={...valid,action:'send',challenge:'test'}
test('send',async()=>assert.deepEqual(await run(send),[{id:'test'},['siteverify','start','sms','sent']]))
test('disabled',async()=>assert.deepEqual(await run(send,{off:true}),[{ok:false},['siteverify','start']]))
test('missing secrets',async()=>assert.deepEqual(await run(send,{disabled:true}),[{ok:false},[]]))
test('bot check',async()=>assert.deepEqual(await run(send,{bad:true}),[{ok:false},['siteverify']]))
test('invalid code',async()=>assert.deepEqual(await run(valid,{verified:false}),[{ok:false},['try','verify','wrong']]))
test('stop during verify',async()=>assert.deepEqual(await run(valid,{stop:true}),[{ok:false},['try','verify','finish']]))
test('valid',async()=>assert.deepEqual(await run(valid),[{ok:true},['try','verify','finish']]))
for(const [k,v] of Object.entries({state:'Ankara',country:'GB',phone:'07701234567',password:'a',code:'xx',name:'',address:'',ageGroup:'unknown',gender:'bad',email:'bad',secondary:'abc'})){
 test('reject '+k,async()=>assert.deepEqual(await run({...valid,[k]:v}),[{ok:false},[]]))
}
test('no client override of account role, prices or credit',async()=>{
 const code=read('supabase/functions/kinto-signup/service.mjs','utf8')
 assert.doesNotMatch(code,/\.\.\.b\b/)
 assert.match(code,/step\('finish',\{\.\.\.attempt,name:name.trim\(\),password,country:label,state,address:address.trim\(\),secondary,email,ageGroup,gender\}/)
})
test('SQL scope and rollback',()=>{
 const sql=read('registration/install.sql','utf8')
 assert.match(sql,/field NOT IN \('secondary_phone'\)/)
 assert.doesNotMatch(sql,/update public\.(orders|payments)|delete from public.customers/i)
 assert.ok(read('registration/rollback.sql','utf8').includes(read('registration/profile-original.sql','utf8')))
})

test('empty optional fields allowed',async()=>assert.equal((await run({...valid,secondary:''}))[0].ok,true))
