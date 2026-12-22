// Account menu request only. Completion requires separate verified admin processing.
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
      if (options.readSession()?.token !== session.token) return { state: 'login_required' };
      const result = await client.rpc('kinto_ios_request_account_deletion_v1', {
        p_session_token: session.token
      });
      if (options.readSession()?.token !== session.token) return { state: 'login_required' };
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
    explanation.textContent = 'يمكنك طلب حذف حسابك وبياناته. نراجع طلبك خلال ٧ أيام. قد يتأخر إتمام الحذف حتى تسليم الطلبات أو إلغائها واستكمال التسويات. عند الحذف تنتهي نقاطك ومكافآتك وقسائمك غير المستخدمة ونبلغك عبر رقم هاتفك المسجّل عند اكتمال الحذف. الحذف نهائي ولا يمكن التراجع عنه. قد نحتفظ ببيانات محددة عندما يلزم ذلك قانوناً.';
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
      if (result.state === 'pending') {
        status.textContent = 'تم استلام طلب حذف الحساب رقم ' + result.requestId + '، ولم يُحذف الحساب بعد. سنبلغك عند اكتمال الحذف.';
        return;
      }
      else if (result.state === 'login_required') status.textContent = 'سجّل الدخول إلى حسابك أولاً لطلب الحذف.';
      else status.textContent = 'تعذّر إرسال الطلب. تحقق من الاتصال وحاول مرة أخرى.';
      button.disabled = false;
    });
    section.append(title, explanation, button, status);
    container.append(section);
  }
  function bindAccountMenu(fixture = false) {
    const allowed = () => location.origin === 'https://shopkinto.com' &&
      location.pathname === '/dashboard.html' &&
      ![...new URLSearchParams(location.search).keys()].some(k => /^(viewedby|customerid)$/i.test(k)) &&
      !(typeof staffCustomerReadOnlyV151 !== 'undefined' && staffCustomerReadOnlyV151);
    if (!allowed()) return;
    const readSession = () => root.KintoCustomerSessionV150?.read?.();
    function open(container) {
      const token = readSession()?.token;
      mountCustomer({document, container,
        readSession: () => allowed() && readSession()?.token === token ? readSession() : null,
        getClient: () => root.ensureCustomerPortalSupabase(),
        confirm: text => root.confirm(text)
      });
    }
    if (fixture) { open(document.querySelector('.dashboard-header')); return; }
    document.addEventListener('click', event => {
      if (!event.isTrusted || !allowed() ||
          !event.target.closest?.('a[href="account-deletion.html"]')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (document.querySelector('#kintoDeletionDialog')) return;
      const dialog = document.createElement('dialog');
      dialog.id = 'kintoDeletionDialog';
      dialog.dir = 'rtl';
      dialog.setAttribute('aria-label','حذف الحساب');
      dialog.style.cssText = 'margin:auto;padding:20px;width:min(90vw,390px);max-height:85vh;overflow:auto;border:1px solid #e9bd59;border-radius:18px;background:#09392f;color:white;line-height:1.7';
      const close = document.createElement('button');
      close.type = 'button';
      close.textContent = 'إغلاق';
      close.addEventListener('click', () => dialog.close());
      dialog.addEventListener('close', () => dialog.remove(), {once:true});
      dialog.append(close);
      open(dialog);
      for (const b of dialog.querySelectorAll('button')) {
        b.style.cssText = 'min-height:44px;padding:8px 16px;border-radius:12px;margin:8px 0;color:white;background:' +
          (b === close ? '#31554e' : '#a62439');
      }
      document.body.append(dialog);
      dialog.showModal();
    }, true);
  }
  root.KintoDeletionCandidate = Object.freeze({ submit, mountCustomer, bindAccountMenu });
})(typeof window === 'undefined' ? globalThis : window);
