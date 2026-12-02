import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { startFakes, startFakeNotify, startFakeSite } from './fakes.js';
import { startServer } from '../scripts/dev.js';

// All providers are local fakes; no production data or paid AI requests.
const f=await startFakes(), nt=await startFakeNotify();
Object.assign(process.env,{
 SUPABASE_URL:'http://127.0.0.1:'+f.ports.supabase,
 SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test',SUPABASE_SECRET_KEY:'sb_secret_test',
 ANTHROPIC_API_KEY:'test-anthropic',OPENAI_API_KEY:'test-openai',GEMINI_API_KEY:'test-gemini',
 ANTHROPIC_BASE_URL:'http://127.0.0.1:'+f.ports.anthropic,
 OPENAI_BASE_URL:'http://127.0.0.1:'+f.ports.openai,
 GEMINI_BASE_URL:'http://127.0.0.1:'+f.ports.gemini,
 HC_DAILY_LIMIT:'200',COOKIE_INSECURE:'1',SCAN_ALLOW_PRIVATE:'1',
 TURNSTILE_SECRET_KEY:'test-turnstile-secret',TURNSTILE_SITE_KEY:'0x-test',
 SITE_URL:'https://brand.ai.vn',APP_URL:'https://app.brand.ai.vn',...nt.env
});
delete process.env.VERCEL;delete process.env.AI_GATEWAY_API_KEY;delete process.env.HC_BACKGROUND_ENABLED;
const server=await startServer(0),base='http://127.0.0.1:'+server.address().port;
const results=[];
const sites=[];
async function batch(name,n,task){
 const started=performance.now();
 const rows=await Promise.all(Array.from({length:n},async(_,i)=>{
  const t=performance.now();
  try{const status=await task(i);return {status,ms:performance.now()-t};}
  catch{return {status:0,ms:performance.now()-t};}
 }));
 const ms=rows.map(x=>x.ms).sort((a,b)=>a-b);
 const pct=p=>Math.round(ms[Math.ceil(n*p)-1]);
 const status={};for(const x of rows)status[x.status]=(status[x.status]||0)+1;
 const summary={name,concurrency:n,status,p50Ms:pct(.5),p95Ms:pct(.95),p99Ms:pct(.99),elapsedMs:Math.round(performance.now()-started)};
 results.push(summary);console.log(JSON.stringify(summary));
 assert.equal(status[200],n,name+' must succeed');
}
async function request(path,body,ip,session){
 const response=await fetch(base+path,{method:body?'POST':'GET',signal:AbortSignal.timeout(20000),headers:{'Content-Type':'application/json',...(ip?{'X-Forwarded-For':ip}:{}),...(session?{'X-HC-Session':session}:{})},body:body?JSON.stringify(body):undefined});
 const raw=await response.text();let data;try{data=JSON.parse(raw)}catch{}return {status:response.status,data};
}
const call=async(...args)=>(await request(...args)).status;
try{
 for(const n of [1,10,50,100]){
  await batch('landing',n,()=>call('/site/home.html'));
  await batch('hc-config',n,()=>call('/api/hc'));
  const before=f.db.health_checks.size;
  await batch('hc-register',n,i=>call('/api/hc?op=start',{
   brand:'Load test '+n+'-'+i,name:'Synthetic user',
   website:'https://load-'+n+'-'+i+'.example.com',email:'load-'+n+'-'+i+'@example.com',
   consent:true,turnstile:'ok-token'
  },'10.'+n+'.0.'+(i+1)));
  assert.equal(f.db.health_checks.size-before,n,'one check per distinct registration');
 }
 // Each synthetic session uses a unique loopback hostname, all resolving to the same local fixture.
 // Domain cooldown is intentionally preserved: one hostname per session.
 const site=await startFakeSite(0);sites.push(site);
 const port=site.address().port;
 // Different loopback IPs would require separate listeners; use unique DNS-free IPv4
 // addresses with one fixture bound to each address instead (see full-flow test below).
 await batch('hc-full-flow',1,async()=>{
  const email='full-flow@example.invalid',ip='10.200.0.1';
  const reg=await request('/api/hc?op=start',{brand:'NetSpace',website:'http://127.0.0.1:'+port,email,name:'Fixture',consent:true,turnstile:'ok-token'},ip);
  assert.equal(reg.status,200);
  const mail=nt.sent.emails.find(m=>m.to.includes(email)&&/#v=/.test(m.text));
  const token=mail.text.match(/#v=([A-Za-z0-9_-]+)/)[1];
  const v=await request('/api/hc?op=verify',{token},ip);assert.equal(v.status,200);
  const session=v.data.session;
  assert.equal((await request('/api/hc?op=scan',{},ip,session)).status,200);
  for(const qid of v.data.qids)for(const e of v.data.engines){
   const p=await request('/api/hc?op=probe',{qid,engine:e.id},ip,session);assert.equal(p.status,200);assert.equal(p.data.ok,true);
  }
  const done=await request('/api/hc?op=finish',{},ip,session);assert.equal(done.status,200);
  const h=[...f.db.health_checks.values()].find(x=>x.email===email);
  assert.equal(h.status,'done');assert.ok(h.calls_used<=h.calls_limit);
  assert.equal(h.report.coverage.answered,h.report.coverage.expected);
  assert.equal((await request('/api/hc?op=report&t='+done.data.reportUrl.split('/').pop(),null,ip)).status,200);
  assert.ok(nt.sent.emails.some(m=>m.to.includes(email)&&/\/r\//.test(m.text)));
  return 200;
 });
 console.log('LOAD_BASELINE '+JSON.stringify(results));
}finally{for(const site of sites){site.closeAllConnections();site.close()}server.closeAllConnections();server.close();f.close();nt.server.closeAllConnections();nt.server.close();}
