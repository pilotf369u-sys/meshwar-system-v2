const SUPABASE_URL='https://hsmmbloouskqdnptiiad.supabase.co';
const SUPABASE_KEY='sb_publishable_6_IDhNRdtxboDuCfBeAulQ_RRrBqpFH';
const CACHE_PREFIX='meshwar_local_store_cache_v3_';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
const fmt=v=>Number(v||0).toLocaleString('en-US',{maximumFractionDigits:0});
const Pricing=window.MeshwarLocalPricing||{ceilNumber:v=>Math.ceil(Number(v)),commissionFraction:r=>{const n=Number(r);return Number.isFinite(n)&&n>=0&&n<100?n/100:.10},customerPriceUSD:(v,r)=>Number(v)/(1-(Number.isFinite(Number(r))&&Number(r)>=0&&Number(r)<100?Number(r):10)/100),customerPriceLocal:(v,r,x)=>Math.ceil((Number(v)/(1-(Number.isFinite(Number(r))&&Number(r)>=0&&Number(r)<100?Number(r):10)/100)*Number(x||1))/250)*250,discountPercent:(b,d)=>Math.max(1,Math.min(99,Math.round(((Number(b)-Number(d))/Number(b))*100)))};
const ceilPrice=Pricing.ceilNumber;
const placeholder='data:image/svg+xml;charset=UTF-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420"><rect width="100%" height="100%" fill="#0f172a"/><text x="50%" y="50%" fill="#94a3b8" font-family="Arial" font-size="34" text-anchor="middle">PRODUCT</text></svg>');

