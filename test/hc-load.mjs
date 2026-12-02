import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { startFakes, startFakeNotify } from './fakes.js';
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
 HC_DAILY_LIMIT:'50',COOKIE_INSECURE:'1',SCAN_ALLOW_PRIVATE:'1',
 TURNSTILE_SECRET_KEY:'test-turnstile-secret',TURNSTILE_SITE_KEY:'0x-test',
 SITE_URL:'https://brand.ai.vn',APP_URL:'https://app.brand.ai.vn',...nt.env
});
delete process.env.VERCEL;delete process.env.AI_GATEWAY_API_KEY;delete process.env.HC_BACKGROUND_ENABLED;
const server=await startServer(0),base='http://127.0.0.1:'+server.address().port;
const results=[];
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
async function call(path,body,ip){
 const response=await fetch(base+path,{method:body?'POST':'GET',signal:AbortSignal.timeout(20000),headers:{'Content-Type':'application/json',...(ip?{'X-Forwarded-For':ip}:{})},body:body?JSON.stringify(body):undefined});
 await response.text();return response.status;
}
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
 console.log('LOAD_BASELINE '+JSON.stringify(results));
}finally{server.closeAllConnections();server.close();f.close();nt.server.closeAllConnections();nt.server.close();}
