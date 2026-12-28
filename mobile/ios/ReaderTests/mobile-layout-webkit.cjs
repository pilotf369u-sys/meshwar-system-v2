const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { webkit } = require('playwright');
const root = path.resolve(__dirname, '../../..');
const swift = fs.readFileSync(path.join(root, 'mobile/ios/Sources/KintoPreview.swift'), 'utf8');
const injection = swift.match(/let compactLayout = #"""\n([\s\S]*?)\n\s*"""#/)[1];
new Function(injection); // Verify the very same injected script, not a copied style.
const vendor = fs.readFileSync(path.join(root, 'vendor-dashboard-v2.html'), 'utf8');
const vendorBase = vendor.match(/<style>\s*([\s\S]*?)<\/style>/)[1].replace(/\\n/g, '\n');
const skin = fs.readFileSync(path.join(root, 'css/vendor-kinto-glass-v166.css'), 'utf8');
const common = '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>*{box-sizing:border-box}body{margin:0;padding:20px;font-family:Arial}.flex{display:flex}.flex-col{flex-direction:column}.grid{display:grid}.grid-cols-2{grid-template-columns:repeat(2,minmax(0,1fr))}.items-center{align-items:center}.gap-1{gap:4px}.w-full{width:100%}.min-w-0{min-width:0}.flex-1{flex:1 1 0%}input,select,button{font:inherit}</style>';
const markup = '<!doctype html><html dir="rtl" lang="ar">' + common + '<style>' + vendorBase + skin + '</style><div class="vendor-table-wrap vendor-orders-table-wrap"><table class="vendor-responsive-table"><thead><tr><th>رقم الطلب</th><th>الشحن</th></tr></thead><tbody id="ordersBody"><tr><td data-label="رقم الطلب"><div>TEST-1</div><div>2026/12/28 11:51</div></td><td data-label="الشحن" style="min-width:160px"><div data-vendor-shipping-editor="fixture" class="flex w-full flex-col gap-1" style="max-width:152px"><div class="grid grid-cols-2 gap-1"><select data-role="company" class="min-w-0 w-full"><option>شركة الشحن المحلية</option></select><select data-role="rate" class="min-w-0 w-full"><option>اختيار تعرفة الشحن</option></select></div><div class="flex items-center gap-1"><input aria-label="تكلفة التوصيل" data-role="fee" type="number" value="0" class="min-w-0 flex-1"><span>IQD</span></div><div class="flex items-center gap-1"><label><input data-role="free" type="checkbox"> مجاني</label><button>اعتماد</button></div></div></td><td data-label="الحالة" style="min-width:150px"><div class="flex flex-col w-full" style="max-width:142px"><span>حالة الشحنة</span><select><option>انتظار تجهيز الشحنة</option></select></div></td><td data-label="الإجراء"><div class="flex gap-1"><button>طباعة الملصق</button><button>تفاصيل</button></div></td></tr></tbody></table></div></html>';
(async () => {
  const browser = await webkit.launch();
  try {
    const page = await browser.newPage({ viewport:{width:390,height:844},isMobile:true,hasTouch:true });
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.hostname !== 'shopkinto.com') return route.fulfill({contentType:'text/html; charset=utf-8',body:markup});
      if (url.pathname === '/vendor-dashboard.html') return route.fulfill({contentType:'text/html; charset=utf-8',body:common+'<iframe id="vendorFrame" style="border:0;width:100%;height:700px" src="/vendor-dashboard-v2.html"></iframe>'});
      return route.fulfill({contentType:'text/html; charset=utf-8',body:markup});
    });
    for (const width of [320,375,390,430,1024]) {
      await page.setViewportSize({width,height:844});
      await page.goto('https://shopkinto.com/vendor-dashboard-v2.html');
      await page.evaluate(injection);
      const result = await page.evaluate(() => {
        const ed=document.querySelector('[data-vendor-shipping-editor]');
        const r=ed.getBoundingClientRect();
        const cell=ed.closest('td'), cs=getComputedStyle(cell), es=getComputedStyle(ed);
        const available=cell.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight);
        const editorContent=ed.clientWidth-parseFloat(es.paddingLeft)-parseFloat(es.paddingRight);
        return {viewport:innerWidth,card:cell.getBoundingClientRect().width,editor:r.width,available,editorContent,cellDisplay:cs.display,controls:[...ed.querySelectorAll('select')].map(x=>{const b=x.getBoundingClientRect();return {w:b.width,h:b.height,inside:b.left>=r.left-1&&b.right<=r.right+1}}),overflow:document.documentElement.scrollWidth>innerWidth+1,columns:getComputedStyle(ed.firstElementChild).gridTemplateColumns,desktop:getComputedStyle(document.querySelector('#ordersBody td')).display};
      });
      if (width<=640) {
        assert(!result.overflow,JSON.stringify(result));
        // At 320 CSS px, a fixed 180px can exceed the available card content.
        // Check usable minimum, full available editor width and 44px touch target instead.
        console.log('WebKit dimensions',width,JSON.stringify(result));
        assert.equal(result.cellDisplay,'flex',JSON.stringify(result));
        assert(result.editor>=result.available-3,JSON.stringify(result));
        assert(result.controls.every(x=>x.w>=Math.max(140,result.editorContent-3)&&x.h>=44&&x.inside),JSON.stringify(result));
        assert.equal(result.columns.split(' ').length,1);
      } else assert.equal(result.desktop,'table-cell');
      console.log('WebKit width',width,'PASS');
    }
    await page.setViewportSize({width:390,height:844});
    await page.goto('https://shopkinto.com/vendor-dashboard.html');
    const frame = page.frames().find(f=>f.url().endsWith('/vendor-dashboard-v2.html'));
    assert(frame); await frame.evaluate(injection);
    assert.equal(await frame.locator('#kinto-ios-compact-layout').count(),1);
    await page.evaluate(injection);
    assert.equal(await page.locator('#kinto-ios-compact-layout').count(),0);
    await page.goto('https://not-kinto.invalid/vendor-dashboard-v2.html');
    await page.evaluate(injection);
    assert.equal(await page.locator('#kinto-ios-compact-layout').count(),0);
    console.log('Exact dashboard frame and origin checks passed');
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exit(1)});
