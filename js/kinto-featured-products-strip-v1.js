/* KINTO featured products — compact framed carousel, isolated storefront UI */
(()=>{'use strict';
const SB='https://hsmmbloouskqdnptiiad.supabase.co',KEY='sb_publishable_6_IDhNRdtxboDuCfBeAulQ_RRrBqpFH';
const params=new URLSearchParams(location.search),storeId=String(params.get('storeId')||'').trim();
if(!storeId)return;
const css=document.createElement('style');css.textContent=`
#kintoFeaturedStrip{display:none;margin:12px 0 16px;padding:0;background:transparent;border:0;box-shadow:none;isolation:isolate}
#kintoFeaturedStrip[data-ready="1"]{display:block}
#kintoFeaturedStrip .kfs-head{display:flex;align-items:center;gap:7px;margin:0 0 8px;padding:0 3px;color:#f5d985;font-size:13px;font-weight:800;letter-spacing:.15px}
#kintoFeaturedStrip .kfs-frame{position:relative;display:block;width:100%;padding:9px 10px;border:1px solid rgba(220,183,91,.48);border-radius:16px;background:linear-gradient(115deg,rgba(255,255,255,.045),rgba(255,255,255,.012) 42%,rgba(220,183,91,.035)),rgba(5,39,30,.32);box-shadow:inset 0 1px 0 rgba(255,255,255,.07),0 8px 22px rgba(0,0,0,.10);overflow:hidden}
#kintoFeaturedStrip .kfs-row{display:flex;width:100%;min-width:0;gap:9px;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;scroll-snap-type:none;padding:2px 1px 4px;-webkit-overflow-scrolling:touch;overscroll-behavior-inline:contain;touch-action:manipulation;scroll-behavior:auto}
#kintoFeaturedStrip .kfs-row::-webkit-scrollbar{display:none}
#kintoFeaturedStrip .kfs-item{flex:0 0 78px;width:78px;height:78px;padding:3px;border:1px solid rgba(218,190,126,.55);border-radius:12px;background:linear-gradient(145deg,#fff,#f7f5ef);box-shadow:0 3px 12px rgba(0,0,0,.16),inset 0 1px 0 rgba(255,255,255,.9);cursor:pointer;overflow:hidden;scroll-snap-align:start;transition:transform .18s ease,border-color .18s ease,box-shadow .18s ease}
#kintoFeaturedStrip .kfs-item:hover{transform:translateY(-2px);border-color:rgba(245,217,133,.95);box-shadow:0 7px 16px rgba(0,0,0,.2)}
#kintoFeaturedStrip .kfs-item:active{transform:scale(.97);border-color:#ffe08a}
#kintoFeaturedStrip .kfs-item img{display:block;width:100%;height:100%;object-fit:contain}
#kintoFeaturedStrip .kfs-item:focus-visible{outline:2px solid #ffe08a;outline-offset:3px}
@media(min-width:768px){#kintoFeaturedStrip .kfs-item{flex-basis:84px;width:84px;height:84px}#kintoFeaturedStrip .kfs-frame{padding:8px 10px;gap:9px}}
`;document.head.append(css);
let visibility,offset=0;
let strip=null,activeGrid=null,loadedGrid=null,loadToken=0,rowEl=null,autoFrame=0,lastFrame=0,resumeTimer=0,autoPaused=false,loopWidth=0,rtl=true;
const reducedMotion=window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches||false;
function buildStrip(grid){
 strip=document.createElement('section');strip.id='kintoFeaturedStrip';strip.setAttribute('aria-label','منتجات مختارة من المتجر');
 strip.innerHTML='<h2 class="kfs-head">✨ مختارات المتجر</h2><div class="kfs-frame"><div class="kfs-row" role="list"></div></div>';
 grid.parentNode.insertBefore(strip,grid);
 rowEl=strip.querySelector('.kfs-row');rtl=getComputedStyle(rowEl).direction==='rtl';
 const row=rowEl;
 const pauseAuto=()=>{autoPaused=true;offset=0;lastFrame=0;if(resumeTimer)clearTimeout(resumeTimer)};
 const resumeAuto=()=>{if(resumeTimer)clearTimeout(resumeTimer);resumeTimer=setTimeout(()=>{autoPaused=false;lastFrame=0},900)};
 strip.addEventListener('touchcancel',resumeAuto,{passive:true});
 strip.addEventListener('pointercancel',resumeAuto,{passive:true});
 strip._kfsUpdate=()=>{
  visibility?.disconnect();
  if(!('IntersectionObserver' in window)){startAuto();return}
  visibility=new IntersectionObserver(entries=>{
   const entry=entries.at(-1);
   if(entry.target!==strip)return;
   if(entry.isIntersecting)startAuto();
   else {cancelAnimationFrame(autoFrame);autoFrame=lastFrame=0}
  });
  visibility.observe(strip);
 };
 // Do not pause merely because the pointer rests over the carousel; pause only during direct interaction.
 strip.addEventListener('keydown',pauseAuto);strip.addEventListener('keyup',resumeAuto);
 strip.addEventListener('pointerdown',pauseAuto,{passive:true});strip.addEventListener('touchstart',pauseAuto,{passive:true});
 strip.addEventListener('pointerup',resumeAuto,{passive:true});strip.addEventListener('touchend',resumeAuto,{passive:true});
}
function mount(){
 const grid=document.getElementById('localStoreProductsGrid');if(!grid)return false;
 if(activeGrid!==grid){activeGrid=grid;loadedGrid=null;loadToken++;if(strip?.isConnected)strip.remove();strip=null;rowEl=null;loopWidth=0}
 if(!strip||!strip.isConnected){loadedGrid=null;buildStrip(grid)}
 else {rowEl=strip.querySelector('.kfs-row');}
 return true;
}
function openProduct(id){const card=[...document.querySelectorAll('.local-v3-card[data-product-card]')].find(x=>String(x.dataset.productCard)===String(id));
 if(card&&window.KintoProductModalV145?.open){window.KintoProductModalV145.open(card);return}
 const u=new URL(location.href);u.searchParams.set('productId',id);location.href=u.href}
function startAuto(){
 if(autoFrame)return;
 const tick=now=>{
  if(!strip?.isConnected||!rowEl?.isConnected){cancelAnimationFrame(autoFrame);autoFrame=0;return}
  if(!autoPaused&&!document.hidden&&rowEl.scrollWidth>rowEl.clientWidth+2&&loopWidth>0){
   if(lastFrame){const dt=Math.min(40,now-lastFrame),delta=(reducedMotion?12:20)*dt/1000;
    // Carry fractional pixels across frames on devices rounding scrollLeft.
    offset+=delta;
    if(offset>=1){
     const step=Math.floor(offset);offset-=step;
     const position=Math.abs(rowEl.scrollLeft)+step;
     const next=position>=loopWidth && rowEl.scrollWidth-rowEl.clientWidth>=loopWidth ? position-loopWidth : position;
     rowEl.scrollLeft=rtl?-next:next;
    }
   }
   lastFrame=now;
  }else lastFrame=0;
  autoFrame=requestAnimationFrame(tick);
 };
 autoFrame=requestAnimationFrame(tick);
}
async function load(){
 if(!mount())return;
 const grid=activeGrid;if(loadedGrid===grid)return;
 loadedGrid=grid;const token=++loadToken;
 try{
  const url=SB+'/rest/v1/local_products?select=id,product_name,image_url,store_id,is_featured&store_id=eq.'+encodeURIComponent(storeId)+'&is_featured=eq.true&order=id.asc&limit=1000';
  const catalog=await window.kintoOpeningCatalog?.(storeId);
  let rows;
  if(catalog){
   rows=catalog.filter(p=>p.is_featured===true).sort((a,b)=>String(a.id).localeCompare(String(b.id)));
  }else{
   const res=await fetch(url,{cache:'no-store',headers:{apikey:KEY,Authorization:'Bearer '+KEY,Accept:'application/json'}});
   if(!res.ok)throw Error('featured fetch '+res.status);
   rows=await res.json();
  }
  if(token!==loadToken||activeGrid!==grid||!strip?.isConnected)return;
  const valid=(Array.isArray(rows)?rows:[]).filter(p=>p.id&&p.image_url);if(!valid.length){loadedGrid=grid;return}
  const row=strip.querySelector('.kfs-row');row.replaceChildren();
  valid.forEach(p=>{const b=document.createElement('button');b.type='button';b.className='kfs-item';b.setAttribute('role','listitem');b.dataset.productId=String(p.id);b.title=String(p.product_name||'عرض المنتج');b.setAttribute('aria-label','فتح '+b.title);const img=document.createElement('img');img.src=String(p.image_url);img.alt=String(p.product_name||'منتج مميز');img.loading='lazy';img.decoding='async';b.append(img);b.addEventListener('click',()=>openProduct(p.id));row.append(b)});
  // Reveal before measuring: while display:none, getBoundingClientRect() returns zero.
  // The previous order left loopWidth at zero, so autoplay never entered its movement branch.
  strip.dataset.ready='1';
  loopWidth=0;
  if(valid.length>1){
   const originals=Array.from(row.children);const gap=parseFloat(getComputedStyle(row).columnGap)||8;
   loopWidth=originals.reduce((sum,item)=>sum+item.getBoundingClientRect().width,0)+gap*originals.length;
   originals.forEach(item=>{const clone=item.cloneNode(true);clone.setAttribute('aria-hidden','true');clone.tabIndex=-1;clone.querySelectorAll('img').forEach(img=>img.alt='');clone.addEventListener('click',()=>openProduct(item.dataset.productId));row.append(clone)});
  }
  strip._kfsUpdate?.();
 }catch(err){console.warn('KINTO featured carousel:',err);if(token===loadToken){loadedGrid=grid}}
}
const observer=new MutationObserver(()=>{const grid=document.getElementById('localStoreProductsGrid');if(!grid)return;if(grid!==activeGrid||!strip?.isConnected){if(!mount())return;load()}});
observer.observe(document.documentElement,{childList:true,subtree:true});
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',load,{once:true});else load();
document.addEventListener('visibilitychange',()=>{lastFrame=0});
})();