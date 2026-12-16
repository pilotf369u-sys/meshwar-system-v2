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
 function listVisibility(){sel('List').parentElement.hidden=sel('Mode').value!=='test'}
 sel('Mode').onchange=listVisibility;listVisibility()
 async function refresh(settings=null){
  const x=await rpc(settings)
  trial=!!x.trial_end
  sel('Trial').textContent=trial?'اختبار لرقم عراقي واحد حتى '+new Date(x.trial_end).toLocaleString('ar-IQ',{timeZone:'Asia/Baghdad'})+' بتوقيت بغداد. يتوقف بعد نجاح التسجيل. الفتح العام وتعليق الحماية غير متاحين أثناء الاختبار.':({open:'التسجيل متاح لأرقام واتساب العراقية',off:'التسجيل عبر واتساب متوقف',test:'التسجيل مخصص لأرقام الاختبار'})[x.mode]
  sel('Mode').disabled=sel('Stop').disabled=false
  sel('Mode').querySelector('[value=open]').disabled=trial
  sel('Mode').value=x.mode;sel('Cap').value=x.cap;sel('List').value=x.allowed.join('\n');listVisibility()
  sel('Usage').textContent='محاولات اليوم بما فيها المحجوبة '+x.used+' / '+x.cap+' — تسجيلات ناجحة '+x.completed
  sel('Log').textContent=(x.events||[]).map(e=>new Date(e.ts).toLocaleString('ar-IQ')+' · '+e.status+' · محاولات التحقق '+e.tries).join('\n')
  manual=x.manual_pause===true
  warning(manual)
  paused=manual||x.paused===true
  sel('Manual').disabled=trial||manual||x.mode==='off'
  sel('Manual').hidden=manual
  sel('Guard').textContent=x.mode==='off'?'التسجيل متوقف':manual?'الحماية متوقفة يدوياً حتى تعيد تشغيلها':paused?'الحماية معلّقة حتى '+new Date(x.emergency_until).toLocaleTimeString('ar-IQ'):'التحقق مطلوب قبل إرسال الرمز'
  sel('Pause').disabled=trial||!manual&&x.mode==='off'
  sel('Pause').textContent=paused?'إعادة الحماية فوراً':'تعليق الحماية ١٥ دقيقة'
  clearTimeout(timer)
  if(paused&&!manual)timer=setTimeout(()=>{sel('Guard').textContent='انتهت المهلة، أعد فتح الإعدادات للتحقق';sel('Pause').disabled=true},Math.max(0,Date.parse(x.emergency_until)-Date.now()))
 }
 let trial=true,paused=false,manual=false,timer
 function warning(active){
  sel('Warning').textContent=active?'⚠ حماية Turnstile متوقفة يدوياً':''
 }
 sel('Manual').onclick=async()=>{
  if(!confirm('إيقاف Turnstile دون مهلة حتى تعيد تشغيله؟ قد يزيد استهلاك الرسائل. ستنتهي الرموز الجارية ويبقى تحقق واتساب إلزامياً.'))return
  sel('Manual').disabled=sel('Pause').disabled=true
  try{await refresh({pause:'manual'});sel('Msg').textContent='تم إيقاف الحماية يدوياً'}catch{sel('Warning').textContent='تعذر تأكيد حالة الحماية. أعد فتح الإعدادات.'}
 }
 sel('Pause').onclick=async()=>{
  if(!confirm('تغيير حماية التسجيل؟ ستنتهي رموز التسجيل الجارية ويبقى رمز واتساب إلزامياً.'))return
  sel('Manual').disabled=sel('Pause').disabled=true
  try{await refresh({pause:!paused});sel('Msg').textContent='تم تحديث الحماية'}catch{sel('Msg').textContent='تعذر التأكد من الحالة. أعد فتح الإعدادات.'}
 }
 const body=document.getElementById('custTableBody')
 async function badges(){
  const nodes=[...body.querySelectorAll('[data-signup-id]')]
  if(!nodes.length)return
  try{
   const x=await rpc({visible:nodes.map(el=>el.dataset.signupId).filter(id=>/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id))})
   warning(x.manual_pause===true)
   if(!Array.isArray(x.verified))throw Error()
   const verified=new Set(x.verified)
   for(const el of nodes){
    const wa=verified.has(el.dataset.signupId)
    el.dataset.wa=String(wa)
    el.title=wa?'تسجيل موثّق عبر واتساب':'تسجيل يدوي أو سابق'
    el.setAttribute('aria-label',el.title)
    el.textContent=wa?'✓ واتساب':'يدوي أو سابق'
   }
  }catch{nodes.forEach(el=>el.textContent='المصدر غير متاح')}
 }
 if(body){new MutationObserver(badges).observe(body,{childList:true});badges()}
 panel.ontoggle=async()=>{if(panel.open)try{sel('Msg').textContent='';sel('Save').disabled=true;await refresh();sel('Save').disabled=false}catch{sel('Msg').textContent='تعذر تحميل إعدادات التسجيل.'}}
 sel('Save').onclick=async()=>{
  const mode=sel('Mode').value,allowed=mode!=='test'?[]:sel('List').value.split(/[\s,،]+/).filter(Boolean),cap=Number(sel('Cap').value)
  if(trial&&mode==='test'&&allowed.length!==1){sel('Msg').textContent='أدخل رقم اختبار واحداً فقط';return}
  if(mode==='test'&&!allowed.length||allowed.some(x=>!/^9647\d{9}$/.test(x))||!Number.isInteger(cap)||cap<1||cap>10000)return sel('Msg').textContent='تحقق من السقف وقائمة الاختبار.'
  if(!confirm('حفظ وضع التسجيل المحدد؟ ستنتهي رموز التسجيل الجارية.'))return
  try{await refresh({mode,allowed:mode==='off'?[]:allowed,cap});sel('Msg').textContent='تم حفظ الإعدادات'}catch{sel('Msg').textContent='لم يتأكد الحفظ. أعد تحميل الإعدادات.'}
 }
 sel('Stop').onclick=async()=>{try{await refresh({mode:'off',allowed:[]});sel('Msg').textContent='تم إيقاف التسجيل الذاتي'}catch{sel('Msg').textContent='لم يتأكد الإيقاف'}}
})()
