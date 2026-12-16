(function(global){
 'use strict';
 function parse(value){
  const text=String(value??'').trim().replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)%16));
  if(!/^\+?[0-9 ().-]+$/.test(text))return null;
  const raw=text.replace(/[ ().-]/g,'');
  const international=/^(\+|00)/.test(raw);
  const number=raw.replace(/^(\+|00)/,'');
  return {number,international};
 }
 function iraqi(parsed){
  if(!parsed)return '';
  const {number:n,international}=parsed;
  if(/^9647\d{9}$/.test(n))return n.slice(3);
  if(!international&&/^0?7\d{9}$/.test(n))return n.slice(-10);
  return '';
 }
 function whatsapp(value,country){
  const p=parse(value);
  if(!p)return '';
  const n=p.number,region=String(country||'').trim().toLowerCase();
  if(/^9647\d{9}$/.test(n)||/^905\d{9}$/.test(n))return n;
  if(/^(964[07]|90[05])/.test(n)&&(p.international||n.length>10))return '';
  if(p.international)return /^(?!9640|900)[1-9]\d{7,14}$/.test(n)?n:'';
  if((!region||/^(العراق|عراق|iq|iraq|🇮🇶|964|\+964)$/.test(region))&&iraqi(p))return '964'+iraqi(p);
  if(/^(تركيا|تركية|tr|turkey|türkiye|90|\+90)$/.test(region)&&/^0?5\d{9}$/.test(n))return '90'+n.slice(-10);
  if(/^0|^964|^90/.test(n))return '';
  return /^[1-9]\d{10,14}$/.test(n)?n:'';
 }
 function link(value,country){
  const n=whatsapp(value,country);
  return n?' <a class="btn-whatsapp" href="https://wa.me/'+n+'" target="_blank" rel="noopener noreferrer">واتساب</a>':'';
 }
 async function customerAlias(input,client){
  const short=iraqi(parse(input));
  if(!short)return '';
  for(const candidate of ['0'+short,short]){
   if(candidate===input)continue;
   const {data,error}=await client.rpc('login_role_resolver_v299',{p_identity:candidate});
   if(error)throw error;
   if(data?.ok&&(data.role==='customer'||data.roles?.includes('customer')))return candidate;
  }
  return '';
 }
 global.KintoCustomerPhone=Object.freeze({whatsapp,link,customerAlias});
})(window);
