// Pure scheduling policy. No provider calls or database access.
export const TRANSIENT = new Set(['timeout','network','empty_response','rate_limited','provider_error','provider_unavailable']);
export function probeBatchSize(value){
 const n=Number(value);
 return Number.isInteger(n)&&n>=4&&n<=8?n:4;
}
// Optional bounded drain: never start more than four stages per invocation.
export async function drainStages(run,{deadline,now=Date.now,maxStages=4}={}){
 for(let i=0;i<maxStages;i++){
  if(deadline-now()<55000)return;
  if(!await run({deadline,first:i===0}))return;
 }
}
export function planProbes(hc,qids,answers,batchSize=4,{balanced=false}={}){
 const engines=hc.engines||[];
 const budget=Math.max(0,Number(hc.calls_limit)-Number(hc.calls_used)-engines.length);
 // Opt-in interleaving spreads a batch across engines instead of sending six simultaneous
 // requests to one provider. This is a burst-shaping policy, not a global provider rate limit.
 const order=balanced?qids.flatMap(qid=>engines.map(engine=>({engine,qid}))):engines.flatMap(engine=>qids.map(qid=>({engine,qid})));
 const seen=new Map(answers.map(a=>[a.engine+'|'+a.qid,a]));
 const pending=order.filter(t=>!seen.has(t.engine+'|'+t.qid));
 const retry=balanced?order.filter(t=>TRANSIENT.has(seen.get(t.engine+'|'+t.qid)?.error)).map(t=>({...t,retry:true})):
  answers.filter(a=>engines.includes(a.engine)&&qids.includes(a.qid)&&TRANSIENT.has(a.error)).map(a=>({engine:a.engine,qid:a.qid,retry:true}));
 return (pending.length?pending:retry).slice(0,Math.min(probeBatchSize(batchSize),budget));
}
// Keep the entire 85s judgment window plus a conservative persistence reserve.
// The initial scan/probe stages may leave enough time to finalize in the same invocation.
export function canFinalize(deadline,now=Date.now()){
 return deadline===Infinity||deadline-now>=90000;
}
export function retryDelay(attempt){return Math.min(3600000,30000*2**Math.max(0,attempt-1));}
export function usageNumbers(r){
 const value=k=>Number.isFinite(r?.usage?.[k])&&r.usage[k]>=0?r.usage[k]:null;
 return {inputTokens:value('in'),outputTokens:value('out'),searches:value('searches')};
}

// Opt-in HC worker only; never change the native tool or number of questions.
// Fewer returned results may reduce repeated context, not the billed search count.
export function hcSearchOptions(engine,env=process.env){
 if(engine==='grok')return {searchSteps:env.HC_GROK_SEARCH_STEPS};
 if(engine==='deepseek'&&env.HC_DEEPSEEK_SEARCH_COUNT==='4')return {searchResultCount:4};
 return {};
}

// Estimates use the repository catalog; unavailable measurements are not zero.
export function summarizeUsage(events,catalog){
 let input=0,output=0,searches=0,estimate=0,priced=0,missingSearchEvents=0,missingTokenEvents=0;
 let componentCost=0,componentCount=0;const components={input:null,output:null,search:null};const byEngine=Object.create(null);
 for(const e of events){
  const values=[e.input_tokens,e.output_tokens,e.searches];
  if(Number.isFinite(values[0])&&values[0]>=0)input+=values[0];
  if(Number.isFinite(values[1])&&values[1]>=0)output+=values[1];
  if(Number.isFinite(values[2])&&values[2]>=0)searches+=values[2];else missingSearchEvents++;
  if(!values.slice(0,2).every(v=>Number.isFinite(v)&&v>=0))missingTokenEvents++;
  const p=catalog[e.engine]?.find(x=>x.id===e.model);
  const eKey=e.engine;
  if(typeof eKey==='string'&&['claude','openai','gemini','grok','deepseek'].includes(eKey)){
   const row=byEngine[eKey]??={events:0,pricedComponents:0,componentEstimatedUsd:null,inputUsd:null,outputUsd:null,searchUsd:null};row.events++;
   for(const [i,key] of ['input','output','search'].entries()){
    const v=values[i],rate=p?.[key];
    if(!Number.isFinite(v)||v<0||!Number.isFinite(rate)||rate<0)continue;
    const amount=v*rate/(i===2?1000:1e6);
    if(!Number.isFinite(amount))continue;
    components[key]=(components[key]??0)+amount;componentCost+=amount;componentCount++;
    row.pricedComponents++;row.componentEstimatedUsd=(row.componentEstimatedUsd??0)+amount;
    const field=key+'Usd';row[field]=(row[field]??0)+amount;
   }
  }
  if(!p||!values.every(v=>Number.isFinite(v)&&v>=0)||![p.input,p.output,p.search].every(v=>Number.isFinite(v)&&v>=0))continue;
  estimate+=(values[0]*p.input+values[1]*p.output)/1e6+values[2]*p.search/1000;priced++;
 }
 return {events:events.length,inputTokens:input,outputTokens:output,searches,pricedEvents:priced,missingSearchEvents,missingTokenEvents,estimatedUsd:priced?estimate:null,componentEstimatedUsd:componentCount?componentCost:null,pricedComponents:componentCount,totalComponents:events.length*3,componentCostsUsd:components,byEngine};
}

