const {PGlite}=require('@electric-sql/pglite');
const {readFileSync}=require('node:fs');
const assert=require('node:assert/strict');
(async()=>{
 const db=new PGlite();
 await db.exec(`
 create schema private;create role anon;create role authenticated;
 create table public.employees(id text,name text,role text,is_active boolean,status text,permissions jsonb);
 insert into employees values('a','A','employee',true,'active','{}'),('b','B','employee',true,'active','{}');
 create table public.orders(id uuid primary key default gen_random_uuid(),order_code text,status text);
 insert into orders(order_code,status) values('TEST','انتظار رد الموظف');
 create function private.kinto_staff_actor_v1(text,text) returns jsonb language sql as $$select jsonb_build_object('id',$2,'permissions',jsonb_build_object('orders',$2<>'blocked'))$$;
 create function public.kinto_save_staff_order_session_v1(p_role text,p_token text,p_order_id uuid,s text,n numeric,c text,d jsonb) returns void language plpgsql as $$
 declare actor jsonb:=jsonb_build_object('id',p_token);
 begin perform 1 from orders where id=p_order_id for update; IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_SAVE_NOT_FOUND'; END IF;end $$;
 create function public.kinto_approve_external_shipping_v1(p_token text,p_actor text,p_order_id uuid,s text,n numeric,c text,m numeric,d text) returns void language plpgsql as $$
 declare v_actor_id text:=p_token;
 begin perform 1 from orders where id=p_order_id for update; IF NOT FOUND THEN RAISE EXCEPTION 'KINTO_ORDER_NOT_FOUND'; END IF;end $$;
 create function public.kinto_approve_paid_order_v1(p_token text,p_actor text,p_order_id uuid,s text,d jsonb) returns void language plpgsql as $$
 declare v_id text:=p_token;
 begin perform 1 from orders where id=p_order_id for update; IF NOT FOUND THEN RAISE EXCEPTION 'KINTO_ORDER_NOT_FOUND'; END IF;end $$;
 `);
 const sql=readFileSync('supabase/migrations/20261217153000_employee_order_tasks.sql','utf8');
 await db.exec('begin;'+sql.replace('md5(src)<>f.hash','false')+'commit;');
 const get=async(role='employee',who='a')=>(await db.query('select public.kinto_employee_tasks_v1($1,$2) as result',[role,who])).rows[0].result;
 const task=async()=>(await get()).tasks[0];
 const act=(t,who,op,target=null)=>db.query("select public.kinto_employee_task_action_v1($1,$2,$3,$4,$5,$6)",[who==='boss'?'admin':'employee',who,t.id,t.revision,op,target]);
 const t=await task();
 assert.equal(t.kind,'reply');
 await assert.rejects(get('employee','blocked'),/TASK_DENIED/);
 await act(t,'a','take');await assert.rejects(act(t,'b','take'),/TASK_CHANGED/);
 await assert.rejects(act(await task(),'b','take'),/TASK_BUSY/);
 await assert.rejects(db.exec(`select public.kinto_save_staff_order_session_v1('employee','b','${t.id}',null,null,null,null)`),/TASK_BUSY/);
 await assert.rejects(db.exec(`select public.kinto_approve_paid_order_v1('b','employee','${t.id}',null,null)`),/TASK_BUSY/);
 await assert.rejects(db.exec(`select public.kinto_approve_external_shipping_v1('b','employee','${t.id}',null,null,null,null,null)`),/TASK_BUSY/);
 await db.exec("update orders set status='بانتظار موافقة العميل'");
 assert.equal((await task()).kind,'customer');
 await db.exec("update orders set status='تمت الموافقة - بانتظار الدفع'");
 await act(await task(),'a','proof');
 assert.equal((await task()).kind,'proof');
 assert.equal((await db.query('select status from orders')).rows[0].status,'تمت الموافقة - بانتظار الدفع');
 await act(await task(),'a','undo_proof');
 await act(await task(),'boss','assign','b');
 assert.equal((await task()).holder,'b');
 await act(await task(),'b','release');
 await db.exec("update orders set status='تم التسديد'");
 assert.equal((await task()).kind,'paid');
 await db.exec("update orders set status='تجهيز شحن'");
 assert.equal((await get()).tasks.length,0);
 assert.equal((await get('admin','boss')).team[0].handled,1);
 await db.exec(readFileSync('scripts/rollback/employee_order_tasks.sql','utf8'));
 console.log('Staff coordination and rollback passed');await db.close();
})().catch(e=>{console.error(e.message,e.where);process.exit(1)});
