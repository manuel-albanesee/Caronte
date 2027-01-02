'use strict';
// Offline scripted benchmark; the evaluator contract remains separate from proposals.
const {performance}=require('node:perf_hooks');
const {locateZ3}=require('../../../.claude/routing/formal/z3.cjs');
const T=require('./typed-contract.cjs');
const cases=require('./corpus/evaluation.json').cases;
function providedCandidate(){return {kind:'and',items:[{kind:'active'},{kind:'compare',op:'le',left:['consumed','quota','reserved'],right:['limit']}]};}
function run(z3=locateZ3()){
 return cases.map(c=>{
  let candidate=null;
  if(c.mode==='provided')candidate=providedCandidate();
  else if(c.mode==='auto')candidate=T.scriptedCandidate();
  const start=performance.now();
  const result=T.verify({requirement:c.requirement,contract:T.CONTRACT,candidate,z3});
  return {caseId:c.id,mode:c.mode,proposalSource:c.mode==='provided'?'scripted-provided-ast':'scripted-auto',...result,elapsedMs:performance.now()-start};
 });
}
if(require.main===module)console.log(JSON.stringify({kind:'offline-typed-scripted',rows:run(),limitations:['Fixed evaluator contract for one exact requirement; no natural-language formalization.','Both proposal paths are scripted; no provider, tokens, cost or independent-oracle isolation is claimed.','Equivalence concerns Boolean active and unbounded nonnegative integer quantities, not JavaScript runtime semantics.']},null,2));
module.exports={run};
