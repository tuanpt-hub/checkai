// Summarize all three independent Lighthouse trials; never hide low scores.
import fs from 'node:fs';
const root=process.argv[2]||'/tmp/performance';
for(const page of ['home','kiem-tra']){
 const results=[1,2,3].map(trial=>{
  const r=JSON.parse(fs.readFileSync(root+'/trial-'+trial+'/'+page+'.json','utf8'));
  const category=r.categories.performance;
  if(!Number.isFinite(category.score))throw Error('Missing Lighthouse score: '+page);
  const score=Math.round(category.score*100);
  const audits=category.auditRefs.filter(a=>a.weight>0).map(a=>{
   const m=r.audits[a.id];
   return {id:a.id,score:m?.score??null,numericValue:m?.numericValue??null,unit:m?.numericUnit??null,weight:a.weight};
  });
  const opportunities=Object.values(r.audits).filter(a=>a.details?.type==='opportunity'&&a.details.overallSavingsMs>0).map(a=>({id:a.id,savingsMs:a.details.overallSavingsMs})).sort((a,b)=>b.savingsMs-a.savingsMs).slice(0,10);
  // Lighthouse varies by version; preserve available node/selector attribution rather than guessing the cause.
  const shiftAudit=r.audits['layout-shifts']||r.audits['cls-culprits-insight'];
  const shiftItems=(shiftAudit?.details?.items||[]).slice(0,10).map(x=>({selector:x.node?.selector??x.node?.snippet??x.selector??null,score:x.score??x.layoutShiftScore??null}));
  const result={page,trial,score,target:90,targetMet:score>=90,audits,opportunities,layoutShiftSources:shiftItems};
  console.log(JSON.stringify(result));
  return result;
 });
 const scores=results.map(r=>r.score).sort((a,b)=>a-b);
 console.log(JSON.stringify({page,median:scores[1],min:scores[0],max:scores[2],scores,target:90,targetMet:scores[1]>=90,allTrialsMet:scores[0]>=90}));
}
