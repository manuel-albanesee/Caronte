'use strict';
// Planner con Z3 obbligatorio: ogni fase ICM parte solo da un piano eseguibile, con il testimone ricontrollato.
// Z3 mancante, alterato, scaduto o senza risposta non ammette mai il piano: in enforce blocca, in observe avvisa.
const fs = require('node:fs');
const path = require('node:path');
const { parseStrictJson, canonicalize, digestOf, loadPolicy } = require('./config.cjs');
const { validatePlan, indexStages, derivePlan, constrainProfiles, compilePlan, witnessOf, validateWitness } = require('./plan.cjs');
const { quotaFor } = require('./budget.cjs');
const { locateZ3, runZ3 } = require('./z3.cjs');
const { writeAtomic, stateDir } = require('../state.cjs');
const { compose } = require('./contracts.cjs');
const audit = require('./audit.cjs');

const SAT = 'FV_PLAN_SAT';

// ---- risposta di Z3 ----
const PROCESS_ERRORS = { ETIMEDOUT: 'FV_Z3_TIMEOUT', ENOBUFS: 'FV_Z3_OUTPUT' };
function processProblem({ error, signal, status }) {
  if (error) return PROCESS_ERRORS[error.code] ?? 'FV_Z3_CRASH';
  // Z3 esce con 1 anche quando risponde: dopo sat manca il core, dopo unsat manca il modello.
  return signal || status > 1 ? 'FV_Z3_CRASH' : null;
}
const valuesIn = text => Object.fromEntries([...text.matchAll(/\(([sp]\d+) (\d+)\)/g)].map(match => [match[1], Number(match[2])]));
function readSat(body, plan) {
  const values = valuesIn(body);
  const complete = plan.tasks.every((_, i) => Object.hasOwn(values, 's' + i) && Object.hasOwn(values, 'p' + i));
  return complete ? { code: SAT, witness: witnessOf(plan, values) } : { code: 'FV_Z3_OUTPUT' };
}
function readUnsat(body, names) {
  const core = /^\((c\d+(?: c\d+)*)\)\s*$/m.exec(body)?.[1].split(' ') ?? [];
  const known = core.length > 0 && core.every(name => Object.hasOwn(names, name));
  return known ? { code: 'FV_PLAN_UNSAT', core: core.map(name => names[name]) } : { code: 'FV_Z3_OUTPUT' };
}
const ANSWERS = {
  sat: (body, plan) => readSat(body, plan),
  unsat: (body, plan, names) => readUnsat(body, names),
  unknown: () => ({ code: 'FV_Z3_UNKNOWN' }),
  timeout: () => ({ code: 'FV_Z3_TIMEOUT' }),
};
function readAnswer(result, plan, names) {
  const problem = processProblem(result);
  if (problem) return { code: problem };
  const [first, ...rest] = String(result.stdout).split(/\r?\n/);
  return Object.hasOwn(ANSWERS, first) ? ANSWERS[first](rest.join('\n'), plan, names) : { code: 'FV_Z3_OUTPUT' };
}
// Il sì di Z3 vale solo se il testimone supera anche il validatore indipendente.
function solvePlan(plan, host, { timeoutMs, z3 = locateZ3(), spawn }) {
  const { text, names, digest } = compilePlan(plan, host);
  if (z3.code) return { code: z3.code, digest };
  const base = { digest, solver: { version: z3.version, sha256: z3.sha256 } };
  const answer = readAnswer(runZ3(z3.file, text, timeoutMs, spawn), plan, names);
  if (answer.code !== SAT) return { ...answer, ...base };
  const { ok, problems } = validateWitness(plan, answer.witness, host);
  return ok ? { ...answer, ...base } : { code: 'FV_Z3_WITNESS', problems, ...base };
}

