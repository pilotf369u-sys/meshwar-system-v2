import {createClient} from 'npm:@supabase/supabase-js@2';
import bcrypt from 'npm:bcryptjs@2.4.3';

const origin='https://pilotf369u-sys.github.io';
const enc=new TextEncoder();
const table='kinto_employee_email_challenges_g17';
const employeeRole=(v:unknown)=>['employee','موظف'].includes(String(v??'').trim().toLowerCase());
const adminRole=(v:unknown)=>['admin','أدمن','ادمن'].includes(String(v??'').trim().toLowerCase());
const uuid=(v:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const validPassword=(v:string)=>v===''||(v.length>=8&&enc.encode(v).length<=72);
async function digest(v:string){const b=await crypto.subtle.digest('SHA-256',enc.encode(v));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')}
const otpHash=(code:string,key:string)=>digest(JSON.stringify(['employee-edit-otp-v1',code,key]));
const passwordHash=(password:string,salt:string,key:string)=>digest(JSON.stringify(['employee-edit-password-v1',salt,password,key]));
function newCode(){const a=new Uint32Array(1);crypto.getRandomValues(a);return String(100000+(a[0]%900000))}
function validFields(name:string,phone:string){return !!name&&name.length<=120&&phone.length>=5&&phone.length<=40}

Deno.serve(async req=>{
 const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'POST,OPTIONS','Vary':'Origin','Content-Type':'application/json'};
 const out=(n:number,x:unknown)=>new Response(JSON.stringify(x),{status:n,headers});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST'||req.headers.get('origin')!==origin)return out(403,{ok:false,error:'DENIED'});
 const url=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),resend=Deno.env.get('RESEND_API_KEY'),email=Deno.env.get('KINTO_SECURITY_EMAIL'),backupEmail=Deno.env.get('KINTO_SECURITY_BACKUP_EMAIL');
 if(!url||!key||!resend||!email)return out(503,{ok:false,error:'UNCONFIGURED'});
 const sb=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 try{
  const b=await req.json(),session=String(b.session_token||'');
  if(session.length<20||session.length>512)return out(401,{ok:false,error:'ADMIN_DENIED'});
  const {data:admin,error:ae}=await sb.rpc('admin_session_identity_v147',{p_session_token:session});
  if(ae||admin?.ok!==true||!adminRole(admin.admin?.role)||!admin.admin?.id)return out(401,{ok:false,error:'ADMIN_DENIED'});
  const adminId=String(admin.admin.id);
  // Match the existing add/delete account rate limit and email recovery rules.
  if(b.action==='employee_edit_request'){
   const accountId=String(b.account_id||'').trim(),name=String(b.payload?.name||'').trim(),phone=String(b.payload?.phone||'').trim(),password=String(b.password||'');
   if(!uuid(accountId)||!validFields(name,phone))return out(400,{ok:false,error:'INVALID_EMPLOYEE'});
   if(!validPassword(password))return out(400,{ok:false,error:'INVALID_PASSWORD'});
   const {data:employee,error:ee}=await sb.from('employees').select('id,name,phone,role').eq('id',accountId).maybeSingle();
   if(ee)return out(500,{ok:false,error:'ACCOUNT_UPDATE_FAILED'});
   if(!employee||!employeeRole(employee.role)||accountId===adminId)return out(404,{ok:false,error:'EMPLOYEE_NOT_FOUND'});
   const {data:staff,error:se}=await sb.from('employees').select('id,phone,role');
   if(se)return out(500,{ok:false,error:'ACCOUNT_UPDATE_FAILED'});
   if(staff?.some(e=>String(e.id)!==accountId&&employeeRole(e.role)&&String(e.phone??'').trim().toLowerCase()===phone.toLowerCase()))return out(409,{ok:false,error:'SAME_ROLE_PHONE_EXISTS'});
   const since=new Date(Date.now()-15*60*1000).toISOString();
   const {count,error:qe}=await sb.from(table).select('id',{count:'exact',head:true}).eq('admin_id',adminId).gte('created_at',since);
   if(qe||count===null)return out(500,{ok:false,error:'CHALLENGE_CREATE_FAILED'});
   if(count>=3)return out(429,{ok:false,error:'RATE_LIMIT'});
   const {error:ie}=await sb.from(table).update({consumed_at:new Date().toISOString()}).eq('admin_id',adminId).is('consumed_at',null);
   if(ie)return out(500,{ok:false,error:'CHALLENGE_CREATE_FAILED'});
   const {data:recoveryMode}=await sb.from('kinto_security_recovery_g19').select('emergency_backup_until,emergency_target_admin_id').eq('singleton',true).maybeSingle();
   const backupModeActive=Boolean(backupEmail&&recoveryMode?.emergency_backup_until&&String(recoveryMode?.emergency_target_admin_id||'')===adminId&&new Date(recoveryMode.emergency_backup_until).getTime()>Date.now());
   const otpDestination=backupModeActive?backupEmail!:email;
   const otp=newCode(),salt=crypto.randomUUID(),expires=new Date(Date.now()+10*60*1000).toISOString();
   const clean={security_action:'edit_employee',account_id:accountId,name,phone,original_name:employee.name,original_phone:employee.phone,original_role:employee.role,password_salt:salt,password_commitment:await passwordHash(password,salt,key)};
   const {data:c,error:ce}=await sb.from(table).insert({admin_id:adminId,payload:clean,code_hash:await otpHash(otp,key),expires_at:expires}).select('id').single();
   if(ce||!c)return out(500,{ok:false,error:'CHALLENGE_CREATE_FAILED'});
   let mailOk=false;
   try{
    const mail=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+resend,'Content-Type':'application/json'},body:JSON.stringify({from:'KINTO Security <onboarding@resend.dev>',to:[otpDestination],subject:'KINTO — رمز تأكيد تعديل موظف',html:`<div dir="rtl" style="font-family:Arial,sans-serif"><h2>KINTO Security</h2><p>رمز تأكيد تعديل بيانات موظف:</p><p style="font-size:30px;font-weight:700;letter-spacing:5px">${otp}</p><p>صالح لمدة 10 دقائق ولمرة واحدة. إذا لم تطلب التعديل فلا تستخدم الرمز.</p></div>`})});
    mailOk=mail.ok;
   }catch{/* No OTP operation may proceed after a delivery failure. */}
   if(!mailOk){await sb.from(table).update({consumed_at:new Date().toISOString()}).eq('id',c.id);return out(502,{ok:false,error:'EMAIL_SEND_FAILED'})}
   return out(200,{ok:true,challenge_id:c.id,expires_in_seconds:600});
  }
  if(b.action==='employee_edit_verify'){
   const id=String(b.challenge_id||''),otp=String(b.code||'').trim(),password=String(b.password||'');
   if(!uuid(id)||!/^[0-9]{6}$/.test(otp))return out(400,{ok:false,error:'INVALID_CODE'});
   if(!validPassword(password))return out(400,{ok:false,error:'INVALID_PASSWORD'});
   const {data:c,error:ce}=await sb.from(table).select('*').eq('id',id).maybeSingle();
   if(ce||!c||c.admin_id!==adminId||c.consumed_at||new Date(c.expires_at).getTime()<=Date.now())return out(400,{ok:false,error:'CHALLENGE_INVALID'});
   const p=c.payload||{},accountId=String(p.account_id||''),attempts=Number(c.attempts);
   if(p.security_action!=='edit_employee'||!uuid(accountId)||accountId===adminId||!employeeRole(p.original_role)||!validFields(String(p.name||''),String(p.phone||'')))return out(400,{ok:false,error:'CHALLENGE_INVALID'});
   if(!Number.isInteger(attempts)||attempts<0||attempts>=5)return out(429,{ok:false,error:'CHALLENGE_LOCKED'});
   // Reserve an attempt before comparing codes; concurrent requests cannot bypass the five-attempt cap.
   const now=new Date().toISOString();
   const {data:attempt,error:at}=await sb.from(table).update({attempts:attempts+1}).eq('id',id).eq('admin_id',adminId).eq('attempts',attempts).is('consumed_at',null).gt('expires_at',now).select('id').maybeSingle();
   if(at||!attempt)return out(409,{ok:false,error:'CHALLENGE_CONFLICT'});
   if(await otpHash(otp,key)!==c.code_hash)return out(400,{ok:false,error:'CODE_INVALID'});
   if(await passwordHash(password,String(p.password_salt||''),key)!==p.password_commitment)return out(400,{ok:false,error:'PASSWORD_MISMATCH'});
   const {data:employee,error:ee}=await sb.from('employees').select('id,name,phone,role').eq('id',accountId).maybeSingle();
   if(ee||!employee||!employeeRole(employee.role))return out(404,{ok:false,error:'EMPLOYEE_NOT_FOUND'});
   if(employee.role!==p.original_role||employee.name!==p.original_name||employee.phone!==p.original_phone)return out(409,{ok:false,error:'ACCOUNT_CHANGED'});
   const {data:staff,error:se}=await sb.from('employees').select('id,phone,role');
   if(se)return out(500,{ok:false,error:'ACCOUNT_UPDATE_FAILED'});
   if(staff?.some(e=>String(e.id)!==accountId&&employeeRole(e.role)&&String(e.phone??'').trim().toLowerCase()===String(p.phone).toLowerCase()))return out(409,{ok:false,error:'SAME_ROLE_PHONE_EXISTS'});
   // Only these fields are ever written; role, permissions, branch, active state and ID are untouched.
   const changes:{name:string;phone:string;password?:string}={name:String(p.name),phone:String(p.phone)};
   if(password)changes.password=await bcrypt.hash(password,10);
   const claimedAt=new Date().toISOString();
   const {data:claim,error:cle}=await sb.from(table).update({consumed_at:claimedAt}).eq('id',id).eq('admin_id',adminId).eq('attempts',attempts+1).is('consumed_at',null).gt('expires_at',claimedAt).select('id').maybeSingle();
   if(cle||!claim)return out(409,{ok:false,error:'CHALLENGE_CONFLICT'});
   let update=sb.from('employees').update(changes).eq('id',accountId).eq('role',employee.role);
   update=employee.name===null?update.is('name',null):update.eq('name',employee.name);
   update=employee.phone===null?update.is('phone',null):update.eq('phone',employee.phone);
   const {data:saved,error:ue}=await update.select('id').maybeSingle();
   if(ue)return out(409,{ok:false,error:ue.code==='23505'?'IDENTITY_ALREADY_EXISTS':'ACCOUNT_UPDATE_FAILED'});
   if(!saved)return out(409,{ok:false,error:'ACCOUNT_CHANGED'});
   return out(200,{ok:true});
  }
  return out(400,{ok:false,error:'INVALID_ACTION'});
 }catch{return out(400,{ok:false,error:'BAD_REQUEST'})}
});
