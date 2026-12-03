(()=>{'use strict';
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon='<i class="fa-solid fa-share-nodes" aria-hidden="true"></i>';
  const style=document.createElement('style');
  style.id='kintoShareActionsV1Style';
  style.textContent=`
    .kinto-share-trigger{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:36px;padding:7px 11px;border:1px solid rgba(229,185,63,.62);border-radius:11px;background:linear-gradient(135deg,rgba(255,255,255,.12),rgba(255,255,255,.055));color:#ffe49a;font:800 12px Arial,sans-serif;cursor:pointer;box-shadow:0 5px 14px rgba(0,0,0,.13);transition:transform .18s ease,border-color .18s ease,background .18s ease}
    .kinto-share-trigger i{font-size:16px;line-height:1}
    .kinto-share-trigger:hover{transform:translateY(-1px);border-color:#ffe49a;background:rgba(229,185,63,.16)}
    .kinto-store-card-share{position:absolute;z-index:5;top:10px;left:10px;min-height:34px;padding:6px 10px;background:rgba(3,43,37,.94);backdrop-filter:blur(8px)}
    .local-public-card{position:relative}
    .kinto-store-page-share{margin-top:12px;min-height:40px;padding:9px 15px}
    .kinto-product-share{position:static;display:inline-flex;align-self:flex-end;width:24px;height:24px;min-width:24px;min-height:24px;margin:0 0 5px;padding:0;border:0!important;border-radius:0!important;gap:0;background:transparent!important;color:inherit;box-shadow:none!important;backdrop-filter:none;flex:0 0 24px}
    .kinto-product-share span{display:none!important}
    .kinto-product-share i{font-size:16px;line-height:1}
    .kinto-product-share:hover{transform:none;background:transparent!important;border:0!important;box-shadow:none!important}
    .kinto-share-toast{position:fixed;z-index:2147483647;left:50%;bottom:24px;transform:translateX(-50%);padding:10px 15px;border:1px solid rgba(229,185,63,.55);border-radius:12px;background:#063b32;color:#fff0b5;font:800 13px Arial,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.28)}
    @media(max-width:640px){.kinto-share-trigger{font-size:11px}}
  `;
  if(!document.getElementById(style.id))document.head.appendChild(style);
  function toast(message){let node=document.querySelector('.kinto-share-toast');if(!node){node=document.createElement('div');node.className='kinto-share-toast';node.setAttribute('role','status');node.setAttribute('aria-live','polite');document.body.appendChild(node)}node.textContent=message;clearTimeout(node._hideTimer);node._hideTimer=setTimeout(()=>node.remove(),2200)}
  async function share(title,url){
    try{if(window.KintoNativeShare&&typeof window.KintoNativeShare.share==='function'){window.KintoNativeShare.share(String(title||'KINTO'),String(url));return}}catch(error){console.warn('KINTO native share unavailable',error)}
    const payload={title:String(title||'KINTO'),text:'شاهد هذا على KINTO 💚',url};
    try{if(typeof navigator.share==='function'){await navigator.share(payload);return}}
    catch(error){if(error?.name==='AbortError')return}
    try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(url);toast('تم نسخ الرابط للمشاركة');return}}catch{}
    const field=document.createElement('textarea');field.value=url;field.setAttribute('readonly','');field.style.position='fixed';field.style.opacity='0';document.body.appendChild(field);field.select();
    try{const ok=document.execCommand('copy');toast(ok?'تم نسخ الرابط للمشاركة':'تعذر نسخ الرابط تلقائياً')}catch{toast('تعذر نسخ الرابط تلقائياً')}finally{field.remove()}
  }
  function productShareButton(card){
    if(!card||card.querySelector(':scope > .kinto-product-share'))return;
    const order=card.querySelector('.local-v3-order[data-pid]');const pid=String(card.dataset.productCard||order?.dataset.pid||'').trim();if(!pid)return;
    const button=document.createElement('button');button.type='button';button.className='kinto-share-trigger kinto-product-share';button.dataset.shareProductId=pid;button.setAttribute('aria-label','مشاركة المنتج');button.title='مشاركة المنتج';button.innerHTML=icon;const body=card.querySelector('.local-v3-body');if(body)body.prepend(button);else card.appendChild(button);
  }
  function scanProducts(root=document){if(root.matches?.('.local-v3-card'))productShareButton(root);root.querySelectorAll?.('.local-v3-card').forEach(productShareButton)}
  function decorateProducts(){const grid=document.getElementById('localStoreProductsGrid');if(!grid)return;scanProducts(grid);new MutationObserver(()=>scanProducts(grid)).observe(grid,{childList:true,subtree:true})}
  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-share-store-id],#kintoStoreShareButton,[data-share-product-id]');if(!button)return;
    event.preventDefault();event.stopPropagation();
    const params=new URLSearchParams(location.search);
    if(button.id==='kintoStoreShareButton'){
      const title=document.getElementById('localStoreProductsTitle')?.textContent?.trim()||'متجر KINTO';
      share(title,location.href);return;
    }
    if(button.dataset.shareStoreId){
      const url=new URL('store.html',location.href);url.searchParams.set('storeId',button.dataset.shareStoreId);
      share(button.dataset.shareStoreName||'متجر KINTO',url.href);return;
    }
    const pid=String(button.dataset.shareProductId||'').trim();const storeId=String(window.__KINTO_STORE_ID__||params.get('storeId')||'').trim();
    if(!pid||!storeId)return;
    const url=new URL('store.html',location.href);url.search='';url.searchParams.set('storeId',storeId);url.searchParams.set('productId',pid);
    const card=button.closest('.local-v3-card');const title=card?.querySelector('.local-v3-name')?.textContent?.trim()||'منتج من KINTO';
    share(title,url.href);
  });
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',decorateProducts,{once:true});else decorateProducts();
})();