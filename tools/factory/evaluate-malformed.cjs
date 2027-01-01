'use strict';
// Confronto locale di validatori, non misura generazione o provider.
const corpus = require('../../tests/fixtures/factory/evaluation/malformed.json');
const { parseIntent } = require('../../.claude/routing/factory/intent-schema.cjs');
const { validatePlan } = require('../../.claude/routing/formal/plan.cjs');
function planFor(kind) {
 const task = { taskId:'a', dependsOn:[], duration:1, worktreeId:'main', access:'write', allowedProfiles:['x'] };
 if (kind === 'unknown') task.extra = 1;
 if (kind === 'missingTaskId') delete task.taskId;
 if (kind === 'badProfile') task.allowedProfiles = ['?'];
 if (kind === 'badResource') task.reservation = ['x', 'y'];
 if (kind === 'cycle') task.dependsOn = ['a'];
 return { schemaVersion:1, planId:'p', tasks:[task] };
}
function evaluate() {
 const rows = corpus.map(c => { let intentRejected = false; try { parseIntent(JSON.stringify(c.intent)); } catch { intentRejected = true; }
  return { id:c.id, intentRejected, dagRejected:!validatePlan(planFor(c.planMutation), { maxTasks:32 }).ok }; });
 return { cases:rows.length, intentRejected:rows.filter(r=>r.intentRejected).length, dagRejected:rows.filter(r=>r.dagRejected).length, rows, limitations:'Validation only; no model, token, retry or functional task measurements.' };
}
if (require.main === module) console.log(JSON.stringify(evaluate(), null, 2));
module.exports = { evaluate };
