// Summarize lab Lighthouse JSON; retain measured audit details, not just a score.
import fs from 'node:fs';
const root=process.argv[2]||'/tmp/performance';
for(const page of ['home','kiem-tra']){
 const r=JSON.parse(fs.readFileSync(root+'/'+page+'.json','utf8'));
 const category=r.categories.performance;
 const score=Math.round(category.score*100);
 const audits=category.auditRefs.filter(a=>a.weight>0).map(a=>{
  const m=r.audits[a.id];
  return {id:a.id,score:m?.score??null,numericValue:m?.numericValue??null,unit:m?.numericUnit??null,weight:a.weight};
 });
 const opportunities=Object.values(r.audits).filter(a=>a.details?.type==='opportunity'&&a.details.overallSavingsMs>0).map(a=>({id:a.id,savingsMs:a.details.overallSavingsMs})).sort((a,b)=>b.savingsMs-a.savingsMs).slice(0,10);
 console.log(JSON.stringify({page,score,target:90,targetMet:score>=90,audits,opportunities}));
}
