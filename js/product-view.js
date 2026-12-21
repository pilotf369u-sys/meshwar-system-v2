(()=>{
 if(['admin','employee'].includes(new URLSearchParams(location.search).get('viewedBy')))return;
 const seen=new Set();
 let account;
 document.addEventListener('kinto:detail-open',event=>{
   const id=event.detail?.id,token=window.KintoCustomerSessionV150?.read()?.token;
   if(!token||!id)return;
   if(token!==account){seen.clear();account=token}
   if(seen.has(id))return;
   seen.add(id);
   fetch('https://hsmmbloouskqdnptiiad.supabase.co/rest/v1/rpc/kinto_product_view_v1',{
     method:'POST',priority:'low',keepalive:true,
     headers:{apikey:'sb_publishable_6_IDhNRdtxboDuCfBeAulQ_RRrBqpFH','Content-Type':'application/json'},
     body:JSON.stringify({p_session_token:token,p_product_id:id})
   }).then(r=>{if(!r.ok&&token===account)seen.delete(id)},()=>{if(token===account)seen.delete(id)});
 });
})();
