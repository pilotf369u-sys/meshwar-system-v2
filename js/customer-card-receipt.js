(()=>{
 'use strict';
 const confirmed=new Set(),loading=new Map();
 const body=()=>document.getElementById('activeOrdersTableBody');
 const visible=()=>body()?.querySelectorAll('tr:not([hidden]) [data-receipt-order]')||[];
 function draw(slot){
  const id=slot.dataset.receiptOrder;
  if(!slot.isConnected)return;
  const done=confirmed.has(id),reviews=window.KintoCustomerReviewsV135;
  const review=done&&reviews?.hasPendingReview?.(id);
  const state=review?'review':done?'done':'confirm';
  if(slot.dataset.state===state)return;
  slot.dataset.state=state;
  slot.replaceChildren();
  if(done){
   const note=document.createElement('small');
   note.textContent='✓ أكّدت الاستلام';
   slot.append(note);
   if(!review)return;
  }
  const button=document.createElement('button');
  button.type='button';
  button.className=review?'card-review':'card-confirm';
  button.textContent=review?'★ قيّم المنتجات':'✓ مراجعة واستلام';
  button.onclick=review?event=>reviews.activateReviewsTab(event):async()=>{
   if(confirmed.has(id)||window.KINTO_STAFF_CUSTOMER_READ_ONLY)return;
   const index=currentCustomerOrdersGlobal.findIndex(o=>String(o.id)===id&&o.status==='تم التسليم');
   if(index<0||button.disabled)return;
   button.disabled=true;
   try{
    const page=await window.openCustomerOrderInvoice(index);
    if(page&&!page.closed&&!page._invoiceErrorV58){
     page.document.getElementById('customerDeliveryConfirmation')?.scrollIntoView({block:'center'});
    }
   }catch(error){
    console.warn('Receipt invoice unavailable',error);
    alert('تعذر فتح الفاتورة. حاول مرة أخرى.');
   }finally{button.disabled=false}
  };
  slot.append(button);
 }
 function received(order){
  const id=String(order.id);
  confirmed.add(id);
  window.KintoCustomerReviewsV135?.refresh?.({silent:true});
  for(const slot of visible())if(slot.dataset.receiptOrder===id)draw(slot);
 }
 async function check(slot){
  const id=slot.dataset.receiptOrder;
  if(confirmed.has(id))return draw(slot);
  try{
   if(!loading.has(id))loading.set(id,customerReceiptState({id}).finally(()=>loading.delete(id)));
   const result=await loading.get(id);
   if(result?.confirmed||result?.confirmed_at)confirmed.add(id);
   else if(result?.confirmed!==false)throw Error('Receipt unavailable');
   draw(slot);
  }catch{
   if(confirmed.has(id))return draw(slot);
   const retry=document.createElement('button');
   retry.type='button';retry.textContent='إعادة التحقق من الاستلام';
   retry.onclick=()=>{retry.disabled=true;check(slot)};
   slot.replaceChildren(retry);
  }
 }
 function refresh(){
  if(window.KINTO_STAFF_CUSTOMER_READ_ONLY)return;
  for(const slot of visible())check(slot);
 }
 window.KintoCardReceipt={refresh,received,updateReviews(){
  for(const slot of visible())if(confirmed.has(slot.dataset.receiptOrder))draw(slot);
 }};
 window.addEventListener('pageshow',refresh);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
})();
