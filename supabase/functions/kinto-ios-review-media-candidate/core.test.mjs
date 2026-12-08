import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from './core.mjs';

const path = 'reviews/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee.webp';
const token = 'synthetic-admin-session-token';
const envs = { KINTO_REVIEW_MEDIA_ENABLED: 'true', KINTO_REVIEW_MEDIA_VERSIONING_VERIFIED_OFF: 'true',
  SUPABASE_URL: 'https://fixture.invalid', SUPABASE_ANON_KEY: 'public', SUPABASE_SERVICE_ROLE_KEY: 'secret' };
const request = (body = { session_token: token, request_id: 1 }, origin = 'https://shopkinto.com') =>
  new Request('https://fixture.invalid', { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
function fixture(settings = {}) {
  const calls = [];
  const createClient = (_, key) => ({
    rpc: async (name) => {
      calls.push([key, name]);
      if (name === 'admin_session_identity_v147') return settings.identity || { data: { ok: true }, error: null };
      if (name === 'kinto_ios_admin_review_media_manifest_v1') return settings.manifest || { data: { ok: true, bucket: 'product-review-images', paths: [path] }, error: null };
      if (name === 'kinto_ios_finalize_review_media_v1') return settings.finalized || { data: { ok: true, account_deleted: false }, error: null };
      throw Error('unexpected rpc');
    },
    storage: { from: name => ({ remove: async paths => {
      calls.push([key, name, paths]);
      return settings.removed || { data: [{ name: path }], error: null };
    } }) }
  });
  return { calls, createClient };
}
test('disabled, wrong origin and caller-supplied paths cannot reach storage', async () => {
  let f = fixture(), handle = createHandler({ env: k => ({ ...envs, KINTO_REVIEW_MEDIA_ENABLED: 'false' })[k], createClient: f.createClient });
  assert.equal((await handle(request())).status, 503);
  handle = createHandler({ env: k => envs[k], createClient: f.createClient });
  assert.equal((await handle(request(undefined, 'https://other.invalid'))).status, 403);
  assert.equal((await handle(request({ session_token: token, request_id: 1, paths: [path] }))).status, 400);
  assert.equal((await handle(request({ session_token: 'x'.repeat(5000), request_id: 1 }))).status, 413);
  assert.equal(f.calls.length, 0);
});
test('only verified administrator and server manifest can trigger storage and finalize', async () => {
  const f = fixture(); const response = await createHandler({ env: k => envs[k], createClient: f.createClient })(request());
  assert.deepEqual(await response.json(), { ok: true, state: 'reviews_removed', account_deleted: false });
  assert.deepEqual(f.calls.map(x => x[0]), ['public', 'public', 'secret', 'secret']);
  assert.equal(f.calls[2][1], 'product-review-images');
});
test('invalid admin, manifest and incomplete storage receipt never finalize', async () => {
  for (const settings of [
    { identity: { data: { ok: false } } },
    { manifest: { data: { ok: true, bucket: 'other', paths: [path] } } },
    { manifest: { data: { ok: true, bucket: 'product-review-images', paths: ['../bad'] } } },
    { removed: { data: [], error: null } },
    { removed: { error: new Error('offline') } }
  ]) {
    const f = fixture(settings); const response = await createHandler({ env: k => envs[k], createClient: f.createClient })(request());
    assert.notEqual(response.status, 200);
    assert.equal(f.calls.some(c => c[1] === 'kinto_ios_finalize_review_media_v1'), false);
  }
});
test('finalization failure never claims success or account deletion', async () => {
  const f = fixture({ finalized: { data: { ok: false }, error: null } });
  const response = await createHandler({ env: k => envs[k], createClient: f.createClient })(request());
  assert.equal(response.status, 409); assert.equal((await response.json()).error, 'REVIEW_FINALIZATION_UNCERTAIN');
});
