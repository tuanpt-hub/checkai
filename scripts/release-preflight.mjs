// Offline configuration checks. No network requests and no credential values in output.
import { pathToFileURL } from 'node:url';
export function preflight(env,target){
 const errors=[],warnings=[];
 const requireKey=k=>{if(!String(env[k]||'').trim())errors.push(k+': missing');};
 if(!['staging','production'].includes(target))errors.push('target: expected staging or production');
 for(const k of ['SUPABASE_URL','SUPABASE_PUBLISHABLE_KEY','SUPABASE_SECRET_KEY','SITE_URL','APP_URL','TURNSTILE_SITE_KEY','TURNSTILE_SECRET_KEY','MAIL_FROM','ADMIN_EMAILS'])requireKey(k);
 const hosts={};
 for(const k of ['SUPABASE_URL','SITE_URL','APP_URL']){
  try{const u=new URL(env[k]);if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.pathname!=='/')throw Error();hosts[k]=u.hostname.toLowerCase();}
  catch{errors.push(k+': expected HTTPS origin');}
 }
 if(target==='staging'&&['SITE_URL','APP_URL'].some(k=>['brand.ai.vn','app.brand.ai.vn'].includes(hosts[k])))errors.push('staging: production host configured');
 // Require an independently supplied production database origin in staging, so
 // a production database cannot pass preflight merely with a preview hostname.
 if(target==='staging'){
  try{
   const prod=new URL(env.PRODUCTION_SUPABASE_URL);
   if(prod.protocol!=='https:'||prod.username||prod.password||prod.pathname!=='/'||prod.search||prod.hash)throw Error();
   if(hosts.SUPABASE_URL===prod.hostname.toLowerCase())errors.push('staging: production database host configured');
  }catch{errors.push('PRODUCTION_SUPABASE_URL: expected production HTTPS origin for isolation comparison');}
 }
 if(target==='production'&&(hosts.SITE_URL!=='brand.ai.vn'||hosts.APP_URL!=='app.brand.ai.vn'))errors.push('production: unexpected public hosts');
 if(env.SCAN_ALLOW_PRIVATE==='1'||env.COOKIE_INSECURE==='1')errors.push('unsafe development settings enabled');
 if(!env.RESEND_API_KEY&&!env.BREVO_API_KEY)errors.push('mail provider: missing');
 if(!env.AI_GATEWAY_API_KEY&&!env.ANTHROPIC_API_KEY&&!env.OPENAI_API_KEY&&!env.GEMINI_API_KEY)errors.push('AI provider: missing');
 for(const k of ['HC_BACKGROUND_ENABLED','HC_ADMISSION_PAUSED'])if(!['0','1'].includes(env[k]))errors.push(k+': expected explicit 0 or 1');
 for(const k of ['HC_DAILY_LIMIT','HC_DOMAIN_COOLDOWN_DAYS','HC_REPORT_DAYS'])if(!/^\d+$/.test(env[k]||'')||!Number.isSafeInteger(Number(env[k]))||Number(env[k])<1)errors.push(k+': expected positive integer');
 if(env.HC_BACKGROUND_ENABLED==='1')warnings.push('Background activation requires separate approval and verified scheduler configuration');
 if(env.HC_ADMISSION_PAUSED==='1')warnings.push('New Health Check admissions are paused');
 warnings.push('Verify separate database, actual schema, Vault and scheduler, provider permissions, CI and restore evidence manually');
 return {target,ok:errors.length===0,errors,warnings};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const target=process.argv.find(a=>a.startsWith('--target='))?.slice(9);
 const result=preflight(process.env,target);
 console.log(JSON.stringify(result,null,2));
 if(!result.ok)process.exitCode=1;
}
