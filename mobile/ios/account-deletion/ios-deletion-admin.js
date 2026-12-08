// Isolated candidate: mount only in the authorized KINTO admin page.
(function (root) {
  'use strict';
  async function loadQueue({ readAdminSession, getClient }) {
    try {
      const token = readAdminSession()?.token;
      if (typeof token !== 'string' || !token.trim()) return { state: 'login_required' };
      const client = await getClient();
      const response = await client.rpc('kinto_ios_admin_deletion_queue_v1', { p_admin_session_token: token });
      if (response.error || response.data?.ok !== true || !Array.isArray(response.data.items)) return { state: 'failed' };
      return { state: 'loaded', items: response.data.items };
    } catch (_) { return { state: 'failed' }; }
  }
  async function assess({ readAdminSession, getClient, requestId }) {
    try {
      const token = readAdminSession()?.token;
      if (typeof token !== 'string' || !token.trim()) return { state: 'login_required' };
      if (!Number.isSafeInteger(requestId) || requestId < 1) return { state: 'failed' };
      const client = await getClient();
      const result = await client.rpc('kinto_ios_deletion_assess_v1', { p_admin_session_token: token, p_request_id: requestId });
      if (result.error || result.data?.ok !== true || result.data?.complete_inventory !== false ||
          !result.data?.counts || typeof result.data.counts !== 'object') return { state: 'failed' };
      return { state: 'loaded', counts: result.data.counts };
    } catch (_) { return { state: 'failed' }; }
  }
  function mount({ document, container, readAdminSession, getClient }) {
    if (!container || container.querySelector('[data-deletion-admin]')) return;
    const panel = document.createElement('section');
    panel.setAttribute('data-deletion-admin', '');
    const title = document.createElement('h3'); title.textContent = 'طلبات حذف الحساب';
    const refresh = document.createElement('button'); refresh.type = 'button'; refresh.textContent = 'عرض الطلبات';
    const status = document.createElement('p'); status.setAttribute('role', 'status');
    const list = document.createElement('ul');
    refresh.addEventListener('click', async () => {
      if (refresh.disabled) return;
      refresh.disabled = true; status.textContent = 'جاري تحميل الطلبات...';
      const result = await loadQueue({ readAdminSession, getClient });
      list.replaceChildren();
      if (result.state === 'login_required') status.textContent = 'سجّل دخول الإدارة أولاً.';
      else if (result.state !== 'loaded') status.textContent = 'تعذّر تحميل الطلبات. حاول مجدداً.';
      else {
        status.textContent = result.items.length ? 'الطلبات المعروضة بحاجة إلى مراجعة وحذف فعلي.' : 'لا توجد طلبات مفتوحة.';
        for (const item of result.items) {
          const row = document.createElement('li');
          row.textContent = `الطلب: ${String(item.request_id ?? '')} — الاسم: ${String(item.customer_name ?? 'غير متاح')} — الهاتف: ${String(item.customer_phone ?? 'غير متاح')} — الرمز: ${String(item.customer_code ?? 'غير متاح')} — معرف العميل: ${String(item.customer_id ?? '')} — التاريخ: ${String(item.requested_at ?? '')}`;
          const review = document.createElement('button'); review.type = 'button'; review.textContent = 'فحص الارتباطات';
          const resultText = document.createElement('p'); resultText.setAttribute('role', 'status');
          review.addEventListener('click', async () => {
            if (review.disabled) return;
            review.disabled = true; resultText.textContent = 'جاري الفحص...';
            const result = await assess({ readAdminSession, getClient, requestId: Number(item.request_id) });
            if (result.state !== 'loaded') resultText.textContent = 'تعذّر الفحص. تأكد من الجلسة وحاول مجدداً.';
            else {
              const c = result.counts;
              const num = key => Number.isSafeInteger(c[key]) && c[key] >= 0 ? String(c[key]) : 'غير معروف';
              resultText.textContent = 'طلبات محلية: ' + num('orders') + '، طلبات عالمية: ' + num('world_orders') +
                '، محادثات: ' + num('messages') + '، مرفقات: ' + num('message_attachments') +
                '، تقييمات: ' + num('reviews') + '، معاملات حملات: ' + num('campaign_redemptions') +
                '. هذا فحص أولي؛ يتطلب مراجعة بقية البيانات قبل تأكيد الحذف.';
            }
            review.disabled = false;
          });
          row.append(review, resultText);
          list.append(row);
        }
      }
      refresh.disabled = false;
    });
    panel.append(title, refresh, status, list); container.append(panel);
  }
  root.KintoDeletionAdminCandidate = Object.freeze({ loadQueue, assess, mount });
})(typeof window === 'undefined' ? globalThis : window);
