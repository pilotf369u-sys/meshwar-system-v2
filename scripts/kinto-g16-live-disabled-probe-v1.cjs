#!/usr/bin/env node
/* KINTO G16 production DISABLED-ONLY smoke probe.
 * Exactly one unauthenticated GET to each of THREE new G16 employee functions.
 * No credentials, customer data, database queries, POSTs, retries or writes.
 * This script must NOT turn the feature on or exercise active business flows.
 */
'use strict';
const assert=require('node:assert/strict');
const base='https://hsmmbloouskqdnptiiad.supabase.co/functions/v1/';
const functions=[
 'kinto-g16-employee-manual-cards-read-v1',
 'kinto-g16-employee-order-context-read-v1',
 'kinto-g16-employee-instructions-read-v1'
];
(async()=>{
 let failed=false;
 for(const slug of functions){
  try{
   const response=await fetch(base+slug,{
    method:'GET',
    redirect:'error',
    signal:AbortSignal.timeout(12000),
    headers:{'Accept':'application/json'}
   });
   const data=await response.json();
   assert.equal(response.status,503,'expected a disabled HTTP 503');
   assert.equal(data?.ok,false,'expected ok=false');
   assert.equal(data?.error,'FEATURE_DISABLED','expected fail-closed feature guard');
   console.log('PASS',slug,'HTTP 503 FEATURE_DISABLED');
  }catch(error){
   failed=true;
   console.error('FAIL',slug,String(error?.message||error));
  }
 }
 if(failed)process.exitCode=1;
})();