const style=document.createElement('style');
style.textContent=`
#localStoreProductsGrid{display:grid!important;grid-template-columns:repeat(auto-fill,minmax(min(280px,100%),1fr))!important;gap:18px!important;align-items:stretch!important;grid-auto-rows:auto!important;overflow:visible!important;width:100%!important}
.local-v3-card{position:relative!important;display:flex!important;flex-direction:column!important;height:auto!important;min-width:0!important;overflow:hidden!important;border-radius:18px!important;border:1px solid rgba(251,191,36,.28)!important;background:rgba(255,255,255,.72)!important;box-shadow:0 12px 34px rgba(15,23,42,.08)!important}
html.dark .local-v3-card{background:rgba(255,255,255,.06)!important;box-shadow:none!important}
.local-v3-img-wrap{width:100%!important;height:200px!important;display:flex!important;align-items:center!important;justify-content:center!important;background:rgba(255,255,255,.03)!important;padding:10px!important;box-sizing:border-box!important;overflow:hidden!important}
.local-v3-img{display:block!important;width:auto!important;height:auto!important;max-width:100%!important;max-height:100%!important;object-fit:contain!important;border-radius:0!important;margin:0!important;padding:0!important;background:transparent!important}
.local-v3-body{display:flex!important;flex-direction:column!important;flex:1 1 auto!important;padding:15px!important;min-height:220px!important;text-align:right!important}
.local-v3-name{font-size:1.1rem!important;font-weight:900!important;color:#1e293b!important;margin-bottom:6px!important}.local-v3-desc{font-size:.9rem!important;color:#475569!important;font-weight:600!important;line-height:1.55!important;min-height:22px!important;margin-top:4px!important}html.dark .local-v3-name{color:#f8fafc!important}html.dark .local-v3-desc{color:#cbd5e1!important}
.local-v3-options{display:grid!important;gap:9px!important;margin-top:12px!important}.local-v3-option-label{display:grid!important;gap:5px!important;font-size:12px!important;font-weight:900!important;color:#334155!important}.local-v3-option-select{width:100%!important;min-height:42px!important;border:1px solid rgba(148,163,184,.38)!important;border-radius:10px!important;background:#fff!important;color:#1e293b!important;padding:8px 10px!important;font-weight:700!important;outline:none!important}.local-v3-option-select:focus{border-color:#d4af37!important;box-shadow:0 0 0 3px rgba(212,175,55,.12)!important}html.dark .local-v3-option-label{color:#e2e8f0!important}html.dark .local-v3-option-select{background:#0f172a!important;color:#f8fafc!important;border-color:rgba(148,163,184,.28)!important}
.local-v3-qty{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:10px!important;margin-top:12px!important;padding:9px 10px!important;border:1px solid rgba(212,175,55,.28)!important;border-radius:12px!important}.local-v3-qty-label{font-size:12px!important;font-weight:900!important;color:#334155!important}.local-v3-qty-controls{display:flex!important;align-items:center!important;gap:8px!important}.local-v3-qty-btn{width:34px!important;height:34px!important;border-radius:9px!important;border:1px solid rgba(212,175,55,.45)!important;background:rgba(212,175,55,.12)!important;color:#8a6500!important;font-size:20px!important;font-weight:900!important;cursor:pointer!important}.local-v3-qty-value{min-width:34px!important;text-align:center!important;font-weight:900!important;color:#1e293b!important}html.dark .local-v3-qty-label,html.dark .local-v3-qty-value{color:#f8fafc!important}html.dark .local-v3-qty-btn{color:#fbbf24!important;background:rgba(212,175,55,.08)!important}
.local-v3-low-stock{margin-top:10px!important;padding:9px 10px!important;border-radius:10px!important;border:1px solid #fb923c!important;background:linear-gradient(135deg,rgba(251,146,60,.18),rgba(245,158,11,.10))!important;color:#c2410c!important;font-size:12px!important;font-weight:900!important;text-align:center!important}html.dark .local-v3-low-stock{color:#fdba74!important}
.local-v3-sold-out{margin-top:10px!important;padding:9px 10px!important;border-radius:10px!important;border:1px solid rgba(148,163,184,.38)!important;background:rgba(100,116,139,.10)!important;color:#64748b!important;font-size:12px!important;font-weight:900!important;text-align:center!important}
.local-v3-price{margin-top:12px!important;padding:12px!important;border-radius:12px!important;background:rgba(14,165,233,.10)!important;border:1px solid rgba(56,189,248,.24)!important}.local-v3-old-row{display:block!important;margin-bottom:10px!important;padding-bottom:8px!important;border-bottom:1px solid rgba(148,163,184,.16)!important}.local-v3-old{display:inline-block!important;color:#94a3b8!important;font-size:12px!important;text-decoration:line-through!important;text-decoration-thickness:2px!important;text-decoration-color:#94a3b8!important}.local-v3-discount-badge{position:absolute!important;top:14px!important;right:-34px!important;z-index:4!important;display:flex!important;align-items:center!important;justify-content:center!important;min-width:150px!important;padding:7px 16px!important;background:linear-gradient(90deg,#dc2626,#f97316)!important;color:#fff!important;font-size:13px!important;font-weight:900!important;letter-spacing:.2px!important;box-shadow:0 6px 18px rgba(239,68,68,.42)!important;white-space:nowrap!important;transform:rotate(35deg)!important}.local-v3-local{font-size:21px!important;font-weight:900!important;color:#b8860b!important}html.dark .local-v3-local{color:#fbbf24!important}.local-v3-note{display:block!important;margin-top:6px!important;color:#64748b!important;font-size:11px!important;font-weight:600!important;line-height:1.45!important}html.dark .local-v3-note{color:#cbd5e1!important}.local-v3-money{direction:ltr!important;unicode-bidi:isolate!important;display:inline-block!important;white-space:nowrap!important}
.local-v3-order{display:inline-flex!important;width:100%!important;min-height:48px!important;margin-top:16px!important;padding:10px!important;align-items:center!important;justify-content:center!important;gap:0!important;border-radius:8px!important;border:none!important;background:linear-gradient(135deg,#D4AF37,#c49a22)!important;color:#111827!important;font-weight:900!important;font-size:1rem!important;cursor:pointer!important;box-shadow:0 4px 14px rgba(212,175,55,.28)!important;transition:transform .2s ease,box-shadow .2s ease,filter .2s ease!important}.local-v3-order:hover{transform:translateY(-2px)!important;box-shadow:0 8px 22px rgba(212,175,55,.36)!important;filter:brightness(1.06)!important}.local-v3-order:disabled{opacity:1!important;cursor:not-allowed!important;background:#94a3b8!important;color:#e2e8f0!important;box-shadow:none!important;transform:none!important}.local-v3-order::before,.local-v3-order::after{content:none!important;display:none!important}
.local-v3-state{grid-column:1/-1!important;padding:28px 18px!important;border-radius:16px!important;border:1px solid rgba(148,163,184,.18)!important;background:rgba(15,23,42,.38)!important;color:#cbd5e1!important;text-align:center!important}.local-v3-debug-error{grid-column:1/-1!important;padding:20px!important;border-radius:14px!important;border:1px solid rgba(248,113,113,.35)!important;background:rgba(127,29,29,.16)!important;color:#fca5a5!important;text-align:center!important;white-space:pre-wrap!important;overflow-wrap:anywhere!important}.local-v3-retry{margin-top:12px!important;padding:9px 16px!important;border-radius:10px!important;border:1px solid rgba(56,189,248,.45)!important;background:rgba(14,165,233,.16)!important;color:#e0f2fe!important;font-weight:800!important;cursor:pointer!important}.local-v3-cache-note{grid-column:1/-1!important;margin-bottom:-6px!important;color:#fbbf24!important;font-size:11px!important;text-align:center!important}
@media(max-width:640px){#localStoreProductsGrid{grid-template-columns:1fr!important;gap:14px!important}.local-v3-img-wrap{height:180px!important}.local-v3-body{padding:13px!important}}
`;
document.head.appendChild(style);

