'use strict';
const { validatePlan } = require('../formal/plan.cjs');
const { digestOf } = require('../formal/config.cjs');
const ID = /^[\w.-]{1,80}$/;
const ROLES = new Set(['generation', 'proof', 'adversarial', 'acceptance']);
// Il compilatore conserva gli ID; i contenuti dei prompt non entrano nella mappa.
function compileObligations({ planId, obligations, revision, maxTasks }) {
  if (!ID.test(planId) || !Number.isSafeInteger(revision) || revision < 0 || !Array.isArray(obligations) || !obligations.length) throw Error('Input obblighi non valido.');
  const keys = ['requirementId', 'propertyId', 'obligationId', 'stageId', 'taskId'];
  const sorted = obligations.map(item => {
    if (!item || keys.some(k => typeof item[k] !== 'string' || !ID.test(item[k])) || !ROLES.has(item.role) || !Array.isArray(item.dependsOn) || item.dependsOn.some(x => typeof x !== 'string' || !ID.test(x))) throw Error('Obbligo non valido.');
    return { ...Object.fromEntries(keys.map(k => [k, item[k]])), role: item.role, dependsOn: [...item.dependsOn].sort(), profile: item.profile };
  }).sort((a, b) => a.taskId.localeCompare(b.taskId, 'en'));
  for (const key of ['taskId', 'stageId', 'obligationId']) if (new Set(sorted.map(item => item[key])).size !== sorted.length) throw Error('Identità duplicata: ' + key);
  const plan = { schemaVersion: 1, planId, tasks: sorted.map(item => ({ taskId: item.taskId, stage: item.stageId, dependsOn: item.dependsOn, duration: 1, worktreeId: 'main', access: item.role === 'generation' ? 'write' : 'read', allowedProfiles: [item.profile] })) };
  const checked = validatePlan(plan, { maxTasks });
  if (!checked.ok) throw Object.assign(Error('Piano non valido: ' + checked.field), { code: checked.code });
  const mapping = sorted.map(({ requirementId, propertyId, obligationId, stageId, taskId, role }) => ({ requirementId, propertyId, obligationId, stageId, taskId, role }));
  return { plan, mapping, contractRevision: revision, digest: digestOf({ plan, mapping, revision }) };
}
// La compilazione verificata non considera dimostrate le foglie: collega soltanto
// le obbligazioni al piano dopo aver controllato ciascuna regola di composizione.
function compileVerified(input, solver = {}) {
  const { verifyRefinement } = require('./refine.cjs');
  const rules = input.rules;
  if (!Array.isArray(rules) || !rules.length) throw Object.assign(Error('Regole mancanti'), { code: 'FV_COVERAGE' });
  const compiled = compileObligations(input);
  const obligations = new Map(input.obligations.map(item => [item.obligationId, item]));
  const parents = new Map();
  for (const rule of rules) {
    if (!rule || !['guard', 'transition', 'persistence', 'verification'].includes(rule.kind) || typeof rule.parentId !== 'string' || parents.has(rule.parentId) || !Array.isArray(rule.requiredIds)) throw Object.assign(Error('Regola non valida'), { code: 'FV_COVERAGE' });
    parents.set(rule.parentId, rule);
  }
  const visit = (id, visiting, done) => {
    if (visiting.has(id)) throw Object.assign(Error('Ciclo di giustificazione'), { code: 'FV_COVERAGE' });
    if (done.has(id)) return;
    const rule = parents.get(id); if (!rule) return;
    visiting.add(id);
    for (const child of rule.requiredIds) {
      if (!parents.has(child) && !obligations.has(child)) throw Object.assign(Error('Obbligo senza produttore'), { code: 'FV_COVERAGE' });
      visit(child, visiting, done);
    }
    visiting.delete(id); done.add(id);
  };
  const done = new Set(); for (const id of parents.keys()) visit(id, new Set(), done);
  for (const property of new Set(input.obligations.map(x => x.propertyId))) {
    const roles = input.obligations.filter(x => x.propertyId === property).map(x => x.role);
    if (!roles.includes('generation') || !roles.some(role => role === 'proof' || role === 'acceptance')) throw Object.assign(Error('Proprietà senza produttore o verificatore'), { code: 'FV_COVERAGE' });
  }
  for (const rule of rules) {
    const result = verifyRefinement(rule, solver);
    if (!result.ok) throw Object.assign(Error('Raffinamento non dimostrato'), { code: result.code });
  }
  return { ...compiled, refinementDigest: digestOf(rules), digest: digestOf({ plan: compiled.plan, mapping: compiled.mapping, revision: input.revision, rules }) };
}
module.exports = { compileObligations, compileVerified };
