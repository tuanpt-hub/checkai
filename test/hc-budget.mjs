import assert from 'node:assert/strict';
import {reserveBudgetedAttempt,budgetRequired,verifiedUpperBound} from '../api/_lib/hc-budget.js';
import {judgeOrWrite} from '../api/_lib/judge.js';
import {HttpError} from '../api/_lib/util.js';
const hc={id:'fixture',budget_limit_microusd:5_000_000},req={stage:'probe',engine:'grok',model:'fixture/model',web:true,maxTokens:1000};
delete process.env.HC_BUDGET_GUARD_REQUIRED;
assert.equal(budgetRequired({}),false);assert.equal(budgetRequired(hc),true);
process.env.HC_BUDGET_GUARD_REQUIRED='1';assert.equal(budgetRequired({}),true);delete process.env.HC_BUDGET_GUARD_REQUIRED;
assert.equal(verifiedUpperBound(req),null);
let reserves=0,dispatches=0;
const reserve=async(name,args)=>{reserves++;assert.equal(name,'hc_reserve_budget_call');assert.equal(args.p_upper,1_000_000);return {status:200,json:'ok'};};
const resolve=async()=>({microusd:1_000_000,profile:'synthetic-only'});
const attempt=async(deps)=>{await reserveBudgetedAttempt(hc,'fixture-lease',req,deps);dispatches++;};
await assert.rejects(attempt({reserve}),e=>e.code==='budget_bound_unverified');
assert.equal(reserves,0);assert.equal(dispatches,0);
await assert.rejects(reserveBudgetedAttempt(hc,null,req,{reserve,resolve}),e=>e.code==='budget_not_configured');
await assert.rejects(attempt({reserve,resolve:()=>({microusd:NaN,profile:'fixture'})}),e=>e.code==='budget_bound_unverified');
await assert.rejects(attempt({reserve,resolve:()=>({microusd:5_000_001,profile:'fixture'})}),e=>e.code==='budget_exhausted');
for(const [json,code] of [['budget_exhausted','budget_exhausted'],['budget_duplicate','budget_unavailable'],['lease_lost','lease_lost'],['hc_limit','hc_limit'],[null,'budget_unavailable']]){
 await assert.rejects(attempt({resolve,reserve:async()=>({status:200,json})}),e=>e.code===code);
}
await assert.rejects(attempt({resolve,reserve:async()=>({status:503,json:null})}),e=>e.code==='budget_unavailable');
await assert.rejects(attempt({resolve,reserve:async()=>{throw Error('ambiguous transport failure');}}));
assert.equal(dispatches,0);
await attempt({reserve,resolve});assert.equal(dispatches,1);assert.equal(reserves,1);
// Each fallback gets its own exact candidate passed to the budget gate before dispatch.
process.env.AI_GATEWAY_API_KEY='fixture-only';
let checked=[],called=[];
await assert.rejects(judgeOrWrite({email:'fixture',model:'anthropic/claude-sonnet-5.5',prompt:'fixture',maxTokens:10},{
 bump:async(_email,_n,candidate,options)=>{checked.push(candidate.id);assert.equal(options.model,candidate.id);if(checked.length===2)throw new HttpError(429,'budget_exhausted');return {};},
 ask:async(engine,options)=>{called.push(options.model);throw new HttpError(502,'provider_error');}
}),e=>e.code==='budget_exhausted');
assert.equal(checked.length,2);assert.deepEqual(called,[checked[0]]);
console.log('HC_BUDGET_UNIT_PASS: deny unverified bounds, no dispatch on uncertainty, reserve before calls, guard judge fallback');