const commissionRate=s=>Pricing.commissionFraction(s?.commission_rate);
const exchangeRate=s=>{const n=Number(s?.exchange_rate);return Number.isFinite(n)&&n>0?n:1};
const vendorPrice=p=>{const n=Number(p?.discount_price??p?.base_price);return Number.isFinite(n)&&n>=0?n:null};
const rawOptions=v=>{if(!v)return{};if(typeof v==='object'&&!Array.isArray(v))return v;try{const x=JSON.parse(v);return x&&typeof x==='object'&&!Array.isArray(x)?x:{}}catch{return{}}};
const cleanOptionArray=v=>{const source=Array.isArray(v)?v:[v];return[...new Set(source.flatMap(x=>String(x??'').split(/[,،\r\n]+/)).map(x=>x.trim()).filter(Boolean))]};
const productOptions=p=>{const o=rawOptions(p?.options);return{colors:cleanOptionArray(o.colors),sizes:cleanOptionArray(o.sizes),volumes:cleanOptionArray(o.volumes)}};

// Customer visibility only: blank/missing quantities retain total-stock fallback.
function visibleProductOptions(product,selection={}){
  const lists=productOptions(product),options=rawOptions(product?.options);
  const variants=rawOptions(options.variant_stock),matrix=rawOptions(options.matrix_stock);
  const dimensions=[['color','colors'],['size','sizes'],['volume','volumes']];
  const active=dimensions.filter(([,plural])=>lists[plural].length);
  const zero=value=>value!==null&&value!==undefined&&String(value).trim()!==''&&Number.isFinite(Number(value))&&Number(value)===0;
  const variantZero=(key,plural,value)=>zero(rawOptions(variants[key]||variants[plural])[value]);
  const compatible=(candidateKey,candidate)=>{
    const chosen={};
    const search=index=>{
      if(index===active.length){
        if(active.length<2)return true;
        const key=dimensions.map(([dim])=>chosen[dim]||'').filter(Boolean).join('_');
        return !zero(matrix[key]);
      }
      const [key,plural]=active[index];
      const values=key===candidateKey?[candidate]:(selection[key]?[selection[key]]:lists[plural]);
      return values.some(value=>{
        if(!lists[plural].includes(value)||variantZero(key,plural,value))return false;
        chosen[key]=value;
        return search(index+1);
      });
    };
    return search(0);
  };
  return Object.fromEntries(dimensions.map(([key,plural])=>[
    plural,lists[plural].filter(value=>!variantZero(key,plural,value)&&compatible(key,value))
  ]));
}
function hasVisibleProductOptions(product){
  const original=productOptions(product),visible=visibleProductOptions(product);
  return Object.keys(original).every(key=>!original[key].length||visible[key].length>0);
}

