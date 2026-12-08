import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { createHandler } from './core.mjs';
const args = ['-X','-qAt','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-U','postgres','-d','kinto_deletion_test','-c'];
const pg = sql => execFileSync('psql',[...args,sql],{encoding:'utf8'}).trim();
assert.equal(pg('select current_database()'),'kinto_deletion_test');
const path = 'reviews/66666666-6666-4666-8666-666666666666/11111111-1111-4111-8111-111111111111.webp';
const token = 'synthetic-admin-session-token';
const requestId = Number(JSON.parse(pg("select public.kinto_ios_request_account_deletion_v1('session-d')")).request_id);
const vars = { KINTO_REVIEW_MEDIA_ENABLED:'true', KINTO_REVIEW_MEDIA_VERSIONING_VERIFIED_OFF:'true',
  SUPABASE_URL:'https://fixture.invalid', SUPABASE_ANON_KEY:'public', SUPABASE_SERVICE_ROLE_KEY:'secret' };
let calls = [], fail = true;
const createClient = (_, key) => ({
  rpc: async (name, params) => {
    calls.push([key,name]); assert.equal(params.p_session_token || params.p_admin_session_token,token);
    if (name === 'admin_session_identity_v147') return { data:{ok:true}, error:null };
    assert.equal(params.p_request_id,requestId);
    if (name === 'kinto_ios_admin_review_media_manifest_v1') {
      assert.equal(key,'public');
      return { data: JSON.parse(pg(`set role anon; select public.kinto_ios_admin_review_media_manifest_v1('${token}',${requestId})`)), error:null };
    }
    if (name === 'kinto_ios_finalize_review_media_v1') {
      assert.equal(key,'secret');
      return { data: JSON.parse(pg(`set role service_role; select public.kinto_ios_finalize_review_media_v1('${token}',${requestId})`)), error:null };
    }
    throw Error('unexpected rpc');
  },
  storage:{from: bucket => ({ remove: async paths => {
    assert.equal(key,'secret'); assert.equal(bucket,'product-review-images'); assert.deepEqual(paths,[path]);
    if (fail) throw Error('synthetic Storage outage');
    // This table is a disposable mock; production deletion uses the Storage API.
    pg("delete from storage.objects where bucket_id='product-review-images' and name='reviews/66666666-6666-4666-8666-666666666666/11111111-1111-4111-8111-111111111111.webp'");
    return {data:[{name:path}],error:null};
  }})}
});
const handler=createHandler({env:k=>vars[k],createClient});
const req=()=>new Request('https://fixture.invalid',{method:'POST',headers:{origin:'https://shopkinto.com'},body:JSON.stringify({session_token:token,request_id:requestId})});
let response=await handler(req());
assert.equal(response.status,503);
assert.equal(pg("select count(*) from public.product_reviews where customer_id='44444444-4444-4444-8444-444444444444'"),'1');
fail=false; calls=[];
response=await handler(req());
assert.equal(response.status,200);
assert.deepEqual(await response.json(),{ok:true,state:'reviews_removed',account_deleted:false});
assert.deepEqual(calls.map(x=>x[0]),['public','public','secret']);
assert.equal(pg("select count(*) from public.product_reviews where customer_id='44444444-4444-4444-8444-444444444444'"),'0');
assert.equal(pg("select count(*) from public.customers where id='44444444-4444-4444-8444-444444444444'"),'1');
console.log('PASS: adapter, PostgreSQL and mocked Storage; no account deletion.');
