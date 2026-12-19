(()=>{
 'use strict';
 const root=document.getElementById('staffTasks'),params=new URLSearchParams(location.search);
 if(!root||window.__kintoWorldEmployeeV1||params.get('orderScope')==='world'||params.get('workspace')==='global')return;
 const role=root.dataset.mode,admin=role==='admin';
 const token=()=>String((admin?window.KintoAdminSessionV147:window.KintoEmployeeSessionV143)?.read()?.token||'');
 const client=()=>admin?window.ensureCustomerSupabase():ensureEmployeeSupabase();
 const node=(tag,label,cls)=>{
   const e=document.createElement(tag);
   if(label!=null)e.textContent=label;
   if(cls)e.className=cls;
   return e;
 };
 const button=(label,fn)=>{
   const b=node('button',label);b.type='button';b.onclick=fn;return b;
 };
 const labels={reply:'بانتظار الرد',payment:'بانتظار الدفع',proof:'وصولات للمراجعة',paid:'تم التسديد',customer:'بانتظار العميل',mine:'مهامي',all:'المعالجة والإسناد',late:'تأخير ١٠ دقائق',stats:'أداء الموظفين'};
 const defaults={reply:'loud',payment:'bell',proof:'proof',paid:'done'};
 // Each note is [frequency in Hz, offset in seconds, decay in seconds].
 const notes={
   loud:[[988,0,.17],[988,.20,.17],[988,.40,.17]],
   bell:[[659,0,.44],[440,.49,.57]],
   proof:[[1319,0,.14],[1760,.15,.16],[1319,.55,.14],[1760,.70,.16]],
   done:[[392,0,.24],[494,.15,.24],[587,.30,.24],[784,.45,.68]],
   soft:[[523,0,.75]]
 };
 let actor='',auth='',team=[],tasks=new Map(),baseline=false,offset=0,selected='',loading=false,again=false,refreshTimer,renderStamp='',lastLate='';
 let ctx,muted=false,desktop=false,repeat=true,tones={...defaults},next=0;
 const strip=node('div',null,'task-strip'),options=node('div',null,'task-options'),list=node('div',null,'task-list'),status=node('span');
 status.setAttribute('role','status');root.append(strip,options,status,list);
 const buttons={};
 for(const key of (admin?['late','all','stats']:['reply','payment','proof','mine'])){
   const b=button('',()=>{selected=selected===key?'':key;render()});
   b.dataset.list=key;buttons[key]=b;strip.append(b);
 }
 const now=()=>Date.now()+offset;
 const age=t=>Math.max(0,Math.floor((now()-Date.parse(t.since))/60000));
 const actionable=t=>t.kind==='reply'||t.kind==='proof';
 const mine=t=>t.holder===actor;
 const eligible=t=>!t.holder||mine(t);
 const late=t=>actionable(t)&&age(t)>=10;
 const choose=key=>Array.from(tasks.values()).filter(t=>{
   if(key==='late')return late(t);
   if(key==='all')return t.kind!=='paid';
   if(key==='mine')return mine(t)&&t.kind!=='paid';
   return t.kind===key;
 });
 const pref=()=> 'kinto.employee.alerts.'+actor;
 function persist(){try{localStorage.setItem(pref(),JSON.stringify({tones,repeat,muted,desktop}))}catch{}}
 function soundState(){
   if(admin)return;
   const on=!muted&&ctx?.state==='running';
   sound.textContent=on?'🔔 الصوت مفعّل':'تفعيل الصوت';
   sound.setAttribute('aria-pressed',String(on));
 }
 async function resume(){
   try{
     if(!ctx){ctx=new (window.AudioContext||window.webkitAudioContext)();ctx.onstatechange=soundState}
     await ctx.resume();soundState();
   }catch{status.textContent='تعذّر تشغيل الصوت. تحقق من إعدادات المتصفح.'}
 }
 function play(kind,strong=false,test=false){
   const name=tones[kind],seq=notes[name];
   if(!seq||muted&&!test)return true;
   if(ctx?.state!=='running')return false;
   const start=Math.max(ctx.currentTime,next);
   next=start+Math.max(...seq.map(([,offset,duration])=>offset+duration))+.22;
   seq.forEach(([hz,offset,duration])=>{
     const at=start+offset,o=ctx.createOscillator(),g=ctx.createGain();
     o.type=name==='loud'||name==='done'?'triangle':'sine';
     o.frequency.value=hz;
     const peak=name==='loud'?.42:name==='soft'?.09:.19;
     g.gain.setValueAtTime(0,at);g.gain.linearRampToValueAtTime(peak*(strong?1.3:1),at+.015);
     g.gain.exponentialRampToValueAtTime(.0001,at+duration);
     o.connect(g).connect(ctx.destination);o.start(at);o.stop(at+duration+.01);
   });
   return true;
 }
 const sound=button('',async()=>{
   muted=!muted&&ctx?.state==='running';
   persist();
   if(!muted){await resume();play('reply',false,true)}
   else{if(ctx)await ctx.close();ctx=null;next=0}
   soundState();
 });
 function setupSound(){
   if(admin)return;
   let saved={};try{saved=JSON.parse(localStorage.getItem(pref()))||{}}catch{}
   tones={...defaults,...saved.tones};muted=!!saved.muted;repeat=saved.repeat!==false;
   desktop=!!saved.desktop&&window.Notification?.permission==='granted';
   const panel=node('details'),summary=node('summary','إعدادات تنبيهات الطلبات');
   const controls=node('div',null,'task-options');
   panel.append(summary,controls);options.replaceChildren(sound,panel);soundState();
   for(const key of Object.keys(defaults)){
     const label=node('label',labels[key]),select=node('select');
     for(const [value,text] of Object.entries({loud:'٣ نبضات عالية',bell:'جرس هابط',soft:'رنة هادئة',proof:'رنتان مزدوجتان',done:'لحن نجاح صاعد',off:'صامت'}))select.add(new Option(text,value));
     select.value=tones[key];select.onchange=()=>{tones[key]=select.value;persist()};
     label.append(select,button('تجربة',async()=>{await resume();play(key,false,true)}));controls.append(label);
   }
   const check=node('input');check.type='checkbox';check.checked=repeat;
   check.onchange=()=>{repeat=check.checked;persist()};
   const label=node('label','تذكير بعد دقيقة و٣ دقائق للرد ومراجعة الوصل');label.prepend(check);controls.append(label);
   if('Notification' in window){
     const device=button('',async()=>{
       try{desktop=!desktop&&await Notification.requestPermission()==='granted'}catch{desktop=false}
       persist();setTitle();
       status.textContent=desktop?'إشعارات الجهاز تعمل ما دامت اللوحة مفتوحة.':'إشعارات الجهاز غير مفعّلة.';
     });
     function setTitle(){device.textContent=desktop?'إيقاف إشعارات الجهاز':'تفعيل إشعارات الجهاز'}
     setTitle();controls.append(device);
   }
 }
 if(!admin)document.addEventListener('click',e=>{
   if(actor&&!muted&&ctx?.state!=='running'&&!options.contains(e.target))void resume();
 });
 const alertAdmin=button('',()=>{
   document.querySelector('[data-admin-section="orders"]')?.click();
   selected='late';render();root.scrollIntoView({block:'center'});alertAdmin.hidden=true;
 });
 if(admin){alertAdmin.id='taskEscalation';alertAdmin.hidden=true;document.body.append(alertAdmin)}
 async function openOrder(t){
   if(token()!==auth)return;
   const search=document.getElementById('employeeOrderSearch');
   search.value=t.code||'';
   await window.switchEmployeeWorkspace('process');
   document.getElementById('status-'+t.id)?.closest('tr')?.scrollIntoView({block:'center'});
 }
 function announce(changes){
   if(!changes.length||admin)return;
   const key=['proof','reply','payment','paid'].find(k=>changes.some(t=>t.kind===k));
   const event=changes.find(t=>t.kind===key);
   const message=changes.length===1?labels[key]+' · '+event.code:'تحديثات الطلبات ('+changes.length+')';
   status.textContent=message;
   if(!play(key))status.textContent+=' — اضغط تفعيل الصوت';
   if(desktop&&document.hidden&&window.Notification?.permission==='granted'){
     try{
       const n=new Notification('KINTO | الطلبات',{body:message,tag:'kinto-staff-'+event.id,dir:'rtl'});
       n.onclick=()=>{window.focus();if(tasks.has(event.id))void openOrder(event);n.close()};
     }catch{status.textContent+=' — تعذّر إشعار الجهاز'}
   }
 }
 async function act(t,op,target=null){
   if(token()!==auth)return;
   if(op==='proof'&&!confirm('وصل إثبات الدفع للطلب '+t.code+'؟ سيُعلّم للمراجعة فقط، ولن يتم التسديد.'))return;
   if(op==='assign'&&!confirm('تغيير المسؤول عن الطلب '+t.code+'؟'))return;
   try{
     const sb=await client();
     const {error}=await sb.rpc('kinto_employee_task_action_v1',{p_role:role,p_token:auth,p_order:t.id,p_revision:t.revision,p_action:op,p_target:target});
     if(error)throw error;
     status.textContent=op==='proof'?'تم تعليم الوصل للمراجعة فقط.':'تم تحديث المسؤولية عن الطلب '+t.code;
   }catch{status.textContent='تعذّر تنفيذ الإجراء. قد يكون موظف آخر استلم الطلب. راجع الحالة الحالية.'}
   await refresh();
 }
 function tools(t){
   const div=node('div',null,'task-tools');
   if(t.holder)div.append(node('span',mine(t)?'قيد معالجتك':'مع '+(t.name||'موظف آخر')));
   if(actionable(t)){
     const m=age(t);div.append(node('span',(t.kind==='proof'?'مراجعة وصل':'رد')+' · '+m+' د',m>=5?'late':''));
   }
   const add=(op,title)=>{const b=button(title,()=>act(t,op));b.dataset.action=op;div.append(b)};
   if(mine(t))add('release','ترك المعالجة');
   if(!t.holder&&t.kind!=='customer')add('take','استلام المعالجة');
   if(eligible(t)&&t.kind==='payment')add('proof','وصلني إثبات الدفع');
   if(eligible(t)&&t.kind==='proof')add('undo_proof','إلغاء علامة الوصل');
   return div;
 }
 function decorate(){
   if(admin)return;
   for(const field of document.querySelectorAll('#pipelineOrdersBody select[id^="status-"]')){
     const row=field.closest('tr');
     row.dataset.taskOrder=field.id.slice(7);
     const t=tasks.get(row.dataset.taskOrder);
     const save=row.querySelector('button[onclick^="saveOrderRow"]');
     if(!save)continue;
     if(t)row.dataset.taskKind=t.kind;else delete row.dataset.taskKind;
     const active=t&&t.kind!=='paid';
     if(active&&!eligible(t)&&!save.disabled){save.disabled=true;save.dataset.taskLocked='1'}
     else if((!active||eligible(t))&&save.dataset.taskLocked){save.disabled=false;delete save.dataset.taskLocked}
     const stamp=active?t.revision+':'+age(t):'';
     if(row.dataset.taskStamp===stamp)continue;
     row.dataset.taskStamp=stamp;
     row.querySelector('.task-tools')?.remove();
     if(active)(field.parentElement.querySelector(".emp-destination")||field).after(tools(t));
   }
 }
 function render(){
   for(const [key,b] of Object.entries(buttons)){
     const rows=choose(key),n=key==='stats'?team.length:rows.length;
     const title=labels[key]+' ('+n+')';
     if(b.textContent!==title)b.textContent=title;
     b.setAttribute('aria-pressed',String(selected===key));
   }
   if(admin){
     const overdue=choose('late'),stamp=overdue.map(t=>t.revision).join();
     if(stamp!==lastLate){lastLate=stamp;alertAdmin.hidden=!stamp;alertAdmin.textContent='طلبات متأخرة ١٠ دقائق ('+overdue.length+') · متابعة'}
   }
   decorate();
   const visible=choose(selected),stamp=JSON.stringify([selected,visible.map(t=>[t.revision,age(t)]),team]);
   if(renderStamp===stamp||list.querySelector('select:focus'))return;
   renderStamp=stamp;list.replaceChildren();list.hidden=!selected;
   if(!selected)return;
   if(selected==='stats'){
     list.append(node('p','أول رد للطلبات المستلمة خلال آخر ٣٠ يومًا، منذ تفعيل المتابعة. يُنسب الرد للمسؤول عند انتقال الحالة.'));
     for(const e of team)list.append(node('div',e.name+' · عدد الردود '+e.handled+' · متوسط الوقت بالدقائق '+(e.minutes??'—'),'task-line'));
     return;
   }
   if(!visible.length)list.append(node('p','لا توجد طلبات في هذه القائمة.'));
   for(const t of visible){
     const line=node('div',null,'task-line');
     line.append(node('strong',t.code),node('span',labels[t.kind]));
     if(admin){
       line.append(node('span',age(t)+' د',late(t)?'late':''),node('span',t.name||'غير مستلم'));
       const select=node('select');select.setAttribute('aria-label','موظف الطلب '+t.code);
       select.add(new Option('إلغاء الإسناد',''));
       for(const e of team)select.add(new Option(e.name,e.id));
       select.value=t.holder||'';
       line.append(select,button('حفظ الإسناد',()=>act(t,'assign',select.value||null)));
     }else line.append(tools(t),button('فتح الطلب',()=>openOrder(t)));
     list.append(line);
   }
 }
 function apply(data){
   const first=!baseline;
   if(first){actor=data.actor;setupSound();baseline=true}
   offset=Date.parse(data.server_time)-Date.now();
   team=data.team||[];
   const nextTasks=new Map(),events=[];
   for(const t of data.tasks){
     const old=tasks.get(t.id);
     const changed=!old||old.kind!==t.kind||old.since!==t.since;
     const reassigned=old&&old.holder!==t.holder&&eligible(t);
     t.level=changed?(first?(age(t)>=3?2:age(t)>=1?1:0):0):old.level;
     if(!first&&eligible(t)&&t.kind!=='customer'&&(changed||reassigned)){
       if(t.kind!=='paid'||age(t)<1)events.push(t);
       if(actionable(t))t.level=age(t)>=3?2:age(t)>=1?1:0;
     }
     nextTasks.set(t.id,t);
   }
   tasks=nextTasks;root.hidden=false;
   render();announce(events);
   if(!admin){
     const due=[];
     for(const t of tasks.values()){
       if(!actionable(t)||!eligible(t))continue;
       const level=age(t)>=3?2:age(t)>=1?1:0;
       if(level>t.level)due.push({t,level});
     }
     if(due.length){
       const kind=due.some(x=>x.t.kind==='proof')?'proof':'reply';
       if(!repeat||play(kind,due.some(x=>x.level===2)))for(const x of due)x.t.level=x.level;
     }
   }
 }
 async function refresh(){
   if(loading){again=true;return}
   const key=token();
   if(auth!==key){
     auth=key;actor='';baseline=false;tasks.clear();team=[];selected='';lastLate='';renderStamp='';
     alertAdmin.hidden=root.hidden=true;status.textContent='';list.replaceChildren();decorate();
   }
   if(!key)return;
   loading=true;
   try{
     const sb=await client();
     const {data,error}=await sb.rpc('kinto_employee_tasks_v1',{p_role:role,p_token:key});
     if(token()!==key)return;
     if(error||!Array.isArray(data?.tasks))throw Error('unavailable');
     if(status.dataset.stale){status.textContent='';delete status.dataset.stale}
     apply(data);
   }catch{
     if(baseline){status.textContent='تعذّر تحديث المهام. آخر حالة معروضة قديمة.';status.dataset.stale='1'}
   }finally{loading=false;if(again){again=false;requestRefresh()}}
 }
 function requestRefresh(){clearTimeout(refreshTimer);refreshTimer=setTimeout(refresh,350)}
 window.KintoTaskRefresh=requestRefresh;
 const body=document.getElementById('pipelineOrdersBody');
 if(body)new MutationObserver(decorate).observe(body,{childList:true});
 window.addEventListener('load',requestRefresh);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)requestRefresh()});
 setInterval(refresh,admin?30000:10000);
})();
