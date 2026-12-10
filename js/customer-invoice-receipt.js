/* Customer-only controls for order images, receipt confirmation and reviews. */
(()=>{
'use strict';
const bundle=window.KintoBundleV93;
if(!bundle?.printInvoice)return;
const print=bundle.printInvoice;

function imageUrl(...candidates){
  for(const candidate of candidates){
    if(typeof candidate!=='string'||!candidate.trim())continue;
    try{
      const url=new URL(candidate.trim());
      if(url.protocol==='https:'||url.protocol==='http:')return url.href;
    }catch{}
  }
  return '';
}

function appendOrderImages(page,order){
  const doc=page.document;
  const actions=doc.querySelector('main.invoice .actions');
  if(!actions)return;
  const details=parseOrderDetails(order.details)||{};
  const photos=[
    ['صورة الطرد',imageUrl(order.parcel_image_url,details.parcel_image_url)],
    ['صورة إثبات التسليم',imageUrl(order.delivery_proof_url,order.pod_image_url,
      order.proof_of_delivery_url,details.delivery_proof_url,details.proof_of_delivery_url,details.pod_image_url)]
  ].filter(([,url])=>url);
  if(!photos.length)return;

  const controls=doc.createElement('div');
  controls.className='actions customer-invoice-photos';
  controls.style.cssText='display:flex;gap:8px;flex-wrap:wrap;justify-content:center';
  const dialog=doc.createElement('dialog');
  dialog.style.cssText='width:min(94vw,900px);border:1px solid #d5ddd9;border-radius:12px;text-align:center';
  const title=doc.createElement('h2');
  title.id='customer-invoice-photo-title';
  dialog.setAttribute('aria-labelledby',title.id);
  const status=doc.createElement('p');
  status.setAttribute('role','status');
  const image=doc.createElement('img');
  image.style.cssText='display:block;max-width:100%;max-height:65vh;object-fit:contain;margin:0 auto 12px';
  const close=doc.createElement('button');
  close.type='button';
  close.textContent='إغلاق';
  close.autofocus=true;
  close.addEventListener('click',()=>dialog.close());
  let request=0;
  dialog.addEventListener('close',()=>{
    request++;
    image.removeAttribute('src');
  });
  dialog.append(title,status,image,close);

  for(const [label,url] of photos){
    const button=doc.createElement('button');
    button.type='button';
    button.textContent='عرض '+label;
    button.addEventListener('click',async()=>{
      const current=++request;
      title.textContent=label;
      image.alt=label;
      status.textContent='جاري تحميل الصورة…';
      dialog.showModal();
      const fail=()=>{
        if(current===request)status.textContent='تعذر تحميل الصورة.';
      };
      try{
        const source=await (window.KintoAttachmentAccessV1?.resolve(url)??url);
        if(current!==request||!dialog.open)return;
        image.onload=()=>{if(current===request)status.textContent='';};
        image.onerror=fail;
        image.src=source;
      }catch{
        fail();
      }
    });
    controls.appendChild(button);
  }
  controls.appendChild(dialog);
  const header=doc.querySelector('main.invoice .invoice-head');
  if(header)header.after(controls);
  else actions.before(controls);
}

bundle.printInvoice=async function(order,...args){
  const page=await print.call(this,order,...args);
  if(page&&!page.closed&&!page._invoiceErrorV58&&order){
    appendOrderImages(page,order);
    if(String(order.status||'')==='تم التسليم')await appendCustomerDeliveryPage(page,order);
  }
  return page;
};
})();
