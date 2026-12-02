/* KINTO featured products strip — isolated storefront presentation enhancement */
(()=>{'use strict';
const SB='https://hsmmbloouskqdnptiiad.supabase.co',KEY='sb_publishable_6_IDhNRdtxboDuCfBeAulQ_RRrBqpFH';
const params=new URLSearchParams(location.search),storeId=String(params.get('storeId')||'').trim();
if(!storeId)return;
const css=document.createElement('style');css.textContent=`
#kintoFeaturedStrip{display:none;margin:12px 0 16px;padding:12px 13px;border:1px solid rgba(229,185,63,.3);border-radius:17px;background:linear-gradient(135deg,rgba(255,255,255,.075),rgba(255,255,255,.025));}
#kintoFeaturedStrip[data-ready="1"]{display:block}
#kintoFeaturedStrip .kfs-head{display:flex;align-items:center;gap:7px;margin:0 0 10px;color:#ffe08a;font-size:14px;font-weight:900}
#kintoFeaturedStrip .kfs-row{display:flex;gap:12px;overflow-x:auto;padding:2px 1px 7px;scrollbar-width:thin;-webkit-overflow-scrolling:touch}
#kintoFeaturedStrip .kfs-item{flex:0 0 112px;width:112px;height:112px;padding:5px;border:1px solid rgba(229,185,63,.24);border-radius:14px;background:#fff;cursor:pointer;overflow:hidden}
#kintoFeaturedStrip .kfs-item img{display:block;width:100%;height:100%;object-fit:contain}
#kintoFeaturedStrip .kfs-item:focus-visible{outline:3px solid #ffe08a;outline-offset:2px}
@media(min-width:768px){#kintoFeaturedStrip .kfs-item{flex-basis:124px;width:124px;height:124px}}
`;document.head.append(css);
let strip,loaded=false;
function mount(){const grid=document.getElementById('localStoreProductsGrid');if(!grid)return false;
strip=document.getElementById('kintoFeaturedStrip');
if(!strip){strip=document.createElement('section');strip.id='kintoFeaturedStrip';strip.setAttribute('aria-label','منتجات مختارة من المتجر');strip.innerHTML='<h2 class="kfs-head">✨ مختارات المتجر</h2><div class="kfs-row" role="list"></div>';grid.parentNode.insertBefore(strip,grid)}
return true}
function openProduct(id){const card=[...document.querySelectorAll('.local-v3-card[data-product-card]')].find(x=>String(x.dataset.productCard)===String(id));
if(card&&window.KintoProductModalV145?.open){window.KintoProductModalV145.open(card);return}
const u=new URL(location.href);u.searchParams.set('productId',id);location.href=u.href}
async function load(){if(loaded||!mount())return;loaded=true;
try{const url=SB+'/rest/v1/local_products?select=id,product_name,image_url,store_id,is_featured&store_id=eq.'+encodeURIComponent(storeId)+'&is_featured=eq.true&limit=8';
const res=await fetch(url,{cache:'no-store',headers:{apikey:KEY,Authorization:'Bearer '+KEY,Accept:'application/json'}});
if(!res.ok)throw Error('featured fetch '+res.status);const rows=await res.json();
const valid=(Array.isArray(rows)?rows:[]).filter(p=>p.id&&p.image_url).slice(0,8);if(!valid.length)return;
const row=strip.querySelector('.kfs-row');
valid.forEach(p=>{const b=document.createElement('button');b.type='button';b.className='kfs-item';b.setAttribute('role','listitem');b.title=String(p.product_name||'عرض المنتج');b.setAttribute('aria-label','فتح '+b.title);const img=document.createElement('img');img.src=String(p.image_url);img.alt=String(p.product_name||'منتج مميز');img.loading='lazy';img.decoding='async';b.append(img);b.addEventListener('click',()=>openProduct(p.id));row.append(b)});
strip.dataset.ready='1';
}catch(err){console.warn('KINTO featured strip preview:',err);loaded=false}}
const observer=new MutationObserver(()=>{if(!document.getElementById('localStoreProductsGrid'))return;mount();if(!loaded)load()});
observer.observe(document.documentElement,{childList:true,subtree:true});if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',load,{once:true});else load();
})();