'use strict';
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const { removeReviewMedia } = require('./review-media-worker.cjs');
const args = ['-X','-qAt','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-U','postgres','-d','kinto_deletion_test','-c'];
const pg = sql => execFileSync('psql', [...args, sql], { encoding: 'utf8', env: { ...process.env, PGDATABASE: 'kinto_deletion_test' } }).trim();
const file = 'reviews/99999999-9999-4999-8999-999999999999/77777777-7777-4777-8777-777777777777.webp';
(async () => {
  assert.equal(pg('select current_database()'), 'kinto_deletion_test');
  const request = JSON.parse(pg("select public.kinto_ios_request_account_deletion_v1('session-c')"));
  const id = Number(request.request_id);
  assert.ok(Number.isSafeInteger(id));
  const getManifest = async (token, requestId) => {
    assert.equal(token, 'admin-session'); assert.equal(requestId, id);
    return JSON.parse(pg(`set role anon; select public.kinto_ios_admin_review_media_manifest_v1('admin-session', ${id})`));
  };
  const finalize = async (token, requestId) => {
    assert.equal(token, 'admin-session'); assert.equal(requestId, id);
    return JSON.parse(pg(`set role service_role; select public.kinto_ios_finalize_review_media_v1('admin-session', ${id})`));
  };
  const base = { enabled: true, versioningDisabled: true, requestId: id, adminToken: 'admin-session', getManifest, finalize };
  const failed = await removeReviewMedia({ ...base, storage: { from: () => ({ remove: async () => { throw Error('synthetic outage'); } }) } });
  assert.equal(failed.state, 'uncertain');
  assert.equal(pg("select count(*) from public.product_reviews where customer_id='33333333-3333-4333-8333-333333333333'"), '1');
  const storage = { from: bucket => {
    assert.equal(bucket, 'product-review-images');
    return { remove: async paths => {
      assert.deepEqual(paths, [file]);
      // This is a disposable mock table, not a Supabase Storage database.
      pg("delete from storage.objects where bucket_id='product-review-images' and name='reviews/99999999-9999-4999-8999-999999999999/77777777-7777-4777-8777-777777777777.webp'");
      return { data: [{ name: file }], error: null };
    } };
  } };
  const success = await removeReviewMedia({ ...base, storage });
  assert.equal(success.state, 'reviews_removed');
  assert.equal(success.accountDeleted, false);
  assert.equal(pg("select count(*) from public.product_reviews where customer_id='33333333-3333-4333-8333-333333333333'"), '0');
  assert.equal(pg("select count(*) from public.customers where id='33333333-3333-4333-8333-333333333333'"), '1');
  console.log('PASS: synthetic request -> authorized manifest -> mocked Storage API -> review cleanup; account remains.');
})().catch(error => { console.error(error); process.exitCode=1; });
