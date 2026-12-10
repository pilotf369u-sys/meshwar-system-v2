/* Private attachment delivery changes DOM URLs only; canonical URLs in order/message data stay unchanged. */
(function(root){'use strict';
 const prefix='https://hsmmbloouskqdnptiiad.supabase.co/storage/v1/object/public/chat-attachments/',edge='https://hsmmbloouskqdnptiiad.supabase.co/functions/v1/kinto-attachment-access-v1';
 const role=document.currentScript?.dataset.role||'customer-view',cache=new Map();let running=false,pending=false,timer;
 function actor(){if(root.KintoCustomerDirectoryV1)return root.KintoCustomerDirectoryV1.session();if(root.KintoOrderDataSessionV1)return root.KintoOrderDataSessionV1.session();throw Error('ATTACHMENT_SESSION_REQUIRED')}
 async function upload(sb,file,purpose,target){const a=actor(),{data:t,error}=await sb.rpc('kinto_attachment_ticket_session_v1',{p_role:a.role,p_session_token:a.token,p_purpose:purpose,p_target_id:String(target||''),p_mime_type:file.type||'application/octet-stream',p_byte_size:file.size});if(error)throw error;if(!t?.path||t.bucket!=='chat-attachments')throw Error('ATTACHMENT_TICKET_INVALID');const r=await sb.storage.from(t.bucket).upload(t.path,file,{upsert:false,contentType:t.mime_type});if(r.error)throw r.error;return prefix+t.path}
 function candidates(){return [...document.querySelectorAll('img[src],a[href],video[src],audio[src],source[src]')].map(node=>{const attr=node.matches('a')?'href':'src',current=node.getAttribute(attr)||'',original=current.startsWith(prefix)?current:(current===node.dataset.kintoAttachmentSigned?node.dataset.kintoAttachmentOriginal:'');if(!original.startsWith(prefix))return null;let path;try{path=decodeURIComponent(new URL(original).pathname.split('/chat-attachments/')[1])}catch{return null}return{node,attr,original,path}}).filter(Boolean)}
 async function signPaths(a,key,missing){
  for(let offset=0;offset<missing.length;offset+=100){const paths=missing.slice(offset,offset+100),r=await root.fetch(edge,{method:'POST',headers:{apikey:'sb_publishable_6_IDhNRdtxboDuCfBeAulQ_RRrBqpFH','Content-Type':'application/json'},body:JSON.stringify({role:a.role,session_token:a.token,paths})});if(!r.ok)continue;const result=await r.json();for(const[p,url]of Object.entries(result.urls||{})){const parsed=new URL(url);if(parsed.origin!=='https://hsmmbloouskqdnptiiad.supabase.co'||!parsed.pathname.startsWith('/storage/v1/object/sign/chat-attachments/'))continue;cache.set(key+':'+p,{url,expires:Date.now()+12*60000})}}
 }
 async function resolve(url){
  if(!url.startsWith(prefix))return url;
  const path=decodeURIComponent(new URL(url).pathname.split('/chat-attachments/')[1]);
  const a=actor(),key=a.role+':'+a.token;
  if((cache.get(key+':'+path)?.expires||0)<=Date.now())await signPaths(a,key,[path]);
  const signed=cache.get(key+':'+path);
  if(!signed||signed.expires<=Date.now())throw Error('ATTACHMENT_UNAVAILABLE');
  return signed.url;
 }
 async function refresh(){if(running){pending=true;return}if(document.hidden)return;const nodes=candidates();if(!nodes.length)return;running=true;try{
  const a=actor(),key=a.role+':'+a.token;const missing=[...new Set(nodes.map(x=>x.path))].filter(p=>{const v=cache.get(key+':'+p);return !v||v.expires<Date.now()});
  await signPaths(a,key,missing);
  for(const {node,attr,original,path}of nodes){const signed=cache.get(key+':'+path);if(!signed||signed.expires<Date.now())continue;node.dataset.kintoAttachmentOriginal=original;node.dataset.kintoAttachmentSigned=signed.url;if(node.getAttribute(attr)!==signed.url)node.setAttribute(attr,signed.url)}
 }catch(error){console.warn('Private attachment access unavailable',error)}finally{running=false;if(pending){pending=false;schedule()}}}
 function schedule(){clearTimeout(timer);timer=setTimeout(refresh,40)}
 function start(){new MutationObserver(schedule).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['src','href']});document.addEventListener('visibilitychange',schedule);root.setInterval(schedule,60000);schedule()}
 root.KintoAttachmentAccessV1=Object.freeze({upload,refresh,resolve});if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})(window);
