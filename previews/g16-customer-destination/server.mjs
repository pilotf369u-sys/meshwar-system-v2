import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {webpDimensions} from '../../supabase/functions/_shared/kinto-g16-static-webp-v1.mjs';
import {createDestinationHandler,sha256Hex} from '../../supabase/functions/_shared/kinto-g16-transfer-destination-v1.mjs';

export const customer='fixture-customer-session-only';
export const admin='fixture-admin-session-only';
const customerId='11111111-1111-4111-8111-111111111111';
const adminId='22222222-2222-4222-8222-222222222222';
const images=[
 'UklGRngAAABXRUJQVlA4IGwAAAAQCACdASq0AGQAPm02mUmkIyKhIGgAgA2JaW7hdUlwH4AAAO6HVUmyYh1VJsmIdVSbJiHVUmyYh1VJsmIdVSbJiHVUmyYh1RwAAP7+4Hv//8guWF1yNf//kB/yA/5Af/x8UytKPowEAAAAAAA=',
 'UklGRnAAAABXRUJQVlA4IGQAAADQBwCdASq0AGQAPm02mUmkIyKhIGgAgA2JaW7hdUlwAADuh1VJsmIdVSbJiHVUmyYh1VJsmIdVSbJiHVUmyYh1VJsmIdUcAAD+/33Z///kB//kB//kB//ID//iF3sgMAAAAAAA'
];
export function fixture(){
 const cards=images.map((image,index)=>{
  const id=randomUUID(),image_object_key='g16-customer-transfer/'+id+'/'+String(index).repeat(32)+'.webp';
  return {id,image_object_key,image,method_type:'manual',is_enabled:true,image_ready:true,
   destination_verified_at:new Date().toISOString(),label:'بطاقة تجريبية '+(index+1),
   recipient_name:'مستفيد اختبار '+(index+1),account_reference:'TEST-'+(index+1)};
 });
 const state={cards,active:cards[0],revision:randomUUID(),mail:'',deniedScope:null,reads:0,log:[]};
 const challenges=new Map();
 const pending=[];
 const sb={
  async rpc(name,args){
   const token=args.p_session_token;
   state.log.push(name);
   if(name==='kinto_g16_customer_take_budget_v1')return {data:state.deniedScope!==args.p_scope};
   if(name==='kinto_g16_destination_read_v1'){
    state.reads++;
    if(token!==customer)return {error:{}};
    const c=state.active;
    return {data:{ok:true,customer_id:customerId,destination:c?.is_enabled&&c?.image_ready?{
     revision:state.revision,recipient_name:c.recipient_name,account_reference:c.account_reference,image_object_key:c.image_object_key,image_sha256:await sha256Hex(Buffer.from(c.image,'base64'))
    }:null}};
   }
   if(token!==admin)return {error:{}};
   if(name==='admin_session_identity_v147')return {data:{ok:true,admin:{id:adminId}}};
   if(name==='kinto_g16_destination_admin_list_v1')
    return {data:{ok:true,cards:cards.map(({image,image_object_key,...c})=>({...c,active:c.id===state.active?.id}))}};
   if(name==='kinto_g16_customer_otp_reserve_v2'){
    const c=cards.find(c=>c.id===args.p_method_id);
    if(!c?.image_ready||!c.is_enabled)return {data:{ok:false}};
    if(pending.length>=3)return {data:{ok:false,error:'OTP_RATE_LIMIT'}};
    const id=randomUUID();pending.push(id);
    challenges.set(id,{c,hash:null,key:c.image_object_key,reference:c.account_reference,attempts:0});
    return {data:{ok:true,challenge_id:id}};
   }
   if(name==='kinto_g16_customer_otp_finalize_v2'){
    const ch=challenges.get(args.p_challenge_id);
    if(!ch||ch.hash)return {data:{ok:false}};
    if(args.p_code_hash===null){challenges.delete(args.p_challenge_id);pending.splice(pending.indexOf(args.p_challenge_id),1)}
    else ch.hash=args.p_code_hash;
    return {data:{ok:true}};
   }
   if(name==='kinto_g16_destination_activate_v1'){
    const ch=challenges.get(args.p_challenge_id);
    if(!ch||!ch.hash||ch.used||ch.attempts>=5)return {data:{ok:false,error:'CHALLENGE_INVALID'}};
    if(ch.hash!==args.p_code_hash){ch.attempts++;return {data:{ok:false,error:'OTP_INVALID'}}}
    if(ch.key!==ch.c.image_object_key||ch.reference!==ch.c.account_reference)return {data:{ok:false,error:'CARD_CHANGED'}};
    ch.used=true;state.active=ch.c;state.revision=randomUUID();return {data:{ok:true}};
   }
   throw Error('Unexpected fixture RPC');
  },
  storage:{from(bucket){
   if(bucket!=='kinto-g16-card-images-v1')throw Error('Unexpected bucket');
   return {async download(key){
    const image=cards.find(c=>c.image_object_key===key)?.image;
    return image?{data:new Blob([Buffer.from(image,'base64')],{type:'image/webp'})}:{error:{}};
   }};
  }}
 };
 return {sb,state};
}

