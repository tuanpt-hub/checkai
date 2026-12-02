import dns from 'node:dns/promises';
import net from 'node:net';
import http from 'node:http';
import https from 'node:https';
import { createGunzip, createInflate, createBrotliDecompress } from 'node:zlib';
import { HttpError } from './util.js';

export const UA = 'Mozilla/5.0 (compatible; NetSpace-CheckAI/1.0; +https://checkai.netspace.vn)';

/** Địa chỉ nội bộ/đặc biệt không được phép truy cập (chống SSRF). */
export function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || (a === 192 && b === 2) || (a === 198 && b === 51) || (a === 203 && b === 0) || a >= 224;
  }
  if (net.isIPv6(ip)) {
    // Fail closed: allow only global-unicast 2000::/3, excluding special-use ranges.
    // This also rejects every representation of IPv4-mapped/compatible addresses.
    const x = new URL('http://[' + ip.split('%')[0] + ']/').hostname.slice(1,-1);
    const first = parseInt(x.split(':')[0],16);
    return !(first >= 0x2000 && first <= 0x3fff)
      || first === 0x2002 || first === 0x3fff
      || /^2001:(?:[0-9a-f]{0,2}|1[0-9a-f]{2}):/i.test(x)
      || x.startsWith('2001:db8:');
  }
  return true;
}
// Chỉ dùng khi chạy thử cục bộ; trên Vercel (VERCEL=1) luôn chặn địa chỉ nội bộ.
const allowPrivate = () => process.env.SCAN_ALLOW_PRIVATE === '1' && process.env.VERCEL !== '1';

async function resolveHost(hostname, deadline) {
  const h = hostname.replace(/^\[|\]$/g, '');
  const family = net.isIP(h);
  let timer;
  const addrs = family ? [{address:h,family}] : await Promise.race([
    dns.lookup(h,{all:true}).catch(()=>[]),
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(new HttpError(408,'scan_timeout','Hết thời gian phân giải tên miền.')),Math.max(1,deadline-Date.now()));})
  ]).finally(()=>clearTimeout(timer));
  if (!addrs.length) throw new HttpError(400,'dns_failed', 'Không phân giải được tên miền '+hostname+'.');
  if (!allowPrivate() && addrs.some(a=>isPrivateIp(a.address))) throw new HttpError(400,'blocked_host','Địa chỉ này không được phép quét.');
  return addrs;
}
export async function assertPublicHost(hostname) {
  await resolveHost(hostname,Date.now()+10000);
}

// Native HTTP transport pins the validated address without changing HTTP Host,
// TLS SNI or certificate verification. No pooled socket or second DNS lookup.
function pinnedRequest(u, addresses, signal, headers) {
  return new Promise((resolve,reject)=>{
    const transport=u.protocol==='https:'?https:http;
    const chosen=addresses.find(a=>a.family===4)||addresses[0];
    const req=transport.request(u,{agent:false,signal,headers,autoSelectFamily:false,
      lookup(_host,options,callback){
        if(options.all)callback(null,[chosen]);
        else callback(null,chosen.address,chosen.family);
      }},resolve);
    req.on('error',reject);
    req.end();
  });
}

export function normalizeTarget(input) {
  let s = String(input || '').trim();
  if (!s) throw new HttpError(400, 'bad_url', 'Nhập địa chỉ website.');
  if (/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^https?:\/\//i.test(s) && !/^[^:/]+:\d+/.test(s)) throw new HttpError(400, 'bad_url', 'Chỉ hỗ trợ http/https.');
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  let u;
  try { u = new URL(s); } catch { throw new HttpError(400, 'bad_url', 'Địa chỉ website không hợp lệ.'); }
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) throw new HttpError(400, 'bad_url', 'Chỉ hỗ trợ http/https.');
  if (u.port && !['80', '443'].includes(u.port) && !allowPrivate()) throw new HttpError(400, 'bad_url', 'Chỉ hỗ trợ cổng 80/443.');
  u.hash = '';
  return u;
}

/** fetch an toàn: kiểm tra từng bước chuyển hướng, giới hạn thời gian và dung lượng. Không ném lỗi HTTP; trả {status,...}. */
export async function safeFetch(url, { timeoutMs = 10000, maxBytes = 2_000_000, maxRedirects = 5, deadline = Date.now() + timeoutMs, userAgent = UA, accept = 'text/html,application/xhtml+xml,*/*;q=0.8' } = {}) {
  let u = normalizeTarget(url);
  const started = Date.now();
  for (let i = 0; i <= maxRedirects; i++) {
    if (Date.now() >= deadline) return { ok:false,status:0,error:'timeout',url:u.href,ms:Date.now()-started };
    let addresses;
    try { addresses=await resolveHost(u.hostname,deadline); }
    catch(e){if(e.code==='scan_timeout'||Date.now()>=deadline)return {ok:false,status:0,error:'timeout',url:u.href,ms:Date.now()-started};throw e;}
    const signal=AbortSignal.timeout(Math.max(1,Math.min(timeoutMs,deadline-Date.now())));
    let response;
    try {
      response=await pinnedRequest(u,addresses,signal,{'User-Agent':userAgent,Accept:accept,'Accept-Language':'vi,en;q=0.8','Accept-Encoding':'identity'});
      const status=response.statusCode;
      const headers=new Headers();
      for(const [name,value] of Object.entries(response.headers)){if(value!==undefined)headers.set(name,Array.isArray(value)?value.join(', '):value);}
      if([301,302,303,307,308].includes(status)&&headers.get('location')){
        response.destroy();
        u=normalizeTarget(new URL(headers.get('location'),u).href);
        continue;
      }
      let stream=response;
      const enc=(headers.get('content-encoding')||'identity').toLowerCase().trim();
      const decompress=({gzip:createGunzip,deflate:createInflate,br:createBrotliDecompress})[enc];
      if(enc!=='identity'){
        if(!decompress)throw new Error('unsupported content encoding');
        stream=decompress();
        response.on('error',e=>stream.destroy(e));
        response.pipe(stream);
      }
      const abort=()=>{response.destroy();if(stream!==response)stream.destroy(new Error('scan timeout'));};
      signal.addEventListener('abort',abort,{once:true});
      let text='',bytes=0,truncated=false;
      const dec=new TextDecoder('utf-8');
      try{
        if(signal.aborted)abort();
        for await(const chunk of stream){
          const remain=maxBytes-bytes;
          if(chunk.length>remain){text+=dec.decode(chunk.subarray(0,Math.max(0,remain)),{stream:true});bytes+=Math.max(0,remain);truncated=true;break;}
          bytes+=chunk.length;text+=dec.decode(chunk,{stream:true});
        }
        text+=dec.decode();
      } finally {
        signal.removeEventListener('abort',abort);
        response.destroy();if(stream!==response)stream.destroy();
      }
      return {ok:status>=200&&status<300,status,url:u.href,headers,text,bytes,truncated,ms:Date.now()-started,redirects:i};
    }catch(e){
      response?.destroy();
      // Invalid redirect targets retain the public URL-validation error.
      if(e instanceof HttpError)throw e;
      return {ok:false,status:0,error:signal.aborted?'timeout':'network',url:u.href,ms:Date.now()-started};
    }
  }
  return {ok:false,status:0,error:'too_many_redirects',url:u.href,ms:Date.now()-started};
}
