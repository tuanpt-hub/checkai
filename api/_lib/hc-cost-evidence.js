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

// Offline normalized export only: integer micro-USD; never fetch billing or mutate data.
// A full matched export is still not an invoice or evidence of a hard spend cap.
export function reconcileGenerationExport({events,charges,expectedCalls,exportComplete=false}={}){
 const unavailable=()=>({state:'unavailable',matchedMicrousd:null,fullyMatchedMicrousd:null});
 if(!Array.isArray(events)||!Array.isArray(charges)||!Number.isSafeInteger(expectedCalls)||expectedCalls<0)return unavailable();
 if(events.length>10000||charges.length>640000)return unavailable();
 const owners=new Map(),eventIds=new Set(),duplicates=new Set();let unreferencedEvents=0,invalidEvents=0;
 for(const event of events){
  if(!validId(event?.id)||eventIds.has(event.id)){invalidEvents++;continue;}
  eventIds.add(event.id);
  const refs=event.gateway_generation_ids;
  if(!Array.isArray(refs)||!refs.length){unreferencedEvents++;continue;}
  if(refs.length>64||!refs.every(validId)){invalidEvents++;continue;}
  for(const id of new Set(refs)){
   if(owners.has(id)&&owners.get(id)!==event.id)duplicates.add(id);
   else owners.set(id,event.id);
  }
 }
 const indexed=new Map(),duplicateCharges=new Set();let invalidCharges=0;
 for(const c of charges){
  if(!validId(c?.generation_id)||!Number.isSafeInteger(c?.cost_microusd)||c.cost_microusd<0){invalidCharges++;continue;}
  if(indexed.has(c.generation_id))duplicateCharges.add(c.generation_id);
  else indexed.set(c.generation_id,c.cost_microusd);
 }
 let matched=0,sum=0,missing=0,unmatched=0;
 for(const [id,cost] of indexed)if(!owners.has(id))unmatched++;
 for(const id of owners.keys()){
  if(duplicates.has(id)||duplicateCharges.has(id))continue;
  if(!indexed.has(id)){missing++;continue;}
  sum+=indexed.get(id);matched++;
  if(!Number.isSafeInteger(sum))return {...unavailable(),state:'invalid'};
 }
 const invalid=invalidEvents>0||invalidCharges>0||duplicates.size>0||duplicateCharges.size>0||events.length>expectedCalls;
 const full=!invalid&&exportComplete===true&&events.length===expectedCalls&&expectedCalls>0&&unreferencedEvents===0&&missing===0&&unmatched===0&&matched===owners.size;
 return {state:invalid?'invalid':full?'matched_export':'partial',expectedCalls,usageEvents:events.length,
  unreferencedEvents,invalidEvents,invalidCharges,ambiguousReferences:duplicates.size,duplicateChargeIds:duplicateCharges.size,
  expectedReferences:owners.size,matchedReferences:matched,missingReferences:missing,unmatchedChargeIds:unmatched,
  matchedMicrousd:matched?sum:null,fullyMatchedMicrousd:full?sum:null,exportComplete:exportComplete===true,invoiceVerified:false,hardCapVerified:false};
}

// Pure sensitivity for one known search-cost baseline, not a quality or billing claim.
export function searchSavingsRequirement({knownSearchUsd,knownTokenUsd,targetUsd=.5,tokenReduction=0,unknownReserveUsd=0}={}){
 if(![knownSearchUsd,knownTokenUsd,targetUsd,unknownReserveUsd].every(v=>Number.isFinite(v)&&v>=0)||!Number.isFinite(tokenReduction)||tokenReduction<0||tokenReduction>1)throw new RangeError('Invalid scenario');
 const remainingTokens=knownTokenUsd*(1-tokenReduction),available=targetUsd-unknownReserveUsd-remainingTokens;
 const feasibleWithFreeSearch=available>=-1e-12;
 return {remainingTokensUsd:remainingTokens,searchAllowanceUsd:Math.max(0,available),
  requiredSearchReduction:!feasibleWithFreeSearch?null:knownSearchUsd===0?0:Math.max(0,1-Math.max(0,available)/knownSearchUsd),
  feasibleWithFreeSearch,billingVerified:false,qualityVerified:false};
}
