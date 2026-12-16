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
  const ids=new Set(x.verified)
  panel.closest('#customers').querySelectorAll('[data-signup-id]').forEach(el=>el.textContent=ids.has(el.dataset.signupId)?'واتساب موثّق':'يدوي أو سابق')
 }
 panel.ontoggle=async()=>{if(panel.open)try{await refresh();sel('Save').disabled=false}catch{sel('Msg').textContent='تعذر تحميل إعدادات التسجيل.'}}
 sel('Save').onclick=async()=>{
  const mode=sel('Mode').value,allowed=sel('List').value.split(/[\s,،]+/).filter(Boolean),cap=Number(sel('Cap').value)
  if(mode==='test'&&!allowed.length||allowed.some(x=>!/^9647\d{9}$/.test(x))||!Number.isInteger(cap)||cap<1||cap>10000)return sel('Msg').textContent='تحقق من السقف وقائمة الاختبار.'
  if(!confirm('حفظ وضع التسجيل المحدد؟ ستنتهي رموز التسجيل الجارية.'))return
  try{await refresh({mode,allowed,cap});sel('Msg').textContent='تم حفظ الإعدادات'}catch{sel('Msg').textContent='لم يتأكد الحفظ. أعد تحميل الإعدادات.'}
 }
 sel('Stop').onclick=async()=>{try{await refresh({mode:'off'});sel('Msg').textContent='تم إيقاف التسجيل الذاتي'}catch{sel('Msg').textContent='لم يتأكد الإيقاف'}}
})()
