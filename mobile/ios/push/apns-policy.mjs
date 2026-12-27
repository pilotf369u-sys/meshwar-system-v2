// Isolated candidate; caller must resolve recipient from trusted server-side event.
// No customer names, order values, order IDs, messages, tokens or URLs enter the lock-screen payload.
const TITLES=Object.freeze({
  customer:Object.freeze({admin:"إشعار من إدارة KINTO",orders:"تحديث طلب أو تقييم",prices:"تحديث سعر منتج",stores:"جديد متجر تتابعه"}),
  vendor:Object.freeze({orders:"تنبيه طلبات المتجر",admin:"إشعار من الإدارة"}),
  employee:Object.freeze({orders:"تنبيه الطلبات",messages:"رسالة جديدة"}),
  admin:Object.freeze({orders:"تنبيه إداري للطلبات",alerts:"تنبيه إداري"})
});
export function makePayload({role,section,offers=false,promotional=false}={}) {
  if(!Object.hasOwn(TITLES,role??"") || !Object.hasOwn(TITLES[role],section??""))throw new Error("PUSH_SCOPE_INVALID");
  if(role==="customer"&&(section==="prices"||section==="stores"||promotional)&&offers!==true)return null;
  return {aps:{alert:{title:"KINTO",body:TITLES[role][section]},sound:"default"},role,section};
}
export function endpoint(environment,deviceToken) {
  if(typeof deviceToken!=="string"||!/^([0-9a-f]{2}){16,256}$/.test(deviceToken))throw new Error("PUSH_DEVICE_INVALID");
  if(environment!=="sandbox"&&environment!=="production")throw new Error("PUSH_ENVIRONMENT_INVALID");
  return "https://"+(environment==="sandbox"?"api.sandbox.push.apple.com":"api.push.apple.com")+"/3/device/"+deviceToken;
}
export function responseAction(status,reason) {
  if(status===200)return "accepted";
  if(status===410&&reason==="Unregistered")return "invalidate";
  if(status===429||status>=500)return "retry-with-backoff";
  if(status===403)return "stop-configuration";
  return "inspect";
}
