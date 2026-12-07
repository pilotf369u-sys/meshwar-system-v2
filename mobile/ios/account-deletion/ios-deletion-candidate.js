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
  function mountCustomer(options) {
    const { container, document, readSession, getClient, confirm } = options;
    if (!container || container.querySelector('[data-kinto-delete-account]')) return;
    const section = document.createElement('section');
    section.setAttribute('data-kinto-delete-account', '');
    const title = document.createElement('h3');
    title.textContent = 'حذف الحساب';
    const explanation = document.createElement('p');
    explanation.textContent = 'يمكنك طلب حذف حسابك وبياناته. نهدف لمعالجة الطلب خلال 30 يوماً بعد التحقق، وسنبلغك عند اكتمال الحذف. قد نحتفظ ببيانات محددة عندما يلزم ذلك قانوناً.';
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'طلب حذف الحساب';
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    button.addEventListener('click', async () => {
      if (button.disabled) return;
      if (!confirm('هل تريد إرسال طلب حذف حسابك وبياناته؟')) return;
      button.disabled = true;
      status.textContent = 'جاري إرسال الطلب...';
      const result = await submit({ confirmed: true, readSession, getClient }).catch(() => ({ state: 'failed' }));
      if (result.state === 'pending') status.textContent = 'تم استلام طلب حذف الحساب، ولم يُحذف الحساب بعد. سنبلغك عند اكتمال الحذف.';
      else if (result.state === 'login_required') status.textContent = 'سجّل الدخول إلى حسابك أولاً لطلب الحذف.';
      else status.textContent = 'تعذّر إرسال الطلب. تحقق من الاتصال وحاول مرة أخرى.';
      button.disabled = false;
    });
    section.append(title, explanation, button, status);
    container.append(section);
  }
  root.KintoDeletionCandidate = Object.freeze({ submit, mountCustomer });
})(typeof window === 'undefined' ? globalThis : window);
