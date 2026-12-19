(()=>{
 const orders=document.getElementById('orders');
 const report=document.createElement('details');
 report.style.cssText='margin:12px 0;padding:12px;border:1px solid #9b835e;border-radius:12px;overflow:auto';
 const summary=document.createElement('summary');
 summary.style.cursor='pointer';
 summary.textContent='متابعة استجابة المتاجر';
 const body=document.createElement('div');
 report.append(summary,body);
 orders.querySelector('h3').after(report);
 const warning=document.createElement('button');
 warning.type='button';
 warning.hidden=true;
 warning.setAttribute('aria-live','polite');
 warning.style.cssText='position:fixed;inset:auto 16px 18px auto;background:#991b1b;color:white;padding:10px 16px;border-radius:12px;z-index:1000;max-width:85vw';
 document.body.append(warning);
 warning.onclick=()=>{
   if(!orders.classList.contains('active-section'))document.querySelector('[onclick*="\'orders\'"]')?.click();
   report.open=true;report.scrollIntoView({block:'center'});warning.hidden=true;
 };
 let unavailable=false,previous='',busy=false,session='';
 const token=()=>window.KintoAdminSessionV147?.read()?.token||'';
 const cell=(row,text,tag='td')=>{
   const item=document.createElement(tag);
   item.textContent=text;item.style.padding='8px';row.append(item);
 };
 async function refresh(){
   const auth=token();
   if(auth!==session){
     previous='';body.replaceChildren();warning.hidden=true;session=auth;report.hidden=true;
   }
   if(unavailable||!auth||busy||document.hidden)return;
   busy=true;
   try{
     const sb=await window.ensureCustomerSupabase();
     const {data,error}=await sb.rpc('admin_vendor_response_v1',{p_session_token:auth});
     if(token()!==auth)return;
     if(error?.code==='PGRST202')unavailable=true;
     if(error||!Array.isArray(data))throw Error();
     const count=data.reduce((n,r)=>n+Number(r.late),0);
     summary.textContent='استجابة المتاجر خلال آخر ٣٠ يومًا · متأخرة الآن ('+count+')';
     const table=document.createElement('table');
     const header=table.insertRow();
     for(const name of ['المتجر','المتأخرة ٥ دقائق فأكثر','القبول','الرفض','متوسط وقت القبول بالدقائق'])cell(header,name,'th');
     for(const r of data){
       const row=table.insertRow(),total=r.accepted+r.rejected;
       const rate=n=>total?n+' ('+Math.round(100*n/total)+'٪)':'—';
       for(const v of [r.name||'KINTO',r.late?r.late+' · '+(r.codes||[]).join('، '):'—',rate(r.accepted),rate(r.rejected),r.minutes??'—'])cell(row,v);
     }
     body.replaceChildren(table);
     const note=document.createElement('small');
     note.textContent='النسب من الطلبات المقبولة والمرفوضة المسجّلة منذ تفعيل المتابعة. لا تشمل انتظار الدفع أو قرار العميل.';
     body.append(note);
     report.hidden=false;
     const signature=JSON.stringify(data.filter(r=>r.late).map(r=>[r.store_id,r.codes]));
     if(count&&signature!==previous){
       warning.textContent='KINTO | '+(data.filter(r=>r.late).length>1?'المتاجر':data.find(r=>r.late)?.name||'المتاجر')+' · طلبات متأخرة ('+count+') — عرض';
       warning.hidden=false;
     }
     if(!count)warning.hidden=true;
     previous=signature;
   }catch{report.hidden=true;warning.hidden=true;previous=''}
   finally{busy=false}
 }
 report.hidden=true;
 window.addEventListener('load',refresh);
 document.addEventListener('visibilitychange',refresh);
 setInterval(refresh,30000);
})();
