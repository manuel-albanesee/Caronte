'use strict';
// Costruttore sperimentale: non pubblica né autorizza deleghe.
const { canonicalize, digestOf } = require('./config.cjs');
const { validatePlan, validateWitness } = require('./plan.cjs');
function snapshot(value) {
  // Accetta solo dati JSON, senza perdita di valori o prototipi speciali.
  const visit = (v, seen = new Set()) => {
    if (v === null || typeof v === 'string' || typeof v === 'boolean') return;
    if (typeof v === 'number' && Number.isFinite(v)) return;
    if (!v || typeof v !== 'object' || seen.has(v) || (!Array.isArray(v) && Object.getPrototypeOf(v) !== Object.prototype)) throw new TypeError('Expected JSON data');
    seen.add(v);
    if (Array.isArray(v)) {
      for (let i = 0; i < v.length; i++) { if (!Object.hasOwn(v, i)) throw new TypeError('Sparse array'); visit(v[i], seen); }
      if (Object.keys(v).length !== v.length) throw new TypeError('Extra array fields');
    } else for (const key of Object.keys(v)) visit(v[key], seen);
    seen.delete(v);
  };
  visit(value);
  return JSON.parse(canonicalize(value));
}
const copy = snapshot;
function makeSchedule({ runId, revision, declaredPlan, effectivePlan, manifest, policy, hostConstraints, witness, solverId, checkerVersion, maxTasks }) {
  if (typeof runId !== 'string' || !runId || !Number.isSafeInteger(revision) || revision < 0 || !solverId || !checkerVersion) throw Error('Identità della soluzione non valida.');
  ({ runId, revision, declaredPlan, effectivePlan, manifest, policy, hostConstraints, witness, solverId, checkerVersion, maxTasks } = snapshot({ runId, revision, declaredPlan, effectivePlan, manifest, policy, hostConstraints, witness, solverId, checkerVersion, maxTasks }));
  for (const value of [manifest, policy, hostConstraints]) if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Input della soluzione non valido.');
  if (!Number.isSafeInteger(maxTasks) || maxTasks < 1 || !validatePlan(declaredPlan, { maxTasks }).ok) throw Error('Piano dichiarato non valido.');
  if (hostConstraints.costs !== undefined && (!hostConstraints.costs || typeof hostConstraints.costs !== 'object' || Array.isArray(hostConstraints.costs) || Object.values(hostConstraints.costs).some(v => !Number.isSafeInteger(v) || v < 0))) throw Error('Costi non validi.');
  if (hostConstraints.budget !== undefined && (!Number.isSafeInteger(hostConstraints.budget) || hostConstraints.budget < 0)) throw Error('Budget non valido.');
  const checked = validatePlan(effectivePlan, { maxTasks });
  if (!checked.ok) throw Error('Piano effettivo non valido.');
  const ids = effectivePlan.tasks.map(task => task.taskId).sort();
  if (!witness || typeof witness !== 'object' || Array.isArray(witness) || Object.keys(witness).sort().join('\0') !== ids.join('\0')) throw Error('Testimone incompleto.');
  for (const id of ids) {
    if (!witness[id] || Object.keys(witness[id]).sort().join(',') !== 'profile,start') throw Error('Testimone non valido.');
  }
  if (!validateWitness(effectivePlan, witness, hostConstraints).ok) throw Error('Testimone non valido.');
  const schedule = copy({ schemaVersion: 1, runId, revision, declaredPlanDigest: digestOf(declaredPlan), effectivePlanDigest: digestOf(effectivePlan), manifestDigest: digestOf(manifest), policyDigest: digestOf(policy), hostConstraintsDigest: digestOf(hostConstraints), witness, solverId, checkerVersion });
  return { schedule, digest: digestOf(schedule) };
}
module.exports = { makeSchedule };

