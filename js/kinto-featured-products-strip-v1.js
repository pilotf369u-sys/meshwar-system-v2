/* KINTO featured products — compact framed carousel, isolated storefront UI */
(()=>{'use strict';
const SB='https://hsmmbloouskqdnptiiad.supabase.co',KEY='sb_publishable_6_IDhNRdtxboDuCfBeAulQ_RRrBqpFH';
const params=new URLSearchParams(location.search),storeId=String(params.get('storeId')||'').trim();
if(!storeId)return;
const css=document.createElement('style');css.textContent=`
#kintoFeaturedStrip{display:none;margin:10px 0 15px;padding:0;background:transparent;border:0;box-shadow:none}
#kintoFeaturedStrip[data-ready="1"]{display:block}
#kintoFeaturedStrip .kfs-head{display:flex;align-items:center;gap:6px;margin:0 0 7px;padding:0 3px;color:#ffe08a;font-size:13px;font-weight:900}
#kintoFeaturedStrip .kfs-frame{display:flex;align-items:center;gap:6px;width:100%;padding:7px;border:1.5px solid rgba(229,185,63,.72);border-radius:13px;background:linear-gradient(145deg,rgba(13,65,49,.8),rgba(6,42,32,.8));box-shadow:0 0 0 1px rgba(229,185,63,.10)}
#kintoFeaturedStrip .kfs-row{display:flex;flex:1;min-width:0;gap:8px;overflow-x:auto;scrollbar-width:none;scroll-snap-type:none;padding:1px 1px 3px;-webkit-overflow-scrolling:touch;overscroll-behavior-inline:contain;touch-action:pan-x}
#kintoFeaturedStrip .kfs-row::-webkit-scrollbar{display:none}
#kintoFeaturedStrip .kfs-item{flex:0 0 78px;width:78px;height:78px;padding:3px;border:1.5px solid rgba(229,185,63,.68);border-radius:10px;background:#fff;box-shadow:0 2px 6px rgba(0,0,0,.16);cursor:pointer;overflow:hidden;scroll-snap-align:start;transition:transform .15s ease,border-color .15s ease}
#kintoFeaturedStrip .kfs-item:active{transform:scale(.97);border-color:#ffe08a}
#kintoFeaturedStrip .kfs-item img{display:block;width:100%;height:100%;object-fit:contain}
#kintoFeaturedStrip .kfs-arrow{flex:0 0 27px;width:27px;height:32px;padding:0;border:1px solid rgba(229,185,63,.55);border-radius:8px;background:#123d31;color:#ffe08a;font-size:19px;font-weight:900;line-height:1;cursor:pointer}
#kintoFeaturedStrip .kfs-arrow:disabled{opacity:.28;cursor:default}
#kintoFeaturedStrip .kfs-arrow:focus-visible,#kintoFeaturedStrip .kfs-item:focus-visible{outline:2px solid #ffe08a;outline-offset:2px}
@media(min-width:768px){#kintoFeaturedStrip .kfs-item{flex-basis:84px;width:84px;height:84px}#kintoFeaturedStrip .kfs-frame{padding:8px 10px;gap:9px}}
`;document.head.append(css);
let strip,loaded=false,rowEl=null,autoFrame=0,lastFrame=0,resumeTimer=0,autoPaused=false,loopWidth=0;
const reducedMotion=window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches||false;
function mount(){const grid=document.getElementById('localStoreProductsGrid');if(!grid)return false;
strip=document.getElementById('kintoFeaturedStrip');
if(!strip){strip=document.createElement('section');strip.id='kintoFeaturedStrip';strip.setAttribute('aria-label','منتجات مختارة من المتجر');strip.innerHTML='<h2 class="kfs-head">✨ مختارات المتجر</h2><div class="kfs-frame"><button class="kfs-arrow kfs-prev" type="button" aria-label="المنتجات السابقة">‹</button><div class="kfs-row" role="list"></div><button class="kfs-arrow kfs-next" type="button" aria-label="المنتجات التالية">›</button></div>';grid.parentNode.insertBefore(strip,grid);
const row=strip.querySelector('.kfs-row'),prev=strip.querySelector('.kfs-prev'),next=strip.querySelector('.kfs-next');
rowEl=row;
const pauseAuto=()=>{autoPaused=true;lastFrame=0;if(resumeTimer)clearTimeout(resumeTimer)};
const resumeAuto=()=>{if(resumeTimer)clearTimeout(resumeTimer);resumeTimer=setTimeout(()=>{autoPaused=false;lastFrame=0},2600)};
const tick=now=>{
 if(!strip?.isConnected||!rowEl?.isConnected){cancelAnimationFrame(autoFrame);return}
 if(!autoPaused&&!document.hidden&&!reducedMotion&&loopWidth>rowEl.clientWidth){
  if(lastFrame){const dt=Math.min(40,now-lastFrame);rowEl.scrollLeft-=22*dt/1000;
   if(Math.abs(rowEl.scrollLeft)>=loopWidth-1)rowEl.scrollLeft=0;
  }
  lastFrame=now;
 }else lastFrame=0;
 autoFrame=requestAnimationFrame(tick);
};
strip.addEventListener('mouseenter',pauseAuto);
strip.addEventListener('mouseleave',resumeAuto);
strip.addEventListener('focusin',pauseAuto);
strip.addEventListener('focusout',resumeAuto);
strip.addEventListener('pointerdown',pauseAuto,{passive:true});
strip.addEventListener('touchstart',pauseAuto,{passive:true});
strip.addEventListener('pointerup',resumeAuto,{passive:true});
strip.addEventListener('touchend',resumeAuto,{passive:true});
document.addEventListener('visibilitychange',()=>{lastFrame=0});
if(!reducedMotion)autoFrame=requestAnimationFrame(tick);

const step=()=>Math.max(160,row.clientWidth*.72);
prev.addEventListener('click',()=>row.scrollBy({left:-step(),behavior:'smooth'}));
next.addEventListener('click',()=>row.scrollBy({left:step(),behavior:'smooth'}));
const update=()=>{const max=row.scrollWidth-row.clientWidth;prev.disabled=row.scrollLeft<=2;next.disabled=row.scrollLeft>=max-2};
row.addEventListener('scroll',update,{passive:true});window.addEventListener('resize',update);strip._kfsUpdate=update;
}
return true}
function openProduct(id){const card=[...document.querySelectorAll('.local-v3-card[data-product-card]')].find(x=>String(x.dataset.productCard)===String(id));
if(card&&window.KintoProductModalV145?.open){window.KintoProductModalV145.open(card);return}
const u=new URL(location.href);u.searchParams.set('productId',id);location.href=u.href}
async function load(){if(loaded||!mount())return;loaded=true;
try{const url=SB+'/rest/v1/local_products?select=id,product_name,image_url,store_id,is_featured&store_id=eq.'+encodeURIComponent(storeId)+'&is_featured=eq.true&order=id.asc&limit=1000';
const res=await fetch(url,{cache:'no-store',headers:{apikey:KEY,Authorization:'Bearer '+KEY,Accept:'application/json'}});
if(!res.ok)throw Error('featured fetch '+res.status);const rows=await res.json();
const valid=(Array.isArray(rows)?rows:[]).filter(p=>p.id&&p.image_url);if(!valid.length)return;
const row=strip.querySelector('.kfs-row');
valid.forEach(p=>{const b=document.createElement('button');b.type='button';b.className='kfs-item';b.setAttribute('role','listitem');b.dataset.productId=String(p.id);b.title=String(p.product_name||'عرض المنتج');b.setAttribute('aria-label','فتح '+b.title);const img=document.createElement('img');img.src=String(p.image_url);img.alt=String(p.product_name||'منتج مميز');img.loading='lazy';img.decoding='async';b.append(img);b.addEventListener('click',()=>openProduct(p.id));row.append(b)});
if(valid.length>1&&!reducedMotion){
 const originals=Array.from(row.children);
 originals.forEach(item=>{const clone=item.cloneNode(true);clone.setAttribute('aria-hidden','true');clone.tabIndex=-1;clone.querySelectorAll('img').forEach(img=>img.alt='');clone.addEventListener('click',()=>openProduct(item.dataset.productId));row.append(clone)});
 loopWidth=Array.from(row.children).slice(0,valid.length).reduce((sum,item)=>sum+item.getBoundingClientRect().width,0)+8*(valid.length-1);
}
strip.dataset.ready='1';strip._kfsUpdate?.();
}catch(err){console.warn('KINTO featured carousel:',err);loaded=false}}
const observer=new MutationObserver(()=>{if(!document.getElementById('localStoreProductsGrid'))return;mount();if(!loaded)load()});
observer.observe(document.documentElement,{childList:true,subtree:true});if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',load,{once:true});else load();
})();