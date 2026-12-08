import {createClient} from 'npm:@supabase/supabase-js@2';
import {createDestinationHandler} from '../_shared/kinto-g16-transfer-destination-v1.mjs';

const env=(key:string)=>Deno.env.get(key);
const url=env('SUPABASE_URL'), serviceKey=env('SUPABASE_SERVICE_ROLE_KEY');
const email=env('KINTO_SECURITY_EMAIL'),resend=env('RESEND_API_KEY');
Deno.serve(createDestinationHandler({
 origins:(env('KINTO_G16_DESTINATION_ALLOWED_ORIGINS')||'').split(',').map(x=>x.trim()).filter(Boolean),
 stop:env('KINTO_G16_EMERGENCY_STOP'),approve:env('KINTO_G16_DESTINATION_APPROVED'),
 client:()=>{
  if(!url||!serviceKey)throw Error('UNCONFIGURED');
  return createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
 },
 otpKey:serviceKey,
 mail:email&&resend?async(code:string)=>{
  const response=await fetch('https://api.resend.com/emails',{
   method:'POST',headers:{Authorization:'Bearer '+resend,'Content-Type':'application/json'},
   body:JSON.stringify({from:'KINTO Security <onboarding@resend.dev>',to:[email],
    subject:'KINTO — رمز اعتماد وجهة التحويل',text:'رمز اعتماد وجهة التحويل: '+code+'، صالح لعشر دقائق ولمرة واحدة.'})});
  return response.ok;
 }:null
}));
