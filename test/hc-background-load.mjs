import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { startFakes, startFakeNotify, startFakeSite } from './fakes.js';
import { startServer } from '../scripts/dev.js';

// Deliberately isolated. Accelerated local ticks are not production scheduler cadence.
const f=await startFakes(), nt=await startFakeNotify(), site=await startFakeSite(0);
const tickKey=randomUUID(), sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
Object.assign(process.env,{
 SUPABASE_URL:'http://127.0.0.1:'+f.ports.supabase,
 SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test',SUPABASE_SECRET_KEY:'sb_secret_test',
 ANTHROPIC_API_KEY:'test-anthropic',OPENAI_API_KEY:'test-openai',GEMINI_API_KEY:'test-gemini',
 ANTHROPIC_BASE_URL:'http://127.0.0.1:'+f.ports.anthropic,
 OPENAI_BASE_URL:'http://127.0.0.1:'+f.ports.openai,
 GEMINI_BASE_URL:'http://127.0.0.1:'+f.ports.gemini,
 COOKIE_INSECURE:'1',SCAN_ALLOW_PRIVATE:'1',DAILY_CALL_LIMIT:'10000',HC_DAILY_LIMIT:'200',
 TURNSTILE_SECRET_KEY:'test-turnstile-secret',TURNSTILE_SITE_KEY:'0x-test',
 SITE_URL:'https://brand.ai.vn',APP_URL:'https://app.brand.ai.vn',...nt.env,
 HC_BACKGROUND_ENABLED:'1',HC_ADMISSION_PAUSED:'0',HC_ENGINES:'claude,openai,gemini',JOBS_SECRET:tickKey
});
delete process.env.AI_GATEWAY_API_KEY;delete process.env.VERCEL;
const server=await startServer(0),base='http://127.0.0.1:'+server.address().port;
const results=[];let ordinal=0;
async function request(path,body,ip='10.250.1.1',headers={}){
 const response=await fetch(base+path,{method:body?'POST':'GET',signal:AbortSignal.timeout(20000),headers:{'Content-Type':'application/json','X-Forwarded-For':ip,...headers},body:body?JSON.stringify(body):undefined});
 const data=await response.json();assert.equal(response.status,200,path+' '+JSON.stringify(data?.error||{}));return data;
}
const tick=()=>request('/api/hc?op=tick',{},'10.250.1.1',{'x-jobs-secret':tickKey});
const percentile=(xs,p)=>Math.round(xs[Math.ceil(xs.length*p)-1]);
async function batch(mode,n){
 const fast=mode==='fast';
 Object.assign(process.env,{HC_WORKER_DRAIN:fast?'1':'0',HC_WORKER_BATCH_SIZE:fast?'6':'4',HC_WORKER_BALANCED_PROBES:fast?'1':'0'});
 const started=performance.now(),prevJobs=f.db.hc_background_jobs.size;
 const items=await Promise.all(Array.from({length:n},async()=>{
  const k=++ordinal,ip='10.201.0.'+k,email='bg-load-'+k+'@example.invalid',t=performance.now();
  await request('/api/hc?op=start',{brand:'NetSpace',website:'http://fixture-'+k+'.localhost:'+site.address().port,email,name:'Load fixture',consent:true,turnstile:'ok-token'},ip);
  const verify=nt.sent.emails.find(m=>m.to.includes(email)&&/#v=/.test(m.text));
  assert.ok(verify,'verification email');
  const token=verify.text.match(/#v=([A-Za-z0-9_-]+)/)[1];
  const v=await request('/api/hc?op=verify',{token},ip);assert.equal(v.background,true);
  const h=[...f.db.health_checks.values()].find(x=>x.email===email);assert.ok(h);
  return {h,email,ip,token,start:t,admitted:performance.now(),done:null};
 }));
 assert.equal(f.db.hc_background_jobs.size-prevJobs,n,'one queue entry per admission');
 // Run the same accelerated scheduler cadence in both configurations.
 let ticks=0;
 const deadline=Date.now()+120000;
 while(Date.now()<deadline){
  for(const i of items){
   const j=f.db.hc_background_jobs.get(i.h.id),m=f.db.hc_mail_outbox.get(i.h.id);
   assert.notEqual(j.status,'failed','failed job: '+j.error_code);
   if(i.done===null&&j.status==='done'&&m?.status==='sent')i.done=performance.now();
  }
  if(items.every(i=>i.done!==null))break;
  await tick();ticks++;await sleep(100);
 }
 assert.ok(items.every(i=>i.done!==null),'all jobs must reach terminal success including email');
 for(const i of items){
  const {h}=i,j=f.db.hc_background_jobs.get(h.id),m=f.db.hc_mail_outbox.get(h.id);
  assert.equal(h.status,'done');assert.equal(j.failures,0);assert.equal(h.calls_used,21);assert.ok(h.calls_used<=h.calls_limit);
  assert.deepEqual(h.report.coverage,{expected:18,answered:18,judged:18});
  assert.equal([...f.db.hc_usage_events.values()].filter(u=>u.hc_id===h.id).length,21);
  assert.equal(m.attempts,1);
  assert.equal(nt.sent.emails.filter(e=>e.to.includes(i.email)&&/\/r\//.test(e.text)).length,1);
  assert.equal((await request('/api/hc?op=progress',{token:i.token},i.ip)).done,true);
 }
 assert.equal(f.db.hc_background_jobs.size-prevJobs,n,'no duplicate queue entries after processing');
 const latency=items.map(i=>i.done-i.start).sort((a,b)=>a-b), admission=items.map(i=>i.admitted-i.start).sort((a,b)=>a-b);
 const summary={mode,concurrentAdmissions:n,completed:n,logicalCalls:n*21,answers:n*18,usageEvents:n*21,reportEmails:n,
  elapsedMs:Math.round(performance.now()-started),completionP50Ms:percentile(latency,.5),completionP95Ms:percentile(latency,.95),completionP99Ms:percentile(latency,.99),admissionP95Ms:percentile(admission,.95),tickRequests:ticks};
 results.push(summary);console.log(JSON.stringify(summary));
 await sleep(200);
}
try{
 for(const n of [1,10,25])for(const mode of ['baseline','fast'])await batch(mode,n);
 console.log('HC_BACKGROUND_LOAD_PASS '+JSON.stringify(results));
}finally{
 server.closeAllConnections();server.close();site.closeAllConnections();site.close();nt.server.closeAllConnections();nt.server.close();f.close();
}
