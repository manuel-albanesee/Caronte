'use strict';
// Offline fixture harness: no provider calls, credentials, or production admission.
const fs = require('node:fs');
const { parseIntent } = require('../../.claude/routing/factory/intent-schema.cjs');
const { compile } = require('../../.claude/routing/factory/compile.cjs');
const { validatePlan, constrainProfiles } = require('../../.claude/routing/formal/plan.cjs');
const { solvePlan } = require('../../.claude/routing/formal/planner.cjs');
const task = () => ({ taskId:'analysis', stage:'analysis', dependsOn:[], duration:1, worktreeId:'main', access:'read', allowedProfiles:['ricerca-haiku'] });
const plan = () => ({ schemaVersion:1, planId:'offline-direct', tasks:[task()] });
function fixtureAdapter(c, arm, attempt) {
  // Responses are scripted, not sampled from a model. Both arms share the same metadata.
  const common = { objective:c.objective, model:c.model, budget:c.budget };
  if (arm === 'direct') return { ...common, output:JSON.stringify(plan()) };
  if (arm === 'compiled') return { ...common, output:JSON.stringify({ recipe:'analysis', version:1, files:[c.file], expected:c.objective, verify:c.verify }) };
  throw Error('unknown arm');
}
function evaluate(root, c, arm, adapter = fixtureAdapter) {
  let first = false, attempts = 0, functional = false, last = 'not_run';
  for (let i = 0; i < 2; i++) {
    attempts++;
    const response = adapter(c, arm, i);
    if (response.objective !== c.objective || response.model !== c.model || response.budget !== c.budget) throw Error('unpaired adapter metadata');
    try {
      let p;
      if (arm === 'compiled') p = compile(root, parseIntent(response.output)).plan;
      else { p = JSON.parse(response.output); if (!validatePlan(p, {maxTasks:32}).ok) throw Error('invalid plan'); }
      if (i === 0) first = true;
      const checked = validatePlan(p, {maxTasks:32});
      if (!checked.ok) throw Error('invalid plan');
      const solved = solvePlan(p, {}, {timeoutMs:10000});
      if (solved.code !== 'FV_PLAN_SAT') throw Error(solved.code);
      // Mechanical functional oracle only: one read-only analysis task, correct profile.
      functional = p.tasks.length === 1 && p.tasks[0].access === 'read' && p.tasks[0].stage === 'analysis' && p.tasks[0].allowedProfiles.includes('ricerca-haiku');
      last = functional ? 'pass' : 'functional_fail';
      break;
    } catch (e) { last = e.message; }
  }
  return { caseId:c.id, arm, firstValid:first, attempts, retries:attempts-1, functionalPass:functional, outcome:last, providerTokens:null, providerTimeMs:null };
}
function run(root, corpus, adapter) {
  const rows = corpus.cases.flatMap(c => ['direct','compiled'].map(arm => evaluate(root, c, arm, adapter)));
  const totals = Object.fromEntries(['direct','compiled'].map(arm => { const r = rows.filter(x => x.arm === arm); return [arm, { cases:r.length, firstValid:r.filter(x => x.firstValid).length, retries:r.reduce((n,x) => n+x.retries,0), attempts:r.reduce((n,x) => n+x.attempts,0), functionalPassed:r.filter(x => x.functionalPass).length }]; }));
  return { mode:'offline-scripted', providerMetrics:'unavailable', rows, totals };
}
if (require.main === module) { const root = process.argv[2]; if (!root) throw Error('fixture root required'); console.log(JSON.stringify(run(root, JSON.parse(fs.readFileSync(require.resolve('./corpus/evaluation.json')))), null, 2)); }
module.exports = { fixtureAdapter, evaluate, run, task, plan };
