// Pure scheduling policy. No provider calls or database access.
export const TRANSIENT = new Set(['timeout','network','empty_response','rate_limited','provider_error','provider_unavailable']);
export function planProbes(hc,qids,answers){
 const engines=hc.engines||[];
 const budget=Math.max(0,Number(hc.calls_limit)-Number(hc.calls_used)-engines.length);
 const pending=engines.flatMap(engine=>qids.map(qid=>({engine,qid}))).filter(t=>!answers.some(a=>a.engine===t.engine&&a.qid===t.qid));
 const retry=answers.filter(a=>engines.includes(a.engine)&&qids.includes(a.qid)&&TRANSIENT.has(a.error)).map(a=>({engine:a.engine,qid:a.qid,retry:true}));
 return (pending.length?pending:retry).slice(0,Math.min(4,budget));
}
export function retryDelay(attempt){return Math.min(3600000,30000*2**Math.max(0,attempt-1));}
export function usageNumbers(r){
 const value=k=>Number.isFinite(r?.usage?.[k])&&r.usage[k]>=0?r.usage[k]:null;
 return {inputTokens:value('in'),outputTokens:value('out'),searches:value('searches')};
}

// Estimates use the repository catalog; unavailable measurements are not zero.
export function summarizeUsage(events,catalog){
 let input=0,output=0,searches=0,estimate=0,priced=0;
 for(const e of events){
  const values=[e.input_tokens,e.output_tokens,e.searches];
  if(Number.isFinite(values[0]))input+=values[0];
  if(Number.isFinite(values[1]))output+=values[1];
  if(Number.isFinite(values[2]))searches+=values[2];
  const p=catalog[e.engine]?.find(x=>x.id===e.model);
  if(!p||!values.every(v=>Number.isFinite(v)&&v>=0)||![p.input,p.output,p.search].every(Number.isFinite))continue;
  estimate+=(values[0]*p.input+values[1]*p.output)/1e6+values[2]*p.search/1000;priced++;
 }
 return {events:events.length,inputTokens:input,outputTokens:output,searches,pricedEvents:priced,estimatedUsd:priced?estimate:null};
}