const optionSelect=(pid,key,label,values)=>values.length?`<label class="local-v3-option-label">${esc(label)}<select class="local-v3-option-select" data-option="${esc(key)}" data-pid="${esc(pid)}"><option value="">اختر ${esc(label)}</option>${values.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join('')}</select></label>`:'';
const storedPricing=(p,s)=>{const snap=rawOptions(p?.options).pricing;if(!snap||snap.pricing_version!=='iqd_ceil_250_v2')return null;const vendor=vendorPrice(p),commission=Number(s?.commission_rate),rate=exchangeRate(s);if(vendor===null)return null;const sameVendor=Number(snap.vendor_price_usd)===Number(vendor),sameCommission=Number(snap.commission_rate)===(Number.isFinite(commission)&&commission>=0&&commission<100?commission:10),sameRate=Number(snap.exchange_rate)===Number(rate);return sameVendor&&sameCommission&&sameRate?snap:null};
const customerPriceUsd=(p,s)=>{const snap=storedPricing(p,s);if(snap&&Number.isFinite(Number(snap.customer_price_usd)))return Number(snap.customer_price_usd);const v=vendorPrice(p);return v===null?null:Pricing.customerPriceUSD(v,s?.commission_rate)};
const customerPriceIqd=(p,s)=>{if(Pricing.storefrontPriceIqd)return Pricing.storefrontPriceIqd(p,s);const snap=storedPricing(p,s);if(snap&&Number.isFinite(Number(snap.customer_price_local)))return ceilPrice(snap.customer_price_local);const v=vendorPrice(p);return v===null?null:Pricing.customerPriceLocal(v,s?.commission_rate,exchangeRate(s))};
const oldCustomerPriceIqd=(p,s)=>{if(p.discount_price==null||p.base_price==null||Number(p.discount_price)>=Number(p.base_price))return null;return Pricing.customerPriceLocal(Number(p.base_price),s?.commission_rate,exchangeRate(s),s?.fixed_price_addition)};
const iqdLabel=v=>`IQD ${fmt(v)}`;

async function restRequest(path,{method='GET',body=null,timeout=3000,returnRepresentation=false}={}){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),timeout);
  try{
    const res=await fetch(`${SUPABASE_URL}/rest/v1/${path}`,{
      method,
      signal:controller.signal,
      mode:'cors',
      cache:'no-store',
      headers:{'apikey':SUPABASE_KEY,'Authorization':`Bearer ${SUPABASE_KEY}`,'Accept':'application/json','Content-Type':'application/json',...(['POST','PATCH'].includes(method)?{'Prefer':returnRepresentation?'return=representation':'return=minimal'}:{})},
      body:body==null?null:JSON.stringify(body)
    });
    if(!res.ok){const text=await res.text().catch(()=>res.statusText);throw new Error(`Supabase REST ${res.status}: ${text||res.statusText}`)}
    if(res.status===204)return null;
    const text=await res.text();try{return text?JSON.parse(text):null}catch{throw new Error('استجابة Supabase ليست JSON صالحاً: '+text.slice(0,300))}
  }catch(e){if(e?.name==='AbortError')throw new Error('انتهت مهلة الاتصال بعد '+timeout/1000+' ثوانٍ.');throw e}finally{clearTimeout(timer)}
}

function cacheKey(storeId){return CACHE_PREFIX+String(storeId)}
function saveCache(storeId,store,products){try{localStorage.setItem(cacheKey(storeId),JSON.stringify({store,products,savedAt:Date.now()}))}catch{}}
function readCache(storeId){try{const v=JSON.parse(localStorage.getItem(cacheKey(storeId))||'null');return v&&v.store&&Array.isArray(v.products)?v:null}catch{return null}}

let startup=window.kintoStoreStart;
async function fetchStoreBundle(storeId){
  const encoded=encodeURIComponent(storeId);
  const initial=startup;
  startup=null;
  if(initial)delete window.kintoStoreStart;
  let stores,products;
  if(initial?.id===storeId){
    const [info,list]=await Promise.all([initial.store,initial.products]);
    if(info.error)throw info.error;
    stores=info.data;
    products=list.data;
  }else{
    [stores,products]=await Promise.all([restRequest(`kinto_local_stores_public_v1?select=id,store_name,commission_rate,exchange_rate,fixed_price_addition,status&id=eq.${encoded}&status=eq.active&limit=1`,{timeout:12000}),restRequest(`local_products?select=id,product_name,image_url,description,base_price,discount_price,stock_quantity,low_stock_threshold,is_out_of_stock,options&store_id=eq.${encoded}&order=created_at.desc`,{timeout:12000})]);
  }
  const store=Array.isArray(stores)?stores[0]:null;
  if(Array.isArray(stores)&&!store) return {inactive:true};
  if(!store||String(store.id)!==storeId||!Array.isArray(products))throw Error('Incomplete store response');
  return {store,products};
}

