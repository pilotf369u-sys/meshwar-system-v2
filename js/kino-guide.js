(()=>{
'use strict';
const admin=!!document.getElementById('kino-admin');
const demo=document.currentScript?.dataset.demo==='yes';
const mount=admin?document.getElementById('kino-admin'):document.body.appendChild(document.createElement('div'));
const root=mount.attachShadow({mode:'open'});
const $=s=>root.querySelector(s);
const mascot=`<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">
<defs>
<linearGradient id="gold" x2=".25" y2="1"><stop stop-color="#fff6c4"/><stop offset=".4" stop-color="#ffdc73"/><stop offset=".85" stop-color="#d18a20"/><stop offset="1" stop-color="#fff0a3"/></linearGradient>
<linearGradient id="shell" x2=".6" y2="1"><stop stop-color="#70ecd2"/><stop offset=".32" stop-color="#14a789"/><stop offset=".75" stop-color="#026155"/><stop offset="1" stop-color="#003630"/></linearGradient>
<linearGradient id="glass" x2="0" y2="1"><stop stop-color="#195c58"/><stop offset=".5" stop-color="#072e32"/><stop offset="1" stop-color="#02161c"/></linearGradient>
</defs>
<ellipse cx="98" cy="181" rx="47" ry="6" fill="#001812" opacity=".48"/>
<g id="head">
<path d="M81 53C81 21 115 21 115 53" stroke="url(#gold)" stroke-width="9" fill="none"/>
<rect x="15" y="79" width="166" height="38" rx="15" fill="url(#gold)"/>
<rect x="28" y="48" width="140" height="101" rx="42" fill="url(#shell)" stroke="url(#gold)" stroke-width="3"/>
<rect x="38" y="59" width="120" height="77" rx="33" fill="url(#glass)" stroke="#003e33" stroke-width="3"/>
<path d="M49 86Q54 66 79 66H113" stroke="#aefff4" opacity=".3" stroke-linecap="round" stroke-width="3" fill="none"/>
<g fill="#93ffe3"><rect id="eye" x="66" y="82" width="14" height="24" rx="7"/><rect x="116" y="82" width="14" height="24" rx="7"/></g>
<path d="M87 110Q98 123 109 110" fill="none" stroke="#fff3be" stroke-width="5" stroke-linecap="round"/>
<path d="M57 111h8m66 0h8" stroke="#ffa583" stroke-width="5" stroke-linecap="round"/>
<circle cx="98" cy="147" r="18" fill="#03453c" stroke="url(#gold)" stroke-width="3"/>
<path d="M92 138v18m13-18-13 11m6-5 8 12" fill="none" stroke="url(#gold)" stroke-width="4" stroke-linecap="round"/>
<g id="q"><path d="M137 62A26 26 0 1 1 150 72L132 79Z" fill="url(#gold)" stroke="#fff3b7" stroke-width="2"/><path d="M151 40C151 29 168 29 168 40Q168 45 162 48Q159 50 159 53" fill="none" stroke="#063e34" stroke-width="5.8" stroke-linecap="round"/><circle cx="159" cy="61" r="3.2" fill="#063e34"/></g>
</g></svg>`;
const theme=`<style>
:host{direction:rtl;font:16px/1.7 Tahoma,Arial,sans-serif;color:#fff8e3}*{box-sizing:border-box}
button,input,textarea{font:inherit}button,a{cursor:pointer;color:inherit}button{border:none;background:none;padding:0}button:focus-visible,a:focus-visible{outline:3px solid #f5cb65;outline-offset:2px}
button:disabled{opacity:.45;cursor:default}svg{display:block;width:100%;overflow:visible}
#head{animation:bob 4.8s ease-in-out infinite;transform-origin:100px 100px}#eye{animation:blink 4.8s infinite;transform-origin:73px 94px}#q{animation:pop 4.8s infinite;transform-origin:158px 49px}
@keyframes bob{0%,100%{transform:translateY(3px) rotate(-3deg)}50%{transform:translateY(-4px) rotate(3deg)}}
@keyframes blink{0%,44%,54%,100%{transform:scaleY(1)}49%{transform:scaleY(.08)}}
@keyframes pop{0%,55%,85%,100%{transform:scale(1)}65%{transform:scale(1.12) rotate(8deg)}}
#launcher{position:fixed;z-index:2147481998;right:12px;bottom:calc(91px + env(safe-area-inset-bottom,0px));width:66px;height:66px;touch-action:none;filter:drop-shadow(0 4px 5px #001a1880);cursor:grab}
@media(min-width:769px){#launcher{bottom:20px;right:22px;width:76px;height:76px}}
dialog{padding:2px;background:#a58135;border:none;border-radius:32px;width:min(412px,94vw);max-width:none;max-height:92dvh;overflow:hidden;isolation:isolate;margin:auto;color:#fff9e8;box-shadow:0 20px 70px #00181480}
dialog::backdrop{background:#001a19c9;backdrop-filter:blur(4px)}
dialog:before{content:"";position:absolute;inset:-100%;background:conic-gradient(#917034,#efbe59,#fff9ca 14%,#be9138 21%,#926c2a 41%,#ffdb80,#ffffe4 65%,#ad8232 72%,#917034);animation:shine 9s linear infinite;z-index:-1}
@keyframes shine{to{transform:rotate(360deg)}}
.sheet,.editor{background:radial-gradient(ellipse at 50% 35%,#106453,#083c33 54%,#032621);border-radius:30px;text-align:center;padding:25px 20px;max-height:calc(92dvh - 4px);overflow:auto}
.brand{letter-spacing:6px;color:#ffdc87;font:bold 18px Arial;letter-spacing:6px;padding:6px}
#close,.small{background:#ffffff0d;border:1px solid #ffe7a45c;border-radius:14px;padding:6px 12px}
#close{position:absolute;top:17px;left:17px;font:24px/1 Arial;border-radius:50%;width:38px;height:38px;padding:0}
.hero{width:min(202px,38dvh,70%);margin:6px auto}h2{font-size:23px;margin:6px 0;font-weight:bold}p{margin:8px auto 20px;color:#c3dfd7}
.gold{background:linear-gradient(120deg,#ffe49c,#e7b547);color:#15342c;font-weight:bold;padding:10px 30px;border-radius:40px}
.lesson{display:flex;align-items:center;width:100%;text-align:right;gap:12px;background:#052c27;border:1px solid #78c9ae4d;border-radius:16px;padding:13px;margin:10px auto;overflow-wrap:anywhere}
.lesson:before{content:'▶';text-align:center;line-height:39px;color:#ffe196;background:#145346;border-radius:12px;width:39px;flex:none}
.lesson:hover,.small:hover{border-color:gold}
iframe{width:100%;aspect-ratio:16/9;border:0;border-radius:16px;background:black;margin:12px 0}a{color:#ffd680;display:block;margin:12px}
h2,small{overflow-wrap:anywhere}.editor{text-align:right;max-height:none;padding:20px}.editor input:not([type=checkbox]){display:block;padding:10px;border:1px solid #f2ce7944;background:#042c29;border-radius:10px;color:white;width:100%;margin:6px 0 12px}
.editor label{display:block}.row{padding:16px;margin:15px 0;border:1px solid #ffe69642;border-radius:18px;background:#031c1b55}.tools{display:flex;gap:9px;flex-wrap:wrap;align-items:center}.notice{color:#ffe198;margin:10px 0}
@media(prefers-reduced-motion:reduce){#head,#eye,#q,dialog:before{animation:none}}
</style>`;
const valid=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{11}$/.test(id);
function parse(raw){
 try{const u=new URL(raw.trim());if(u.protocol!=='https:')return '';
 let parts=u.pathname.split('/'),id='';
 if(u.hostname==='youtu.be')id=parts[1];
 else if(['youtube.com','www.youtube.com','m.youtube.com','www.youtube-nocookie.com'].includes(u.hostname)){
 if(parts[1]==='watch')id=u.searchParams.get('v');
 else if(['shorts','live','embed'].includes(parts[1]))id=parts[2];
 }
 return valid(id)?id:'';
 }catch{return ''}
}
function popup(items){
 const box=document.createElement('dialog');box.dir='rtl';box.setAttribute('aria-label','دليل كينتو');
 box.innerHTML='<div class="sheet"><button id="close" aria-label="إغلاق">×</button><div class="brand">KINTO</div><div id="screen"></div></div>';
 root.append(box);const screen=$('#screen');
 function back(label,handler){
 const btn=document.createElement('button');btn.className='small';btn.textContent=label;btn.onclick=handler;screen.append(btn);
 }
 function play(item){
 screen.innerHTML='<h2></h2>';screen.firstChild.textContent=item.title;
 const frame=document.createElement('iframe');frame.title=item.title;frame.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';frame.allowFullscreen=true;frame.referrerPolicy='strict-origin-when-cross-origin';
 frame.src='https://www.youtube-nocookie.com/embed/'+item.id+'?playsinline=1&rel=0&autoplay=1';screen.append(frame);
 const link=document.createElement('a');link.href='https://www.youtube.com/watch?v='+item.id;link.target='_blank';link.rel='noopener';link.textContent='فتح على YouTube';screen.append(link);
 back('كل الفيديوهات',list);
 }
 function list(){
 screen.innerHTML='<h2>شنو تحب تتعلّم اليوم؟</h2>';
 if(!items.length)screen.innerHTML+='<p>الفيديوهات قيد التحضير</p>';
 for(const it of items){
 const b=document.createElement('button');b.className='lesson';b.textContent=it.title;
 b.onclick=()=>{if(!valid(it.id)){screen.innerHTML='<p>هذا مثال للمعاينة فقط. يُضاف رابط الفيديو من لوحة الأدمن.</p>';back('رجوع',list)}else play(it)};
 screen.append(b);
 }
 back('رجوع',welcome);
 }
 function welcome(){
 screen.innerHTML='<div class="hero">'+mascot+'</div><h2>هلا بيك، آني دليل كينتو</h2><p>شنو تحب تتعلّم اليوم؟</p><button class="gold">اكتشف KINTO</button>';
 screen.querySelector('button').onclick=list;
 }
 welcome();$('#close').onclick=()=>box.close();box.onclick=e=>{if(e.target===box)box.close()};box.onclose=()=>{box.remove();if($('#launcher'))$('#launcher').hidden=false};
 if($('#launcher'))$('#launcher').hidden=true;box.showModal();
}
function launch(items){
 root.innerHTML=theme+'<button id="launcher" aria-label="دليل كينتو" aria-haspopup="dialog">'+mascot+'</button>';
 const b=$('#launcher');let start,drag=false;
 b.onpointerdown=e=>{if(!e.isPrimary)return;const rect=b.getBoundingClientRect();start=[e.clientX,e.clientY,rect.left,rect.top];drag=false;b.setPointerCapture(e.pointerId)};
 b.onpointermove=e=>{if(!start)return;const dx=e.clientX-start[0],dy=e.clientY-start[1];if(Math.hypot(dx,dy)<7&&!drag)return;drag=true;
 b.style.left=Math.max(0,Math.min(innerWidth-b.offsetWidth,start[2]+dx))+'px';b.style.top=Math.max(0,Math.min(innerHeight-b.offsetHeight-80,start[3]+dy))+'px';b.style.bottom=b.style.right='auto'};
 b.onpointerup=b.onpointercancel=()=>{start=null};
 b.onclick=e=>{if(!drag||!e.detail)popup(items);drag=false};
 window.addEventListener('resize',()=>b.removeAttribute('style'));
}

async function manage(config=null){
 const sb=await window.ensureCustomerSupabase();
 const {data,error}=await sb.rpc('kino_manage',{p_session_token:window.KintoAdminSessionV147?.read()?.token||'',p_config:config});
 if(error)throw Error(error.message.includes('revision conflict')?'تغيّرت القائمة. حدّث الصفحة قبل الحفظ.':'تعذّر الاتصال. تحقق من جلسة الأدمن وأعد المحاولة.');
 return data;
}
async function edit(){
 root.innerHTML=theme+'<div class="editor" dir="rtl"><h2>دليل كينتو</h2><div id="content"></div><div class="notice" role="status">جارٍ التحميل…</div></div>';
 const status=$('.notice'),panel=$('#content');
 let state;
 try{state=await manage()}catch(e){status.textContent=e.message;let retry=document.createElement('button');retry.textContent='إعادة المحاولة';retry.onclick=edit;panel.append(retry);return}
 status.textContent='';
 panel.innerHTML='<label><input type="checkbox" id="enabled"> إظهار الدليل على الرئيسية عند توفر فيديو منشور</label><div id="rows"></div><div class="tools"><button class="small" id="add">+ إضافة فيديو</button><button class="small" id="preview">معاينة</button><button class="gold" id="save">حفظ التغييرات</button></div>';
 $('#enabled').checked=state.enabled;
 panel.oninput=()=>status.textContent='';
 function add(it){
 const row=document.createElement('div');row.className='row';
 row.innerHTML='<label>نص الخيار<input maxlength="150"></label><label>رابط يوتيوب<input dir="ltr" type="url" placeholder="https://youtu.be/…"></label><div class="tools"><label><input type="checkbox"> منشور</label><button class="small">للأعلى</button><button class="small">للأسفل</button><button class="small">حذف</button></div>';
 const [title,url,show]=row.querySelectorAll('input');title.value=it?.title||'';url.value=it?'https://youtu.be/'+it.id:'';show.checked=it?.visible??true;
 const [up,down,del]=row.querySelectorAll('button');
 up.onclick=()=>{if(row.previousElementSibling)row.previousElementSibling.before(row);status.textContent=''};
 down.onclick=()=>{if(row.nextElementSibling)row.nextElementSibling.after(row);status.textContent=''};
 del.onclick=()=>{row.remove();status.textContent=''};
 $('#rows').append(row);
 if(!it){title.focus();status.textContent=''}
 }
 state.items.forEach(add);
 $('#add').onclick=()=>{if(!$('#rows').children.length&&!state.revision)$('#enabled').checked=true;add()};
 function read(){
 return Array.from($('#rows').children,row=>{
 const [t,u,v]=row.querySelectorAll('input'),title=t.value.trim(),id=parse(u.value);
 if(!title||!id){(!title?t:u).focus();throw Error('أدخل نص الخيار ورابط فيديو يوتيوب صحيح.')}
 return {title,id,visible:v.checked}
 });
 }
 $('#preview').onclick=()=>{try{popup(read().filter(x=>x.visible))}catch(e){status.textContent=e.message}};
 $('#save').onclick=async()=>{
 try{const items=read();panel.inert=true;status.textContent='جارٍ الحفظ…';
 state=await manage({revision:state.revision,enabled:$('#enabled').checked,items});
 status.textContent=state.enabled&&items.some(x=>x.visible)?'تم الحفظ ونشر الدليل.':'تم الحفظ. الدليل مخفي.'}
 catch(e){status.textContent=e.message}finally{panel.inert=false}
 };
}
if(admin){
 let started=false;
 window.kinoOpen=()=>{if(!started){started=true;edit()}};
 const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){observer.disconnect();window.kinoOpen()}});
 observer.observe(mount.parentElement);
}else if(demo)launch(['شلون أطلب من متجر؟','شلون أتابع طلبي؟','شلون أفعّل تنبيهات التخفيضات؟'].map(title=>({title})));
else (async()=>{const sb=await window.ensureMainSupabase();const {data}=await sb.rpc('kino_lessons');if(data?.length)launch(data)})().catch(()=>{});
})();