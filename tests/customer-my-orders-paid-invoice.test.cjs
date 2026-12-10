const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const {test}=require('node:test');
const source=readFileSync('js/customer-my-orders-paid-invoice.js','utf8');

async function scenario(payments,{secondPage=false,fail=false}={}){
  const order={id:'o',total_price:218000,reward_discount_amount:1000,
    delivery_payment_type:'cod_full',details:{source:'local_cart_bundle'}};
  const before=JSON.stringify(order);
  const steps=[];
  const window={
    KintoPaymentP5V1:{async loadPayments(page){
      steps.push(page);
      if(fail)throw Error('offline');
      return {payments:page===1&&secondPage?[]:payments,pages:secondPage?2:1};
    }},
    KintoBundleV93:{async printInvoice(savedOrder,options){
      steps.push('open');
      assert.equal(options.canonicalOnly,true);
      return options.prepareOrder(savedOrder);
    }}
  };
  vm.runInNewContext(source,{window,currentCustomerOrdersGlobal:[order],
    currentCustomerCloud:null,console:{warn(){}}});
  const printed=await window.openCustomerOrderInvoice(0);
  assert.equal(JSON.stringify(order),before);
  assert.equal(printed.total_price,218000);
  assert.equal(printed.reward_discount_amount,1000);
  return {printed,steps};
}

const paid={status:'paid',payment_kind:'cart',orders:[{order_id:'o'}]};
test('opens directly and verifies paid cart proof across pages',async()=>{
  const {printed,steps}=await scenario([paid],{secondPage:true});
  assert.equal(printed.delivery_payment_type,'product_paid_delivery_cod');
  assert.deepEqual(steps,['open',1,2]);
});

test('opens the saved invoice when scoped payment proof is absent or unavailable',async()=>{
  for(const payments of [[],[{...paid,status:'failed'}],
    [{...paid,payment_kind:'campaign'}],[{...paid,orders:[{order_id:'other'}]}]]){
    assert.equal((await scenario(payments)).printed.delivery_payment_type,'cod_full');
  }
  assert.equal((await scenario([paid],{fail:true})).printed.delivery_payment_type,'cod_full');
});
