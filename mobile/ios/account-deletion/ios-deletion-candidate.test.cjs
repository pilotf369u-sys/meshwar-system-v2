const assert = require('node:assert/strict');
const { test } = require('node:test');
require('./ios-deletion-candidate.js');
const { submit } = globalThis.KintoDeletionCandidate;
const session = () => ({ token: 'test-session' });

test('cancel and missing session never send an RPC', async () => {
  let calls = 0;
  const getClient = async () => { calls++; throw Error('unexpected'); };
  assert.equal((await submit({ confirmed: false, readSession: session, getClient })).state, 'cancelled');
  assert.equal((await submit({ confirmed: true, readSession: () => null, getClient })).state, 'login_required');
  assert.equal(calls, 0);
});
test('only a confirmed server receipt is reported as pending', async () => {
  let calls = 0;
  const getClient = async () => ({ rpc: async (name, payload) => {
    calls++;
    assert.equal(name, 'kinto_ios_request_account_deletion_v1');
    assert.deepEqual(payload, { p_session_token: 'test-session' });
    return { data: { ok: true, status: 'pending', request_id: 12, requested_at: '2026-01-01T00:00:00Z' }, error: null };
  }});
  const result = await submit({ confirmed: true, readSession: session, getClient });
  assert.equal(result.state, 'pending');
  assert.equal(result.requestId, '12');
  assert.equal(calls, 1);
});
test('network and malformed responses do not claim a received request', async () => {
  for (const getClient of [
    async () => { throw Error('offline'); },
    async () => ({ rpc: async () => ({ error: Error('server') }) }),
    async () => ({ rpc: async () => ({ data: { ok: true, status: 'pending' } }) }),
    async () => ({ rpc: async () => ({ data: { ok: true, status: 'completed', request_id: 1, requested_at: 'x' } }) })
  ]) assert.equal((await submit({ confirmed: true, readSession: session, getClient })).state, 'failed');
});
