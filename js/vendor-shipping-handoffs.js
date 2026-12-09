(() => {
  'use strict';

  const panelId = 'vendorTab-handoffs';
  const buttonId = 'vendorTabBtn-handoffs';
  const money = new Intl.NumberFormat('en', {maximumFractionDigits: 4});
  const date = new Intl.DateTimeFormat('ar-IQ', {dateStyle: 'medium', timeStyle: 'short'});
  const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
  const byId = id => document.getElementById(id);
  const formatDate = value => value ? date.format(new Date(value)) : '—';
  const amountText = ({amount, currency}) => `${money.format(amount)} ${currency}`;
  const shippingText = item => item.shipping.map(amountText).join(' + ') ||
    amountText({amount: 0, currency: item.goods.currency});
  const documentStyles = `
    .handoff-header{padding-block:12px;border-bottom:1px solid #b8a573;margin-bottom:14px}
    .handoff-identities{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}
    .handoff-identity{display:flex;align-items:center;gap:10px;min-width:0}
    .handoff-identity img{display:block;max-width:95px;max-height:48px;object-fit:contain;background:#fff;padding:3px;border:1px solid #e5dfd0;border-radius:6px}
    .handoff-identity strong,.handoff-contact,.handoff-address{display:block}
    .handoff-contact,.handoff-address{margin-top:3px;font-size:.88em;overflow-wrap:anywhere}
    .handoff-header h2{margin:12px 0 4px}
    .handoff-header p{margin:0;font-size:.9em}
    .handoff-lines{table-layout:fixed}
    .handoff-lines th,.handoff-lines td{overflow-wrap:anywhere}
    .handoff-lines .handoff-address-cell{text-align:start}
    .handoff-order-check{position:relative;padding-inline:12px;text-align:center}
    .handoff-order-check span{position:absolute;left:0;top:50%;transform:translateY(-50%);width:9px;height:9px;box-sizing:border-box;border:1px solid #3d7b84}
    .handoff-table td.handoff-multiple-parcels{
      background:#e3f3f1;color:#163d38;font-weight:700;
      print-color-adjust:exact;-webkit-print-color-adjust:exact
    }
    .handoff-print-footer{break-inside:avoid}
    .handoff-share-dialog{width:min(420px,calc(100% - 24px));padding:16px;background:#102f28;color:#fff0ca;border:1px solid #b8a573;border-radius:12px}
    .handoff-share-dialog::backdrop{background:#0008}
    .handoff-share-dialog textarea{width:100%;resize:vertical;margin:10px 0;background:#fff;color:#162821;padding:8px}
    .handoff-totals .handoff-goods-total{
      background:#f4db92;color:#20251d;font-size:1.16em;font-weight:900;
      print-color-adjust:exact;-webkit-print-color-adjust:exact
    }
    .handoff-totals td.handoff-goods-total{font-size:1.25em}
  `;
  const runtime = () => window.MeshwarVendorRuntime;
  const session = () => window.MeshwarVendorV94?.session();
  const messages = {
    HANDOFF_REVIEW_UPDATED: 'تغيّرت بيانات أحد الطلبات. احفظ المسودة مجددًا وراجع الكشف قبل الاعتماد.',
    HANDOFF_DRAFT_CHANGED: 'تغيّر الكشف في جلسة أخرى. حدّث القائمة وافتحه مجددًا.',
    HANDOFF_ORDER_ALREADY_ASSIGNED: 'أُضيف أحد الطلبات إلى كشف آخر. حدّث القائمة.',
    HANDOFF_ORDER_NOT_READY: 'لم يعد أحد الطلبات جاهزًا أو تغيّرت شركته. راجع الطلبات المختارة.',
    HANDOFF_SELECTION_INVALID: 'اختر من طلب واحد إلى 200 طلب لشركة واحدة.'
  };

  let panel, busy = false, storeToken, view = 'ready', company = '', search = '';
  let data = {ready: [], batches: []}, selected = new Set(), draft = null, pendingId = null;
  let badgeKey = '', badgeGeneration = 0;

  async function rpc(action, args = {}) {
    const token = session()?.token;
    if (!token) throw new Error('سجّل الدخول مجددًا لعرض كشوف الشحن.');
    const endpoint = ['get', 'save', 'confirm'].includes(action)
      ? 'vendor_shipping_handoff_document_v2' : 'vendor_shipping_handoff_v1';
    const {data: result, error} = await runtime().sb.rpc(endpoint, {
      p_session_token: token, p_action: action, ...args
    });
    if (error) {
      console.warn('Vendor handoff request failed', error);
      throw new Error(messages[error.message] || 'تعذّر إكمال العملية. حدّث القائمة وحاول مجددًا.');
    }
    if (session()?.token !== token) throw new Error('تغيّرت جلسة المتجر. أعد فتح التبويب.');
    return result;
  }

  function totals(items) {
    const groups = new Map();
    function add({currency, amount}, field) {
      const row = groups.get(currency) || {currency, goods: 0, shipping: 0};
      row[field] += Number(amount);
      groups.set(currency, row);
    }
    for (const item of items) {
      add(item.goods, 'goods');
      item.shipping.forEach(entry => add(entry, 'shipping'));
    }
    return [...groups.values()];
  }

  function orderTable(items, editable = false, contacts = null, printable = false) {
    const widths = [editable && 5, 4, 11, 9, 9, 9, 8, editable ? 21 : 26, 4, 10, 10];
    const rows = items.map((item, index) => {
      const contact = contacts?.[item.order_id] || {};
      return `<tr>
        ${editable ? `<td><input type="checkbox" data-order="${esc(item.order_id)}" aria-label="تحديد الطلب ${esc(item.order_code)}" ${selected.has(item.order_id) ? 'checked' : ''}></td>` : ''}
        ${contacts ? `<td>${index + 1}</td>` : ''}
        <td dir="ltr">${printable ? `<div class="handoff-order-check"><span aria-hidden="true"></span>${esc(item.order_code)}</div>` : esc(item.order_code)}</td><td>${esc(item.recipient)}</td>
        ${contacts ? `<td dir="ltr">${esc(contact.phone || '—')}</td>
          <td dir="ltr">${esc(contact.secondary_phone !== contact.phone ? contact.secondary_phone || '—' : '—')}</td>` : ''}
        <td>${esc(item.location)}</td>
        ${contacts ? `<td class="handoff-address-cell">${esc(contact.address || '—')}</td>` : ''}
        <td${Number(item.parcels) > 1 ? ' class="handoff-multiple-parcels"' : ''}>${item.parcels}</td><td dir="ltr">${esc(amountText(item.goods))}</td>
        <td dir="ltr">${esc(shippingText(item))}</td>
      </tr>`;
    }).join('');
    const columns = contacts ? `<colgroup>${widths.filter(Boolean).map(width => `<col style="width:${width}%">`).join('')}</colgroup>` : '';
    return `<div class="handoff-table"><table class="${contacts ? 'handoff-lines' : ''}">${columns}<thead><tr>
      ${editable ? '<th scope="col">تحديد</th>' : ''}${contacts ? '<th scope="col">ت</th>' : ''}
      <th scope="col">رقم الطلب</th><th scope="col">اسم المستلم</th>${contacts ? '<th scope="col">الهاتف</th><th scope="col">الهاتف الاحتياطي</th>' : ''}
      <th scope="col">المحافظة / المدينة</th>${contacts ? '<th scope="col">العنوان</th>' : ''}
      <th scope="col">الطرود</th><th scope="col">مبلغ الطلب المستحق</th><th scope="col">مبلغ الشحن المستحق</th>
      </tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  function summary(items) {
    return `<p>الطلبات <strong>${items.length}</strong> · الطرود <strong>${items.reduce((sum, item) => sum + Number(item.parcels), 0)}</strong></p>
      <div class="handoff-table handoff-totals"><table><thead><tr><th>العملة</th><th class="handoff-goods-total">إجمالي الطلبات</th><th>إجمالي الشحن</th><th>إجمالي التحصيل</th></tr></thead>
      <tbody>${totals(items).map(row => `<tr><td>${esc(row.currency)}</td><td class="handoff-goods-total">${money.format(row.goods)}</td><td>${money.format(row.shipping)}</td><td>${money.format(row.goods + row.shipping)}</td></tr>`).join('')}</tbody></table></div>`;
  }

  function logo(value, alt) {
    if (!value) return '';
    try {
      const url = new URL(value, window.location.href);
      if (url.protocol === 'https:' || url.protocol === 'http:') {
        return `<img src="${esc(url.href)}" alt="${esc(alt)}" referrerpolicy="no-referrer">`;
      }
    } catch { /* Invalid logo URLs leave the identity text visible. */ }
    return '';
  }

  function documentHeader(batch) {
    const identity = batch.document?.identity || {};
    const store = identity.store_name;
    return `<header class="handoff-header">
      <div class="handoff-identities">
        <div class="handoff-identity">${logo(identity.platform_logo_url, 'شعار KINTO')}<strong>KINTO</strong></div>
        ${store ? `<div class="handoff-identity">${logo(identity.store_logo_url, 'شعار ' + store)}
          <div><strong>${esc(store)}</strong>${identity.store_phone ? `<span class="handoff-contact">هاتف المتجر <bdi dir="ltr">${esc(identity.store_phone)}</bdi></span>` : ''}</div></div>` : ''}
      </div>
      <h2>كشف تسليم ${esc(batch.number)} ${batch.confirmed_at ? '' : '· مسودة'}</h2>
      <p>${esc(batch.company_name)} · ${formatDate(batch.confirmed_at || batch.created_at)}</p>
    </header>`;
  }

  function documentBody(batch, printable = false) {
    const signature = printable ? '<p class="handoff-signature">اسم مندوب الشركة ____________________　 التوقيع ____________________</p>' : '';
    return documentHeader(batch) + orderTable(batch.items, false, batch.document?.contacts || {}, printable) +
      `<div class="handoff-print-footer">${summary(batch.items)}${signature}</div>`;
  }

  async function printBatch(batch) {
    const output = window.open('', '_blank');
    if (!output) throw new Error('اسمح بفتح نافذة الطباعة ثم حاول مجددًا.');
    output.opener = null;
    output.document.open();
    output.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>كشف تسليم ${esc(batch.number)}</title>
      <style>${documentStyles}
        @page{size:A4 landscape;margin:9mm}body{font:12px Arial,sans-serif;color:#162821;margin:0}
        table{width:100%;border-collapse:collapse;margin:9px 0}th,td{border:1px solid #a0aaa7;padding:4px 5px;text-align:center}
        th{background:#e9efed}tr{break-inside:avoid}thead{display:table-header-group}.handoff-signature{margin-top:16px}</style></head>
      <body>${documentBody(batch, true)}</body></html>`);
    output.document.close();
    const images = [...output.document.images];
    if (images.length) {
      let timeout;
      await Promise.race([
        Promise.allSettled(images.map(image => image.decode())),
        new Promise(resolve => { timeout = setTimeout(resolve, 3000); })
      ]);
      clearTimeout(timeout);
    }
    if (!output.closed) {
      output.focus();
      output.print();
    }
  }

  function shareText(batch, title) {
    const identity = batch.document?.identity || {};
    const header = [title, batch.company_name, formatDate(batch.confirmed_at || batch.created_at),
      identity.store_name, identity.store_phone && `هاتف المتجر: ${identity.store_phone}`].filter(Boolean).join(' · ');
    const rows = batch.items.map((item, index) => {
      const contact = batch.document?.contacts?.[item.order_id] || {};
      const destination = [item.location, contact.address].filter(Boolean).join(' — ');
      const phones = [contact.phone, contact.secondary_phone !== contact.phone && contact.secondary_phone].filter(Boolean).join(' / ');
      return [`${index + 1}. ${item.order_code} — ${item.recipient}`, phones, destination,
        `الطرود: ${item.parcels} | الطلب: ${amountText(item.goods)} | الشحن: ${shippingText(item)}`].filter(Boolean).join('\n');
    });
    const totalText = totals(batch.items).map(({currency, goods, shipping}) =>
      `${currency} — الطلبات: ${money.format(goods)} | الشحن: ${money.format(shipping)} | التحصيل: ${money.format(goods + shipping)}`);
    const parcels = batch.items.reduce((sum, item) => sum + Number(item.parcels), 0);
    return [header, ...rows, `عدد الطلبات: ${batch.items.length} | الطرود: ${parcels}`, ...totalText].join('\n\n');
  }

  async function shareBatch(batch) {
    const title = `كشف تسليم ${batch.number}${batch.confirmed_at ? '' : ' · مسودة'}`;
    const text = shareText(batch, title);
    if (navigator.share) {
      try {
        await navigator.share({title, text});
        return;
      } catch (error) {
        if (error.name === 'AbortError') return;
      }
    }
    const dialog = document.createElement('dialog');
    dialog.className = 'handoff-share-dialog';
    dialog.dir = 'rtl';
    dialog.setAttribute('aria-label', 'مشاركة الكشف');
    dialog.innerHTML = '<form method="dialog"><strong>مشاركة الكشف</strong><textarea rows="7" readonly aria-label="نص الكشف"></textarea><div class="handoff-actions"><button type="button" data-copy-share>نسخ الكشف</button><button>إغلاق</button></div><p role="status"></p></form>';
    const field = dialog.querySelector('textarea');
    field.value = text;
    dialog.querySelector('[data-copy-share]').onclick = async () => {
      try {
        await navigator.clipboard.writeText(text);
        dialog.close();
        panel.querySelector('[role="status"]').textContent = 'تم نسخ الكشف.';
      } catch {
        field.focus();
        field.select();
        dialog.querySelector('[role="status"]').textContent = 'النص محدد الآن ويمكن نسخه يدويًا.';
      }
    };
    dialog.addEventListener('close', () => dialog.remove(), {once: true});
    panel.append(dialog);
    dialog.showModal();
  }

  const action = (name, label, attributes = '') => `<button type="button" data-action="${name}" ${attributes}>${label}</button>`;
  function renderReady() {
    const companies = new Map(data.ready.map(item => [item.company_id, item.company_name]));
    return `<label>شركة الشحن <select data-filter="company"><option value="">اختر الشركة</option>
      ${[...companies].map(([id, name]) => `<option value="${esc(id)}" ${id === company ? 'selected' : ''}>${esc(name)}</option>`).join('')}</select></label>
      ${company ? orderTable(data.ready.filter(item => item.company_id === company), true) : '<p>اختر شركة لعرض طلباتها الجاهزة للتسليم.</p>'}
      ${action('create', 'إنشاء مسودة', 'data-selection-action')}`;
  }

  function renderList() {
    const confirmed = view === 'confirmed';
    const needle = search.trim().toLowerCase();
    const batches = data.batches.filter(batch => Boolean(batch.confirmed_at) === confirmed)
      .filter(batch => !needle || `${batch.number} ${batch.company_name} ${batch.confirmed_at || batch.created_at} ${formatDate(batch.confirmed_at || batch.created_at)}`.toLowerCase().includes(needle));
    return batches.map(batch => `<p class="handoff-list-line">${action('open', `كشف ${esc(batch.number)}`, `data-id="${esc(batch.id)}"`)}
      <span>${esc(batch.company_name)}</span><time>${formatDate(batch.confirmed_at || batch.created_at)}</time></p>`).join('') || '<p>لا توجد كشوف مطابقة.</p>';
  }

  function renderDraft() {
    if (draft.confirmed_at) return documentBody(draft) + `<div class="handoff-actions">${action('print', 'طباعة / PDF')}${action('share', 'مشاركة الكشف')}</div>`;
    const available = [...draft.items, ...data.ready.filter(item => item.company_id === draft.company_id)];
    return `${documentHeader(draft)}
      ${orderTable(available, true, draft.document?.contacts || {})}${summary(available.filter(item => selected.has(item.order_id)))}
      <div class="handoff-actions">${action('save', 'حفظ المسودة', 'data-selection-action')}${action('confirm', 'اعتماد التسليم', 'data-saved-action')}
      ${action('print', 'طباعة / PDF', 'data-saved-action')}${action('share', 'مشاركة الكشف', 'data-saved-action')}${action('delete', 'حذف المسودة')}</div>`;
  }

  function render() {
    panel.querySelectorAll('[data-view]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.view === view)));
    panel.querySelector('[data-search]').hidden = Boolean(draft) || view === 'ready';
    const body = panel.querySelector('[data-content]');
    body.innerHTML = draft ? renderDraft() : view === 'ready' ? renderReady() : renderList();
    syncButtons();
  }

  function syncButtons() {
    const dirty = draft && (selected.size !== draft.items.length || draft.items.some(item => !selected.has(item.order_id)));
    panel.querySelectorAll('button').forEach(button => {
      button.disabled = busy || (button.hasAttribute('data-selection-action') && !selected.size) ||
        (button.hasAttribute('data-saved-action') && Boolean(dirty));
    });
  }

  async function refresh() {
    const token = session()?.token;
    if (storeToken !== token) {
      storeToken = token;
      draft = null;
      pendingId = null;
      selected.clear();
      company = '';
      search = '';
      view = 'ready';
      panel.querySelector('[data-search]').value = '';
      data = {ready: [], batches: []};
      render();
    }
    data = await rpc('list');
    if (!data.ready.some(item => item.company_id === company)) {
      company = '';
      if (!draft) selected.clear();
    }
  }

  function showBatch(batch) {
    draft = batch;
    selected = new Set(batch.items.map(item => item.order_id));
    view = batch.confirmed_at ? 'confirmed' : 'drafts';
  }

  async function operate(work) {
    if (busy) return;
    busy = true;
    syncButtons();
    const status = panel.querySelector('[role="status"]');
    status.textContent = 'جاري التحديث…';
    try {
      await work();
      status.textContent = '';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      busy = false;
      render();
      badgeKey = '';
      updateBadges();
    }
  }

  async function openBatch(id) {
    activate();
    await operate(async () => {
      await refresh();
      showBatch(await rpc('get', {p_id: id}));
    });
  }

  function handleClick(event) {
    const button = event.target.closest('button[data-action],button[data-view]');
    if (!button || busy) return;
    if (button.dataset.view) {
      draft = null;
      selected.clear();
      pendingId = null;
      view = button.dataset.view;
      void operate(refresh);
      return;
    }
    const {action: name, id} = button.dataset;
    if (name === 'open') return void openBatch(id);
    if (name === 'print') {
      void printBatch(draft).catch(error => { panel.querySelector('[role="status"]').textContent = error.message; });
      return;
    }
    if (name === 'share') return void shareBatch(draft).catch(error => { panel.querySelector('[role="status"]').textContent = error.message; });
    if (name === 'confirm' && !window.confirm('هل استلمت شركة الشحن هذه الطرود؟')) return;
    if (name === 'delete' && !window.confirm('حذف المسودة وإعادة طلباتها إلى قائمة التسليم؟')) return;
    void operate(async () => {
      if (name === 'create' || name === 'save') {
        pendingId ||= crypto.randomUUID();
        showBatch(await rpc('save', {
          p_id: draft?.id || pendingId, p_company: draft?.company_id || company,
          p_orders: [...selected], p_revision: draft?.revision ?? null
        }));
        pendingId = null;
      } else if (name === 'confirm') {
        showBatch(await rpc('confirm', {p_id: draft.id, p_revision: draft.revision}));
      } else if (name === 'delete') {
        await rpc('delete', {p_id: draft.id, p_revision: draft.revision});
        draft = null;
        selected.clear();
      }
      await refresh();
    });
  }

  async function updateBadges() {
    const body = byId('ordersBody');
    const token = session()?.token;
    if (!body || !token) return;
    const rows = [...body.querySelectorAll('tr[data-vendor-order-id]')];
    const ids = [...new Set(rows.map(row => row.dataset.vendorOrderId)
      .filter(id => /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)))];
    const key = JSON.stringify([token, ids]);
    if (badgeKey === key && rows.every(row => row.hasAttribute('data-handoff-checked'))) return;
    if (!ids.length) return;
    const generation = ++badgeGeneration;
    try {
      const badges = await rpc('badges', {p_orders: ids});
      if (generation !== badgeGeneration) return;
      badgeKey = key;
      for (const row of rows) {
        row.setAttribute('data-handoff-checked', '');
        row.querySelector('.vendor-handoff-badge')?.remove();
        const match = badges[row.dataset.vendorOrderId];
        const cell = row.querySelector('td[data-label="رقم الطلب"]');
        if (!match || !cell) continue;
        const badge = document.createElement('button');
        badge.type = 'button';
        badge.className = 'vendor-handoff-badge';
        badge.textContent = `${match.confirmed_at ? 'سُلّم للشركة' : 'ضمن مسودة'} · كشف ${match.number}`;
        badge.onclick = () => void openBatch(match.id);
        cell.append(badge);
      }
    } catch { /* A shipment badge cannot block the orders table. */ }
  }

  function activate() {
    document.querySelectorAll('.vendor-tab-panel,.vendor-main-tab').forEach(node => node.classList.remove('active'));
    panel.classList.add('active');
    byId(buttonId).classList.add('active');
  }

  function install() {
    const shipping = byId('vendorTabBtn-shipping');
    const main = document.querySelector('#dashboardView main');
    if (panel || !shipping || !main || !runtime() || !window.MeshwarVendorV94) return;

    const button = document.createElement('button');
    button.id = buttonId;
    button.type = 'button';
    button.className = 'vendor-main-tab';
    button.textContent = '📋 تسليم الشحنات';
    shipping.after(button);
    button.onclick = () => window.setVendorTab('handoffs');

    panel = document.createElement('section');
    panel.id = panelId;
    panel.className = 'vendor-tab-panel';
    panel.innerHTML = `<div class="glass rounded-3xl p-4 md:p-6">
      <h2 class="text-xl font-black">تسليم الشحنات</h2>
      <nav class="handoff-actions" aria-label="كشوف التسليم">
        <button type="button" data-view="ready">جاهزة للتسليم</button><button type="button" data-view="drafts">المسودات</button>
        <button type="button" data-view="confirmed">الكشوف المعتمدة</button>${action('refresh', 'تحديث')}
      </nav>
      <input type="search" data-search aria-label="البحث في الكشوف" placeholder="رقم الكشف أو الشركة أو التاريخ" hidden>
      <p role="status" aria-live="polite"></p>
      <div data-content></div>
    </div>`;
    main.append(panel);

    const style = document.createElement('style');
    style.textContent = `${documentStyles}
      #vendorTab-handoffs .handoff-actions{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0}
      #vendorTab-handoffs button,.vendor-handoff-badge{border:1px solid rgba(229,185,63,.42);border-radius:8px;padding:5px 9px;font-size:12px}
      #vendorTab-handoffs button[aria-pressed=true]{background:#dcb54d;color:#112d25}
      #vendorTab-handoffs button:disabled{opacity:.45}
      #vendorTab-handoffs select,#vendorTab-handoffs input[type=search]{background:#172131;color:#f7ebca;border:1px solid #54716a;border-radius:8px;padding:6px 8px}
      #vendorTab-handoffs .handoff-table{overflow:auto;margin:10px 0}
      #vendorTab-handoffs table{width:100%;border-collapse:collapse;font-size:13px}
      #vendorTab-handoffs th,#vendorTab-handoffs td{padding:8px;text-align:center;border-bottom:1px solid rgba(255,255,255,.12)}
      #vendorTab-handoffs th{min-width:95px}
      #vendorTab-handoffs .handoff-lines{min-width:650px}
      #vendorTab-handoffs .handoff-lines th{min-width:0}
      #vendorTab-handoffs .handoff-list-line{display:flex;gap:12px;align-items:center;margin:8px 0}
      .vendor-handoff-badge{display:block;margin:4px auto 0;padding:2px 5px;font-size:10px}
    `;
    document.head.append(style);

    const setTab = window.setVendorTab.bind(window);
    window.setVendorTab = tab => {
      if (tab !== 'handoffs') {
        panel.classList.remove('active');
        button.classList.remove('active');
        return setTab(tab);
      }
      activate();
      if (storeToken !== session()?.token || !draft) void operate(refresh);
    };
    panel.addEventListener('click', handleClick);
    panel.addEventListener('change', event => {
      const input = event.target;
      if (input.dataset.filter === 'company') {
        company = input.value;
        selected.clear();
        pendingId = null;
        render();
      } else if (input.dataset.order) {
        if (input.checked) selected.add(input.dataset.order);
        else selected.delete(input.dataset.order);
        if (draft) {
          render();
          panel.querySelector(`[data-order="${CSS.escape(input.dataset.order)}"]`)?.focus();
        } else syncButtons();
      }
    });
    panel.querySelector('[data-search]').addEventListener('input', event => {
      search = event.target.value;
      panel.querySelector('[data-content]').innerHTML = renderList();
      syncButtons();
    });

    const body = byId('ordersBody');
    if (body) new MutationObserver(() => void updateBadges()).observe(body, {childList:true});
    void updateBadges();
    render();
    window.dispatchEvent(new CustomEvent('meshwar:vendor-handoffs-ready'));
  }

  window.addEventListener('meshwar:vendor-shipping-ready', install);
  window.addEventListener('meshwar:vendor-segment-adapter-ready', install);
  install();
})();
