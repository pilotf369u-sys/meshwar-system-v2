// Candidate only; no live deployment is authorized by this file.
const bucket = 'product-review-images';
const pathPattern = /^reviews\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(?:jpg|png|webp)$/;

export function createHandler({ env, createClient }) {
  return async function handle(request) {
    const origin = request.headers.get('origin') || '';
    const headers = { 'Content-Type': 'application/json', 'Vary': 'Origin' };
    if (origin === 'https://shopkinto.com') {
      headers['Access-Control-Allow-Origin'] = origin;
      headers['Access-Control-Allow-Headers'] = 'authorization,apikey,content-type,x-client-info';
      headers['Access-Control-Allow-Methods'] = 'POST,OPTIONS';
    }
    const send = (status, body) => new Response(JSON.stringify(body), { status, headers });
    if (origin !== 'https://shopkinto.com') return send(403, { ok: false, error: 'DENIED' });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return send(405, { ok: false, error: 'METHOD' });
    if (env('KINTO_REVIEW_MEDIA_ENABLED') !== 'true' || env('KINTO_REVIEW_MEDIA_VERSIONING_VERIFIED_OFF') !== 'true') {
      return send(503, { ok: false, error: 'DISABLED' });
    }
    const url = env('SUPABASE_URL'), publicKey = env('SUPABASE_ANON_KEY'), serviceKey = env('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !publicKey || !serviceKey) return send(503, { ok: false, error: 'UNCONFIGURED' });
    let payload;
    try {
      const reader = request.body?.getReader();
      if (!reader) return send(400, { ok: false, error: 'INVALID_INPUT' });
      const chunks = []; let total = 0;
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > 4096) { await reader.cancel(); return send(413, { ok: false, error: 'TOO_LARGE' }); }
        chunks.push(value);
      }
      const bytes = new Uint8Array(total); let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
      payload = JSON.parse(new TextDecoder().decode(bytes));
    } catch (_) { return send(400, { ok: false, error: 'INVALID_INPUT' }); }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload) ||
        Object.keys(payload).some(k => !['session_token', 'request_id'].includes(k)) ||
        typeof payload.session_token !== 'string' || payload.session_token.length < 20 || payload.session_token.length > 512 ||
        !Number.isSafeInteger(payload.request_id) || payload.request_id < 1) return send(400, { ok: false, error: 'INVALID_INPUT' });
    try {
      const opts = { auth: { persistSession: false, autoRefreshToken: false } };
      const user = createClient(url, publicKey, opts);
      const identity = await user.rpc('admin_session_identity_v147', { p_session_token: payload.session_token });
      if (identity.error || identity.data?.ok !== true) return send(401, { ok: false, error: 'ADMIN_DENIED' });
      const manifest = await user.rpc('kinto_ios_admin_review_media_manifest_v1', {
        p_admin_session_token: payload.session_token, p_request_id: payload.request_id
      });
      const data = manifest.data;
      if (manifest.error || data?.ok !== true || data.bucket !== bucket || !Array.isArray(data.paths) ||
          data.paths.length > 100 || !data.paths.every(p => typeof p === 'string' && pathPattern.test(p)) ||
          new Set(data.paths).size !== data.paths.length) return send(409, { ok: false, error: 'MANIFEST_BLOCKED' });
      if (!data.paths.length) return send(200, { ok: true, state: 'no_files', account_deleted: false });
      const service = createClient(url, serviceKey, opts);
      const removed = await service.storage.from(bucket).remove(data.paths);
      if (removed.error || !Array.isArray(removed.data)) return send(503, { ok: false, error: 'STORAGE_UNCERTAIN' });
      const receipts = removed.data.map(row => row?.name);
      if (receipts.length !== data.paths.length || new Set(receipts).size !== data.paths.length ||
          !data.paths.every(p => receipts.includes(p))) return send(409, { ok: false, error: 'STORAGE_RECEIPT_UNCERTAIN' });
      const finalized = await service.rpc('kinto_ios_finalize_review_media_v1', {
        p_admin_session_token: payload.session_token, p_request_id: payload.request_id
      });
      if (finalized.error || finalized.data?.ok !== true || finalized.data?.account_deleted !== false) {
        return send(409, { ok: false, error: 'REVIEW_FINALIZATION_UNCERTAIN' });
      }
      return send(200, { ok: true, state: 'reviews_removed', account_deleted: false });
    } catch (_) { return send(503, { ok: false, error: 'RETRY_REVIEW' }); }
  };
}
