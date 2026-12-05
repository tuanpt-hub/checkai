// Metadata only. No prompt, secret, provider response body, or invoice inference.
const validId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,200}$/.test(v);
export function gatewayGenerationIds(result){
 const ids=new Set();
 for(const step of [...(Array.isArray(result?.steps)?result.steps:[]),result]){
  const id=step?.providerMetadata?.gateway?.generationId;
  if(validId(id))ids.add(id);
 }
 return [...ids].slice(0,64);
}
export function summarizeBudgetEvidence(row,ledger){
 if(!row||!Object.hasOwn(row,'budget_limit_microusd')||!Object.hasOwn(row,'budget_reserved_microusd'))return {state:'unavailable'};
 if(row.budget_limit_microusd===null)return {state:'unbudgeted'};
 const limit=row.budget_limit_microusd,reserved=row.budget_reserved_microusd;
 if(!Number.isSafeInteger(limit)||limit<=0||!Number.isSafeInteger(reserved)||reserved<0||reserved>limit)return {state:'invalid'};
 if(!Array.isArray(ledger))return {state:'unavailable'};
 let sum=0;const ids=new Set();
 for(const entry of ledger){
  if(!validId(entry.attempt_id)||ids.has(entry.attempt_id)||!Number.isSafeInteger(entry.upper_microusd)||entry.upper_microusd<=0)return {state:'invalid'};
  ids.add(entry.attempt_id);sum+=entry.upper_microusd;
  if(!Number.isSafeInteger(sum))return {state:'invalid'};
 }
 return {state:sum===reserved?'reserved':'mismatch',limitMicrousd:limit,reservedMicrousd:reserved,remainingMicrousd:limit-reserved,reservations:ids.size,billedMicrousd:null};
}
export function summarizeGenerationCoverage(events){
 if(!Array.isArray(events))return null;
 let withReferences=0;const ids=new Set();
 for(const event of events){
  const refs=Array.isArray(event.gateway_generation_ids)?event.gateway_generation_ids.filter(validId):[];
  if(refs.length)withReferences++;
  refs.forEach(id=>ids.add(id));
 }
 return {usageEvents:events.length,eventsWithReferences:withReferences,distinctGenerationIds:ids.size,billedMicrousd:null};
}
