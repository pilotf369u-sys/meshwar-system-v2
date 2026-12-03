const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../supabase/functions/_shared/kinto-g16-emergency-stop-v1.ts'),'utf8');
test('emergency stop is standalone, no backend/production side effects',()=>{
 for(const forbidden of ['import ','SUPABASE_','createClient','fetch(','.rpc(','.from(','.insert(','.update(','.delete(','.upsert(','Deno.env.get'])
  assert.equal(source.includes(forbidden),false,forbidden);
});
test('emergency replacement rejects every HTTP method and does not need environment flags',async()=>{
 let handler,operations=0;
 const Deno={serve(fn){handler=fn}};
 new Function('Deno','Response',source.replace('(_req: Request)','(_req)'))(Deno,Response);
 for(const method of ['OPTIONS','GET','POST','PUT','DELETE']){
  const response=await handler(new Request('https://example.invalid',{method}));
  assert.equal(response.status,503,method);
  assert.equal(response.headers.get('Cache-Control'),'no-store');
  const body=await response.json();
  assert.equal(body.error,'FEATURE_DISABLED');
 }
 assert.equal(operations,0);
});
