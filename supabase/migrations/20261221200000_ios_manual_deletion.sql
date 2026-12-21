CREATE TABLE private.kinto_ios_deletion_requests_v1 (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id uuid,
  notice_phone text,
  requested_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','completed')),
  completed_at timestamptz,
  completed_by text,
  CHECK ((status = 'pending' AND completed_at IS NULL AND completed_by IS NULL)
      OR (status = 'completed' AND completed_at IS NOT NULL AND completed_by IS NOT NULL))
);
REVOKE ALL ON private.kinto_ios_deletion_requests_v1 FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE private.kinto_ios_deletion_requests_v1_id_seq FROM PUBLIC, anon, authenticated;
CREATE UNIQUE INDEX kinto_ios_deletion_one_pending_v1
  ON private.kinto_ios_deletion_requests_v1 (customer_id) WHERE status = 'pending';

ALTER TABLE private.kinto_ios_deletion_requests_v1 ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.kinto_ios_request_account_deletion_v1(p_session_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, private, public, pg_temp AS $$
DECLARE v_customer uuid; v_id bigint; v_at timestamptz;
BEGIN
  v_customer := private.require_customer_review_session(p_session_token);
  IF v_customer IS NULL OR NOT EXISTS (SELECT 1 FROM public.customers WHERE id = v_customer) THEN
    RAISE EXCEPTION 'CUSTOMER_SESSION_INVALID' USING ERRCODE='28000';
  END IF;
  INSERT INTO private.kinto_ios_deletion_requests_v1(customer_id,notice_phone)
    SELECT id,phone FROM public.customers WHERE id=v_customer
    ON CONFLICT (customer_id) WHERE status = 'pending'
    DO NOTHING
    RETURNING id, requested_at INTO v_id, v_at;
  IF v_id IS NULL THEN
    SELECT id, requested_at INTO v_id, v_at FROM private.kinto_ios_deletion_requests_v1
      WHERE customer_id = v_customer AND status = 'pending';
  END IF;
  IF v_id IS NULL THEN RAISE EXCEPTION 'DELETION_REQUEST_RETRY'; END IF;
  RETURN jsonb_build_object('ok',true,'request_id',v_id,'requested_at',v_at,'status','pending');
END $$;

create function public.kinto_ios_admin_deletion_queue_v1(p_admin_session_token text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor text:=private.require_admin_session_v147(p_admin_session_token);
begin
 if coalesce(actor,'')='' then raise exception 'INVALID_ADMIN_SESSION';end if;
 return jsonb_build_object('ok',true,'items',coalesce((
 select jsonb_agg(jsonb_build_object('request_id',q.id,'requested_at',q.requested_at,
 'due',q.requested_at+interval '168 hours','code',c.code,'present',c.id is not null,
 'phone',case when c.id is null then q.notice_phone end,
 'reviews',exists(select from public.product_reviews where customer_id=q.customer_id),
 'deals',exists(select from public.kinto_deals_v1_redemptions where customer_id=q.customer_id)
 or exists(select from private.kinto_deals_v1_checkout_requests_g5d where customer_id=q.customer_id))
 order by q.requested_at,q.id)
 from private.kinto_ios_deletion_requests_v1 q left join public.customers c on c.id=q.customer_id
 where q.status='pending'),'[]'::jsonb));
end $$;

-- No deletion privilege. Staff must use the existing, separate customer controls.
create function public.kinto_ios_finish_manual_notice_v1(p_admin_session_token text,p_request_id bigint,p_confirmed boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor text:=private.require_admin_session_v147(p_admin_session_token);
begin
 if coalesce(actor,'')='' or p_confirmed is not true then raise exception 'CONFIRMATION_REQUIRED';end if;
 update private.kinto_ios_deletion_requests_v1 q
 set status='completed',completed_at=now(),completed_by=actor,customer_id=null,notice_phone=null
 where q.id=p_request_id and q.status='pending'
 and not exists(select from public.customers c where c.id=q.customer_id);
 if not found then raise exception 'DELETION_NOT_VERIFIED';end if;
 return jsonb_build_object('ok',true);
end $$;
revoke all on function public.kinto_ios_request_account_deletion_v1(text),
 public.kinto_ios_admin_deletion_queue_v1(text),public.kinto_ios_finish_manual_notice_v1(text,bigint,boolean) from public;
grant execute on function public.kinto_ios_request_account_deletion_v1(text),
 public.kinto_ios_admin_deletion_queue_v1(text),public.kinto_ios_finish_manual_notice_v1(text,bigint,boolean) to anon,authenticated;
