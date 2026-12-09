// Shared budget enforced by the restricted G16 SQL.
/** @param {{rpc: Function}} client @param {string} scope @param {string|null} actor */
export async function edgeBudgetStatus(client,scope,actor=null){
 if(actor!==null&&(typeof actor!=='string'||actor.length<1||actor.length>128||
  actor.trim()!==actor||/[\x00-\x1f\x7f]/.test(actor)))return 403;
 try{
  const {data,error}=await client.rpc('kinto_g16_customer_take_budget_v1',{p_scope:scope,p_actor:actor});
  if(error||typeof data!=='boolean')return 503;
  return data?0:429;
 }catch{return 503}
}

export function budgetError(status){
 return {ok:false,error:status===429?'RATE_LIMIT_EXCEEDED':status===403?'ACTOR_INVALID':'RATE_LIMIT_UNAVAILABLE'};
}
