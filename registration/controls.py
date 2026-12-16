from playwright.sync_api import sync_playwright
from pathlib import Path
import os
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv("CHROMIUM"),args=['--no-sandbox'])
 for w in [360,1280]:
  page=b.new_page(viewport={'width':w,'height':770})
  page.set_default_timeout(2200)
  status={'enabled':False}
  def handler(route):
   if route.request.url.endswith('/kinto-signup'):
    return route.fulfill(json=status,headers={'access-control-allow-origin':'*','access-control-allow-headers':'content-type'})
   if route.request.url.endswith('/login.html'):return route.fulfill(path='login.html')
   route.abort()
  page.route('**/*',handler)
  page.goto('https://preview.invalid/login.html',wait_until='networkidle')
  assert not page.is_visible('#signupEntry') and page.is_visible('#loginSupportLink')
  status['enabled']=True
  page.reload(wait_until='networkidle')
  assert page.is_visible('#signupEntry') and page.is_visible('#loginSupportLink')
  print(w,'login controls PASS')
  page.goto('about:blank')
  fragment=Path('admin-dashboard.html').read_text().split('<details id="signupAdmin">')[1].split('</details>')[0]
  page.set_content('<section id="customers"><details id="signupAdmin">'+fragment+'</details><table><tbody id="custTableBody"><tr><td><small data-signup-id="a"></small></td></tr></tbody></table></section>')
  page.add_script_tag(content="""let config={mode:'off',allowed:[],cap:30};const KintoAdminSessionV147={read:()=>({token:'test'})};async function ensureCustomerSupabase(){return {rpc:async(_,args)=>({data:args.settings?.visible?{verified:['a']}:Object.assign(config,args.settings,{manual_pause:args.settings?.pause===undefined?config.manual_pause:args.settings.pause==='manual',paused:args.settings?.pause===true,emergency_until:new Date(Date.now()+900000).toISOString()})})}}""")
  page.add_script_tag(path='js/signup-admin.js')
  page.on('dialog',lambda d:d.accept())
  page.wait_for_selector('text=تسجيل واتساب')
  page.evaluate('''custTableBody.innerHTML='<tr><td><small data-signup-id="b"></small></td></tr>' ''')
  page.wait_for_selector('text=يدوي أو سابق')
  page.click('summary');page.select_option('#suMode','test');page.fill('#suList','9647700000001')
  page.click('#suSave');page.wait_for_selector('text=تم حفظ الإعدادات')
  assert page.evaluate('config.mode')=='test'
  page.click('#suPause');page.wait_for_selector('text=إعادة الحماية فوراً')
  page.click('#suPause');page.wait_for_selector('text=تعليق الحماية ١٥ دقيقة')
  page.click('#suManual');page.click('summary')
  assert page.is_visible('#suWarning') and 'متوقفة' in page.inner_text('#suWarning')
  page.click('summary');page.wait_for_selector('text=إعادة الحماية فوراً');page.click('#suPause')
  assert not page.inner_text('#suWarning')
  page.click('#suStop');page.wait_for_selector('text=تم إيقاف التسجيل الذاتي')
  assert page.evaluate('config.mode')=='off'
  print(w,'admin widget PASS')
  page.close()
 b.close()
