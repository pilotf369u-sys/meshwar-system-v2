import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createContext,Script} from 'node:vm';

export const rendererHash='d4c015ff308233771ee9f851c321f30a3fcd69737933373d4267066c062ac8d9';
const renderer=readFileSync(new URL('./invoice-renderer-v94.js',import.meta.url));

// All functions exposed to the renderer are created inside its context.
// The renderer HTML is collected as text and never evaluated.
const bootstrap=new Script(String.raw`
const input=JSON.parse(inputJson);
let blocked=false, html='', outcome='', currencyUnproved=false;
const window={}, document={addEventListener(){},createElement(){return {}},head:{appendChild(){}}};
const console={warn(){},error(){}};
class AbortController { signal={}; abort(){} }
const setTimeout=()=>0, clearTimeout=()=>{};
const blockedRead=()=>{blocked=true;throw Error('Renderer dependency unavailable')};
const fetch=async (url,options)=>{
 if(options?.method && options.method!=='GET')return blockedRead();
 if(url==='https://hsmmbloouskqdnptiiad.supabase.co/rest/v1/settings?select=value&key=eq.site_settings&limit=1')
  return {ok:true,json:async()=>[]};
 const prefix='https://hsmmbloouskqdnptiiad.supabase.co/rest/v1/local_products?select=id,product_name,stock_quantity,options&id=in.(';
 if(typeof url!=='string'||!url.startsWith(prefix)||!url.endsWith(')'))return blockedRead();
 const ids=url.slice(prefix.length,-1).split(',');
 const stock=ids.map(id=>input.stock.find(row=>row.id===id));
 if(stock.some(row=>!row))return blockedRead();
 return {ok:true,json:async()=>stock};
};
const invoiceWindow={document:{open(){html=''},write(value){html+=value},close(){}}};
`);
const render=new Script(String.raw`
void window.KintoBundleV93.printInvoice({...input.order,_kintoCustomerLoaded:true},{canonicalOnly:true,invoiceWindow})
 .then(page=>{
  if(blocked||!page||page._invoiceErrorV58)return;
  const totals=window.KintoBundleV93.totals(page._invoiceOrderV58);
  const currency=String(totals.currency).toUpperCase();
  currencyUnproved=(totals.delivery>0&&String(totals.deliveryCurrency).toUpperCase()!==currency)||
   [totals.reward,totals.campaign].some(discount=>discount.amount>0&&discount.currency!==currency);
  outcome=html;
 },()=>{outcome=''});
`);

export function renderInvoiceTotal(order,stock,{source=renderer}={}){
 if(createHash('sha256').update(source).digest('hex')!==rendererHash)
  throw Error('RENDERER_HASH_MISMATCH');
 const inputJson=JSON.stringify({order,stock});
 if(Buffer.byteLength(inputJson)>131072)throw Error('INVOICE_INPUT_TOO_LARGE');
 const context=createContext({inputJson},{codeGeneration:{strings:false,wasm:false},microtaskMode:'afterEvaluate'});
 const settings={timeout:500};
 bootstrap.runInContext(context,settings);
 new Script(source.toString('utf8'),{filename:'pinned-invoice-renderer-v94.js'}).runInContext(context,settings);
 render.runInContext(context,settings);
 const html=new Script('outcome').runInContext(context,settings);
 if(!html)throw Error('INVOICE_RENDER_UNAVAILABLE');
 const totals=html.split('<div class="card totals">');
 if(totals.length!==2)throw Error('INVOICE_TOTAL_UNPROVED');
 const rows=[...totals[1].matchAll(/<div class="grand"><span>([^<]+)<\/span><b dir="ltr">([^<]+)<\/b><\/div>/g)];
 if(rows.length!==1||rows[0][1]!=='الإجمالي')throw Error('INVOICE_TOTAL_UNPROVED');
 return Object.freeze({label:rows[0][1],total:rows[0][2],currencyUnproved:new Script('currencyUnproved').runInContext(context,settings)});
}
