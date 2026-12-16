async function bounded(req){
 if(!req.body||Number(req.headers.get('content-length'))>8192)throw Error()
 const reader=req.body.getReader(),bytes=new Uint8Array(8192)
 let n=0
 try{
  for(;;){
   const {done,value}=await reader.read()
   if(done)break
   if(n+value.length>bytes.length){await reader.cancel();throw Error()}
   bytes.set(value,n);n+=value.length
  }
 }finally{reader.releaseLock()}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,n)))
}
const valid=(s,max)=>typeof s==='string' && s.trim().length && s.length<=max && !/[<>\x00-\x1f]/.test(s)
export async function handle(req,geo,env,send){
 const origin=req.headers.get('origin')
 const local=origin==='http://localhost:8765'
 if((!local&&!origin?.startsWith('https://')) || !env('SIGNUP_ORIGINS')?.split(',').map(s=>s.trim()).includes(origin))return new Response(null,{status:403})
 const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'content-type, authorization','Access-Control-Allow-Methods':'POST,OPTIONS','Cache-Control':'no-store','Vary':'Origin'}
 if(req.method==='OPTIONS')return new Response(null,{headers})
 const reply=(data,status=200)=>Response.json(data,{status,headers})
 const fail=()=>reply({ok:false},400)
 try{
  if(req.method!=='POST'||!req.headers.get('content-type')?.startsWith('application/json'))return fail()
  const b=await bounded(req), key=env('SUPABASE_SERVICE_ROLE_KEY'), api=env('DWILIO_KEY')
  const site=env(local?'TRIAL_SITE_KEY':'TURNSTILE_SITE_KEY'), secret=env(local?'TRIAL_SECRET':'TURNSTILE_SECRET'), salt=env('SIGNUP_PEPPER')
  const configured=key&&api&&site&&secret&&salt&&env('SIGNUP_ARMED')==='yes'&&salt.length>=32
  if(!configured)return b.action==='status'?reply({enabled:false}):fail()
  async function post(url,body,extra={}){
   return send(url,{method:'POST',headers:{'Content-Type':'application/json',...extra},body:JSON.stringify(body),signal:AbortSignal.timeout(10000),redirect:'error'})
  }
  async function step(op,p={}){
   const res=await post(env('SUPABASE_URL')+'/rest/v1/rpc/kinto_signup_step',{op,p},{apikey:key,Authorization:'Bearer '+key})
   if(!res.ok)throw Error()
   return res.json()
  }
  if(b.action==='status'){
   const {enabled,emergency}=await step('status')
   return reply(enabled?{enabled,site,emergency}:{enabled:false})
  }
  if(!['send','verify'].includes(b.action)||typeof b.phone!=='string'||!/^9647\d{9}$/.test(b.phone)||!valid(b.device,80))return fail()
  const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(salt+s)))).join('-')
  const phone=b.phone, p={phone,device:await hash(b.device)}
  const provider=(route,data)=>post('https://api.dwilio.com/api/'+route,data,{Authorization:'Bearer '+api})
  if(b.action==='send'){
   const emergency=b.emergency===true
   if(emergency){
    const state=await step('status')
    if(!state.enabled||state.emergency!==true)return fail()
   }else if(!valid(b.challenge,2048))return fail()
   const ip=req.headers.get('x-forwarded-for')?.split(',').pop().trim()
   if(!ip||!/^[0-9a-f:.]{2,45}$/i.test(ip))return fail()
   let replay
   if(!emergency){
   const cf=await post('https://challenges.cloudflare.com/turnstile/v0/siteverify',{secret,response:b.challenge})
   const check=await cf.json()
   if(!cf.ok||check.success!==true||check.hostname!==new URL(origin).hostname||check.action!=='signup')return fail()
   replay=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(b.challenge))),x=>x.toString(16).padStart(2,'0')).join('')
   }
   const {id}=await step('start',{...p,emergency,ip:await hash('ip:'+ip),challenge_hash:replay})
   if(!id)return fail()
   const res=await provider('sms',{phone,channel:'whatsapp'})
   if(res.status!==202||!(await res.json()).messageId||!(await step('sent',{...p,id})).ok)return fail()
   return reply({id})
  }
  const {id,code,name,password,country,state,address,secondary='',email='',ageGroup='',gender=''}=b
  if(!valid(id,40)||typeof code!=='string'||!/^\d{6}$/.test(code)||!valid(name,100)||!valid(address,350)||
   typeof password!=='string'||password.trim().length<8||new TextEncoder().encode(password).length>72||
   typeof country!=='string'||!Object.hasOwn(geo,country)||typeof secondary!=='string'||(secondary!==''&&!/^\+?\d{7,15}$/.test(secondary)))return fail()
  const [label,states]=geo[country]
  if(!['','under18','18-24','25-34','35-44','45-54','55+'].includes(ageGroup)||!['','male','female'].includes(gender))return fail()
  if(typeof email!=='string'||email.length>254||(email&&!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)))return fail()
  if(states.length?!states.includes(state):state!=='')return fail()
  const attempt={...p,id}
  if(!(await step('try',attempt)).ok)return fail()
  let verified=false
  try{
   const res=await provider('verify',{phone,code})
   verified=res.status===200&&(await res.json()).verified===true
  }finally{if(!verified)await step('wrong',attempt)}
  if(!verified)return fail()
  const done=await step('finish',{...attempt,name:name.trim(),password,country:label,state,address:address.trim(),secondary,email,ageGroup,gender})
  return done.ok===true?reply({ok:true}):fail()
 }catch{return fail()}
}
