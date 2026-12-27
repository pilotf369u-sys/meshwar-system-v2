// Deployment candidate only: bundle these three files together as an Edge Function.
// No cron or deployment in the review branch. Default OFF even if called.
import { makeSigner, runBatch } from "./apns-worker.mjs";
let signer: ReturnType<typeof makeSigner> | undefined;
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{"content-type":"application/json","cache-control":"no-store"}});
async function sameSecret(a:string,b:string){
 if(!a||!b||a.length>512||b.length<32)return false;
 const encode=new TextEncoder();
 const x=new Uint8Array(await crypto.subtle.digest("SHA-256",encode.encode(a)));
 const y=new Uint8Array(await crypto.subtle.digest("SHA-256",encode.encode(b)));
 let mismatch=0;for(let i=0;i<x.length;i++)mismatch|=x[i]^y[i];return mismatch===0;
}
Deno.serve(async req=>{
 if(req.method!=="POST")return json({error:"method"},405);
 if(!await sameSecret(req.headers.get("x-kinto-push-worker")||"",(Deno.env.get("KINTO_PUSH_WORKER_SECRET")||"").trim()))return json({error:"forbidden"},403);
 if(Deno.env.get("KINTO_APNS_ENABLED")!=="true")return json({enabled:false},503);
 try{
  const base=Deno.env.get("SUPABASE_URL")||"";
  const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
  if(!base||!service)throw Error("DB_CONFIG");
  signer??=makeSigner({keyId:Deno.env.get("KINTO_APNS_KEY_ID")||"",teamId:Deno.env.get("KINTO_APNS_TEAM_ID")||"",privateKey:Deno.env.get("KINTO_APNS_PRIVATE_KEY")||""});
  const rpc=async(name:string,body:Record<string,unknown>)=>{
   const r=await fetch(base+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:service,Authorization:"Bearer "+service,"content-type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
   if(!r.ok)throw Error("DB_RPC");return await r.json();
  };
  const stats=await runBatch({sign:signer,claim:()=>rpc("kinto_ios_claim_v3",{}),authorize:(id:string,lease:string)=>rpc("kinto_ios_authorize_v3",{p_id:id,p_lease:lease}),finish:(id:string,lease:string,result:string)=>rpc("kinto_ios_finish_v3",{p_id:id,p_lease:lease,p_result:result})});
  return json(stats);
 }catch{return json({error:"worker_unavailable"},503)}
});
