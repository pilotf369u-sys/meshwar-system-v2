-- Staff coordination only. No copying order, contact, message or payment contents.
set local lock_timeout = '3s';
create table private.employee_tasks_v1(
 order_id uuid primary key references public.orders(id) on delete cascade,
 stage text not null, since timestamptz not null, holder text, proof_at timestamptz,
 revision uuid not null default gen_random_uuid(),
 first_response_seconds integer, answered_by text, answered_at timestamptz
);
alter table private.employee_tasks_v1 enable row level security;
create index employee_tasks_stage_v1 on private.employee_tasks_v1(stage,since);
revoke all on private.employee_tasks_v1 from public,anon,authenticated;
create function private.task_stage_v1(s text) returns text language sql immutable set search_path='' as $$
 select case
 when trim(s) in ('انتظار رد الموظف','بانتظار رد الموظف') then 'reply'
 when trim(s) in ('بانتظار موافقة العميل','بانتظار موافقة الزبون','بانتظار التسعير','تم التسعير / بانتظار موافقة العميل') then 'customer'
 when trim(s) in ('تمت الموافقة - بانتظار الدفع','تمت الموافقة','بانتظار تأكيد الدفع') then 'payment'
 when trim(s)='تم التسديد' then 'paid' else 'closed' end
$$;

create function private.track_employee_task_v1() returns trigger language plpgsql security definer set search_path='' as $$
declare step text:=private.task_stage_v1(new.status); ts timestamptz:=clock_timestamp();
begin
 if tg_op='UPDATE' and private.task_stage_v1(old.status)=step then return new; end if;
 if step='closed' then
   update private.employee_tasks_v1 set stage='closed',holder=null,proof_at=null,since=ts,revision=gen_random_uuid() where order_id=new.id;
 else
   insert into private.employee_tasks_v1 as t (order_id,stage,since) values(new.id,step,ts)
   on conflict(order_id) do update set stage=step,since=ts,revision=gen_random_uuid(),proof_at=null,
     holder=case when t.stage in ('closed','paid') then null else t.holder end,
     first_response_seconds=case when t.stage='reply' and t.holder is not null and t.answered_at is null then greatest(0,extract(epoch from ts-t.since)::int) else t.first_response_seconds end,
     answered_by=case when t.stage='reply' and t.answered_at is null then t.holder else t.answered_by end,
     answered_at=case when t.stage='reply' and t.holder is not null and t.answered_at is null then ts else t.answered_at end;
 end if;
 return new;
end $$;
create trigger track_employee_task_v1 after insert or update of status on public.orders
for each row execute function private.track_employee_task_v1();
insert into private.employee_tasks_v1(order_id,stage,since)
 select id,private.task_stage_v1(status),now() from public.orders
 where private.task_stage_v1(status) in ('reply','payment','customer') on conflict do nothing;

create function private.task_actor_v1(r text,token text) returns text language plpgsql security definer set search_path='' as $$
declare a jsonb; perms jsonb;
begin
 if r is null or r not in ('employee','admin') then raise exception 'STAFF_ONLY';end if;
 a:=private.kinto_staff_actor_v1(r,token);
 perms:=a->'permissions';
 if jsonb_typeof(perms)='string' then perms:=(perms#>>'{}')::jsonb;end if;
 if a->>'id' is null or (r='employee' and (perms->>'orders'='false' or perms->>'manage_orders'='false')) then raise exception 'TASK_DENIED';end if;
 return a->>'id';
end $$;

create function public.kinto_employee_tasks_v1(p_role text,p_token text) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor_id text:=private.task_actor_v1(p_role,p_token); result jsonb; team jsonb;
begin
 select coalesce(jsonb_agg(jsonb_build_object('id',t.order_id,'code',o.order_code,
  'kind',case when t.proof_at is not null then 'proof' else t.stage end,
  'since',coalesce(t.proof_at,t.since),'holder',t.holder,'name',e.name,'revision',t.revision) order by coalesce(t.proof_at,t.since)),'[]'::jsonb)
 into result from private.employee_tasks_v1 t join public.orders o on o.id=t.order_id
 left join public.employees e on e.id::text=t.holder
 where t.stage in ('reply','payment','customer') or (t.stage='paid' and t.since>now()-interval '5 minutes');
 if p_role='admin' then
   select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'name',e.name,'handled',s.n,'minutes',s.minutes) order by e.name),'[]'::jsonb)
   into team from public.employees e left join lateral (
     select count(*) n,round(avg(first_response_seconds)/60,1) minutes from private.employee_tasks_v1
     where answered_by=e.id::text and answered_at>now()-interval '30 days'
   ) s on true where lower(trim(e.role)) in ('employee','موظف') and coalesce(e.is_active,true)
   and lower(coalesce(e.status,'')) not in ('disabled','inactive','معطل','موقوف')
   and coalesce(to_jsonb(e.permissions)->>'orders','true')<>'false'
   and coalesce(to_jsonb(e.permissions)->>'manage_orders','true')<>'false';
 end if;
 return jsonb_build_object('actor',actor_id,'tasks',result,'team',team,'server_time',clock_timestamp());
