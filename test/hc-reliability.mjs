import assert from 'node:assert/strict';
import {planProbes,probeBatchSize,drainStages,retryDelay,usageNumbers,summarizeUsage,monitorAlerts,summarizeMonitorSample} from '../api/_lib/hc-reliability.js';
const hc={engines:['openai','claude'],calls_limit:10,calls_used:0};
const q=['B1','B2'];
const a=[{engine:'openai',qid:'B1',error:'timeout'}];
assert.equal(planProbes(hc,q,a).length,3);
assert.ok(planProbes(hc,q,a).every(x=>!x.retry));
const complete=[...a,{engine:'openai',qid:'B2',error:null},{engine:'claude',qid:'B1',error:'rate_limited'},{engine:'claude',qid:'B2',error:'auth_failed'}];
assert.equal(planProbes(hc,q,complete).length,2);
assert.equal(planProbes({...hc,calls_used:7},q,complete).length,1);
assert.equal(planProbes({...hc,calls_used:8},q,complete).length,0);
assert.equal(planProbes({...hc,calls_used:8},q,[]).length,0);
assert.equal(retryDelay(1),30000);assert.equal(retryDelay(2),60000);assert.equal(retryDelay(30),3600000);
assert.deepEqual(usageNumbers({usage:{in:0,out:20,searches:2}}),{inputTokens:0,outputTokens:20,searches:2});
assert.deepEqual(usageNumbers({}),{inputTokens:null,outputTokens:null,searches:null});
console.log('Health Check scheduling and quota recovery passed.');

const catalog={openai:[{id:'example',input:1,output:2,search:10}]};
const measured={engine:'openai',model:'example',input_tokens:1000,output_tokens:500,searches:1};
const total=summarizeUsage([measured],catalog);
assert.equal(total.events,1);assert.equal(total.pricedEvents,1);
assert.ok(Math.abs(total.estimatedUsd-0.012)<1e-10);
assert.equal(summarizeUsage([],catalog).estimatedUsd,null);
assert.equal(summarizeUsage([{...measured,model:'unknown'}],catalog).estimatedUsd,null);
assert.equal(summarizeUsage([{...measured,input_tokens:null}],catalog).estimatedUsd,null);
assert.equal(summarizeUsage([{...measured,input_tokens:0,output_tokens:0,searches:0}],catalog).estimatedUsd,0);
const partial=summarizeUsage([measured,{...measured,model:'unknown'}],catalog);
assert.equal(partial.pricedEvents,1);assert.equal(partial.events,2);
assert.equal(partial.inputTokens,2000);
console.log('Health Check estimated cost and coverage passed.');

const now=Date.parse('2026-12-03T00:00:00Z'),ago=ms=>new Date(now-ms).toISOString();
const finished=Array.from({length:20},(_,i)=>({status:i<2?'failed':'done'}));
const warning=monitorAlerts([...finished,{status:'queued',nextRun:ago(601000),callsUsed:3,callsLimit:2},{status:'running',nextRun:ago(1000),lockUntil:ago(1),mail:{status:'failed',attempts:5}}],now);
assert.equal(warning.ready,2);assert.equal(warning.finished,20);
assert.deepEqual(warning.alerts.map(a=>a.code),['quota_violation','ready_overdue','failure_rate','expired_leases','mail_exhausted']);
assert.equal(monitorAlerts([{status:'queued',nextRun:ago(600000)},{status:'running',nextRun:ago(700000),lockUntil:ago(-1000)}],now).alerts.length,0);
assert.equal(monitorAlerts([{status:'failed'}],now).alerts.length,0);
assert.deepEqual(monitorAlerts([],now,{mailAvailable:false,usageAvailable:false}).alerts.map(a=>a.code),['mail_unavailable','usage_unavailable']);
console.log('Scoped operations alert policy passed.');

// Fast worker policy: clamp concurrency, retain judge reserve and stop on a time boundary.
assert.equal(probeBatchSize('8'),8);assert.equal(probeBatchSize('99'),4);assert.equal(probeBatchSize('2'),4);
const five={engines:['claude','openai','gemini','grok','deepseek'],calls_limit:45,calls_used:0};
assert.equal(planProbes(five,['1','2','3','4','5','6'],[],8).length,8);
assert.equal(planProbes({...five,calls_used:39},['1','2'],[],8).length,1);
let clock=0,stages=[];
await drainStages(async ({first,deadline})=>{stages.push({first,deadline});clock+=15000;return true;},{deadline:95000,now:()=>clock});
assert.deepEqual(stages.map(s=>s.first),[true,false,false]);
clock=0;let count=0;await drainStages(async()=>{count++;return false;},{deadline:95000,now:()=>clock});assert.equal(count,1);
count=0;await drainStages(async()=>{count++;return true;},{deadline:95000,now:()=>clock});assert.equal(count,4);
const incomplete=summarizeUsage([{...measured,searches:null,input_tokens:null}],catalog);
assert.equal(incomplete.missingSearchEvents,1);assert.equal(incomplete.missingTokenEvents,1);assert.equal(incomplete.estimatedUsd,null);
console.log('Bounded drain, batch cap and incomplete usage coverage passed.');

const sample=summarizeMonitorSample([{status:'done',callsUsed:2,usage:{events:2,pricedEvents:1,estimatedUsd:.1},createdAt:ago(2000),finishedAt:ago(1000)},{status:'failed',callsUsed:3,usage:null},{status:'running',callsUsed:20,usage:null}]);
assert.equal(sample.terminalJobs,2);assert.equal(sample.logicalCalls,5);assert.equal(sample.events,2);assert.equal(sample.pricedEvents,1);assert.equal(sample.estimatedUsd,.1);assert.equal(sample.unreconciledJobs,1);assert.equal(sample.unknownJobs,1);assert.equal(sample.medianDurationMs,1000);
assert.equal(summarizeMonitorSample([]).estimatedUsd,null);
console.log('Scoped terminal usage and duration sample passed.');
