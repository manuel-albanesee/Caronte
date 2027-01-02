'use strict';
// Offline evaluation boundary: structured requirements are supplied independently.
// This does not infer requirements from prose or authorize production effects.
const { parseIntent } = require('../../.claude/routing/factory/intent-schema.cjs');
const { compile } = require('../../.claude/routing/factory/compile.cjs');
const { validatePlan, indexStages } = require('../../.claude/routing/formal/plan.cjs');
const { solvePlan } = require('../../.claude/routing/formal/planner.cjs');
const icm = require('../../.claude/routing/icm.cjs');
const same = (a,b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
function checkRequirements(requirements, result) {
  const exact = (obj, allowed) => obj && typeof obj === 'object' && !Array.isArray(obj) && Object.keys(obj).every(k => allowed.includes(k));
  if (!exact(requirements,['stages','projectOutputs','tests']) || !Array.isArray(requirements.stages) || !requirements.stages.length || !Array.isArray(requirements.projectOutputs) || requirements.projectOutputs.some(x => typeof x !== 'string') || !Array.isArray(requirements.tests)) throw Error('invalid requirements');
  const stageMap = new Map(result.manifest.stages.map(s => [s.id,s])), tasks = new Map(result.plan.tasks.map(t => [t.stage,t]));
  if (stageMap.size !== requirements.stages.length || tasks.size !== requirements.stages.length || result.plan.tasks.length !== tasks.size) throw Error('intent stage mismatch');
  for (const wanted of requirements.stages) {
    if (!exact(wanted,['id','access','dependsOn','worktreeId','reservation']) || typeof wanted.id !== 'string' || !['read','write'].includes(wanted.access) || !Array.isArray(wanted.dependsOn) || wanted.dependsOn.some(x => typeof x !== 'string') || typeof wanted.worktreeId !== 'string' || (wanted.reservation !== undefined && typeof wanted.reservation !== 'string')) throw Error('invalid stage requirement');
    const stage = stageMap.get(wanted.id), task = tasks.get(wanted.id);
    if (!stage || !task || task.access !== wanted.access || task.worktreeId !== wanted.worktreeId || task.reservation !== wanted.reservation || !same(task.dependsOn,wanted.dependsOn) || !same(stage.dependsOn,wanted.dependsOn)) throw Error('intent stage mismatch: ' + wanted.id);
  }
  const outputs = result.manifest.stages.flatMap(s => s.outputs).filter(x => !x.startsWith('.icm/'));
  if (!same(outputs,requirements.projectOutputs)) throw Error('intent output mismatch');
  for (const test of requirements.tests) {
    if (!exact(test,['stage','file']) || typeof test.stage !== 'string' || typeof test.file !== 'string') throw Error('invalid test requirement');
    const verify = stageMap.get(test.stage)?.verify;
    if (!verify || verify.command !== 'node' || JSON.stringify(verify.args) !== JSON.stringify(['--test',test.file])) throw Error('intent test mismatch');
  }
  return true;
}
function verify(root, goal, result) {
  icm.validateManifest(root,result.manifest);
  if (result.manifest.objective !== goal.objective) throw Error('intent objective mismatch');
  const expectedInput = result.snapshots ? result.snapshots.findIndex(x => x.file === goal.file) : -1;
  if (result.snapshots && expectedInput < 0) throw Error('intent input mismatch');
  const input = result.snapshots ? result.base + '/inputs/' + expectedInput + '.snapshot' : goal.file;
  if (result.manifest.stages.some(stage => !stage.inputs.includes(input))) throw Error('intent input mismatch');
  const v=validatePlan(result.plan,{maxTasks:32}); if (!v.ok) throw Error('invalid plan: '+v.field);
  const idx=indexStages(result.plan,result.manifest); if(!idx.ok) throw Error('invalid mapping: '+idx.field);
  const solved=solvePlan(result.plan,{}, {timeoutMs:10000}); if(solved.code!=='FV_PLAN_SAT') throw Error('solver: '+solved.code);
  checkRequirements(goal.requirements,result);
  return solved;
}
function compileChecked(root, goal) {
  const intent={recipe:goal.recipe,version:1,files:[goal.file],expected:goal.objective,verify:goal.verify,...(goal.output ? {outputs:[goal.output]} : {})};
  const result=compile(root,parseIntent(JSON.stringify(intent)));
  verify(root,goal,result); return result;
}
// Simple deterministic constructive control. It consumes structured requirements;
// it is an oracle-informed baseline, not an independently generated model answer.
function direct(goal) {
  const stages=goal.requirements.stages.map((s,i)=>({id:s.id,contract:`.icm/${goal.id}/${s.id}/CONTEXT.md`,inputs:[goal.file],outputs:s.id==='implementation' && goal.output ? [goal.output] : [`.icm/${goal.id}/${s.id}/output.md`],dependsOn:s.dependsOn,profile:s.access==='read'?'ricerca-haiku':'implementazione-sonnet',class:s.access==='read'?'ricerca':'sviluppo',verify:{command:'node',args:['--test',goal.verify]}}));
  const tasks=goal.requirements.stages.map(s=>({taskId:s.id,stage:s.id,dependsOn:s.dependsOn,duration:1,worktreeId:s.worktreeId,access:s.access,allowedProfiles:[s.access==='read'?'ricerca-haiku':'implementazione-sonnet'],...(s.reservation ? {reservation:s.reservation} : {})}));
  return {manifest:{version:1,runId:goal.id,objective:goal.objective,stages},plan:{schemaVersion:1,planId:goal.id,tasks}};
}
function evaluate(root,goal,arm) {
  const row={caseId:goal.id,arm,budget:goal.budget,attempts:1,firstValid:false,functionalPass:false,providerTokens:null,providerCost:null,providerTimeMs:null};
  try {
    const intent={recipe:goal.recipe,version:1,files:[goal.file],expected:goal.objective,verify:goal.verify,...(goal.output ? {outputs:[goal.output]} : {})};
    const result=arm==='direct'?direct(goal):compile(root,parseIntent(JSON.stringify(intent)));
    icm.validateManifest(root,result.manifest);
    const checked=validatePlan(result.plan,{maxTasks:32}); if(!checked.ok) throw Error('invalid plan: '+checked.field);
    const indexed=indexStages(result.plan,result.manifest); if(!indexed.ok) throw Error('invalid mapping: '+indexed.field);
    const solved=solvePlan(result.plan,{}, {timeoutMs:10000}); if(solved.code!=='FV_PLAN_SAT') throw Error('solver: '+solved.code);
    row.firstValid=true; row.plan=result.plan; row.manifest=result.manifest; row.witness=solved.witness;
    try { verify(root,goal,result); row.functionalPass=true; row.outcome='pass'; }
    catch(e) { row.outcome=e.message; }
  } catch(e) { row.outcome=e.message; }
  return row;
}
function run(root,corpus) {
 const rows=corpus.cases.flatMap(goal=>['direct','compiled'].map(arm=>evaluate(root,goal,arm)));
 const totals=Object.fromEntries(['direct','compiled'].map(arm=>{const r=rows.filter(x=>x.arm===arm);return [arm,{cases:r.length,attempts:r.reduce((n,x)=>n+x.attempts,0),functionalPassed:r.filter(x=>x.functionalPass).length}];}));
 return {mode:'offline-oracle-informed-controls',providerMetrics:'unavailable',rows,totals};
}
module.exports={checkRequirements,verify,compileChecked,direct,evaluate,run};
