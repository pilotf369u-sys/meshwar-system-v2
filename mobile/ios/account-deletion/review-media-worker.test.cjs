'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { removeReviewMedia } = require('./review-media-worker.cjs');
const path = 'reviews/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee.webp';
const defaults = { enabled: true, versioningDisabled: true, requestId: 1, adminToken: 'test-admin' };

test('disabled or unverified versioning cannot call database or storage', async () => {
  let calls = 0;
  const callbacks = { getManifest: async () => { calls++; }, storage: { from: () => { calls++; } } };
  assert.equal((await removeReviewMedia({ ...defaults, ...callbacks, enabled: false })).state, 'disabled');
  assert.equal((await removeReviewMedia({ ...defaults, ...callbacks, versioningDisabled: false })).state, 'disabled');
  assert.equal(calls, 0);
});
test('only server-generated recognized paths reach the fixed bucket and finalizer', async () => {
  let request;
  const result = await removeReviewMedia({ ...defaults,
    getManifest: async (token, id) => { assert.equal(token, 'test-admin'); assert.equal(id, 1); return { ok: true, bucket: 'product-review-images', paths: [path] }; },
    storage: { from: bucket => { assert.equal(bucket, 'product-review-images'); return { remove: async paths => { request = paths; return { data: [{ name: path }], error: null }; } }; } },
    finalize: async (token, id) => { assert.equal(token, 'test-admin'); assert.equal(id, 1); return { ok: true, account_deleted: false }; }
  });
  assert.deepEqual(request, [path]);
  assert.equal(result.state, 'reviews_removed');
  assert.equal(result.accountDeleted, false);
});
test('partial storage receipts or finalization failure never report reviews removed', async () => {
  let finalizations = 0;
  const getManifest = async () => ({ ok: true, bucket: 'product-review-images', paths: [path] });
  const finalize = async () => { finalizations++; return { ok: false }; };
  let storage = { from: () => ({ remove: async () => ({ data: [], error: null }) }) };
  assert.equal((await removeReviewMedia({ ...defaults, getManifest, storage, finalize })).state, 'verification_required');
  assert.equal(finalizations, 0);
  storage = { from: () => ({ remove: async () => ({ data: [{ name: path }], error: null }) }) };
  assert.equal((await removeReviewMedia({ ...defaults, getManifest, storage, finalize })).state, 'verification_required');
  assert.equal(finalizations, 1);
});
test('bad paths, bad manifests, failed authorization and network errors never report completion', async () => {
  let calls = 0;
  const storage = { from: () => { calls++; return { remove: async () => { throw Error('offline'); } }; } };
  for (const manifest of [
    { ok: false }, { ok: true, bucket: 'other', paths: [path] },
    { ok: true, bucket: 'product-review-images', paths: ['../other/file.webp'] },
    { ok: true, bucket: 'product-review-images', paths: [path, path] }
  ]) assert.equal((await removeReviewMedia({ ...defaults, getManifest: async () => manifest, storage })).state, 'blocked');
  assert.equal(calls, 0);
  assert.equal((await removeReviewMedia({ ...defaults, getManifest: async () => { throw Error('unauthorized'); }, storage })).state, 'failed');
  assert.equal((await removeReviewMedia({ ...defaults, getManifest: async () => ({ ok: true, bucket: 'product-review-images', paths: [path] }), storage })).state, 'uncertain');
});
