'use strict';
// Misura locale sintetica, non esperimento con modelli.
const { performance }=require('node:perf_hooks');
const { evaluate }=require('../../factory/evaluate-malformed.cjs');
const { summarize }=require('./metrics.cjs');
function run() {
 const rows=[]; for(let i=0;i<10;i++){ const start=performance.now(), result=evaluate(); rows.push({caseId:'synthetic-'+i,outcome:result.intentRejected===result.cases && result.dagRejected===result.cases?'accepted':'rejected',cost:null,ms:performance.now()-start,temperature:i===0?'cold':'warm'}); }
 return { kind:'synthetic-local-validator', source:'tests/fixtures/factory/evaluation/malformed.json', runs:rows, summary:summarize(rows), provider:{direct:'unavailable',hybrid:'unavailable'}, limitations:['No provider, token, human review or functional solution measurements','No equivalent baseline observed','No hidden oracles or train/evaluation separation demonstrated'] };
}
if(require.main===module)console.log(JSON.stringify(run(),null,2));
module.exports={run};
