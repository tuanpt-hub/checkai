import assert from 'node:assert/strict';
import { startFakes, startFakeSite, startFakeNotify, startFakeWiki, signalEnv } from './fakes.js';
import { startServer } from '../scripts/dev.js';

// Exercise the actual background worker HTTP route with local fake providers and database contracts.
const f = await startFakes(), site = await startFakeSite(0), nt = await startFakeNotify(), wiki = await startFakeWiki();
const sitePort = site.address().port;
Object.assign(process.env, { SUPABASE_URL: `http://127.0.0.1:${f.ports.supabase}`, SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test', SUPABASE_SECRET_KEY: 'sb_secret_test', ALLOWED_EMAIL_DOMAINS: 'netspace.vn',
  ANTHROPIC_API_KEY: 'test-anthropic', OPENAI_API_KEY: 'test-openai', GEMINI_API_KEY: 'test-gemini', ANTHROPIC_BASE_URL: `http://127.0.0.1:${f.ports.anthropic}`, OPENAI_BASE_URL: `http://127.0.0.1:${f.ports.openai}`, GEMINI_BASE_URL: `http://127.0.0.1:${f.ports.gemini}`,
  COOKIE_INSECURE: '1', SCAN_ALLOW_PRIVATE: '1', DAILY_CALL_LIMIT: '500', HC_DAILY_LIMIT: '2', TURNSTILE_SECRET_KEY: 'test-turnstile-secret', TURNSTILE_SITE_KEY: '0x-site-key',
  SITE_URL: 'https://brand.ai.vn', APP_URL: 'https://app.brand.ai.vn', ...nt.env, ...signalEnv(wiki) });
