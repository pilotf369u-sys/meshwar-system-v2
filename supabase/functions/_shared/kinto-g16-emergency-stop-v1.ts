// KINTO G16 emergency stop — intentionally standalone, no imports, no DB calls.
// Deploy this exact file to EACH of the three *new* kinto-g16-employee-* slugs
// with verify_jwt=false to disable them immediately. Never deploy over legacy G16.
// No customer/bank/order/payment access and no feature flags can override denial.
Deno.serve((_req: Request) => new Response(
  JSON.stringify({ok:false,error:'FEATURE_DISABLED',message:'G16 employee instructions temporarily unavailable'}),
  {status:503,headers:{
    'Content-Type':'application/json',
    'Cache-Control':'no-store',
    'Access-Control-Allow-Methods':'POST,OPTIONS',
    'Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info'
  }}
));
