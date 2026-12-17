-- Run after restoring the website. Retain coordination history and protected restore data.
begin;
set local lock_timeout='3s';
do $restore$
declare r record;
begin
 for r in select * from private.employee_task_restore_v1 loop
  if md5(pg_get_functiondef(r.fn))<>r.installed then raise exception 'STAFF_FUNCTION_CHANGED';end if;
  execute r.previous;
 end loop;
end $restore$;
drop trigger track_employee_task_v1 on public.orders;
revoke all on function public.kinto_employee_tasks_v1(text,text),public.kinto_employee_task_action_v1(text,text,uuid,uuid,text,text) from anon,authenticated,public;
notify pgrst,'reload schema';
commit;
