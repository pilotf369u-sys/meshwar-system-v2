import postgres from 'npm:postgres@3.4.7';

const maxActive = 4;
let active = 0;

// Each request owns at most one connection. Deny excess requests without
// creating an unbounded wait queue in the Edge isolate.
export function directClient<Storage>(url: string, storage: Storage) {
 const target = new URL(url);
 const username = decodeURIComponent(target.username);
 if (!['postgres:', 'postgresql:'].includes(target.protocol) ||
     !/^kinto_g16_transfer_edge_v1(?:\.[a-z0-9]+)?$/.test(username)) {
  throw Error('DIRECT_DB_ROLE_INVALID');
 }
 if (active >= maxActive) throw Error('DIRECT_DB_BUSY');

 const sql = postgres(url, {
  prepare: false, max: 1, connect_timeout: 5, idle_timeout: 2,
  ssl: 'verify-full', onnotice: () => {},
 });
 active++;
 let closing: Promise<void> | undefined;
 return {
  storage,
  close() {
   return closing ??= sql.end({timeout: 1}).finally(() => { active--; });
  },
  async rpc(name: string, args: Record<string, string | null>) {
   try {
    const rows = await sql.begin(async tx => {
     await tx`set local statement_timeout = '4500ms'`;
     switch (name) {
      case 'admin_session_identity_v147': return tx`select kinto_g16_transfer_api_v1.admin_session_identity_v147(${args.p_session_token}::text) as data`;
      case 'kinto_g16_customer_take_budget_v1': return tx`select kinto_g16_transfer_api_v1.kinto_g16_customer_take_budget_v1(${args.p_scope}::text,${args.p_actor}::text) as data`;
      case 'kinto_g16_destination_read_v1': return tx`select kinto_g16_transfer_api_v1.kinto_g16_destination_read_v1(${args.p_session_token}::text) as data`;
      case 'kinto_g16_destination_admin_list_v1': return tx`select kinto_g16_transfer_api_v1.kinto_g16_destination_admin_list_v1(${args.p_session_token}::text) as data`;
      case 'kinto_g16_customer_otp_reserve_v2': return tx`select kinto_g16_transfer_api_v1.kinto_g16_customer_otp_reserve_v2(${args.p_session_token}::text,${args.p_method_id}::uuid,${args.p_purpose}::text) as data`;
      case 'kinto_g16_customer_otp_finalize_v2': return tx`select kinto_g16_transfer_api_v1.kinto_g16_customer_otp_finalize_v2(${args.p_session_token}::text,${args.p_challenge_id}::uuid,${args.p_code_hash}::text) as data`;
      case 'kinto_g16_destination_activate_v1': return tx`select kinto_g16_transfer_api_v1.kinto_g16_destination_activate_v1(${args.p_session_token}::text,${args.p_challenge_id}::uuid,${args.p_code_hash}::text) as data`;
      case 'kinto_g16_customer_image_preview_v1': return tx`select kinto_g16_transfer_api_v1.kinto_g16_customer_image_preview_v1(${args.p_session_token}::text,${args.p_method_id}::uuid) as data`;
      case 'kinto_g16_customer_image_commit_v3': return tx`select kinto_g16_transfer_api_v1.kinto_g16_customer_image_commit_v3(${args.p_session_token}::text,${args.p_challenge_id}::uuid,${args.p_method_id}::uuid,${args.p_code_hash}::text,${args.p_image_object_key}::text,${args.p_sha256}::text) as data`;
      case 'kinto_g16_customer_image_method_allowed_v1': return tx`select kinto_g16_transfer_api_v1.kinto_g16_customer_image_method_allowed_v1(${args.p_session_token}::text,${args.p_method_id}::uuid) as data`;
      default: throw Error('RPC_DENIED');
     }
    });
    return {data: rows[0].data, error: null};
   } catch {
    return {data: null, error: {code: 'DIRECT_RPC_FAILED'}};
   }
  },
 };
}
