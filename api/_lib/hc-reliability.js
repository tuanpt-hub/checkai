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
