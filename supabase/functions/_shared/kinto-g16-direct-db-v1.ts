import postgres from 'npm:postgres@3.4.7';
// Fixed RPC allowlist. No request-controlled SQL identifiers or SQL text.
export function directClient(url:string,storageClient:any){
 const sql=postgres(url,{prepare:false,max:1,connect_timeout:5,idle_timeout:2});
 return {storage:storageClient.storage,close:()=>sql.end({timeout:1}),
 async rpc(name:string,args:Record<string,any>){
 try{
 const rows=await sql.begin(async tx=>{
 await tx`set local role service_role`;
 await tx`set local statement_timeout = '5000ms'`;
 switch(name){
 case 'admin_session_identity_v147': return tx`select public.admin_session_identity_v147(${args.p_session_token}::text) as data`;
case 'kinto_g16_customer_take_budget_v1': return tx`select public.kinto_g16_customer_take_budget_v1(${args.p_scope}::text,${args.p_actor}::text) as data`;
case 'kinto_g16_destination_read_v1': return tx`select public.kinto_g16_destination_read_v1(${args.p_session_token}::text) as data`;
case 'kinto_g16_destination_admin_list_v1': return tx`select public.kinto_g16_destination_admin_list_v1(${args.p_session_token}::text) as data`;
case 'kinto_g16_customer_otp_reserve_v2': return tx`select public.kinto_g16_customer_otp_reserve_v2(${args.p_session_token}::text,${args.p_method_id}::uuid,${args.p_purpose}::text) as data`;
case 'kinto_g16_customer_otp_finalize_v2': return tx`select public.kinto_g16_customer_otp_finalize_v2(${args.p_session_token}::text,${args.p_challenge_id}::uuid,${args.p_code_hash}::text) as data`;
case 'kinto_g16_destination_activate_v1': return tx`select public.kinto_g16_destination_activate_v1(${args.p_session_token}::text,${args.p_challenge_id}::uuid,${args.p_code_hash}::text) as data`;
case 'kinto_g16_customer_image_preview_v1': return tx`select public.kinto_g16_customer_image_preview_v1(${args.p_session_token}::text,${args.p_method_id}::uuid) as data`;
case 'kinto_g16_customer_image_commit_v3': return tx`select public.kinto_g16_customer_image_commit_v3(${args.p_session_token}::text,${args.p_challenge_id}::uuid,${args.p_method_id}::uuid,${args.p_code_hash}::text,${args.p_image_object_key}::text,${args.p_sha256}::text) as data`;
 default:throw Error('RPC_DENIED');
 }
 });
 return {data:rows[0]?.data,error:null};
 }catch{return {data:null,error:{code:'DIRECT_RPC_FAILED'}}}
 },
 async approvedMethod(id:string){
 try{const rows=await sql.begin(async tx=>{
 await tx`set local role service_role`;
 await tx`set local statement_timeout = '5000ms'`;
 return tx`select id,method_type,is_enabled,destination_verified_at from public.kinto_payment_methods_g16 where id=${id}::uuid`;
 });return {data:rows[0]??null,error:null};}catch{return {data:null,error:{code:'DIRECT_READ_FAILED'}}}
 }};
}
