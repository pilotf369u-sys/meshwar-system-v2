const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('js/kinto-share-actions-v1.js','utf8');
const store='12345678-1234-4123-8123-123456789abc';
const product='aabbccdd-eeff-4123-8123-abcdef012345';
const enc=s=>Buffer.from(s.replace(/-/g,''),'hex').toString('base64url');
function click(host,kind,id,storeId=store,native=true){
  const location=new URL('https://'+host+'/store.html?storeId='+storeId);
  const sent=[],listeners={};
  const window=native?{KintoNativeShare:{share:(title,url)=>sent.push({title,url})}}:{};
  const document={readyState:'loading',createElement:()=>({}),getElementById:()=>null,head:{appendChild(){}},addEventListener:(name,fn)=>{listeners[name]=fn}};
  vm.runInNewContext(source,{window,document,location,URL,URLSearchParams,console,btoa,navigator:{userAgent:'Safari',share:async payload=>sent.push(payload)}});
  const card={dataset:{productStoreId:storeId},querySelector:()=>({textContent:'منتج'})};
  const button=kind==='p'?{dataset:{shareProductId:id},closest:()=>card}:kind==='page'?{id:'kintoStoreShareButton',dataset:{}}:{dataset:{shareStoreId:id,shareStoreName:'متجر'}};
  listeners.click({target:{closest:()=>button},preventDefault(){},stopPropagation(){}});
  assert.equal(sent.length,1);return sent[0].url;
}
assert.equal(click('shopkinto.com','p',product),'https://shopkinto.com/p/'+enc(product));
assert.equal(click('shopkinto.com','s',store),'https://shopkinto.com/s/'+enc(store));
assert.equal(click('shopkinto.com','page',store),'https://shopkinto.com/s/'+enc(store));
assert.equal(click('www.shopkinto.com','s',store),'https://shopkinto.com/s/'+enc(store));
assert.equal(click('shopkinto.com','p',product,store,false),'https://shopkinto.com/p/'+enc(product));
assert.match(click('pilotf369u-sys.github.io','p',product),/store\.html\?storeId=.*&productId=/);
assert.match(click('shopkinto.com.evil.example','s',store),/store\.html\?storeId=/);
assert.match(click('shopkinto.com','p','legacy-id'),/store\.html\?storeId=.*&productId=legacy-id/);
assert.equal('https://shopkinto.com/p/'.length+enc(product).length,46);
console.log('Web share click, Android bridge, native browser share, preview and legacy fallback PASS');
