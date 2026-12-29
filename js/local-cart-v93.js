/* KINTO V97 — global multi-store cart + independent vendor orders. */
/* Compatibility contract: rpc/checkout_independent_vendor_orders_v101 is superseded by V161. */
(()=>{'use strict';
const PREFIX='kinto_global_cart_v94',LEGACY_PREFIX='kinto_local_cart_v1',SUPABASE_URL='https://hsmmbloouskqdnptiiad.supabase.co',SUPABASE_KEY='sb_publishable_6_IDhNRdtxboDuCfBeAulQ_RRrBqpFH';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
const money=v=>Number(v||0).toLocaleString('en-US',{maximumFractionDigits:0});
const token=v=>encodeURIComponent(String(v||'').trim()||'unknown');
function customerShoppingSession(){try{return window.KintoCustomerSessionV150?.read?.()||null}catch{return null}}
function customerId(){try{if(localStorage.getItem('kinto_customer_logged_out_v150')==='1')return'guest';const direct=String(localStorage.getItem('meshwar_customer_id')||'').trim();if(direct)return direct;const logged=JSON.parse(localStorage.getItem('loggedInUser')||'null');if(logged?.id)return String(logged.id).trim()}catch{}return'guest'}
function requireCustomerShopping(){
  const session=customerShoppingSession(),id=customerId();
  if(session?.token||id!=='guest')return true;
  alert('يمكنك تصفح KINTO بحرية. لإضافة المنتجات للسلة وإتمام الشراء، سجّل دخول حساب العميل أولاً.');
  location.href='login.html';
  return false;
}
function currentStoreId(preferred){return String(preferred||window.__KINTO_STORE_ID__||window.MeshwarLocalStoreV4Context?.store?.id||new URLSearchParams(location.search).get('storeId')||'').trim()}
function makeScope(){const user=customerId();return{userId:user,key:`${PREFIX}_${token(user)}`}}
let scope=makeScope(),state=[],checkoutBusy=false,cloudReady=false,cloudSyncing=false,cloudSaveTimer=null,cloudPollTimer=null,lastCloudUpdatedAt='',cloudDirty=false,cloudRevision=0,cloudRetryTimer=null,cloudServerRevision=null,cloudConflict=false,cloudSavingSnapshot=null,cloudConfirmedItems=[];
function valid(x){return x&&String(x.store_id||'').trim()&&String(x.product_id||'').trim()&&Number(x.quantity)>0}
function normalize(input){const q=Math.max(1,Math.floor(Number(input.quantity)||1)),unit=Math.max(0,Number(input.unit_price_local)||0),old=Math.max(0,Number(input.old_unit_price_local)||0);return{store_id:String(input.store_id||'').trim(),store_name:String(input.store_name||'').trim(),product_id:String(input.product_id||'').trim(),product_name:String(input.product_name||'').trim(),image_url:String(input.image_url||input.product_image||''),selected_options:{color:String(input.selected_options?.color||''),size:String(input.selected_options?.size||''),volume:String(input.selected_options?.volume||'')},quantity:q,selected:input.selected!==false,unit_price_local:unit,old_unit_price_local:old||null,currency:String(input.currency||'IQD').trim().toUpperCase()||'IQD',fixed_price_addition:Math.max(0,Number(input.fixed_price_addition)||0),pricing_snapshot:{vendor_price_usd:Number(input.pricing_snapshot?.vendor_price_usd)||0,customer_price_usd:Number(input.pricing_snapshot?.customer_price_usd)||0,exchange_rate:Number(input.pricing_snapshot?.exchange_rate)||0,commission_rate:Number(input.pricing_snapshot?.commission_rate)||0,captured_at:input.pricing_snapshot?.captured_at||new Date().toISOString()}}}
function read(key=scope.key){try{const x=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(x)?x.filter(valid).map(normalize):[]}catch{return[]}}
// V189 cloud-only cart: localStorage is still used by account/session code,
// but cart content is never read from or written to localStorage.
function syncScope(){
  const next=makeScope();
  if(next.key===scope.key)return false;
  clearTimeout(cloudSaveTimer);
  scope=next;state=[];cloudReady=false;cloudDirty=false;cloudRevision++;
  cloudServerRevision=null;cloudConflict=false;cloudSavingSnapshot=null;cloudConfirmedItems=[];
  cloudSyncing=false;initializeCloudCart();return true;
}
function persistLocal(){} // intentionally no persistent cart cache
function notifyCart(){render();window.dispatchEvent(new CustomEvent('kinto:local-cart-change',{detail:{scope:{...scope},items:snapshot(),version:'v189-cloud-only'}}))}
function canEditCart(){
  if(checkoutBusy||!cloudReady||cloudConflict||cloudSyncing||cloudDirty||!cloudCustomerId()||!cloudSessionToken()){
    alert('أعد تسجيل الدخول إلى حساب العميل، ثم حاول إضافة المنتج للسلة مجدداً.');
    return false;
  }
  return true;
}
function save(){
  cloudSavingSnapshot=cloudSavingSnapshot||cloudConfirmedItems.map(x=>JSON.parse(JSON.stringify(x)));
  cloudDirty=true;cloudRevision++;
  // Keep pending mutations private until Supabase confirms the write.
  scheduleCloudSave();
}
function optionsKey(o={}){return['color','size','volume'].map(k=>String(o[k]||'').trim()).join('|')}
function itemKey(x){return String(x.store_id)+'::'+String(x.product_id)+'::'+optionsKey(x.selected_options)}

const stockProducts=new Map();
function stockObject(value){if(value&&typeof value==='object'&&!Array.isArray(value))return value;try{const parsed=JSON.parse(value);return parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed:{}}catch{return {}}}
function configuredStock(value){if(value===null||value===undefined||String(value).trim()==='')return Infinity;const n=Number(value);return Number.isFinite(n)?Math.max(0,Math.floor(n)):0}
function stockMatrixKey(selection={}){return ['color','size','volume'].map(key=>String(selection[key]||'').trim()).filter(Boolean).join('_')}
function stockLimit(product,selection={},items=[],excludeKey=null){
  if(!product||product.is_out_of_stock)return 0;
  const same=items.filter(item=>String(item.product_id)===String(product.id)&&itemKey(item)!==excludeKey);
  const used=rows=>rows.reduce((sum,item)=>sum+Math.max(0,Math.floor(Number(item.quantity)||0)),0);
  let limit=configuredStock(product.stock_quantity)-used(same);
  const options=stockObject(product.options),variants=stockObject(options.variant_stock);
  for(const [group,raw] of Object.entries(variants)){
    const key=({colors:'color',sizes:'size',volumes:'volume'})[group]||group;
    const chosen=String(selection[key]||selection[group]||'').trim(),values=stockObject(raw);
    if(!chosen||!Object.prototype.hasOwnProperty.call(values,chosen))continue;
    const available=configuredStock(values[chosen]);
    const matching=same.filter(item=>String(item.selected_options?.[key]||item.selected_options?.[group]||'').trim()===chosen);
    limit=Math.min(limit,available-used(matching));
  }
  const matrix=stockObject(options.matrix_stock),matrixKey=stockMatrixKey(selection);
  if(['color','size','volume'].filter(key=>String(selection[key]||'').trim()).length>=2&&Object.prototype.hasOwnProperty.call(matrix,matrixKey)){
    limit=Math.min(limit,configuredStock(matrix[matrixKey])-used(same.filter(item=>stockMatrixKey(item.selected_options)===matrixKey)));
  }
  return Math.max(0,limit);
}
async function loadStockProduct(id){
  const rows=await rest('local_products?select=id,stock_quantity,is_out_of_stock,options&id=eq.'+encodeURIComponent(id)+'&limit=1');
  const product=Array.isArray(rows)?rows[0]:null;
  if(!product)throw new Error('تعذر التحقق من مخزون المنتج.');
  stockProducts.set(String(id),product);
  return product;
}
async function validateCheckoutStock(items){
  const ids=[...new Set(items.map(item=>String(item.product_id)))];
  const products=await Promise.all(ids.map(loadStockProduct));
  for(const item of items){
    const product=products.find(product=>String(product.id)===String(item.product_id));
    const available=stockLimit(product,item.selected_options,items,itemKey(item));
    if(item.quantity>available)throw new Error('الكمية المطلوبة من '+item.product_name+' تتجاوز المتاح ('+(Number.isFinite(available)?available:'غير محدد')+'). عدّل كمية السلة ثم أعد الإرسال.');
  }
}

function add(input){if(!requireCustomerShopping())return snapshot();syncScope();if(!canEditCart())return snapshot();const next=normalize({...input,store_id:input?.store_id||currentStoreId(),selected:true});if(!valid(next))throw new Error('بيانات المنتج أو المتجر غير مكتملة.');const product=input?.stock_product;
if(!product)return loadStockProduct(next.product_id).then(fresh=>add({...input,stock_product:fresh})).catch(error=>{alert(error.message||'تعذر التحقق من المخزون.');return snapshot()});
if(product){
  stockProducts.set(next.product_id,product);
  const available=stockLimit(product,next.selected_options,state);
  if(next.quantity>available)throw new Error('المتاح للإضافة من هذا الاختيار: '+available);
}
const key=itemKey(next),found=state.find(x=>itemKey(x)===key);if(found){found.quantity=Math.max(1,Number(found.quantity)||1)+next.quantity;found.selected=true;found.unit_price_local=next.unit_price_local;found.old_unit_price_local=next.old_unit_price_local;found.pricing_snapshot=next.pricing_snapshot;found.fixed_price_addition=next.fixed_price_addition;found.product_name=next.product_name;found.image_url=next.image_url;found.store_name=next.store_name}else state.push(next);save();open();return snapshot()}
async function setQuantity(key,q){
  syncScope();const item=state.find(x=>itemKey(x)===key);if(!item)return;
  const requested=Math.max(1,Math.floor(Number(q)||1));
  try{
    const product=await loadStockProduct(item.product_id);
    syncScope();const current=state.find(x=>itemKey(x)===key);if(!current)return;
    if(!canEditCart())return;
    const available=stockLimit(product,current.selected_options,state,key);
    if(available<1){alert('هذا الاختيار غير متوفر حاليًا.');return}
    current.quantity=Math.min(requested,available);
    if(requested>available)alert('أقصى كمية متاحة لهذا الاختيار في السلة: '+available);
    save();
  }catch(error){alert('تعذر التحقق من الكمية: '+(error.message||error))}
}
function setSelected(key,value){syncScope();if(!canEditCart())return;const item=state.find(x=>itemKey(x)===key);if(!item)return;item.selected=value!==false;save()}
function remove(key){syncScope();if(!canEditCart())return;state=state.filter(x=>itemKey(x)!==key);save()}
function clear(){syncScope();if(!canEditCart())return;state=[];save()}
function snapshot(){return state.map(x=>JSON.parse(JSON.stringify(x)))}
function count(){return state.reduce((n,x)=>n+Math.max(1,Number(x.quantity)||1),0)}
function subtotal(items){return items.filter(x=>x.selected!==false).reduce((n,x)=>n+(Number(x.unit_price_local)||0)*(Number(x.quantity)||1),0)}
function group(items=state){return items.reduce((m,x)=>{(m[x.store_id]??=[]).push(x);return m},{})}
function selectedItems(){return state.filter(x=>x.selected!==false)}
function open(){syncScope();render();const drawer=document.getElementById('kintoLocalCartDrawer');if(drawer?.hasAttribute('data-kinto-cart-embedded')){drawer.scrollIntoView({behavior:'smooth',block:'start'});return}document.documentElement.classList.add('kinto-local-cart-open')}
function close(){document.documentElement.classList.remove('kinto-local-cart-open')}
async function rest(path,{method='GET',body=null,timeout=7000,returnRepresentation=false}={}){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);try{const r=await fetch(`${SUPABASE_URL}/rest/v1/${path}`,{method,signal:controller.signal,cache:'no-store',headers:{apikey:SUPABASE_KEY,Authorization:`Bearer ${SUPABASE_KEY}`,Accept:'application/json','Content-Type':'application/json',...(['POST','PATCH'].includes(method)?{Prefer:returnRepresentation?'return=representation':'return=minimal'}:{})},body:body===null?null:JSON.stringify(body)});if(!r.ok)throw new Error((await r.text().catch(()=>''))||`HTTP ${r.status}`);if(r.status===204)return null;const text=await r.text();return text?JSON.parse(text):null}catch(e){if(e?.name==='AbortError')throw new Error('انتهت مهلة الاتصال أثناء إرسال الطلب.');throw e}finally{clearTimeout(timer)}}
function cloudSessionToken(){return String(customerShoppingSession()?.token||'').trim()}
function cloudCustomerId(){const id=String(scope.userId||'').trim();return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)?id:''}
function mergeCartItems(remoteItems,localItems){const merged=new Map();for(const raw of [...(Array.isArray(remoteItems)?remoteItems:[]),...(Array.isArray(localItems)?localItems:[])]){const item=normalize(raw);if(!valid(item))continue;const key=itemKey(item),previous=merged.get(key);merged.set(key,previous?normalize({...previous,...item,quantity:Math.max(Number(previous.quantity)||1,Number(item.quantity)||1),selected:previous.selected!==false||item.selected!==false}):item)}return[...merged.values()]}
// V189: Supabase is authoritative on device startup. Optimistic concurrency
// prevents a stale tab/device from overwriting newer cart changes.
async function pushCloudCart(){
  const id=cloudCustomerId(),sessionToken=cloudSessionToken();
  if(!sessionToken||!id||!cloudReady||!cloudDirty||cloudSyncing||cloudConflict||cloudServerRevision===null)return false;
  cloudSyncing=true;
  const revision=cloudRevision,items=snapshot(),expected=cloudServerRevision;
  const previous=cloudSavingSnapshot||[];
  try{
    const result=await rest('rpc/customer_cart_put_v189',{method:'POST',returnRepresentation:true,body:{p_customer_id:id,p_items:items,p_expected_revision:expected,p_session_token:sessionToken}});
    if(id!==cloudCustomerId()||sessionToken!==cloudSessionToken())return false;
    cloudServerRevision=Number(result.revision);
    lastCloudUpdatedAt=String(result?.updated_at||lastCloudUpdatedAt);
    if(revision===cloudRevision){cloudDirty=false;cloudSavingSnapshot=null;cloudConfirmedItems=items;notifyCart();}
    return true;
  }catch(e){
    if(id!==cloudCustomerId()||sessionToken!==cloudSessionToken())return false;
    if(revision===cloudRevision){state=previous;cloudDirty=false;cloudSavingSnapshot=null;notifyCart();}
    if(String(e.message||e).includes('CART_REVISION_CONFLICT')){
      cloudConflict=true;
      console.warn('KINTO V189 cart conflict: unconfirmed local edits reverted; cloud not overwritten.',e);
      alert('تم تعديل السلة من جهاز آخر. لم نكتب فوق التعديل الأحدث. أعد تحميل الصفحة لمشاهدة السلة السحابية قبل إجراء تغييرات جديدة.');
    }else console.warn('KINTO cloud cart save deferred:',e);
    return false;
  }finally{
    if(id===cloudCustomerId()&&sessionToken===cloudSessionToken()){
      cloudSyncing=false;
      if(cloudDirty&&!cloudConflict)scheduleCloudSave(3000);
      // The save completion notification above can render while cloudSyncing
      // is still true, leaving checkout disabled until the drawer is reopened.
      // Re-render only after the pending flag is cleared.
      render();
    }
  }
}
function scheduleCloudSave(delay=350){
  if(!cloudReady||!cloudCustomerId()||!cloudDirty||cloudConflict)return;
  clearTimeout(cloudSaveTimer);
  cloudSaveTimer=setTimeout(()=>{pushCloudCart()},delay);
}
async function pullCloudCart(){
  const id=cloudCustomerId(),sessionToken=cloudSessionToken();
  if(!sessionToken||!id||cloudSyncing||cloudDirty||cloudConflict)return;
  cloudSyncing=true;
  const revision=cloudRevision;
  try{
    const result=await rest('rpc/customer_cart_get_v189',{method:'POST',body:{p_customer_id:id,p_session_token:sessionToken}});
    if(id!==cloudCustomerId()||sessionToken!==cloudSessionToken())return;
    if(!cloudDirty&&revision===cloudRevision){
      state=(Array.isArray(result?.items)?result.items:[]).filter(valid).map(normalize);
      cloudConfirmedItems=snapshot();
      cloudServerRevision=Number(result?.revision??0);
      persistLocal();
      render();
      lastCloudUpdatedAt=String(result?.updated_at||'');
    }
    cloudReady=true;
  }catch(e){
    console.warn('KINTO cloud cart unavailable; edits disabled until load succeeds:',e);
  }finally{if(id===cloudCustomerId()&&sessionToken===cloudSessionToken()){cloudSyncing=false;render()}}
}
async function initializeCloudCart(){
  clearInterval(cloudPollTimer);
  clearTimeout(cloudSaveTimer);
  cloudReady=false;
  cloudServerRevision=null;
  cloudConflict=false;
  lastCloudUpdatedAt='';
  if(!cloudCustomerId())return;
  await pullCloudCart();
  if(cloudDirty&&!cloudReady){cloudConflict=true;console.warn('KINTO V189: cart changed before cloud loaded; refresh required to avoid overwriting newer cloud data.');alert('تعذر تأكيد مزامنة السلة قبل التعديل. أعد تحميل الصفحة بعد التأكد من الاتصال لتجنب تعارض السلة.');}
  if(cloudDirty&&cloudReady)scheduleCloudSave();
  cloudPollTimer=setInterval(()=>{if(cloudDirty)scheduleCloudSave(0);else pullCloudCart()},8000);
}
async function loadCustomer(id){if(id==='guest')return null;const {data:rows,error}=await KintoCustomerDirectoryV1.from(null).eq('id',id).limit(1);if(error)throw error;const customer=Array.isArray(rows)?rows[0]:null;if(!customer)throw new Error('تعذر العثور على بيانات العميل الحالي.');return customer}
function shippingDestination(customer){const c=customer||{};return{country:c.country||c.country_name||c.country_code||'',governorate:c.governorate||c.state||c.province||c.city||'',city:c.city||c.province||'',area:c.area||c.district||c.neighborhood||'',address:c.address||c.address_details||c.full_address||c.delivery_address||''}}
async function removeSubmitted(keys){
  // Orders are already confirmed. Never turn a successful checkout into a failed order
  // because cloud-cart cleanup raced another device.
  const sent=new Set(keys),id=cloudCustomerId(),sessionToken=cloudSessionToken();
  cloudSyncing=true;
  for(let attempt=0;attempt<3;attempt++){
    try{
      const remote=await rest('rpc/customer_cart_get_v189',{method:'POST',body:{p_customer_id:id,p_session_token:sessionToken}});
      if(id!==cloudCustomerId()||sessionToken!==cloudSessionToken())return false;
      const rows=(Array.isArray(remote?.items)?remote.items:[]).filter(valid).map(normalize);
      const remaining=rows.filter(x=>!sent.has(itemKey(x)));
      if(remaining.length===rows.length){state=remaining;cloudConfirmedItems=remaining;cloudServerRevision=Number(remote.revision);cloudDirty=false;cloudSavingSnapshot=null;cloudSyncing=false;notifyCart();return true;}
      const result=await rest('rpc/customer_cart_put_v189',{method:'POST',returnRepresentation:true,body:{p_customer_id:id,p_items:remaining,p_expected_revision:Number(remote.revision),p_session_token:sessionToken}});
      if(id!==cloudCustomerId()||sessionToken!==cloudSessionToken())return false;
      state=remaining;cloudConfirmedItems=remaining;cloudServerRevision=Number(result.revision);
      cloudDirty=false;cloudSavingSnapshot=null;cloudSyncing=false;notifyCart();return true;
    }catch(error){
      if(id!==cloudCustomerId()||sessionToken!==cloudSessionToken())return false;
      if(!String(error.message||error).includes('CART_REVISION_CONFLICT'))break;
    }
  }
  if(id!==cloudCustomerId()||sessionToken!==cloudSessionToken())return false;
  // Never report order failure or re-upload stale cart data after successful checkout.
  cloudConflict=true;cloudDirty=false;cloudSyncing=false;
  alert('تم إنشاء الطلب بنجاح، لكن تعذر تحديث السلة السحابية. يرجى تحديث الصفحة ومراجعة السلة قبل طلب جديد.');
  return false;
}
// Reconcile only this new price adjustment; preserve existing cart, stock, payment and ordering behavior.
async function reconcileFixedPriceAddition(items){
 const ids=[...new Set(items.map(x=>String(x.store_id)))];
 if(!ids.every(id=>/^[0-9a-f-]{36}$/i.test(id)))throw Error('تعذر التحقق من أسعار المتاجر.');
 const rows=await rest('kinto_local_stores_public_v1?select=id,fixed_price_addition&id=in.('+ids.map(encodeURIComponent).join(',')+')');
 const values=new Map((rows||[]).map(row=>[String(row.id),Math.max(0,Number(row.fixed_price_addition)||0)]));
 const changed=items.filter(x=>values.has(String(x.store_id))&&values.get(String(x.store_id))!==x.fixed_price_addition);
 if(!changed.length)return false;
 for(const x of changed){
   const current=state.find(y=>itemKey(y)===itemKey(x));if(!current)continue;
   const amount=values.get(String(x.store_id)),delta=amount-current.fixed_price_addition;
   current.unit_price_local=Math.max(0,current.unit_price_local+delta);
   if(current.old_unit_price_local!=null)current.old_unit_price_local=Math.max(0,current.old_unit_price_local+delta);
   current.fixed_price_addition=amount;
 }
 save();return true;
}
function buildStores(items){return Object.values(group(items)).map(storeItems=>{const first=storeItems[0]||{},qty=storeItems.reduce((n,x)=>n+Math.max(1,Number(x.quantity)||1),0),sum=subtotal(storeItems);return{store_id:String(first.store_id),store_name:first.store_name||'متجر محلي',item_count:storeItems.length,quantity:qty,subtotal_local:sum,currency:first.currency||'IQD'}})}
function showConfirmedOrders(customerId,refs){
 if(String(customerId)!==cloudCustomerId())return;
 const url=new URL('dashboard.html',location.href);
 url.searchParams.set('customerId',customerId);
 url.searchParams.set('tab','activeOrders');
 url.searchParams.set('orderScope','local');
 try{
  sessionStorage.setItem('kinto.checkout.'+customerId,JSON.stringify({refs,at:Date.now()}));
 }catch{}
 location.assign(url.href);
}
async function checkout(){
 if(!requireCustomerShopping())return{ok:false,error:new Error('CUSTOMER_LOGIN_REQUIRED')};
 if(window.KINTO_STAFF_CUSTOMER_READ_ONLY===true){alert('وضع مشاهدة فقط: لا يمكن إنشاء طلب باسم العميل.');return{ok:false,error:new Error('STAFF_CUSTOMER_READ_ONLY')}}
 syncScope();
 if(!cloudReady||cloudConflict||cloudDirty||cloudSyncing){alert('انتظر اكتمال حفظ السلة في Supabase قبل إنشاء الطلب.');return}
 if(checkoutBusy)return;
 const items=selectedItems().map(item=>JSON.parse(JSON.stringify(item)));
 if(!items.length)return alert('حدد منتجاً واحداً على الأقل لإتمام الطلب.');
 const expectedStores=buildStores(items).length;if(!expectedStores)return alert('تعذر تحديد المتاجر المختارة.');
 checkoutBusy=true;render();
 try{
  await validateCheckoutStock(items);
  if(await reconcileFixedPriceAddition(items)){open();alert('تم تحديث أسعار المنتجات. راجع إجمالي السلة ثم أعد إتمام الطلب.');return {ok:false,priceUpdated:true}}
  const customer=await loadCustomer(scope.userId),submittedKeys=items.map(itemKey),rpcItems=items.map(x=>({store_id:String(x.store_id),product_id:String(x.product_id),selected_options:{...x.selected_options},quantity:Math.max(1,Math.floor(Number(x.quantity)||1))}));
  const paymentMode=typeof window.KintoPaymentP5V1?.getMode==='function'?await window.KintoPaymentP5V1.getMode():'unknown';
  if(paymentMode==='electronic'){
   // The payment review is a separate dialog; the cart drawer must not cover it.
   close();
   await window.KintoPaymentP5V1.checkout({items:rpcItems,shipping:shippingDestination(customer),onPaid:async result=>{
    await removeSubmitted(submittedKeys);
    const refs=result?.order_ids?.length?result.order_ids:(result?.checkout?.orders||[]).map(o=>o.order_code);
    showConfirmedOrders(customer.id,refs);
   }});
   const review=document.getElementById('kintoPaymentP5Modal');
   review?.addEventListener('click',event=>{
    if(event.target===review||event.target.closest?.('[data-close],[data-cancel],.kp5-close'))open();
   });
   return{ok:true,p5:true};
  }
  if(paymentMode!=='manual')throw new Error(paymentMode==='unauthorized'?'الدفع الإلكتروني التجريبي متاح لحسابات اختبار مخوّلة فقط. لم يُرسل الطلب ولم تُمسح السلة.':paymentMode==='blocked'?'الدفع الإلكتروني أو الانتقال بين وضعي الدفع غير متاح حالياً. لم يُرسل الطلب ولم تُمسح السلة.':'تعذر التحقق من وضع الدفع. لم يُرسل الطلب اليدوي أو الإلكتروني؛ أعد المحاولة بعد استعادة الاتصال.');
  const result=await rest('rpc/kinto_checkout_session_v1_customer_first',{method:'POST',timeout:15000,body:{p_session_token:cloudSessionToken(),p_customer_shipping:shippingDestination(customer),p_items:rpcItems}}),orders=Array.isArray(result?.orders)?result.orders:[];
  if(orders.length!==expectedStores)throw new Error('لم يؤكد النظام إنشاء طلب مستقل لكل متجر.');
  const codes=orders.map(x=>String(x?.order_code||'').trim());if(codes.some(code=>!/^KN-\d{6,}$/.test(code))||new Set(codes).size!==codes.length)throw new Error('لم تُرجع قاعدة البيانات أرقام KN مستقلة وصالحة.');
  await removeSubmitted(submittedKeys);
  showConfirmedOrders(customer.id,codes);
  return{ok:true,orders,orderCodes:codes,checkoutGroupId:result.checkout_group_id}
 }catch(e){console.error('KINTO independent checkout failed',e);open();alert('تعذر إرسال الطلبات المستقلة: '+(e.message||e));return{ok:false,error:e}}
 finally{checkoutBusy=false;render()}
}
function ensureUi(){if(document.getElementById('kintoLocalCartDrawer'))return;const trigger=document.createElement('button');trigger.type='button';trigger.className='kinto-local-cart-trigger';trigger.id='kintoLocalCartTrigger';trigger.innerHTML='🛒 السلة <span class="kinto-local-cart-count" id="kintoLocalCartCount">0</span>';trigger.addEventListener('click',open);document.body.appendChild(trigger);const back=document.createElement('div');back.className='kinto-local-cart-backdrop';back.addEventListener('click',close);document.body.appendChild(back);const drawer=document.createElement('aside');drawer.id='kintoLocalCartDrawer';drawer.className='kinto-local-cart-drawer';drawer.innerHTML='<div class="kinto-local-cart-head"><h2 class="kinto-local-cart-title">السلة متعددة المتاجر</h2><button type="button" class="kinto-local-cart-close">×</button></div><div class="kinto-local-cart-body" id="kintoLocalCartBody"></div><div class="kinto-local-cart-foot"><div id="kintoLocalCartSuccess" class="kinto-local-cart-success" hidden></div><div class="kinto-local-cart-grand"><span>إجمالي السلة التقديري</span><strong id="kintoLocalCartGrand">IQD 0</strong></div><button type="button" class="kinto-local-cart-checkout" id="kintoLocalCartCheckout">إتمام الشراء</button><div class="kinto-local-cart-note">تُحدد أجور التوصيل حسب المنطقة، وتظهر في الفاتورة، وتُدفع عند الاستلام.</div></div>';drawer.querySelector('.kinto-local-cart-close').addEventListener('click',close);drawer.querySelector('#kintoLocalCartCheckout').addEventListener('click',checkout);drawer.addEventListener('change',e=>{const box=e.target.closest?.('[data-cart-select]');if(box)setSelected(box.dataset.key,box.checked)});drawer.addEventListener('click',e=>{const b=e.target.closest('[data-cart-action]');if(!b)return;const key=b.dataset.key,item=state.find(x=>itemKey(x)===key);if(b.dataset.cartAction==='remove')remove(key);else if(item&&b.dataset.cartAction==='plus')setQuantity(key,item.quantity+1);else if(item&&b.dataset.cartAction==='minus')setQuantity(key,Math.max(1,item.quantity-1))});document.body.appendChild(drawer)}
function render(){
  syncScope();
  if(!cloudDirty)return renderConfirmedView();
  const pending=state;
  state=cloudConfirmedItems;
  try{return renderConfirmedView()}finally{state=pending}
}
function renderConfirmedView(){ensureUi();const countEl=document.getElementById('kintoLocalCartCount'),body=document.getElementById('kintoLocalCartBody'),grand=document.getElementById('kintoLocalCartGrand'),checkoutBtn=document.getElementById('kintoLocalCartCheckout');if(countEl)countEl.textContent=String(cloudDirty?cloudConfirmedItems.reduce((n,x)=>n+Math.max(1,Number(x.quantity)||1),0):count());if(!body||!grand)return;const selected=selectedItems();if(checkoutBtn){checkoutBtn.disabled=checkoutBusy||cloudDirty||cloudSyncing||cloudConflict||!cloudReady||!selected.length;checkoutBtn.textContent=checkoutBusy?'جاري إنشاء الطلبات...':cloudConflict?'تعارض في مزامنة السلة':(cloudDirty||cloudSyncing)?'جاري حفظ السلة...':!cloudReady?'جاري تحميل السلة...':'إتمام الشراء'}if(!state.length){body.innerHTML='<div class="kinto-local-cart-empty">السلة متعددة المتاجر فارغة حالياً.</div>';grand.textContent='IQD 0';return}body.innerHTML=Object.entries(group()).map(([store,storeItems])=>{const currency=storeItems[0]?.currency||'IQD';return `<section class="kinto-local-cart-store" data-store-id="${esc(store)}"><div class="kinto-local-cart-store-title">${esc(storeItems[0]?.store_name||'متجر محلي')}</div>${storeItems.map(x=>{const key=itemKey(x),opts=[x.selected_options?.color&&'اللون: '+x.selected_options.color,x.selected_options?.size&&'المقاس: '+x.selected_options.size,x.selected_options?.volume&&'الحجم: '+x.selected_options.volume].filter(Boolean).join(' · '),isSelected=x.selected!==false,line=(Number(x.unit_price_local)||0)*(Number(x.quantity)||1);return `<div class="kinto-local-cart-item ${isSelected?'':'is-unselected'}"><label class="kinto-local-cart-select" title="احتساب المنتج ضمن الطلب"><input type="checkbox" data-cart-select data-key="${esc(key)}" ${isSelected?'checked':''}><span aria-hidden="true"></span></label><img class="kinto-local-cart-img" src="${esc(x.image_url)}" alt=""><div><div class="kinto-local-cart-name">${esc(x.product_name)}</div>${opts?`<div class="kinto-local-cart-options">${esc(opts)}</div>`:''}<div class="kinto-local-cart-price"><span class="kinto-money" dir="ltr">${money(x.unit_price_local)} ${esc(currency)}</span><span class="kinto-price-op">×</span><span dir="ltr">${x.quantity}</span><span class="kinto-price-op">=</span><strong class="kinto-money" dir="ltr">${money(line)} ${esc(currency)}</strong></div><div class="kinto-local-cart-actions"><div class="kinto-local-cart-qty"><button data-cart-action="minus" data-key="${esc(key)}">−</button><span>${x.quantity}</span><button data-cart-action="plus" data-key="${esc(key)}">+</button></div><button class="kinto-local-cart-remove" data-cart-action="remove" data-key="${esc(key)}">حذف</button></div></div></div>`}).join('')}<div class="kinto-local-cart-store-total">مجموع المتجر: <span dir="ltr">${money(subtotal(storeItems))} ${esc(currency)}</span></div></section>`}).join('');grand.innerHTML=`<span dir="ltr">${money(subtotal(state))} ${esc(state[0]?.currency||'IQD')}</span>`}
const api={stockLimit,loadStockProduct,add,addItem:add,setQuantity,setSelected,remove,clear,checkout,render,syncCloud:initializeCloudCart,getItems:()=>{syncScope();return snapshot()},getCount:()=>{syncScope();return count()},getScope:()=>({...scope}),getStores:()=>buildStores(state),open,close,version:'v189-cloud-only'};Object.defineProperty(api,'storageKey',{enumerable:true,get:()=>scope.key});window.KintoLocalCartV93=api;window.KintoGlobalCartV94=api;function startCart(){render();initializeCloudCart()}if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',startCart,{once:true});else startCart();window.addEventListener('storage',e=>{if(['meshwar_customer_id','loggedInUser'].includes(e.key)){syncScope();render()}});// Returning with the browser Back button may restore the same document from BFCache.
// beforeunload stopped our poll/save timers; pageshow must resume them or checkout
// can remain disabled forever after a pending selection/removal.
window.addEventListener('pageshow',event=>{
  if(!event.persisted)return;
  if(!cloudReady){initializeCloudCart();render();return}
  if(cloudDirty&&!cloudConflict)scheduleCloudSave(0);
  clearInterval(cloudPollTimer);
  cloudPollTimer=setInterval(()=>{if(cloudDirty)scheduleCloudSave(0);else pullCloudCart()},8000);
  if(!cloudDirty&&!cloudSyncing&&!cloudConflict)pullCloudCart();
  render();
});
window.addEventListener('beforeunload',()=>{clearTimeout(cloudSaveTimer);clearInterval(cloudPollTimer)});
})();