const assets=new Set(['/js/customer-navigation-drawer-v156.js','/css/customer-navigation-drawer-v156.css',
 '/css/customer-mobile-commerce-v178.css','/js/kinto-g16-destination-ui-v1.js','/css/kinto-g16-destination-v1.css',
 '/js/kinto-card-image-prepare-v1.js','/js/kinto-g16-card-api-v1.js','/js/kinto-g16-admin-card-image-panel-v1.js']);
export async function startPreview(port=0){
 const {sb,state}=fixture();
 let origin,handle;
 const imageChallenges=new Map();
 const server=createServer(async(req,res)=>{
  try{
   const pathname=new URL(req.url,origin).pathname;
   if(pathname==='/api'){
    const request=new Request(origin+'/api',{method:'POST',headers:{origin},body:req,duplex:'half'});
    const reply=await handle(request);res.writeHead(reply.status,Object.fromEntries(reply.headers));
    res.end(Buffer.from(await reply.arrayBuffer()));return;
   }
   if(pathname==='/api/image'){
    const incoming=new Request(origin+pathname,{method:'POST',body:req,duplex:'half'});
    const body=await incoming.json(),card=state.cards.find(c=>c.id===body.method_id);
    let result={ok:false,error:'IMAGE_NOT_AVAILABLE'};
    if(body.session_token===admin&&card){
     // Client-side compression and form integration are real; this replaces only the remote image operations.
     if(body.action==='admin_request_image_otp'){
      const id=randomUUID();state.mail='456321';imageChallenges.set(id,card.id);
      result={ok:true,challenge_id:id};
     }
     if(body.action==='admin_commit_image'&&body.image_reviewed===true&&imageChallenges.get(body.challenge_id)===card.id&&body.code==='456321'){
      const data=Buffer.from(body.webp_base64,'base64');
      if(data.length>204800)throw Error('Uncompressed fixture image');
      webpDimensions(data);imageChallenges.delete(body.challenge_id);
      card.image=body.webp_base64;card.image_object_key='g16-customer-transfer/'+card.id+'/'+randomUUID().replaceAll('-','')+'.webp';
      card.image_ready=true;
      if(card===state.active)state.active=null;
      result={ok:true};
     }
    }
    res.writeHead(result.ok?200:404,{'Cache-Control':'no-store','Content-Type':'application/json'});
    res.end(JSON.stringify(result));return;
   }
   if(pathname==='/security-mail'){
    res.writeHead(200,{'Cache-Control':'no-store','Content-Type':'text/plain'});res.end(state.mail);return;
   }
   if(pathname==='/fixture-logo.svg'){
    res.writeHead(200,{'Content-Type':'image/svg+xml'});
    res.end('<svg xmlns="http://www.w3.org/2000/svg" width="130" height="32"><text x="4" y="24">KINTO TEST</text></svg>');return;
   }
   if(assets.has(pathname)){
    res.writeHead(200,{'Content-Type':pathname.endsWith('.css')?'text/css':'application/javascript'});
    res.end(await readFile(new URL('../..'+pathname,import.meta.url)));return;
   }
   const role=pathname==='/admin'?'admin':'customer';
   const html=await readFile(new URL('./preview.html',import.meta.url),'utf8');
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
   res.end(html.replaceAll('__ROLE__',role).replaceAll('__TOKEN__',pathname==='/guest'?'':role==='admin'?admin:customer));
  }catch{res.writeHead(503);res.end()}
 });
 await new Promise(resolve=>server.listen(port,'127.0.0.1',resolve));
 origin='http://127.0.0.1:'+server.address().port;
 handle=createDestinationHandler({origins:[origin],stop:'false',approve:'true',client:()=>sb,
  otpKey:'preview-test-key',mail:async code=>{state.mail=code;return true}});
 return {origin,server,state};
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const {origin}=await startPreview(Number(process.argv[2]||4176));
 process.stdout.write('Customer preview: '+origin+'/customer\nAdmin preview: '+origin+'/admin\n');
}
