'use strict';
// Piano come DAG di task: schema v1, derivazione dal manifest ICM, vincoli per Z3 e controllo indipendente del testimone.
// Funzioni pure: nessuna lettura dal disco e nessun processo. L'avvio di Z3 sta in planner.cjs.
const { digestOf } = require('./config.cjs');

const PLAN_VERSION = 1;
const ID = /^[\w.-]{1,80}$/;
const PROFILE = /^[\w:.-]{1,80}$/;
const MAX_SLOT = 1_000_000;
const MAX_COST = 1_000_000_000;

const named = pattern => value => typeof value === 'string' && pattern.test(value);
const integer = (min, max) => value => Number.isSafeInteger(value) && value >= min && value <= max;
const listOf = (valid, min) => value => Array.isArray(value) && value.length >= min && value.every(valid) && new Set(value).size === value.length;
const required = valid => ({ valid, required: true });
const optional = valid => ({ valid, required: false });
const PLAN_FIELDS = {
  schemaVersion: required(value => value === PLAN_VERSION),
  planId: required(named(ID)),
  horizon: optional(integer(1, MAX_SLOT)),
  maxCost: optional(integer(0, MAX_COST)),
  tasks: required(value => Array.isArray(value) && value.length > 0),
};
const TASK_FIELDS = {
  taskId: required(named(ID)),
  dependsOn: required(listOf(named(ID), 0)),
  duration: required(integer(1, MAX_SLOT)),
  deadline: optional(integer(1, MAX_SLOT)),
  worktreeId: required(named(ID)),
  access: required(value => ['read', 'write'].includes(value)),
  allowedProfiles: required(listOf(named(PROFILE), 1)),
  reservation: optional(named(ID)),
  stage: optional(named(ID)),
};
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const invalid = (field, taskId) => ({ ok: false, code: 'FV_PLAN_INVALID', field, ...(taskId === undefined ? {} : { taskId }) });

// Primo campo sconosciuto, mancante o con un valore non ammesso; undefined se l'oggetto rispetta lo schema.
function wrongField(value, fields) {
  if (!plain(value)) return '';
  const unknown = Object.keys(value).find(name => !Object.hasOwn(fields, name));
  if (unknown !== undefined) return unknown;
  return Object.keys(fields).find(name => (Object.hasOwn(value, name) ? !fields[name].valid(value[name]) : fields[name].required));
}
// Toglie a ogni giro i task con le dipendenze soddisfatte: quelli che restano stanno in un ciclo o ne dipendono.
function cyclic(tasks) {
  let left = tasks;
  const done = new Set();
  for (;;) {
    const ready = left.filter(task => task.dependsOn.every(id => done.has(id)));
    if (!ready.length) return left;
    ready.forEach(task => done.add(task.taskId));
    left = left.filter(task => !done.has(task.taskId));
  }
}
function wrongGraph(tasks) {
  const ids = tasks.map(task => task.taskId);
  const twice = ids.find((id, index) => ids.indexOf(id) !== index);
  if (twice !== undefined) return invalid('taskId', twice);
  const orphan = tasks.find(task => task.dependsOn.some(id => !ids.includes(id))) ?? cyclic(tasks)[0];
  return orphan ? invalid('dependsOn', orphan.taskId) : null;
}
function validatePlan(value, { maxTasks }) {
  const field = wrongField(value, PLAN_FIELDS);
  if (field !== undefined) return invalid(field);
  if (value.tasks.length > maxTasks) return invalid('tasks');
  for (const task of value.tasks) {
    const wrong = wrongField(task, TASK_FIELDS);
    if (wrong !== undefined) return invalid(wrong, plain(task) ? task.taskId : undefined);
  }
  return wrongGraph(value.tasks) ?? { ok: true, plan: value };
}

// Applica il contratto ICM dopo la validazione del DAG e prima del solver.
function indexStages(plan, manifest) {
  const stages = new Map(manifest.stages.map(stage => [stage.id, stage]));
  const byStage = new Map();
  for (const task of plan.tasks) {
    if (task.stage === undefined) return invalid('auxiliaryTask', task.taskId);
    if (!stages.has(task.stage)) return invalid('unknownStage', task.taskId);
    if (byStage.has(task.stage)) return invalid('duplicateStage', task.taskId);
    byStage.set(task.stage, task);
  }
  for (const stage of manifest.stages) if (!byStage.has(stage.id)) return invalid('missingStage', stage.id);
  const byTask = new Map(plan.tasks.map(task => [task.taskId, task]));
  const ancestors = task => {
    const found = new Set(), pending = [...task.dependsOn];
    while (pending.length) {
      const id = pending.pop();
      if (found.has(id)) continue;
      found.add(id);
      pending.push(...byTask.get(id).dependsOn);
    }
    return found;
  };
  for (const stage of manifest.stages) {
    const task = byStage.get(stage.id), reachable = ancestors(task);
    for (const dependency of stage.dependsOn) {
      const prerequisite = byStage.get(dependency);
      if (!prerequisite || !reachable.has(prerequisite.taskId)) return invalid('manifestDependency', task.taskId);
    }
  }
  return { ok: true, byStage };
}

