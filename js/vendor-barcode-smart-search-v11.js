/* MESHWAR_VENDOR_BARCODE_SMART_SEARCH_V11 */
(function(){
  const SB_URL='https://hsmmbloouskqdnptiiad.supabase.co';
  const SB_KEY='sb_publishable_6_IDhNRdtxboDuCfBeAulQ_RRrBqpFH';

  function esc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]))}
  function storeId(win){try{return String(JSON.parse(win.sessionStorage.getItem('meshwar_vendor_store')||'null')?.id||'').trim()}catch{return''}}
  function isCurrentEdit(win,id){const d=win.document,modal=d.getElementById('productModal');return Boolean(modal&&!modal.classList.contains('hidden')&&String(d.getElementById('productId')?.value||'').trim()===String(id))}

  async function rest(win,path){
    const r=await win.fetch(`${SB_URL}/rest/v1/${path}`,{cache:'no-store',headers:{apikey:SB_KEY,Authorization:`Bearer ${SB_KEY}`,Accept:'application/json'}});
    if(!r.ok)throw new Error(await r.text()||`HTTP ${r.status}`);
    const t=await r.text();return t?JSON.parse(t):null;
  }

  function productIdFromRow(row){
    const btn=row?.querySelector('button[onclick*="editProduct("]');
    const code=String(btn?.getAttribute('onclick')||'');
    return code.match(/editProduct\(['"]([^'"]+)['"]\)/)?.[1]||'';
  }

  function ensureBarcodeColumn(win){
    const d=win.document,table=d.querySelector('#productsBody')?.closest('table');
    if(!table)return;
    const headRow=table.querySelector('thead tr');
    if(headRow&&!headRow.querySelector('[data-mw-barcode-head]')){
      const th=d.createElement('th');
      th.dataset.mwBarcodeHead='1';
      th.textContent='الباركود';
      const first=headRow.querySelector('.vendor-inventory-product')||headRow.children[0];
      if(first)first.insertAdjacentElement('afterend',th);else headRow.appendChild(th);
    }
    d.querySelectorAll('#productsBody tr').forEach(row=>{
      if(!row.querySelector('button[onclick*="editProduct("]'))return;
      if(!row.querySelector('[data-mw-barcode-cell]')){
        const td=d.createElement('td');
        td.dataset.mwBarcodeCell='1';
        td.className='text-center text-xs font-bold text-amber-200';
        td.setAttribute('dir','ltr');
        const first=row.querySelector('.vendor-inventory-product')||row.children[0];
        if(first)first.insertAdjacentElement('afterend',td);else row.appendChild(td);
      }
    });
    d.querySelectorAll('#productsBody tr td[colspan]').forEach(td=>{
      const row=td.closest('tr');
      if(row&&!row.querySelector('button[onclick*="editProduct("]'))td.colSpan=headRow?.cells.length||7;
    });
  }

  function filterExistingRows(win){
    const d=win.document;
    const q=String(d.getElementById('vendorSmartProductSearch')?.value||'').trim().toLowerCase();
    const lowOnly=d.getElementById('lowStockBanner')?.getAttribute('aria-pressed')==='true';
    d.querySelectorAll('#productsBody tr').forEach(row=>{
      if(!row.querySelector('button[onclick*="editProduct("]'))return;
      const hay=String(row.dataset.mwSearch||row.textContent||'').toLowerCase();
      row.style.display=(!lowOnly||row.dataset.lowStock==='true')&&(!q||hay.includes(q))?'':'none';
    });
  }

  function resetSearchInput(win,{focus=false}={}){
    const d=win.document,input=d.getElementById('vendorSmartProductSearch');
    if(!input)return;
    input.value='';
    filterExistingRows(win);
    const hint=d.getElementById('vendorSmartProductSearchHint');
    if(hint)hint.textContent='البحث الفوري يخفي/يظهر الصفوف الأصلية دون إعادة بناء بيانات المخزون. Enter يفتح المنتج المطابق أو يبدأ إضافة باركود جديد.';
    if(focus)setTimeout(()=>{try{input.focus();input.select?.()}catch{}},60);
  }

  function refocusSearchInput(win){
    const input=win.document.getElementById('vendorSmartProductSearch');
    if(!input)return;
    setTimeout(()=>{try{input.focus();input.select?.()}catch{}},60);
  }

  function decorateRows(win,items){
    const d=win.document,map=new Map((items||[]).map(p=>[String(p.id),p]));
    ensureBarcodeColumn(win);
    d.querySelectorAll('#productsBody tr').forEach(row=>{
      const id=productIdFromRow(row),p=map.get(String(id));if(!p)return;
      const barcode=String(p.barcode||'').trim();
      row.dataset.mwSearch=[p.product_name,barcode].filter(Boolean).join(' ').toLowerCase();
      const cell=row.querySelector('[data-mw-barcode-cell]');
      if(cell){const label=barcode||'بدون باركود';if(cell.textContent!==label)cell.textContent=label;cell.style.opacity=barcode?'1':'.6'}
    });
    filterExistingRows(win);
  }

  async function refreshProductDecorations(win,force=false){
    const sid=storeId(win);if(!sid)return;
    const now=Date.now();
    if(!force&&win.__mwBarcodeProductsCache&&now-(win.__mwBarcodeProductsCacheAt||0)<2500){decorateRows(win,win.__mwBarcodeProductsCache);return}
    if(win.__mwBarcodeRefreshPromise)return win.__mwBarcodeRefreshPromise;
    win.__mwBarcodeRefreshPromise=(async()=>{
      try{
        const rows=await rest(win,`local_products?select=id,product_name,barcode,stock_quantity&store_id=eq.${encodeURIComponent(sid)}&order=created_at.desc`);
        win.__mwBarcodeProductsCache=Array.isArray(rows)?rows:[];
        win.__mwBarcodeProductsCacheAt=Date.now();
        decorateRows(win,win.__mwBarcodeProductsCache);
      }catch(e){console.warn('Barcode row decoration failed',e)}
      finally{win.__mwBarcodeRefreshPromise=null}
    })();
    return win.__mwBarcodeRefreshPromise;
  }

  function scheduleRefresh(win,force=false){clearTimeout(win.__mwBarcodeRefreshTimer);win.__mwBarcodeRefreshTimer=setTimeout(()=>refreshProductDecorations(win,force),120)}

  function injectUi(win){
    const d=win.document;
    if(!d.getElementById('productBarcode')){
      const name=d.getElementById('productName');
      if(name){const input=d.createElement('input');input.id='productBarcode';input.className='field';input.placeholder='الباركود';input.autocomplete='off';input.inputMode='numeric';name.insertAdjacentElement('afterend',input)}
    }
    ensureBarcodeColumn(win);
    const lowStock=d.getElementById('lowStockBanner');
    if(lowStock&&!lowStock.dataset.filterBound){
      lowStock.dataset.filterBound='true';
      lowStock.addEventListener('click',()=>{
        const active=lowStock.getAttribute('aria-pressed')!=='true';
        lowStock.setAttribute('aria-pressed',String(active));
        lowStock.textContent=active?'عرض كل المنتجات':`⚠️ عرض المنتجات ذات المخزون المنخفض أو النافد (${lowStock.dataset.lowStockCount})`;
        filterExistingRows(win);
        window.MeshwarVendorThemePaginationV16?.applyPagination(win,'products',{reset:true});
      });
    }
    const productsPanel=d.getElementById('vendorTab-products'),tableWrap=productsPanel?.querySelector('.vendor-table-wrap');
    if(tableWrap&&!d.getElementById('vendorSmartProductSearch')){
      const box=d.createElement('div');box.className='vendor-product-search-box mb-3 rounded-2xl border border-amber-400/20 bg-amber-500/10 p-3';
      box.innerHTML=`<div class="mb-2 text-xs font-black text-amber-200">🔎 بحث ذكي / ماسح باركود</div><button id="vendorProductCameraBtn" type="button" class="rounded-xl border border-sky-400/30 bg-sky-500/15 px-3 py-2 text-xs font-black text-sky-100">📷 مسح بالكاميرا</button><input id="vendorSmartProductSearch" class="field" placeholder="امسح الباركود أو اكتب الباركود / اسم المنتج ثم Enter" autocomplete="off"><div id="vendorSmartProductSearchHint" class="mt-2 text-xs text-slate-400">البحث الفوري يخفي/يظهر الصفوف الأصلية دون إعادة بناء بيانات المخزون. Enter يفتح المنتج المطابق أو يبدأ إضافة باركود جديد.</div>`;
      tableWrap.parentElement?.insertBefore(box,tableWrap);
      const input=d.getElementById('vendorSmartProductSearch');
      input?.addEventListener('input',()=>filterExistingRows(win));
      d.getElementById('vendorProductCameraBtn')?.addEventListener('click',async()=>{
        try{
          const camera=window.MeshwarVendorOrderSmartSearchV13;
          if(!camera)throw new Error('ماسح الباركود غير متاح.');
          await camera.startCamera(win,{
            inputId:'vendorSmartProductSearch',
            title:'📷 مسح باركود المنتج',
            normalize:value=>String(value??'').trim(),
            onScan:value=>{
              input.value=value;
              filterExistingRows(win);
              handleSearch(win,{barcodeOnly:true}).catch(error=>win.alert('تعذر تنفيذ البحث: '+(error?.message||error)));
            }
          });
        }catch(error){win.alert('تعذر تشغيل الكاميرا الخلفية: '+(error?.message||error))}
      });
      input?.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();handleSearch(win).catch(err=>{console.error(err);win.alert('تعذر تنفيذ البحث: '+(err?.message||err));refocusSearchInput(win)})}});
    }
  }

  function installFetchBridge(win){
    if(win.__mwBarcodeFetchBridge)return;
    const originalFetch=win.fetch.bind(win);
    win.fetch=async function(input,init){
      try{
        const url=typeof input==='string'?input:String(input?.url||''),method=String(init?.method||input?.method||'GET').toUpperCase();
        if(/\/rest\/v1\/local_products(?:\?|$)/.test(url)&&['POST','PATCH'].includes(method)){win.__mwBarcodeProductsCacheAt=0;scheduleRefresh(win,true)}
      }catch(e){console.warn('Barcode cache refresh bridge skipped',e)}
      return originalFetch(input,init);
    };
    win.__mwBarcodeFetchBridge=true;
  }

  async function hydrateBarcodeForEdit(win,id){
    try{
      if(!isCurrentEdit(win,id))return;
      const sid=storeId(win);if(!sid)return;
      let p=(win.__mwBarcodeProductsCache||[]).find(x=>String(x.id)===String(id));
      if(!p){const rows=await rest(win,`local_products?select=id,barcode,stock_quantity&id=eq.${encodeURIComponent(id)}&store_id=eq.${encodeURIComponent(sid)}&limit=1`);p=Array.isArray(rows)?rows[0]:null}
      if(!isCurrentEdit(win,id))return;
      const el=win.document.getElementById('productBarcode');if(el)el.value=String(p?.barcode||'');
    }catch(e){console.warn('Barcode edit hydrate failed',e)}
  }

  function wrapProductFunctions(win){
    if(typeof win.openProductModal==='function'&&!win.openProductModal.__mwBarcode){
      const original=win.openProductModal;
      const wrapped=function(){const r=original.apply(this,arguments);setTimeout(()=>{const el=win.document.getElementById('productBarcode');if(el&&!win.document.getElementById('productId')?.value)el.value=''},0);return r};
      wrapped.__mwBarcode=true;win.openProductModal=wrapped;
    }
    if(typeof win.closeProductModal==='function'&&!win.closeProductModal.__mwBarcodeFocus){
      const original=win.closeProductModal;
      const wrapped=function(){const r=original.apply(this,arguments);resetSearchInput(win,{focus:true});return r};
      wrapped.__mwBarcodeFocus=true;win.closeProductModal=wrapped;
    }
    if(typeof win.editProduct==='function'&&!win.editProduct.__mwBarcode){
      const original=win.editProduct;
      const wrapped=function(id){const r=original.apply(this,arguments);hydrateBarcodeForEdit(win,id);setTimeout(()=>hydrateBarcodeForEdit(win,id),120);setTimeout(()=>hydrateBarcodeForEdit(win,id),450);return r};
      wrapped.__mwBarcode=true;win.editProduct=wrapped;
    }
    if(typeof win.loadProducts==='function'&&!win.loadProducts.__mwBarcode){
      const original=win.loadProducts;
      const wrapped=async function(){const r=await original.apply(this,arguments);win.__mwBarcodeProductsCacheAt=0;await refreshProductDecorations(win,true);return r};
      wrapped.__mwBarcode=true;win.loadProducts=wrapped;
    }
  }

  async function handleSearch(win,{barcodeOnly=false}={}){
    const d=win.document,input=d.getElementById('vendorSmartProductSearch'),value=String(input?.value||'').trim();if(!value){refocusSearchInput(win);return}
    const sid=storeId(win);if(!sid)throw new Error('تعذر تحديد المتجر الحالي.');
    const exact=await rest(win,`local_products?select=id,product_name,barcode,stock_quantity&store_id=eq.${encodeURIComponent(sid)}&barcode=eq.${encodeURIComponent(value)}&limit=1`),byBarcode=Array.isArray(exact)?exact[0]:null;
    if(byBarcode){resetSearchInput(win);win.editProduct?.(byBarcode.id);return}
    if(barcodeOnly){
      const hint=d.getElementById('vendorSmartProductSearchHint');
      if(hint)hint.textContent='لا يوجد منتج مطابق لهذا الباركود.';
      refocusSearchInput(win);
      return;
    }
    const byName=await rest(win,`local_products?select=id,product_name,barcode,stock_quantity&store_id=eq.${encodeURIComponent(sid)}&product_name=ilike.${encodeURIComponent('%'+value+'%')}&limit=5`);
    if(Array.isArray(byName)&&byName.length===1){resetSearchInput(win);win.editProduct?.(byName[0].id);return}
    const looksBarcode=/^[A-Za-z0-9._-]{4,80}$/.test(value);
    if(looksBarcode){resetSearchInput(win);win.openProductModal?.();setTimeout(()=>{const el=d.getElementById('productBarcode');if(el){el.value=value;el.focus()}},0);return}
    if(Array.isArray(byName)&&byName.length>1){const hint=d.getElementById('vendorSmartProductSearchHint');if(hint)hint.innerHTML='نتائج متعددة معروضة في الجدول: '+byName.map(p=>esc(p.product_name)).join(' • ');refocusSearchInput(win);return}
    const hint=d.getElementById('vendorSmartProductSearchHint');if(hint)hint.textContent='لا يوجد منتج مطابق بهذا الاسم.';refocusSearchInput(win);
  }

  function install(win){
    if(!win||win.__mwVendorBarcodeInstalled)return;
    const boot=()=>{
      injectUi(win);installFetchBridge(win);wrapProductFunctions(win);scheduleRefresh(win,true);
      if(!win.__mwBarcodeObserver){const ob=new win.MutationObserver(records=>{
        const relevant=records.some(record=>[...record.addedNodes,...record.removedNodes].some(node=>node.nodeType===1&&(node.matches('#productsBody,#productName,#productBarcode,#vendorTab-products,tr')||node.querySelector('#productsBody,#productName,#vendorTab-products'))));
        if(!relevant)return;
        injectUi(win);wrapProductFunctions(win);scheduleRefresh(win);
      });ob.observe(win.document.documentElement,{childList:true,subtree:true});win.__mwBarcodeObserver=ob}
      win.__mwVendorBarcodeInstalled=true;
    };
    if(win.document.readyState==='loading')win.document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
  }

  window.MeshwarVendorBarcodeV11={install,refreshProductDecorations};
})();

