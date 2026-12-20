-- One session check and one indexed lookup for up to 100 requested keys.
create function public.customer_read_keys_v1(p_session_token text,p_notification_keys text[])
returns jsonb language plpgsql security definer set search_path=pg_catalog,extensions as $$
declare uid uuid:=private.require_customer_review_session(p_session_token);
begin
 if uid is null or cardinality(p_notification_keys)>100 then raise exception 'Invalid batch'; end if;
 return (select coalesce(jsonb_agg(r.notification_key),'[]'::jsonb)
  from public.customer_notification_reads_v155 r
  where r.customer_id=uid and r.notification_key=any(p_notification_keys)
  and char_length(r.notification_key) between 3 and 500);
end; $$;
revoke all on function public.customer_read_keys_v1(text,text[]) from public;
grant execute on function public.customer_read_keys_v1(text,text[]) to anon,authenticated;
