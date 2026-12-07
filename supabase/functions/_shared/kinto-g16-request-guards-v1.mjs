// Only used by the four G16 Edge endpoints. Keep the legacy absent permissions
// and partial boolean objects; present capabilities must be actual booleans.
export function canReadOrders(raw){
 if(raw==null||raw==='')return true;
 let value=raw;
 if(typeof raw==='string'){
  try{value=JSON.parse(raw)}catch{return false}
 }
 if(!value||Object.getPrototypeOf(value)!==Object.prototype)return false;
 if(Object.values(value).some(permission=>typeof permission!=='boolean'))return false;
 return value.orders!==false&&value.manage_orders!==false;
}

export async function edgeBudgetStatus(client,scope,actor=null){
 if(actor!==null&&(typeof actor!=='string'||actor.length<1||actor.length>128||
  actor.trim()!==actor||/[\x00-\x1f\x7f]/.test(actor)))return 403;
 try{
  const {data,error}=await client.rpc('kinto_g16_take_edge_budget_v1',{p_scope:scope,p_actor:actor});
  if(error||typeof data!=='boolean')return 503;
  return data?0:429;
 }catch{return 503}
}

export function budgetError(status){
 return {ok:false,error:status===429?'RATE_LIMIT_EXCEEDED':status===403?'ACTOR_INVALID':'RATE_LIMIT_UNAVAILABLE'};
}