// La pubblicazione è separata dal solve. Il chiamante fornisce gli stessi input
// fidati usati per il candidato e la revisione osservata prima del solve.
function publishSchedule(dir, input, expectedRevision, { maxReplans = 0, timeoutMs } = {}) {
  const fs = require('node:fs');
  const path = require('node:path');
  const { withLock, writeAtomic } = require('../state.cjs');
  const { replan } = require('./planner.cjs');
  const candidate = makeSchedule(input);
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < -1 || input.revision !== expectedRevision + 1) throw Object.assign(Error('Revisione candidata non valida.'), { code: 'FV_SCHEDULE_REVISION' });
  const file = path.join(dir, 'schedule-active.json');
  return withLock(path.join(dir, 'schedule.lock'), stillMine => {
    let current;
    try { current = JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (current) {
      if (!current.input || !current.record || !current.solution || !Array.isArray(current.started)) throw Error('Soluzione attiva non valida.');
      const verified = makeSchedule(current.input);
      if (canonicalize(verified) !== canonicalize(current.solution)) throw Error('Soluzione attiva non valida.');
      const previous = current.solution.schedule;
      if (previous.runId !== candidate.schedule.runId) throw Object.assign(Error('Run della soluzione diverso.'), { code: 'FV_SCHEDULE_RUN' });
      if (previous.declaredPlanDigest === candidate.schedule.declaredPlanDigest &&
          previous.effectivePlanDigest === candidate.schedule.effectivePlanDigest &&
          previous.manifestDigest === candidate.schedule.manifestDigest &&
          previous.policyDigest === candidate.schedule.policyDigest &&
          previous.hostConstraintsDigest === candidate.schedule.hostConstraintsDigest &&
          (previous.revision === expectedRevision || previous.revision === expectedRevision + 1)) return current.solution;
      if (previous.revision !== expectedRevision) throw Object.assign(Error('Revisione della soluzione cambiata.'), { code: 'FV_SCHEDULE_REVISION' });
      if (current.started.length) throw Object.assign(Error('Un task è già avviato.'), { code: 'FV_SCHEDULE_STARTED' });
    } else if (expectedRevision !== -1) throw Object.assign(Error('Revisione della soluzione cambiata.'), { code: 'FV_SCHEDULE_REVISION' });
    const legacyFile = path.join(dir, 'plan-replans.json');
    let legacy;
    if (!current) {
      try { legacy = JSON.parse(fs.readFileSync(legacyFile, 'utf8')); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    const next = replan(current?.record ?? legacy, input.declaredPlan, maxReplans);
    if (next.problem) throw Object.assign(Error('Piano congelato o limite ripianificazioni.'), next.problem);
    writeAtomic(file, canonicalize({ input, record: next.record, solution: candidate, started: [] }) + '\n', stillMine);
    return candidate;
  }, { timeoutMs });
}
module.exports.publishSchedule = publishSchedule;

function readActive(file) {
  try {
    const fs = require('node:fs');
    const current = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!current.input || !current.record || !current.solution || !Array.isArray(current.started) ||
        canonicalize(makeSchedule(current.input)) !== canonicalize(current.solution)) throw Error('invalid');
    return current;
  } catch { throw Object.assign(Error('Soluzione non disponibile o non valida.'), { code: 'FV_SCHEDULE_INVALID' }); }
}

// Il segno di avvio e la pubblicazione condividono lo stesso lock.
function markStarted(dir, digest, taskId, { timeoutMs } = {}) {
  const path = require('node:path');
  const { withLock, writeAtomic } = require('../state.cjs');
  const file = path.join(dir, 'schedule-active.json');
  return withLock(path.join(dir, 'schedule.lock'), stillMine => {
    const current = readActive(file);
    if (!current.input || !current.record || !current.solution || !Array.isArray(current.started) ||
        canonicalize(makeSchedule(current.input)) !== canonicalize(current.solution) || current.solution.digest !== digest ||
        !current.input.effectivePlan.tasks.some(task => task.taskId === taskId)) {
      throw Object.assign(Error('Soluzione o task non valido.'), { code: 'FV_SCHEDULE_INVALID' });
    }
    if (!current.started.includes(taskId)) {
      current.started.push(taskId); current.started.sort();
      writeAtomic(file, canonicalize(current) + '\n', stillMine);
    }
    return current.solution;
  }, { timeoutMs });
}
module.exports.markStarted = markStarted;

// Il lock della soluzione precede sempre quello dello stato della delega.
// Il congelamento precede il grant: in caso di errore rimane prudenzialmente registrato.
function withStarted(dir, digest, taskId, check, action) {
  const path = require('node:path');
  const { withLock, writeAtomic } = require('../state.cjs');
  const file = path.join(dir, 'schedule-active.json');
  return withLock(path.join(dir, 'schedule.lock'), stillMine => {
    const current = readActive(file);
    if (!current.input || !current.record || !current.solution || !Array.isArray(current.started) ||
        canonicalize(makeSchedule(current.input)) !== canonicalize(current.solution) || current.solution.digest !== digest ||
        !current.input.effectivePlan.tasks.some(task => task.taskId === taskId)) {
      throw Object.assign(Error('Soluzione o task non valido.'), { code: 'FV_SCHEDULE_INVALID' });
    }
    check(current);
    if (!current.started.includes(taskId)) {
      current.started.push(taskId); current.started.sort();
      writeAtomic(file, canonicalize(current) + '\n', stillMine);
    }
    return action();
  });
}
module.exports.withStarted = withStarted;
