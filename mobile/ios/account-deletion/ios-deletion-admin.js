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
  async function noticeAction({ readAdminSession, getClient, action, requestId, confirmed }) {
    try {
      const token = readAdminSession()?.token;
      if (typeof token !== 'string' || !token.trim()) return { state: 'login_required' };
      const names = { prepare: 'kinto_ios_prepare_deletion_notice_v1', verify: 'kinto_ios_verify_deletion_notice_v1', ack: 'kinto_ios_ack_deletion_notice_v1', list: 'kinto_ios_pending_deletion_notices_v1' };
      if (!Object.prototype.hasOwnProperty.call(names, action)) return { state: 'failed' };
      if ((action === 'verify' || action === 'ack') && confirmed !== true) return { state: 'cancelled' };
      const params = { p_admin_session_token: token };
      if (action !== 'list') {
        if (!Number.isSafeInteger(requestId) || requestId < 1) return { state: 'failed' };
        params.p_request_id = requestId;
      }
      if (action === 'verify') params.p_confirmed = confirmed === true;
      if (action === 'ack') params.p_sent = confirmed === true;
      const client = await getClient();
      const response = await client.rpc(names[action], params);
      if (response.error || response.data?.ok !== true) return { state: 'failed' };
      if (action === 'list' && !Array.isArray(response.data.items)) return { state: 'failed' };
      return { state: 'loaded', data: response.data };
    } catch (_) { return { state: 'failed' }; }
  }
  function mount({ document, container, readAdminSession, getClient, onQueueChange }) {
    if (!container || container.querySelector('[data-deletion-admin]')) return;
    const panel = document.createElement('section');
    panel.setAttribute('data-deletion-admin', '');
    const title = document.createElement('h3'); title.textContent = 'طلبات حذف الحساب';
    const refresh = document.createElement('button'); refresh.type = 'button'; refresh.textContent = 'عرض الطلبات';
    const status = document.createElement('p'); status.setAttribute('role', 'status');
    const list = document.createElement('ul');
    const noticesRefresh = document.createElement('button'); noticesRefresh.type = 'button'; noticesRefresh.textContent = 'عرض تبليغات الحذف';
    const noticesStatus = document.createElement('p'); noticesStatus.setAttribute('role', 'status');
    const notices = document.createElement('ul');
    noticesRefresh.addEventListener('click', async () => {
      if (noticesRefresh.disabled) return;
      noticesRefresh.disabled = true; noticesStatus.textContent = 'جاري التحميل...';
      const result = await noticeAction({ readAdminSession, getClient, action: 'list' });
      notices.replaceChildren();
      if (result.state !== 'loaded') noticesStatus.textContent = 'تعذر تحميل التبليغات.';
      else {
        noticesStatus.textContent = result.data.items.length ? 'أرسل التبليغ ثم أكد الإرسال يدوياً.' : 'لا توجد تبليغات جاهزة.';
        for (const item of result.data.items) {
          const row = document.createElement('li');
          const id = Number(item.request_id), phone = String(item.contact_phone ?? '');
          const label = document.createElement('span'); label.textContent = 'الطلب: ' + String(item.request_id ?? '') + ' — هاتف العميل: ' + phone;
          row.append(label);
          const digits = phone.replace(/[^0-9]/g, '');
          if (/^[1-9][0-9]{6,14}$/.test(digits)) {
            const link = document.createElement('a');
            link.href = 'https://wa.me/' + digits + '?text=' + encodeURIComponent('مرحباً، اكتملت معالجة طلب حذف حسابك وبياناتك وفق سياسة الخصوصية. فريق KINTO');
            link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = 'فتح واتساب للتبليغ'; row.append(link);
          }
          const sent = document.createElement('button'); sent.type = 'button'; sent.textContent = 'تأكيد إرسال التبليغ';
          sent.addEventListener('click', async () => {
            if (sent.disabled || !root.confirm('هل أرسلت التبليغ للعميل فعلاً؟')) return;
            sent.disabled = true;
            const ack = await noticeAction({ readAdminSession, getClient, action: 'ack', requestId: id, confirmed: true });
            noticesStatus.textContent = ack.state === 'loaded' ? 'تم تسجيل تأكيد الإرسال.' : 'تعذر تسجيل التأكيد؛ حاول مجدداً.';
            if (ack.state === 'loaded' && typeof onQueueChange === 'function') await onQueueChange();
            sent.disabled = false;
          });
          row.append(sent); notices.append(row);
        }
      }
      noticesRefresh.disabled = false;
    });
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
                '، نسخ بيانات ضمن الطلبات: ' + num('order_customer_snapshots') +
                '، طلبات محلية تطابق الهاتف وتحتاج تحققاً: ' + num('local_orders_phone_matches') +
                '، سجلات دفع: ' + num('payments') + '، حجوزات دفع: ' + num('payment_holds') +
                '، تصاريح دفع: ' + num('payment_finalize_permits') + '، إيصالات: ' + num('order_receipts') +
                '، سلال: ' + num('local_carts') + '، قوائم مفضلة: ' + num('favorite_lists') +
                '، عناصر مفضلة: ' + num('favorite_items') + '، قراءات إشعارات: ' + num('notification_reads') +
                '، محاولات تغيير كلمة المرور: ' + num('password_change_attempts') +
                '. تطابق الهاتف لا يثبت ملكية الطلب. هذا فحص أولي غير شامل، وتلزم مراجعة بقية البيانات قبل تأكيد الحذف.';
            }
            review.disabled = false;
          });
          const prepare = document.createElement('button'); prepare.type = 'button'; prepare.textContent = 'تجهيز التبليغ';
          prepare.addEventListener('click', async () => {
            if (prepare.disabled) return;
            prepare.disabled = true;
            const r = await noticeAction({ readAdminSession, getClient, action: 'prepare', requestId: Number(item.request_id) });
            resultText.textContent = r.state === 'loaded' ? 'تم تجهيز وسيلة التبليغ؛ لم يُحذف الحساب بعد.' : 'تعذر تجهيز التبليغ.';
            prepare.disabled = false;
          });
          const verify = document.createElement('button'); verify.type = 'button'; verify.textContent = 'مراجعة اكتمال الحذف';
          verify.addEventListener('click', async () => {
            if (verify.disabled || !root.confirm('هل تحققت من حذف الحساب والبيانات المرتبطة ومراجعة أي بيانات واجبة الاحتفاظ؟')) return;
            verify.disabled = true;
            const r = await noticeAction({ readAdminSession, getClient, action: 'verify', requestId: Number(item.request_id), confirmed: true });
            resultText.textContent = r.state === 'loaded' ? 'التبليغ جاهز؛ افتح قائمة تبليغات الحذف لإرساله.' : 'لا يمكن تأكيد الحذف؛ تحقق من البيانات والحساب أولاً.';
            verify.disabled = false;
          });
          row.append(review, resultText, prepare, verify);
          list.append(row);
        }
      }
      refresh.disabled = false;
    });
    panel.append(title, refresh, status, list, noticesRefresh, noticesStatus, notices); container.append(panel);
  }
  root.KintoDeletionAdminCandidate = Object.freeze({ loadQueue, assess, noticeAction, mount });
})(typeof window === 'undefined' ? globalThis : window);
