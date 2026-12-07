// KINTO isolated G16 card image endpoint — REVIEW ONLY / NOT DEPLOYED.
// Read-only employee catalogue and private image URL; admin changes require a
// one-use OTP stored separately. No order, payment-status, stock or invoice writes.
import { createClient } from 'npm:@supabase/supabase-js@2';
import {budgetError,canReadOrders,edgeBudgetStatus} from '../_shared/kinto-g16-request-guards-v1.mjs';
const bucket = 'kinto-g16-card-images-v1';
const maxBytes = 204800;
const maxRequestBytes = 280000;
const text = new TextEncoder();
const allowedOrigins = (Deno.env.get('PAYMENT_SECURITY_ALLOWED_ORIGINS') || 'https://pilotf369u-sys.github.io')
  .split(',').map(v => v.trim()).filter(Boolean);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function hex(b: Uint8Array){return [...b].map(v=>v.toString(16).padStart(2,'0')).join('')}
async function digest(v:string){return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',text.encode(v))))}
function newCode(){const data=new Uint32Array(1);crypto.getRandomValues(data);return String(100000+data[0]%900000)}
function byteString(a:Uint8Array,start:number,length:number){
 return String.fromCharCode(...a.subarray(start,start+length));
}
function webpDimensions(data:Uint8Array){
 if(data.length<30||byteString(data,0,4)!=='RIFF'||byteString(data,8,4)!=='WEBP')throw Error('INVALID_WEBP');
 // The RIFF container size must equal its actual total length.
 const size=new DataView(data.buffer,data.byteOffset,data.byteLength).getUint32(4,true);
 if(size+8!==data.length)throw Error('INVALID_WEBP_LENGTH');
 // The browser uploads an opaque canvas export: exactly one still-image chunk.
 const chunkSize=new DataView(data.buffer,data.byteOffset,data.byteLength).getUint32(16,true);
 if(20+chunkSize+(chunkSize%2)!==data.length||(chunkSize%2&&data[data.length-1]!==0))
  throw Error('INVALID_WEBP_LENGTH');
 const type=byteString(data,12,4);let width=0,height=0;
 if(type==='VP8L'&&chunkSize>5&&data[20]===0x2f&&(data[24]&0xe0)===0){
  width=1+data[21]+((data[22]&0x3f)<<8);
  height=1+(data[22]>>6)+(data[23]<<2)+((data[24]&0x0f)<<10);
 }else if(type==='VP8 '&&chunkSize>10&&(data[20]&1)===0&&data[23]===0x9d&&data[24]===0x01&&data[25]===0x2a){
  width=(data[26]+(data[27]<<8))&0x3fff;
  height=(data[28]+(data[29]<<8))&0x3fff;
 }else throw Error('UNSUPPORTED_WEBP_CONTAINER');
 if(width<1||height<1||width>1200||height>1200)throw Error('IMAGE_DIMENSIONS_INVALID');
 return {width,height};
}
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
 if(Deno.env.get('KINTO_G16_EMERGENCY_STOP')!=='false'||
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
 const sb=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 try{
  const body=await readBody(request);
  const action=String(body?.action||'');
  const session=body?.session_token;
  if(typeof session!=='string'||session.length<20||session.length>512)return reply(401,{ok:false,error:'SESSION_INVALID'});
  const globalBudget=await edgeBudgetStatus(sb,'images');
  if(globalBudget)return reply(globalBudget,budgetError(globalBudget));
  if(action==='employee_cards'||action==='employee_image'){
   const {data:identity,error:identityError}=await sb.rpc('employee_session_identity_v143',{p_session_token:session});
   if(identityError||identity?.ok!==true||!['employee','موظف'].includes(String(identity.employee?.role||'').trim().toLowerCase()))
    return reply(403,{ok:false,error:'EMPLOYEE_DENIED'});
   if(!canReadOrders(identity.employee?.permissions))
    return reply(403,{ok:false,error:'ORDER_PERMISSION_DENIED'});
   const actorBudget=await edgeBudgetStatus(sb,'images',String(identity.employee?.id??''));
   if(actorBudget)return reply(actorBudget,budgetError(actorBudget));
   const {data,error}=await sb.rpc('kinto_g16_employee_card_catalogue_v1',{p_employee_session_token:session});
   if(error||data?.ok!==true)return reply(403,{ok:false,error:'EMPLOYEE_DENIED'});
   const cards=Array.isArray(data.cards)?data.cards:[];
   if(action==='employee_cards'){
    return reply(200,{ok:true,cards:cards.map((c:Record<string,unknown>)=>({
     id:c.id,label:c.label,provider:c.provider,recipient_name:c.recipient_name,
     account_reference:c.account_reference,instructions:c.instructions,
     is_default:c.is_default,image_available:typeof c.image_object_key==='string'
    }))});
   }
   const methodId=String(body.method_id||'');
   const card=cards.find((c:Record<string,unknown>)=>c.id===methodId);
   if(!card||typeof card.image_object_key!=='string')return reply(404,{ok:false,error:'IMAGE_NOT_AVAILABLE'});
   const {data:signed,error:se}=await sb.storage.from(bucket).createSignedUrl(card.image_object_key,120);
   if(se||!signed?.signedUrl)return reply(500,{ok:false,error:'IMAGE_LINK_FAILED'});
   return reply(200,{ok:true,signed_url:signed.signedUrl,expires_in_seconds:120});
  }
  if(!['admin_request_image_otp','admin_commit_image','admin_image'].includes(action))return reply(400,{ok:false,error:'INVALID_ACTION'});
  const {data:admin,error:ae}=await sb.rpc('admin_session_identity_v147',{p_session_token:session});
  if(ae||admin?.ok!==true)return reply(403,{ok:false,error:'ADMIN_DENIED'});
  const actorBudget=await edgeBudgetStatus(sb,'images',String(admin?.admin?.id??''));
  if(actorBudget)return reply(actorBudget,budgetError(actorBudget));
  const methodId=String(body?.method_id||'');
  if(!uuid.test(methodId))return reply(400,{ok:false,error:'INVALID_METHOD'});
  const {data:method,error:me}=await sb.from('kinto_payment_methods_g16')
    .select('id,method_type,is_enabled,destination_verified_at').eq('id',methodId).maybeSingle();
  if(me||!method||method.method_type!=='manual'||method.is_enabled!==true||!method.destination_verified_at)
   return reply(403,{ok:false,error:'METHOD_NOT_APPROVED'});
  if(action==='admin_image'){
   const {data:asset,error:re}=await sb.from('kinto_g16_card_assets_v1')
     .select('image_object_key').eq('method_id',methodId).maybeSingle();
   if(re||!asset?.image_object_key?.startsWith('g16-cards/'+methodId+'/'))return reply(404,{ok:false,error:'IMAGE_NOT_AVAILABLE'});
   const {data:signed,error:se}=await sb.storage.from(bucket)
     .createSignedUrl(asset.image_object_key,120);
   if(se||!signed?.signedUrl)return reply(503,{ok:false,error:'IMAGE_LINK_FAILED'});
   return reply(200,{ok:true,signed_url:signed.signedUrl,expires_in_seconds:120});
  }
  if(action==='admin_request_image_otp'){
   const resend=Deno.env.get('RESEND_API_KEY'),email=Deno.env.get('KINTO_SECURITY_EMAIL');
   if(!resend||!email)return reply(503,{ok:false,error:'SECURITY_MAIL_UNCONFIGURED'});
   const code=newCode();
   const {data:challenge,error:reservationError}=await sb.rpc('kinto_g16_reserve_image_otp_v1',{
    p_admin_session_token:session,p_method_id:methodId,p_code_hash:await digest(code+key)
   });
   if(reservationError||!challenge)return reply(503,{ok:false,error:'CHALLENGE_BACKEND_UNAVAILABLE'});
   if(challenge.ok!==true){
    if(challenge.error==='OTP_RATE_LIMIT')return reply(429,{ok:false,error:'OTP_RATE_LIMIT'});
    return reply(403,{ok:false,error:'CHALLENGE_CREATE_DENIED'});
   }
   const challengeId=challenge.challenge_id;
   if(typeof challengeId!=='string'||!uuid.test(challengeId))
    return reply(503,{ok:false,error:'CHALLENGE_BACKEND_UNAVAILABLE'});
   const mail=await fetch('https://api.resend.com/emails',{method:'POST',
    headers:{Authorization:'Bearer '+resend,'Content-Type':'application/json'},
    body:JSON.stringify({from:'KINTO Security <onboarding@resend.dev>',to:[email],
      subject:'KINTO — رمز تأكيد صورة بطاقة التحويل',
      html:'<div dir="rtl" style="font-family:Arial"><h2>KINTO</h2><p>رمز تغيير صورة بطاقة التحويل/اختيار البطاقة الافتراضية:</p><h1>'+code+'</h1><p>صالح لمدة 10 دقائق ولمرة واحدة.</p></div>'})});
   if(!mail.ok){
    await sb.from('kinto_g16_card_image_challenges_v1')
     .update({consumed_at:new Date().toISOString()}).eq('id',challengeId);
    return reply(502,{ok:false,error:'SECURITY_EMAIL_FAILED'});
   }
   return reply(200,{ok:true,challenge_id:challengeId,expires_in_seconds:600});
  }
  const challengeId=String(body.challenge_id||''),otp=String(body.code||'');
  if(!uuid.test(challengeId)||!/^[0-9]{6}$/.test(otp))return reply(400,{ok:false,error:'INVALID_CHALLENGE_INPUT'});
  // Reject a wrong/expired OTP BEFORE writing any storage object.
  const otpHash=await digest(otp+key);
  const {data:pre,error:preError}=await sb.rpc('kinto_g16_card_image_code_valid_v1',{
   p_admin_session_token:session,p_challenge_id:challengeId,
   p_otp_hash:otpHash,p_method_id:methodId});
  if(preError||pre?.ok!==true)return reply(403,{ok:false,error:pre?.error||'OTP_PREFLIGHT_DENIED'});
  const bytes=decodeBase64(body.webp_base64);
  const objectName=hex(crypto.getRandomValues(new Uint8Array(16)))+'.webp';
  const objectPath='g16-cards/'+methodId+'/'+objectName;
  const {data:previous}=await sb.from('kinto_g16_card_assets_v1')
    .select('image_object_key').eq('method_id',methodId).maybeSingle();
  const {error:ue}=await sb.storage.from(bucket).upload(objectPath,new Blob([bytes],{type:'image/webp'}),{
   contentType:'image/webp',cacheControl:'3600',upsert:false});
  if(ue)return reply(500,{ok:false,error:'PRIVATE_IMAGE_UPLOAD_FAILED'});
  const {data:committed,error:de}=await sb.rpc('kinto_g16_card_asset_commit_v1',{
   p_admin_session_token:session,p_challenge_id:challengeId,
   p_otp_hash:otpHash,p_method_id:methodId,p_image_object_key:objectPath});
  // A transport failure can occur after commit. Keep the object when the outcome is unknown.
  if(de||!committed)return reply(503,{ok:false,error:'CARD_IMAGE_COMMIT_UNCONFIRMED'});
  if(committed.ok!==true){
   await sb.storage.from(bucket).remove([objectPath]);
   return reply(400,{ok:false,error:committed.error||'CARD_IMAGE_COMMIT_DENIED'});
  }
  // Clean up the previous object only after the new reference is committed.
  if(previous?.image_object_key?.startsWith('g16-cards/'+methodId+'/')&&previous.image_object_key!==objectPath)
   await sb.storage.from(bucket).remove([previous.image_object_key]);
  return reply(200,{ok:true,method_id:methodId});
 }catch(e){
  const message=String(e instanceof Error?e.message:'REQUEST_INVALID');
  if(message==='REQUEST_TOO_LARGE')return reply(413,{ok:false,error:message});
  const safe=new Set(['INVALID_IMAGE_DATA','IMAGE_SIZE_INVALID','INVALID_WEBP',
   'INVALID_WEBP_LENGTH','UNSUPPORTED_WEBP_CONTAINER','IMAGE_DIMENSIONS_INVALID']);
  return reply(400,{ok:false,error:safe.has(message)?message:'INVALID_REQUEST'});
 }
});
