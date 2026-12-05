// Local HTTP acceptance only. This transport refuses all external origins, even
// when a request descriptor contains a real vendor URL. No credentials are accepted.
export function makeLoopbackTransport(origin,{fetchImpl=globalThis.fetch,timeoutOverrideMs}={}){
 const local=new URL(origin);
 if(local.protocol!=='http:'||local.hostname!=='127.0.0.1'||!local.port||local.username||local.password||local.pathname!=='/'||local.search||local.hash)throw Error('loopback origin required');
 if(timeoutOverrideMs!==undefined&&(!Number.isInteger(timeoutOverrideMs)||timeoutOverrideMs<1||timeoutOverrideMs>10000))throw Error('invalid timeout');
 return async function boundedFetch(request){
  const remote=new URL(request.url);
  if(remote.origin!=='https://api.search.brave.com'||remote.pathname!=='/res/v1/web/search'||remote.username||remote.password||remote.hash||
     request.method!=='GET'||request.redirect!=='error'||request.retries!==0||
     !Number.isInteger(request.timeoutMs)||request.timeoutMs<1||request.timeoutMs>10000||
     !Number.isInteger(request.maxResponseBytes)||request.maxResponseBytes<1||request.maxResponseBytes>262144)throw Error('invalid request contract');
  const target=new URL(remote.pathname+remote.search,local.origin);
  // Fetch decodes gzip/br automatically; count decoded bytes, not Content-Length.
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),Math.min(request.timeoutMs,timeoutOverrideMs??request.timeoutMs));
  let reader;
  try{
   const response=await fetchImpl(target,{method:'GET',redirect:'error',signal:controller.signal,headers:{accept:'application/json'}});
   if(response.status!==200){await response.body?.cancel();throw Error('http_status');}
   if(!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')||'')){await response.body?.cancel();throw Error('invalid_content_type');}
   if(!response.body)throw Error('missing_body');
   reader=response.body.getReader();let size=0;const chunks=[];
   for(;;){
    const {done,value}=await reader.read();if(done)break;
    size+=value.byteLength;
    if(size>request.maxResponseBytes){controller.abort();throw Error('decoded_body_limit');}
    chunks.push(Buffer.from(value));
   }
   // Fatal UTF-8 decoding prevents silently accepting corrupted bytes.
   const body=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,size));
   return {status:200,body};
  }finally{
   clearTimeout(timer);
   if(reader){try{await reader.cancel();}catch{}reader.releaseLock();}
  }
 };
}