// Senza un piano dichiarato ogni fase del manifest è un task che scrive nel worktree principale.
function derivePlan(manifest, profilesByStage = {}) {
  return {
    schemaVersion: PLAN_VERSION, planId: manifest.runId,
    tasks: manifest.stages.map(stage => ({
      taskId: stage.id, dependsOn: stage.dependsOn, duration: 1, worktreeId: 'main', access: 'write',
      allowedProfiles: stage.profile ? [stage.profile] : [...(profilesByStage[stage.id] ?? [])], stage: stage.id,
    })),
  };
}

// Costi e budget residuo vengono dall'host. Se l'host dichiara i costi, un profilo che non vi compare non è utilizzabile.
function choicesOf(task, { costs }) {
  const all = task.allowedProfiles.map(profile => ({ profile, cost: costs ? costs[profile] : 0 }));
  return all.filter(choice => choice.cost !== undefined);
}
const horizonOf = plan => plan.horizon ?? plan.tasks.reduce((sum, task) => sum + task.duration, 0);
function costLimit(plan, { budget }) {
  const limits = [plan.maxCost, budget].filter(value => value !== undefined);
  return limits.length ? Math.min(...limits) : null;
}

const apart = (i, j, tasks) => `(or (<= (+ s${i} ${tasks[i].duration}) s${j}) (<= (+ s${j} ${tasks[j].duration}) s${i}))`;
const writers = (a, b) => a.access === 'write' && b.access === 'write' && a.worktreeId === b.worktreeId;
const shared = (a, b) => a.reservation !== undefined && a.reservation === b.reservation;
const EXCLUSIONS = [
  { kind: 'EXCL_WT', clash: writers, why: a => `scrivono entrambi nel worktree ${a.worktreeId}` },
  { kind: 'EXCL_RES', clash: shared, why: a => `usano entrambi la risorsa ${a.reservation}` },
];
const pairsOf = tasks => tasks.flatMap((_, i) => tasks.slice(i + 1).map((_task, k) => [i, i + 1 + k]));

function timeRules(plan) {
  const horizon = horizonOf(plan), index = new Map(plan.tasks.map((task, i) => [task.taskId, i]));
  return plan.tasks.flatMap((task, i) => [
    { kind: 'START', tasks: [task.taskId], why: 'inizio non negativo', smt: `(>= s${i} 0)` },
    { kind: 'HORIZON', tasks: [task.taskId], why: `fine entro l'orizzonte ${horizon}`, smt: `(<= (+ s${i} ${task.duration}) ${horizon})` },
    ...(task.deadline === undefined ? [] :
      [{ kind: 'DEADLINE', tasks: [task.taskId], why: `fine entro la scadenza ${task.deadline}`, smt: `(<= (+ s${i} ${task.duration}) ${task.deadline})` }]),
    ...task.dependsOn.map(id => ({ kind: 'DEP', tasks: [id, task.taskId], why: `${task.taskId} parte dopo la fine di ${id}`,
      smt: `(<= (+ s${index.get(id)} ${plan.tasks[index.get(id)].duration}) s${i})` })),
  ]);
}
function exclusionRules({ tasks }) {
  return EXCLUSIONS.flatMap(({ kind, clash, why }) => pairsOf(tasks).filter(([i, j]) => clash(tasks[i], tasks[j]))
    .map(([i, j]) => ({ kind, tasks: [tasks[i].taskId, tasks[j].taskId], why: why(tasks[i]), smt: apart(i, j, tasks) })));
}
// Il profilo scelto è un indice in allowedProfiles: i nomi non entrano mai nel testo per Z3.
function profileRules(plan, host) {
  return plan.tasks.map((task, i) => {
    const options = choicesOf(task, host).map(({ profile, cost }) => `(and (= p${i} ${task.allowedProfiles.indexOf(profile)}) (= k${i} ${cost}))`);
    return { kind: 'PROFILE', tasks: [task.taskId], why: 'un profilo fra ' + task.allowedProfiles.join(', '), smt: `(or false ${options.join(' ')})` };
  });
}
function budgetRules(plan, host) {
  const limit = costLimit(plan, host);
  if (limit === null) return [];
  return [{ kind: 'BUDGET', tasks: plan.tasks.map(task => task.taskId), why: `costo totale entro ${limit}`,
    smt: `(<= (+ 0 ${plan.tasks.map((_, i) => 'k' + i).join(' ')}) ${limit})` }];
}

