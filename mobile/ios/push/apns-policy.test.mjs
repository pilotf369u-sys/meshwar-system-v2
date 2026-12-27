import {test} from "node:test";
import assert from "node:assert/strict";
import {makePayload,endpoint,responseAction} from "./apns-policy.mjs";
test("role categories preserve native customer routing",()=>{
  for(const [role,sections] of Object.entries({customer:["admin","orders","prices","stores"],vendor:["orders","admin"],employee:["orders","messages"],admin:["orders","alerts"]}))
    for(const section of sections) {
      const p=makePayload({role,section,offers:true});
      assert.equal(p.role,role);assert.equal(p.section,section);assert.equal(p.aps.sound,"default");
    }
});
test("marketing opt-in and privacy",()=>{
  for(const section of ["prices","stores"])assert.equal(makePayload({role:"customer",section}),null);
  assert.equal(makePayload({role:"customer",section:"admin",promotional:true}),null);
  assert.ok(makePayload({role:"customer",section:"admin"}));
  const p=makePayload({role:"vendor",section:"orders",customerName:"PRIVATE",body:"PRIVATE",url:"PRIVATE",orderId:"PRIVATE"});
  assert.ok(!JSON.stringify(p).includes("PRIVATE"));
});
test("reject cross-role and arbitrary deep links",()=>{
  for(const [role,section] of [["vendor","prices"],["employee","stores"],["admin","https://example.com"],["constructor","name"]])assert.throws(()=>makePayload({role,section}));
});
test("APNs endpoints fixed and status classification",()=>{
  const token="ab".repeat(32);
  assert.equal(endpoint("production",token),"https://api.push.apple.com/3/device/"+token);
  assert.equal(endpoint("sandbox",token),"https://api.sandbox.push.apple.com/3/device/"+token);
  assert.throws(()=>endpoint("https://evil.com",token));
  assert.throws(()=>endpoint("production","../bad"));
  assert.equal(responseAction(200),"accepted");
  assert.equal(responseAction(410,"Unregistered"),"invalidate");
  assert.equal(responseAction(429),"retry-with-backoff");
  assert.equal(responseAction(403),"stop-configuration");
});
