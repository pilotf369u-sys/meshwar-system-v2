(() => {
  'use strict';

  const runtime = () => window.MeshwarVendorRuntime;
  const session = () => window.MeshwarVendorV94?.session();
  const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
  const numbers = new Intl.NumberFormat('en', {maximumFractionDigits: 4});
  const date = new Intl.DateTimeFormat('ar-IQ', {dateStyle: 'medium', timeStyle: 'short'});
  const columns = [
    ['ت', 5], ['الباركود', 15], ['الصورة', 9], ['اسم المنتج', 23], ['الكمية', 9],
    ['سعر التكلفة', 13], ['سعر التاجر', 13], ['سعر المنصة', 13]
  ];
  const stockLabels = {out: 'نافد', low: 'منخفض', good: ''};
  const palette = {out: ['#fee2e2', '#8a2020'], low: ['#fef2c7', '#684b00']};
  const titles = {all: 'كشف جميع المنتجات', shortages: 'كشف النواقص', out: 'كشف المنتجات النافدة', low: 'كشف المنتجات منخفضة المخزون'};
  const pdfLibrary = new URL('js/vendor/jspdf-4.2.1.umd.min.js', location.href).href;
  let libraryPromise, activeDialog;

  const numeric = value => value == null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);
  const price = (value, currency) => value == null ? '—' : `${numbers.format(value)} ${currency}`;
  function imageUrl(value) {
    if (!value) return '';
    try {
      const url = new URL(value, location.href);
      return ['https:', 'http:'].includes(url.protocol) ? url.href : '';
    } catch { return ''; }
  }
  function currentStore(token, storeId) {
    return session()?.token === token && String(runtime()?.getStore()?.id) === storeId;
  }

  async function inventory(client, token, storeId) {
    const items = [];
    const pageSize = 200;
    for (let offset = 0; ; offset += pageSize) {
      const {data, error} = await client.rpc('kinto_vendor_products_read_session_v1', {p_session_token: token})
        .order('created_at', {ascending: false}).order('id').range(offset, offset + pageSize - 1);
      if (error) throw error;
      if (!currentStore(token, storeId)) throw new Error('تغيّرت جلسة المتجر.');
      if (!Array.isArray(data)) throw new Error('تعذّر قراءة قائمة المنتجات.');
      if (data.some(item => String(item.store_id) !== storeId)) throw new Error('تعذّر التحقق من متجر المنتجات.');
      items.push(...data);
      if (data.length < pageSize) return items;
    }
  }

  function matchInventoryOrder(items, current) {
    const positions = new Map(current.map((item, index) => [String(item.id), index]));
    return items.sort((a, b) =>
      (positions.get(String(a.id)) ?? current.length) - (positions.get(String(b.id)) ?? current.length));
  }

  function barcodePattern(value) {
    if (!value || value === '—' || !window.JsBarcode) return '';
    try {
      const output = {};
      window.JsBarcode(output, value, {format:'CODE128', displayValue:false});
      return (output.encodings || []).map(entry => entry.data).join('');
    } catch { return ''; }
  }

  function drawBarcode(ctx, pattern, x, y, width, height) {
    const module = width / (pattern.length + 20);
    ctx.fillStyle = '#fff';
    ctx.fillRect(x, y, width, height);
    ctx.fillStyle = '#000';
    for (let start = 0; start < pattern.length;) {
      let end = start + 1;
      while (end < pattern.length && pattern[end] === pattern[start]) end++;
      if (pattern[start] === '1') ctx.fillRect(x + (10 + start) * module, y, (end - start) * module, height);
      start = end;
    }
  }

  function barcodeImage(pattern) {
    if (!pattern) return '';
    const canvas = document.createElement('canvas');
    canvas.width = (pattern.length + 20) * 3;
    canvas.height = 54;
    drawBarcode(canvas.getContext('2d'), pattern, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  }

  function reportRows(items, store) {
    return items.map(item => {
      const count = Math.max(0, numeric(item.stock_quantity) ?? 0);
      const threshold = Math.max(0, numeric(item.low_stock_threshold) ?? 0);
      const currency = String(item.currency || 'USD').toUpperCase();
      const barcode = String(item.barcode || '').trim() || '—';
      const pattern = barcodePattern(barcode);
      return {
        name: String(item.product_name || '—'),
        barcode,
        pattern,
        barcodeImage: barcodeImage(pattern),
        image: imageUrl(item.image_url),
        count,
        state: count === 0 || item.is_out_of_stock ? 'out' : count <= threshold ? 'low' : 'good',
        cost: price(numeric(item.cost_price), currency),
        vendor: price(numeric(item.discount_price ?? item.base_price), currency),
        customer: price(window.MeshwarLocalPricing.storefrontPriceIqd(item, store), 'IQD')
      };
    });
  }

  function filterRows(rows, filter) {
    if (filter === 'all') return rows;
    if (filter === 'shortages') return [...rows.filter(row => row.state === 'out'), ...rows.filter(row => row.state === 'low')];
    return rows.filter(row => row.state === filter);
  }

  const rowText = (row, index) => [index + 1, row.barcode, '', row.name,
    [numbers.format(row.count), stockLabels[row.state]].filter(Boolean).join(' · '), row.cost, row.vendor, row.customer];
  function summary(rows) {
    return `المنتجات ${rows.length} · النافدة ${rows.filter(row => row.state === 'out').length} · المنخفضة ${rows.filter(row => row.state === 'low').length}`;
  }

  function reportMarkup(report) {
    const entries = report.rows.map((row, index) => {
      const cells = rowText(row, index);
      return `<tr>${cells.map((value, column) => {
        if (column === 1) return `<td dir="ltr">${row.barcodeImage ? `<img class="inventory-barcode" src="${row.barcodeImage}" alt="">` : ''}${esc(row.barcode)}</td>`;
        if (column === 2) return `<td>${row.image ? `<img src="${esc(row.image)}" alt="" referrerpolicy="no-referrer">` : '—'}</td>`;
        const status = column === 4 ? ` class="stock-${row.state}"` : '';
        const direction = [1, 5, 6, 7].includes(column) ? ' dir="ltr"' : '';
        return `<td${status}${direction}>${esc(value)}</td>`;
      }).join('')}</tr>`;
    }).join('');
    return `<section class="inventory-report" dir="rtl">
      <h2>${esc(titles[report.filter])}</h2>
      <p>${esc(report.store)} · ${esc(date.format(report.createdAt))}</p>
      <p class="inventory-totals">${esc(summary(report.rows))}</p>
      <div class="inventory-table"><table>
        <colgroup>${columns.map(([, width]) => `<col style="width:${width}%">`).join('')}</colgroup>
        <thead><tr>${columns.map(([label]) => `<th scope="col">${label}</th>`).join('')}</tr></thead>
        <tbody>${entries || '<tr><td colspan="8">لا توجد منتجات مطابقة.</td></tr>'}</tbody>
      </table></div></section>`;
  }

  const documentStyle = `
    .inventory-report{font:14px/1.4 Arial,sans-serif;color:#172d25;background:#fff}
    .inventory-report h2{margin:0;color:#123f33;font-size:22px}
    .inventory-report p{margin:5px 0 10px}
    .inventory-totals{padding:7px;background:#e8f3ee;border-inline-start:3px solid #b08b3e}
    .inventory-table{overflow:auto}
    .inventory-report table{border-collapse:collapse;width:100%;table-layout:fixed}
    .inventory-report th,.inventory-report td{border:1px solid #c5d2cc;text-align:center;padding:5px;overflow-wrap:anywhere}
    .inventory-report th{background:#134838;color:#fff;font-weight:700}
    .inventory-report td:nth-child(4){text-align:start}
    .inventory-report img{display:block;width:40px;height:36px;object-fit:contain;margin:auto}
    .inventory-report img.inventory-barcode{width:100%;height:22px;object-fit:fill;image-rendering:pixelated}
    .inventory-report .stock-out{background:#fee2e2;color:#8a2020;font-weight:700}
    .inventory-report .stock-low{background:#fef2c7;color:#684b00;font-weight:700}
    .inventory-report th,.inventory-totals,.stock-out,.stock-low{print-color-adjust:exact;-webkit-print-color-adjust:exact}
    @media screen{.inventory-report table{min-width:650px}}
    @media print{.inventory-table{overflow:visible}.inventory-report{font-size:12px}thead{display:table-header-group}tr{break-inside:avoid}}
  `;

  async function printReport(report) {
    const output = window.open('', '_blank');
    if (!output) throw new Error('اسمح بفتح نافذة الطباعة ثم حاول مجددًا.');
    output.opener = null;
    output.document.write(`<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8">
      <title>${titles[report.filter]}</title><style>${documentStyle}@page{size:A4 landscape;margin:10mm}</style>
      <body>${reportMarkup(report)}</body></html>`);
    output.document.close();
    const images = Array.from(output.document.images);
    let timer;
    await Promise.race([
      Promise.allSettled(images.map(image => image.decode())),
      new Promise(resolve => { timer = setTimeout(resolve, 3500); })
    ]);
    clearTimeout(timer);
    if (!output.closed) { output.focus(); output.print(); }
  }

  function loadLibrary() {
    if (window.jspdf?.jsPDF) return Promise.resolve(window.jspdf.jsPDF);
    libraryPromise ||= new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = pdfLibrary;
      script.onload = () => window.jspdf?.jsPDF ? resolve(window.jspdf.jsPDF) : reject(new Error('تعذّر تجهيز PDF.'));
      script.onerror = () => reject(new Error('تعذّر تحميل أداة PDF.'));
      document.head.append(script);
    }).catch(error => {
      libraryPromise = null;
      throw error;
    });
    return libraryPromise;
  }

  function loadPhoto(url) {
    if (!url) return Promise.resolve(null);
    return new Promise(resolve => {
      const photo = new Image();
      photo.crossOrigin = 'anonymous';
      photo.referrerPolicy = 'no-referrer';
      const timeout = setTimeout(() => finish(null), 3500);
      function finish(result) {
        clearTimeout(timeout);
        photo.onload = photo.onerror = null;
        resolve(result);
      }
      photo.onload = () => finish(photo);
      photo.onerror = () => finish(null);
      photo.src = url;
    });
  }

  function pdfPage(report, rows, photos, first, page, pageCount) {
    const canvas = document.createElement('canvas');
    canvas.width = 2240;
    canvas.height = 1584;
    const ctx = canvas.getContext('2d');
    ctx.scale(2, 2);
    ctx.textBaseline = 'middle';
    const fill = (color, x, y, width, height) => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, width, height);
    };
    function text(value, x, y, width, {font = '15px Arial', color = '#172d25', align = 'center', direction = 'rtl'} = {}) {
      ctx.font = font;
      ctx.fillStyle = color;
      ctx.direction = direction;
      ctx.textAlign = align;
      ctx.fillText(String(value), x, y, width);
    }
    fill('#ffffff', 0, 0, 1120, 792);
    text(titles[report.filter], 1080, 36, 1040, {font: 'bold 24px Arial', color:'#123f33', align:'right'});
    text(`${report.store} · ${date.format(report.createdAt)}`, 1080, 64, 1040, {align:'right'});
    fill('#e8f3ee', 40, 82, 1040, 27);
    text(summary(report.rows), 1068, 96, 1010, {align:'right'});
    const top = 121;
    let right = 1080;
    const boxes = columns.map(([label, percent]) => {
      const width = 1040 * percent / 100;
      right -= width;
      fill('#134838', right, top, width, 31);
      text(label, right + width / 2, top + 16, width - 8, {color:'#ffffff', font:'bold 15px Arial'});
      return {left: right, width};
    });
    rows.forEach((row, index) => {
      const y = top + 31 + index * 42;
      const values = rowText(row, first + index);
      boxes.forEach(({left, width}, column) => {
        const status = column === 4 ? palette[row.state] : null;
        fill(status?.[0] || (index % 2 ? '#f6f9f7' : '#ffffff'), left, y, width, 42);
        ctx.strokeStyle = '#c5d2cc';
        ctx.strokeRect(left, y, width, 42);
        if (column === 1 && row.pattern) {
          drawBarcode(ctx, row.pattern, left + 4, y + 3, width - 8, 20);
          text(row.barcode, left + width / 2, y + 32, width - 8, {font:'12px Arial', direction:'ltr'});
        } else if (column === 2 && photos[index]) {
          const photo = photos[index];
          const scale = Math.min((width - 12) / photo.naturalWidth, 34 / photo.naturalHeight);
          const w = photo.naturalWidth * scale, h = photo.naturalHeight * scale;
          ctx.drawImage(photo, left + (width - w) / 2, y + (42 - h) / 2, w, h);
        } else {
          text(column === 2 ? '—' : values[column], left + width / 2, y + 21, width - 8,
            {color:status?.[1] || '#172d25', direction:[1,5,6,7].includes(column) ? 'ltr' : 'rtl'});
        }
      });
    });
    text(`${page} / ${pageCount}`, 560, 756, 150, {direction:'ltr'});
    return canvas.toDataURL('image/jpeg', .9);
  }

  async function makePdf(report, valid) {
    const Pdf = await loadLibrary();
    const doc = new Pdf({orientation: 'landscape', unit: 'mm', format:'a4', compress: true});
    doc.setProperties({title: titles[report.filter]});
    const perPage = 13;
    const pageCount = Math.ceil(report.rows.length / perPage);
    for (let page = 0; page < pageCount; page++) {
      const start = page * perPage;
      const rows = report.rows.slice(start, start + perPage);
      const photos = await Promise.all(rows.map(row => loadPhoto(row.image)));
      if (!valid()) return null;
      if (page) doc.addPage();
      doc.addImage(pdfPage(report, rows, photos, start, page + 1, pageCount), 'JPEG', 0, 0, 297, 210);
    }
    const stamp = report.createdAt.toISOString().slice(0, 10);
    return new File([doc.output('blob')], `KINTO-inventory-${report.filter}-${stamp}.pdf`, {type:'application/pdf'});
  }

  function download(file) {
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  async function shareFile(file, title) {
    if (navigator.share && navigator.canShare?.({files:[file]})) {
      try {
        await navigator.share({title, files:[file]});
        return false;
      } catch (error) {
        if (error.name === 'AbortError') return false;
      }
    }
    download(file);
    return true;
  }

  async function openReport(mode) {
    if (activeDialog?.open) return;
    const client = runtime()?.sb, store = runtime()?.getStore(), token = session()?.token;
    if (!client || !store?.id || !token) {
      runtime()?.showNotice('سجّل الدخول لعرض كشف المنتجات.', true);
      return;
    }
    const storeId = String(store.id);
    const dialog = document.createElement('dialog');
    activeDialog = dialog;
    dialog.setAttribute('aria-label', titles[mode]);
    dialog.dir = 'rtl';
    dialog.innerHTML = `<style>${documentStyle}
      .inventory-report-dialog{width:min(1020px,calc(100% - 24px));max-height:88vh;background:white;color:#172d25;padding:16px;border:1px solid #b8a573;border-radius:16px}
      .inventory-report-dialog::backdrop{background:#001a14a8}
      .inventory-report-controls{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px}
      .inventory-report-controls button,.inventory-report-controls select{border:1px solid #488372;border-radius:8px;padding:6px 10px}
      .inventory-report-controls button:disabled{opacity:.45}
      </style><div class="inventory-report-controls">
      ${mode === 'shortages' ? '<label>نوع الكشف <select><option value="shortages">جميع النواقص</option><option value="out">النافدة فقط</option><option value="low">المنخفضة فقط</option></select></label>' : ''}
      <button type="button" data-print disabled>طباعة / PDF</button>
      <button type="button" data-share disabled>مشاركة PDF</button>
      <form method="dialog"><button>إغلاق</button></form></div>
      <p role="status">جاري تحميل بيانات المخزون…</p><div data-content></div>`;
    dialog.className = 'inventory-report-dialog';
    document.body.append(dialog);
    dialog.addEventListener('close', () => { dialog.remove(); activeDialog = null; }, {once:true});
    dialog.showModal();

    const status = dialog.querySelector('[role="status"]');
    const print = dialog.querySelector('[data-print]'), share = dialog.querySelector('[data-share]');
    const valid = () => dialog.open && currentStore(token, storeId);
    try {
      const [items, storeResult] = await Promise.all([
        inventory(client, token, storeId),
        client.from('kinto_local_stores_public_v1').select('commission_rate,exchange_rate,fixed_price_addition').eq('id', storeId).maybeSingle()
      ]);
      if (storeResult.error) throw storeResult.error;
      if (!valid()) return;
      // Active storefronts use the public pricing projection; inactive stores retain their configured rates.
      const current = (runtime().getProducts?.() || []).filter(item => String(item.store_id) === storeId);
      const rows = reportRows(matchInventoryOrder(items, current), storeResult.data || store);
      const createdAt = new Date();
      let revision = 0;
      function render(filter) {
        const request = ++revision;
        const report = {filter, rows:filterRows(rows, filter), createdAt, store:store.store_name || 'المتجر'};
        dialog.querySelector('[data-content]').innerHTML = reportMarkup(report);
        print.disabled = !report.rows.length;
        share.disabled = true;
        status.textContent = '';
        print.onclick = () => {
          if (valid()) void printReport(report).catch(error => { status.textContent = error.message; });
        };
        if (!report.rows.length) return;
        status.textContent = 'جاري تجهيز ملف المشاركة…';
        const stillCurrent = () => valid() && request === revision;
        void makePdf(report, stillCurrent).then(file => {
          if (!file || !stillCurrent()) return;
          share.disabled = false;
          status.textContent = '';
          share.onclick = async () => {
            if (!stillCurrent()) return;
            share.disabled = true;
            try {
              if (await shareFile(file, titles[filter])) status.textContent = 'حُفظ ملف PDF ويمكن إرساله من التنزيلات.';
            } catch {
              status.textContent = 'تعذّرت مشاركة الملف. حاول مرة أخرى.';
            } finally {
              if (stillCurrent()) share.disabled = false;
            }
          };
        }).catch(error => {
          console.warn('Vendor inventory PDF generation failed', error);
          if (stillCurrent()) status.textContent = 'تعذّر تجهيز ملف المشاركة. الطباعة متاحة.';
        });
      }
      const filter = dialog.querySelector('select');
      if (filter) filter.onchange = () => render(filter.value);
      render(mode);
    } catch (error) {
      console.warn('Vendor inventory report failed', error);
      if (dialog.open) status.textContent = 'تعذّر تحميل بيانات المخزون. أغلق الكشف وحاول مجددًا.';
    }
  }

  document.querySelectorAll('[data-inventory-report]').forEach(button => {
    button.addEventListener('click', () => void openReport(button.dataset.inventoryReport));
  });
})();
