'use strict';
// One fixed requirement, repeated offline; Node CPU excludes the Z3 child process.
const {spawnSync}=require('node:child_process');
const {performance}=require('node:perf_hooks');
const {locateZ3}=require('../../../.claude/routing/formal/z3.cjs');
const T=require('./typed-contract.cjs');
const cases=require('./corpus/evaluation.json').cases;
function candidateFor(mode){
 if(mode==='provided')return {kind:'and',items:[{kind:'active'},{kind:'compare',op:'le',left:['consumed','quota','reserved'],right:['limit']}]};
 if(mode==='auto')return T.scriptedCandidate();
 throw Error('unsupported mode');
}
function trial(c,variant,temperature,z3){
 if(!['correct','strict-mutant'].includes(variant)||!['cold','warm'].includes(temperature))throw Error('invalid trial');
 const before=temperature==='cold'?{user:0,system:0}:process.cpuUsage();
 const start=performance.now(),candidate=candidateFor(c.mode);
 if(variant==='strict-mutant')candidate.items[1].op='lt';
 const result=T.verify({requirement:c.requirement,contract:T.CONTRACT,candidate,z3});
 const cpu=process.cpuUsage(before);
 return {caseId:c.id,mode:c.mode,variant,temperature,expected:variant==='correct'?'equivalent':'counterexample',status:result.status,solver:result.solver||null,wallMs:performance.now()-start,nodeCpuMs:(cpu.user+cpu.system)/1000,solverCpuMs:null,inputTokens:null,outputTokens:null,cacheReadTokens:null,cacheWriteTokens:null,providerCost:null,totalCost:null};
}
function summarize(rows){
 const positives=rows.filter(r=>r.variant==='correct'),negatives=rows.filter(r=>r.variant==='strict-mutant');
 return {acceptance:{numerator:positives.filter(r=>r.status==='equivalent').length,denominator:positives.length},falsePositive:{numerator:negatives.filter(r=>r.status==='equivalent').length,denominator:negatives.length},negativeDetected:{numerator:negatives.filter(r=>r.status==='counterexample').length,denominator:negatives.length},inconclusive:rows.filter(r=>!['equivalent','counterexample'].includes(r.status)).length};
}
function run(repetitions=5){
 if(!Number.isSafeInteger(repetitions)||repetitions<1||repetitions>100)throw Error('invalid repetitions');
 const z3=locateZ3();if(!z3.file||z3.code)throw Error('Z3 indisponibile o alterato');
 const rows=[];
 for(let rep=0;rep<repetitions;rep++)for(const c of cases)for(const temperature of ['cold','warm'])for(const variant of ['correct','strict-mutant']){
  let row;
  if(temperature==='cold'){
   const start=performance.now(),child=spawnSync(process.execPath,[__filename,'--child',c.id,variant],{encoding:'utf8',timeout:15000});
   if(child.error||child.signal||child.status!==0)throw Error('cold worker failed: '+(child.stderr||String(child.error)));
   row=JSON.parse(child.stdout);row.wallMs=performance.now()-start;
  }else row=trial(c,variant,temperature,z3);
  rows.push({...row,rep});
 }
 return {kind:'typed-offline-repeated',requirementSha256:T.REQUIREMENT_SHA256,z3:{version:z3.version,sha256:z3.sha256},repetitions,rows,summary:summarize(rows),limitations:['One requirement and one strict-boundary mutant; repeated trials are not independent scenarios.','Provided and auto proposals are both scripted; no provider is called.','Wall time includes solver; Node CPU excludes solver CPU. Cold uses fresh Node and includes startup; warm reuses Node; OS caches are not cleared.','No claim about natural-language formalization, JavaScript runtime semantics, model quality or effectiveness.']};
}
if(require.main===module){
 if(process.argv[2]==='--child'){
  const c=cases.find(x=>x.id===process.argv[3]),z3=locateZ3();
  if(!c||!z3.file||z3.code)throw Error('invalid case or Z3 unavailable');
  process.stdout.write(JSON.stringify(trial(c,process.argv[4],'cold',z3)));
 }else console.log(JSON.stringify(run(),null,2));
}
module.exports={trial,summarize,run};
