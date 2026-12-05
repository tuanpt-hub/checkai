import { randomUUID } from 'node:crypto';
import { HttpError } from './util.js';
import { rpc } from './supabase.js';

// There are NO audited provider upper bounds in this revision.
// SDK step limits do not bound native search charges or Gateway fallback costs.
// A subsequent, separately reviewed adapter must prove a maximum for the exact
// model, credential route, tools, token/search limits, retries and billing terms.
// Never substitute a catalog estimate, historical average or user-supplied number.
export const verifiedUpperBound = (_request) => null;
export const strictBudgetMode = () => process.env.HC_BUDGET_GUARD_REQUIRED==='1';
export const budgetRequired = (hc) => strictBudgetMode() || hc.budget_limit_microusd!=null;
export const budgetError = e => typeof e?.code==='string'&&e.code.startsWith('budget_');
export async function reserveBudgetedAttempt(hc,lease,request,{resolve=verifiedUpperBound,reserve=rpc,newId=randomUUID}={}){
 if(!Number.isSafeInteger(hc.budget_limit_microusd)||hc.budget_limit_microusd<=0||!lease)
  throw new HttpError(503,'budget_not_configured','Chưa cấu hình ngân sách có kiểm soát cho phiên này.');
 const bound=await resolve(request);
 if(!Number.isSafeInteger(bound?.microusd)||bound.microusd<=0||typeof bound.profile!=='string'||!bound.profile.trim())
  throw new HttpError(503,'budget_bound_unverified','Chưa xác minh được chi phí tối đa của lượt gọi AI.');
 if(bound.microusd>hc.budget_limit_microusd)throw new HttpError(429,'budget_exhausted','Không đủ ngân sách cho lượt gọi AI.');
 // Fresh reservation per logical attempt. Never release a hold after ambiguous timeout,
 // crash, failed response, or even success until independent billing reconciliation exists.
 const result=await reserve('hc_reserve_budget_call',{p_id:hc.id,p_lease:lease,p_attempt:newId(),
  p_stage:request.stage,p_engine:request.engine,p_model:request.model,p_upper:bound.microusd,p_profile:bound.profile});
 if(result?.status!==200||typeof result.json!=='string')throw new HttpError(503,'budget_unavailable','Không xác nhận được dự phòng ngân sách; không gọi AI.');
 if(result.json==='ok')return;
 if(result.json==='lease_lost')throw new HttpError(409,'lease_lost','Worker lease expired');
 if(result.json==='hc_limit')throw new HttpError(429,'hc_limit','Phiên kiểm tra đã dùng hết số lượt hỏi AI.');
 if(result.json==='budget_exhausted')throw new HttpError(429,'budget_exhausted','Không đủ ngân sách cho lượt gọi AI.');
 throw new HttpError(503,'budget_unavailable','Không xác nhận được dự phòng ngân sách; không gọi AI.');
}
