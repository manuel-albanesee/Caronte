'use strict';
// Stato laterale: il grant mantiene il proprio schema. Tutte le scritture avvengono sotto active.lock.
const fs = require('node:fs');
const path = require('node:path');
const { canonicalize } = require('./config.cjs');
const { writeAtomic } = require('../state.cjs');
const directory = dir => path.join(dir, 'dispatch-bindings');
const filename = (dir, generation) => path.join(directory(dir), String(generation) + '.json');
const text = value => typeof value === 'string' && value.length > 0;
function valid(record) {
  return record && Object.keys(record).sort().join(',') === 'generation,id,released,revision,runId,schemaVersion,solutionDigest,taskId' &&
    record.schemaVersion === 1 && text(record.id) && typeof record.generation === 'string' && /^[1-9][0-9]*$/.test(record.generation) &&
    text(record.runId) && text(record.taskId) && Number.isSafeInteger(record.revision) && record.revision >= 0 &&
    /^[a-f0-9]{64}$/.test(record.solutionDigest) && typeof record.released === 'boolean';
}
function read(dir, generation) {
  if (typeof generation !== 'string' || !/^[1-9][0-9]*$/.test(generation)) throw Error('Generazione binding non valida.');
  let raw;
  try { raw = fs.readFileSync(filename(dir, generation), 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  let record;
  try { record = JSON.parse(raw); } catch { throw Error('Binding dispatch illeggibile.'); }
  if (!valid(record) || record.generation !== generation) throw Error('Binding dispatch non valido.');
  return record;
}
function bind(dir, grant, binding, stillMine, mayCreate = true) {
  if (!grant) throw Error('Grant assente durante il binding dispatch.');
  const record = { schemaVersion: 1, id: grant.id, generation: grant.generation, runId: binding.runId,
    taskId: binding.taskId, revision: binding.revision, solutionDigest: binding.solutionDigest, released: false };
  if (!valid(record)) throw Error('Binding dispatch non valido.');
  const existing = read(dir, grant.generation);
  if (existing) {
    if (canonicalize(existing) !== canonicalize(record)) throw Error('Binding dispatch non corrispondente.');
    return existing;
  }
  if (!mayCreate) throw Error('Binding dispatch assente.');
  fs.mkdirSync(directory(dir), { recursive: true });
  writeAtomic(filename(dir, grant.generation), canonicalize(record), stillMine);
  return record;
}
function confirmRelease(dir, grant, stillMine) {
  if (typeof grant.generation !== 'string' || !/^[1-9][0-9]*$/.test(grant.generation)) return;
  const record = read(dir, grant.generation);
  if (!record) return; // Nessuna prova viene dedotta dall'assenza del binding.
  if (record.id !== grant.id || record.released) throw Error('Binding dispatch non corrispondente.');
  writeAtomic(filename(dir, grant.generation), canonicalize({ ...record, released: true }), stillMine);
}
// Richiede almeno una delega identificata e la conferma di ogni generazione trovata.
function recordsFor(dir, context, taskId) {
  let names;
  try { names = fs.readdirSync(directory(dir)); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  const records = names.filter(name => /^[1-9][0-9]*\.json$/.test(name)).map(name => read(dir, name.slice(0, -5)));
  return records.filter(record => record.runId === context.runId && record.revision === context.revision &&
    record.solutionDigest === context.solutionDigest && record.taskId === taskId);
}
function isReleased(dir, context, taskId) {
  const matching = recordsFor(dir, context, taskId);
  return matching.length > 0 && matching.every(record => record.released);
}
function requireFreshAttempt(dir, context, grant) {
  const records = recordsFor(dir, context, context.taskId);
  if (records.length && (!grant || records.length !== 1 || records[0].generation !== grant.generation || records[0].id !== grant.id || records[0].released))
    throw Error('Task dispatch già delegato: una nuova delega richiede una nuova soluzione.');
}
module.exports = { bind, read, confirmRelease, isReleased, requireFreshAttempt };
