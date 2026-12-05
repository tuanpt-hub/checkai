// Contract candidates for a separate experiment. No credentials or default network
// transport, no public route and no permission to call a billable service.
// The production budget resolver remains deny-by-default.
import { LIMITS } from './hc-controlled-search.mjs';
const ROUTES=Object.freeze({
 claude:Object.freeze({model:'anthropic/claude-haiku-5.5',provider:'anthropic'}),
 openai:Object.freeze({model:'openai/gpt-6-luna',provider:'openai'}),
 gemini:Object.freeze({model:'google/gemini-3.1-flash-lite',provider:'google'}),
 grok:Object.freeze({model:'spacexai/grok-4.20-non-reasoning',provider:'xai'}),
 deepseek:Object.freeze({model:'deepseek/deepseek-v4.1-flash',provider:'deepseek'})
});
export const SEARCH_REFERENCE=Object.freeze({vendor:'Brave Search',endpoint:'https://api.search.brave.com/res/v1/web/search',priceMicrousdPerRequest:5000,priceDate:'2026-12-05',priceSource:'https://api-dashboard.search.brave.com/app/plans?tab=normal',verifiedLiveCeiling:false});
export function braveRequest({query,limit=4}){
 if(typeof query!=='string'||!query.trim()||Array.from(query).length>400||query.trim().split(/\s+/).length>50||limit!==LIMITS.resultsPerQuestion)throw Error('invalid search request');
 const url=new URL(SEARCH_REFERENCE.endpoint);
 // Vietnamese language, no assumption about a supported Vietnam country code.
 url.search=new URLSearchParams({q:query,count:String(limit),search_lang:'vi',safesearch:'strict',spellcheck:'false',result_filter:'web'});
 return Object.freeze({url:url.href,method:'GET',redirect:'error',timeoutMs:10000,retries:0,maxResponseBytes:262144});
}
export function parseBraveResponse(json){
 if(!json||!Array.isArray(json.web?.results))throw Error('invalid search response');
 // Evidence packing separately checks URLs and clips every field.
 return json.web.results.slice(0,LIMITS.resultsPerQuestion).map(x=>({url:x?.url,title:x?.title,snippet:x?.description}));
}
export function gatewayTextRequest(input){
 const {engine,prompt,system,web,tools,maxTokens,maxRetries,retries}=input||{};
 if(!Object.hasOwn(ROUTES,engine)||web!==false||tools!==false||maxRetries!==0||retries!==0||maxTokens!==LIMITS.outputTokens||
 typeof prompt!=='string'||!prompt.trim()||Buffer.byteLength(prompt)>LIMITS.promptBytes||
 typeof system!=='string'||!system.trim()||Buffer.byteLength(system)>2048)throw Error('invalid bounded text request');
 const route=ROUTES[engine];
 // Shape for generateText; model ID must be resolved by a separately reviewed live adapter.
 // only is an endpoint allowlist, NOT a verified cap on all billable attempts.
 return Object.freeze({modelId:route.model,provider:route.provider,prompt,system,
 maxOutputTokens:LIMITS.outputTokens,maxRetries:0,providerOptions:{gateway:{only:[route.provider]}},timeoutMs:60000});
}
export function parseGatewayResponse(result){
 if(!result||result.finishReason!=='stop'||typeof result.text!=='string'||Buffer.byteLength(result.text)>LIMITS.answerBytes||
 (result.toolCalls?.length||0)>0)throw Error('invalid or truncated text response');
 return result.text;
}
// Fixture-only transports must be explicitly injected. Do not pass real fetch or SDK.
export function createProtocolFixtures({fetchFixture,generateFixture}){
 if(typeof fetchFixture!=='function'||typeof generateFixture!=='function')throw Error('fixture transports required');
 return {
  searchFixture:async input=>{
   const request=braveRequest(input);
   const response=await fetchFixture(request);
   if(!response||response.status!==200||typeof response.body!=='string'||Buffer.byteLength(response.body)>request.maxResponseBytes)throw Error('search fixture rejected');
   return parseBraveResponse(JSON.parse(response.body));
  },
  modelFixture:async input=>parseGatewayResponse(await generateFixture(gatewayTextRequest(input)))
 };
}
// No approved live profiles exist. No caller input, env flag, API key or catalog
// estimate can override this fail-closed release gate.
export function livePreflight(){
 return Object.freeze({ready:false,reason:'verified_inference_bound_missing',searchReferenceMicrousd:LIMITS.searches*SEARCH_REFERENCE.priceMicrousdPerRequest,actualBilledMicrousd:null});
}