function renderCards(grid,store,products,{fromCache=false}={}){
  const cards=(products||[]).map((p,index)=>{
    const base=Number(p.base_price),discount=Number(p.discount_price),hasDiscount=p.discount_price!==null&&p.discount_price!==''&&Number.isFinite(base)&&Number.isFinite(discount)&&base>0&&discount>=0&&discount<base;
    const hasStock=p.stock_quantity!==null&&p.stock_quantity!==undefined&&p.stock_quantity!=='';const stock=hasStock?Math.max(0,Math.floor(Number(p.stock_quantity)||0)):null;
    const iqd=customerPriceIqd(p,store),oldIqd=hasDiscount?oldCustomerPriceIqd(p,store):null,unavailable=!!p.is_out_of_stock||(hasStock&&stock===0)||!hasVisibleProductOptions(p)||iqd===null;
    const opts=visibleProductOptions(p),optionsHtml=[optionSelect(p.id,'color','اللون',opts.colors),optionSelect(p.id,'size','المقاس',opts.sizes),optionSelect(p.id,'volume','الحجم',opts.volumes)].filter(Boolean).join('');
    const old=hasDiscount&&oldIqd!==null?`<div class="local-v3-old-row"><span class="local-v3-old" dir="ltr" style="text-decoration: line-through !important; -webkit-text-decoration-line: line-through !important; color: #94a3b8 !important; font-size: 0.85rem; display: inline-block; direction:ltr; unicode-bidi:isolate;">${esc(iqdLabel(oldIqd))}</span></div>`:'';
    const discountPct=hasDiscount?Pricing.discountPercent(base,discount):null;const badge=discountPct!==null?`<span class="local-v3-discount-badge">خصم ${esc(discountPct)}%</span>`:'';
    const stockNotice=unavailable?'<div class="local-v3-sold-out">نفدت الكمية</div>':hasStock&&stock>0&&stock<=3?`<div class="local-v3-low-stock">🔥 سارع بالطلب، متبقي ${esc(stock)} قطع فقط!</div>`:'';
    return `<article class="local-v3-card" data-product-card="${esc(p.id)}" data-product-store-id="${esc(store.id)}" data-stock="${hasStock?esc(stock):''}">${badge}<div class="local-v3-img-wrap"><img class="local-v3-img" decoding="async" fetchpriority="${index<2?'high':'auto'}" loading="${index<4?'eager':'lazy'}" src="${esc(p.image_url||placeholder)}" onerror="this.onerror=null;this.src='${esc(placeholder)}'" alt="${esc(p.product_name||'منتج')}"></div><div class="local-v3-body"><div class="local-v3-name">${esc(p.product_name||'منتج')}</div><div class="local-v3-desc">${esc(p.description||'')}</div>${stockNotice}<div class="local-v3-price">${unavailable?'غير متوفر':`${old}<div class="local-v3-local"><span class="local-v3-money" dir="ltr">${esc(iqdLabel(iqd))}</span></div><small class="local-v3-note">السعر للقطعة — التوصيل يحدد لاحقاً</small>`}</div><button type="button" class="local-v3-order" ${unavailable?'disabled':''} data-pid="${esc(p.id)}">${unavailable?'نفدت الكمية':'أضف للسلة'}</button></div></article>`;
  }).join('');
  grid.innerHTML=`${fromCache?'<div class="local-v3-cache-note">يتم عرض نسخة محفوظة مؤقتاً بسبب تعذر الاتصال المباشر.</div>':''}${cards||'<div class="local-v3-state">لا توجد منتجات مضافة لهذا المتجر حالياً.</div>'}`;
  grid.querySelectorAll('[data-product-card]').forEach(card=>card.addEventListener('click',e=>{const action=e.target?.dataset?.qtyAction;if(!action)return;const valueEl=card.querySelector('[data-qty-value]');if(!valueEl)return;const stockRaw=card.dataset.stock,current=Math.max(1,Number(valueEl.textContent)||1),max=stockRaw===''?99:Math.max(1,Number(stockRaw)||1);valueEl.textContent=String(action==='plus'?Math.min(max,current+1):Math.max(1,current-1))}));
  const addToCart=async(productId,selection={},requestedQuantity=1)=>{
    let fresh;try{fresh=await window.KintoLocalCartV93.loadStockProduct(productId)}catch(error){alert(error.message||'تعذر التحقق من المخزون.');return false}
    const cached=(products||[]).find(x=>String(x.id)===String(productId));if(cached)Object.assign(cached,fresh);
    const p=(products||[]).find(x=>String(x.id)===String(productId));if(!p)return false;const opts=productOptions(p);
    for(const [key,values,label] of [['color',opts.colors,'اللون'],['size',opts.sizes,'المقاس'],['volume',opts.volumes,'الحجم']]){if(values.length&&!String(selection[key]||'').trim()){alert('يرجى اختيار '+label+' قبل الإضافة للسلة.');return false}}
    const visible=visibleProductOptions(p,selection);
    if(p.is_out_of_stock||(p.stock_quantity!=null&&p.stock_quantity!==''&&Number(p.stock_quantity)===0)||!hasVisibleProductOptions(p)||[['color','colors'],['size','sizes'],['volume','volumes']].some(([key,plural])=>opts[plural].length&&!visible[plural].includes(String(selection[key]||'')))){
      alert('الخيار المحدد غير متوفر حاليًا.');return false;
    }
    requestedQuantity=Math.max(1,Math.floor(Number(requestedQuantity)||1));const cart=window.KintoLocalCartV93,unitIqd=customerPriceIqd(p,store),oldUnitIqd=oldCustomerPriceIqd(p,store);if(!cart||typeof cart.add!=='function'){alert('سلة المتاجر المحلية غير جاهزة. أعد تحميل الصفحة.');return false}if(unitIqd===null){alert('سعر المنتج غير صالح.');return false}try{cart.add({stock_product:p,store_id:store.id,store_name:store.store_name||'',product_id:String(p.id),product_name:p.product_name||'',image_url:p.image_url||'',selected_options:{color:String(selection.color||''),size:String(selection.size||''),volume:String(selection.volume||'')},quantity:requestedQuantity,unit_price_local:ceilPrice(unitIqd),old_unit_price_local:oldUnitIqd!==null?ceilPrice(oldUnitIqd):null,currency:'IQD',fixed_price_addition:Pricing.fixedPriceAddition?.(store.fixed_price_addition)||0});return true}catch(error){alert(error.message||'الكمية تتجاوز المخزون المتاح.');return false}
  };
  window.KintoLocalStoreCardV3={getProduct:productId=>(products||[]).find(x=>String(x.id)===String(productId))||null,productOptions,visibleProductOptions,addToCart};
  grid.querySelectorAll('.local-v3-order[data-pid]').forEach(btn=>btn.addEventListener('click',async()=>{if(await addToCart(btn.dataset.pid,{},1)){btn.textContent='✓ تمت الإضافة للسلة';setTimeout(()=>{if(btn.isConnected&&!btn.disabled)btn.textContent='أضف للسلة'},900)}}));
}

