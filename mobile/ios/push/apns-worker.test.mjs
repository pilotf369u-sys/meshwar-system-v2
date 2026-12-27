import {test} from "node:test";
import assert from "node:assert/strict";
import {webcrypto} from "node:crypto";
import {makeSigner,deliver,runBatch} from "./apns-worker.mjs";
const job={id:"5c1aa672-4a1f-41a8-9dfa-9e6a69b5c102",lease:"lease",role:"vendor",section:"orders",environment:"production",deviceToken:"ab".repeat(32),offers:false};
test("ES256 JWT uses test key and caches token",async()=>{
 const keys=await webcrypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign","verify"]);
 const pem="-----BEGIN PRIVATE KEY-----\n"+Buffer.from(await webcrypto.subtle.exportKey("pkcs8",keys.privateKey)).toString("base64")+"\n-----END PRIVATE KEY-----";
 const sign=makeSigner({keyId:"ABCDEFGHIJ",teamId:"1234567890",privateKey:pem},webcrypto,()=>1700000000000);
 const jwt=await sign(),[header,body,sig]=jwt.split(".");
 assert.equal(JSON.parse(Buffer.from(header,"base64url")).alg,"ES256");
 assert.equal(JSON.parse(Buffer.from(body,"base64url")).iss,"1234567890");
 assert.ok(await webcrypto.subtle.verify({name:"ECDSA",hash:"SHA-256"},keys.publicKey,Buffer.from(sig,"base64url"),Buffer.from(header+"."+body)));
 assert.equal(await sign(),jwt);
});
test("APNs request is private and routable",async()=>{
 const result=await deliver(job,{sign:async()=>"fake",fetchImpl:async(url,req)=>{
 assert.equal(url,"https://api.push.apple.com/3/device/"+job.deviceToken);
 assert.equal(req.headers["apns-topic"],"com.shopkinto.ios");
 assert.equal(req.headers["apns-push-type"],"alert");assert.equal(JSON.parse(req.body).aps.sound,"default");
 assert.equal(JSON.parse(req.body).role,"vendor");
 assert.ok(!req.body.includes(job.deviceToken));
 return new Response(null,{status:200});
 }});
 assert.equal(result,"accepted");
});
test("invalid token and retry get distinct outcomes",async()=>{
 assert.equal(await deliver(job,{sign:async()=>"fake",fetchImpl:async()=>new Response(JSON.stringify({reason:"Unregistered"}),{status:410})}),"invalidate");
 let result;
 const s=await runBatch({claim:async()=>[job],authorize:async()=>true,finish:async(id,lease,r)=>{result=r;return true},sign:async()=>"fake",fetchImpl:async()=>{throw Error("timeout")}});
 assert.equal(result,"retry-with-backoff");assert.equal(s.retry,1);
});
test("no claim on missing configuration",async()=>{
 let called=false;await assert.rejects(runBatch({claim:async()=>{called=true},sign:async()=>{throw Error("missing")}}));assert.equal(called,false);
});

test("revoked lease cannot contact APNs",async()=>{
 let contacted=false,finished;
 const s=await runBatch({claim:async()=>[job],authorize:async()=>false,finish:async(id,lease,r)=>{finished=r;return true},sign:async()=>"fake",fetchImpl:async()=>{contacted=true;throw Error("unexpected")}});
 assert.equal(contacted,false);assert.equal(finished,"inspect");assert.equal(s.other,1);
});
