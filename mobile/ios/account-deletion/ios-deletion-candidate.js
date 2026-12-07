// Candidate only. The caller supplies the existing KINTO session and RPC client.
// Do not enable until the server queue and the complete deletion process are verified.
(function (root) {
  'use strict';
  async function submit(options) {
    if (!options || !options.confirmed) return { state: 'cancelled' };
    const session = options.readSession();
    if (!session || typeof session.token !== 'string' || !session.token.trim()) {
      return { state: 'login_required' };
    }
    try {
      const client = await options.getClient();
      const result = await client.rpc('kinto_ios_request_account_deletion_v1', {
        p_session_token: session.token
      });
      if (result.error || result.data?.ok !== true || result.data?.status !== 'pending' ||
          !result.data?.request_id || !result.data?.requested_at) return { state: 'failed' };
      return { state: 'pending', requestId: String(result.data.request_id), requestedAt: result.data.requested_at };
    } catch (_) {
      return { state: 'failed' };
    }
  }
  root.KintoDeletionCandidate = Object.freeze({ submit });
})(typeof window === 'undefined' ? globalThis : window);