async function reserveStock(productId,requestedQuantity){
  const liveRows=await restRequest(`local_products?select=id,stock_quantity,is_out_of_stock&id=eq.${encodeURIComponent(productId)}&limit=1`,{timeout:3000});const live=Array.isArray(liveRows)?liveRows[0]:null;
  if(!live)throw new Error('تعذر التحقق من مخزون المنتج.');const hasStock=live.stock_quantity!==null&&live.stock_quantity!==undefined&&live.stock_quantity!=='';
  if(!hasStock)return{managed:false,previous:null,next:null};const previous=Math.max(0,Math.floor(Number(live.stock_quantity)||0));
  if(live.is_out_of_stock||previous<requestedQuantity)throw new Error(previous<=0?'نفذت الكمية لهذا المنتج.':`الكمية المتاحة حالياً ${previous} فقط.`);
  const next=previous-requestedQuantity;const updated=await restRequest(`local_products?id=eq.${encodeURIComponent(productId)}&stock_quantity=eq.${previous}`,{method:'PATCH',body:{stock_quantity:next,is_out_of_stock:next===0},timeout:5000,returnRepresentation:true});
  if(!Array.isArray(updated)||updated.length!==1)throw new Error('تغير المخزون أثناء تنفيذ الطلب. يرجى المحاولة مرة أخرى.');return{managed:true,previous,next};
}
async function rollbackStock(productId,reservation){if(!reservation?.managed)return;try{await restRequest(`local_products?id=eq.${encodeURIComponent(productId)}&stock_quantity=eq.${reservation.next}`,{method:'PATCH',body:{stock_quantity:reservation.previous,is_out_of_stock:reservation.previous===0},timeout:5000,returnRepresentation:true})}catch(e){console.error('Stock rollback failed:',e)}}

