import assert from 'node:assert/strict';
import http from 'node:http';
import {gunzipSync} from 'node:zlib';
import {startServer} from '../scripts/dev.js';
const server=await startServer(0);
const raw=(path,encoding,method='GET')=>new Promise((resolve,reject)=>{
 const req=http.request({host:'127.0.0.1',port:server.address().port,path,method,headers:{'accept-encoding':encoding}},res=>{
  const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks)}));res.on('error',reject);
 });req.on('error',reject);req.end();
});
try{
 for(const path of ['/site/home.html','/site/kiem-tra.html','/site/site.css','/design-system.css']){
  const plain=await raw(path,'identity'),z=await raw(path,'gzip');
  assert.equal(z.status,200);assert.equal(z.headers['content-encoding'],'gzip');
  assert.match(z.headers.vary,/Accept-Encoding/i);
  assert.deepEqual(gunzipSync(z.body),plain.body);
  assert.ok(z.body.length<plain.body.length);
  const refused=await raw(path,'gzip;q=0, *;q=1');
  assert.equal(refused.headers['content-encoding'],undefined);assert.deepEqual(refused.body,plain.body);
  assert.equal((await raw(path,'gzip','HEAD')).body.length,0);
 }
 const image=await raw('/site/assets/logo-white.webp','gzip');
 assert.equal(image.status,200);assert.equal(image.headers['content-encoding'],undefined);
 console.log('Static compression negotiation and byte integrity passed.');
}finally{server.closeAllConnections();server.close();}
