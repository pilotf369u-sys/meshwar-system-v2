/* Lucide 1.98.0
ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

---

The following Lucide icons are derived from the Feather project:

airplay, alert-circle, alert-octagon, alert-triangle, aperture, arrow-down-circle, arrow-down-left, arrow-down-right, arrow-down, arrow-left-circle, arrow-left, arrow-right-circle, arrow-right, arrow-up-circle, arrow-up-left, arrow-up-right, arrow-up, at-sign, calendar, cast, check, chevron-down, chevron-left, chevron-right, chevron-up, chevrons-down, chevrons-left, chevrons-right, chevrons-up, circle, clipboard, clock, code, columns, command, compass, corner-down-left, corner-down-right, corner-left-down, corner-left-up, corner-right-down, corner-right-up, corner-up-left, corner-up-right, crosshair, database, divide-circle, divide-square, dollar-sign, download, external-link, feather, frown, hash, headphones, help-circle, info, italic, key, layout, life-buoy, link-2, link, loader, lock, log-in, log-out, maximize, meh, minimize, minimize-2, minus-circle, minus-square, minus, monitor, moon, more-horizontal, more-vertical, move, music, navigation-2, navigation, octagon, pause-circle, percent, plus-circle, plus-square, plus, power, radio, rss, search, server, share, shopping-bag, sidebar, smartphone, smile, square, table-2, tablet, target, terminal, trash-2, trash, triangle, tv, type, upload, x-circle, x-octagon, x-square, x, zoom-in, zoom-out

The MIT License (MIT) (for the icons listed above)

Copyright (c) 2013-present Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
// KINTO • عمولات المتسوقين
(()=>{
'use strict';
const panel=document.getElementById('vendorTab-commissions');
if(!panel)return;
const icons={"Crown":"<path d=\"M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z\"/><path d=\"M5 21h14\"/>","Gem":"<path d=\"M10.5 3 8 9l4 13 4-13-2.5-6\"/><path d=\"M17 3a2 2 0 0 1 1.6.8l3 4a2 2 0 0 1 .013 2.382l-7.99 10.986a2 2 0 0 1-3.247 0l-7.99-10.986A2 2 0 0 1 2.4 7.8l2.998-3.997A2 2 0 0 1 7 3z\"/><path d=\"M2 9h20\"/>","Medal":"<path d=\"M7.21 15 2.66 7.14a2 2 0 0 1 .13-2.2L4.4 2.8A2 2 0 0 1 6 2h12a2 2 0 0 1 1.6.8l1.6 2.14a2 2 0 0 1 .14 2.2L16.79 15\"/><path d=\"M11 12 5.12 2.2\"/><path d=\"m13 12 5.88-9.8\"/><path d=\"M8 7h8\"/><circle cx=\"12\" cy=\"17\" r=\"5\"/><path d=\"M12 18v-2h-.5\"/>","Award":"<path d=\"m15.477 12.89 1.515 8.526a.5.5 0 0 1-.81.47l-3.58-2.687a1 1 0 0 0-1.197 0l-3.586 2.686a.5.5 0 0 1-.81-.469l1.514-8.526\"/><circle cx=\"12\" cy=\"8\" r=\"6\"/>","Badge":"<path d=\"M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76\"/>","Star":"<path d=\"M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.12 2.12 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.12 2.12 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.12 2.12 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.12 2.12 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.12 2.12 0 0 0 1.597-1.16z\"/>","Trophy":"<path d=\"M10 14.66V17a1 1 0 0 1-1 1 2 2 0 0 0-2 2v2\"/><path d=\"M14 14.66V17a1 1 0 0 0 1 1 2 2 0 0 1 2 2v2\"/><path d=\"M17.916 10H19.5A2.5 2.5 0 0 0 22 7.5V5a1 1 0 0 0-1-1h-3\"/><path d=\"M4 22h16\"/><path d=\"M6 9a6 6 0 0 0 12 0V3a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1z\"/><path d=\"M6.084 10H4.5A2.5 2.5 0 0 1 2 7.5V5a1 1 0 0 1 1-1h3\"/>","Handshake":"<path d=\"m11 17 2 2a1 1 0 1 0 3-3\"/><path d=\"m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4\"/><path d=\"m21 3 1 11h-2\"/><path d=\"M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3\"/><path d=\"M3 4h8\"/>","ShieldCheck":"<path d=\"M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z\"/><path d=\"m9 12 2 2 4-4\"/>","Coins":"<path d=\"M13.744 17.736a6 6 0 1 1-7.48-7.48\"/><path d=\"M15 6h1v4\"/><path d=\"m6.134 14.768.866-.5 2 3.464\"/><circle cx=\"16\" cy=\"8\" r=\"6\"/>","Download":"<path d=\"M12 15V3\"/><path d=\"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4\"/><path d=\"m7 10 5 5 5-5\"/>","Share2":"<circle cx=\"18\" cy=\"5\" r=\"3\"/><circle cx=\"6\" cy=\"12\" r=\"3\"/><circle cx=\"18\" cy=\"19\" r=\"3\"/><line x1=\"8.59\" x2=\"15.42\" y1=\"13.51\" y2=\"17.49\"/><line x1=\"15.41\" x2=\"8.59\" y1=\"6.51\" y2=\"10.49\"/>","Calendar":"<path d=\"M8 2v3\"/><path d=\"M16 2v3\"/><rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\"/><path d=\"M3 9h18\"/>","Eye":"<path d=\"M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>","Check":"<path d=\"M20 6 9 17l-5-5\"/>","Wallet":"<path d=\"M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1\"/><path d=\"M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4\"/>","X":"<path d=\"M18 6 6 18\"/><path d=\"m6 6 12 12\"/>"};
document.getElementById('vendorTabBtn-commissions')?.insertAdjacentHTML('afterbegin',IButton());
function IButton(){return '<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" style="display:inline-block;vertical-align:middle;margin-left:6px" fill="none" stroke="currentColor" stroke-width="1.8">'+icons.Coins+'</svg>'}
const titles={Crown:'العضو الملكي',Gem:'العضو الماسي',Medal:'العضو الذهبي',Award:'العضو الفضي',Badge:'العضو البرونزي',Star:'نجم المتجر',Trophy:'بطل المبيعات',Handshake:'شريك النجاح',ShieldCheck:'سفير المتجر'};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const I=k=>'<svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+(Object.hasOwn(icons,k)?icons[k]:icons.Crown)+'</svg>';
const money=v=>Number(v).toLocaleString('en-US',{maximumFractionDigits:2});
const rt=()=>window.MeshwarVendorRuntime,session=()=>JSON.parse(sessionStorage.getItem('meshwar_vendor_session_v95')||'null')?.token;
const button=(a,i,l,n='',cl='')=>'<button type="button" class="'+cl+'" data-action="'+a+'" data-index="'+n+'">'+I(i)+l+'</button>';
const $=id=>document.getElementById('kc-'+id);
let data,rows=[],cur='IQD',loading=false,owner,auth;
const status=r=>r.due<0?'زيادة مدفوعة':r.due>0?(r.paid?'مسدد جزئياً':'غير مسدد'):r.paid?'مسدد':'لا مستحق';
const date=v=>v?new Date(v).toLocaleDateString('en-GB',{timeZone:'Asia/Baghdad'}):'';
const current=()=>owner===rt()?.getStore()?.id&&auth===session();
const exportBtns=(n='')=>button('pdf','Download','PDF',n)+button('share','Share2','مشاركة',n);
panel.innerHTML=`<style>
.kc{--fg:#e8f5f1;--muted:#a8c7c1;--base:#0c292b;--card:#123b39;--border:#ffffff25;--gold:#f5d483;color:var(--fg);font:14px/1.65 Tahoma,Arial,sans-serif;text-align:right;direction:rtl}
.light .kc{--base:#fff;--fg:#123330;--card:#edf6f4;--muted:#445d5a;--gold:#825404;--border:#17383229}
.kc *{box-sizing:border-box}.kc svg{display:inline-block;vertical-align:middle;flex-shrink:0}
.kc h2,.kc h3{font-weight:bold;color:var(--gold);margin:0;font-size:19px}
.kc .box,.kc dialog{background:var(--base);color:var(--fg);border:1px solid var(--border);border-radius:18px;padding:16px;margin-bottom:12px}
.kc .bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.kc .spread{justify-content:space-between}
.kc button,.kc input,.kc select,.kc textarea{font:inherit;padding:9px 12px;border-radius:11px;border:1px solid var(--border);background:var(--card);color:var(--fg);max-width:100%;min-width:0}
.kc button{display:inline-flex;align-items:center;justify-content:center;gap:6px;cursor:pointer}.kc button:hover{border-color:var(--gold)}
.kc .primary{background:#f5d483;color:#15302d;font-weight:bold}.kc button:disabled{opacity:.5;cursor:wait}
.kc small{color:var(--muted);display:block;font-size:12px}.kc .stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(126px,1fr));gap:8px;margin:14px 0}
.kc .stats div{padding:10px;border-radius:12px;background:var(--card)}.kc .stats b{font-size:17px;font-variant-numeric:tabular-nums}
.kc .list{overflow:auto}.kc table{border-collapse:collapse;width:100%;min-width:0;color:inherit;font:inherit;background:none}
.kc td,.kc th{text-align:right;white-space:nowrap;background:transparent;padding:10px 7px;border-bottom:1px solid var(--border);color:inherit}
.kc th{color:var(--muted);font-size:12px}.kc .amt{font-weight:bold;color:var(--gold)}.kc .tag{display:inline-flex;gap:5px;align-items:center}
.kc dialog{margin:auto;width:min(660px,95vw);max-height:88dvh;overflow:auto}.kc dialog::backdrop{background:#001411bd}
.kc .fields{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:12px 0}.kc label>*{display:block;width:100%}.kc .wide{grid-column:1/-1}
.kc [role=alert]{color:var(--gold);padding:6px}.kc .badgeicon{background:white;padding:4px;border-radius:50%;display:inline-flex}
@media(max-width:980px){.kc .main thead{display:none}.kc .main,.kc .main tbody{display:block;width:100%}.kc .main tr{display:grid;grid-template-columns:1fr 1fr;gap:5px;margin:12px 0;background:var(--card);border-radius:16px;padding:12px}
.kc .main td{display:block;white-space:normal;border:0;padding:4px;overflow-wrap:anywhere}.kc .main td:before{display:block;content:attr(data-label);color:var(--muted);font-size:11px}.kc .main td:last-child{grid-column:1/-1}.kc .box{padding:10px}.kc .main button{background:var(--base);padding:7px}}
</style><div class="box"><div class="bar spread"><h2>${I('Coins')} عمولات المتسوقين</h2>
<div class="bar"><input aria-label="الدورة الشهرية" id="kc-month" type="month"><select id="kc-cur" aria-label="العملة"></select>${button('reload','Calendar','تحديث')}</div></div>
<small>دورة شهرية بتوقيت بغداد • تُحتسب السلع المسلّمة فقط بعد استبعاد الشحن والمرتجعات المعتمدة. قد يستغرق التحديث دقيقة.</small>
<div id="kc-stats" class="stats"></div>
<div class="bar spread"><input type="search" id="kc-find" placeholder="اسم، هاتف أو رمز العميل" aria-label="بحث"><div class="bar">كشف الدورة الكامل ${exportBtns()}</div></div>
<div role="alert" id="kc-msg"></div><div class="list" id="kc-list"></div></div><dialog id="kc-dialog"></dialog>`;
const headings=['المركز','العميل','العضوية','الطلبات','المشتريات','النسبة','العمولة','التشغيلية','الصافي','المحاسبة',''];
function render(){
 const q=$('find').value.trim().toLowerCase();
 rows=data.rows.filter(x=>x.cur===cur).sort((a,b)=>a.rank-b.rank);
 const sum=k=>money(rows.reduce((n,r)=>n+Number(r[k]),0));
 $('stats').innerHTML=[['المتسوقون',rows.length],['المشتريات',sum('total')],['العمولات',sum('gross')],['المصاريف',sum('expense')],['صافي العمولات',sum('net')],['المسدّد',sum('paid')],['الرصيد',sum('due')]].map(([k,v])=>'<div><small>'+k+'</small><b>'+v+'</b></div>').join('');
 const body=rows.map((r,i)=>{
 if(![r.code,r.name,r.phone].join(' ').toLowerCase().includes(q))return '';
 const cells=['#'+r.rank,'<b>'+esc(r.name)+'</b><small dir="ltr">'+esc(r.code)+' · '+esc(r.phone)+'</small>',r.title?'<span class="tag"><span class="badgeicon" style="color:'+esc(r.color)+'">'+I(r.icon)+'</span>'+esc(r.title)+'</span>':'—',r.qty,money(r.total),r.rate+'%',money(r.gross),money(r.expense),'<b class="amt">'+money(r.net)+'</b>',status(r)+'<small>'+date(r.paid_at)+'</small>','<div class="bar">'+button('view','Eye','تفاصيل',i)+exportBtns(i)+'</div>'];
 return '<tr>'+cells.map((v,j)=>'<td data-label="'+headings[j]+'">'+v+'</td>').join('')+'</tr>'}).join('');
 $('list').innerHTML=body?'<table class="main"><thead><tr>'+headings.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table>':'لا توجد نتائج لهذه الدورة أو البحث.';
}
async function load(month,change){
 if(loading)return;
 loading=true;const key=session(),store=rt()?.getStore()?.id;
 $('msg').textContent='جارٍ التحديث…';$('month').disabled=true;
 try{
 if(!key||!store)throw Error();
 const result=await rt().sb.rpc('kinto_vendor_commissions_v1',{p_session_token:key,p_month:month||null,p_change:change||null});
 if(session()!==key||store!==rt()?.getStore()?.id)return;
 if(result.error||!Array.isArray(result.data?.rows))throw Error(result.error?.message);
 data=result.data;owner=store;auth=key;
 $('month').value=data.month;$('month').max=data.current;
 const currencies=[...new Set(data.rows.map(x=>x.cur))];if(!currencies.length)currencies.push('IQD');
 if(!currencies.includes(cur))cur=currencies[0];
 $('cur').innerHTML=currencies.map(c=>'<option>'+esc(c)+'</option>').join('');$('cur').value=cur;
 $('dialog').close();render();$('msg').textContent=change?'تم الحفظ':data.month===data.current?'':'دورة مؤرشفة • النسب والألقاب محفوظة';
 }catch(e){
 const m=/STALE_ROW/.test(e.message)?'تغيّرت البيانات. أغلق التفاصيل وحدّث الكشف قبل المحاولة.':'تعذّرت العملية. تحقق من الاتصال وحدّث الكشف.';
 $('msg').textContent=m;if($('dialog').open&&$('warn'))$('warn').textContent=m;
 if(data)$('month').value=data.month;
 }finally{loading=false;$('month').disabled=false}
}
function show(i){
 const r=rows[i],can=data.current===data.month,d=$('dialog');
 d.innerHTML=`<div class="bar spread"><h3>${esc(r.name)} · ${esc(r.code)}</h3>${button('close','X','إغلاق')}</div>
 <small>${esc(r.phone)} · ${data.month} · ${cur} · المركز ${r.rank}</small>
 <fieldset class="fields" ${can?'':'disabled'}>
 <label>اسم العضوية<input id="kc-title" list="kc-choices" maxlength="48" placeholder="لقب اختياري" value="${esc(r.title)}"><datalist id="kc-choices">${Object.values(titles).map(t=>'<option value="'+t+'"></option>').join('')}</datalist></label>
 <label>لون الشارة<input type="color" id="kc-color" style="height:44px" value="${esc(r.color)}"></label>
 <div class="wide bar" id="kc-icons"></div>
 <label>النسبة %<input id="kc-rate" type="number" min="0" max="100" step="0.01" value="${r.rate}"></label>
 <label>مصاريف تشغيلية<input id="kc-expense" type="number" min="0" step="${cur==='IQD'?1:.01}" value="${r.expense}"></label>
 <label class="wide">ملاحظات الكشف<textarea id="kc-note" maxlength="300">${esc(r.note)}</textarea></label></fieldset>
 <small>اللقب يستمر حتى تغييره. النسبة والمصاريف تخص كامل الشهر الحالي وتبدأ من صفر في الشهر التالي.</small>
 <div id="kc-calc" class="stats"></div>
 <div>${status(r)} · المسدّد ${money(r.paid)} ${date(r.paid_at)}</div>
 <div role="alert" id="kc-warn"></div>
 <div class="bar">${can?button('save','Check','حفظ',i,'primary'):''}${r.due>0?button('pay','Wallet','تسجيل تسديد '+money(r.due),i):''}${exportBtns(i)}</div>
 <div class="list"><table><thead><tr><th>الطلب</th><th>التاريخ</th><th>السلع</th></tr></thead><tbody>${(r.orders||[]).map(o=>'<tr><td>'+esc(o.ref)+'</td><td>'+o.date+(o.estimated?' *':'')+'</td><td>'+money(o.amount)+'</td></tr>').join('')}</tbody></table></div>
 <small>* تاريخ إنشاء الطلب القديم عند غياب تاريخ تسليم موثوق.</small>`;
 let icon=r.icon;
 const badges=()=>{$('icons').innerHTML=Object.keys(titles).map(k=>'<button type="button" aria-label="'+titles[k]+'" title="'+titles[k]+'" data-icon="'+k+'" style="color:'+$('color').value+';background:#fff;border:3px solid '+(icon===k?'#e6aa29':'transparent')+'">'+I(k)+'</button>').join('')};
 const recalc=()=>{
 const f=cur==='IQD'?1:100;
 const gross=Math.round((r.total*Number($('rate').value)/100+1e-9)*f)/f,net=gross-Number($('expense').value);
 $('calc').innerHTML='<div><small>المشتريات</small>'+money(r.total)+'</div><div><small>العمولة</small>'+money(gross)+'</div><div><small>الصافي</small>'+money(net)+'</div><div><small>المتبقي</small>'+money(net-r.paid)+'</div>';
 $('warn').textContent=net<r.paid?'المبلغ المدفوع يتجاوز الصافي. راجع التسوية.':'';
 };
 const dirty=()=>{for(const el of d.querySelectorAll('[data-action="pay"],[data-action="share"],[data-action="pdf"]'))el.disabled=true;recalc()};
 $('icons').onclick=e=>{const k=e.target.closest('[data-icon]')?.dataset.icon;if(can&&k){icon=k;badges();dirty()}};
 $('color').oninput=badges;$('title').oninput=()=>{icon=Object.keys(titles).find(k=>titles[k]===$('title').value)||icon;badges()};
 d.oninput=dirty;d.dataset.index=i;badges();recalc();
 if(can)d.querySelector('[data-action=save]').onclick=()=>{
 if(loading||!current())return;
 const rate=$('rate').valueAsNumber,expense=$('expense').valueAsNumber;
 if(!Number.isFinite(rate)||!Number.isFinite(expense)||!$('rate').reportValidity()||!$('expense').reportValidity()||expense>Number((r.total*rate/100+1e-9).toFixed(cur==='IQD'?0:2)))return $('warn').textContent='تحقق من النسبة والمصاريف. لا تتجاوز المصاريف مبلغ العمولة.';
 load(data.month,{cid:r.cid,cur,before:r,action:'edit',rate,expense,note:$('note').value.trim(),title:$('title').value.trim(),color:$('color').value,icon});
 };
 d.showModal();
}
$('month').onchange=()=>load($('month').value);$('cur').onchange=()=>{cur=$('cur').value;render()};$('find').oninput=()=>{if(data&&current())render()};
panel.addEventListener('click',async e=>{
 const b=e.target.closest('button[data-action]');if(!b||loading)return;
 const a=b.dataset.action,r=b.dataset.index===''?null:rows[+b.dataset.index];
 if(a==='close')return $('dialog').close();
 if(a==='reload')return load($('month').value);
 if(!data||!current())return;
 if(a==='view')return show(+b.dataset.index);
 if(a==='pay'&&r?.due>0&&confirm('توثيق استلام '+r.name+' مبلغ '+money(r.due)+' '+cur+' لدورة '+data.month+'؟ لا يتم تحويل أموال.'))return load(data.month,{cid:r.cid,cur,before:r,action:'pay'});
 if((a==='share'||a==='pdf')&&rows.length){
 if(!r&&a==='share'&&!confirm('الكشف الكامل يشمل بيانات كل العملاء. شاركه فقط مع المخوّلين.'))return;
 b.disabled=true;try{await report(r,a==='share')}catch(err){if(err.name!=='AbortError')alert('تعذّر تصدير الكشف. جرّب فتح لوحة المتجر في المتصفح.')}finally{b.disabled=false}
 }
});
function open(){
 $('dialog').close();$('list').textContent='';$('stats').textContent='';$('find').value='';
 const month=current()?data?.month:null;data=null;rows=[];load(month);
}
window.KintoCommissions={open};
// A4 JPEG pages preserve Arabic shaping and RTL across PDF viewers.
function documentFile(pages,name){
 const bytes=[],offset=[0];let length=0;
 function add(value){const b=typeof value==='string'?new TextEncoder().encode(value):value;bytes.push(b);length+=b.length}
 function obj(id,head,stream){offset[id]=length;add(id+' 0 obj\n<<'+head+(stream?' /Length '+stream.length:'')+'>>\n');if(stream){add('stream\n');add(stream);add('\nendstream\n')}add('endobj\n')}
 add('%PDF-1.4\n');obj(1,'/Type /Catalog /Pages 2 0 R');
 obj(2,'/Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(3+i*3)+' 0 R').join(' ')+']');
 pages.forEach((img,i)=>{
 const id=3+i*3;
 obj(id,'/Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Photo '+(id+1)+' 0 R >> >> /Contents '+(id+2)+' 0 R');
 obj(id+1,'/Type /XObject /Subtype /Image /Width 1190 /Height 1684 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode',Uint8Array.from(atob(img.split(',')[1]),c=>c.charCodeAt(0)));
 obj(id+2,'',new TextEncoder().encode('q 595 0 0 842 0 0 cm /Photo Do Q'));
 });
 const start=length;add('xref\n0 '+offset.length+'\n0000000000 65535 f \n');
 for(const n of offset.slice(1))add(String(n).padStart(10,'0')+' 00000 n \n');
 add('trailer\n<< /Size '+offset.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n');
 return new File(bytes,name,{type:'application/pdf'});
}
async function report(single,share){
 const all=single?[single]:rows,month=data.month,unit=cur,shop=rt().getStore();
 const name='KINTO-'+month+'-'+(single?single.code||single.rank:'all')+'-'+unit+'.pdf';
 const native=/KINTOHybrid/.test(navigator.userAgent),popup=native?window.open('','_blank'):null;
 if(native&&!popup)throw Error();
 const pages=[],canvas=document.createElement('canvas');canvas.width=1190;canvas.height=1684;
 const ctx=canvas.getContext('2d');ctx.direction='rtl';
 function rect(x,y,w,h,c){ctx.fillStyle=c;ctx.fillRect(x,y,w,h)}
 function line(t,x,y,w=1030,size=26,color='#153734',bold=false){
 ctx.fillStyle=color;ctx.font=(bold?'bold ':'')+size+'px Arial';ctx.textAlign='right';ctx.fillText(String(t??''),x,y,w)}
 let logo;
 if(shop.logo_url){
  const img=new Image();img.crossOrigin='anonymous';img.src=shop.logo_url;
  try{await Promise.race([img.decode(),new Promise(resolve=>setTimeout(resolve,1400))]);if(img.naturalWidth)logo=img}catch{}
 }
 const badges={};
 await Promise.all([...new Set(all.filter(x=>x.title).map(x=>x.icon))].map(async k=>{
  const img=new Image();
  const svg=I(k).replace('<svg ','<svg xmlns="http://www.w3.org/2000/svg" ').replace('currentColor','#906828').replace('width="19" height="19"','width="64" height="64"');
  img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
  try{await img.decode();badges[k]=img}catch{}
 }));
 const items=single?(single.orders||[]):all;
 const count=Math.max(1,Math.ceil(items.length/13));
 for(let page=0;page<count;page++){
 rect(0,0,1190,1684,'white');rect(0,0,1190,200,'#0a3934');rect(0,200,1190,6,'#dbb95f');
 line(shop.store_name||'KINTO',1125,78,820,43,'#fff',true);
 line('عمولات المتسوقين   /   '+month+'   /   '+unit,1125,148,880,30,'#fae5a1');
 if(logo)ctx.drawImage(logo,60,36,126,126);else line('KINTO',220,115,165,38,'#fae5a1',true);
 line(single?[single.name,single.code,single.phone].filter(Boolean).join('   •   '):'الكشف الكامل   •   '+all.length+' متسوق',1125,277,1050,32,'#0a3934',true);
 if(single){
 if(single.title&&badges[single.icon])ctx.drawImage(badges[single.icon],1081,292,44,44);
 line('المركز '+single.rank+'    '+single.title+'    |    النسبة '+single.rate+'%    |    '+status(single)+' '+date(single.paid_at),1060,328,970,26,'#133632',true);
 }else line('للاستخدام الداخلي فقط',1125,328);
 const cols=single?['رقم الطلب','التاريخ','المشتريات']:['العميل والرمز','المشتريات','النسبة','العمولة','المصاريف','الصافي','الحالة'];
 const widths=single?[405,340,335]:[260,161,95,146,136,142,140];
 function row(cells,y,head){
 let x=1130;cells.forEach((v,i)=>{line(v,x-9,y,widths[i]-16,head?23:24,head?'#fff':'#143532',head);x-=widths[i]})
 }
 rect(50,360,1080,56,'#176052');row(cols,398,true);
 items.slice(page*13,page*13+13).forEach((v,i)=>{
 const y=418+i*65;if(i%2===0)rect(50,y,1080,65,'#edf5f3');
 row(single?[v.ref,v.date+(v.estimated?' *':''),money(v.amount)]:[v.rank+' · '+v.name,money(v.total),v.rate+'%',money(v.gross),money(v.expense),money(v.net),status(v)],y+(single?42:28));
 if(!single){if(v.title&&badges[v.icon])ctx.drawImage(badges[v.icon],1095,y+32,25,25);line([v.code,v.title,v.phone].filter(Boolean).join(' • '),1086,y+55,440,19,'#42605a');line(date(v.paid_at),197,y+55,130,17)}
 });
 const sum=k=>money(all.reduce((a,v)=>a+Number(v[k]),0));
 ctx.save();ctx.translate(0,-(13-items.slice(page*13,page*13+13).length)*65);
 rect(50,1278,1080,128,'#0a3934');
 line('المشتريات '+sum('total')+'    |    العمولة '+sum('gross')+'    |    التشغيلية '+sum('expense'),1100,1325,1010,26,'white');
 line('الصافي '+sum('net')+'    |    المسدّد '+sum('paid')+'    |    الرصيد '+sum('due'),1100,1380,1010,30,'#ffe79c',true);
 if(single){
 line('* تاريخ إنشاء الطلب القديم عند غياب تاريخ التسليم.',1125,1455,1040,23);
 (single.note.replace(/\s+/g,' ').match(/.{1,75}/gu)||[]).forEach((str,i)=>line(str,1125,1495+i*30,1040,23));
 }
 ctx.restore();
 line('KINTO     /     '+(page+1)+'  من  '+count,1125,1650,1050,21);
 pages.push(canvas.toDataURL('image/jpeg',.9));
 }
 if(!current()){popup?.close();return}
 if(popup){
 popup.document.open();popup.document.write('<html dir="rtl"><head><title>'+esc(name)+'</title><style>@page{size:A4;margin:0}body{margin:0}img{display:block;width:100%;break-after:page}img:last-child{break-after:auto}@media print{nav{display:none}}</style></head><body><nav style="padding:24px;font:24px Arial"><a href="kinto-app://print">حفظ بصيغة PDF</a> ثم شارك الملف المحفوظ من جهازك.</nav>'+pages.map(src=>'<img src="'+src+'">').join('')+'</body></html>');popup.document.close();return;
 }
 const file=documentFile(pages,name);
 if(share&&navigator.canShare?.({files:[file]})){
 try{await navigator.share({files:[file],title:name});return}catch(e){if(e.name==='AbortError')return}
 }
 const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
 if(share)alert('حمّلنا الكشف. شارك الملف من التنزيلات لأن المتصفح لا يدعم مشاركة الملفات مباشرة.');
}
})();