// ---- piano di un run ICM ----
function readPlan(run, filePath, profiles = {}) {
  const name = run.data.formalPlan;
  if (name === undefined) return { ok: true, declared: false, value: derivePlan(run.data, profiles) };
  try {
    const parsed = parseStrictJson(fs.readFileSync(filePath(run.root, name, true), 'utf8'));
    return parsed.ok ? { ok: true, declared: true, value: parsed.value } : { ok: false, field: parsed.path };
  } catch { return { ok: false, field: 'formalPlan' }; }
}
// Una richiesta di consegna non può ampliare l'accesso del task dichiarato.
function assertTaskAccess(run, stageId, profile, write, filePath, solution) {
  if (!run?.data?.formalPlan) {
    if (!write && solution && solution.schedule?.witness?.[stageId]?.profile !== profile) throw Object.assign(Error('Profilo diverso dalla soluzione della fase.'), { code: 'FV_PROFILE_DENIED' });
    return;
  }
  const source = readPlan(run, filePath);
  if (!source.ok) throw Object.assign(Error('Piano formale non leggibile.'), { code: 'FV_PLAN_INVALID' });
  const checked = validatePlan(source.value, { maxTasks: 256 });
  if (!checked.ok) throw Object.assign(Error('Piano formale non valido.'), { code: 'FV_PLAN_INVALID' });
  const indexed = indexStages(checked.plan, run.data);
  if (!indexed.ok) throw Object.assign(Error('Fasi del piano non valide.'), { code: 'FV_PLAN_INVALID' });
  const task = indexed.byStage.get(stageId);
  if (!task) throw Object.assign(Error('Fase assente dal piano.'), { code: 'FV_PLAN_INVALID' });
  if (profile !== null && !task.allowedProfiles.includes(profile)) throw Object.assign(Error('Profilo non ammesso dal piano.'), { code: 'FV_PROFILE_DENIED' });
  if (!write && solution && solution.schedule?.witness?.[task.taskId]?.profile !== profile) throw Object.assign(Error('Profilo diverso dalla soluzione della fase.'), { code: 'FV_PROFILE_DENIED' });
  if (write && task.access !== 'write') throw Object.assign(Error('La fase formale è in sola lettura.'), { code: 'FV_PLAN_READ_ONLY' });
}
const assertWriteAccess = (run, stageId, filePath) => assertTaskAccess(run, stageId, null, true, filePath);
// Forecast dell’intero piano: non è il residuo del ledger di una sessione.
// La disponibilità alla singola richiesta è verificata dal registro sotto il suo lock.
function hostOf(plan, config) {
  const cost = quotaFor(config, 'delega'), profiles = new Set(plan.tasks.flatMap(task => task.allowedProfiles));
  return {
    costs: Object.fromEntries([...profiles].map(profile => [profile, cost])),
    ...(config.budgetMode === 'reserve' ? { budget: config.budgetLimitTokens } : {}),
  };
}
// La fase deve stare nel piano, con il suo profilo, e i task da cui dipende devono avere una ricevuta ICM valida.
function dispatchProblem(run, id, plan, passed) {
  const task = plan.tasks.find(item => item.stage === id);
  if (!task) return { code: 'FV_PLAN_INVALID', field: 'stage', taskId: id };
  const { profile } = run.data.stages.find(stage => stage.id === id);
  if (profile !== undefined && !task.allowedProfiles.includes(profile)) return { code: 'FV_PLAN_INVALID', field: 'allowedProfiles', taskId: task.taskId };
  const stages = new Map(plan.tasks.map(item => [item.taskId, item.stage]));
  const stale = task.dependsOn.find(dependency => stages.get(dependency) === undefined || !passed(stages.get(dependency)));
  return stale === undefined ? null : { code: 'FV_DISPATCH_STALE', taskId: stale };
}

// ---- ripianificazione ----
const FROZEN = {
  task: plan => plan.tasks.map(task => task.taskId).sort(),
  dependsOn: plan => plan.tasks.map(task => [task.taskId, [...task.dependsOn].sort()]).sort(),
  access: plan => plan.tasks.map(task => [task.taskId, task.access]).sort(),
  worktreeId: plan => plan.tasks.map(task => [task.taskId, task.worktreeId]).sort(),
  stage: plan => plan.tasks.map(task => [task.taskId, task.stage ?? null]).sort(),
  reservation: plan => plan.tasks.map(task => [task.taskId, task.reservation ?? null]).sort(),
  allowedProfiles: plan => plan.tasks.map(task => [task.taskId, [...task.allowedProfiles].sort()]).sort(),
  deadline: plan => plan.tasks.map(task => [task.taskId, task.deadline ?? null]).sort(),
  maxCost: plan => plan.maxCost ?? null,
  horizon: plan => plan.horizon ?? null,
};
const frozenOf = plan => Object.fromEntries(Object.entries(FROZEN).map(([name, read]) => [name, digestOf(read(plan))]));
// Il primo piano visto fissa ciò che non può cambiare; ogni versione diversa consuma un tentativo.
function replan(previous, plan, maxReplans) {
  const digest = digestOf(plan), frozen = frozenOf(plan);
  if (!previous) return { record: { digest, frozen, replans: 0 } };
  if (previous.digest === digest) return { record: previous };
  const changed = Object.keys(FROZEN).find(name => previous.frozen[name] !== frozen[name]);
  if (changed) return { problem: { code: 'FV_PLAN_FROZEN', field: changed } };
  if (previous.replans >= maxReplans) return { problem: { code: 'FV_PLAN_REPLAN_LIMIT', limit: maxReplans } };
  return { record: { digest, frozen, replans: previous.replans + 1 } };
}
const stateFile = (run, name) => path.join(run.stateDir, name);
const readState = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (error) { if (error.code === 'ENOENT') return null; throw error; } };
// Scrive solo se il contenuto cambia: un controllo ripetuto non sporca il repository.
function saveState(file, value) {
  const text = canonicalize(value) + '\n';
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  writeAtomic(file, text, () => {});
}