async function createOrder(product,store,selection={},requestedQuantity=1){
  const customerId=String(localStorage.getItem('meshwar_customer_id')||localStorage.getItem('viewingCustomerId')||'').trim();if(!customerId){alert('الرجاء تسجيل الدخول أولاً لإرسال الطلب.');location.href='login.html';return}
  let reservation=null;
  try{
    requestedQuantity=Math.max(1,Math.floor(Number(requestedQuantity)||1));reservation=await reserveStock(product.id,requestedQuantity);
    const {data:customerRows,error:customerError}=await KintoCustomerDirectoryV1.from(null).eq('id',customerId).limit(1);if(customerError)throw customerError;const customer=Array.isArray(customerRows)?customerRows[0]:null;if(!customer)throw new Error('تعذر العثور على بيانات العميل.');
    const rows=await restRequest('orders?select=order_code&order=created_at.desc&limit=1000',{timeout:3000});const vendor=vendorPrice(product),usd=customerPriceUsd(product,store),iqd=customerPriceIqd(product,store);if(vendor===null||usd===null||iqd===null)throw new Error('سعر المنتج غير صالح.');
    let max=1000;(rows||[]).forEach(r=>{const m=String(r.order_code||'').match(/^MW-(\d+)$/i);if(m)max=Math.max(max,Number(m[1]))});const orderCode='MW-'+(max+1);
    const selectedColor=String(selection.color||'').trim(),selectedSize=String(selection.size||'').trim(),selectedVolume=String(selection.volume||'').trim();const unitIqd=ceilPrice(iqd),totalIqd=ceilPrice(unitIqd*requestedQuantity);
    const payload={order_code:orderCode,customer_id:customer.id,customer_name:customer.name||'',customer_phone:customer.phone||'',total_price:totalIqd,currency:'IQD',details:{source:'local_store',store_id:store.id,store_name:store.store_name||'',product_id:String(product.id),product_name:product.product_name||'',product_url:'index.html?storeId='+encodeURIComponent(store.id)+'&productId='+encodeURIComponent(String(product.id))+'#localStoreProductsPanel',product_image:product.image_url||null,selected_color:selectedColor,selected_size:selectedSize,selected_volume:selectedVolume,selected_options:{color:selectedColor,size:selectedSize,volume:selectedVolume},requested_quantity:requestedQuantity,quantity:requestedQuantity,vendor_price_usd:vendor,commission_rate:Number(store.commission_rate||10),customer_price_usd:ceilPrice(usd),exchange_rate:exchangeRate(store),customer_price_local:unitIqd,customer_total_local:totalIqd,local_currency:'IQD',governorate:customer.governorate||customer.state||customer.city||customer.province||''},order_url:'index.html?storeId='+encodeURIComponent(store.id)+'&productId='+encodeURIComponent(String(product.id))+'#localStoreProductsPanel',image_url:product.image_url||null,status:'انتظار رد الموظف'};
    await restRequest('orders',{method:'POST',body:[payload],timeout:5000});alert('تم إرسال الطلب بنجاح. الكمية: '+requestedQuantity+' — الإجمالي: '+iqdLabel(totalIqd)+' — رقم الطلب: '+orderCode);location.href='dashboard.html?customerId='+encodeURIComponent(customer.id);return{ok:true,orderCode,customerId:customer.id};
  }catch(e){if(reservation?.managed)await rollbackStock(product.id,reservation);console.error('Local order error:',e);alert('تعذر إرسال الطلب: '+(e.message||e));await renderStoreProductsV3(store.id);return{ok:false,error:e}}
}
window.createLocalStoreOrder=createOrder;

