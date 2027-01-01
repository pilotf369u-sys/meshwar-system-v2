(()=>{
'use strict';
if(!/KINTOHybrid\//.test(navigator.userAgent)||location.origin!=='https://shopkinto.com'||window.__kintoWorldEmployeeV1)return;
const key='kinto_app_work_v1', keys={vendor:'meshwar_vendor_session_v95',employee:'kinto_employee_session_v143'},store='meshwar_vendor_store';
function read(storage,k){try{return JSON.parse(storage.getItem(k))}catch{return null}}
function put(storage,k,value){try{if(value)storage.setItem(k,JSON.stringify(value));else storage.removeItem(k)}catch{}}
function forget(role,token){
 const saved=read(localStorage,key);
 if(!role||(saved?.role===role&&(!token||saved.session.token===token)))put(localStorage,key,null);
 for(const r of Object.keys(keys)){
  if(role&&r!==role)continue;
  if(token&&read(sessionStorage,keys[r])?.token!==token)continue;
  put(sessionStorage,keys[r],null);
  if(r==='vendor')put(sessionStorage,store,null);
 }
}
function remember(role){
 const session=read(sessionStorage,keys[role]),profile=role==='vendor'?read(sessionStorage,store):session?.employee;
 if(!session?.token||!profile?.id||!(Date.parse(session.expiresAt)>Date.now()))return;
 if(role==='vendor'&&String(profile.id)!==String(session.storeId))return;
 forget(role==='vendor'?'employee':'vendor');
 put(localStorage,key,{role,session,profile});
}
const saved=read(localStorage,key);
if(saved&&Object.hasOwn(keys,saved.role)){
 const {role,session,profile}=saved;
 if(!session?.token||!profile?.id||!(Date.parse(session.expiresAt)>Date.now()))forget(role,session?.token);
 else {
  const cold=!read(sessionStorage,keys[role]);
  if(cold){
   put(sessionStorage,keys[role],session);
   if(role==='vendor')put(sessionStorage,store,profile);
   if(window===top&&['/','/index.html'].includes(location.pathname)&&!location.search&&!location.hash)
    location.replace(role==='vendor'?'/vendor-dashboard.html?ui=stay1':'/external-shipping-shell.html?screen=employee&ui=stay1&employeeId='+encodeURIComponent(profile.id));
  }
 }
}
// Android 50 treats changed setItem values as logout. Only refresh
// metadata for the very same validated token and principal.
function refreshMetadata(role,next){
 if(!Object.hasOwn(keys,role))return false;
 const old=read(sessionStorage,keys[role]);
 const id=x=>role==='vendor'?x?.storeId:x?.employee?.id;
 if(!old?.token||old.token!==next?.token||!id(old)||String(id(old))!==String(id(next)))return false;
 if(role==='employee'&&next.employee?.role!==old.employee?.role)return false;
 sessionStorage[keys[role]]=JSON.stringify(next);
 return true;
}
let busy=false;
function start(role,sb){
 async function renew(){
  const s=read(sessionStorage,keys[role]);
  if(busy||document.hidden||!s?.token)return;
  busy=true;
  try{
   const {data,error}=await sb.rpc('kinto_renew_staff_v1',{p_role:role,p_session_token:s.token});
   if(read(sessionStorage,keys[role])?.token!==s.token)return;
   if(error){
    if(/SESSION_(INVALID|EXPIRED|REQUIRED|ACTOR_DISABLED|ACTOR_NOT_FOUND)/.test(error.message)){
     forget(role,s.token);window.top.location.replace('/login.html');
    }
    return;
   }
   if(!data?.id||String(data.id)!==String(role==='vendor'?s.storeId:s.employee?.id)||!Date.parse(data.expires_at))return;
   const current=read(sessionStorage,keys[role]);
   if(!refreshMetadata(role,{...current,expiresAt:data.expires_at}))return;
   remember(role);
  }catch{}finally{busy=false}
 }
 remember(role);
 renew();
 document.addEventListener('visibilitychange',renew);
 window.addEventListener('online',renew);
 setInterval(renew,3600000);
 return renew;
}
window.KintoWork={start,remember,forget,refreshMetadata};
})();