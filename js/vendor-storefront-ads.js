(() => {
  'use strict';
  const panel = document.getElementById('vendorTab-storefrontAds');
  const tab = document.getElementById('vendorTabBtn-storefrontAds');
  if (!panel || !tab) return;
  const form = panel.querySelector('form');
  const slotArea = panel.querySelector('[data-ad-slots]');
  const status = panel.querySelector('[role="status"]');
  const save = form.querySelector('[type="submit"]');
  const swap = form.querySelector('[data-ad-swap]');
  let revision, loadedToken, products = [], categories = [], files = [], previews = [], busy = false;
  const context = () => ({runtime:window.MeshwarVendorRuntime, session:window.MeshwarVendorV94?.session()});
  const current = token => context().session?.token === token;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]);
  const fields = () => [...slotArea.querySelectorAll('fieldset')];
  const localDate = value => {
    if (!value) return '';
    const date = new Date(value);
    return new Date(date.getTime() - date.getTimezoneOffset()*60000).toISOString().slice(0,16);
  };

  function preview(slot) {
    const row = fields()[slot];
    const values = read(row);
    if (previews[slot]) URL.revokeObjectURL(previews[slot]);
    previews[slot] = files[slot] ? URL.createObjectURL(files[slot]) : '';
    const area = row.querySelector('[data-ad-preview]');
    area.replaceChildren(...(values.title ? [window.KintoStorefrontAdsV1.card({
      ...values, image_url: previews[slot] || values.image_url
    }, values.product_id || values.category_id ? '#vendorTab-storefrontAds' : '')] : []));
    area.querySelector('a')?.addEventListener('click', event => event.preventDefault());
  }

  function read(row) {
    const get = selector => row.querySelector(selector).value;
    const [kind, id] = get('[data-ad-destination]').split(':');
    const expires = get('[data-ad-expiry]');
    return {
      title:get('[data-ad-title]').trim(), text:get('[data-ad-text]').trim(),
      image_url:row.dataset.image || null,
      product_id:kind==='product' ? id : null, category_id:kind==='category' ? id : null,
      enabled:row.querySelector('[data-ad-enabled]').checked,
      expires_at:expires ? new Date(expires).toISOString() : null
    };
  }

  function render(ads) {
    slotArea.innerHTML = [0,1].map(index => {
      const ad = ads[index] || {};
      const selected = ad.product_id ? 'product:'+ad.product_id : ad.category_id ? 'category:'+ad.category_id : '';
      const options = (rows, kind, key) => rows.map(item => {
        const value = kind+':'+item.id;
        return `<option value="${esc(value)}" ${value===selected?'selected':''}>${esc(item[key])}</option>`;
      }).join('');
      const unavailable = selected && ![...products,...categories].some(row=>String(row.id)===selected.split(':')[1]);
      return `<fieldset data-image="${esc(ad.image_url)}" class="mb-4 grid gap-3 rounded-2xl border border-white/10 p-3">
        <legend class="px-2 font-bold">الإعلان ${index+1}</legend>
        <label>العنوان<input class="field" data-ad-title maxlength="55" value="${esc(ad.title)}"></label>
        <label>نص قصير<input class="field" data-ad-text maxlength="140" value="${esc(ad.text)}"></label>
        <label>الصورة<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" data-ad-image></label>
        <span data-ad-file>${esc(files[index]?.name || (ad.image_url ? 'صورة محفوظة' : ''))}</span>
        <button data-ad-clear-image type="button" class="text-sm underline">إزالة الصورة</button>
        <label>وجهة الزر<select class="field" data-ad-destination>
          <option value="">بدون زر</option>
          ${unavailable ? `<option value="${esc(selected)}" selected>الوجهة السابقة غير متاحة</option>` : ''}
          <optgroup label="المنتجات">${options(products,'product','product_name')}</optgroup>
          <optgroup label="التصنيفات">${options(categories,'category','name')}</optgroup>
        </select></label>
        <label>موعد الانتهاء (اختياري، حسب توقيت جهازك)<input class="field" type="datetime-local" data-ad-expiry value="${esc(localDate(ad.expires_at))}"></label>
        <label><input type="checkbox" data-ad-enabled ${ad.enabled?'checked':''}> نشر الإعلان داخل واجهة متجري</label>
        <button data-ad-reset type="button" class="text-sm underline">إفراغ الإعلان</button>
        <div data-ad-preview aria-label="معاينة الإعلان"></div>
      </fieldset>`;
    }).join('');
    [0,1].forEach(preview);
  }

  function setBusy(value) {
    busy = value;
    [save,swap,...fields()].forEach(element=>element.disabled=value || revision==null);
  }

  async function load() {
    if (busy) return;
    const {runtime, session} = context();
    const store = runtime?.getStore();
    if (!session?.token || !store?.id) { status.textContent='سجّل الدخول لإدارة إعلانات متجرك.'; return; }
    revision = loadedToken = null;
    slotArea.replaceChildren();
    setBusy(true);
    status.textContent='جاري التحميل…';
    try {
      const config = await runtime.sb.rpc('vendor_storefront_ads_v1',{p_session_token:session.token});
      if (config.error) throw config.error;
      if (!current(session.token)) return;
      products=[];
      const size=200;
      for (let offset=0; ; offset+=size) {
        const {data,error}=await runtime.sb.rpc('kinto_vendor_products_read_session_v1',{p_session_token:session.token})
          .select('id,store_id,product_name').order('product_name').order('id').range(offset,offset+size-1);
        if (error) throw error;
        if (!current(session.token)) return;
        products.push(...data.filter(item=>String(item.store_id)===String(store.id)));
        if (data.length<size) break;
      }
      categories=config.data.categories;
      loadedToken=session.token;
      files=[];
      revision=config.data.revision;
      render(config.data.ads);
      status.textContent='';
    } catch (error) {
      console.warn('Vendor ads load failed',error);
      status.textContent='تعذّر تحميل الإعلانات. أعد فتح التبويب للمحاولة.';
    } finally { setBusy(false); }
  }
  window.KintoVendorStorefrontAdsV1 = {load};

  slotArea.addEventListener('input', event => {
    if (event.target.matches('[type="file"]')) return;
    const slot = fields().indexOf(event.target.closest('fieldset'));
    if (slot >= 0) preview(slot);
  });
  slotArea.addEventListener('change', event => {
    if (!event.target.matches('[data-ad-image]')) return;
    const row = event.target.closest('fieldset'), slot = fields().indexOf(row);
    const file = event.target.files[0];
    if (!file) return;
    if (!['image/jpeg','image/png','image/webp','image/avif'].includes(file.type) || file.size > 5*1024*1024) {
      status.textContent='اختر صورة JPG أو PNG أو WebP أو AVIF بحجم لا يتجاوز 5 ميغابايت.';
      event.target.value='';
      return;
    }
    files[slot]=file;
    row.querySelector('[data-ad-file]').textContent=file.name;
    status.textContent='';
    preview(slot);
  });
  slotArea.addEventListener('click', event => {
    const button = event.target.closest('[data-ad-clear-image], [data-ad-reset]');
    if (!button) return;
    const row = button.closest('fieldset'), slot = fields().indexOf(row);
    files[slot]=null;
    if (button.hasAttribute('data-ad-reset')) {
      const ads=fields().map(read);
      ads[slot]={};
      render(ads);
      return;
    }
    row.dataset.image='';
    row.querySelector('[data-ad-image]').value='';
    row.querySelector('[data-ad-file]').textContent='';
    preview(slot);
  });
  swap.onclick = () => {
    const ads = fields().map(read).reverse();
    files = [files[1],files[0]];
    render(ads);
  };
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || revision==null) return;
    const {runtime, session} = context();
    if (!session?.token || session.token!==loadedToken) return;
    const slots=fields(), ads=slots.map(read);
    if (ads.some((ad,i)=>!ad.title && (ad.enabled || ad.text || ad.image_url || files[i] || ad.product_id || ad.category_id || ad.expires_at))) {
      status.textContent='اكتب عنوانًا لكل إعلان تستخدمه، أو أفرغ الحقول لإزالته.';
      return;
    }
    setBusy(true);
    status.textContent='جاري الحفظ…';
    try {
      for (const [index,ad] of ads.entries()) {
        if (!files[index]) continue;
        if (!current(session.token)) return;
        const url = await runtime.uploadProductImage(files[index]);
        if (!current(session.token)) return;
        if (!url) throw new Error('تعذّر رفع الصورة.');
        ad.image_url=url;
        slots[index].dataset.image=url;
        files[index]=null;
      }
      const result=await runtime.sb.rpc('vendor_storefront_ads_v1',{
        p_session_token:session.token,p_revision:revision,p_ads:ads.filter(ad=>ad.title)
      });
      if (result.error) throw result.error;
      if (!current(session.token)) return;
      revision=result.data.revision;
      render(result.data.ads);
      status.textContent='تم حفظ إعلانات متجرك.';
    } catch (error) {
      console.warn('Vendor ads save failed',error);
      status.textContent=String(error.message).includes('STOREFRONT_AD_REVISION')
        ? 'تغيّرت الإعلانات في جلسة أخرى. أعد فتح التبويب لتحميل النسخة الأحدث.'
        : 'تعذّر حفظ الإعلانات. تحقق من الصورة والوجهة وحاول مجددًا.';
    } finally {setBusy(false);}
  });

  function placeTab() {
    const promotions=document.getElementById('vendorTabBtn-promotions');
    if (promotions && promotions.nextElementSibling!==tab) promotions.after(tab);
  }
  window.addEventListener('meshwar:vendor-promotions-ready',placeTab);
  placeTab();
  const loadActive = () => { if (panel.classList.contains('active')) load(); };
  window.addEventListener('meshwar:vendor-session-ready',loadActive);
  loadActive();
})();
