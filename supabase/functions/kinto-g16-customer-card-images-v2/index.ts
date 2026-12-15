import {directClient} from '../_shared/kinto-g16-direct-db-v1.ts';
// Private admin image management; changes require a
// one-use OTP stored separately. No order, payment-status, stock or invoice writes.
import { createClient } from 'npm:@supabase/supabase-js@2.104.0';
import {webpDimensions} from '../_shared/kinto-g16-static-webp-v1.mjs';
import {budgetError,edgeBudgetStatus} from '../_shared/kinto-g16-request-guards-v1.mjs';
import {configuredMail,hashOtp,issueOtp,sha256Hex} from '../_shared/kinto-g16-transfer-destination-v1.mjs';
const bucket = 'kinto-g16-card-images-v1';
const maxBytes = 204800;
const maxRequestBytes = 280000;
const allowedOrigins = (Deno.env.get('KINTO_G16_DESTINATION_ALLOWED_ORIGINS') || 'https://pilotf369u-sys.github.io')
  .split(',').map(v => v.trim()).filter(Boolean);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function hex(b: Uint8Array){return [...b].map(v=>v.toString(16).padStart(2,'0')).join('')}
function decodeBase64(value:unknown){
 if(typeof value!=='string'||value.length>275000||value.length<40
   ||value.length%4!==0||!/^[a-zA-Z0-9+/]+={0,2}$/.test(value))throw Error('INVALID_IMAGE_DATA');
 const decoded=atob(value);
 if(decoded.length>maxBytes||decoded.length<30)throw Error('IMAGE_SIZE_INVALID');
 const bytes=Uint8Array.from(decoded,c=>c.charCodeAt(0));
 webpDimensions(bytes);return bytes;
}
async function readBody(request:Request){
 if(!request.body)throw Error('INVALID_REQUEST');
 if(Number(request.headers.get('content-length'))>maxRequestBytes)throw Error('REQUEST_TOO_LARGE');
 const reader=request.body.getReader(),decoder=new TextDecoder();
 let size=0,json='';
 try{
  while(true){
   const {done,value}=await reader.read();
   if(done)break;
   size+=value.length;
   if(size>maxRequestBytes){
    await reader.cancel();
    throw Error('REQUEST_TOO_LARGE');
   }
   json+=decoder.decode(value,{stream:true});
  }
 }finally{reader.releaseLock()}
 return JSON.parse(json+decoder.decode());
}
Deno.serve(async request=>{
 if(Deno.env.get('KINTO_G16_CUSTOMER_DESTINATION_STOP')!=='false'||
    Deno.env.get('KINTO_G16_CARD_IMAGES_APPROVED')!=='true')return new Response(
  JSON.stringify({ok:false,error:'FEATURE_DISABLED'}),{
   status:503,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});

 const origin=request.headers.get('origin')||'';
 const headers={
  'Access-Control-Allow-Origin': allowedOrigins.includes(origin)?origin:allowedOrigins[0],
  'Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info',
  'Access-Control-Allow-Methods':'POST,OPTIONS','Vary':'Origin','Content-Type':'application/json',
  'Cache-Control':'no-store'
 };
 const reply=(status:number,payload:unknown)=>new Response(JSON.stringify(payload),{status,headers});
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(request.method!=='POST'||!allowedOrigins.includes(origin))return reply(403,{ok:false,error:'DENIED'});
 const url=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
 if(!url||!key)return reply(503,{ok:false,error:'UNCONFIGURED'});
 const dbUrl=Deno.env.get('KINTO_G16_TRANSFER_DB_URL'),storageKey=Deno.env.get('KINTO_G16_DESTINATION_SECRET_KEY');
 if(!dbUrl||!storageKey)return reply(503,{ok:false,error:'UNCONFIGURED'});
 let sb;
 try {
  const {storage}=createClient(url,storageKey,{
   auth:{persistSession:false,autoRefreshToken:false},
   global:{fetch:(input,init)=>fetch(input,{...init,signal:AbortSignal.timeout(10000)})}
  });
  sb=directClient(dbUrl,storage);
 } catch {
  return reply(503,budgetError(503));
 }
 try{
  const body=await readBody(request);
  const action=String(body?.action||'');
  const session=body?.session_token;
  if(typeof session!=='string'||session.length<20||session.length>512)return reply(401,{ok:false,error:'SESSION_INVALID'});
  const globalBudget=await edgeBudgetStatus(sb,'images');
  if(globalBudget)return reply(globalBudget,budgetError(globalBudget));
  if(!['admin_request_image_otp','admin_commit_image','admin_image'].includes(action))return reply(400,{ok:false,error:'INVALID_ACTION'});
  const {data:admin,error:ae}=await sb.rpc('admin_session_identity_v147',{p_session_token:session});
  if(ae||admin?.ok!==true)return reply(403,{ok:false,error:'ADMIN_DENIED'});
  const actorBudget=await edgeBudgetStatus(sb,'images',String(admin?.admin?.id??''));
  if(actorBudget)return reply(actorBudget,budgetError(actorBudget));
  const methodId=String(body?.method_id||'');
  if(!uuid.test(methodId))return reply(400,{ok:false,error:'INVALID_METHOD'});
  const rpc=(name:string,args:Record<string,string|null>)=>sb.rpc(name,{p_session_token:session,...args});
  const {data:allowed,error:me}=await rpc('kinto_g16_customer_image_method_allowed_v1',{p_method_id:methodId});
  if(me)return reply(503,{ok:false,error:'DESTINATION_UNAVAILABLE'});
  if(allowed!==true)return reply(403,{ok:false,error:'METHOD_NOT_APPROVED'});
  if(action==='admin_image'){
   const {data:asset,error:re}=await rpc('kinto_g16_customer_image_preview_v1',{p_method_id:methodId});
   if(re||!asset?.image_object_key?.startsWith('g16-customer-transfer/'+methodId+'/'))return reply(404,{ok:false,error:'IMAGE_NOT_AVAILABLE'});
   const {data:signed,error:se}=await sb.storage.from(bucket)
     .createSignedUrl(asset.image_object_key,120);
   if(se||!signed?.signedUrl)return reply(503,{ok:false,error:'IMAGE_LINK_FAILED'});
   return reply(200,{ok:true,signed_url:signed.signedUrl,expires_in_seconds:120});
  }
  if(action==='admin_request_image_otp'){
   const mail=configuredMail({sender:Deno.env.get('KINTO_G16_SECURITY_FROM'),
    email:Deno.env.get('KINTO_SECURITY_EMAIL'),key:Deno.env.get('RESEND_API_KEY')});
   const result=await issueOtp(rpc,{method:methodId,purpose:'image',key,mail});
   return result.error?reply(result.status,{ok:false,error:result.error}):
    reply(200,{ok:true,challenge_id:result.challenge_id,expires_in_seconds:600});
  }
  const challengeId=String(body.challenge_id||''),otp=String(body.code||'');
  if(!uuid.test(challengeId)||!/^[0-9]{6}$/.test(otp))return reply(400,{ok:false,error:'INVALID_CHALLENGE_INPUT'});
  if(body.image_reviewed!==true)return reply(400,{ok:false,error:'IMAGE_REVIEW_REQUIRED'});
  const bytes=decodeBase64(body.webp_base64);
  const otpArgs={p_challenge_id:challengeId,p_method_id:methodId,p_code_hash:await hashOtp(otp,key,'image')};
  const {data:pre,error:preError}=await rpc('kinto_g16_customer_image_commit_v3',{
   ...otpArgs,p_image_object_key:null,p_sha256:null});
  if(preError)return reply(503,{ok:false,error:'DESTINATION_UNAVAILABLE'});
  if(pre?.ok!==true)return reply(403,{ok:false,error:pre?.error||'OTP_PREFLIGHT_DENIED'});
  const objectName=hex(crypto.getRandomValues(new Uint8Array(16)))+'.webp';
  const objectPath='g16-customer-transfer/'+methodId+'/'+objectName;
  const {error:ue}=await sb.storage.from(bucket).upload(objectPath,new Blob([bytes],{type:'image/webp'}),{
   contentType:'image/webp',cacheControl:'3600',upsert:false});
  if(ue)return reply(500,{ok:false,error:'PRIVATE_IMAGE_UPLOAD_FAILED'});
  const {data:committed,error:de}=await rpc('kinto_g16_customer_image_commit_v3',{
   ...otpArgs,p_image_object_key:objectPath,p_sha256:await sha256Hex(bytes)});
  // A transport failure can occur after commit. Keep the object when the outcome is unknown.
  if(de||typeof committed?.ok!=='boolean')return reply(503,{ok:false,error:'CARD_IMAGE_COMMIT_UNCONFIRMED'});
  if(committed.ok!==true){
   const cleanup=await sb.storage.from(bucket).remove([objectPath]).catch(()=>null);
   if(!cleanup||cleanup.error)return reply(503,{ok:false,error:'PRIVATE_IMAGE_CLEANUP_FAILED'});
   return reply(400,{ok:false,error:committed.error||'CARD_IMAGE_COMMIT_DENIED'});
  }
  // Old private assets are retained for explicit retention and rollback review.
  return reply(200,{ok:true,method_id:methodId});
 }catch(e){
  const message=String(e instanceof Error?e.message:'REQUEST_INVALID');
  if(message==='REQUEST_TOO_LARGE')return reply(413,{ok:false,error:message});
  const safe=new Set(['INVALID_IMAGE_DATA','IMAGE_SIZE_INVALID','INVALID_WEBP',
   'INVALID_WEBP_LENGTH','UNSUPPORTED_WEBP_CONTAINER','IMAGE_DIMENSIONS_INVALID']);
  return reply(400,{ok:false,error:safe.has(message)?message:'INVALID_REQUEST'});
 }finally{await sb.close().catch(()=>{});}
});
