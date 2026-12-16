import {test} from 'node:test'
import assert from 'node:assert/strict'
import geo from '../js/signup-geo.json' with {type:'json'}
import {readFileSync} from 'node:fs'
test('form sequence using simulated DOM, invalid OTP, then success',async()=>{
 const html=readFileSync('register.html','utf8')
 const nodes=Object.fromEntries([...html.matchAll(/ id="(\w+)"/g)].map(m=>[m[1],{parentElement:{},options:[],append(o){this.options.push(o)},replaceChildren(o){this.options=[o];this.value=''},focus(){},scrollIntoView(){}}]))
 const form=nodes.signup
 const fields={phone:'٠٧٧٠١٢٣٤٥٦٧',name:'تجربة',address:'اختبار',password:'test-only',confirm:'test-only',secondary:'07700000002',email:''}
 form.querySelectorAll=()=>Object.entries(fields).map(([name,value])=>({name,value}))
 form.querySelector=()=>({});nodes.altDial.prepend=nodes.dial.prepend=()=>{};form.reset=()=>{}
 globalThis.document={getElementById:k=>nodes[k],head:{append:s=>s.onload()},createElement:()=>({})}
 globalThis.Option=class{constructor(name,value){this.value=value}}
 globalThis.turnstile={render:(x,p)=>p.callback('challenge')}
 globalThis.setInterval=()=>{}
 const calls=[]
 globalThis.fetch=async(url,opts)=>{
  if(url.includes('dial'))return Response.json({IQ:'964',TR:'90'});if(!opts)return Response.json(geo)
  const x=JSON.parse(opts.body);calls.push(x)
  return Response.json(x.action==='status'?{enabled:true}:x.action==='send'?{id:'test'}:{ok:x.code==='123456'})
 }
 await import('../js/signup.mjs')
 assert.equal(nodes.country.options.length,249)
 nodes.state.value='بغداد';nodes.country.value='TR';nodes.country.onchange()
 assert.equal(nodes.state.value,'');assert.equal(nodes.state.options.length,82)
 nodes.country.value='IQ';nodes.country.onchange();nodes.state.value='بغداد'
 const submit=()=>form.onsubmit({preventDefault(){}})
 await submit()
 assert.equal(calls[1].phone,'9647701234567');assert.ok(!('password' in calls[1]))
 nodes.code.value='000000';await submit();assert.equal(form.hidden,false)
 nodes.code.value='١٢٣٤٥٦';await submit();assert.equal(form.hidden,true)
})
