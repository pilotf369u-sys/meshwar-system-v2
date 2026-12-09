import {directClient} from '../_shared/kinto-g16-direct-db-v1.ts';
import {createClient} from 'npm:@supabase/supabase-js@2';
import {configuredMail,createDestinationHandler} from '../_shared/kinto-g16-transfer-destination-v1.mjs';

const env=(key:string)=>Deno.env.get(key);
const url=env('SUPABASE_URL'), serviceKey=env('SUPABASE_SERVICE_ROLE_KEY');
const mail=configuredMail({sender:env('KINTO_G16_SECURITY_FROM'),email:env('KINTO_SECURITY_EMAIL'),key:env('RESEND_API_KEY')});
Deno.serve(async request=>{
 let db:ReturnType<typeof directClient>|undefined;
 try{return await createDestinationHandler({
 origins:(env('KINTO_G16_DESTINATION_ALLOWED_ORIGINS')||'').split(',').map(x=>x.trim()).filter(Boolean),
 stop:env('KINTO_G16_CUSTOMER_DESTINATION_STOP'),approve:env('KINTO_G16_DESTINATION_APPROVED'),
 client:()=>{
  if(!url||!serviceKey)throw Error('UNCONFIGURED');
  const dbUrl=env('SUPABASE_DB_URL'), storageKey=env('KINTO_G16_DESTINATION_SECRET_KEY');
  if(!dbUrl||!storageKey)throw Error('UNCONFIGURED');
  return db=directClient(dbUrl,createClient(url,storageKey,{auth:{persistSession:false,autoRefreshToken:false}})(request);}finally{await db?.close().catch(()=>{});}
});
 },
 otpKey:serviceKey,
 mail
}));