end $$;

create function public.kinto_employee_task_action_v1(p_role text,p_token text,p_order uuid,p_revision uuid,p_action text,p_target text default null)
 returns void language plpgsql security definer set search_path='' as $$
declare actor_id text:=private.task_actor_v1(p_role,p_token); t private.employee_tasks_v1%rowtype; target text;
begin
 perform 1 from public.orders where id=p_order for update;
 select * into t from private.employee_tasks_v1 where order_id=p_order for update;
 if not found or t.revision is distinct from p_revision or t.stage not in ('reply','payment','customer') then raise exception 'TASK_CHANGED';end if;
 target:=t.holder;
 if p_role='admin' and p_action='assign' then
   if p_target is not null and not exists(select from jsonb_array_elements(public.kinto_employee_tasks_v1('admin',p_token)->'team') x where x->>'id'=p_target)
   then raise exception 'TASK_TARGET_DENIED';end if;
   target:=p_target;
 elsif p_role='employee' and (t.holder is null or t.holder=actor_id) then
   if p_action='take' then target:=actor_id;
   elsif p_action='release' and t.holder=actor_id then target:=null;
   elsif p_action='proof' and t.stage='payment' and t.proof_at is null then t.proof_at:=clock_timestamp();
   elsif p_action='undo_proof' and t.proof_at is not null then t.proof_at:=null;
   else raise exception 'TASK_DENIED';end if;
 else raise exception 'TASK_BUSY';end if;
 update private.employee_tasks_v1 set holder=target,proof_at=t.proof_at,revision=gen_random_uuid() where order_id=p_order;
end $$;

-- The caller already holds the order row lock. Keep existing price, stock and payment checks.
create function private.guard_employee_task_v1(oid uuid,actor_id text) returns void language plpgsql security definer set search_path='' as $$
begin
 if exists(select from private.employee_tasks_v1 where order_id=oid and stage in ('reply','customer','payment') and holder is not null and holder is distinct from actor_id) then raise exception 'TASK_BUSY';end if;
end $$;
revoke all on function private.guard_employee_task_v1(uuid,text),private.task_actor_v1(text,text),private.track_employee_task_v1(),private.task_stage_v1(text) from public,anon,authenticated;
revoke all on function public.kinto_employee_tasks_v1(text,text),public.kinto_employee_task_action_v1(text,text,uuid,uuid,text,text) from public;
grant execute on function public.kinto_employee_tasks_v1(text,text),public.kinto_employee_task_action_v1(text,text,uuid,uuid,text,text) to anon,authenticated;
-- Save exact previous definitions privately and fail closed on version drift.
create table private.employee_task_restore_v1(fn regprocedure primary key,previous text not null,installed text not null);
alter table private.employee_task_restore_v1 enable row level security;
revoke all on private.employee_task_restore_v1 from public,anon,authenticated;
do $patch$
declare f record; src text; needle text; guard text;
begin
 for f in select * from (values
 ('public.kinto_save_staff_order_session_v1(text,text,uuid,text,numeric,text,jsonb)'::regprocedure,'d92f13962f76eb4a8e0cf15547e548d6','ORDER_SAVE_NOT_FOUND','p_role','actor->>''id'''),
 ('public.kinto_approve_external_shipping_v1(text,text,uuid,text,numeric,text,numeric,text)'::regprocedure,'602d50cac3482068707d2b059dd62cc1','KINTO_ORDER_NOT_FOUND','p_actor','v_actor_id'),
 ('public.kinto_approve_paid_order_v1(text,text,uuid,text,jsonb)'::regprocedure,'4596b6163da532ada832b7db1f91af3e','KINTO_ORDER_NOT_FOUND','p_actor','v_id')
 ) as defs(fn,hash,err,role_arg,id_arg)
 loop
  src:=pg_get_functiondef(f.fn);
  needle:=format('IF NOT FOUND THEN RAISE EXCEPTION %L; END IF;',f.err);
  if md5(src)<>f.hash or position(needle in src)=0 then raise exception 'STAFF_FUNCTION_CHANGED';end if;
  guard:=format(' IF %s = ''employee'' THEN PERFORM private.guard_employee_task_v1(p_order_id,%s); END IF;',f.role_arg,f.id_arg);
  execute replace(src,needle,needle||guard);
  insert into private.employee_task_restore_v1 values(f.fn,src,md5(pg_get_functiondef(f.fn)));
 end loop;
end $patch$;
notify pgrst,'reload schema';
