/* KINTO V95 — secure order_store_segments bridge with legacy fallback. */
(()=>{'use strict';
const SESSION_KEY='meshwar_vendor_session_v95';
const parse=v=>{if(!v)return{};if(typeof v==='object')return v;try{return JSON.parse(v)}catch{return{}}};
const html=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
const runtime=window.MeshwarVendorRuntime;
if(!runtime){console.error('Vendor V95 runtime bridge unavailable');return}
const detailCache=new Map();
const shippingControlCache=new Map();
let invoiceContactsPromise=null;
let segmentLoadPromise=null,segmentReloadQueued=false,lastOrdersMarkup='';
const VENDOR_OPERATIONAL_STATUSES=['مخزن الشركة','تجهيز شحن','محولة إلى الفرع','تم الشحن','مخزن محلي','مندوب','توزيع داخلي','تم التسليم','رفض التسليم','مرفوض'];
const LEGACY_STATUS_MAP={'انتظار رد الموظف':'بانتظار رد الموظف','بانتظار موافقة الزبون':'بانتظار موافقة العميل','بانتظار التسعير':'بانتظار موافقة العميل','تم التسعير / بانتظار موافقة العميل':'بانتظار موافقة العميل','تمت الموافقة - بانتظار الدفع':'بانتظار تأكيد الدفع','تمت الموافقة':'بانتظار تأكيد الدفع','مخزن شركة':'مخزن الشركة','جاري التوصيل مع المندوب':'مندوب','رفض الطلب':'رفض التسليم'};

function session(){try{const value=JSON.parse(sessionStorage.getItem(SESSION_KEY)||'null');if(!value?.token)return null;if(value.expiresAt&&Date.parse(value.expiresAt)<=Date.now()){sessionStorage.removeItem(SESSION_KEY);return null}return value}catch{return null}}
function saveSession(payload){sessionStorage.setItem(SESSION_KEY,JSON.stringify({token:payload.session_token,expiresAt:payload.expires_at,storeId:String(payload.store.id)}))}
function clearSession(){window.KintoWork?.forget('vendor');sessionStorage.removeItem(SESSION_KEY)}
function storeSubtotal(list){return list.reduce((n,x)=>n+(Number(x.line_total_local)||((Number(x.unit_price_local)||0)*Math.max(1,Number(x.quantity)||1))),0)}

function projectLegacyOrder(o,storeId){
  const d=parse(o?.details),source=String(d.source||'');
  if(source==='local_store')return String(d.store_id||'').trim()===storeId?{...o,_v95Source:'legacy-local'}:null;
  if(source!=='local_cart_bundle')return null;
  const list=Array.isArray(d.items)?d.items.filter(x=>String(x?.store_id||'').trim()===storeId):[];
  if(!list.length)return null;
  const storeMeta=Array.isArray(d.stores)?d.stores.find(s=>String(s?.store_id||'').trim()===storeId):null;
  const subtotal=storeSubtotal(list),qty=list.reduce((n,x)=>n+Math.max(1,Number(x.quantity)||1),0),storedStatus=String(d.store_statuses?.[storeId]||'بانتظار التسديد'),paid=String(d.bundle_stock_lifecycle_state||'')==='deducted'||String(o.status||'')==='تم التسديد',first=list[0]||{};
  return {...o,total_price:subtotal,status:paid?storedStatus:String(o.status||'انتظار رد الموظف'),details:{source:'local_store',v94_vendor_projection:true,deal_campaign_id:d.deal_campaign_id||null,stock_adjustment_v58:d.stock_adjustment_v58||null,bundle_stock_lifecycle_state:d.bundle_stock_lifecycle_state||null,store_id:storeId,store_name:storeMeta?.store_name||first.store_name||'المتجر',items:list,product_id:first.product_id||'',product_name:first.product_name||'',product_image:first.product_image||'',quantity:qty,requested_quantity:qty,store_subtotal:subtotal,pricing_snapshot:first.pricing_snapshot||null,commission_rate:Number(first.pricing_snapshot?.commission_rate)||Number(d.commission_rate)||0,vendor_payment_status:d.vendor_payment_status||d.vendor_settlement_status||'pending'},_v94GlobalOrder:true,_v94Paid:paid,_v94StoreStatus:storedStatus,_v95Source:'legacy-global',customer_location:readOrderLocation(o)};
}

function projectSegment(row,storeId){
  const list=Array.isArray(row.items_preview)?row.items_preview:[],first=list[0]||{};
  const shipping=parse(row.shipping_snapshot),provider=row.shipping_company_name||shipping.company_name||shipping.provider||shipping.carrier_name||shipping.shipping_company_name||'',snapshotFee=shipping.delivery_fee??shipping.cost??shipping.shipping_cost??shipping.amount,fee=Number(snapshotFee??row.delivery_fee)||0;
  const location=readOrderLocation(row);
  return {id:row.segment_id,_v95SegmentId:row.segment_id,_v95OrderId:row.order_id,confirmed_at:row.confirmed_at,_v95Source:'segment',_v99SegmentUpdatedAt:row.segment_updated_at||row.confirmed_at,order_code:row.order_code,reference_order_no:row.reference_order_no,total_price:Number(row.subtotal_local)||0,currency:row.currency||first.currency||'IQD',status:row.store_status||'بانتظار التسديد',created_at:row.order_created_at||row.confirmed_at,shipping_company_name:provider,delivery_fee:fee,delivery_currency:row.delivery_currency||shipping.currency||shipping.delivery_currency||row.currency||first.currency||'IQD',shipping_snapshot:shipping,customer_location:location,details:{source:'local_store',v94_vendor_projection:true,store_id:storeId,store_name:first.store_name||runtime.getStore()?.store_name||'المتجر',items:list,product_id:first.product_id||'',product_name:first.product_name||'',product_image:first.product_image||'',quantity:Number(row.quantity_total)||0,requested_quantity:Number(row.quantity_total)||0,store_subtotal:Number(row.subtotal_local)||0,customer_location:location,vendor_finance_version:String(parse(row.commission_snapshot).version||''),commission_rate:Number(parse(row.commission_snapshot).commission_rate||0),vendor_other_deductions:Number(parse(row.commission_snapshot).other_deductions||0),vendor_payment_status:parse(row.commission_snapshot).vendor_payment_status||row.vendor_payment_status||'pending',vendor_paid_at:parse(row.commission_snapshot).vendor_paid_at||null,vendor_settlement_archive_id:row.vendor_settlement_archive_id||null,vendor_finance_snapshot:parse(row.commission_snapshot)},_v94GlobalOrder:true,_v94Paid:true,_v94StoreStatus:row.store_status||'بانتظار التسديد'};
}

async function fetchLegacy(storeId){
  const{data,error}=await runtime.sb.from('orders').select('id,order_code,reference_order_no,total_price,currency,status,created_at,details,shipping_company_name,delivery_fee,delivery_currency,shipping_snapshot').order('created_at',{ascending:false}).limit(500);
  if(error)throw error;
  if(!Array.isArray(data))throw Error("Invalid legacy orders response");
  return data.map(o=>projectLegacyOrder(o,storeId)).filter(Boolean);
}

async function performSegmentOrdersLoad(){
  const store=runtime.getStore();if(!store)return;
  const storeId=String(store.id||'').trim();if(!storeId)throw new Error('معرّف المتجر الحالي غير صالح.');
  const active=session();
  if(!active){runtime.requireSecureLogin?.('انتهت جلسة المتجر الآمنة. سجّل الدخول مجدداً لعرض المنتجات والطلبات.');return}
  try{
    let rows,amountRequest;
    if(active){
      const[segmentResult,legacy]=await Promise.all([runtime.sb.rpc('vendor_list_order_segments_v163',{p_session_token:active.token,p_limit:200,p_offset:0}),fetchLegacy(storeId)]);let data=segmentResult.data,error=segmentResult.error;const needsLegacyProjection=!error&&!Array.isArray(data);if(needsLegacyProjection){const legacyResult=await runtime.sb.rpc('vendor_list_order_segments',{p_session_token:active.token,p_limit:200,p_offset:0});data=legacyResult.data;error=legacyResult.error;}
      if(error)throw error;
      if(!Array.isArray(data))throw Error("Invalid order segments response");
      const segments=data.map(row=>projectSegment(row,storeId)),segmentOrderIds=new Set(segments.map(o=>String(o._v95OrderId||'')));
      const legacyById=new Map(legacy.map(row=>[String(row.id),row]));
      for(const row of segments){const original=legacyById.get(String(row._v95OrderId));row._v66CampaignId=parse(original?.details).deal_campaign_id||null}
      rows=[...segments,...legacy.filter(o=>o._v95Source==='legacy-local'||(o._v95Source==='legacy-global'&&o._v94Paid&&!segmentOrderIds.has(String(o.id))))];
      amountRequest=Promise.resolve(runtime.loadVendorOrderGoodsAmounts?.(rows,active.token));
      amountRequest.catch(()=>{}); // Shipping can fail before the join below.
      const missingLocations=segments.filter(row=>!row.customer_location.label);
      const locationRequest=missingLocations.length&&!needsLegacyProjection?loadSegmentLocations(active.token):null;
      if(segments.length){
        const ids=segments.map(row=>row._v95SegmentId);
        const [controls,rates]=await Promise.all([
          runtime.sb.rpc('vendor_list_order_shipping_controls',{p_session_token:active.token,p_segment_ids:ids}),
          loadShippingRates(active.token)
        ]);
        if(session()?.token!==active.token)return;
        if(controls.error)throw controls.error;
        for(const [id,control] of Object.entries(controls.data||{})){
          shippingControlCache.set(id,{...control,ratesByCompany:rates});
        }
        for(const row of segments){
          const control=shippingControlCache.get(String(row._v95SegmentId));
          if(control?.delivery_payment_type)row.delivery_payment_type=control.delivery_payment_type;
        }
      }
      if(missingLocations.length){
        const locations=await locationRequest||new Map();
        for(const row of missingLocations){
          const location=locations.get(String(row._v95SegmentId));
          row.customer_location=location?.label?location:readOrderLocation(legacyById.get(String(row._v95OrderId)));
        }
      }
    }else{
      rows=await fetchLegacy(storeId);
      if(rows.some(o=>o._v95Source==='legacy-global')){
        runtime.requireSecureLogin?.('يلزم تسجيل الدخول مرة واحدة لتفعيل الطلبات الجديدة وحماية بيانات العميل.');
        return;
      }
    }
    await (amountRequest ?? runtime.loadVendorOrderGoodsAmounts?.(rows,active.token));
    if(session()?.token!==active.token||String(runtime.getStore()?.id)!==storeId)return;
    runtime.setOrders(rows);renderOrders();runtime.renderFinance();runtime.renderStats();window.MeshwarVendorOrderStatusContrastV18?.decorateStatuses(window);
  }catch(e){
    if(session()?.token!==active.token||String(runtime.getStore()?.id)!==storeId)return;
    if(/(?:ORDER|VENDOR|STORE)_SESSION_(?:REQUIRED|INVALID|EXPIRED)/.test(String(e?.message||''))){clearSession();runtime.requireSecureLogin?.('انتهت جلسة المتجر الآمنة. سجّل الدخول مجدداً لتحديث الطلبات.');return}
    console.error('Vendor V95 segment load error',e);
    runtime.showNotice('تعذّر تحديث طلبات المتجر. اضغط «تحديث الطلبات» للمحاولة مرة أخرى.',true);
  }
}

function loadSegmentOrders(){
  if(segmentLoadPromise){segmentReloadQueued=true;return segmentLoadPromise}
  segmentLoadPromise=performSegmentOrdersLoad().finally(()=>{segmentLoadPromise=null;if(segmentReloadQueued){segmentReloadQueued=false;queueMicrotask(loadSegmentOrders)}});
  return segmentLoadPromise;
}

// The store may not receive changes through Realtime. Check only the newest
// confirmed segment and leave the current editor alone when nothing changed.
let probing=false;
async function checkConfirmedOrders(){
  if(document.hidden||!navigator.onLine||probing||segmentLoadPromise)return;
  const token=session()?.token,store=runtime.getStore()?.id;
  if(!token||!store)return;
  probing=true;
  try{
    const {data,error}=await runtime.sb.rpc('vendor_list_order_segments',{
      p_session_token:token,p_limit:1,p_offset:0
    });
    if(session()?.token!==token||runtime.getStore()?.id!==store||segmentLoadPromise)return;
    if(error||!Array.isArray(data))return;
    if(document.activeElement?.matches('#ordersBody input,#ordersBody select,#ordersBody textarea'))return;
    const latest=data[0]?.segment_id;
    if(latest&&!runtime.getOrders().some(o=>String(o._v95SegmentId)===String(latest))){
      await loadSegmentOrders();
    }
  }catch(e){console.warn('Vendor order refresh check failed',e)}
  finally{probing=false}
}
const ordersVisible=()=>document.getElementById('vendorTab-orders')?.classList.contains('active');
let lastCheck=0,lastTap;
setInterval(()=>{
  if(document.hidden||!navigator.onLine)return;
  const now=Date.now();
  if(now-lastCheck<(ordersVisible()?4000:15000))return;
  lastCheck=now;
  checkConfirmedOrders();
},1000);
// Android 50 records taps even when orders is already selected.
// Read local state only. Refresh once without opening a modal or changing tabs.
setInterval(()=>{
  const taps=window.__kintoTapState;
  if(!taps||document.hidden||!navigator.onLine)return;
  const event=Object.keys(taps).pop();
  if(!event||event===lastTap||!ordersVisible()||!session()?.token||!runtime.getStore()?.id)return;
  if(document.activeElement?.matches('#ordersBody input,#ordersBody select,#ordersBody textarea'))return;
  lastTap=event;
  lastCheck=Date.now();
  loadSegmentOrders();
},400);
// The parent already refreshes on focus and visibility changes.
window.addEventListener('online',checkConfirmedOrders);
window.addEventListener('pageshow',e=>{if(e.persisted)checkConfirmedOrders()});

function normalizedStatus(value){const status=String(value||'').trim();return LEGACY_STATUS_MAP[status]||status}
function statusOptions(current,confirmed=false){const selected=normalizedStatus(current),currentOption=VENDOR_OPERATIONAL_STATUSES.includes(selected)?'':`<option value="" selected disabled>الحالة الحالية — ${html(confirmed&&selected==='بانتظار التسديد'?'بانتظار موافقتك':selected||'---')}</option>`;return currentOption+VENDOR_OPERATIONAL_STATUSES.map(status=>`<option value="${html(status)}" ${status===selected?'selected':''}>${html(status)}</option>`).join('')}
function readOrderLocation(order){
  const details=parse(order?.details),location=parse(order?.customer_location||details?.customer_location)||{};
  const customer=parse(details?.customer)||{};
  const first=(...values)=>values.find(value=>typeof value==='string'&&value.trim())?.trim()||'';
  const province=first(location.province,location.governorate,order?.governorate,details?.governorate,details?.province,details?.state,customer.province,customer.governorate,customer.state);
  const city=first(location.city,order?.city,details?.city,details?.customer_city,customer.city);
  return {province,city,label:first(location.label,[province,city!==province?city:''].filter(Boolean).join(' / '))};
}
async function loadSegmentLocations(token){
  try{
    const {data,error}=await runtime.sb.rpc('vendor_list_order_segments',{p_session_token:token,p_limit:200,p_offset:0});
    if(error)throw error;
    return new Map((Array.isArray(data)?data:[]).map(row=>[String(row.segment_id),readOrderLocation(row)]));
  }catch(error){
    console.warn('Vendor order locations could not be loaded',error);
    return new Map();
  }
}
function orderLocation(o){return readOrderLocation(o).label||'غير محددة'}
function statusControl(o){if(o._v95SegmentId&&session())return`<div class="mx-auto flex w-full max-w-[142px] flex-col gap-1 rounded-xl border border-emerald-400/25 bg-emerald-500/5 p-1.5 shadow-sm"><span class="text-[9px] font-bold text-emerald-300/80">حالة الشحنة</span><select aria-label="حالة حصة المتجر" data-vendor-segment-status="${html(o.id)}" onchange="setV94VendorStoreStatus('${html(o.id)}',this.value)" class="w-full rounded-lg border border-emerald-400/20 bg-slate-900 px-2 py-1.5 text-[11px] font-black text-emerald-100 outline-none">${statusOptions(o._v94StoreStatus||o.status,!!o.confirmed_at)}</select></div>`;return`<span class="inline-flex rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs">${html(o.status||'')}</span>`}
function shippingCell(o){if(o._v95SegmentId&&session()){const control=shippingControlCache.get(String(o._v95SegmentId));if(control)return shippingTableControl(control,o._v95SegmentId);return'<span class="text-[10px] text-slate-400">جاري تحميل خيارات الشحن...</span>'}const d=parse(o.details),snapshot=parse(o.shipping_snapshot||d.shipping_snapshot),company=o.shipping_company_name||snapshot.company_name||snapshot.provider||snapshot.carrier_name||snapshot.shipping_company_name||d.shipping_company_name||d.shipping_provider||'بانتظار تحديد التاجر',snapshotFee=snapshot.delivery_fee??snapshot.cost??snapshot.shipping_cost??snapshot.amount,fee=Number(snapshotFee??o.delivery_fee??d.delivery_fee_local??d.delivery_fee)||0,currency=o.delivery_currency||snapshot.currency||snapshot.delivery_currency||d.delivery_currency||o.currency||'IQD';return`<div data-vendor-shipping-snapshot="${html(o._v95SegmentId||o.id)}" class="inline-flex min-w-[115px] flex-col items-center gap-1 rounded-xl border border-sky-400/20 bg-sky-500/5 px-2 py-1.5 shadow-sm"><div class="flex items-center gap-1 text-[11px] font-black text-sky-200"><span aria-hidden="true">🚚</span><span>${html(company)}</span></div>${company==='بانتظار تحديد التاجر'?'':`<div class="rounded-full bg-amber-400/10 px-2 py-0.5 text-[10px] font-black text-amber-200" dir="ltr">${html(runtime.money(fee,currency))}</div>`}</div>`}
async function loadShippingRates(token){
  try{
    const {data,error}=await runtime.sb.rpc('vendor_get_shipping_settings',{p_session_token:token});
    if(error)throw error;
    if(!Array.isArray(data?.rates))return null;
    const byCompany=new Map();
    for(const rate of data.rates){
      if(!rate.is_active||!rate.id||!rate.company_key)continue;
      const key=String(rate.company_key);
      if(!byCompany.has(key))byCompany.set(key,[]);
      byCompany.get(key).push(rate);
    }
    return byCompany;
  }catch(error){
    console.warn('Vendor shipping rates could not be loaded',error);
    return null;
  }
}
function shippingTableRates(control,companyId){
  if(control?.ratesByCompany)return control.ratesByCompany.get(companyId)||[];
  const suggestion=control?.options?.find(option=>String(option.company_id)===companyId);
  if(!suggestion?.rate_id)return [];
  return [{...suggestion,id:suggestion.rate_id,destination_country:suggestion.scope?.country,
    governorate:suggestion.scope?.governorate,area:suggestion.scope?.area}];
}
function shippingRateOptions(control,companyId,selectedRateId){
  const rates=shippingTableRates(control,companyId);
  const placeholder=rates.length?'التعرفة':companyId?'بلا تعرفة':'الشركة أولاً';
  return `<option value="" disabled ${rates.some(rate=>String(rate.id)===selectedRateId)?'':'selected'}>${placeholder}</option>`+
    rates.map(rate=>{
      const scope=[rate.destination_country,rate.governorate,rate.area].filter(value=>value&&value!=='*').join(' / ')||'كل المناطق';
      return `<option value="${html(rate.id)}" data-fee="${html(rate.delivery_fee)}" data-currency="${html(rate.currency)}" ${String(rate.id)===selectedRateId?'selected':''}>${html(scope)} — ${html(rate.delivery_fee)} ${html(rate.currency)}</option>`;
    }).join('');
}
function shippingTableControl(control,id){
  const snapshot=parse(control?.shipping_snapshot),selected=String(snapshot.company_id||'');
  const options=Array.isArray(control?.options)?control.options:[];
  const selectedRate=String(snapshot.rate_id||''),free=Boolean(control?.free_shipping??snapshot.free_shipping);
  const assigned=Boolean(snapshot.assigned??snapshot.manual_override),fee=free?0:Number(control?.delivery_fee)||0;
  const currency=control?.delivery_currency||snapshot.currency||'IQD';
  const rows=options.map(x=>{
    const companyId=String(x.company_id);
    return `<option value="${html(companyId)}" ${companyId===selected?'selected':''}>${html(x.company_name)}</option>`;
  }).join('');
  const selectClass='min-w-0 w-full rounded-lg border border-sky-400/25 bg-slate-900 px-1 py-1.5 text-[10px] font-black text-sky-100';
  return `<div data-vendor-shipping-editor="${html(id)}" data-version="${html(control?.shipping_version??0)}" class="mx-auto flex w-full max-w-[152px] flex-col gap-1.5 rounded-xl border border-sky-400/25 bg-sky-500/5 p-2">
    <div class="grid grid-cols-2 gap-1" dir="rtl">
      <select data-role="company" aria-label="شركة الشحن" onchange="vendorTableShippingChanged('${html(id)}')" class="${selectClass}"><option value="" disabled ${options.some(x=>String(x.company_id)===selected)?'':'selected'}>${options.length?'الشركة':'بلا شركات'}</option>${rows}</select>
      <select data-role="rate" aria-label="تعرفة الشحن" onchange="vendorTableRateChanged('${html(id)}')" class="${selectClass}" ${shippingTableRates(control,selected).length?'':'disabled'}>${shippingRateOptions(control,selected,selectedRate)}</select>
    </div>
    <div class="flex items-center gap-1"><input aria-label="تكلفة التوصيل" data-role="fee" type="number" min="0" step="0.01" value="${html(fee)}" ${free?'disabled':''} class="min-w-0 flex-1 rounded-md border border-white/10 bg-slate-950 px-1.5 py-1 text-[10px] text-white"><span data-role="currency" class="text-[9px] font-black text-amber-200">${html(currency)}</span></div>
    <div class="flex items-center justify-between gap-1"><label class="flex items-center gap-1 text-[9px] font-bold text-emerald-200"><input data-role="free" type="checkbox" ${free?'checked':''} onchange="vendorTableFreeShippingChanged('${html(id)}')"> مجاني</label><button type="button" onclick="saveVendorTableShipping('${html(id)}')" class="rounded-md bg-sky-600 px-2 py-1 text-[9px] font-black text-white">${assigned?'تحديث':'اعتماد'}</button></div>
  </div>`;
}
function shippingEditor(id){return Array.from(document.querySelectorAll('[data-vendor-shipping-editor]')).find(x=>x.dataset.vendorShippingEditor===String(id))||null}
function vendorTableShippingChanged(id){
  const editor=shippingEditor(id),companyId=editor?.querySelector('[data-role="company"]')?.value||'';
  const select=editor?.querySelector('[data-role="rate"]'),control=shippingControlCache.get(String(id));
  if(!select)return;
  select.innerHTML=shippingRateOptions(control,companyId,'');
  select.disabled=!shippingTableRates(control,companyId).length;
  vendorTableRateChanged(id);
}
function vendorTableRateChanged(id){
  const editor=shippingEditor(id),option=editor?.querySelector('[data-role="rate"]')?.selectedOptions[0];
  const fee=editor?.querySelector('[data-role="fee"]'),currency=editor?.querySelector('[data-role="currency"]');
  const free=editor?.querySelector('[data-role="free"]');
  if(!fee||!currency)return;
  const amount=option?.value?option.dataset.fee:'';
  fee.dataset.previous=amount||'';
  fee.value=free?.checked?'0':amount;
  if(option?.value)currency.textContent=option.dataset.currency;
}
function vendorTableFreeShippingChanged(id){
  const editor=shippingEditor(id),fee=editor?.querySelector('[data-role="fee"]'),free=editor?.querySelector('[data-role="free"]');
  if(!fee)return;
  if(free?.checked){fee.dataset.previous=fee.value;fee.value='0';fee.disabled=true}
  else{fee.disabled=false;fee.value=fee.dataset.previous??editor.querySelector('[data-role="rate"]')?.selectedOptions[0]?.dataset.fee??''}
}
async function saveVendorTableShipping(id){const editor=shippingEditor(id),select=editor?.querySelector('[data-role="company"]'),rate=editor?.querySelector('[data-role="rate"]'),fee=editor?.querySelector('[data-role="fee"]'),currency=editor?.querySelector('[data-role="currency"]'),free=editor?.querySelector('[data-role="free"]'),button=editor?.querySelector('button'),active=session();if(!editor||!active||!select?.value)return runtime.showNotice('اختر شركة شحن فعالة أولاً.',true);if(!rate?.value&&!free?.checked)return runtime.showNotice('اختر تعرفة الشحن لهذا الطلب.',true);const amount=free?.checked?0:Number(fee?.value),code=String(currency?.textContent||'').trim().toUpperCase();if((!free?.checked&&!fee?.value)||!Number.isFinite(amount)||amount<0)return runtime.showNotice('تكلفة التوصيل غير صالحة.',true);button.disabled=true;button.textContent='حفظ...';try{const{data,error}=await runtime.sb.rpc('vendor_update_order_shipping',{p_session_token:active.token,p_segment_id:id,p_expected_version:Number(editor.dataset.version)||0,p_company_id:select.value,p_rate_id:rate?.value||null,p_delivery_fee:amount,p_currency:code,p_free_shipping:Boolean(free?.checked)});if(error)throw error;shippingControlCache.set(String(id),data);detailCache.clear();runtime.showNotice('تم تحديث الشحن في الطلب وجميع الفواتير.');await loadSegmentOrders()}catch(e){runtime.showNotice('تعذر حفظ الشحن: '+(e.message||e),true);button.disabled=false;button.textContent='إعادة المحاولة'}}
function shippingControlMarkup(control,id){const snapshot=parse(control?.shipping_snapshot),selected=String(snapshot.company_id||''),options=Array.isArray(control?.options)?control.options:[],rows=options.map(x=>`<option value="${html(x.company_id)}" data-rate-id="${html(x.rate_id||'')}" data-fee="${html(x.delivery_fee??'')}" data-currency="${html(x.currency||'')}" ${String(x.company_id)===selected?'selected':''} ${x.rate_id?'':'disabled'}>${html(x.company_name)}${x.rate_id?'': ' — لا توجد تعرفة'}</option>`).join(''),hasSelected=options.some(x=>String(x.company_id)===selected),placeholder=hasSelected?'':`<option value="" selected disabled>${selected?'اختر شركة شحن فعّالة':'اختر شركة الشحن'}</option>`,free=Boolean(control?.free_shipping??snapshot.free_shipping),fee=free?0:Number(control?.delivery_fee)||0,currency=control?.delivery_currency||snapshot.currency||'IQD';return`<section id="vendorShippingControl" data-order-id="${html(id)}" data-version="${html(control?.shipping_version??0)}" class="border-b border-sky-400/20 bg-slate-900/95 p-3" dir="rtl"><div class="grid gap-2 sm:grid-cols-[1.5fr_1fr_.75fr_auto_auto] sm:items-end"><label class="text-[11px] font-bold text-slate-200">شركة الشحن<select id="vendorShippingCompany" onchange="vendorShippingCompanyChanged()" class="mt-1 w-full rounded-lg border border-sky-400/30 bg-slate-950 px-2 py-2 text-xs text-white"><option value="">${options.length?'اختر الشركة':'لا توجد شركات فعّالة'}</option>${placeholder}${rows}</select></label><label class="text-[11px] font-bold text-slate-200">تكلفة التوصيل<input id="vendorShippingFee" type="number" min="0" step="0.01" value="${html(fee)}" ${free?'disabled':''} class="mt-1 w-full rounded-lg border border-sky-400/30 bg-slate-950 px-2 py-2 text-xs text-white"></label><label class="text-[11px] font-bold text-slate-200">العملة<input id="vendorShippingCurrency" value="${html(currency)}" maxlength="5" class="mt-1 w-full rounded-lg border border-sky-400/30 bg-slate-950 px-2 py-2 text-xs uppercase text-white"></label><label class="flex items-center justify-center gap-2 rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-3 py-2 text-xs font-black text-emerald-200"><input id="vendorFreeShipping" type="checkbox" ${free?'checked':''} onchange="vendorFreeShippingChanged()"> شحن مجاني</label><button id="vendorSaveShipping" type="button" onclick="saveVendorOrderShipping()" class="rounded-lg bg-sky-600 px-4 py-2 text-xs font-black text-white disabled:opacity-50">حفظ الشحن</button></div><p class="mt-2 text-[10px] text-slate-400">اختيار الشركة يملأ تعرفة المحافظة تلقائياً، ويمكن تعديل السعر لهذا الطلب فقط.</p></section>`}
function shippingSelectedOption(){const select=document.getElementById('vendorShippingCompany');return select?.options?.[select.selectedIndex]||null}
function vendorShippingCompanyChanged(){const option=shippingSelectedOption(),fee=document.getElementById('vendorShippingFee'),currency=document.getElementById('vendorShippingCurrency'),free=document.getElementById('vendorFreeShipping');if(!option?.value)return;if(fee&&!free?.checked){fee.value=option.dataset.fee||'0';fee.disabled=false}if(currency)currency.value=option.dataset.currency||currency.value||'IQD'}
function vendorFreeShippingChanged(){const free=document.getElementById('vendorFreeShipping'),fee=document.getElementById('vendorShippingFee'),option=shippingSelectedOption();if(!fee)return;if(free?.checked){fee.dataset.previous=fee.value;fee.value='0';fee.disabled=true}else{fee.disabled=false;fee.value=fee.dataset.previous||option?.dataset.fee||'0'}}
async function saveVendorOrderShipping(){const panel=document.getElementById('vendorShippingControl'),select=document.getElementById('vendorShippingCompany'),option=shippingSelectedOption(),fee=document.getElementById('vendorShippingFee'),currency=document.getElementById('vendorShippingCurrency'),free=document.getElementById('vendorFreeShipping'),button=document.getElementById('vendorSaveShipping'),active=session();if(!panel||!active||!select?.value)return runtime.showNotice('اختر شركة شحن فعّالة أولاً.',true);const amount=free?.checked?0:Number(fee?.value),code=String(currency?.value||'').trim().toUpperCase();if(!Number.isFinite(amount)||amount<0)return runtime.showNotice('تكلفة التوصيل غير صالحة.',true);if(!/^[A-Z]{3,5}$/.test(code))return runtime.showNotice('رمز العملة غير صالح.',true);button.disabled=true;button.textContent='جاري الحفظ...';try{const{data,error}=await runtime.sb.rpc('vendor_update_order_shipping',{p_session_token:active.token,p_segment_id:panel.dataset.orderId,p_expected_version:Number(panel.dataset.version)||0,p_company_id:select.value,p_rate_id:option?.dataset.rateId||null,p_delivery_fee:amount,p_currency:code,p_free_shipping:Boolean(free?.checked)});if(error)throw error;shippingControlCache.set(String(panel.dataset.orderId),data);detailCache.clear();runtime.showNotice('تم تثبيت شركة الشحن والتكلفة في الطلب والفاتورة.');runtime.closeVendorOrderDetails();await loadSegmentOrders();await openDetails(panel.dataset.orderId)}catch(e){runtime.showNotice('تعذر حفظ الشحن: '+(e.message||e),true);button.disabled=false;button.textContent='حفظ الشحن'}}
function actionButtons(o){return `<div class="flex flex-wrap gap-2"><button type="button" onclick="printShippingLabel('${html(o.id)}')" class="rounded-lg border border-sky-400/30 bg-sky-500/10 px-3 py-2 text-xs font-black text-sky-200">🖨️ طباعة الملصق</button><button type="button" onclick="openV94VendorOrderDetails('${html(o.id)}')" class="rounded-lg border border-violet-400/30 bg-violet-500/10 px-3 py-2 text-xs font-black text-violet-200">تفاصيل</button></div>`}

function handoffDeductionEditor(order){
  const deduction=order.goodsAmount?.handoff_deduction;
  if(!deduction)return '';
  return `<div class="vendor-handoff-deduction" data-handoff-deduction="${html(order.id)}">
    <label><span>توصيل مجاني</span>
      <input type="number" min="0" max="999999999999.9999" step="0.0001" inputmode="decimal" dir="ltr"
        value="${html(deduction.amount)}" placeholder="0" ${deduction.locked?'disabled':''}>
    </label>
    ${deduction.locked?'':`<button type="button" onclick="saveVendorHandoffDeduction(this)" aria-label="حفظ توصيل مجاني" title="حفظ">✓</button>`}
  </div>`;
}

async function saveVendorHandoffDeduction(button){
  const editor=button.closest('[data-handoff-deduction]'),input=editor?.querySelector('input');
  const order=runtime.getOrders().find(row=>String(row.id)===editor?.dataset.handoffDeduction);
  const active=session();
  if(!order?._v95OrderId||!active?.token||!input?.reportValidity())return;
  button.disabled=true;
  input.disabled=true;
  try{
    const {data,error}=await runtime.sb.rpc('vendor_handoff_deductions_v1',{
      p_session_token:active.token,p_order_id:order._v95OrderId,p_amount:input.value||'0'
    });
    if(error)throw error;
    if(session()?.token!==active.token)return;
    const current=runtime.getOrders().find(row=>row.id===order.id);
    if(current?.goodsAmount)current.goodsAmount.handoff_deduction=data;
    input.value=data.amount??'';
    runtime.showNotice('تم حفظ مبلغ التوصيل المجاني للكشف.');
  }catch(error){
    if(session()?.token===active.token)runtime.showNotice(
      String(error.message).includes('HANDOFF_DEDUCTION_LOCKED')
        ? 'هذا الطلب ضمن كشف معتمد.' : 'تعذّر حفظ مبلغ التوصيل المجاني.',true);
  }finally{
    button.disabled=false;
    input.disabled=false;
  }
}

window.saveVendorHandoffDeduction=saveVendorHandoffDeduction;

function renderOrders(){
  const orders=runtime.getOrders();if(!orders.some(o=>o?._v94GlobalOrder)){lastOrdersMarkup='';return runtime.nativeRenderVendorOrders()}
  const body=document.getElementById('ordersBody');if(!body)return;runtime.updateVendorOrderCounters();
  const visible=orders.filter(runtime.vendorOrderMatchesFilter);
  const markup=visible.map(o=>{const d=parse(o.details),list=Array.isArray(d.items)?d.items:[],first=list[0]||{},names=list.slice(0,2).map(x=>x.product_name).filter(Boolean).join('، ')+(list.length>2?` +${list.length-2}`:''),image=first.product_image||'',thumb=image?`<img src="${html(image)}" class="mx-auto h-14 w-14 rounded-xl border border-amber-400/20 bg-white/5 object-contain p-1">`:'---';return `<tr class="border-b border-white/5 align-middle" data-vendor-segment-id="${html(o._v95SegmentId||'')}" data-vendor-order-id="${html(o._v95OrderId||o.id)}" data-segment-updated-at="${html(o._v99SegmentUpdatedAt||'')}"><td data-label="الصورة">${thumb}</td><td data-label="رقم الطلب"><div class="font-bold">${html(o.order_code||String(o.id).slice(0,8))}</div><div class="vendor-muted text-xs text-slate-500">${new Date(o.created_at).toLocaleString('ar')}</div></td><td data-label="المنتج">${html(names||d.product_name||'---')}</td><td data-label="الكمية">${Number(d.quantity||0)}</td><td data-label="عدد الطرود"><span class="rounded-full border border-amber-400/20 bg-amber-500/10 px-2 py-1 text-xs font-black text-amber-200">1</span></td><td data-label="المحافظة / المدينة"><div class="vendor-order-location"><span class="inline-flex max-w-[150px] items-center gap-1 rounded-lg bg-white/5 px-2 py-1 text-[11px] font-bold text-slate-200"><span aria-hidden="true">📍</span>${html(orderLocation(o))}</span>${runtime.vendorOrderGoodsAmount?.(o)||''}</div></td><td data-label="الشحن" class="min-w-[160px] px-1 align-middle">${shippingCell(o)}</td><td data-label="الحالة" class="min-w-[150px] px-1 align-middle">${statusControl(o)}</td><td data-label="توصيل مجاني">${handoffDeductionEditor(o)||'—'}</td><td data-label="الإجراء">${actionButtons(o)}</td></tr>`}).join('')||'<tr><td colspan="10" class="p-6 text-center text-slate-400">لا توجد طلبات تخص هذا المتجر ضمن التصنيف.</td></tr>';
  if(markup!==lastOrdersMarkup||!body.childElementCount){body.innerHTML=markup;lastOrdersMarkup=markup}
}

async function openDetails(id){
  const o=runtime.getOrders().find(x=>String(x.id)===String(id));if(o&&!o._v94GlobalOrder)return runtime.nativeOpenVendorOrderDetails(id);if(!o)return runtime.showNotice('تعذر العثور على حصة المتجر.',true);
  const active=session();
  if(o._v94GlobalOrder&&active?.token){
    // Open the blank invoice tab during the original click: browsers block async popups.
    // Close it and preserve the original V95 invoice route when this is not a proven paid KP.
    const mobileDocument=Boolean(window.KintoStaffDocuments?.isIOS());
    const popup=mobileDocument?null:window.open('','_blank','width=1000,height=800');
    try{
      const orderId=String(o._v95OrderId||o.id),{data,error}=await runtime.sb.rpc('vendor_paid_electronic_invoice_orders_v1',{p_session_token:active.token,p_order_ids:[orderId]});
      if(error)throw error;
      if(Array.isArray(data)&&data.some(row=>String(row?.order_id||'')===orderId)){
        if(typeof window.kintoVendorPrintPaidElectronicInvoice!=='function')throw new Error('مولّد فاتورة التاجر غير متوفر');
        if(mobileDocument){
          // Do not present a blank native sheet for non-electronic orders. The verified paid invoice gets an explicit user gesture.
          document.getElementById('vendorOrderDetailsModal')?.remove();
          const modal=document.createElement('div');modal.id='vendorOrderDetailsModal';modal.className='fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4';
          modal.innerHTML='<div class="glass w-full max-w-lg rounded-3xl p-5"><h3 class="vendor-text font-black mb-4">الفاتورة الإلكترونية</h3><button type="button" data-paid-invoice-open class="w-full rounded-lg bg-emerald-600 px-4 py-3 font-black text-white">عرض / طباعة الفاتورة PDF</button><button type="button" class="mt-3 w-full rounded-lg bg-rose-500 px-4 py-3 font-black text-white" onclick="closeVendorOrderDetails()">إغلاق</button></div>';
          document.body.appendChild(modal);
          modal.querySelector('[data-paid-invoice-open]').onclick=()=>{const doc=window.KintoStaffDocuments.open('width=1000,height=800');if(!doc){runtime.showNotice('تعذر فتح الفاتورة.',true);return}void window.kintoVendorPrintPaidElectronicInvoice(orderId,doc)};
          return;
        }
        if(!popup){runtime.showNotice('يرجى السماح بالنوافذ المنبثقة لعرض الفاتورة الإلكترونية.',true);return}
        await window.kintoVendorPrintPaidElectronicInvoice(orderId,popup);
        return;
      }
    }catch(error){console.warn('Vendor electronic invoice proof unavailable',error)}
    try{if(popup&&!popup.closed)popup.close()}catch(_){}
  }
  let secureDetails=null,shippingDetails=null;
  if(o._v95SegmentId&&active){
    try{if(detailCache.has(String(o.id)))secureDetails=detailCache.get(String(o.id));else{const{data,error}=await runtime.sb.rpc('vendor_get_order_segment_details',{p_session_token:active.token,p_segment_id:o._v95SegmentId});if(error)throw error;secureDetails=data;detailCache.set(String(o.id),data)}if(shippingControlCache.has(String(o._v95SegmentId)))shippingDetails=shippingControlCache.get(String(o._v95SegmentId));else{let result=await runtime.sb.rpc('vendor_get_order_shipping_control',{p_session_token:active.token,p_segment_id:o._v95SegmentId});if(result.error&&String(result.error.message||'').includes('vendor_get_order_shipping_control'))result=await runtime.sb.rpc('vendor_get_order_segment_shipping',{p_session_token:active.token,p_segment_id:o._v95SegmentId});if(result.error)throw result.error;shippingDetails=result.data;shippingControlCache.set(String(o._v95SegmentId),shippingDetails)}}catch(e){runtime.showNotice('تعذر تحميل تفاصيل حصة المتجر: '+(e.message||e),true);return}
  }
  if(o._v95Source==='legacy-global')return runtime.requireSecureLogin?.('سجّل الدخول مجدداً لعرض فاتورة المتجر وبيانات العميل عبر الجلسة الآمنة.');
  const d=parse(o.details),list=Array.isArray(secureDetails?.items)?secureDetails.items:(Array.isArray(d.items)?d.items:[]),customer=parse(secureDetails?.customer_snapshot||secureDetails?.customer||d.customer),contacts=await loadInvoiceContacts(),canonical=await hydrateVendorCanonicalInvoice(o,shippingDetails),subtotal=Number(canonical.total_price??secureDetails?.subtotal_local??o.total_price)||0,externalShippingFee=Number(canonical.external_shipping_fee)||0,deliveryFee=Number(canonical.delivery_fee??shippingDetails?.delivery_fee)||0,currency=canonical.currency||secureDetails?.currency||o.currency||runtime.financeCurrency(),deliveryCurrency=canonical.delivery_currency||shippingDetails?.delivery_currency||shippingDetails?.shipping_snapshot?.currency||currency,mixedCurrency=String(deliveryCurrency).toUpperCase()!==String(currency).toUpperCase(),reward=vendorRewardInfo(canonical),invoiceData={code:secureDetails?.order_code||o.order_code||o.id,reference:secureDetails?.reference_order_no||o.reference_order_no||'---',createdAt:secureDetails?.order_created_at||o.created_at,status:invoiceDisplayStatus(o,secureDetails),storeName:secureDetails?.store_name||d.store_name||runtime.getStore()?.store_name||'المتجر',subtotal,externalShippingFee,deliveryFee,deliveryCurrency,mixedCurrency,grandTotal:mixedCurrency?subtotal+externalShippingFee:subtotal+externalShippingFee+deliveryFee,shippingCompany:canonical.shipping_company_name||shippingDetails?.shipping_company_name||canonical.shipping_snapshot?.company_name||shippingDetails?.shipping_snapshot?.company_name||shippingDetails?.shipping_snapshot?.provider||'',currency,items:list,customer,collectionType:canonical.delivery_payment_type||secureDetails?.delivery_payment_type||shippingDetails?.delivery_payment_type||o.delivery_payment_type||d.delivery_payment_type||'',contacts,reward};
  let modal=document.getElementById('vendorOrderDetailsModal');if(modal)modal.remove();modal=document.createElement('div');modal.id='vendorOrderDetailsModal';modal.className='fixed inset-0 z-[80] hidden items-center justify-center bg-black/85 p-2 backdrop-blur-sm sm:p-4';modal.innerHTML=`<div class="kinto-v95-invoice-panel flex h-[96vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-slate-950 shadow-2xl"><div class="kinto-v95-invoice-toolbar flex items-center justify-between border-b border-white/10 px-3 py-2"><h3 class="vendor-text text-sm font-black sm:text-base">فاتورة المتجر — تفاصيل الطلب</h3><div class="flex gap-2"><button type="button" class="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-black text-white" onclick="printV95VendorStoreInvoice()">تحميل / طباعة PDF</button><button type="button" class="rounded-lg bg-rose-500 px-3 py-2 font-black text-white" onclick="closeVendorOrderDetails()">×</button></div></div><iframe id="vendorStoreInvoiceFrame" title="فاتورة المتجر" class="min-h-0 w-full flex-1 bg-white" referrerpolicy="no-referrer"></iframe></div>`;document.body.appendChild(modal);const invoiceFrame=document.getElementById('vendorStoreInvoiceFrame');invoiceFrame.onload=()=>{
    finalizeInvoiceFrame(invoiceFrame,invoiceData);
    addInvoiceProductBarcodes(invoiceFrame,list).catch(error=>console.warn('Vendor invoice product barcodes unavailable',error));
    try{installInvoicePacking(invoiceFrame.contentDocument,active?.token&&o._v95SegmentId&&Array.isArray(secureDetails?.items)?{segmentId:o._v95SegmentId,items:list}:null)}catch(error){console.warn('Vendor invoice packing unavailable',error)}
  };invoiceFrame.srcdoc=storeInvoiceDocument(invoiceData);modal.classList.remove('hidden');modal.classList.add('flex');
}

function invoiceDisplayStatus(order,segmentDetails){
  const status=segmentDetails?.store_status||order._v94StoreStatus||order.status;
  return segmentDetails?.confirmed_at&&normalizedStatus(status)==='بانتظار التسديد'?'تم التسديد':status;
}

function invoiceDate(value){const date=new Date(value||Date.now());if(Number.isNaN(date.getTime()))return'---';const p=n=>String(n).padStart(2,'0');return`${p(date.getDate())}/${p(date.getMonth()+1)}/${date.getFullYear()} ${p(date.getHours())}:${p(date.getMinutes())}:${p(date.getSeconds())}`}
function invoiceOptions(item){const options=parse(item.selected_options),parts=[options.color||item.selected_color,options.size||item.selected_size,options.volume||item.selected_volume].filter(Boolean);return parts.join(' — ')}
function invoiceCollectionInfo(value){if(value==='cod_full')return{label:'تحصيل كامل عند الاستلام',tone:'danger'};if(value==='product_paid_delivery_cod')return{label:'البضاعة مدفوعة — التوصيل عند الاستلام',tone:'warning'};if(value==='paid_prepaid')return{label:'مدفوع مقدماً شامل التوصيل',tone:'success'};return{label:'حالة التحصيل غير محددة',tone:'neutral'}}
function vendorRewardInfo(source){const snap=parse(source?.reward_discount_snapshot),amount=Math.max(0,Number(source?.reward_discount_amount??snap.amount??0)||0),raw=String(source?.reward_discount_currency||snap.currency||'').toUpperCase(),currency=raw==='$'?'USD':raw==='TL'?'TRY':raw;return{amount,currency}}
async function hydrateVendorCanonicalInvoice(o,shippingDetails){const orderId=o?._v95OrderId||shippingDetails?.order_id||o?.id;if(!orderId)return{};try{const{data,error}=await runtime.sb.from('orders').select('total_price,currency,details,external_shipping_fee,external_shipping_currency,delivery_fee,delivery_currency,shipping_company_name,shipping_snapshot,delivery_payment_type,reward_discount_amount,reward_discount_currency,reward_discount_snapshot,kinto_campaign_discount_amount,kinto_campaign_discount_currency,kinto_campaign_discount_snapshot').eq('id',orderId).limit(1);if(error)throw error;return Array.isArray(data)?data[0]||{}:{}}catch(e){console.warn('Vendor canonical invoice hydration failed',e);return{}}}
function vendorRewardGrand(data){let goods=data.subtotal+(Number(data.externalShippingFee)||0),delivery=data.deliveryFee,r=data.reward;if(r.amount>0&&r.currency===String(data.currency).toUpperCase())goods=Math.max(0,goods-r.amount);else if(r.amount>0&&r.currency===String(data.deliveryCurrency).toUpperCase())delivery=Math.max(0,delivery-r.amount);if(data.mixedCurrency){let label=`${runtime.money(goods,data.currency)} + ${runtime.money(delivery,data.deliveryCurrency)}`;if(r.amount>0&&![String(data.currency).toUpperCase(),String(data.deliveryCurrency).toUpperCase()].includes(r.currency))label+=` − ${runtime.money(r.amount,r.currency)}`;return label}if(r.amount>0&&r.currency!==String(data.currency).toUpperCase())return `${runtime.money(data.grandTotal,data.currency)} − ${runtime.money(r.amount,r.currency)}`;return runtime.money(Math.max(0,data.grandTotal-(r.currency===String(data.currency).toUpperCase()?r.amount:0)),data.currency)}
function vendorTrackingInfo(value){const status=normalizedStatus(value),stages=[['استلام الطلب',['بانتظار رد الموظف','بانتظار موافقة العميل','بانتظار تأكيد الدفع','تم التسديد']],['التجهيز',['قيد الطلب','مخزن الشركة','تجهيز شحن']],['الشحن والتوصيل',['محولة إلى الفرع','تم الشحن','مخزن محلي','مندوب','توزيع داخلي']],['تم التسليم',['تم التسليم']]],rejected=/ملغي|رفض|مرفوض|راجع/.test(status);let current=stages.findIndex(([,values])=>values.includes(status));if(current<0)current=0;return{status:status||'بانتظار تحديث الحالة',stages,current,rejected}}
function vendorInvoiceTimeline(value){const t=vendorTrackingInfo(value),progress=t.rejected?0:(t.current/(t.stages.length-1))*100,icons=t.rejected?['<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6m0-6-6 6"/>','<circle cx="12" cy="12" r="2"/>','<circle cx="12" cy="12" r="2"/>','<circle cx="12" cy="12" r="2"/>']:['<path d="M5 4h14v13H5z"/><path d="m9 10 3 3 3-3m-3-5v8"/>','<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9z"/><path d="m4.5 7.7 7.5 4.2 7.5-4.2M12 12v9"/>','<path d="M3 6h11v10H3zM14 10h4l3 3v3h-7z"/><circle cx="7" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>','<circle cx="9" cy="8" r="3"/><path d="M4 20c.5-4 2-6 5-6 1.5 0 2.7.5 3.5 1.3M14 18l2 2 4-5"/>'],steps=t.stages.map(([label],i)=>`<div class="track-step ${!t.rejected&&i<=t.current?'done':''} ${!t.rejected&&i===t.current?'current':''}"><span aria-hidden="true"><svg viewBox="0 0 24 24">${icons[i]}</svg></span><b>${html(label)}</b></div>`).join('');return `<style>.date-block{display:flex!important;flex-direction:column;align-items:flex-start}.date-block>span{display:block}.order-status{display:block!important;width:max-content;max-width:145px!important;margin:4px 0 0!important;padding:3px 7px!important;font-size:7.5px!important;line-height:1.15!important}.track-step span svg{width:13px;height:13px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}.track-step::after{display:none!important}.track-step.current span{border-color:#d4a72c!important;outline:2px solid rgba(212,167,44,.42);animation:trackGoldGlow 1.35s ease-in-out infinite!important}@keyframes trackGoldGlow{0%,100%{box-shadow:0 0 0 3px rgba(212,167,44,.28),0 0 7px rgba(212,167,44,.55);filter:drop-shadow(0 0 2px rgba(212,167,44,.55))}50%{box-shadow:0 0 0 4px rgba(212,167,44,.48),0 0 18px rgba(212,167,44,1);filter:drop-shadow(0 0 7px rgba(255,193,7,1))}}@media(prefers-reduced-motion:reduce){.track-step,.track-step::after{animation:none!important}}@media print{.track-step,.track-step::after{animation:none!important}}</style><section class="invoice-track ${t.rejected?'rejected':''}" aria-label="تتبع الطلب"><div class="track-line"><i style="width:${progress}%"></i></div>${steps}</section>`}
async function loadInvoiceContacts(){if(invoiceContactsPromise)return invoiceContactsPromise;invoiceContactsPromise=(async()=>{try{const{data,error}=await runtime.sb.from('settings').select('value').eq('key','site_settings').limit(1);if(error)throw error;const settings=parse(Array.isArray(data)?data[0]?.value:null),items=[],phone=String(settings.support_phone||'').trim(),email=String(settings.support_email||'').trim(),whatsapp=String(settings.whatsapp_url||'').trim(),address=String(settings.contact_address||'').trim();if(phone)items.push(`الدعم: ${phone}`);if(email)items.push(`Email: ${email}`);if(whatsapp&&!phone)items.push(`WhatsApp: ${whatsapp}`);if(address)items.push(`العنوان: ${address}`);return items}catch(e){console.warn('Vendor invoice contacts unavailable',e);return[]}})();return invoiceContactsPromise}
function storeInvoiceDocument(data){const rows=data.items.map((item,index)=>{const quantity=Math.max(1,Number(item.quantity)||1),isGift=item.is_deal_gift===true&&Number(item.unit_price_local)===0&&Number(item.line_total_local)===0&&Number(item.gift_original_unit_price_local)>0&&Number(item.gift_discount_local)===Number(item.gift_original_unit_price_local),unit=Number(item.unit_price_local)||0,total=Number(item.line_total_local)||(unit*quantity),options=invoiceOptions(item),giftOriginal=isGift?html(runtime.money(Number(item.gift_original_unit_price_local),item.currency||data.currency)):'',giftUnit=isGift?`<s>${giftOriginal}</s><br><strong>مجاناً</strong>`:html(runtime.money(unit,item.currency||data.currency)),giftTotal=isGift?`<small>خصم هدية 100%: − ${giftOriginal}</small><br><strong>0</strong>`:html(runtime.money(total,item.currency||data.currency));return`<tr><td class="invoice-sequence">${index+1}</td><td class="invoice-product-barcode"></td><td>${item.product_image?`<img src="${html(item.product_image)}" alt="">`:'---'}</td><td class="product-cell"><b>${html(item.product_name||'المنتج')}</b>${options?`<small>${html(options)}</small>`:''}</td><td data-pack-quantity="${quantity}">${quantity}</td><td dir="ltr">${giftUnit}</td><td dir="ltr">${giftTotal}</td></tr>`}).join('');const c=data.customer,collection=invoiceCollectionInfo(data.collectionType),reward=data.reward||{amount:0,currency:data.currency},rewardRow=reward.amount>0?`<div class="reward-discount"><span>خصم المكافآت / الولاء</span><b dir="ltr">− ${html(runtime.money(reward.amount,reward.currency))}</b></div>`:'',grandLabel=vendorRewardGrand({...data,reward});return`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>KINTO Invoice ${html(data.code)}</title><style>@page{size:A4;margin:12mm}*{box-sizing:border-box}body{font-family:Tahoma,Arial;color:#13231d;margin:0;background:#fff}.invoice{max-width:190mm;margin:12px auto;padding:0 8px}.invoice-head{direction:ltr;display:grid;grid-template-columns:1fr 1.25fr 1fr;align-items:start;gap:18px;border-bottom:3px solid #ff7a00;padding:0 0 12px;margin-bottom:12px;min-height:72px}.date-block{text-align:left;font-size:10px;line-height:1.45;padding-top:4px}.date-block b{display:block;font-size:12px}.order-status{display:inline-block;margin-top:5px;max-width:190px;padding:4px 9px;border:1px solid #0f8a68;border-radius:6px;background:#ecfdf5;color:#075f48;font-size:9px;line-height:1.25;font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.order-block{text-align:center;min-width:0}.order-code{display:block;font-size:17px}.invoice-barcode{display:block;width:160px;height:34px;margin:3px auto}.siparis-number{font-size:10px;font-weight:800;direction:ltr;min-height:14px}.brand-block{direction:ltr;display:flex;align-items:center;justify-content:flex-end;gap:8px}.brand-copy{display:flex;flex-direction:column;align-items:center}.brand-name{font-size:28px;font-weight:950;color:#063b2d;letter-spacing:1px;line-height:1}.brand-copy small{font-size:8px;color:#64748b;margin-top:4px}.brand-mark{width:46px;height:46px;border-radius:50%;display:grid;place-items:center;background:#063b2d;color:#ff7a00;font-size:29px;font-weight:950}.invoice-track{position:relative;display:grid;grid-template-columns:repeat(4,1fr);gap:4px;margin:5px 0 12px;padding-top:2px}.track-line{position:absolute;top:10px;right:8%;left:8%;height:3px;border-radius:999px;background:#dbe5e0;overflow:hidden}.track-line i{display:block;height:100%;background:#0f8a68;border-radius:999px}.track-step{position:relative;z-index:1;display:flex;flex-direction:column;align-items:center;gap:3px;color:#7b8983}.track-step span{width:22px;height:22px;display:grid;place-items:center;border:2px solid #cbd8d2;border-radius:7px;background:#fff;font-size:11px;font-weight:950;line-height:1}.track-step b{font-size:8px;white-space:nowrap}.track-step:not(:last-of-type)::after{content:"‹";position:absolute;left:-4px;top:1px;color:#94a3b8;font-size:16px;font-weight:950}.track-step.done:not(:last-of-type)::after{color:#0f8a68;text-shadow:0 0 7px #34d399;animation:trackGlow 1.5s ease-in-out infinite}.track-step.current span{animation:trackGlow 1.5s ease-in-out infinite}@keyframes trackGlow{0%,100%{filter:drop-shadow(0 0 0 rgba(16,185,129,0))}50%{filter:drop-shadow(0 0 5px rgba(16,185,129,.95))}}.track-step.done{color:#087454}.track-step.done span{border-color:#0f8a68;background:#0f8a68;color:#fff}.track-step.current span{box-shadow:0 0 0 3px #d1fae5}.invoice-track>small{grid-column:1/-1;text-align:center;font-size:8px;font-weight:800;color:#52625c}.invoice-track.rejected .track-line i{background:#dc2626}.invoice-track.rejected .track-step:first-of-type span{border-color:#dc2626;background:#dc2626;color:#fff}.invoice-track.rejected>small{color:#b91c1c}.store-total{display:flex;justify-content:space-between;padding:9px;background:#fff8ec;border:1px solid #f1cf9c;border-radius:8px;margin:12px 0 8px;font-weight:900}table{width:100%;border-collapse:collapse;table-layout:fixed}thead{display:table-header-group}tr{break-inside:avoid;page-break-inside:avoid}th,td{border-bottom:1px solid #dbe5e0;padding:7px;text-align:center;font-size:11px}th{background:#063b2d;color:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}td img{width:42px;height:42px;object-fit:contain}.invoice-product-barcode{overflow:hidden}.invoice-product-barcode small{display:block;direction:ltr;font-size:8px;overflow-wrap:anywhere}.invoice-product-barcode svg{margin:0 auto}.invoice-product-barcode bdi{display:block;line-height:1}.product-cell{text-align:right;overflow-wrap:anywhere}.product-cell small{display:block;color:#64748b;margin-top:3px}.bottom{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin-top:16px;break-inside:avoid}.card{border:1px solid #dbe5e0;border-radius:10px;padding:10px;font-size:10px}.card div{padding:3px 0}.totals div{display:flex;justify-content:space-between;padding:6px;border-bottom:1px solid #eee}.totals .reward-discount{margin:5px 0;border:1px solid #93c5fd;border-radius:7px;background:#eff6ff;color:#1d4ed8;font-weight:950;-webkit-print-color-adjust:exact;print-color-adjust:exact}.totals .collection-status{display:block;margin-top:7px;border:1px solid currentColor;border-radius:8px;padding:8px 10px;text-align:center;font-size:14px;font-weight:950;line-height:1.35}.collection-status.danger{color:#b91c1c;background:#fef2f2}.collection-status.warning{color:#b45309;background:#fffbeb}.collection-status.success{color:#15803d;background:#f0fdf4}.collection-status.neutral{color:#475569;background:#f8fafc}.totals .grand{margin-top:8px;padding:11px 12px;border:2px solid #063b2d;border-radius:8px;background:#fff8ec;box-shadow:inset 4px 0 0 #ff7a00;font-size:18px;font-weight:950}.footer-contacts{margin-top:22px;border-top:1px solid #ccd6d1;padding-top:8px;text-align:center;font-size:8px;color:#52625c}@media screen and (max-width:650px){.invoice-head{grid-template-columns:minmax(0,1fr) minmax(0,1.2fr) minmax(0,1fr);gap:5px}.brand-block{gap:3px}.brand-name{font-size:16px}.brand-mark{width:24px;height:24px;flex:0 0 24px;font-size:15px}.order-code{font-size:13px}.invoice-barcode{width:100%;max-width:120px;height:auto}.bottom{grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}.card{padding:5px;overflow-wrap:anywhere}.totals div{padding:4px 0;gap:3px}.totals .grand,.totals .collection-status{font-size:11px;padding:5px}.invoice th,.invoice td{font-size:9px;padding:4px 2px;overflow-wrap:anywhere}.invoice td img{max-width:100%;height:auto}.invoice-product-barcode small{font-size:7px}.invoice{width:100%;max-width:100%;padding:0 5px}.order-status{max-width:100%;white-space:normal}.track-step b{white-space:normal;text-align:center}.brand-block,.date-block,.order-block{min-width:0;overflow-wrap:anywhere}.store-total{flex-wrap:wrap;gap:5px}.bottom{grid-template-columns:minmax(0,1fr)}.invoice-product-barcode svg{max-width:100%;height:auto}}.invoice-packing button,.invoice-packing input{font:inherit;max-width:100%}section.invoice-packing{padding:6px;margin:6px 0;border:1px solid #dbe5e0;border-radius:6px;font-size:12px}section.invoice-packing p{margin:4px 0}@media print{.invoice-packing{display:none!important}body{background:#fff}.invoice{margin:0;max-width:none;padding:0}.store-total,.totals .grand{-webkit-print-color-adjust:exact;print-color-adjust:exact}}</style></head><body><main class="invoice"><header class="invoice-head"><div class="date-block"><b>Date / Time</b><span dir="ltr">${html(invoiceDate(data.createdAt))}</span><small class="order-status">${html(data.status||'---')}</small></div><div class="order-block"><b class="order-code" dir="ltr">${html(data.code)}</b><svg id="invoiceBarcode" class="invoice-barcode" data-value="${html(data.code)}"></svg><div class="siparis-number">Sipariş No: ${html(data.reference)}</div></div><div class="brand-block"><div class="brand-copy"><span class="brand-name">KINTO</span><small>Official Invoice</small></div><span class="brand-mark" aria-label="KINTO Logo">K</span></div></header>${vendorInvoiceTimeline(data.status)}<div class="store-total"><span>مجموع ${html(data.storeName)}</span><b dir="ltr">${html(runtime.money(data.subtotal,data.currency))}</b></div><table><colgroup><col style="width:5%"><col style="width:24%"><col style="width:12%"><col style="width:23%"><col style="width:8%"><col style="width:14%"><col style="width:14%"></colgroup><thead><tr><th scope="col">#</th><th scope="col">الباركود</th><th>الصورة</th><th>المنتج / الخيارات</th><th>الكمية</th><th>سعر الوحدة</th><th>الإجمالي</th></tr></thead><tbody>${rows}</tbody></table><section class="bottom"><div class="card"><b>معلومات العميل</b><div>الاسم: ${html(c.name||c.customer_name||'---')}</div><div>كود العميل: ${html(c.customer_code||c.code||'---')}</div><div>الهاتف: <span dir="ltr">${html(c.phone||c.customer_phone||'---')}</span></div><div>الهاتف الاحتياطي: <span dir="ltr">${html(c.secondary_phone||c.phone2||'---')}</span></div><div>الدولة: ${html(c.country||'---')}</div><div>المحافظة: ${html(c.province||c.governorate||c.city||'---')}</div><div>العنوان: ${html(c.address||c.address_details||c.full_address||'---')}</div></div><div class="card totals"><div><span>مجموع السلع</span><b dir="ltr">${html(runtime.money(data.subtotal,data.currency))}</b></div><div><span>الشحن الخارجي</span><b dir="ltr">${html(runtime.money(data.externalShippingFee||0,data.currency))}</b></div><div><span>شركة الشحن</span><b>${html(data.shippingCompany||'غير محددة')}</b></div><div><span>تكلفة التوصيل</span><b data-role="delivery-total" dir="ltr">${html(runtime.money(data.deliveryFee,data.deliveryCurrency||data.currency))}</b></div>${rewardRow}<div class="grand"><span>الإجمالي</span><b data-role="grand-total" dir="ltr">${html(grandLabel)}</b></div><strong class="collection-status ${collection.tone}">${html(collection.label)}</strong></div></section><div class="footer-contacts"><b>KINTO Contact</b></div></main><script>function draw(){var svg=document.getElementById('invoiceBarcode'),lib=parent.JsBarcode;if(lib&&svg){try{lib(svg,svg.dataset.value,{format:'CODE128',displayValue:false,height:32,margin:0,width:1.5})}catch(e){console.warn(e)}}}document.addEventListener('DOMContentLoaded',draw);setTimeout(draw,100)<\/script></body></html>`}
function printStoreInvoice(){const frame=document.getElementById('vendorStoreInvoiceFrame');if(!frame?.contentWindow)return runtime.showNotice('تعذر فتح الفاتورة للطباعة.',true);if(window.KintoStaffDocuments?.isIOS()){const popup=window.KintoStaffDocuments.open('width=1000,height=800');if(!popup)return runtime.showNotice('تعذر فتح نافذة الطباعة. حاول مجدداً.',true);try{const copy=frame.contentDocument.documentElement.cloneNode(true);copy.querySelectorAll('script,.invoice-packing').forEach(node=>node.remove());popup.document.open();popup.document.write('<!doctype html>'+copy.outerHTML);popup.document.close();return}catch(error){try{popup.close()}catch(_){}return runtime.showNotice('تعذر تجهيز الفاتورة للطباعة.',true)}}frame.contentWindow.focus();frame.contentWindow.print()}
function finalizeInvoiceFrame(frame,data){ensureInvoiceBarcode(frame);const doc=frame?.contentDocument,delivery=doc?.querySelector('[data-role="delivery-total"]'),grand=doc?.querySelector('[data-role="grand-total"]');if(delivery)delivery.textContent=runtime.money(data.deliveryFee,data.deliveryCurrency||data.currency);if(grand)grand.textContent=vendorRewardGrand(data);const footer=doc?.querySelector('.footer-contacts'),contacts=Array.isArray(data?.contacts)?data.contacts.filter(Boolean):[];if(!footer)return;if(!contacts.length){footer.remove();return}footer.innerHTML=`<b>KINTO Contact</b><div>${contacts.map(html).join(' · ')}</div>`}
function installInvoicePacking(doc,confirmation){
  const table=doc?.querySelector('.invoice table');
  if(!table||doc.querySelector('.invoice-packing'))return;
  const rows=[...table.querySelectorAll('[data-pack-quantity]')].map((cell,index)=>({
    cell,index,needed:Number(cell.dataset.packQuantity),count:0,
    code:()=>cell.closest('tr').querySelector('[data-product-barcode]')?.getAttribute('data-product-barcode')||'',
    label:()=>cell.closest('tr').querySelector('.product-cell').textContent.trim()
  }));
  if(!rows.length)return;
  const panel=doc.createElement('section');
  panel.className='invoice-packing';
  panel.innerHTML='<button type="button" data-pack-start>بدء التجهيز</button><form hidden><label>امسح باركود المنتج <input type="text" autocomplete="off" maxlength="150" dir="ltr"></label> <button type="submit">احتساب</button> <button type="button" data-pack-undo disabled>تراجع عن آخر قراءة</button></form><p role="status" aria-live="polite"></p><div data-pack-choices></div><button type="button" data-pack-confirm hidden>تأكيد تجهيز الطلب</button><button type="button" data-pack-reopen hidden>إعادة فتح التجهيز</button><p data-pack-saved hidden></p>';
  table.before(panel);
  const form=panel.querySelector('form'),input=form.querySelector('input'),undo=form.querySelector('[data-pack-undo]');
  const status=panel.querySelector('[role=status]'),choices=panel.querySelector('[data-pack-choices]');
  const history=[],needed=rows.reduce((sum,row)=>sum+row.needed,0);
  const start=panel.querySelector('[data-pack-start]'),confirm=panel.querySelector('[data-pack-confirm]');
  const reopen=panel.querySelector('[data-pack-reopen]'),saved=panel.querySelector('[data-pack-saved]');
  let confirmedAt=null,busy=false,started=false;
  async function saveConfirmation(action){
    if(!confirmation||busy)return;
    busy=true;confirm.disabled=true;reopen.disabled=true;
    try{
      const active=session();
      if(!active?.token)throw new Error('SESSION_REQUIRED');
      const {data,error}=await runtime.sb.rpc('vendor_invoice_packing_v1',{
        p_session_token:active.token,p_segment_id:confirmation.segmentId,
        p_items:confirmation.items,p_action:action,p_expected_at:confirmedAt
      });
      if(error)throw error;
      if(action==='reopen'&&!data?.confirmed_at){
        history.length=0;
        rows.forEach(row=>{row.count=0});
      }
      confirmedAt=data?.confirmed_at||null;
      saved.hidden=!confirmedAt;
      saved.textContent=confirmedAt?'✓ تم تجهيز الطلب — '+new Date(confirmedAt).toLocaleString('ar'):'';
      if(action!=='read'||confirmedAt)refresh();
    }catch(error){
      const message=String(error?.message||'').includes('PACKING_ITEMS_CHANGED')
        ?'تغيّرت منتجات الطلب. أعد تحميل الصفحة قبل التأكيد.'
        :action==='read'?'تعذّر استرجاع تأكيد التجهيز.':'تعذّر حفظ التغيير. حاول مرة ثانية.';
      status.hidden=false;status.textContent=message;
    }finally{busy=false;confirm.disabled=false;reopen.disabled=false}
  }
  function refresh(message=''){
    const count=history.length;
    start.hidden=started||Boolean(confirmedAt);
    form.hidden=!started||Boolean(confirmedAt);
    confirm.hidden=!confirmation||count!==needed||Boolean(confirmedAt);
    reopen.hidden=!confirmedAt;
    status.hidden=Boolean(confirmedAt)&&!message;
    status.textContent=(message?message+' — ':'')+(count===needed?'اكتمل التجهيز':`تجهّزت ${count} من ${needed} قطعة`);
    undo.disabled=!count;
    rows.forEach(row=>{
      if(!row.progress)return;
      row.progress.textContent=row.count===row.needed?`✓ ${row.count}/${row.needed} اكتمل`:`${row.count}/${row.needed}`;
      row.progress.style.color=row.count===row.needed?'#08774c':'';
      row.manual.hidden=Boolean(confirmedAt)||Boolean(row.code());
      row.manual.disabled=row.count>=row.needed;
    });
  }
  function add(row){
    if(busy||confirmedAt)return;
    choices.replaceChildren();
    if(row.count>=row.needed){refresh('اكتمل العدد المطلوب لهذا المنتج');return}
    row.count++;history.push(row);refresh();input.focus();
  }
  start.addEventListener('click',()=>{
    if(busy||confirmedAt)return;
    started=true;
    rows.forEach(row=>{
      row.progress=doc.createElement('small');
      row.progress.className='invoice-packing';
      row.progress.style.display='block';
      row.manual=doc.createElement('button');
      row.manual.type='button';row.manual.className='invoice-packing';
      row.manual.textContent='+ قطعة';
      row.manual.addEventListener('click',()=>{if(!row.code())add(row)});
      row.cell.append(row.progress,row.manual);
    });
    table.addEventListener('invoice-product-barcodes-ready',()=>refresh());
    refresh();input.focus();
  });
  form.addEventListener('submit',event=>{
    event.preventDefault();if(busy||confirmedAt)return;choices.replaceChildren();
    const barcode=input.value.trim();input.value='';
    if(!barcode)return;
    const matches=rows.filter(row=>row.code()===barcode);
    if(matches.length===1){add(matches[0]);return}
    if(!matches.length){refresh('الباركود غير موجود ضمن الطلب');input.focus();return}
    refresh('اختر سطر المنتج المطابق');
    matches.forEach(row=>{
      const button=doc.createElement('button');
      button.type='button';button.textContent=`${row.index+1}. ${row.label()}`;
      button.addEventListener('click',()=>add(row));
      choices.append(button);
    });
    choices.firstElementChild.focus();
  });
  undo.addEventListener('click',()=>{
    if(busy||confirmedAt||!history.length)return;
    history.pop().count--;choices.replaceChildren();refresh('تم التراجع');input.focus();
  });
  confirm.addEventListener('click',()=>{if(history.length===needed&&!confirmedAt)void saveConfirmation('confirm')});
  reopen.addEventListener('click',()=>void saveConfirmation('reopen'));
  if(confirmation)void saveConfirmation('read');
}
async function addInvoiceProductBarcodes(frame,items){
  const doc=frame.contentDocument;
  const cells=[...doc.querySelectorAll('.invoice-product-barcode')];
  const codes=items.map(item=>String(item?.product_barcode||item?.barcode||'').trim());
  const ids=items.map(item=>String(item?.product_id||'').trim().toLowerCase());
  const pending=[...new Set(ids.filter((id,index)=>!codes[index]&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)))];
  const storeId=runtime.getStore()?.id;
  const catalog=new Map();
  if(storeId&&pending.length){
    try{
      const {data,error}=await runtime.sb.from('local_products').select('id,barcode').eq('store_id',storeId).in('id',pending);
      if(error)throw error;
      for(const row of data||[])catalog.set(String(row.id).toLowerCase(),String(row.barcode??'').trim());
    }catch(error){console.warn('Vendor invoice product lookup unavailable',error)}
  }
  if(!frame.isConnected||frame.contentDocument!==doc)return;
  cells.forEach((cell,index)=>{
    const code=codes[index]||catalog.get(ids[index]);
    if(!code||cell.querySelector('[data-product-barcode]'))return;
    const line=doc.createElement('small');
    const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('data-product-barcode',code);
    svg.setAttribute('aria-hidden','true');
    svg.style.cssText='display:none;width:100%;max-width:112px;height:auto';
    const number=doc.createElement('bdi');
    number.dir='ltr';
    number.textContent=code;
    line.append(svg,number);
    cell.append(line);
  });
  doc.querySelector('.invoice table')?.dispatchEvent(new frame.contentWindow.Event('invoice-product-barcodes-ready'));
  ensureInvoiceBarcode(frame);
}
function ensureInvoiceBarcode(frame){
  const doc=frame?.contentDocument;
  if(!doc?.getElementById('invoiceBarcode'))return;
  const draw=()=>{
    for(const svg of doc.querySelectorAll('#invoiceBarcode, [data-product-barcode]')){
      if(svg.hasChildNodes())continue;
      const product=svg.hasAttribute('data-product-barcode');
      try{
        frame.contentWindow.JsBarcode(svg,product?svg.getAttribute('data-product-barcode'):svg.dataset.value,
          {format:'CODE128',displayValue:false,height:product?18:32,margin:product?10:0,marginTop:0,marginBottom:0,width:product?1:1.5});
        if(product)svg.style.display='block';
      }catch(error){console.warn('Vendor invoice barcode failed',error)}
    }
  };
  if(frame.contentWindow.JsBarcode)return draw();
  if(doc.getElementById('vendorInvoiceBarcodeLibrary'))return;
  const script=doc.createElement('script');
  script.id='vendorInvoiceBarcodeLibrary';
  script.src='https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js';
  script.onload=draw;
  doc.head.appendChild(script);
}

async function setStatus(id,next){
  const o=runtime.getOrders().find(x=>String(x.id)===String(id)),active=session(),target=normalizedStatus(next);if(!o)return runtime.showNotice('تعذر العثور على حصة المتجر.',true);if(!VENDOR_OPERATIONAL_STATUSES.includes(target)){runtime.showNotice('هذه الحالة ليست ضمن الصلاحيات التشغيلية للتاجر.',true);await loadSegmentOrders();return}if(target===normalizedStatus(o._v94StoreStatus||o.status))return;
  if(o._v95SegmentId&&active){const expected=String(o._v94StoreStatus||o.status||''),{error}=await runtime.sb.rpc('vendor_advance_order_segment_status',{p_session_token:active.token,p_segment_id:o._v95SegmentId,p_expected_status:expected,p_next_status:target});if(error){runtime.showNotice('تعذر تحديث الحالة: '+(error.message||error),true);await loadSegmentOrders();return}detailCache.delete(String(o.id));runtime.showNotice('تم تحديث حالة حصة المتجر إلى: '+target);runtime.closeVendorOrderDetails();await loadSegmentOrders();return}
  return legacySetStatus(o,target);
}

async function legacySetStatus(o,next){const storeId=String(runtime.getStore()?.id||''),orderId=o._v95OrderId||o.id;try{const{data,error}=await runtime.sb.from('orders').select('id,status,details').eq('id',orderId).limit(1);if(error)throw error;const row=Array.isArray(data)?data[0]:null,d=parse(row?.details),paid=String(d.bundle_stock_lifecycle_state||'')==='deducted'||String(row?.status||'')==='تم التسديد';if(!row||!paid||!Array.isArray(d.items)||!d.items.some(x=>String(x.store_id)===storeId))throw new Error('الطلب غير صالح للتحديث');d.store_statuses={...(d.store_statuses||{}),[storeId]:next};const{error:updateError}=await runtime.sb.rpc('kinto_vendor_legacy_status_session_v1',{p_session_token:session()?.token||'',p_order_id:orderId,p_next_status:next});if(updateError)throw updateError;runtime.showNotice('تم تحديث حالة حصة المتجر إلى: '+next);runtime.closeVendorOrderDetails();await loadSegmentOrders()}catch(e){runtime.showNotice('تعذر تحديث حالة حصة المتجر: '+(e.message||e),true)}}

async function secureLogin(){
  const identity=document.getElementById('loginIdentity')?.value.trim()||'',password=document.getElementById('loginPassword')?.value||'',notice=document.getElementById('loginNotice'),button=document.getElementById('loginBtn');
  if(!identity||!password){if(notice)notice.textContent='أدخل اسم المستخدم/الهاتف وكلمة المرور.';return}if(button){button.disabled=true;button.textContent='جاري التحقق...'}
  try{const{data,error}=await runtime.sb.rpc('vendor_login_session',{p_identity:identity,p_password:password});if(error)throw error;if(!data?.store||!data?.session_token)throw new Error('لم تُنشأ جلسة متجر صالحة.');saveSession(data);runtime.setStore(data.store);runtime.saveStoreSession(data.store);await runtime.openDashboard();window.dispatchEvent(new CustomEvent('meshwar:vendor-session-ready'))}catch(e){console.error('Vendor secure login error',e);if(notice)notice.textContent=e.message||String(e)}finally{if(button){button.disabled=false;button.textContent='دخول إلى المتجر'}}
}

async function secureLogout(){const active=session();clearSession();if(active){try{await runtime.sb.rpc('vendor_logout_session',{p_session_token:active.token})}catch(e){console.warn('Vendor session revoke failed',e)}}return runtime.nativeVendorLogout()}

// The shipping label reads the same authorized customer snapshot as the store invoice.
async function labelCustomerSnapshot(order){
 if(!order?._v95SegmentId)return null;
 const active=session();
 if(!active?.token)throw new Error('جلسة التاجر غير صالحة');
 const key=String(order.id);
 let details=detailCache.get(key);
 if(!details){
  const result=await runtime.sb.rpc('vendor_get_order_segment_details',{p_session_token:active.token,p_segment_id:order._v95SegmentId});
  if(result.error)throw result.error;
  details=result.data;
  detailCache.set(key,details);
 }
 const customer=parse(details?.customer_snapshot||details?.customer);
 if(!Object.keys(customer).length)throw new Error('بيانات المستلم غير متاحة في تفاصيل الطلب الآمنة');
 return customer;
}
// Read payment mode from the same authorized segment invoice and shipping controls.
async function labelInvoiceCollection(order){
 if(!order?._v95SegmentId)return window.KintoUnifiedShippingLabel.invoiceCollection(order);
 const active=session();
 if(!active?.token)throw new Error('جلسة التاجر غير صالحة');
 const id=String(order._v95SegmentId),key=String(order.id);
 let details=detailCache.get(key);
 if(!details){
  const response=await runtime.sb.rpc('vendor_get_order_segment_details',{p_session_token:active.token,p_segment_id:id});
  if(response.error)throw response.error;
  details=response.data;detailCache.set(key,details);
 }
 let shipping=shippingControlCache.get(id);
 if(!shipping){
  let response=await runtime.sb.rpc('vendor_get_order_shipping_control',{p_session_token:active.token,p_segment_id:id});
  if(response.error&&String(response.error.message||'').includes('vendor_get_order_shipping_control'))response=await runtime.sb.rpc('vendor_get_order_segment_shipping',{p_session_token:active.token,p_segment_id:id});
  if(response.error)throw response.error;
  shipping=response.data;shippingControlCache.set(id,shipping);
 }
 const canonical=await hydrateVendorCanonicalInvoice(order,shipping);
 // The authorized vendor shipping projection includes the live payment mode and
 // shipment fee. Parent order reads may be blocked by RLS; they are not required.
 const scopedType=String(shipping?.delivery_payment_type||'').trim();
 const parentType=String(canonical.delivery_payment_type||'').trim();
 const type=parentType||scopedType||String(details?.delivery_payment_type||order.delivery_payment_type||'').trim();
 if(parentType&&scopedType&&parentType!==scopedType)return {type,amounts:null};
 if(type==='paid_prepaid')return {type,amounts:[]};
 if(type==='product_paid_delivery_cod'){
  // This order's goods are paid. Do not substitute the store invoice subtotal.
  const rawFee=shipping?.delivery_fee??canonical.delivery_fee;
  const fee=rawFee===null||rawFee===undefined||rawFee===''?NaN:Number(rawFee);
  const feeCurrency=String(shipping?.delivery_currency||canonical.delivery_currency||order.delivery_currency||'').trim().toUpperCase();
  // V139 list projection identifies the one segment responsible for external
  // shipping. Never charge parent external shipping to every store segment.
  const ownsExternal=shipping?.is_external_shipping_collector;
  const externalProjection=shipping?.external_shipping_fee;
  const parentExternal=canonical.external_shipping_fee;
  let external=0,externalCurrency='';
  if(ownsExternal===true){
   external=externalProjection===null||externalProjection===undefined||externalProjection===''?NaN:Number(externalProjection);
   externalCurrency=String(shipping?.external_shipping_currency||canonical.external_shipping_currency||canonical.currency||'').trim().toUpperCase();
  }else if(ownsExternal===false){
   external=0;
  }else if(parentExternal!==null&&parentExternal!==undefined&&Number(parentExternal)===0){
   external=0;
  }else{
   // Old projections may not declare collector ownership; do not guess.
   return {type,amounts:null};
  }
  if(!Number.isFinite(fee)||fee<0||!feeCurrency||!Number.isFinite(external)||external<0||(external>0&&!externalCurrency))
   return {type,amounts:null};
  const amounts=[];
  if(fee>0)amounts.push({amount:fee,currency:feeCurrency});
  if(external>0)amounts.push({amount:external,currency:externalCurrency});
  return {type,amounts};
 }
 if(type==='cod_full'){
  // The vendor invoice already renders the final total with the loyalty
  // discount. Reuse that very same displayed result instead of re-calculating.
  // Never claim a parent multi-store total on an individual store label.
  const scopedSubtotal=details?.subtotal_local;
  if(canonical.total_price!=null&&scopedSubtotal!=null&&
     Number(canonical.total_price)!==Number(scopedSubtotal))return {type,amounts:null};
  const parentItems=parse(canonical.details)?.items;
  if(Array.isArray(parentItems)&&parentItems.some(x=>x?.store_id&&String(x.store_id)!==String(details?.store_id)))
   return {type,amounts:null};
  const invoiceGrand=String(await labelStoreInvoiceTotal(order)||'').trim();
  // The existing invoice displays simple same-currency totals as "14,000 IQD".
  // An ambiguous/mixed-currency invoice is not a single collectible amount.
  const match=invoiceGrand.match(/^([0-9][0-9,]*(?:\.[0-9]{1,4})?)\s+([A-Z]{3})$/);
  if(!match)return {type,amounts:null};
  const due=Number(match[1].replace(/,/g,'')),currency=match[2];
  if(!Number.isFinite(due)||due<0||currency!==String(details?.currency||order.currency||'').toUpperCase())
   return {type,amounts:null};
  return {type,amounts:due>0?[{amount:due,currency}]:[]};
 }
 // Never substitute an unverified parent invoice subtotal as door collection.
 return {type,amounts:null};
}
window.KintoVendorLabelInvoiceCollection=labelInvoiceCollection;
async function labelStoreInvoiceTotal(order){
 if(!order?._v95SegmentId)return '';
 const active=session();if(!active?.token)throw new Error('جلسة التاجر غير صالحة');
 const id=String(order._v95SegmentId),key=String(order.id);
 let details=detailCache.get(key);
 if(!details){
  const response=await runtime.sb.rpc('vendor_get_order_segment_details',{p_session_token:active.token,p_segment_id:id});
  if(response.error)throw response.error;
  details=response.data;detailCache.set(key,details);
 }
 let shipping=shippingControlCache.get(id);
 if(!shipping){
  let response=await runtime.sb.rpc('vendor_get_order_shipping_control',{p_session_token:active.token,p_segment_id:id});
  if(response.error&&String(response.error.message||'').includes('vendor_get_order_shipping_control'))response=await runtime.sb.rpc('vendor_get_order_segment_shipping',{p_session_token:active.token,p_segment_id:id});
  if(response.error)throw response.error;
  shipping=response.data;shippingControlCache.set(id,shipping);
 }
 const canonical=await hydrateVendorCanonicalInvoice(order,shipping);
 const subtotal=Number(canonical.total_price??details?.subtotal_local??order.total_price);
 if(!Number.isFinite(subtotal)||subtotal<0)return '';
 const externalShippingFee=Number(canonical.external_shipping_fee)||0;
 const deliveryFee=Number(canonical.delivery_fee??shipping?.delivery_fee)||0;
 const currency=canonical.currency||details?.currency||order.currency||runtime.financeCurrency();
 const deliveryCurrency=canonical.delivery_currency||shipping?.delivery_currency||shipping?.shipping_snapshot?.currency||currency;
 const mixedCurrency=String(deliveryCurrency).toUpperCase()!==String(currency).toUpperCase();
 const reward=vendorRewardInfo(canonical);
 return vendorRewardGrand({subtotal,externalShippingFee,deliveryFee,currency,deliveryCurrency,mixedCurrency,reward,grandTotal:mixedCurrency?subtotal+externalShippingFee:subtotal+externalShippingFee+deliveryFee});
}
window.KintoVendorLabelStoreInvoiceTotal=labelStoreInvoiceTotal;

window.KintoVendorLabelCustomer=labelCustomerSnapshot;
window.vendorLogin=secureLogin;window.vendorLogout=secureLogout;window.loadOrders=loadSegmentOrders;window.renderVendorOrders=renderOrders;window.openV94VendorOrderDetails=openDetails;window.setV94VendorStoreStatus=setStatus;window.printV95VendorStoreInvoice=printStoreInvoice;window.vendorShippingCompanyChanged=vendorShippingCompanyChanged;window.vendorFreeShippingChanged=vendorFreeShippingChanged;window.saveVendorOrderShipping=saveVendorOrderShipping;window.vendorTableShippingChanged=vendorTableShippingChanged;window.vendorTableRateChanged=vendorTableRateChanged;window.vendorTableFreeShippingChanged=vendorTableFreeShippingChanged;window.saveVendorTableShipping=saveVendorTableShipping;window.MeshwarVendorV94={projectOrder:projectLegacyOrder,projectSegment,loadOrders:loadSegmentOrders,session,statuses:VENDOR_OPERATIONAL_STATUSES.slice()};
window.dispatchEvent(new CustomEvent('meshwar:vendor-segment-adapter-ready'));
})();
