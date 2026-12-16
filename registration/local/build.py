from pathlib import Path
import os
base=Path(__file__).resolve().parents[2]
def read(x):return (base/x).read_text()
html=read('register.html').split('<script type="module"')[0].split('<footer>')[0].replace('<main>', '<meta name="robots" content="noindex,nofollow"><main><small>اختبار خاص لرقم واحد · يرسل رمزاً حقيقياً وينشئ حساباً عند التأكيد</small>')
js=read('js/signup.mjs').replace("headers:{'Content-Type'","headers:{Authorization:'Bearer "+os.environ['PUBLIC_ANON']+"','Content-Type'").replace('التسجيل الذاتي غير متاح حالياً. يمكنك التسجيل عبر الدعم.','التجربة غير متاحة. تحقق من الإعدادات والمهلة ثم حدّث الصفحة.')
for f in ['geo','dial']:
 path='js/signup-'+f+'.json'
 js=js.replace("await (await fetch('"+path+"')).json()",read(path).replace('</','<\\/'))
Path('index.html').write_text(html+'</main><script type="module">'+js+'</script></html>')
