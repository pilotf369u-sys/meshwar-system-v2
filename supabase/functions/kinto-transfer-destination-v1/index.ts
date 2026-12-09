import {createClient} from 'npm:@supabase/supabase-js@2.104.0';
import {directClient} from '../_shared/kinto-g16-direct-db-v1.ts';
import {configuredMail,createDestinationHandler} from '../_shared/kinto-g16-transfer-destination-v1.mjs';

const env = (key: string) => Deno.env.get(key);
const url = env('SUPABASE_URL');
const otpKey = env('SUPABASE_SERVICE_ROLE_KEY');
const mail = configuredMail({
 sender: env('KINTO_G16_SECURITY_FROM'),
 email: env('KINTO_SECURITY_EMAIL'),
 key: env('RESEND_API_KEY'),
});

Deno.serve(async request => {
 let db: {close(): Promise<void>} | undefined;
 const handler = createDestinationHandler({
  origins: (env('KINTO_G16_DESTINATION_ALLOWED_ORIGINS') || '').split(',').map(x => x.trim()).filter(Boolean),
  stop: env('KINTO_G16_CUSTOMER_DESTINATION_STOP'),
  approve: env('KINTO_G16_DESTINATION_APPROVED'),
  client: () => {
   const dbUrl = env('KINTO_G16_TRANSFER_DB_URL');
   const storageKey = env('KINTO_G16_DESTINATION_SECRET_KEY');
   if (!url || !otpKey || !dbUrl || !storageKey) throw Error('UNCONFIGURED');
   const {storage} = createClient(url, storageKey, {
    auth: {persistSession: false, autoRefreshToken: false},
    global: {fetch: (input, init) => fetch(input, {...init, signal: AbortSignal.timeout(10000)})},
   });
   const client = directClient(dbUrl, storage);
   db = client;
   return client;
  },
  otpKey,
  mail,
 });
 try {
  return await handler(request);
 } finally {
  await db?.close().catch(() => {});
 }
});
