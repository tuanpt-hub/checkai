import assert from 'node:assert/strict';
import { readJson, cookie, route } from '../api/_lib/util.js';
for(const body of [{a:'123456'}, '{"a":"123456"}', Buffer.from('{"a":"123456"}')]){
  await assert.rejects(readJson({body},5),e=>e.status===413);
}
assert.deepEqual(await readJson({body:{a:1}},64),{a:1});
const prior={VERCEL:process.env.VERCEL,COOKIE_INSECURE:process.env.COOKIE_INSECURE};
try{
  process.env.VERCEL='1';process.env.COOKIE_INSECURE='1';
  assert.match(cookie('test','value'),/; Secure/);
  delete process.env.VERCEL;
  assert.doesNotMatch(cookie('test','value'),/; Secure/);
}finally{for(const [k,v] of Object.entries(prior)){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
const logs=[],original=console.error;
try{
  console.error=(...args)=>logs.push(args.join(' '));
  const res={setHeader(){},end(){}};
  await route(async()=>{throw new Error('private upstream token')})({method:'GET',url:'/api/hc?op=report&t=secret-token'},res);
  assert.equal(res.statusCode,500);
  assert.ok(!logs.join(' ').includes('secret-token'));
  assert.ok(!logs.join(' ').includes('private upstream token'));
}finally{console.error=original;}
console.log('Security boundaries passed.');
