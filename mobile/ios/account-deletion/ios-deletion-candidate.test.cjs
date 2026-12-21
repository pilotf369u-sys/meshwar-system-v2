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

test('customer interface confirms, reports failures and never says an account was deleted', async () => {
  class Element {
    constructor(tag) { this.tag = tag; this.children = []; this.attrs = {}; this.disabled = false; this.textContent = ''; }
    setAttribute(k, v) { this.attrs[k] = v; }
    append(...nodes) { this.children.push(...nodes); }
    addEventListener(_, fn) { this.click = fn; }
    querySelector() { return null; }
  }
  const document = { createElement: tag => new Element(tag) };
  const container = new Element('main');
  let allow = false, calls = 0, fail = true;
  KintoDeletionCandidate.mountCustomer({
    document, container, confirm: () => allow, readSession: session,
    getClient: async () => ({ rpc: async () => {
      calls++;
      if (fail) throw Error('offline');
      return { data: { ok: true, status: 'pending', request_id: 9, requested_at: '2026-01-01' } };
    } })
  });
  const [, , button, status] = container.children[0].children;
  await button.click();
  assert.equal(calls, 0);
  allow = true;
  await button.click();
  assert.match(status.textContent, /تعذّر إرسال/);
  fail = false;
  await button.click();
  assert.match(status.textContent, /لم يُحذف الحساب بعد/);
  assert.equal(button.disabled, true);
  await button.click();
  assert.equal(calls, 2);
});

test('session changes before client readiness prevent request submission', async () => {
  let current = 'original-session', calls = 0;
  const result = await submit({
    confirmed: true,
    readSession: () => current ? { token: current } : null,
    getClient: async () => {
      current = 'other-session';
      return { rpc: async () => { calls++; return {}; } };
    }
  });
  assert.equal(result.state, 'login_required');
  assert.equal(calls, 0);
});
test('session changes while request is in flight do not report receipt to another user', async () => {
  let current = 'original-session', calls = 0;
  const result = await submit({
    confirmed: true,
    readSession: () => current ? { token: current } : null,
    getClient: async () => ({ rpc: async () => {
      calls++;
      current = 'other-session';
      return { data: { ok: true, status: 'pending', request_id: 10, requested_at: '2026-01-01' } };
    } })
  });
  assert.equal(result.state, 'login_required');
  assert.equal(calls, 1);
});
