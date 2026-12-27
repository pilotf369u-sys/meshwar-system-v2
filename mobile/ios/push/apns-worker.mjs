import { makePayload, endpoint, responseAction } from "./apns-policy.mjs";
const enc=new TextEncoder();
const b64url=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");
export function makeSigner({keyId,teamId,privateKey},cryptoImpl=globalThis.crypto,clock=Date.now){
 if(!/^[A-Z0-9]{10}$/.test(keyId)||!/^[A-Z0-9]{10}$/.test(teamId)||typeof privateKey!=="string")throw Error("APNS_CONFIG");
 const m=privateKey.trim().match(/^-----BEGIN PRIVATE KEY-----\s+([A-Za-z0-9+/=\s]+)\s+-----END PRIVATE KEY-----$/);
 if(!m)throw Error("APNS_KEY_FORMAT");
 const raw=Uint8Array.from(atob(m[1].replace(/\s/g,"")),c=>c.charCodeAt(0));
 let cached="",issued=0, pending=null;
 return async()=>{
  const now=Math.floor(clock()/1000);
  if(cached&&now-issued<2400&&now>=issued)return cached;
  if(pending)return pending;
  pending=(async()=>{
   const k=await cryptoImpl.subtle.importKey("pkcs8",raw,{name:"ECDSA",namedCurve:"P-256"},false,["sign"]);
   const data=b64url(enc.encode(JSON.stringify({alg:"ES256",kid:keyId})))+"."+b64url(enc.encode(JSON.stringify({iss:teamId,iat:now})));
   const sig=await cryptoImpl.subtle.sign({name:"ECDSA",hash:"SHA-256"},k,enc.encode(data));
   if(sig.byteLength!==64)throw Error("APNS_SIGNATURE_FORMAT");
   cached=data+"."+b64url(sig);issued=now;return cached;
  })();
  try{return await pending}finally{pending=null}
 };
}
export async function deliver(job,{sign,fetchImpl=fetch,clock=Date.now}) {
 const payload=makePayload(job);
 if(!payload)return "inspect";
 const url=endpoint(job.environment,job.deviceToken);
 if(!/^[0-9a-f-]{36}$/i.test(job.id))throw Error("APNS_EVENT_ID");
 const res=await fetchImpl(url,{method:"POST",headers:{"authorization":"bearer "+await sign(),"apns-topic":"com.shopkinto.ios","apns-push-type":"alert","apns-priority":"10","apns-expiration":String(Math.floor(clock()/1000)+900),"apns-id":job.id,"apns-collapse-id":job.id,"content-type":"application/json"},body:JSON.stringify(payload),signal:AbortSignal.timeout(10000)});
 let reason="";if(res.status!==200){try{reason=(await res.json()).reason}catch{}}
 return responseAction(res.status,reason);
}
export async function runBatch({claim,finish,authorize,sign,fetchImpl=fetch}) {
 // Validate signing before taking a lease, avoiding loss when the key is missing.
 await sign();
 const jobs=await claim();
 if(!Array.isArray(jobs)||jobs.length>25)throw Error("PUSH_BATCH_INVALID");
 const stats={accepted:0,retry:0,other:0};
 for(const job of jobs){
  if(typeof authorize!=="function")throw Error("PUSH_AUTHORIZATION_REQUIRED");
  if(await authorize(job.id,job.lease)!==true){
   await finish(job.id,job.lease,"inspect");
   stats.other++;
   continue;
  }
  let result;
  try{result=await deliver(job,{sign,fetchImpl})}catch{result="retry-with-backoff"}
  if(!await finish(job.id,job.lease,result))throw Error("PUSH_LEASE_LOST");
  if(result==="accepted")stats.accepted++;
  else if(result==="retry-with-backoff")stats.retry++;
  else stats.other++;
  if(result==="stop-configuration")break;
 }
 return stats;
}
