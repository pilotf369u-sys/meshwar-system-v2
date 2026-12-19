/* Customer My Orders: open the saved invoice and apply session-scoped KP proof when available. */
(()=>{
'use strict';
async function paidOrder(order){
  const load=window.KintoPaymentP5V1?.loadPayments;
  if(!load||!order?.id)return null;
  for(let page=1;;page++){
    const data=await load(page),payments=Array.isArray(data?.payments)?data.payments:[];
    const paid=payments.some(p=>p.status==='paid'&&p.payment_kind==='cart'
      &&Array.isArray(p.orders)&&p.orders.some(row=>String(row.order_id)===String(order.id)));
    if(paid){const d=typeof order.details==='string'?JSON.parse(order.details):order.details||{};
      return {...order,delivery_payment_type:'product_paid_delivery_cod',
        details:{...d,delivery_payment_type:'product_paid_delivery_cod'}}}
    if(page>=Math.max(1,Number(data?.pages)||1))return null;
  }
}
window.openCustomerOrderInvoice=function(index){
  const order=currentCustomerOrdersGlobal[index];
  if(!order)return;
  if(order.local_customer_first&&isWaitingCustomerApprovalStatus(order.status))return openCustomerDecisionPage(index,"approve");
  const invoiceOrder={...order,_kintoCustomerLoaded:true,_kintoCustomer:currentCustomerCloud||null};
  return window.KintoBundleV93.printInvoice(invoiceOrder,{
    canonicalOnly:true,
    async prepareOrder(savedOrder){
      try{
        return await paidOrder(savedOrder)||savedOrder;
      }catch(error){
        console.warn('Customer paid invoice proof unavailable',error);
        return savedOrder;
      }
    }
  });
};
})();
