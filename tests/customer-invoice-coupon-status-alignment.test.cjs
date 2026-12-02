const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const dash=fs.readFileSync(path.join(root,'dashboard.html'),'utf8');
const migration=fs.readFileSync(path.join(root,'supabase/migrations/20261202_v402_customer_invoice_coupon_status_alignment.sql'),'utf8');
const uiBlock=dash.match(/function isWaitingCustomerApprovalStatus\(s\)\{([^}]+)\}/);
if(!uiBlock)throw new Error('Customer invoice status predicate not found');
const statuses=[...uiBlock[1].matchAll(/s==='([^']+)'/g)].map(m=>m[1]);
const eligibility=migration.match(/and o\.status in\(([^)]+)\)/);
if(!eligibility)throw new Error('Coupon eligible-order status predicate not found');
for(const status of statuses){if(!eligibility[1].includes(status))throw new Error('Invoice status missing from coupon eligibility: '+status)}
for(const required of ['campaign_store_ids','q.campaign_id','public.kinto_order_store_id_v310(o)','coalesce(o.reward_discount_amount,0)=0']){
 if(!migration.includes(required))throw new Error('V401 read-model behavior was not preserved: '+required)
}
console.log('Customer invoice coupon status alignment checks passed ('+statuses.length+' UI statuses).');
