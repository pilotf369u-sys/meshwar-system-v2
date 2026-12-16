from pathlib import Path
import sys
root=Path(sys.argv[1])
def patch(file,changes):
 s=(root/file).read_bytes().decode()
 for old,new in changes:
  assert s.count(old)==1,old
  s=s.replace(old,new)
 Path(file).write_bytes(s.encode())
link='<p><a id="loginSupportLink"'
patch('login.html',[(link,'''<p hidden id="signupEntry"><a href="register.html">إنشاء حساب جديد</a></p>'''+link),('</body>','''<script>
fetch(LOGIN_SUPABASE_URL+'/functions/v1/kinto-signup',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"action":"status"}'}).then(r=>r.json()).then(s=>{if(s.enabled===true)document.getElementById('signupEntry').hidden=false}).catch(()=>{})
</script></body>''')])
head='<div class="card" id="customers"><h3>إدارة العملاء</h3>'
button="""<button class="btn-blue" onclick="editCustomer('${id}')">"""
patch('admin-dashboard.html',[(head,head+'''<link rel="stylesheet" href="js/signup-admin.css"><details id="signupAdmin"><summary>إعدادات التسجيل الذاتي</summary>
<label>الوضع <select id="suMode"><option value="off">متوقف</option><option value="test">اختبار</option><option value="open">مفتوح</option></select></label>
<label>سقف المحاولات اليومي <input id="suCap" type="number" min="1" max="10000"></label>
<label>أرقام الاختبار بدءاً بـ 9647، رقم في كل سطر <textarea dir="ltr" id="suList"></textarea></label>
<button type="button" disabled id="suSave">حفظ الإعدادات</button>
<button type="button" id="suStop" class="btn-red">إيقاف التسجيل فوراً</button>
<p id="suMsg" role="status"></p><p id="suUsage"></p><pre style="white-space:pre-wrap" id="suLog"></pre></details>
<script defer src="js/signup-admin.js"></script>'''),(button,'''<small data-signup-id="${id}"></small> '''+button),('custCountry.value=c.country',"""if(c.country&&![...custCountry.options].some(o=>o.value===c.country))custCountry.add(new Option(c.country,c.country));custCountry.value=c.country""")])
