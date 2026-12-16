import {test} from 'node:test'
import assert from 'node:assert/strict'
import {handle} from '../supabase/functions/kinto-signup/service.mjs'
const host='https://preview.invalid'
const vars={SIGNUP_ORIGINS:host,SIGNUP_ARMED:'yes',SIGNUP_PEPPER:'z'.repeat(32),SUPABASE_URL:host,SUPABASE_SERVICE_ROLE_KEY:'fixture',TURNSTILE_SECRET:'fixture',TURNSTILE_SITE_KEY:'fixture',DWILIO_KEY:'fixture'}
const good={action:'send',device:'fixture',phone:'9647700000000',challenge:'fixture'}
async function request({body=good,env={},origin=host,ip='192.0.2.1',cf={},timeout=false}){
 const headers={origin,'content-type':'application/json','x-forwarded-for':ip}
 const calls=[]
 const resp=await handle(new Request(host,{method:'POST',headers,body:JSON.stringify(body)}),{},k=>({...vars,...env})[k],async url=>{
  calls.push(url)
  if(timeout)throw Error('offline')
  return Response.json({success:true,hostname:'preview.invalid',action:'signup',...cf})
 })
 assert.ok(calls.every(u=>u==='https://challenges.cloudflare.com/turnstile/v0/siteverify'))
 assert.ok(!JSON.stringify(await resp.text()).includes('fixture'))
 return resp.status
}
for(const [name,scenario] of Object.entries({
 'disabled':{env:{SIGNUP_ARMED:''}},'missing secret':{env:{TURNSTILE_SECRET:''}},'absent token':{body:{...good,challenge:''}},
 'excess body':{body:{...good,extra:'x'.repeat(8193)}},'no network identity':{ip:''},
 'wrong challenge action':{cf:{action:'other'}},'hostname mismatch':{cf:{hostname:'other.invalid'}},
 'expired or replayed':{cf:{success:false,'error-codes':['timeout-or-duplicate']}},'provider down':{timeout:true}
}))test(name,async()=>assert.equal(await request(scenario),400))
test('unapproved origin',async()=>assert.equal(await request({origin:'https://other.invalid'}),403))
test('private status when not armed',async()=>assert.equal(await request({body:{action:'status'},env:{SIGNUP_ARMED:''}}),200))
test('Edge and browser use matching region tables',async()=>{
 const {readFileSync}=await import('node:fs')
 assert.deepEqual(readFileSync('js/signup-geo.json'),readFileSync('supabase/functions/kinto-signup/geo.json'))
})
