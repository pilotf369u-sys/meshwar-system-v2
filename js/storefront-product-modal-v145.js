(()=>{'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[char]));
  let sourceCard=null,quantity=1,galleryImages=[],galleryIndex=0;
  // Same-document entries allow browser Back and swipe Back to unwind one layer.
  const owner=Date.now()+Math.random();
  const layers=[];
  let depth=0,returning=false;
  function syncHistory(){
    if(returning)return;
    const marker=history.state?.kintoStoreLayer;
    let current=marker?.owner===owner?marker.depth:0;
    if(current>depth){
      returning=true;
      history.go(depth-current);
      return;
    }
    while(current<depth){
      current++;
      history.pushState({...history.state,kintoStoreLayer:{owner,depth:current}},'');
    }
  }
  function showLayer(show,hide){
    layers.splice(depth,Infinity,{show,hide});
    depth++;
    show();
    syncHistory();
    return ()=>{
      const index=layers.findIndex(layer=>layer.hide===hide);
      if(index<0||index>=depth)return;
      while(depth>index)layers[--depth].hide();
      syncHistory();
    };
  }
  window.addEventListener('popstate',event=>{
    if(returning){returning=false;syncHistory();return}
    const marker=event.state?.kintoStoreLayer;
    const target=marker?.owner===owner?Math.min(marker.depth,layers.length):0;
    while(depth>target)layers[--depth].hide();
    while(depth<target)layers[depth++].show();
  });
  let dismissProduct;
  function root(){let node=document.getElementById('kintoProductModalV145');if(node)return node;node=document.createElement('div');node.id='kintoProductModalV145';node.className='kinto-product-modal';node.innerHTML='<section class="kinto-product-dialog" role="dialog" aria-modal="true" aria-labelledby="kintoProductTitle"><header class="kinto-product-head"><h2>تفاصيل المنتج</h2><button type="button" class="kinto-product-close" aria-label="إغلاق">×</button></header><div class="kinto-product-layout"><div class="kinto-product-media"><img alt=""><button type="button" class="kinto-gallery-prev" aria-label="الصورة السابقة">‹</button><button type="button" class="kinto-gallery-next" aria-label="الصورة التالية">›</button><div class="kinto-product-thumbs" aria-label="صور المنتج"></div></div><div class="kinto-product-info"><h2 id="kintoProductTitle" class="kinto-product-name"></h2><p class="kinto-product-description"></p><section class="kinto-product-long-description" hidden><b>الوصف التفصيلي</b><div class="kinto-product-long-description-text"></div></section><div class="kinto-product-rating"><span></span><button type="button">عرض التقييمات والتعليقات ←</button></div><div class="kinto-product-price"></div><div class="kinto-detail-options"></div><div class="kinto-detail-qty"><b>الكمية</b><div class="kinto-detail-qty-controls"><button type="button" data-qty="minus">−</button><strong>1</strong><button type="button" data-qty="plus">+</button></div></div><div class="kinto-detail-actions"><button type="button" class="kinto-detail-add">أضف للسلة</button><button type="button" class="kinto-detail-favorite" aria-label="إضافة إلى المفضلة">♡</button></div></div></div></section>';document.body.appendChild(node);
    node.addEventListener('click',event=>{if(event.target===node||event.target.closest('.kinto-product-close'))close();const qty=event.target.closest('[data-qty]');if(qty){quantity=Math.max(1,quantity+(qty.dataset.qty==='plus'?1:-1));refreshQuantityLimit()}if(event.target.closest('.kinto-product-rating button')){const review=sourceCard?.querySelector('[data-review-product]');review?.click()}if(event.target.closest('.kinto-detail-favorite')){sourceCard?.querySelector('.kinto-favorite-btn')?.click();syncFavorite()}const thumb=event.target.closest('[data-gallery-src]');if(thumb)setGalleryImage(thumb.dataset.gallerySrc);if(event.target.closest('.kinto-gallery-prev'))stepGallery(-1);if(event.target.closest('.kinto-gallery-next'))stepGallery(1);if(event.target.closest('.kinto-detail-add'))submit()});node.addEventListener('change',event=>{if(event.target.matches('.kinto-detail-option select'))refreshVisibleOptions()});return node}
  function setGalleryImage(src){const node=root(),img=node.querySelector('.kinto-product-media>img'),media=node.querySelector('.kinto-product-media');if(!src||!img)return;img.src=src;media.style.setProperty('--kinto-detail-image',`url("${String(src).replace(/["\\]/g,'\\function syncFavorite(){')}")`);galleryIndex=Math.max(0,galleryImages.indexOf(src));node.querySelectorAll('[data-gallery-src]').forEach(x=>x.classList.toggle('active',x.dataset.gallerySrc===src))}
  function stepGallery(delta){if(galleryImages.length<2)return;galleryIndex=(galleryIndex+delta+galleryImages.length)%galleryImages.length;setGalleryImage(galleryImages[galleryIndex])}
  function syncFavorite(){const original=sourceCard?.querySelector('.kinto-favorite-btn'),button=root().querySelector('.kinto-detail-favorite'),active=original?.getAttribute('aria-pressed')==='true';button.textContent=active?'♥':'♡';button.setAttribute('aria-label',active?'إزالة من المفضلة':'إضافة إلى المفضلة')}
  let requestVersion=0,verified=false;
  function configureOptions(node,product,order){
    const options=node.querySelector('.kinto-detail-options');options.innerHTML='';const opts=window.KintoLocalStoreCardV3?.productOptions?.(product)||{colors:[],sizes:[],volumes:[]};[['color','اللون',opts.colors],['size','المقاس',opts.sizes],['volume','الحجم',opts.volumes]].forEach(([key,title,values])=>{if(!values?.length)return;const label=document.createElement('label');label.className='kinto-detail-option';label.textContent=title;const select=document.createElement('select');select.dataset.option=key;select.innerHTML='<option value="">اختر '+title+'</option>'+values.map(v=>'<option value="'+String(v).replace(/"/g,'&quot;')+'">'+String(v)+'</option>').join('');label.appendChild(select);options.appendChild(label)});const add=node.querySelector('.kinto-detail-add');add.disabled=!!order?.disabled;add.textContent=order?.disabled?(order.textContent.trim()||'غير متوفر'):'أضف للسلة';refreshVisibleOptions();
  }
  async function verify(card,id,node){
    const version=++requestVersion;
    verified=false;
    const add=node.querySelector('.kinto-detail-add');
    const options=node.querySelector('.kinto-detail-options');
    options.replaceChildren();
    add.disabled=true;
    add.textContent='جارٍ التحقق من التوفر…';
    for(const button of node.querySelectorAll('[data-qty]'))button.disabled=true;
    try{
      const fresh=await window.KintoLocalCartV93.loadStockProduct(id);
      if(version!==requestVersion||card!==sourceCard||!node.classList.contains('open'))return;
      const product=window.KintoLocalStoreCardV3?.getProduct?.(id);
      if(!product||!fresh||String(fresh.id)!==String(id))throw Error('stock');
      Object.assign(product,fresh);
      const description=node.querySelector('.kinto-product-long-description');
      const text=String(product.options?.detailed_description||'').trim();
      description.hidden=!text;
      description.querySelector('.kinto-product-long-description-text').textContent=text;
      for(const button of node.querySelectorAll('[data-qty]'))button.disabled=false;
      configureOptions(node,product,card.querySelector('.local-v3-order'));
      refreshQuantityLimit();
      verified=true;
    }catch{
      if(version!==requestVersion||!node.classList.contains('open'))return;
      options.replaceChildren();
      add.disabled=true;
      add.textContent='تعذر التحقق من التوفر';
      const retry=document.createElement('button');
      retry.type='button';retry.className='kinto-detail-retry';
      retry.style.cssText='padding:10px;border:1px solid #b99b52;border-radius:12px;color:inherit;background:transparent;cursor:pointer';
      retry.textContent='إعادة المحاولة';
      retry.onclick=()=>verify(card,id,node);
      options.append(retry);
    }
  }
  async function open(card){
    const id=card.querySelector('.local-v3-order')?.dataset.pid;
    sourceCard=card;quantity=1;const node=root(),image=card.querySelector('.local-v3-img'),name=card.querySelector('.local-v3-name')?.textContent?.trim()||'منتج',description=card.querySelector('.local-v3-desc')?.textContent?.trim()||'لا يوجد وصف إضافي لهذا المنتج.',price=card.querySelector('.local-v3-price'),rating=card.querySelector('.kinto-rating-summary'),order=card.querySelector('.local-v3-order');node.querySelector('#kintoProductTitle').textContent=name;node.querySelector('.kinto-product-description').textContent=description;const media=node.querySelector('.kinto-product-media'),modalImage=media.querySelector('img');const product=window.KintoLocalStoreCardV3?.getProduct?.(order?.dataset.pid),raw=product?.options||{},arr=v=>Array.isArray(v)?v:(typeof v==='string'&&v.trim()?[v.trim()]:[]),uniq=a=>[...new Set(a.map(x=>String(x||'').trim()).filter(Boolean))];const detailed=String(raw.detailed_description||'').trim(),longDescription=node.querySelector('.kinto-product-long-description');longDescription.hidden=!detailed;longDescription.querySelector('.kinto-product-long-description-text').textContent=detailed;galleryImages=card.kintoGallery?.images||uniq([product?.image_url,image?.currentSrc||image?.src,...arr(raw.images),...arr(raw.image_urls),...arr(raw.gallery)]);galleryIndex=card.kintoGallery?.index||0;modalImage.alt=name;const thumbs=node.querySelector('.kinto-product-thumbs');thumbs.innerHTML=galleryImages.map((src,i)=>'<button type="button" data-gallery-src="'+esc(src)+'" class="'+(i===0?'active':'')+'"><img src="'+esc(src)+'" alt="'+esc(name)+' '+(i+1)+'"></button>').join('');node.classList.toggle('has-gallery',galleryImages.length>1);setGalleryImage(galleryImages[galleryIndex]||'');node.querySelector('.kinto-product-price').innerHTML=price?.innerHTML||'';node.querySelector('.kinto-product-rating span').textContent=rating?.textContent?.trim()||'☆ لا توجد تقييمات';node.querySelector('.kinto-detail-qty strong').textContent='1';syncFavorite();
    let checking,resumeVerified=false;
    const show=()=>{
      node.classList.add('open');document.body.style.overflow='hidden';
      // A browser Forward to the same verified layer restores its selection.
      // An interrupted check must restart; cart submission revalidates stock.
      if(resumeVerified&&sourceCard===card){verified=true;return}
      checking=verify(card,id,node);
      node.dispatchEvent(new CustomEvent('kinto:detail-open',{bubbles:true,detail:{id}}));
    };
    if(!node.classList.contains('open')){
      const overflow=document.body.style.overflow;
      dismissProduct=showLayer(show,()=>{
        resumeVerified=verified&&sourceCard===card;requestVersion++;verified=false;
        node.classList.remove('open');document.body.style.overflow=overflow;
      });
    }else show();
    await checking;
  }

  function refreshVisibleOptions(){
    if(!sourceCard)return;
    const api=window.KintoLocalStoreCardV3,node=root(),order=sourceCard.querySelector('.local-v3-order');
    const product=api?.getProduct?.(order?.dataset.pid);
    if(!product||!api?.visibleProductOptions)return;
    const selects=[...node.querySelectorAll('.kinto-detail-option select')];
    const plural={color:'colors',size:'sizes',volume:'volumes'};
    // Clear choices invalidated by another dimension before rendering the final lists.
    for(let pass=0;pass<3;pass++){
      const selection=Object.fromEntries(selects.map(select=>[select.dataset.option,select.value]));
      const visible=api.visibleProductOptions(product,selection);
      let cleared=false;
      for(const select of selects){
        if(select.value&&!visible[plural[select.dataset.option]]?.includes(select.value)){
          select.value='';cleared=true;
        }
      }
      if(!cleared)break;
    }
    const selection=Object.fromEntries(selects.map(select=>[select.dataset.option,select.value]));
    const visible=api.visibleProductOptions(product,selection);
    let unavailable=!!order?.disabled;
    for(const select of selects){
      const previous=select.value,values=visible[plural[select.dataset.option]]||[];
      const title=select.closest('label')?.childNodes?.[0]?.textContent?.trim()||'الخيار';
      select.innerHTML='<option value="">اختر '+esc(title)+'</option>'+values.map(value=>'<option value="'+esc(value)+'">'+esc(value)+'</option>').join('');
      select.value=values.includes(previous)?previous:'';
      select.disabled=!values.length;
      if(!values.length)unavailable=true;
    }
    const add=node.querySelector('.kinto-detail-add');
    add.disabled=unavailable;
    add.textContent=unavailable?'غير متوفر':'أضف للسلة';
    refreshQuantityLimit();
  }


  function refreshQuantityLimit(){
    if(!sourceCard)return;
    const node=root(),id=sourceCard.querySelector('.local-v3-order')?.dataset.pid;
    const product=window.KintoLocalStoreCardV3?.getProduct?.(id),cart=window.KintoLocalCartV93;
    if(!product||!cart?.stockLimit)return;
    const selection=Object.fromEntries([...node.querySelectorAll('.kinto-detail-option select')].map(select=>[select.dataset.option,select.value]));
    const limit=cart.stockLimit(product,selection,cart.getItems());
    quantity=limit>0?Math.max(1,Math.min(quantity,limit)):1;
    node.querySelector('.kinto-detail-qty strong').textContent=String(quantity);
    node.querySelector('[data-qty="plus"]').disabled=limit<=quantity;
    node.querySelector('[data-qty="minus"]').disabled=quantity<=1;
    if(limit<=0){const add=node.querySelector('.kinto-detail-add');add.disabled=true;add.textContent='غير متوفر'}
  }

  async function submit(){if(!sourceCard||!verified||root().querySelector('.kinto-detail-add').disabled)return;const order=sourceCard.querySelector('.local-v3-order:not(:disabled)');if(!order)return;const selection={color:'',size:'',volume:''};for(const select of root().querySelectorAll('.kinto-detail-option select')){const key=String(select.dataset.option||'');if(!select.value){alert('يرجى اختيار '+(select.closest('label')?.childNodes?.[0]?.textContent?.trim()||'الخيار'));return}selection[key]=select.value}if(await window.KintoLocalStoreCardV3?.addToCart?.(order.dataset.pid,selection,quantity)){close();order.textContent='✓ تمت الإضافة للسلة';setTimeout(()=>{if(order.isConnected&&!order.disabled)order.textContent='عرض التفاصيل والطلب'},900)}}
  function close(){dismissProduct?.()}
  document.addEventListener('click',event=>{if(event.target.closest('.kinto-favorite-btn,.kinto-rating-summary,.local-v3-order,.local-v3-options,.local-v3-qty'))return;const trigger=event.target.closest('#localStoreProductsGrid .local-v3-img-wrap,#localStoreProductsGrid .local-v3-name'),card=trigger?.closest('.local-v3-card[data-product-card]');if(!card)return;event.preventDefault();event.stopImmediatePropagation();open(card)},true);
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&root().classList.contains('open'))close()});
  window.KintoProductModalV145={open,close,showLayer};
})();
