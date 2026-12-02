const fs=require('node:fs');
const path=require('node:path');
const dash=fs.readFileSync(path.join(__dirname,'..','dashboard.html'),'utf8');
const available=dash.match(/const rows=\[\];stores\.forEach\(s=>\{const coupons=s\.querySelector\('\.kp-coupon-list'\);[\s\S]*?body\.innerHTML=\(rows\.join\(''\)\|\|empty\('لا توجد كوبونات متاحة حالياً\.'\)\)/);
if(!available)throw new Error('Available rewards view must render from active coupon rows only');
for(const required of ["s.querySelector('.kp-coupon-list')","coupons.querySelector('.kp-coupon-row')","coupons.outerHTML","لا توجد كوبونات متاحة حالياً."]){
 if(!available[0].includes(required))throw new Error('Missing available-coupon guard: '+required);
}
if(available[0].includes("s.cloneNode(true)"))throw new Error('Available view must not clone the full progress card');
if(available[0].includes("kp-goals")||available[0].includes("kp-progress-track")||available[0].includes("kp-cheer"))throw new Error('Progress-only UI leaked into available coupons');
console.log('Customer rewards available-view checks passed.');
