from playwright.sync_api import sync_playwright
from pathlib import Path
import json
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=__import__('os').getenv('CHROMIUM'),args=['--no-sandbox'])
 for width in [360,1280]:
  page=b.new_page(viewport={'width':width,'height':780})
  calls=[]
  def route(r):
   u=r.request.url
   if 'turnstile' in u:return r.fulfill(content_type='application/javascript',body='window.turnstile={render:(el,o)=>{o.callback("test");return 1},reset:()=>{}}')
   if u.endswith('kinto-signup'):
    x=r.request.post_data_json;calls.append(x)
    return r.fulfill(headers={'Access-Control-Allow-Origin':'*'},json={'enabled':True,'site':'test'} if x['action']=='status' else {'id':'fake'} if x['action']=='send' else {'ok':x['code']=='123456'})
   if u.startswith('https://preview.invalid/'):
    path=u.split('/',3)[3]
    if path in ['register.html','js/signup.mjs','js/signup-geo.json','js/signup-dial.json']:return r.fulfill(path=path)
   r.abort()
  page.route('**/*',route)
  page.set_default_timeout(3000)
  page.goto('https://preview.invalid/register.html')
  page.wait_for_selector('#signup')
  assert not page.is_visible('#otpNotice')
  assert page.locator('#country option').count()==249
  page.select_option('#state','بغداد')
  page.select_option('#country','TR')
  assert page.input_value('#state')=='' and page.locator('#state option').count()>70
  page.select_option('#country','IQ');page.select_option('#state','بغداد')
  for k,v in dict(name='اختبار',phone='٠٧٧٠١٢٣٤٥٦٧',secondary='07700000002',address='عنوان وهمي',password='fakepass123',confirm='fakepass123').items():page.fill('[name='+k+']',v)
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  page.click('#submitBtn');page.wait_for_selector('#code')
  notice=page.inner_text('#otpNotice')
  assert all(t in notice for t in ['KINTO','Dwilio','5 دقائق','لا تشاركه'])
  assert page.is_visible('#brand') and page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  assert 'password' not in calls[-1] and calls[-1]['phone']=='9647701234567'
  page.fill('#code','000000');page.click('#submitBtn');page.wait_for_selector('text=تعذر تأكيد')
  page.fill('#code','123456');page.click('#submitBtn');page.wait_for_selector('text=تم إنشاء')
  assert calls[-1]['state']=='بغداد' and calls[-1]['secondary']=='+9647700000002'
  print(width,'PASS')
 b.close()
