// Independent, read-only public availability check. Never POST or call AI.
import { pathToFileURL } from 'node:url';
const URL='https://brand.ai.vn/api/hc?op=config';
const expected=['claude','deepseek','gemini','grok','openai'];
export function evaluateConfig(body){
 const issues=[];
 if(!body||typeof body!=='object'||Array.isArray(body))return ['invalid_config'];
 if(body.open!==false||body.admission!=='paused')issues.push('admission_not_paused');
 if(body.questions!==6)issues.push('unexpected_question_count');
 const ids=Array.isArray(body.engines)?body.engines.map(e=>e?.id):[];
 if(ids.length!==expected.length||ids.some(id=>typeof id!=='string')||[...ids].sort().join(',')!==expected.join(','))issues.push('unexpected_engine_set');
 if(typeof body.turnstileSiteKey!=='string'||!body.turnstileSiteKey.trim())issues.push('captcha_site_key_missing');
 return issues;
}
export async function checkProduction(fetcher=fetch){
 try{
  const res=await fetcher(URL,{method:'GET',redirect:'error',cache:'no-store',headers:{accept:'application/json'},signal:AbortSignal.timeout(12000)});
  if(res.status!==200)return {ok:false,issues:['unexpected_http_status'],status:res.status};
  if(!/^application\/json(?:\s*;|$)/i.test(res.headers.get('content-type')||'')||!res.body)return {ok:false,issues:['unexpected_content_type']};
  const reader=res.body.getReader(),chunks=[];let length=0;
  try{
   while(true){
    const {done,value}=await reader.read();if(done)break;
    length+=value.byteLength;if(length>32768){await reader.cancel();return {ok:false,issues:['response_too_large']};}chunks.push(value);
   }
  }finally{reader.releaseLock();}
  let body;try{body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));}catch{return {ok:false,issues:['invalid_json']};}
  const issues=evaluateConfig(body);return {ok:issues.length===0,issues,status:200};
 }catch{return {ok:false,issues:['request_failed']};}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const result=await checkProduction();
 console.log(JSON.stringify(result));
 if(!result.ok)process.exitCode=1;
}
