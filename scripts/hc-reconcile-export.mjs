// Offline only. Input must be a private, normalized, operator-reviewed JSON export.
// Usage: node scripts/hc-reconcile-export.mjs /path/to/private-normalized.json
import { readFileSync, statSync } from 'node:fs';
import { reconcileGenerationExport } from '../api/_lib/hc-cost-evidence.js';
const path=process.argv[2];
try{
 if(!path||process.argv.length!==3||statSync(path).size>16*1024*1024)throw Error('invalid input');
 const input=JSON.parse(readFileSync(path,'utf8'));
 const result=reconcileGenerationExport(input);
 // Deliberately never print generation IDs, source rows, secrets or customer data.
 console.log(JSON.stringify(result,null,2));
 if(result.state!=='matched_export')process.exitCode=2;
}catch{console.error('Unable to read normalized reconciliation input. No rows were sent or modified.');process.exitCode=1;}
