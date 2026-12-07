const { test } = require('node:test');
const assert = require('node:assert/strict');
require('./ios-deletion-admin.js');
const { loadQueue } = globalThis.KintoDeletionAdminCandidate;
test('no administrator session means no request', async () => {
  let calls = 0;
  const r = await loadQueue({ readAdminSession: () => null, getClient: async () => { calls++; } });
  assert.equal(r.state, 'login_required'); assert.equal(calls, 0);
});
test('only a valid response exposes the authorized pending queue', async () => {
  let params;
  const r = await loadQueue({ readAdminSession: () => ({ token: 'admin-test' }), getClient: async () => ({
    rpc: async (name, args) => { params = { name, args }; return { data: { ok: true, items: [{ request_id: 1 }] } }; }
  }) });
  assert.equal(r.state, 'loaded'); assert.equal(r.items.length, 1);
  assert.deepEqual(params, { name: 'kinto_ios_admin_deletion_queue_v1', args: { p_admin_session_token: 'admin-test' } });
});
test('invalid response or connection failures are not an empty queue', async () => {
  for (const getClient of [async () => { throw Error('offline'); }, async () => ({ rpc: async () => ({ data: { ok: true } }) })]) {
    const r = await loadQueue({ readAdminSession: () => ({ token: 'admin-test' }), getClient });
    assert.equal(r.state, 'failed');
  }
});
