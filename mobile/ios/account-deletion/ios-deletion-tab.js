// Candidate only: administrative request tab. No automatic deletion or polling.
(function (global) {
  'use strict';
  function start() {
    const customers = document.getElementById('customers');
    if (!customers || !global.KintoDeletionAdminCandidate || customers.querySelector('[data-deletion-tab]')) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('data-deletion-tab', '');
    button.textContent = 'طلبات حذف الحساب ';
    const count = document.createElement('span');
    count.setAttribute('aria-label', 'عدد الطلبات غير المعالجة');
    count.textContent = '—';
    button.append(count);
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    const panel = document.createElement('div');
    panel.hidden = true;
    const readAdminSession = () => global.KintoAdminSessionV147?.read?.();
    const getClient = () => global.ensureCustomerSupabase();
    global.KintoDeletionAdminCandidate.mount({document, container: panel, readAdminSession, getClient, onQueueChange: refreshCount});
    async function refreshCount() {
      try {
        if (!readAdminSession()?.token) throw Error('SESSION_REQUIRED');
        const client = await getClient();
        const response = await client.rpc('kinto_ios_admin_deletion_queue_v1', {p_admin_session_token: readAdminSession().token});
        const n = response.data?.pending_count;
        if (response.error || response.data?.ok !== true || !Number.isSafeInteger(n) || n < 0) throw Error('COUNT_UNAVAILABLE');
        count.textContent = String(n);
        status.textContent = '';
      } catch (_) {
        count.textContent = '—';
        status.textContent = 'تعذر جلب عدد طلبات الحذف. حاول تحديث الصفحة.';
      }
    }
    button.addEventListener('click', async () => {
      panel.hidden = !panel.hidden;
      if (!panel.hidden) {
        await refreshCount();
        const refresh = panel.querySelector('[data-deletion-admin] button');
        if (refresh) refresh.click();
      }
    });
    customers.insertBefore(button, customers.children[1] || null);
    customers.insertBefore(status, button.nextSibling);
    customers.insertBefore(panel, status.nextSibling);
    // Refresh when the admin enters customer management, not continuously.
    document.querySelectorAll('[data-admin-section="customers"]').forEach(link => link.addEventListener('click', refreshCount));
    refreshCount();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once: true});
  else start();
})(window);
