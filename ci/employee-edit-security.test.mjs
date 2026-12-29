import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';

const root=new URL('../',import.meta.url);
const source=readFileSync(new URL('supabase/functions/kinto-employee-edit/index.ts',root),'utf8');
const html=readFileSync(new URL('admin-dashboard.html',root),'utf8');
const adminId='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',employeeId='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',otherId='cccccccc-cccc-4ccc-cccc-cccccccccccc';
const securityTable='kinto_employee_email_challenges_g17';
const origin='https://pilotf369u-sys.github.io',token='test-admin-session-token-only';
const secret='mock-service-key';
let employees,challenges,mailCode,mailOk,handler,mailCount,hashCount;
const reset=()=>{
 employees=[{id:employeeId,name:'Original',phone:'12345678',role:'موظف',permissions:{orders:true,pricing:false},password:'old-hash',branch:'b1',is_active:false},{id:otherId,name:'Other',phone:'87654321',role:'employee',permissions:{orders:false},password:'other-hash'},{id:adminId,name:'Admin',phone:'11111111',role:'admin',password:'admin-hash'}];
 challenges=[];mailCode='';mailOk=true;mailCount=hashCount=0;
};
reset();
class Query{
 constructor(name){this.name=name;this.conditions=[];this.mode='select';this.options={}}
 select(cols,options={}){this.cols=cols;this.options=options;return this}
 eq(k,v){this.conditions.push(r=>r[k]===v);return this}
 is(k,v){return this.eq(k,v)}
 gt(k,v){this.conditions.push(r=>r[k]>v);return this}
 gte(k,v){this.conditions.push(r=>r[k]>=v);return this}
 update(values){this.mode='update';this.values=values;return this}
 insert(values){this.mode='insert';this.values=values;return this}
 maybeSingle(){return this.run(true)}
 single(){return this.run(true)}
 then(resolve,reject){return this.run(false).then(resolve,reject)}
 async run(single){
  const list=this.name==='employees'?employees:this.name===securityTable?challenges:[{singleton:true}];
  let rows=list.filter(r=>this.conditions.every(f=>f(r)));
  if(this.mode==='insert'){const r={id:crypto.randomUUID(),attempts:0,consumed_at:null,created_at:new Date().toISOString(),...this.values};list.push(r);rows=[r]}
  if(this.mode==='update'){for(const r of rows)Object.assign(r,this.values)}
  if(this.options.head)return {count:rows.length,error:null};
  const project=r=>this.cols&&this.cols!=='*'?Object.fromEntries(this.cols.split(',').map(k=>[k,r[k]])):structuredClone(r);
  return {data:single?(rows[0]?project(rows[0]):null):rows.map(project),error:null};
 }
}
const sb={from:n=>new Query(n),rpc:async(_,args)=>({data:args.p_session_token===token?{ok:true,admin:{id:adminId,role:'admin'}}:{ok:false},error:null})};
const fakeDeno={env:{get:k=>({SUPABASE_URL:'https://example.test',SUPABASE_SERVICE_ROLE_KEY:secret,RESEND_API_KEY:'mock-resend',KINTO_SECURITY_EMAIL:'security@example.test'}[k])},serve:fn=>{handler=fn}};
const fakeFetch=async(_,opts)=>{mailCount++;mailCode=JSON.parse(opts.body).html.match(/>(\d{6})<\/p>/)[1];return {ok:mailOk}};
const fakeBcrypt={hash:async p=>{hashCount++;return 'mock-bcrypt:'+p}};
const js=stripTypeScriptTypes(source.replace(/^import .*;\n/gm,''),{mode:'strip'});
new Function('createClient','bcrypt','Deno','fetch',js)(()=>sb,fakeBcrypt,fakeDeno,fakeFetch);
const call=async(body,reqOrigin=origin)=>{let r=await handler(new Request('https://example.test',{method:'POST',headers:{origin:reqOrigin,'Content-Type':'application/json'},body:JSON.stringify({session_token:token,...body})}));return {status:r.status,...await r.json()}};
const request=(extras={})=>call({action:'employee_edit_request',account_id:employeeId,payload:{name:'Updated',phone:'12345679'},...extras});
const verify=(id,code=mailCode,password='')=>call({action:'employee_edit_verify',challenge_id:id,code,password});
const fail=(r,error)=>assert.equal(r.error,error);
let tests=0;
const test=async(name,fn)=>{reset();await fn();tests++;console.log('PASS '+name)};
await test('request does not modify employee; OTP preserves all unrelated fields and password',async()=>{
 const before=structuredClone(employees[0]),r=await request();assert.equal(r.ok,true);assert.deepEqual(employees[0],before);assert.equal(mailCount,1);assert.equal(await verify(r.challenge_id).then(x=>x.ok),true);
 assert.deepEqual(employees[0],{...before,name:'Updated',phone:'12345679'});assert.equal(hashCount,0);fail(await verify(r.challenge_id),'CHALLENGE_INVALID');
});
await test('optional password is not stored in challenge and cannot be substituted',async()=>{
 const r=await request({password:'new-password'});assert.equal(r.ok,true);assert.ok(!JSON.stringify(challenges).includes('new-password'));
 fail(await verify(r.challenge_id,mailCode,'different-password'),'PASSWORD_MISMATCH');assert.equal(employees[0].password,'old-hash');
 assert.equal((await verify(r.challenge_id,mailCode,'new-password')).ok,true);assert.equal(employees[0].password,'mock-bcrypt:new-password');assert.equal(employees[0].role,'موظف');assert.equal(hashCount,1);
});
await test('wrong OTP never writes; five wrong attempts lock',async()=>{
 const r=await request(),wrong=mailCode==='000000'?'111111':'000000';
 for(let i=0;i<5;i++)fail(await verify(r.challenge_id,wrong),'CODE_INVALID');
 fail(await verify(r.challenge_id),'CHALLENGE_LOCKED');assert.equal(employees[0].name,'Original');
});
await test('reject admin, invalid session, non-GitHub origin and duplicate phone',async()=>{
 fail(await request({account_id:adminId}),'EMPLOYEE_NOT_FOUND');
 fail(await request({session_token:'not-an-admin-session-token'}),'ADMIN_DENIED');
 fail(await call({action:'employee_edit_request'},'https://shopkinto.com'),'DENIED');
 fail(await request({payload:{name:'Updated',phone:'87654321'}}),'SAME_ROLE_PHONE_EXISTS');
 assert.equal(mailCount,0);
});
await test('wrong type, expiry and changed role are rejected',async()=>{
 let r=await request();challenges[0].payload.security_action='delete_account';fail(await verify(r.challenge_id),'CHALLENGE_INVALID');
 r=await request();challenges[1].expires_at=new Date(Date.now()-1000).toISOString();fail(await verify(r.challenge_id),'CHALLENGE_INVALID');
 r=await request();employees[0].role='admin';fail(await verify(r.challenge_id),'EMPLOYEE_NOT_FOUND');assert.equal(employees[0].name,'Original');
});
await test('mail failure consumes challenge; no write',async()=>{
 mailOk=false;fail(await request(),'EMAIL_SEND_FAILED');assert.ok(challenges[0].consumed_at);fail(await verify(challenges[0].id),'CHALLENGE_INVALID');assert.equal(employees[0].name,'Original');
});
await test('same three requests per 15 minutes, previous challenge invalidated',async()=>{
 const a=await request();const b=await request();assert.equal(b.ok,true);fail(await verify(a.challenge_id),'CHALLENGE_INVALID');assert.equal((await request()).ok,true);fail(await request(),'RATE_LIMIT');
});
await test('simultaneous valid confirmations apply once',async()=>{
 const r=await request();const results=await Promise.all([verify(r.challenge_id),verify(r.challenge_id)]);assert.equal(results.filter(x=>x.ok===true).length,1);assert.equal(employees[0].name,'Updated');
});
await test('frontend code parses, edit is scoped to employees, existing actions unchanged',async()=>{
 const scripts=[...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter(m=>!m[1].includes('src=')&&!m[1].includes('type="module"'));
 for(const m of scripts)new Function(m[2]);
 assert.match(html,/normalizeRole\(e\.role\)==='employee'\?\x60<button type="button" class="btn-green" onclick="openEmployeeEdit/);
 assert.match(html,/employeeSecurity\('employee_request'/);assert.match(html,/employeeSecurity\('account_delete_request'/);
 assert.match(html,/employeeSecurity\('employee_edit_request'/);assert.match(html,/employeeSecurity\('employee_edit_verify'/);
 assert.match(html,/id="empEditPass" type="password" autocomplete="new-password"/);
});
console.log(tests+' tests passed');
