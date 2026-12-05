import { HttpError } from './util.js';
import { rest } from './supabase.js';
import { MODEL_OPTIONS } from './model-options.js';

// An operator-only, single-job soft stop. These are deliberately conservative
// planning estimates, not actual billing, maximum prices or a hard cap.
export const SOFT_STOP_USD=2;
export const TARGET_USD=5;
export const MISSING_ATTEMPT_USD=.15;
export const MISSING_COMPONENT_USD=.05;
export const ESTIMATE_MARGIN=1.25;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const softCanaryMode=()=>!!process.env.HC_SOFT_CANARY_ID;
export const softCanaryMatches=id=>softCanaryMode()&&UUID.test(process.env.HC_SOFT_CANARY_ID)&&id===process.env.HC_SOFT_CANARY_ID;
const validNumber=v=>Number.isSafeInteger(v)&&v>=0;
const stop=(code,msg)=>new HttpError(429,code,msg);
export function softSpendEstimate(callsUsed,events,catalog=MODEL_OPTIONS){
 if(!validNumber(callsUsed)||callsUsed>45||!Array.isArray(events)||events.length>callsUsed)throw stop('budget_soft_unavailable','Usage không nhất quán; dừng gọi AI.');
 let observedUsd=0,missingUsd=(callsUsed-events.length)*MISSING_ATTEMPT_USD,missingComponents=0;
 const seen=new Set();
 for(const e of events){
  if(typeof e?.id!=='string'||seen.has(e.id))throw stop('budget_soft_unavailable','Usage không nhất quán; dừng gọi AI.');
  seen.add(e.id);
  const p=catalog[e.engine]?.find(x=>x.id===e.model);
  if(!p||![p.input,p.output,p.search].every(v=>Number.isFinite(v)&&v>=0)){
   missingUsd+=MISSING_ATTEMPT_USD;missingComponents+=3;continue;
  }
  // Never discard known token costs merely because search count is missing.
  for(const [value,price,unit] of [[e.input_tokens,p.input,1e6],[e.output_tokens,p.output,1e6],[e.searches,p.search,1000]]){
   if(validNumber(value))observedUsd+=value*price/unit;
   else {missingUsd+=MISSING_COMPONENT_USD;missingComponents++;}
  }
 }
 const estimateUsd=observedUsd*ESTIMATE_MARGIN+missingUsd;
 if(!Number.isFinite(estimateUsd))throw stop('budget_soft_unavailable','Không tính được usage.');
 return {estimateUsd,observedUsd,missingUsd,missingComponents,missingAttempts:callsUsed-events.length,stop:estimateUsd>=SOFT_STOP_USD};
}
export function assertSoftCanaryConfig(hc,lease){
 if(!softCanaryMatches(hc.id)||hc.domain!=='netcms.vn'||!lease||
 process.env.HC_ADMISSION_PAUSED!=='1'||process.env.HC_BACKGROUND_ENABLED!=='1'||
 !Array.isArray(hc.engines)||hc.engines.length!==5||!['claude','openai','gemini','grok','deepseek'].every(e=>hc.engines.includes(e))||
 hc.calls_limit!==45||hc.budget_limit_microusd!=null)throw stop('budget_soft_config','Cấu hình canary không hợp lệ; dừng gọi AI.');
}
export async function assertSoftCanarySpend(hc,lease,request,{read=rest}={}){
 if(!softCanaryMode())return;
 assertSoftCanaryConfig(hc,lease);
 // Read the ledger BEFORE the counter: concurrent completed writes may increase
 // the count after this snapshot. Missing/in-flight attempts get an allowance.
 // This is not a reservation or an atomic global spending lock.
 let usage,check;
 try{
  usage=await read('GET','hc_usage_events?hc_id=eq.'+hc.id+'&select=id,engine,model,input_tokens,output_tokens,searches&limit=46');
  check=await read('GET','health_checks?id=eq.'+hc.id+'&select=id,calls_used,status');
 }catch{throw stop('budget_soft_unavailable','Không đọc được usage; dừng gọi AI.');}
 if(usage?.status!==200||!Array.isArray(usage.json)||check?.status!==200||
 !Array.isArray(check.json)||check.json.length!==1||check.json[0].id!==hc.id||check.json[0].status!=='running')
  throw stop('budget_soft_unavailable','Không đọc được usage; dừng gọi AI.');
 const estimate=softSpendEstimate(check.json[0].calls_used,usage.json);
 if(estimate.stop)throw stop('budget_soft_stop','Đã chạm ngưỡng chi phí AI ước tính 2 USD; dừng gọi thêm AI.');
 // Restrict the canary to known catalog model IDs. Unknown routes are not
 // silently allowed. No live API key creation or cross-project budget changes.
 if(!MODEL_OPTIONS[request.engine]?.some(m=>m.id===request.model))
  throw stop('budget_soft_unavailable','Model chưa có giá tham chiếu; dừng gọi AI.');
 return estimate;
}
