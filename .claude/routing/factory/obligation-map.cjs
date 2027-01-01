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

// F02.01 descriptors and explicit data dependencies are inputs; task roles and
// proof dependencies are mapped outside the DAG. No execution is attested.
function compileRefinement(input, solver = {}) {
  const { verifyDecomposition } = require('./refine.cjs');
  const fail = (message, code = 'FV_COVERAGE') => { throw Object.assign(Error(message), { code }); };
  if (!Array.isArray(input.properties) || !input.properties.length || !Array.isArray(input.rules) || !Array.isArray(input.obligations) || !Number.isSafeInteger(input.maxTasks) || input.maxTasks < 1) fail('Contratto incompleto');
  for (const key of ['taskId', 'stageId', 'obligationId']) {
    if (new Set(input.obligations.map(o => o?.[key])).size !== input.obligations.length) fail('Identità duplicata: ' + key);
  }
  const properties = new Set(input.properties.map(p => p.id));
  const byProperty = new Map();
  for (const o of input.obligations) {
    if (!o || !properties.has(o.propertyId) || !ROLES.has(o.role) || o.dependsOn !== undefined || (o.role !== 'generation' && o.dataDependencies !== undefined)) fail('Obbligo non associato a una proprietà');
    const roles = byProperty.get(o.propertyId) || new Map();
    if (roles.has(o.role)) fail('Ruolo duplicato');
    roles.set(o.role, o); byProperty.set(o.propertyId, roles);
  }
  for (const id of properties) {
    const roles = byProperty.get(id);
    if (!roles || [...ROLES].some(role => !roles.has(role))) fail('Proprietà senza tutti i ruoli richiesti');
  }
  const assignments = [...properties].flatMap(id => [
    { propertyId: id, role: 'producer', taskId: byProperty.get(id).get('generation').taskId },
    { propertyId: id, role: 'verifier', taskId: byProperty.get(id).get('proof').taskId },
  ]);
  const checked = verifyDecomposition({ properties: input.properties, rules: input.rules, assignments }, solver);
  if (!checked.ok) fail('Decomposizione non valida', checked.code);
  const edges = new Map(input.obligations.map(o => [o.taskId, new Set()]));
  for (const [id, roles] of byProperty) {
    const gen = roles.get('generation'), proof = roles.get('proof'), adv = roles.get('adversarial'), accept = roles.get('acceptance');
    if (!Array.isArray(gen.dataDependencies) || new Set(gen.dataDependencies).size !== gen.dataDependencies.length) fail('Dipendenze dati non valide');
    for (const dep of gen.dataDependencies) {
      if (!byProperty.has(dep)) fail('Dipendenza dati mancante');
      edges.get(gen.taskId).add(byProperty.get(dep).get('generation').taskId);
    }
    edges.get(proof.taskId).add(gen.taskId);
    edges.get(adv.taskId).add(proof.taskId);
    edges.get(accept.taskId).add(proof.taskId);
    edges.get(accept.taskId).add(adv.taskId);
    const rule = input.rules.find(r => r.parentId === id);
    if (rule) for (const child of rule.children) edges.get(proof.taskId).add(byProperty.get(child.propertyId).get('proof').taskId);
  }
  const obligations = input.obligations.map(o => ({ ...o, dependsOn: [...edges.get(o.taskId)].sort() }));
  const compiled = compileObligations({ ...input, obligations });
  const rules = input.rules.map(r => ({ ...r, children: [...r.children].sort((a, b) => a.propertyId.localeCompare(b.propertyId, 'en')), requiredIds: [...r.requiredIds].sort() })).sort((a, b) => a.parentId.localeCompare(b.parentId, 'en'));
  const contractDigest = digestOf({ properties: [...input.properties].sort((a, b) => a.id.localeCompare(b.id, 'en')), rules });
  return { ...compiled, contractDigest, digest: digestOf({ compilation: compiled.digest, contractDigest }) };
}

// Local, read-only planning: no publication, grant, execution or attestation.
function solveRefinement(compiled, { manifest, authorizedProfiles, host = {}, timeoutMs = 10000, z3, scheduleRevision = 0 }) {
  const { constrainProfiles, indexStages } = require('../formal/plan.cjs');
  const { solvePlan } = require('../formal/planner.cjs');
  const { makeSchedule } = require('../formal/schedule.cjs');
  const indexed = indexStages(compiled.plan, manifest);
  if (!indexed.ok) return indexed;
  const constrained = constrainProfiles(compiled.plan, manifest, authorizedProfiles);
  if (!constrained.ok) return constrained;
  const result = solvePlan(constrained.plan, host, { timeoutMs, ...(z3 ? { z3 } : {}) });
  if (result.code !== 'FV_PLAN_SAT') return result;
  const solution = makeSchedule({ runId: compiled.plan.planId, revision: scheduleRevision, declaredPlan: compiled.plan,
    effectivePlan: constrained.plan, manifest, policy: { contractRevision: compiled.contractRevision, compilationDigest: compiled.digest },
    hostConstraints: host, witness: result.witness, solverId: result.solver, checkerVersion: '1', maxTasks: compiled.plan.tasks.length });
  return { ...result, solution };
}
module.exports.compileRefinement = compileRefinement;
module.exports.solveRefinement = solveRefinement;

// Local reference freshness check only. Trusted callers must supply the current
// compilation and a previously verified solution; this does not authenticate it.
function checkRefinementSolution(compiled, solution) {
  try {
    if (!compiled || !solution || !solution.schedule ||
        solution.digest !== digestOf(solution.schedule) ||
        solution.schedule.declaredPlanDigest !== digestOf(compiled.plan) ||
        solution.schedule.policyDigest !== digestOf({ contractRevision: compiled.contractRevision, compilationDigest: compiled.digest })) {
      return { ok: false, code: 'FV_SOLUTION_STALE' };
    }
    return { ok: true };
  } catch {
    return { ok: false, code: 'FV_SOLUTION_STALE' };
  }
}
module.exports.checkRefinementSolution = checkRefinementSolution;
