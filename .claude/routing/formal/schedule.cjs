'use strict';
// Costruttore sperimentale: non pubblica né autorizza deleghe.
const { canonicalize, digestOf } = require('./config.cjs');
const { validatePlan, validateWitness } = require('./plan.cjs');
const copy = value => JSON.parse(canonicalize(value));
function makeSchedule({ runId, revision, declaredPlan, effectivePlan, manifest, policy, hostConstraints, witness, solverId, checkerVersion, maxTasks }) {
  if (typeof runId !== 'string' || !runId || !Number.isSafeInteger(revision) || revision < 0 || !solverId || !checkerVersion) throw Error('Identità della soluzione non valida.');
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
