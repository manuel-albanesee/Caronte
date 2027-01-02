'use strict';
// Focused recheck: arithmetic-only proposals must fail before any solver call.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const B=require('./paired.cjs');const development=require('./corpus/development.json').cases,evaluation=require('./corpus/evaluation.json').cases;
const target={op:'le',left:['consumed','quota','reserved'],right:['limit']};
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'active-oracle-'));
try {const file=path.join(dir,'oracle.json');fs.writeFileSync(file,JSON.stringify(Object.fromEntries(evaluation.map(c=>[c.id,{specification:target}]))));const result=B.run({development,evaluation,oracleFile:file});if(result.rows.filter(x=>x.arm==='local').some(x=>x.outcome!=='unsupported-contract'||x.solverCalls!==0))throw Error('contratto incompleto accettato');console.log(JSON.stringify(result,null,2));}finally{fs.rmSync(dir,{recursive:true,force:true});}
