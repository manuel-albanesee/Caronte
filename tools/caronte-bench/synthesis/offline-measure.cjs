'use strict';
// Offline scripted comparison; no model, provider or hidden-oracle claim.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process'),{performance}=require('node:perf_hooks');
const B=require('./paired.cjs'),{locateZ3}=require('../../../.claude/routing/formal/z3.cjs');
const {summarizeResources,bootstrapByFamily}=require('./metrics.cjs');
const dev=require('./corpus/development.json').cases, cases=require('./corpus/evaluation.json').cases;
const target={op:'le',left:['consumed','quota','reserved'],right:['limit']};
B.validateSplit(dev,cases);
const z3=locateZ3();if(!z3.file||z3.code)throw Error('Z3 indisponibile o alterato');
function outcomeFor(outcome){
 if(outcome==='solver-equivalent')return 'accepted';
 if(outcome==='counterexample-exists')return 'rejected';
 if(outcome==='timeout')return 'timeout';
 if(outcome==='unsupported-contract')return 'unsupported-contract';
 return 'inconclusive';
}
function trial(c,arm,cold){
 const cpu0=cold?{user:0,system:0}:process.cpuUsage(), start=performance.now();let solverCpu=null;
 // A deterministic boundary check precedes the same solver call in the filtered arm.
 if(arm==='filtered' && !([0,10,11].map(q=>q<=10).join()==='true,true,false'))throw Error('Prefiltro errato');
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bench-cpu-'));
 const measure=(cmd,args,opts)=>{const r=spawnSync('/bin/bash',['-c','TIMEFORMAT="BENCH_CPU %U %S"; time "$@"','bench',cmd,...args],opts);const m=/BENCH_CPU ([0-9.]+) ([0-9.]+)/.exec(r.stderr||'');if(m)solverCpu=(Number(m[1])+Number(m[2]))*1000;return r;};
 let row;try{row=B.local(c,B.localProposal(c),{specification:target},z3,measure);}finally{fs.rmSync(tmp,{recursive:true,force:true});}
 const cpu=process.cpuUsage(cpu0);const nodeCpu=(cpu.user+cpu.system)/1000;
 return {caseId:c.id,family:c.family,mode:c.mode,arm,temperature:cold?'cold':'warm',outcome:outcomeFor(row.outcome),proofStatus:row.proofStatus,ms:performance.now()-start,cpuMs:solverCpu===null?null:nodeCpu+solverCpu,solverCpuMs:solverCpu,inputTokens:null,outputTokens:null,cacheReadTokens:null,cacheWriteTokens:null,providerCost:null,totalCost:null};
}
function main(){
 if(process.argv[2]==='--cold'){const c=cases.find(x=>x.id===process.argv[3]);if(!c||!['baseline','filtered'].includes(process.argv[4]))throw Error('bad case');process.stdout.write(JSON.stringify(trial(c,process.argv[4],true)));return;}
 const rows=[], warmups=[], arms=['baseline','filtered'];
 for(let rep=-3;rep<30;rep++)for(const c of cases)for(const temperature of ['cold','warm'])for(const arm of (rep%2===0?arms:[...arms].reverse())){
  let row;if(temperature==='cold'){const start=performance.now(),p=spawnSync(process.execPath,[__filename,'--cold',c.id,arm],{encoding:'utf8',timeout:15000});if(p.status!==0)throw Error(p.stderr||String(p.error));row=JSON.parse(p.stdout);row.ms=performance.now()-start;}else row=trial(c,arm,false);
  row.rep=rep; (rep<0?warmups:rows).push(row);
 }
 const summary={};for(const c of cases)for(const arm of arms)summary[c.id+':'+arm]=summarizeResources(rows.filter(r=>r.caseId===c.id&&r.arm===arm));
 const pairs=[];for(const c of cases)for(const temperature of ['cold','warm'])for(let rep=0;rep<30;rep++) {const find=arm=>rows.find(r=>r.caseId===c.id&&r.temperature===temperature&&r.rep===rep&&r.arm===arm);pairs.push({family:c.family,caseId:`${c.id}:${temperature}:${rep}`,left:find('baseline').ms,right:find('filtered').ms});}
 const report={kind:'offline-scripted-no-provider',z3:{version:z3.version,sha256:z3.sha256},warmups,rows,summary,bootstrap:bootstrapByFamily(pairs,20261223,1000), limitations:['One evaluation family, two modes and one repeated requirement; repeated trials are not independent problem instances.','Cold means fresh Node process, not cleared operating-system caches; warm uses the benchmark process. Z3 is a new process each call.','CPU approximates Node plus solver using bash time with millisecond rounding per child; cold includes Node startup, warm excludes startup; wall includes tool overhead.','Both paths are scripted local checks, not direct or hybrid LLM generation. No provider, token, human review or dollar cost is measured.','Oracle is evaluator fixture; no isolation from same-user code, no natural-language or JavaScript refinement proof.']};
 process.stdout.write(JSON.stringify(report,null,2)+'\n');
}
if(require.main===module)main();module.exports={trial};