delete process.env.AI_GATEWAY_API_KEY; delete process.env.VERCEL;
const server = await startServer(0), base = `http://127.0.0.1:${server.address().port}`;
const call = async (path, body, headers = {}) => { const r = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, data: await r.json() }; };
// Generate the scheduler test credential at runtime; no real credentials or external services.
const {randomUUID}=await import('node:crypto');
const tickKey=randomUUID();
Object.assign(process.env,{HC_BACKGROUND_ENABLED:'1',HC_ADMISSION_PAUSED:'0',HC_ENGINES:'claude,openai,gemini',JOBS_SECRET:tickKey});
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const tick=()=>call('/api/hc?op=tick',{}, {'x-jobs-secret':tickKey});
const mailTo='worker@example.invalid';
try{
 const form={brand:'NetSpace',website:'http://127.0.0.1:'+sitePort,email:mailTo,name:'Fixture',consent:true,turnstile:'ok-token'};
 // Admission pause must reject new registrations before any row or email is created.
 process.env.HC_ADMISSION_PAUSED='1';
 const pausedStart=await call('/api/hc?op=start',form);
 assert.equal(pausedStart.status,503);assert.equal(pausedStart.data.error.code,'admission_paused');
 assert.equal(f.db.health_checks.size,0);assert.equal(f.db.hc_background_jobs.size,0);
 assert.equal(f.db.hc_usage_events.size,0);assert.equal(nt.sent.emails.length,0);
 process.env.HC_ADMISSION_PAUSED='0';
 f.db.hcSchemaUnavailable=true;
 // Verify the test double really simulates an inaccessible table before testing the route.
 for(const table of ['hc_background_jobs','hc_mail_outbox','hc_usage_events']){
  const res=await fetch('http://127.0.0.1:'+f.ports.supabase+'/rest/v1/'+table+'?limit=1',{headers:{apikey:'sb_secret_test'}});
  assert.equal(res.status,404,'missing-table fixture: '+table);
 }
 const unavailable=await call('/api/hc');assert.equal(unavailable.data.open,false);assert.equal(unavailable.data.admission,'unavailable');
 const blocked=await call('/api/hc?op=start',form);
 assert.equal(blocked.status,503);assert.equal(blocked.data.error.code,'queue_unavailable');
 assert.equal(f.db.health_checks.size,0);
 assert.equal(nt.sent.emails.length,0);
 f.db.hcSchemaUnavailable=false;
 const reg=await call('/api/hc?op=start',form);
 assert.equal(reg.status,200,JSON.stringify(reg.data));
 const verification=nt.sent.emails.find(m=>m.to.includes(mailTo)&&/#v=/.test(m.text));
 assert.ok(verification);
 const token=verification.text.match(/#v=([A-Za-z0-9_-]+)/)[1];
 assert.equal((await call('/api/hc?op=tick',{})).status,403);
 // A real pending verification link must not enqueue work while public admission is paused.
 process.env.HC_ADMISSION_PAUSED='1';
 const pausedVerify=await call('/api/hc?op=verify',{token});
 assert.equal(pausedVerify.status,503);assert.equal(pausedVerify.data.error.code,'admission_paused');
 assert.equal([...f.db.health_checks.values()][0].status,'pending');
 assert.equal(f.db.hc_background_jobs.size,0);assert.equal(f.db.hc_usage_events.size,0);
 assert.equal(nt.sent.emails.length,1);
 process.env.HC_ADMISSION_PAUSED='0';
 f.db.hcSchemaUnavailable=true;
 const denied=await call('/api/hc?op=verify',{token});
 assert.equal(denied.status,503);assert.equal(denied.data.error.code,'queue_unavailable');
 assert.equal([...f.db.health_checks.values()][0].status,'pending');
 f.db.hcSchemaUnavailable=false;
 const v=await call('/api/hc?op=verify',{token});
 assert.equal(v.status,200,JSON.stringify(v.data));
 assert.equal(v.data.background,true);
 assert.equal(v.data.session,null);
 const h=[...f.db.health_checks.values()][0],job=f.db.hc_background_jobs.get(h.id);
 assert.ok(job,'atomic admission enqueued job');
 // A reload/second verification must not enqueue a duplicate or reset an active lease.
 const beforeResume=f.db.hc_background_jobs.size,leaseBefore=job.lease_id;
 const resumed=await call('/api/hc?op=verify',{token});
 assert.equal(resumed.status,200);assert.equal(resumed.data.background,true);
 assert.equal(f.db.hc_background_jobs.size,beforeResume);
 assert.equal(f.db.hc_background_jobs.get(h.id),job,'resume preserves the existing job');
 // The lock may advance while the HTTP request runs; the fixture must not replace the row.
 if(leaseBefore&&job.status==='running')assert.ok(job.lease_id);
 const duplicate=await fetch('http://127.0.0.1:'+f.ports.supabase+'/rest/v1/hc_background_jobs?on_conflict=hc_id',{
  method:'POST',headers:{apikey:'sb_secret_test','Content-Type':'application/json'},body:JSON.stringify({hc_id:h.id})});
 assert.equal(duplicate.status,409,'duplicate primary key without ignore preference must fail');
 assert.equal(f.db.hc_background_jobs.size,beforeResume);
 // Pause admissions without stopping already admitted work.
 process.env.HC_ADMISSION_PAUSED='1';
 const paused=await call('/api/hc');assert.equal(paused.data.open,false);assert.equal(paused.data.admission,'paused');
 nt.sent.rejectRecipientOnce=mailTo;
 let recoveredLease=false,retriedMail=false;
 const deadline=Date.now()+45000;
 while(Date.now()<deadline){
  if(job.status==='failed')throw Error('worker failed: '+job.error_code);
  // Inject a previously crashed worker's expired lease between stages.
  if(!recoveredLease&&job.status==='queued'&&h.scan){
   Object.assign(job,{status:'running',lease_id:randomUUID(),lock_until:new Date(Date.now()-1000).toISOString()});
   recoveredLease=true;
   // Exercise the opt-in fast path after the original slow-path lease recovery fixture.
   process.env.HC_WORKER_DRAIN='1';process.env.HC_WORKER_BATCH_SIZE='6';
  }
  const mail=f.db.hc_mail_outbox.get(h.id);
  if(!retriedMail&&mail?.status==='queued'&&mail.attempts===1){
   assert.ok(Date.parse(mail.next_run)>Date.now(),'failed send was backed off');
   mail.next_run=new Date(Date.now()-1000).toISOString(); // advance fixture only
   retriedMail=true;
  }
  if(job.status==='done'&&f.db.hc_mail_outbox.get(h.id)?.status==='sent')break;
  assert.equal((await tick()).status,200);
  await sleep(100);
 }
 assert.equal(job.status,'done',JSON.stringify(job));
 assert.equal(h.status,'done');
 assert.equal(h.report.coverage.expected,18);
 assert.equal(h.report.coverage.answered,18);
 assert.equal(h.report.coverage.judged,18);
 assert.ok(h.calls_used<=h.calls_limit);
 assert.equal(f.db.health_check_answers.size,18);
 assert.equal(f.db.hcJudgments.size,3);
 assert.ok(f.db.hc_usage_events.size>=18);
 const outbox=f.db.hc_mail_outbox.get(h.id);
 assert.equal(outbox.status,'sent');
 assert.equal(outbox.attempts,2);
 assert.ok(recoveredLease,'expired lease recovery exercised');
 assert.ok(retriedMail,'email retry exercised');
 assert.equal(nt.sent.emails.filter(m=>m.to.includes(mailTo)&&/\/r\//.test(m.text)).length,1);
 assert.equal((await call('/api/hc?op=report&t='+h.report_token)).status,200);
 // A completed job must not produce a second notification on later ticks.
 assert.equal((await tick()).status,200);
 await sleep(150);
 assert.equal(nt.sent.emails.filter(m=>m.to.includes(mailTo)&&/\/r\//.test(m.text)).length,1);
 // Existing completed reports remain accessible under the admission lock.
 const beforeDone={jobs:f.db.hc_background_jobs.size,usage:f.db.hc_usage_events.size,calls:h.calls_used};
 const doneVerify=await call('/api/hc?op=verify',{token});
 assert.equal(doneVerify.status,200);assert.equal(doneVerify.data.done,true);
 assert.equal(doneVerify.data.reportUrl,'/r/'+h.report_token);
 assert.deepEqual({jobs:f.db.hc_background_jobs.size,usage:f.db.hc_usage_events.size,calls:h.calls_used},beforeDone);
 console.log('HC_PAUSED_JOURNEY_PASS: blocked registration and pending verification, existing report accessible');
 h.report_revoked=true;
 const revoked=await call('/api/hc?op=progress',{token});assert.equal(revoked.status,410);assert.equal(revoked.data.error.code,'report_expired');
 h.report_revoked=false;
 // A guarded synthetic job must fail before calling any provider, even when
 // the runtime flag is OFF: the per-job budget is persisted in the record.
 const guardedId=randomUUID(), stamp=new Date().toISOString();
 const guarded={id:guardedId,brand:'Budget fixture',website:form.website,domain:'budget-fixture.invalid',email:'budget@example.invalid',status:'running',engines:['claude','openai','gemini'],calls_used:0,calls_limit:27,session_expires_at:new Date(Date.now()+3600000).toISOString(),scan:{},budget_limit_microusd:5000000};
 f.db.health_checks.set(guardedId,guarded);
 const guardedJob={hc_id:guardedId,status:'queued',created_at:stamp,next_run:stamp,lease_id:null,lock_until:null,failures:0};
 f.db.hc_background_jobs.set(guardedId,guardedJob);
 const stopAt=Date.now()+5000;
 while(guardedJob.status!=='failed'&&Date.now()<stopAt){assert.equal((await tick()).status,200);await sleep(100);}
 assert.equal(guardedJob.status,'failed');
 assert.equal(guardedJob.error_code,'budget_bound_unverified');
 assert.equal(guarded.calls_used,0);
 assert.equal([...f.db.hc_usage_events.values()].filter(u=>u.hc_id===guardedId).length,0);
 assert.equal([...f.db.health_check_answers.values()].filter(a=>a.hc_id===guardedId).length,0);
 console.log('HC_BUDGET_BACKGROUND_FAIL_CLOSED_PASS');
 // Seed a separate synthetic job at the soft stop; no provider can be called.
 const softId=randomUUID(),soft={id:softId,brand:'NetCMS',domain:'netcms.vn',website:form.website,email:'soft-fixture@example.invalid',status:'running',engines:['claude','openai','gemini','grok','deepseek'],calls_limit:45,calls_used:1,session_expires_at:new Date(Date.now()+3600000).toISOString(),scan:{}};
 const softJob={hc_id:softId,status:'queued',created_at:stamp,next_run:stamp,lease_id:null,lock_until:null,failures:0};
 f.db.health_checks.set(softId,soft);f.db.hc_background_jobs.set(softId,softJob);
 const usageId=randomUUID();f.db.hc_usage_events.set(usageId,{id:usageId,hc_id:softId,engine:'grok',model:'spacexai/grok-4.20-non-reasoning',input_tokens:2000000,output_tokens:0,searches:0});
 process.env.HC_SOFT_CANARY_ID=softId;
 const softDeadline=Date.now()+5000;
 while(softJob.status!=='failed'&&Date.now()<softDeadline){assert.equal((await tick()).status,200);await sleep(100);}
 assert.equal(softJob.status,'failed');assert.equal(softJob.error_code,'budget_soft_stop');assert.equal(soft.calls_used,1);
 assert.equal([...f.db.health_check_answers.values()].filter(a=>a.hc_id===softId).length,0);
 assert.equal([...f.db.hc_usage_events.values()].filter(a=>a.hc_id===softId).length,1);
 assert.equal(f.db.hc_mail_outbox.has(softId),false);
 delete process.env.HC_SOFT_CANARY_ID;
 console.log('HC_SOFT_CANARY_BACKGROUND_STOP_PASS: no new calls, answers or email after threshold');
 console.log('HC_BACKGROUND_E2E_PASS: admission, scan, 18 probes, 3 judgments, report, usage, mail retry, expired lease recovery, drain and tick authorization');
}finally{
 server.closeAllConnections();server.close();site.closeAllConnections();site.close();nt.server.closeAllConnections();nt.server.close();wiki.closeAllConnections();wiki.close();f.close();
}
