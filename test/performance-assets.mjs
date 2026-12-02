import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gzipSync } from 'node:zlib';
// Budgets are compressed source bytes, not measured network transfer.
const groups={
 landing:{files:['site/home.html','site/home.css','site/home.js','site/site.js','design-system.css'],limit:100*1024},
 healthCheck:{files:['site/kiem-tra.html','site/site.css','site/site.js','design-system.css'],limit:65*1024},
 report:{files:['site/report.html','site/site.css','site/site.js','design-system.css'],limit:65*1024},
 operations:{files:['hc-operations.html','design-system.css'],limit:20*1024}
};
for(const [name,{files,limit}] of Object.entries(groups)){
 const assets=files.map(path=>({path,gzipBytes:gzipSync(fs.readFileSync(new URL('../public/'+path,import.meta.url))).length}));
 const total=assets.reduce((s,x)=>s+x.gzipBytes,0);
 console.log(JSON.stringify({name,total,limit,assets}));
 assert.ok(total<=limit,name+' exceeds compressed source budget');
}