let activeRead=null,displayedStore='',lastRender=null;
function renderStoreProductsV3(storeIdOverride){
  const id=String(storeIdOverride||new URLSearchParams(location.search).get('storeId')||'').trim();
  const grid=document.getElementById('localStoreProductsGrid');
  if(!id||!grid)return;
  if(activeRead?.id===id)return activeRead.promise;
  const request=activeRead={id};
  if(displayedStore!==id){
    displayedStore='';lastRender=null;
    window.KintoLocalStoreCardV3=undefined;
    grid.innerHTML='<div class="local-v3-state">جاري تحميل المنتجات...</div>';
  }
  request.promise=fetchStoreBundle(id).then(({store,products,inactive})=>{
    if(activeRead!==request)return;
    if(inactive){
      displayedStore='';
      window.KintoLocalStoreCardV3=undefined;
      try{localStorage.removeItem(cacheKey(id))}catch{}
      grid.innerHTML='<div class="local-v3-state">المتجر غير متاح حالياً.</div>';
      return;
    }
    renderCards(grid,store,products);
    displayedStore=id;
    lastRender=request;
    const save=()=>{if(displayedStore===id&&lastRender===request)saveCache(id,store,products)};
    if(window.requestIdleCallback)window.requestIdleCallback(save,{timeout:1500});
    else setTimeout(save,50);
  }).catch(error=>{
    if(activeRead!==request)return;
    console.warn('Store refresh unavailable',error);
    if(displayedStore!==id){
      const cached=readCache(id);
      if(cached&&String(cached.store.id)===id&&Date.now()-cached.savedAt<600000){
        renderCards(grid,cached.store,cached.products,{fromCache:true});
        displayedStore=id;
      }else grid.replaceChildren();
    }
    grid.querySelector('.local-v3-retry')?.parentElement?.remove();
    const notice=document.createElement('div');
    notice.className='local-v3-state';
    notice.innerHTML='تعذّر تحديث المنتجات. <button type="button" class="local-v3-retry">إعادة المحاولة</button>';
    notice.querySelector('button').onclick=()=>renderStoreProductsV3(id);
    grid.append(notice);
  }).finally(()=>{if(activeRead===request)activeRead=null});
  return request.promise;
}

window.loadLocalStoreProductsV3=renderStoreProductsV3;
const originalLoadStoreDetails=window.loadStoreDetails;
window.loadStoreDetails=async function(storeId){const result=typeof originalLoadStoreDetails==='function'?await originalLoadStoreDetails(storeId):undefined;await renderStoreProductsV3(storeId);return result};
renderStoreProductsV3();
if(!document.getElementById('localStoreProductsGrid'))window.addEventListener('load',()=>renderStoreProductsV3(),{once:true});

/* DIRECT_PRODUCT_PULSE_V32_STRONG — visual focus only; no modal */
(()=>{if(document.getElementById('directProductPulseV32Strong'))return;const st=document.createElement('style');st.id='directProductPulseV32Strong';st.textContent=`@keyframes kintoDirectProductPulseV32Strong{0%,100%{transform:scale(1);filter:brightness(1)}25%{transform:scale(1.045);filter:brightness(1.16) drop-shadow(0 0 14px #fbbf24)}50%{transform:scale(.985);filter:brightness(1.04) drop-shadow(0 0 28px #fde68a)}75%{transform:scale(1.035);filter:brightness(1.18) drop-shadow(0 0 18px #d99b27)}}.local-v3-card[data-direct-product-focus="true"]{animation:kintoDirectProductPulseV32Strong 1.2s ease-in-out 20!important;transform-origin:center!important;will-change:transform,filter!important;z-index:20!important}`;document.head.appendChild(st)})();

/* DIRECT_PRODUCT_SCROLL_V31 — exact product focus for dashboard deep-links */
(()=>{
  const params=new URLSearchParams(location.search);
  const pid=String(params.get('productId')||params.get('product')||'').trim();
  if(!pid)return;
  let tries=0;
  const focusExact=()=>{
    const card=[...document.querySelectorAll('.local-v3-card[data-product-card]')].find(x=>String(x.dataset.productCard||'')===pid);
    if(!card){if(++tries<80)setTimeout(focusExact,200);return;}
    card.id='product-'+pid;
    card.setAttribute('data-direct-product-focus','true');
    card.style.setProperty('outline','4px solid #fbbf24','important');
    card.style.setProperty('outline-offset','4px','important');
    card.style.setProperty('box-shadow','0 0 0 6px rgba(251,191,36,.20),0 18px 50px rgba(2,6,23,.35)','important');
    requestAnimationFrame(()=>card.scrollIntoView({behavior:'auto',block:'center',inline:'nearest'}));
    setTimeout(()=>card.scrollIntoView({behavior:'smooth',block:'center',inline:'nearest'}),120);
  };
  focusExact();
  window.addEventListener('load',()=>setTimeout(focusExact,80),{once:true});
})();
