import assert from 'node:assert/strict';
import http from 'node:http';
import { gzipSync } from 'node:zlib';
import { braveRequest,createProtocolFixtures,livePreflight } from '../experiments/hc-controlled-adapters.mjs';
import { makeLoopbackTransport } from '../experiments/hc-bounded-loopback-http.mjs';
import { runOfflineExperiment } from '../experiments/hc-controlled-search.mjs';
let requests=0,redirectTargetHits=0;
const json=JSON.stringify({web:{results:[{url:'https://fixture.invalid/',title:'Fixture',description:'Dữ liệu thử nghiệm'}]}});
const server=http.createServer((req,res)=>{
 const u=new URL(req.url,'http://127.0.0.1');
 requests++;
 assert.equal(req.headers.authorization,undefined);assert.equal(req.headers['x-subscription-token'],undefined);
 if(u.pathname==='/target'){redirectTargetHits++;res.end('not allowed');return;}
 const q=u.searchParams.get('q');
 if(q==='redirect'){res.writeHead(302,{location:'/target'});res.end();return;}
 if(q==='rate'){res.writeHead(429);res.end();return;}
 if(q==='wrong-type'){res.writeHead(200,{'content-type':'text/html'});res.end('<html/>');return;}
 if(q==='slow'){res.writeHead(200,{'content-type':'application/json'});res.flushHeaders();setTimeout(()=>res.end(json),500);return;}
 if(q==='gzip-big'){const b=gzipSync(Buffer.from(JSON.stringify({data:'x'.repeat(270000)})));res.writeHead(200,{'content-type':'application/json','content-encoding':'gzip','content-length':b.length});res.end(b);return;}
 if(q==='chunked-big'){res.writeHead(200,{'content-type':'application/json'});for(let i=0;i<5;i++)res.write('x'.repeat(60000));res.end();return;}
 if(q==='bad-utf8'){res.writeHead(200,{'content-type':'application/json'});res.end(Buffer.from([0xff,0xfe]));return;}
 res.writeHead(200,{'content-type':'application/json; charset=utf-8'});res.end(json);
});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
try{
 const origin='http://127.0.0.1:'+server.address().port;
 const transport=makeLoopbackTransport(origin),fastTimeout=makeLoopbackTransport(origin,{timeoutOverrideMs:100});
 assert.throws(()=>makeLoopbackTransport('https://api.search.brave.com'));
 assert.throws(()=>makeLoopbackTransport('http://localhost:1234'));
 const ok=await transport(braveRequest({query:'ok'}));assert.equal(ok.status,200);assert.equal(ok.body,json);
 const initial=requests;
 for(const [q,re] of [['redirect',undefined],['rate',/http_status/],['wrong-type',/invalid_content_type/],['gzip-big',/decoded_body_limit/],['chunked-big',/decoded_body_limit/],['bad-utf8',undefined]]){
  await assert.rejects(transport(braveRequest({query:q})),re);
 }
 assert.equal(requests-initial,6,'no automatic retries');assert.equal(redirectTargetHits,0);
 await assert.rejects(fastTimeout(braveRequest({query:'slow'})),e=>e.name==='AbortError');
 const n=requests;
 await assert.rejects(transport({...braveRequest({query:'ok'}),url:'https://evil.invalid/'}),/invalid request contract/);
 await assert.rejects(transport({...braveRequest({query:'ok'}),retries:1}),/invalid request contract/);
 assert.equal(requests,n);
 const adapters=createProtocolFixtures({fetchFixture:transport,generateFixture:async req=>{
  const pack=JSON.parse(req.prompt).evidence;
  return {finishReason:'stop',text:JSON.stringify({answer:'Fixture',citations:pack.map(x=>x.id)})};
 }});
 const fixtureBudget={limitMicrousd:5000000,searchUpper:5000,modelUpper:{claude:100000,openai:100000,gemini:100000,grok:100000,deepseek:100000}};
 const result=await runOfflineExperiment({brand:'NetCMS',...adapters,fixtureBudget});
 assert.equal(requests-n,6);assert.equal(result.validAnswers,30);assert.equal(result.modelAttempts,30);assert.equal(livePreflight().ready,false);
 console.log('HC_BOUNDED_HTTP_PASS '+JSON.stringify({loopbackSearches:6,fixtureModels:30,validAnswers:30,redirectTargetHits,timeoutTest:true,decodedLimitTest:true,liveReady:false}));
}finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
