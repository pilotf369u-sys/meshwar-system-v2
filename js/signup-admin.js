(async()=>{
 const panel=document.getElementById('signupAdmin')
 const rpc=async settings=>{
  const token=KintoAdminSessionV147.read()?.token
  if(!token)throw Error()
  const {data,error}=await (await ensureCustomerSupabase()).rpc('kinto_signup_admin',{token,settings})
  if(error||!data)throw Error()
  return data
 }
 const sel=id=>panel.querySelector('#su'+id)
 async function refresh(settings=null){
  const x=await rpc(settings)
  sel('Mode').value=x.mode;sel('Cap').value=x.cap;sel('List').value=x.allowed.join('\n')
  sel('Usage').textContent='محاولات اليوم بما فيها المحجوبة '+x.used+' / '+x.cap+' — تسجيلات ناجحة '+x.completed
  sel('Log').textContent=(x.events||[]).map(e=>new Date(e.ts).toLocaleString('ar-IQ')+' · '+e.status+' · محاولات التحقق '+e.tries).join('\n')
  paused=x.paused===true
  sel('Guard').textContent=x.mode==='off'?'التسجيل متوقف':paused?'الحماية معلّقة حتى '+new Date(x.emergency_until).toLocaleTimeString('ar-IQ'):'التحقق مطلوب قبل إرسال الرمز'
  sel('Pause').disabled=x.mode==='off'
  sel('Pause').textContent=paused?'إعادة الحماية فوراً':'تعليق الحماية ١٥ دقيقة'
  clearTimeout(timer)
  if(paused)timer=setTimeout(()=>{sel('Guard').textContent='انتهت المهلة، أعد فتح الإعدادات للتحقق';sel('Pause').disabled=true},Math.max(0,Date.parse(x.emergency_until)-Date.now()))
 }
 let paused=false,timer
 sel('Pause').onclick=async()=>{
  if(!confirm('تغيير حماية التسجيل؟ ستنتهي رموز التسجيل الجارية ويبقى رمز واتساب إلزامياً.'))return
  sel('Pause').disabled=true
  try{await refresh({pause:!paused});sel('Msg').textContent='تم تحديث الحماية'}catch{sel('Msg').textContent='تعذر التأكد من الحالة. أعد فتح الإعدادات.'}
 }
 const body=document.getElementById('custTableBody')
 async function badges(){
  const nodes=[...body.querySelectorAll('[data-signup-id]')]
  if(!nodes.length)return
  try{
   const x=await rpc({visible:nodes.map(el=>el.dataset.signupId)})
   if(!Array.isArray(x.verified))throw Error()
   const verified=new Set(x.verified)
   for(const el of nodes){
    const wa=verified.has(el.dataset.signupId)
    el.dataset.wa=String(wa)
    el.textContent=wa?'تسجيل واتساب':'يدوي أو سابق'
   }
  }catch{nodes.forEach(el=>el.textContent='المصدر غير متاح')}
 }
 if(body){new MutationObserver(badges).observe(body,{childList:true});badges()}
 panel.ontoggle=async()=>{if(panel.open)try{await refresh();sel('Save').disabled=false}catch{sel('Msg').textContent='تعذر تحميل إعدادات التسجيل.'}}
 sel('Save').onclick=async()=>{
  const mode=sel('Mode').value,allowed=sel('List').value.split(/[\s,،]+/).filter(Boolean),cap=Number(sel('Cap').value)
  if(mode==='test'&&!allowed.length||allowed.some(x=>!/^9647\d{9}$/.test(x))||!Number.isInteger(cap)||cap<1||cap>10000)return sel('Msg').textContent='تحقق من السقف وقائمة الاختبار.'
  if(!confirm('حفظ وضع التسجيل المحدد؟ ستنتهي رموز التسجيل الجارية.'))return
  try{await refresh({mode,allowed,cap});sel('Msg').textContent='تم حفظ الإعدادات'}catch{sel('Msg').textContent='لم يتأكد الحفظ. أعد تحميل الإعدادات.'}
 }
 sel('Stop').onclick=async()=>{try{await refresh({mode:'off'});sel('Msg').textContent='تم إيقاف التسجيل الذاتي'}catch{sel('Msg').textContent='لم يتأكد الإيقاف'}}
})()
