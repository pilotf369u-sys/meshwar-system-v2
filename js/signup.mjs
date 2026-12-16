const el=id=>document.getElementById(id), form=el('signup'), f=form.elements
const say=t=>{el('msg').textContent=t;if(t)el('msg').scrollIntoView({block:'nearest'})}
const digits=v=>v.replace(/[٠-٩۰-۹]/g,x=>String(x.charCodeAt(0)%16))
const api=async data=>(await fetch('https://hsmmbloouskqdnptiiad.supabase.co/functions/v1/kinto-signup',{method:'POST',headers:{Authorization:'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhzbW1ibG9vdXNrcWRucHRpaWFkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU4MzU2OTksImV4cCI6MjEwMTQxMTY5OX0.o3okV4GsP_qedVGEYqFrz_VyddoVwo3eAZN0z9BasWw','Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(26000)})).json()
let id,phone,challenge,widget,until=0
form.onsubmit=e=>e.preventDefault()
const device=crypto.randomUUID()
try{
 const status=await api({action:'status'})
 if(!status.enabled)throw Error()
 const geo=await (await fetch('js/signup-geo.json')).json()
 const codes=await (await fetch('js/signup-dial.json')).json()
 const country=el('country'),state=el('state'),dial=el('dial'),alt=el('altDial')
 for(const k of Object.keys(geo).sort((a,b)=>geo[a][0].localeCompare(geo[b][0],'ar'))){
  const flag=String.fromCodePoint(...[...k].map(x=>127397+x.charCodeAt(0)))
  country.append(new Option(geo[k][0]+(codes[k]?'  ‎+'+codes[k]:''),k))
  if(codes[k])for(const field of [dial,alt])field.append(new Option('+'+codes[k]+'  '+k,k))
 }
 for(const field of [dial,alt])field.prepend(new Option('المفتاح',''))
 function sync(){
  const region=dial.value
  const example=k=>k==='IQ'?'770 000 0000':k==='TR'?'532 000 0000':'رقم الهاتف المحلي'
  form.querySelector('[name=phone]').placeholder=example(region)
  el('altPhone').placeholder=example(alt.value)
  el('coverage').textContent=region==='IQ'?'اكتب الرقم بعد المفتاح من دون الصفر الأول. يمكنك اختيار مفتاح مختلف لكل رقم.':'التحقق الفعلي متاح حالياً لأرقام العراق فقط.'
 }
 function refresh(){
  const list=geo[country.value][1]
  state.replaceChildren(new Option('اختر المحافظة أو الولاية',''))
  state.disabled=!list.length
  state.parentElement.hidden=!list.length
  for(const s of list)state.append(new Option(s,s))
  alt.value=dial.value=codes[country.value]?country.value:''
  sync()
 }
 country.onchange=refresh;alt.onchange=dial.onchange=sync;country.value='IQ';refresh()
 const emergency=status.emergency===true
 if(!emergency){
 const script=document.createElement('script')
 script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
 await new Promise((resolve,reject)=>{script.onload=resolve;script.onerror=reject;document.head.append(script)})
 const notice=el('captchaMessage')
 const resetMessage=t=>{challenge=null;notice.textContent=t}
 say('')
 widget=turnstile.render('#captcha',{sitekey:status.site,action:'signup',size:'flexible',callback:t=>{challenge=t;notice.textContent=''},'expired-callback':()=>resetMessage('انتهت صلاحية التحقق، انتظر تجديده.'),'error-callback':()=>{resetMessage('تعذر التحقق. تحقق من الاتصال أو استخدم التسجيل عبر الدعم.');return true},'timeout-callback':()=>resetMessage('انتهت المهلة، أعد التحقق.')})
 }else say('')
 form.hidden=false
 const edit=el('edit'),btn=el('submitBtn')
 function stage(){
  el('fields').hidden=el('fields').disabled=!!id
  el('check').hidden=edit.hidden=!id
  el('code').required=!!id;el('code').value=''
  btn.textContent=id?'تأكيد الرمز وإنشاء الحساب':'إرسال رمز التحقق عبر واتساب'
  if(id){el('destination').textContent='أُرسل الرمز إلى +'+phone;el('code').focus()}
 }
 edit.onclick=()=>{id=null;stage();say('');if(!emergency)turnstile.reset(widget)}
 setInterval(()=>{const s=Math.ceil((until-Date.now())/1000);if(!id)btn.textContent=s>0?'إعادة الإرسال بعد '+s+' ثانية':'إرسال رمز التحقق عبر واتساب'},1000)
 form.onsubmit=async event=>{
  event.preventDefault()
  if(btn.disabled)return
  const data=Object.fromEntries([...form.querySelectorAll('input[name]')].map(x=>[x.name,x.value]))
  function formatNumber(value,region){
   const prefix=codes[region]
   if(!prefix)return ''
   let n=digits(value.trim()).replace(/[ ()-]/g,'')
   if(/^(?:\+|00)/.test(n)){
    n=n.replace(/^(?:\+|00)/,'')
    if(!n.startsWith(prefix))return ''
    n=n.slice(prefix.length)
   }else if(['IQ','TR'].includes(region)&&n.startsWith(prefix)&&n.length===prefix.length+10)n=n.slice(prefix.length)
   if(['IQ','TR'].includes(region))n=n.replace(/^0/,'')
   if(region==='IQ'&&!/^7\d{9}$/.test(n))return ''
   if(region==='TR'&&!/^[1-9]\d{9}$/.test(n))return ''
   return /^\d{5,14}$/.test(n)&&/^\d{7,15}$/.test(prefix+n)?prefix+n:''
  }
  const primary=formatNumber(data.phone,dial.value)
  if(!primary)return say('تحقق من رقم واتساب ومفتاح الدولة.')
  if(dial.value!=='IQ')return say('التحقق الفعلي مخصص لواتساب العراقي حالياً.')
  if(!geo[country.value]||(!state.disabled&&!state.value))return say('اختر الدولة والمحافظة من القائمة.')
  if(!data.name.trim()||!data.address.trim()||/[<>]/.test(data.name+data.address))return say('تحقق من الاسم والعنوان.')
  if(data.password!==data.confirm||data.password.trim().length<8||new TextEncoder().encode(data.password).length>72)return say('تحقق من طول كلمة المرور وتطابقها.')
  const backup=formatNumber(data.secondary,alt.value)
  if(data.secondary.trim()&&!backup)return say('تحقق من الهاتف الاحتياطي ومفتاح الدولة.')
  const secondary=backup?'+'+backup:''
  if(!id&&Date.now()<until)return say('انتظر انتهاء العد التنازلي.')
  if(!id&&!emergency&&!challenge)return say('أكمل التحقق أولاً.')
  if(id&&!/^\d{6}$/.test(digits(el('code').value)))return say('أدخل ستة أرقام.')
  btn.disabled=edit.disabled=true;el('fields').disabled=true;say('جاري التحقق…')
  try{
   if(!id){
    phone=primary
    const res=await api({action:'send',device,phone,challenge,emergency})
    if(!res.id)throw Error()
    id=res.id;until=Date.now()+60000;stage();say('')
   }else{
    const result=await api({action:'verify',id,phone,device,code:digits(el('code').value),name:data.name,password:data.password,address:data.address,country:country.value,state:state.value,secondary,email:data.email.trim(),ageGroup:el('ageGroup').value||'',gender:el('gender').value||''})
    if(result.ok!==true)throw Error()
    form.reset();form.hidden=true;say('تم إنشاء حسابك. سجّل الدخول برقمك العراقي بصيغة 07 وكلمة المرور.')
   }
  }catch{say(id?'تعذر تأكيد التسجيل. تحقق من الرمز أو تواصل مع الدعم.':'تعذر إرسال الرمز. إذا كان لديك حساب سجّل الدخول أو تواصل مع الدعم.')}
  finally{el('fields').disabled=!!id;btn.disabled=edit.disabled=false;challenge=null;if(!id&&!emergency)turnstile.reset(widget)}
 }
}catch{form.hidden=true;say('التجربة مغلقة أو تعذّر الاتصال. إذا أكملت التسجيل، انتقل إلى تسجيل الدخول.')}
