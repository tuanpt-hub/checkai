import assert from 'node:assert/strict';
import {braveRequest,parseBraveResponse,gatewayTextRequest,parseGatewayResponse,createProtocolFixtures,livePreflight} from '../experiments/hc-controlled-adapters.mjs';
import {runOfflineExperiment} from '../experiments/hc-controlled-search.mjs';
const request=braveRequest({query:'NetCMS là gì?',limit:4});
const u=new URL(request.url);
assert.equal(u.origin,'https://api.search.brave.com');assert.equal(u.pathname,'/res/v1/web/search');
assert.equal(u.searchParams.get('count'),'4');assert.equal(u.searchParams.get('search_lang'),'vi');assert.equal(request.redirect,'error');assert.equal(request.retries,0);
assert.throws(()=>braveRequest({query:'x'.repeat(401),limit:4}));
assert.throws(()=>braveRequest({query:'x',limit:20}));
assert.throws(()=>parseBraveResponse({error:'bad'}));
const input={engine:'grok',prompt:'fixture',system:'fixture',web:false,tools:false,maxTokens:1000,maxRetries:0,retries:0};
const g=gatewayTextRequest(input);assert.equal(g.modelId,'spacexai/grok-4.20-non-reasoning');assert.deepEqual(g.providerOptions.gateway.only,['xai']);
for(const change of [{web:true},{tools:true},{maxRetries:1},{retries:1},{engine:'unknown'},{maxTokens:2000},{prompt:'x'.repeat(7001)}])assert.throws(()=>gatewayTextRequest({...input,...change}));
assert.throws(()=>parseGatewayResponse({text:'bad',finishReason:'length'}));
assert.throws(()=>parseGatewayResponse({text:'bad',finishReason:'stop',toolCalls:[{}]}));
assert.throws(()=>createProtocolFixtures({}));
assert.equal(livePreflight().ready,false);assert.equal(livePreflight().searchReferenceMicrousd,30000);
let searches=0,models=0;const routes=new Set();
const fixtures=createProtocolFixtures({
 fetchFixture:async req=>{
  searches++;assert.equal(req.retries,0);
  return {status:200,body:JSON.stringify({web:{results:[{url:'https://fixture.invalid/',title:'Fixture',description:'Synthetic data'}]}})};
 },
 generateFixture:async req=>{
  models++;routes.add(req.modelId);assert.equal(req.maxRetries,0);assert.equal(req.maxOutputTokens,1000);assert.equal(req.tools,undefined);
  assert.equal(req.providerOptions.gateway.only.length,1);
  const evidence=JSON.parse(req.prompt).evidence;
  return {finishReason:'stop',text:JSON.stringify({answer:'Fixture',citations:evidence.map(e=>e.id)})};
 }
});
const fixtureBudget={limitMicrousd:5000000,searchUpper:5000,modelUpper:{claude:100000,openai:100000,gemini:100000,grok:100000,deepseek:100000}};
const result=await runOfflineExperiment({brand:'NetCMS',...fixtures,fixtureBudget});
assert.equal(searches,6);assert.equal(models,30);assert.equal(routes.size,5);assert.equal(result.validAnswers,30);assert.equal(result.reservedMicrousd,3030000);
const failure=createProtocolFixtures({fetchFixture:async()=>({status:429,body:'{}'}),generateFixture:async()=>({finishReason:'stop',text:'{}'})});
await assert.rejects(failure.searchFixture({query:'fixture',limit:4}));
const huge=createProtocolFixtures({fetchFixture:async()=>({status:200,body:'x'.repeat(262145)}),generateFixture:async()=>({})});
await assert.rejects(huge.searchFixture({query:'fixture',limit:4}));
console.log('HC_CONTROLLED_ADAPTER_CONTRACT_PASS '+JSON.stringify({searches,models,routes:routes.size,validAnswers:result.validAnswers,fixtureReservedMicrousd:result.reservedMicrousd,liveReady:false}));