// Piano valido: chiede a Z3 se è eseguibile con i limiti dell'host.
const solveWith = (plan, config, { z3, spawn }) => solvePlan(plan, hostOf(plan, config), { timeoutMs: config.solverTimeoutMs, z3, spawn });
function catalogOf(run) {
  const routing = require('../policy.cjs');
  const policy = routing.load(run.root);
  const agents = routing.listAgents(run.root, policy);
  const profiles = Object.fromEntries(run.data.stages.map(stage => [stage.id, routing.stageProfiles(run.root, policy, stage)]));
  return { profiles, version: digestOf({ policy, agents, profiles }) };
}
function prepare(run, config, filePath) {
  let catalog;
  try { catalog = catalogOf(run); } catch (error) {
    if (error.code === 'FV_PROFILE_CLASS_REQUIRED') return { code: error.code, stageId: error.stageId };
    return { code: 'FV_PROFILE_CATALOG' };
  }
  const source = readPlan(run, filePath, catalog.profiles);
  if (!source.ok) return { code: 'FV_PLAN_INVALID', field: source.field };
  if (!source.declared) {
    const empty = source.value.tasks.find(task => !task.allowedProfiles.length);
    if (empty) return { code: 'FV_PROFILE_EMPTY', stageId: empty.stage, taskId: empty.taskId };
  }
  const checked = validatePlan(source.value, { maxTasks: config.maxTasks });
  if (!checked.ok) return checked;
  const stages = indexStages(checked.plan, run.data);
  if (!stages.ok) return stages;
  const constrained = constrainProfiles(checked.plan, run.data, catalog.profiles);
  if (!constrained.ok) return constrained;
  return { plan: constrained.plan, declaredPlan: checked.plan, declared: source.declared, catalogVersion: catalog.version };
}
function judge(run, id, config, { filePath, passed, diagnostic = false, ...solver }) {
  const prepared = prepare(run, config, filePath);
  if (prepared.code) return prepared;
  const { plan, declaredPlan, declared, catalogVersion } = prepared;
  const problem = dispatchProblem(run, id, plan, passed);
  if (problem) return problem;
  if (diagnostic) return solveWith(plan, config, solver);
  const active = readState(stateFile(run, 'schedule-active.json'));
  const expectedRevision = active?.solution?.schedule?.revision ?? -1;
  const answer = solveWith(plan, config, solver);
  if (answer.code !== SAT) return { ...answer, catalogVersion };
  const { publishSchedule } = require('./schedule.cjs');
  try {
    const solution = publishSchedule(run.stateDir, {
      runId: run.data.runId, revision: expectedRevision + 1, declaredPlan, effectivePlan: plan,
      manifest: run.data, policy: { ...config, routingCatalogVersion: catalogVersion }, hostConstraints: hostOf(plan, config), witness: answer.witness,
      solverId: answer.solver, checkerVersion: '1', maxTasks: config.maxTasks,
    }, expectedRevision, { maxReplans: config.maxReplans });
    return { ...answer, witness: solution.schedule.witness, schedule: solution, catalogVersion };
  } catch (error) {
    if (error.code === 'FV_PLAN_FROZEN' || error.code === 'FV_PLAN_REPLAN_LIMIT') return error.code === 'FV_PLAN_FROZEN' ? { code: error.code, field: error.field } : { code: error.code, limit: error.limit };
    throw error;
  }
}

