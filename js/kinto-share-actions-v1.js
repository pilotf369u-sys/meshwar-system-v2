(()=>{'use strict';
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon='<i class="fa-solid fa-share-nodes" aria-hidden="true"></i>';
  const style=document.createElement('style');
  style.id='kintoShareActionsV1Style';
  style.textContent=`
    .kinto-share-trigger{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:36px;padding:7px 11px;border:1px solid rgba(229,185,63,.62);border-radius:11px;background:linear-gradient(135deg,rgba(255,255,255,.12),rgba(255,255,255,.055));color:#ffe49a;font:800 12px Arial,sans-serif;cursor:pointer;box-shadow:0 5px 14px rgba(0,0,0,.13);transition:transform .18s ease,border-color .18s ease,background .18s ease}
    .kinto-share-trigger i{font-size:16px;line-height:1}
    .kinto-share-trigger:hover{transform:translateY(-1px);border-color:#ffe49a;background:rgba(229,185,63,.16)}
    .local-public-card,#storesGrid .card,#kintoOfficialStoreSpotlight{position:relative}
    .kinto-share-trigger:is(.kinto-store-card-share,.kinto-directory-share){
      position:absolute;z-index:5;top:4px;left:4px;width:36px;height:36px;min-height:0;
      padding:0;border-color:transparent;border-radius:50%;background:transparent;box-shadow:none
    }
    .kinto-share-trigger.kinto-store-card-share{top:0;left:0}
    .kinto-share-trigger:is(.kinto-store-card-share,.kinto-directory-share):hover,
    .kinto-share-trigger:is(.kinto-store-card-share,.kinto-directory-share):focus-visible{background:rgba(229,185,63,.16);transform:none}
    #storesGrid .card:has(.kinto-directory-share),#kintoOfficialStoreSpotlight:has(.kinto-directory-share){padding-top:40px}
    .kinto-store-page-share{margin-top:12px;min-height:40px;padding:9px 15px}
    .kinto-product-share{position:absolute;z-index:6;top:10px;right:10px;left:auto;width:24px;height:24px;min-width:24px;min-height:24px;padding:0;border:0!important;border-radius:0!important;gap:0;background:transparent!important;color:#e5b93f;box-shadow:none!important;backdrop-filter:none}
    .kinto-product-share span{display:none!important}
    .kinto-product-share i{font-size:16px;line-height:1}
    .kinto-product-share:hover{transform:none;background:transparent!important;border:0!important;box-shadow:none!important}
    .kinto-share-dialog{width:min(320px,calc(100% - 32px));box-sizing:border-box;border:1px solid #dcb44e;border-radius:14px;padding:18px;background:#063b32;color:#fff0b5;font:700 15px Arial,sans-serif}
    .kinto-share-dialog::backdrop{background:rgba(0,0,0,.56)}
    .kinto-share-dialog h2{margin:0 0 14px;font-size:18px}
    .kinto-share-dialog a,.kinto-share-dialog button{display:block;box-sizing:border-box;width:100%;margin-top:8px;padding:10px;border:1px solid currentColor;border-radius:8px;background:transparent;color:inherit;font:inherit;text-align:center;text-decoration:none;cursor:pointer}
    .kinto-share-dialog input{box-sizing:border-box;width:100%;margin-top:8px}
    .kinto-share-toast{position:fixed;z-index:2147483647;left:50%;bottom:24px;transform:translateX(-50%);padding:10px 15px;border:1px solid rgba(229,185,63,.55);border-radius:12px;background:#063b32;color:#fff0b5;font:800 13px Arial,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.28)}
    @media(max-width:640px){.kinto-share-trigger{font-size:11px}.kinto-product-share{top:8px;right:8px;left:auto}}
  `;
  if(!document.getElementById(style.id))document.head.appendChild(style);
  function toast(message){let node=document.querySelector('.kinto-share-toast');if(!node){node=document.createElement('div');node.className='kinto-share-toast';node.setAttribute('role','status');node.setAttribute('aria-live','polite');document.body.appendChild(node)}node.textContent=message;clearTimeout(node._hideTimer);node._hideTimer=setTimeout(()=>node.remove(),2200)}
  async function share(title,url){
    try{if(window.KintoNativeShare&&typeof window.KintoNativeShare.share==='function'){window.KintoNativeShare.share(String(title||'KINTO'),String(url));return}}catch(error){console.warn('KINTO native share unavailable',error)}
    const payload={title:String(title||'KINTO'),text:'شاهد هذا على KINTO 💚',url};
    const embeddedAndroid=/KINTOHybrid|Android.*\bwv\b/i.test(navigator.userAgent);
    try{if(!embeddedAndroid&&typeof navigator.share==='function'){await navigator.share(payload);return}}
    catch(error){if(error?.name==='AbortError')return}
    showShareOptions(payload.title, url);
  }
  function showShareOptions(title, url){
    const dialog=document.createElement('dialog');
    dialog.className='kinto-share-dialog';
    dialog.dir='rtl';
    dialog.setAttribute('aria-labelledby','kintoShareDialogTitle');
    dialog.innerHTML='<h2 id="kintoShareDialogTitle">مشاركة الرابط</h2><a>واتساب</a><a>تيليغرام</a><button type="button">نسخ الرابط</button><input type="url" aria-label="رابط المشاركة" dir="ltr" readonly hidden><form method="dialog"><button>إغلاق</button></form>';
    const [whatsapp,telegram]=dialog.querySelectorAll('a');
    const message=title+'\n'+url;
    whatsapp.href='https://wa.me/?'+new URLSearchParams({text:message});
    telegram.href='https://t.me/share/url?'+new URLSearchParams({url,text:title});
    const field=dialog.querySelector('input');
    field.value=url;
    dialog.querySelector('button').addEventListener('click',async()=>{
      try{
        if(navigator.clipboard?.writeText){
          await navigator.clipboard.writeText(url);
          dialog.close();
          toast('تم نسخ الرابط للمشاركة');
          return;
        }
      }catch{}
      if(!dialog.open)return;
      field.hidden=false;
      field.focus();
      field.select();
      try{
        if(document.execCommand('copy')){
          dialog.close();
          toast('تم نسخ الرابط للمشاركة');
        }
      }catch{}
    });
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    document.body.appendChild(dialog);
    dialog.showModal();
  }
  function productShareButton(card){
    if(!card||card.querySelector(':scope > .kinto-product-share'))return;
    const order=card.querySelector('.local-v3-order[data-pid]');const pid=String(card.dataset.productCard||order?.dataset.pid||'').trim();if(!pid)return;
    const button=document.createElement('button');button.type='button';button.className='kinto-share-trigger kinto-product-share';button.dataset.shareProductId=pid;button.setAttribute('aria-label','مشاركة المنتج');button.title='مشاركة المنتج';button.innerHTML=icon;card.appendChild(button);
  }
  function scanProducts(root=document){if(root.matches?.('.local-v3-card'))productShareButton(root);root.querySelectorAll?.('.local-v3-card').forEach(productShareButton)}
  function decorateProducts(){const grid=document.getElementById('localStoreProductsGrid');if(!grid)return;scanProducts(grid);new MutationObserver(()=>scanProducts(grid)).observe(grid,{childList:true,subtree:true})}
  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-share-store-id],#kintoStoreShareButton,[data-share-product-id]');if(!button)return;
    event.preventDefault();event.stopPropagation();
    const params=new URLSearchParams(location.search);
    if(button.id==='kintoStoreShareButton'){
      const title=document.getElementById('localStoreProductsTitle')?.textContent?.trim()||'متجر KINTO';
      const url=new URL('store.html',location.href);url.searchParams.set('storeId',window.__KINTO_STORE_ID__||params.get('storeId')||'');
      share(title,url.href);return;
    }
    if(button.dataset.shareStoreId){
      const url=new URL('store.html',location.href);url.searchParams.set('storeId',button.dataset.shareStoreId);
      share(button.dataset.shareStoreName||'متجر KINTO',url.href);return;
    }
    const card=button.closest('.local-v3-card');
    const pid=String(button.dataset.shareProductId||'').trim();
    const storeId=String(card?.dataset.productStoreId||window.__KINTO_STORE_ID__||params.get('storeId')||'').trim();
    if(!pid||!storeId)return;
    const url=new URL('store.html',location.href);url.search='';url.searchParams.set('storeId',storeId);url.searchParams.set('productId',pid);
    const title=card?.querySelector('.local-v3-name')?.textContent?.trim()||'منتج من KINTO';
    share(title,url.href);
  });
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',decorateProducts,{once:true});else decorateProducts();
})();