const HEADER = ['(set-option :produce-models true)', '(set-option :produce-unsat-cores true)', '(set-option :smt.core.minimize true)', '(set-logic QF_LIA)'];
// Il testo contiene solo numeri e nomi generati qui: s, p e k per i task, cN per i vincoli.
function compilePlan(plan, host = {}) {
  const rules = [...timeRules(plan), ...exclusionRules(plan), ...profileRules(plan, host), ...budgetRules(plan, host)];
  const vars = plan.tasks.flatMap((_, i) => [`s${i}`, `p${i}`, `k${i}`]);
  const text = [
    ...HEADER, ...vars.map(name => `(declare-const ${name} Int)`),
    ...rules.map((rule, i) => `(assert (! ${rule.smt} :named c${i}))`),
    '(check-sat)', `(get-value (${vars.filter(name => name[0] !== 'k').join(' ')}))`, '(get-unsat-core)', '',
  ].join('\n');
  const names = Object.fromEntries(rules.map(({ kind, tasks, why }, i) => [`c${i}`, { kind, tasks, why }]));
  return { text, names, digest: digestOf({ plan, host, text }) };
}
// Dai valori di Z3 (s0, p0, ...) al testimone per task.
function witnessOf(plan, values) {
  return Object.fromEntries(plan.tasks.map((task, i) => [task.taskId, { start: values[`s${i}`], profile: task.allowedProfiles[values[`p${i}`]] }]));
}

// ---- controllo del testimone: ricalcola tutto dal piano, senza usare i vincoli compilati ----
const overlap = (a, b) => a.start < b.end && b.start < a.end;
function slotsOf(plan, witness) {
  return plan.tasks.map(task => {
    const { start, profile } = witness[task.taskId] ?? {};
    return { task, start, profile, end: start + task.duration };
  });
}
function timeProblem({ task, start, end }, horizon) {
  if (!Number.isSafeInteger(start) || start < 0) return 'inizio non valido';
  if (end > horizon) return "fine oltre l'orizzonte";
  return task.deadline !== undefined && end > task.deadline ? 'fine oltre la scadenza' : null;
}
const usableProfile = (task, profile, { costs }) => task.allowedProfiles.includes(profile) && (!costs || Object.hasOwn(costs, profile));
function slotProblem(slot, horizon, host, ends) {
  const { task, start, profile } = slot, name = task.taskId, late = timeProblem(slot, horizon);
  if (late) return `${name}: ${late}`;
  if (!usableProfile(task, profile, host)) return `${name}: profilo non ammesso`;
  const early = task.dependsOn.find(id => ends.get(id) > start);
  return early === undefined ? null : `${name}: parte prima della fine di ${early}`;
}
function clashProblem(slots, position) {
  const a = slots[position];
  const b = slots.slice(position + 1).find(other => overlap(a, other) && EXCLUSIONS.some(({ clash }) => clash(a.task, other.task)));
  return b ? `${a.task.taskId} e ${b.task.taskId}: sovrapposti sulla stessa risorsa` : null;
}
function costProblem(plan, host, slots) {
  const limit = costLimit(plan, host);
  if (limit === null || !host.costs) return null;
  const total = slots.reduce((sum, slot) => sum + host.costs[slot.profile], 0);
  return total > limit ? `costo ${total} oltre il limite ${limit}` : null;
}
function validateWitness(plan, witness, host = {}) {
  const slots = slotsOf(plan, witness), horizon = horizonOf(plan);
  const ends = new Map(slots.map(slot => [slot.task.taskId, slot.end]));
  const problems = [...slots.map(slot => slotProblem(slot, horizon, host, ends)), ...slots.map((_, i) => clashProblem(slots, i))].filter(Boolean);
  if (problems.length) return { ok: false, problems };
  const cost = costProblem(plan, host, slots);
  return cost ? { ok: false, problems: [cost] } : { ok: true, problems: [] };
}
module.exports = { validatePlan, indexStages, derivePlan, compilePlan, witnessOf, validateWitness };

// Interseca soltanto le scelte dichiarate con manifest e catalogo autorizzato.
function constrainProfiles(plan, manifest, authorizedProfiles) {
  const stages = new Map(manifest.stages.map(stage => [stage.id, stage]));
  const tasks = [];
  for (const task of plan.tasks) {
    const stage = stages.get(task.stage);
    const authorized = new Set(Array.isArray(authorizedProfiles) ? authorizedProfiles : (authorizedProfiles[task.stage] ?? []));
    const choices = task.allowedProfiles.filter(name => authorized.has(name) && (!stage?.profile || stage.profile === name));
    if (!choices.length) return { ok: false, code: 'FV_PROFILE_EMPTY', stageId: task.stage, taskId: task.taskId };
    tasks.push({ ...task, dependsOn: [...task.dependsOn], allowedProfiles: choices });
  }
  return { ok: true, plan: { ...plan, tasks } };
}
module.exports.constrainProfiles = constrainProfiles;
