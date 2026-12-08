import {budgetError,edgeBudgetStatus} from './kinto-g16-request-guards-v1.mjs';
import {webpDimensions} from './kinto-g16-static-webp-v1.mjs';

const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const imageKey=/^g16-cards\/[a-f0-9-]{36}\/[a-f0-9]{32}\.webp$/;
const clean=(value,max)=>typeof value==='string'&&value.trim()&&value.length<=max&&
 !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value);
const encoder=new TextEncoder();

async function readInput(request){
 if(!request.body||Number(request.headers.get('content-length'))>2048)throw Error('BODY_INVALID');
 const reader=request.body.getReader(), decoder=new TextDecoder('utf-8',{fatal:true});
 let size=0,body='';
 try{
  for(;;){
   const {value,done}=await reader.read();
   if(done)break;
   size+=value.length;
   if(size>2048){await reader.cancel();throw Error('BODY_INVALID')}
   body+=decoder.decode(value,{stream:true});
  }
  return JSON.parse(body+decoder.decode());
 }finally{reader.releaseLock()}
}

async function hash(code,key){
 const bytes=new Uint8Array(await crypto.subtle.sign('HMAC',await crypto.subtle.importKey(
  'raw',encoder.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']),encoder.encode('destination:'+code)));
 return Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
}

function newCode(){
 const number=new Uint32Array(1);
 do crypto.getRandomValues(number);while(number[0]>=4294800000);
 return String(100000+number[0]%900000);
}

function encodeImage(bytes){
 let binary='';
 for(let start=0;start<bytes.length;start+=8192)binary+=String.fromCharCode(...bytes.subarray(start,start+8192));
 return 'data:image/webp;base64,'+btoa(binary);
}

export function createDestinationHandler({origins,stop,approve,client,mail,otpKey}){
 return async request=>{
  const origin=request.headers.get('origin')||'';
  const headers={'Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Methods':'POST,OPTIONS',
   'Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info'};
  if(origins.includes(origin))headers['Access-Control-Allow-Origin']=origin;
  const reply=(status,body)=>Response.json(body,{status,headers:status===429?{...headers,
   'Retry-After':body.error==='OTP_RATE_LIMIT'?'900':'60'}:headers});
  const deny=(status,error)=>reply(status,{ok:false,error});
  if(stop!=='false'||approve!=='true')return deny(503,'FEATURE_DISABLED');
  if(!origins.includes(origin))return deny(403,'ORIGIN_DENIED');
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(request.method!=='POST')return deny(405,'METHOD_DENIED');
  let input;
  try{input=await readInput(request)}catch{return deny(400,'BODY_INVALID')}
  if(!input||Array.isArray(input)||typeof input!=='object')return deny(400,'BODY_INVALID');
  const {action,session_token:token}=input;
  const fields={
   customer_read:['action','session_token'],admin_list:['action','session_token'],
   admin_issue:['action','session_token','method_id','image_attested'],
   admin_activate:['action','session_token','challenge_id','code']
  };
  if(!Object.hasOwn(fields,action)||Object.keys(input).length!==fields[action].length||
   Object.keys(input).some(key=>!fields[action].includes(key))||typeof token!=='string'||token.length<20||token.length>512)
   return deny(400,'BODY_INVALID');
  const customer=action==='customer_read',scope=customer?'destination-customer':'destination-admin';
  try{
   const sb=client();
   const global=await edgeBudgetStatus(sb,scope);
   if(global)return reply(global,budgetError(global));
   const rpc=(name,extra={})=>sb.rpc(name,{p_session_token:token,...extra});
   if(customer){
    const {data,error}=await rpc('kinto_g16_destination_read_v1');
    if(error||data?.ok!==true||typeof data.customer_id!=='string'||!uuid.test(data.customer_id))
     return deny(403,'CUSTOMER_DENIED');
    const budget=await edgeBudgetStatus(sb,scope,data.customer_id);
    if(budget)return reply(budget,budgetError(budget));
    const dest=data.destination;
    if(!dest||!uuid.test(dest.revision)||!imageKey.test(dest.image_object_key)||
     !clean(dest.recipient_name,100)||!clean(dest.account_reference,150))return deny(404,'DESTINATION_UNAVAILABLE');
    const {data:blob,error:downloadError}=await sb.storage.from('kinto-g16-card-images-v1').download(dest.image_object_key);
    if(downloadError||!blob||blob.size>204800)return deny(404,'DESTINATION_UNAVAILABLE');
    const bytes=new Uint8Array(await blob.arrayBuffer());
    try{webpDimensions(bytes)}catch{return deny(404,'DESTINATION_UNAVAILABLE')}
    const current=await rpc('kinto_g16_destination_read_v1');
    const latest=current.data?.destination;
    if(current.error||current.data?.ok!==true||current.data.customer_id!==data.customer_id||
     !latest||Object.keys(dest).some(key=>dest[key]!==latest[key]))
     return deny(409,'DESTINATION_CHANGED');
    return reply(200,{ok:true,destination:{recipient_name:dest.recipient_name,
     account_reference:dest.account_reference,image:encodeImage(bytes)}});
   }
   const {data:identity,error:identityError}=await rpc('admin_session_identity_v147');
   if(identityError||identity?.ok!==true||!clean(identity.admin?.id,128))return deny(403,'ADMIN_DENIED');
   const budget=await edgeBudgetStatus(sb,scope,identity.admin.id);
   if(budget)return reply(budget,budgetError(budget));
   if(action==='admin_list'){
    const {data,error}=await rpc('kinto_g16_destination_admin_list_v1');
    return error||data?.ok!==true?deny(503,'DESTINATION_UNAVAILABLE'):reply(200,data);
   }
   if(!otpKey)return deny(503,'OTP_UNCONFIGURED');
   if(action==='admin_issue'){
    if(typeof input.method_id!=='string'||!uuid.test(input.method_id)||input.image_attested!==true)
     return deny(400,'CARD_ATTESTATION_REQUIRED');
    if(!mail)return deny(503,'OTP_UNCONFIGURED');
    const code=newCode();
    const {data,error}=await rpc('kinto_g16_destination_issue_v1',{
     p_method_id:input.method_id,p_code_hash:await hash(code,otpKey)});
    if(error||!data)return deny(503,'DESTINATION_UNAVAILABLE');
    if(data.ok!==true)return deny(data.error==='OTP_RATE_LIMIT'?429:409,data.error==='OTP_RATE_LIMIT'?'OTP_RATE_LIMIT':'CARD_NOT_APPROVED');
    if(!await mail(code))return deny(502,'SECURITY_EMAIL_FAILED');
    return reply(200,{ok:true,challenge_id:data.challenge_id});
   }
   if(typeof input.challenge_id!=='string'||!uuid.test(input.challenge_id)||typeof input.code!=='string'||!/^[0-9]{6}$/.test(input.code))
    return deny(400,'CHALLENGE_INVALID');
   const {data,error}=await rpc('kinto_g16_destination_activate_v1',{
    p_challenge_id:input.challenge_id,p_code_hash:await hash(input.code,otpKey)});
   if(error||!data)return deny(503,'DESTINATION_UNAVAILABLE');
   if(data.ok!==true)return deny(409,['OTP_INVALID','CARD_CHANGED'].includes(data.error)?data.error:'CHALLENGE_INVALID');
   return reply(200,{ok:true});
  }catch{return deny(503,'DESTINATION_UNAVAILABLE')}
 };
}