// Consultazione senza pubblicazione, grant, quota o ripianificazione.
function consultPlan(run, id, deps, { requireAuthority = false } = {}) {
  if (requireAuthority) {
    const unavailable = code => ({ stage: id, outcome: 'blocked', code, solutionRef: null });
    const file = path.join(run.stateDir, 'schedule-active.json');
    if (!fs.existsSync(file)) return unavailable('FV_SCHEDULE_AUTHORITY_UNAVAILABLE');
    try {
      return require('../state.cjs').withLock(path.join(run.stateDir, 'schedule.lock'), () => {
        const current = JSON.parse(fs.readFileSync(file, 'utf8'));
        const fresh = checkSchedulePremises(run, id, current);
        const tasks = current.input.effectivePlan.tasks;
        const task = tasks.find(item => item.stage === id);
        if (!task || tasks.filter(item => item.stage === id).length !== 1) return unavailable('FV_SCHEDULE_INVALID');
        const binding = { runId: current.solution.schedule.runId, revision: current.solution.schedule.revision, solutionDigest: current.solution.digest };
        const icm = require('../icm.cjs');
        const result = require('./dispatch.cjs').readiness(current.input, task.taskId, {
          passed: predecessor => { const dep = tasks.find(item => item.taskId === predecessor); return !!dep && icm.valid(fresh, dep.stage).ok; },
          released: predecessor => require('./dispatch-state.cjs').isReleased(require('../state.cjs').stateDir(run.root), binding, predecessor),
        });
        return { stage: id, outcome: result.code === 'FV_DISPATCH_READY' ? 'ready' : 'waiting', solutionRef: current.solution, ...result, semanticStages: (result.semantic || []).map(dep => tasks.find(item => item.taskId === dep)?.stage).filter(Boolean) };
      });
    } catch (error) { return unavailable(error.code === 'FV_BUSY' ? 'FV_BUSY' : 'FV_SCHEDULE_STALE'); }
  }
  const policy = deps.policy ?? loadPolicy({ root: run.root });
  if (policy.effective.mode === 'off') return { stage: id, outcome: 'off', code: null, solutionRef: null };
  const verdict = judge(run, id, policy.effective, { ...deps, diagnostic: true });
  return { stage: id, outcome: verdict.code === SAT ? 'feasible' : 'blocked', code: verdict.code, solutionRef: null };
}

const MESSAGES = {
  FV_PLAN_SAT: () => 'piano eseguibile',
  FV_PROFILE_EMPTY: ({ stageId }) => 'nessun profilo autorizzato per la fase ' + stageId,
  FV_PROFILE_CATALOG: () => 'catalogo routing non disponibile',
  FV_PROFILE_CLASS_REQUIRED: ({ stageId }) => 'classe di routing assente per la fase ' + stageId + ': impossibile autorizzare il profilo',
  FV_PLAN_INVALID: ({ field, taskId }) => 'piano non valido' + (taskId ? ' nel task ' + taskId : '') + (field ? ', campo ' + field : ''),
  FV_PLAN_UNSAT: ({ core }) => 'piano impossibile: ' + core.map(item => item.tasks.join(' e ') + ' (' + item.why + ')').join('; '),
  FV_PLAN_FROZEN: ({ field }) => 'la nuova versione del piano cambia ' + field + ', che resta fisso',
  FV_PLAN_REPLAN_LIMIT: ({ limit }) => 'piano cambiato più di ' + limit + ' volte',
  FV_DISPATCH_STALE: ({ taskId }) => 'il task ' + taskId + ' non ha una ricevuta ICM valida',
  FV_Z3_MISSING: () => 'Z3 non installato: esegui node tools/formal-tools/formal-tools.cjs install',
  FV_Z3_ALTERED: () => 'il programma Z3 non corrisponde all\'impronta registrata: reinstallalo',
  FV_Z3_TIMEOUT: () => 'Z3 non ha risposto in tempo (solverTimeoutMs)',
  FV_Z3_UNKNOWN: () => 'Z3 non ha deciso',
  FV_Z3_CRASH: () => 'Z3 si è interrotto',
  FV_Z3_OUTPUT: () => 'risposta di Z3 incompleta o non riconosciuta',
  FV_Z3_WITNESS: ({ problems }) => 'il piano proposto da Z3 non supera il controllo: ' + problems.join('; '),
};
const explain = verdict => verdict.code + ', ' + MESSAGES[verdict.code](verdict);

// Un piano non dimostrato lascia una riga nel registro di osservazione, anche quando il gate lascia passare.
function recordRefusal(run, { mode, config, policyDigest, reasonCode }, { final, divergence }) {
  try {
    const dir = path.join(path.dirname(stateDir(run.root)), 'caronte', 'formal', 'audit'), now = new Date();
    audit.emit(dir, audit.buildRecord('planner', { historical: 'allow', formal: 'deny', final, divergence, ruleId: 'R-PLAN-01', reasonCode }, { now, event: 'gate', mode, policyDigest }));
    audit.prune(dir, config.auditRetentionDays, now);
  } catch { /* osservare non deve fermare il lavoro */ }
}