// Read-only warning policy for the latest-100 monitor sample, not a global queue SLO.
export function monitorAlerts(jobs,now=Date.now(),{usageAvailable=true,mailAvailable=true}={}){
 const alerts=[];
 const push=(code,severity,count)=>alerts.push({code,severity,count});
 const quota=jobs.filter(j=>Number.isFinite(j.callsUsed)&&Number.isFinite(j.callsLimit)&&j.callsUsed>j.callsLimit).length;
 if(quota)push('quota_violation','critical',quota);
 const ready=jobs.filter(j=>['queued','running'].includes(j.status)&&Number.isFinite(Date.parse(j.nextRun))&&Date.parse(j.nextRun)<=now&&(!j.lockUntil||Date.parse(j.lockUntil)<=now));
 const overdue=ready.filter(j=>now-Date.parse(j.nextRun)>600000).length;
 if(overdue)push('ready_overdue','warning',overdue);
 const finished=jobs.filter(j=>['done','failed'].includes(j.status));
 const failed=finished.filter(j=>j.status==='failed').length;
 if(finished.length>=20&&failed/finished.length>.05)push('failure_rate','warning',failed);
 const expired=jobs.filter(j=>j.status==='running'&&Number.isFinite(Date.parse(j.lockUntil))&&Date.parse(j.lockUntil)<=now).length;
 if(expired)push('expired_leases','warning',expired);
 if(mailAvailable){
  const exhausted=jobs.filter(j=>j.mail?.status==='failed'&&j.mail.attempts>=5).length;
  if(exhausted)push('mail_exhausted','warning',exhausted);
 }else push('mail_unavailable','warning',null);
 if(!usageAvailable)push('usage_unavailable','warning',null);
 return {scope:'latest_100',ready:ready.length,finished:finished.length,failed,alerts};
}

// Sample only: completed and failed jobs have no expected in-flight usage writes.
export function summarizeMonitorSample(jobs){
 const terminal=jobs.filter(j=>['done','failed'].includes(j.status));
 let logicalCalls=0,events=0,pricedEvents=0,estimatedUsd=0,unreconciledJobs=0,unknownJobs=0;
 let missingUsageEvents=0,extraUsageEvents=0,unknownCallCountJobs=0;
 const durations=[];let componentCost=0,componentCount=0,totalComponents=0;
 for(const j of terminal){
  const calls=j.callsUsed, u=j.usage;
  const callsKnown=Number.isSafeInteger(calls)&&calls>=0;
  const usageKnown=Number.isSafeInteger(u?.events)&&u.events>=0&&Number.isSafeInteger(u?.pricedEvents)&&u.pricedEvents>=0&&u.pricedEvents<=u.events;
  if(callsKnown)logicalCalls+=calls;else unknownCallCountJobs++;
  if(callsKnown){
   if(usageKnown){missingUsageEvents+=Math.max(0,calls-u.events);extraUsageEvents+=Math.max(0,u.events-calls);}
   else missingUsageEvents+=calls;
  }
  if(!usageKnown||!callsKnown){unknownJobs++;continue;}
  events+=u.events;pricedEvents+=u.pricedEvents;
  if(Number.isFinite(u.estimatedUsd))estimatedUsd+=u.estimatedUsd;
  if(Number.isFinite(u.componentEstimatedUsd)&&Number.isSafeInteger(u.pricedComponents)&&u.pricedComponents>0){componentCost+=u.componentEstimatedUsd;componentCount+=u.pricedComponents;}
  totalComponents+=u.events*3;
  if(calls!==u.events||u.pricedEvents!==u.events)unreconciledJobs++;
 }
 for(const j of terminal.filter(j=>j.status==='done')){
  const t=Date.parse(j.finishedAt)-Date.parse(j.createdAt);if(Number.isFinite(t)&&t>=0)durations.push(t);
 }
 durations.sort((a,b)=>a-b);
 const median=durations.length?(durations[Math.floor((durations.length-1)/2)]+durations[Math.floor(durations.length/2)])/2:null;
 return {scope:'latest_100_terminal',terminalJobs:terminal.length,logicalCalls,events,pricedEvents,estimatedUsd:pricedEvents?estimatedUsd:null,componentEstimatedUsd:componentCount?componentCost:null,pricedComponents:componentCount,totalComponents,missingUsageEvents,extraUsageEvents,unknownCallCountJobs,unreconciledJobs,unknownJobs,completedDurationSamples:durations.length,medianDurationMs:median};
}

// Offline sensitivity only. Null remains unknown; even a result below target is
// not a provider quote, a hard cap, or proof of a quality-preserving saving.
export function projectKnownCost(summary,{input=1,output=1,search=1,targetUsd=.5}={}){
 const factors={input,output,search};
 if(!Object.values(factors).every(v=>Number.isFinite(v)&&v>=0&&v<=1)||!Number.isFinite(targetUsd)||targetUsd<0)throw new RangeError('Invalid cost scenario');
 const costs=summary?.componentCostsUsd||{};
 const known=Object.entries(factors).filter(([k])=>Number.isFinite(costs[k])&&costs[k]>=0);
 const projectedKnownUsd=known.length?known.reduce((sum,[k,f])=>sum+costs[k]*f,0):null;
 const knownSearchUsd=Number.isFinite(costs.search)&&costs.search>=0?costs.search:null;
 return {projectedKnownUsd,knownSearchUsd,targetUsd,knownSearchAboveTarget:knownSearchUsd===null?null:knownSearchUsd>targetUsd,
  minimumSearchReductionWithFreeTokens:knownSearchUsd===null?null:knownSearchUsd===0?0:Math.max(0,1-targetUsd/knownSearchUsd),
  missingObservedComponents:Number.isSafeInteger(summary?.totalComponents)&&Number.isSafeInteger(summary?.pricedComponents)?Math.max(0,summary.totalComponents-summary.pricedComponents):null,
  billingVerified:false,qualityVerified:false};
}
