/* KINTO V140 — published storefront reviews; isolated from cart and ordering. */
(()=>{'use strict';
const URL='https://hsmmbloouskqdnptiiad.supabase.co',KEY='sb_publishable_6_IDhNRdtxboDuCfBeAulQ_RRrBqpFH',PAGE=8;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
function reviewImageUrl(i){if(i?.data_url)return i.data_url;const path=String(i?.storage_path||'');return path?`${URL}/storage/v1/object/public/product-review-images/${path.split('/').map(encodeURIComponent).join('/')}`:''}
let activeProduct='',offset=0,requestId=0;
function visitorToken(){const key='kinto_review_helpful_visitor_v141';let value=localStorage.getItem(key);if(!value){value=`${crypto.randomUUID()}${crypto.randomUUID()}`;localStorage.setItem(key,value)}return value}
async function rpc(name,body){const r=await fetch(`${URL}/rest/v1/rpc/${name}`,{method:'POST',cache:'no-store',headers:{apikey:KEY,Authorization:`Bearer ${KEY}`,'Content-Type':'application/json'},body:JSON.stringify(body)});if(!r.ok)throw new Error(await r.text()||`HTTP ${r.status}`);return r.json()}
function modal(){let root=document.getElementById('kintoStoreReviewsModal');if(root)return root;root=document.createElement('div');root.id='kintoStoreReviewsModal';root.className='kinto-reviews-modal';root.innerHTML=`<section class="kinto-reviews-dialog" role="dialog" aria-modal="true" aria-labelledby="kintoReviewsTitle"><header class="kinto-reviews-head"><h2 id="kintoReviewsTitle">تقييمات المنتج</h2><button class="kinto-reviews-close" type="button" aria-label="إغلاق">×</button></header><div id="kintoReviewsSummary" class="kinto-reviews-summary"></div><div id="kintoReviewsList" class="kinto-reviews-list"></div><nav id="kintoReviewsPager" class="kinto-reviews-pager"></nav></section><div class="kinto-review-lightbox" role="dialog" aria-modal="true" aria-label="معاينة صورة التقييم"><button type="button" class="kinto-lightbox-close" aria-label="إغلاق الصورة">×</button><img alt="صورة التقييم بالحجم الكامل"></div>`;document.body.appendChild(root);root.addEventListener('click',e=>{const image=e.target.closest('[data-review-lightbox]');if(image){openImage(image.src);return}const helpful=e.target.closest('[data-helpful-review]');if(helpful){toggleHelpful(helpful);return}if(e.target.closest('.kinto-lightbox-close')||e.target.classList.contains('kinto-review-lightbox')){closeImage();return}if(e.target===root||e.target.closest('.kinto-reviews-close'))close()});root.querySelector('#kintoReviewsPager').addEventListener('click',e=>{const b=e.target.closest('[data-offset]');if(!b||b.disabled)return;offset=Number(b.dataset.offset)||0;loadDetails()});return root}
let dismissReviews,dismissImage;
function layer(node,button){
 const overflow=document.body.style.overflow,focus=document.activeElement;
 const show=()=>{
  node.classList.add('open');
  document.body.style.overflow='hidden';
  node.querySelector(button)?.focus({preventScroll:true});
 };
 const hide=()=>{
  node.classList.remove('open');
  document.body.style.overflow=overflow;
  if(focus?.isConnected)focus.focus({preventScroll:true});
 };
 const register=window.KintoProductModalV145?.showLayer;
 if(register)return register(show,hide);
 show();
 return hide;
}
function close(){dismissReviews?.()}
function openImage(src){
 const box=modal().querySelector('.kinto-review-lightbox');
 box.querySelector('img').src=src;
 if(!box.classList.contains('open'))dismissImage=layer(box,'.kinto-lightbox-close');
}
function closeImage(){dismissImage?.()}
async function open(productId,name){
 if(modal().classList.contains('open'))return;
 activeProduct=productId;
 offset=0;
 dismissReviews=layer(modal(),'.kinto-reviews-close');
 document.getElementById('kintoReviewsTitle').textContent=`تقييمات ${name||'المنتج'}`;await loadDetails()}
async function loadDetails(){const request=++requestId;const list=document.getElementById('kintoReviewsList'),summary=document.getElementById('kintoReviewsSummary');list.innerHTML='<div>جاري تحميل التقييمات المنشورة…</div>';try{const d=await rpc('product_reviews_public_v141',{p_product_id:activeProduct,p_visitor_token:visitorToken(),p_limit:PAGE,p_offset:offset}),items=Array.isArray(d?.items)?d.items:[],count=Number(d?.count||0),avg=Number(d?.average_rating||0);if(request!==requestId)return;summary.textContent=`★ ${avg.toFixed(1)} من 5 · ${count} تقييم موثّق`;list.innerHTML=items.map(x=>`<article class="kinto-review-item"><div class="kinto-review-meta"><b>${esc(x.customer_name)}</b><span class="kinto-review-stars">${'★'.repeat(Number(x.rating)||0)}${'☆'.repeat(5-(Number(x.rating)||0))}</span></div>${x.comment?`<p>${esc(x.comment)}</p>`:''}<div class="kinto-review-images">${(x.images||[]).map(i=>`<img data-review-lightbox src="${esc(reviewImageUrl(i))}" alt="صورة التقييم — اضغط للتكبير" loading="lazy">`).join('')}</div><button type="button" class="kinto-helpful-btn ${x.liked?'liked':''}" data-helpful-review="${esc(x.id)}">${x.liked?'♥':'♡'} مفيد <span>${Number(x.helpful_count||0)}</span></button></article>`).join('')||'<div>لا توجد تقييمات منشورة لهذا المنتج بعد.</div>';const page=Math.floor(offset/PAGE)+1,pages=Math.max(1,Math.ceil(count/PAGE));document.getElementById('kintoReviewsPager').innerHTML=`<button data-offset="${Math.max(0,offset-PAGE)}" ${offset===0?'disabled':''}>السابق</button><span>${page} / ${pages}</span><button data-offset="${offset+PAGE}" ${offset+PAGE>=count?'disabled':''}>التالي</button>`}catch(e){if(request!==requestId)return;list.innerHTML=`<div>تعذر تحميل التقييمات: ${esc(e.message||e)}</div>`}}
async function toggleHelpful(button){if(button.disabled)return;button.disabled=true;try{const d=await rpc('product_review_helpful_toggle_v141',{p_review_id:button.dataset.helpfulReview,p_visitor_token:visitorToken()});button.classList.toggle('liked',!!d.liked);button.innerHTML=`${d.liked?'♥':'♡'} مفيد <span>${Number(d.helpful_count||0)}</span>`}catch(e){console.warn('Helpful vote failed',e)}finally{button.disabled=false}}
async function decorate(){const cards=[...document.querySelectorAll('#localStoreProductsGrid .local-v3-card[data-product-card]')],pending=cards.filter(c=>!c.dataset.reviewsV140);if(!pending.length)return;pending.forEach(c=>c.dataset.reviewsV140='loading');try{const ids=pending.map(c=>c.dataset.productCard),rows=await rpc('product_review_summaries_v140',{p_product_ids:ids}),map=new Map((rows||[]).map(x=>[String(x.product_id),x]));pending.forEach(card=>{const x=map.get(String(card.dataset.productCard)),count=Number(x?.review_count||0),avg=Number(x?.average_rating||0),button=document.createElement('button');button.type='button';button.className='kinto-rating-summary';button.dataset.reviewProduct=card.dataset.productCard;button.setAttribute('aria-label',count?`عرض ${count} تقييم للمنتج`:'استعراض تقييمات المنتج');button.innerHTML=count?`<span class="kinto-rating-stars">★ ${avg.toFixed(1)}</span><span class="kinto-rating-count">(${count})</span><span class="kinto-rating-cta">عرض التقييمات ←</span>`:'<span class="kinto-rating-empty">☆ لا توجد تقييمات</span><span class="kinto-rating-cta">استعراض ←</span>';const price=card.querySelector('.local-v3-price');
if(price){
 const row=document.createElement('div');
 row.className='kinto-card-summary';
 if(!count)button.querySelector('.kinto-rating-empty').textContent='☆ (0)';
 button.setAttribute('aria-label',count?`عرض التقييمات، ${avg.toFixed(1)} من 5، عدد التقييمات ${count}`:'عرض التقييمات، لا توجد تقييمات');
 price.before(row);
 row.append(price,button);
}else card.querySelector('.local-v3-desc')?.insertAdjacentElement('afterend',button);
card.dataset.reviewsV140='ready'})}catch(e){console.warn('Store review summaries unavailable',e);pending.forEach(c=>delete c.dataset.reviewsV140)}}
document.addEventListener('click',e=>{const direct=e.target.closest('[data-review-product]'),preview=e.target.closest('.local-v3-img-wrap,.local-v3-name'),card=(direct||preview)?.closest('[data-product-card]');if(!card)return;e.preventDefault();e.stopPropagation();open(card.dataset.productCard,card.querySelector('.local-v3-name')?.textContent)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&modal().classList.contains('open')){e.stopImmediatePropagation();const lightbox=modal().querySelector('.kinto-review-lightbox');if(lightbox.classList.contains('open'))closeImage();else close()}},true);
function start(){modal();decorate();const grid=document.getElementById('localStoreProductsGrid');if(!grid)return setTimeout(start,120);new MutationObserver(()=>queueMicrotask(decorate)).observe(grid,{childList:true})}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
