(() => {
  'use strict';
  function card(ad, href) {
    const article = document.createElement('article');
    article.className = 'kinto-storefront-ad';
    if (ad.image_url) {
      const img = document.createElement('img');
      img.src = ad.image_url;
      img.alt = '';
      img.decoding = 'async';
      img.referrerPolicy = 'no-referrer';
      img.addEventListener('error', () => img.hidden = true, {once:true});
      article.append(img);
    } else article.append(document.createElement('span'));
    const copy = document.createElement('div');
    copy.className = 'kinto-storefront-ad-copy';
    const title = document.createElement('strong');
    title.textContent = ad.title;
    copy.append(title);
    if (ad.text) {
      const text = document.createElement('p');
      text.textContent = ad.text;
      copy.append(text);
    }
    article.append(copy);
    if (href) {
      const action = document.createElement('a');
      action.href = href;
      action.textContent = 'تسوّق الآن';
      article.append(action);
    }
    return article;
  }
  window.KintoStorefrontAdsV1 = {card};

  const area = document.getElementById('kintoStorefrontAds');
  const storeId = new URLSearchParams(location.search).get('storeId');
  if (!area || !/^[0-9a-f-]{36}$/i.test(storeId || '')) return;
  const key = 'sb_publishable_6_IDhNRdtxboDuCfBeAulQ_RRrBqpFH';
  fetch('https://hsmmbloouskqdnptiiad.supabase.co/rest/v1/rpc/storefront_ads_v1', {
    method:'POST', cache:'no-store', headers:{apikey:key, Authorization:`Bearer ${key}`, 'Content-Type':'application/json'},
    body:JSON.stringify({p_store:storeId})
  }).then(response => response.ok ? response.json() : []).then(data => {
    if (!Array.isArray(data) || !data.length) return;
    const cards = data.slice(0,2).map(ad => {
      const url = new URL('store.html', location.href);
      url.searchParams.set('storeId',storeId);
      if (ad.product_id) url.searchParams.set('productId',ad.product_id);
      else if (ad.category) url.searchParams.set('category',ad.category);
      return card(ad, ad.product_id || ad.category ? url.href : '');
    });
    area.querySelector('.kinto-storefront-ad-list').replaceChildren(...cards);
    area.hidden = false;
  }).catch(() => { /* An unavailable ad feed leaves the storefront untouched. */ });
})();
