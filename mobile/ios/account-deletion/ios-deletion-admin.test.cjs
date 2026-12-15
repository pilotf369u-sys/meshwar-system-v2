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

test('admin interface renders the customer identity as text', async () => {
  class Element {
    constructor() { this.children = []; this.attrs = {}; this.textContent = ''; this.disabled = false; }
    setAttribute(k, v) { this.attrs[k] = v; }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this.children = nodes; }
    addEventListener(_, fn) { this.click = fn; }
    querySelector() { return null; }
  }
  const document = { createElement: () => new Element() }, container = new Element();
  globalThis.KintoDeletionAdminCandidate.mount({
    document, container, readAdminSession: () => ({ token: 'admin-test' }),
    getClient: async () => ({ rpc: async () => ({ data: { ok: true, items: [{
      request_id: 1, customer_name: '<img src=x onerror=alert(1)>',
      customer_phone: '1001', customer_code: 'C1', customer_id: 'test', requested_at: '2026-01-01'
    }] } }) })
  });
  const [, refresh, status, list] = container.children[0].children;
  await refresh.click();
  assert.match(status.textContent, /بحاجة إلى مراجعة/);
  assert.match(list.children[0].textContent, /<img src=x onerror=alert\(1\)>/);
  assert.equal(list.children[0].children.length, 4);
});

test('dependency assessment requires admin and never treats unverified inventory as complete', async () => {
  const { assess } = globalThis.KintoDeletionAdminCandidate;
  let calls = 0;
  let result = await assess({ readAdminSession: () => null, getClient: async () => { calls++; }, requestId: 1 });
  assert.equal(result.state, 'login_required'); assert.equal(calls, 0);
  const getClient = async () => ({ rpc: async (name, args) => {
    calls++; assert.equal(name, 'kinto_ios_deletion_assess_v1'); assert.equal(args.p_request_id, 2);
    return { data: { ok: true, complete_inventory: false, counts: { orders: 1 } } };
  } });
  result = await assess({ readAdminSession: () => ({ token: 'admin' }), getClient, requestId: 2 });
  assert.equal(result.state, 'loaded'); assert.equal(result.counts.orders, 1);
});

test('notification actions require an admin session and explicit sent acknowledgement', async () => {
 const { noticeAction } = globalThis.KintoDeletionAdminCandidate;
 let calls = [];
 const readAdminSession = () => ({ token: 'test-admin' });
 const getClient = async () => ({ rpc: async (name, args) => { calls.push({ name, args }); return { data: { ok: true, state: 'sent' } }; } });
 let result = await noticeAction({ readAdminSession: () => null, getClient, action: 'ack', requestId: 1, confirmed: true });
 assert.equal(result.state, 'login_required'); assert.equal(calls.length, 0);
 result = await noticeAction({ readAdminSession, getClient, action: 'ack', requestId: 1, confirmed: false });
 assert.equal(result.state, 'cancelled'); assert.equal(calls.length, 0);
 result = await noticeAction({ readAdminSession, getClient, action: 'ack', requestId: 1, confirmed: true });
 assert.equal(calls[0].name, 'kinto_ios_ack_deletion_notice_v1');
 assert.equal(calls[0].args.p_sent, true);
 result = await noticeAction({ readAdminSession, getClient, action: 'arbitrary', requestId: 1, confirmed: true });
 assert.equal(result.state, 'failed'); assert.equal(calls.length, 1);
});

test('prepared notification needs a deliberate admin acknowledgement', async () => {
 class Element {
  constructor(){this.children=[];this.attrs={};this.textContent='';this.disabled=false;}
  setAttribute(k,v){this.attrs[k]=v;}
  append(...x){this.children.push(...x);}
  replaceChildren(...x){this.children=x;}
  querySelector(){return null;}
  addEventListener(_,fn){this.click=fn;}
 }
 const document={createElement:()=>new Element()},container=new Element(),calls=[];
 const getClient=async()=>({rpc:async(name,args)=>{
  calls.push({name,args});
  if(name==='kinto_ios_pending_deletion_notices_v1') return {data:{ok:true,items:[{request_id:3,contact_phone:'905551234567'}]}};
  if(name==='kinto_ios_ack_deletion_notice_v1') return {data:{ok:true,state:'sent'}};
  throw Error('unexpected');
 }});
 let countRefreshes=0;
 const oldConfirm=globalThis.confirm;
 try {
  globalThis.KintoDeletionAdminCandidate.mount({document,container,readAdminSession:()=>({token:'admin'}),getClient,onQueueChange:()=>{countRefreshes++}});
  const [, , , , refreshNotices, noticeStatus, list]=container.children[0].children;
  await refreshNotices.click(); const row=list.children[0];
  assert.match(row.children[1].href,/^https:\/\/wa[.]me\/905551234567/);
  globalThis.confirm=()=>false; await row.children[2].click();
  assert.equal(calls.length,1); assert.equal(countRefreshes,0);
  globalThis.confirm=()=>true; await row.children[2].click();
  assert.equal(calls.length,2); assert.equal(calls[1].args.p_sent,true); assert.equal(countRefreshes,1);
  assert.match(noticeStatus.textContent,/تأكيد الإرسال/);
 } finally { globalThis.confirm=oldConfirm; }
});
