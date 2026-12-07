// Synthetic evidence approximates a future, independently trusted server input.
// This fixture cannot authenticate or read real orders, customers or cards.
import {rendererHash} from './render.mjs';

export const orderId='11111111-2222-3333-4444-555555555555';
export const customerId='customer-fixture';
export const sessionToken='fixture-session-only-0123456789';
export const productId='22222222-2222-2222-2222-222222222222';
export const switches={KINTO_G16_EMERGENCY_STOP:'false',KINTO_G16_INSTRUCTIONS_APPROVED:'true'};
export function context(patch={},evidence={}){
 const order={id:orderId,customer_id:customerId,order_code:'KN-000160',status:'تمت الموافقة - بانتظار الدفع',
  delivery_payment_type:'paid_prepaid',total_price:100,currency:'USD',delivery_fee:5,external_shipping_fee:3,
  created_at:'2026-12-07T10:00:00Z',details:{},...patch};
 const revision='fixture-verified-r1';
 return {order,revision,stock:[{id:productId,stock_quantity:20,options:{}}],evidence:{
  mode:'canonical-approved-current',orderId,customerId,revision,rendererHash,...evidence
 }};
}
export function repository(invoice=context()){
 const binding={orderId,customerId};
 const employee={id:'employee-fixture',role:'employee',permissions:{orders:true}};
 const cards=[{id:'33333333-3333-3333-3333-333333333333',method_type:'manual',is_enabled:true,
  destination_verified_at:'2026-12-07T10:00:00Z',label:'بطاقة اختبار',provider:'مصرف اختبار',
  recipient_name:'مستفيد اختبار',account_reference:'TEST-0001'}];
 return {
  async rpc(name){if(name!=='kinto_g16_take_edge_budget_v1')throw Error('Unexpected fixture RPC');return {data:true}},
  async readEmployee(token){return token===sessionToken?employee:null},
  async readOrderBinding(id,order){return id===employee.id&&order===orderId?binding:null},
  async readInvoiceContext(id,customer){return id===orderId&&customer===customerId?invoice:null},
  async readVerifiedCards(){return cards}
 };
}
export const invoiceCases=[
 ['global with local and external shipping',{},'108 USD',true],
 ['global campaign and coupon', {reward_discount_amount:8,kinto_campaign_discount_amount:4},'96 USD',true],
 ['global campaign and coupon snapshots', {details:{
  reward_discount:{amount:6,currency:'$'},
  kinto_campaign_discount_snapshot:{amount:7,currency:'USD'}
 }},'95 USD',true],
 ['local store and local shipping', {currency:'IQD',total_price:9000,delivery_fee:3000,external_shipping_fee:0,
  details:{source:'local_store',product_id:productId,quantity:1}},'12,000 IQD',true],
 ['local bundle with stacked discounts', {currency:'IQD',total_price:10000,delivery_fee:1000,external_shipping_fee:0,
  reward_discount_amount:800,kinto_campaign_discount_amount:1200,
  details:{source:'local_cart_bundle',checkout_contract:'independent_vendor_orders',items:[{product_id:productId,quantity:2}]}},'9,000 IQD',true],
 ['global TRY with decimals',{currency:'TRY',total_price:100.51,delivery_fee:1.25,external_shipping_fee:0},'101.76 TRY',true],
 ['global mixed delivery',{delivery_currency:'IQD',delivery_fee:4000,shipping_company_name:'Fixture',
  reward_discount_amount:1000,reward_discount_currency:'IQD'},'103 USD + 3,000 IQD',false],
 ['foreign coupon',{reward_discount_amount:15,reward_discount_currency:'TRY'},'108 USD − 15 TRY',false],
 ['deferred delivery / paid goods',{delivery_payment_type:'product_paid_delivery_cod',reward_discount_amount:8},null,false],
 ['zero payable label',{total_price:0,external_shipping_fee:0,delivery_fee:0},'0 USD',false]
];