// Controllo del gate ICM. Ritorna null con la modalità spenta; in enforce un piano non dimostrato è un errore.
function gateCheck(run, id, deps) {
  const policy = deps.policy ?? loadPolicy({ root: run.root }), { mode, ...config } = policy.effective;
  if (mode === 'off') return null;
  const verdict = judge(run, id, { ...config, mode }, deps);
  saveState(stateFile(run, 'plan-result.json'), { schemaVersion: 1, ...verdict });
  if (verdict.code === SAT) return { code: SAT, schedule: verdict.schedule };
  const decision = compose('allow', 'deny', mode);
  recordRefusal(run, { mode, config, policyDigest: policy.digest, reasonCode: verdict.code }, decision);
  if (decision.final === 'deny') throw Object.assign(Error(`ICM BLOCCATO ${id}: ${explain(verdict)}`), { code: verdict.code });
  return { code: verdict.code, warning: `Planner (osservazione): ${explain(verdict)}` };
}

// ---- caronte formal plan ----
// Controlla un plan.dag.json o un run.json senza toccare lo stato: nessun tentativo di ripianificazione consumato.
function inspect(root, name, { policy = loadPolicy({ root }), ...solver } = {}) {
  let parsed;
  try { parsed = parseStrictJson(fs.readFileSync(path.resolve(root, name), 'utf8'), { maxDepth: 8 }); } catch { return { code: 'FV_PLAN_INVALID', field: 'file' }; }
  if (!parsed.ok) return { code: 'FV_PLAN_INVALID', field: parsed.path };
  if (Array.isArray(parsed.value?.stages)) {
    const { filePath } = require('../icm.cjs');
    const prepared = prepare({ root, data: parsed.value }, policy.effective, filePath);
    if (prepared.code) return prepared;
    return { planId: prepared.plan.planId, ...solveWith(prepared.plan, policy.effective, solver), catalogVersion: prepared.catalogVersion };
  }
  const checked = validatePlan(parsed.value, { maxTasks: policy.effective.maxTasks });
  return checked.ok ? { planId: checked.plan.planId, ...solveWith(checked.plan, policy.effective, solver) } : checked;
}
function render(verdict) {
  const slots = Object.entries(verdict.witness ?? {}).sort(([, a], [, b]) => a.start - b.start);
  return [explain(verdict), ...slots.map(([id, slot]) => `  ${slot.start}: ${id} (${slot.profile})`)].join('\n');
}
module.exports = { SAT, readAnswer, solvePlan, replan, gateCheck, explain, inspect, render, assertWriteAccess, assertTaskAccess, consultPlan };

// Rilegge le premesse correnti senza solver; il chiamante mantiene schedule.lock.
function checkSchedulePremises(run, id, current) {
  const icm = require('../icm.cjs');
  const fresh = icm.loadRun(run.root, path.relative(run.root, run.manifest));
  const policy = loadPolicy({ root: run.root });
  const config = policy.effective;
  const prepared = prepare(fresh, config, icm.filePath);
  if (prepared.code) throw Object.assign(Error('Premesse della soluzione cambiate.'), { code: 'FV_SCHEDULE_STALE' });
  const problem = dispatchProblem(fresh, id, prepared.plan, d => icm.valid(fresh, d).ok);
  const input = { ...current.input, runId: fresh.data.runId, declaredPlan: prepared.declaredPlan,
    effectivePlan: prepared.plan, manifest: fresh.data, policy: { ...config, routingCatalogVersion: prepared.catalogVersion }, hostConstraints: hostOf(prepared.plan, config), maxTasks: config.maxTasks };
  let verified;
  try { verified = require('./schedule.cjs').makeSchedule(input); } catch { throw Object.assign(Error('Premesse della soluzione cambiate.'), { code: 'FV_SCHEDULE_STALE' }); }
  if ((problem && problem.code !== 'FV_DISPATCH_STALE') || canonicalize(verified) !== canonicalize(current.solution)) throw Object.assign(Error('Premesse della soluzione cambiate.'), { code: 'FV_SCHEDULE_STALE' });
  return fresh;
}
module.exports.checkSchedulePremises = checkSchedulePremises;
