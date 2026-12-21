'use strict';
// Apprendimento controllato (PTC v3, fase 11): modulo puro. Firme strutturali dei piani, conteggio per soglia,
// template e revisione versionata. Nessun I/O, nessuna esecuzione di codice generato, nessuna promozione automatica.
const crypto = require('node:crypto');

const MIN_RUNS = 20;
const MIN_SESSIONS = 3;
const LEARN_FORMAT = 1;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isRefObj = (v) => isObj(v) && Object.keys(v).length === 1 && has(v, 'ref');

function typeOf(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'arr';
  if (isRefObj(v)) return 'ref';
  if (isObj(v)) return 'obj';
  return ['string', 'number', 'boolean'].includes(typeof v) ? { string: 'str', number: 'num', boolean: 'bool' }[typeof v] : 'null';
}

// Raccoglie i nomi di passo riferiti in un valore ({ref:"id.path"}), senza leggere altro.
function collectRefs(value, out) {
  if (Array.isArray(value)) { value.forEach((v) => collectRefs(v, out)); return out; }
  if (!isObj(value)) return out;
  if (isRefObj(value)) { if (typeof value.ref === 'string') out.push(value.ref.split('.')[0]); return out; }
  Object.values(value).forEach((v) => collectRefs(v, out));
  return out;
}

const fromNames = (from) => (Array.isArray(from) ? from : [from]).filter((x) => typeof x === 'string').map((x) => x.split('.')[0]);

function stepOp(step) {
  if (typeof step.op === 'string') return step.op;
  return typeof step.tool === 'string' ? step.tool : 'values';
}

const META = ['id', 'op', 'tool', 'from', 'each', 'as', 'args'];

function stepArgs(step) {
  const src = isObj(step.args) ? step.args : {};
  const out = {};
  for (const k of Object.keys(src).sort()) out[k] = typeOf(src[k]);
  for (const k of Object.keys(step).sort()) if (!META.includes(k)) out[k] = typeOf(step[k]);
  return out;
}

function stepNames(step) {
  const names = [];
  if (has(step, 'from')) names.push(...fromNames(step.from));
  if (typeof step.each === 'string') names.push(step.each);
  collectRefs(step.args, names);
  return names;
}

function stepDeps(step, index, ids) {
  const deps = new Set();
  for (const n of stepNames(step)) if (has(ids, n) && ids[n] < index) deps.add(index - ids[n]);
  return [...deps].sort((a, b) => a - b);
}

function idMap(steps) {
  const ids = {};
  steps.forEach((s, i) => { if (isObj(s) && typeof s.id === 'string') ids[s.id] = i; });
  return ids;
}

function signatureOf(plan, recipeId) {
  const steps = isObj(plan) && Array.isArray(plan.steps) ? plan.steps : [];
  const ids = idMap(steps);
  const out = steps.filter(isObj).map((s, i) => ({ op: stepOp(s), args: stepArgs(s), deps: stepDeps(s, i, ids) }));
  return { v: LEARN_FORMAT, recipe: typeof recipeId === 'string' ? recipeId : null, steps: out };
}

const signatureHash = (sig) => crypto.createHash('sha256').update(JSON.stringify(sig)).digest('hex');

const countable = (rec) => isObj(rec) && rec.status === 'ok' && rec.complete === true && typeof rec.signatureHash === 'string' && rec.signatureHash !== '' && isObj(rec.signature);

const isRetry = (prev, cur) => isObj(prev) && isObj(cur) && prev.session === cur.session && prev.signatureHash === cur.signatureHash && !countable(prev);

// Record contabili: scartati i falliti, gli incompleti e i retry (anche se riusciti).
function countedRecords(records) {
  const last = new Map();
  const out = [];
  for (const rec of records) {
    if (!isObj(rec) || typeof rec.signatureHash !== 'string') continue;
    const key = String(rec.session) + '|' + rec.signatureHash;
    const retry = isRetry(last.get(key), rec);
    last.set(key, rec);
    if (!retry && countable(rec)) out.push(rec);
  }
  return out;
}

function addTo(groups, rec) {
  const g = groups.get(rec.signatureHash) || { signatureHash: rec.signatureHash, signature: rec.signature, runs: 0, sess: new Set(), firstAt: null, lastAt: null };
  g.runs += 1;
  if (rec.session !== null && rec.session !== undefined) g.sess.add(rec.session);
  if (typeof rec.at === 'number') {
    g.firstAt = g.firstAt === null ? rec.at : Math.min(g.firstAt, rec.at);
    g.lastAt = g.lastAt === null ? rec.at : Math.max(g.lastAt, rec.at);
  }
  groups.set(rec.signatureHash, g);
}

const byRunsThenHash = (a, b) => (b.runs - a.runs) || (a.signatureHash < b.signatureHash ? -1 : a.signatureHash > b.signatureHash ? 1 : 0);

function candidates(records, opts) {
  const o = opts || {};
  const minRuns = o.minRuns === undefined ? MIN_RUNS : o.minRuns;
  const minSessions = o.minSessions === undefined ? MIN_SESSIONS : o.minSessions;
  const groups = new Map();
  countedRecords(Array.isArray(records) ? records : []).forEach((r) => addTo(groups, r));
  return [...groups.values()]
    .filter((g) => g.runs >= minRuns && g.sess.size >= minSessions)
    .map((g) => ({ signatureHash: g.signatureHash, signature: g.signature, runs: g.runs, sessions: g.sess.size, firstAt: g.firstAt, lastAt: g.lastAt }))
    .sort(byRunsThenHash);
}

function buildTemplate(candidate, opts) {
  const allowed = new Set((opts && opts.allowedOps) || []);
  const sig = candidate && candidate.signature;
  if (!isObj(sig) || !Array.isArray(sig.steps)) return { ok: false, reason: 'no_signature' };
  const bad = sig.steps.find((s) => !allowed.has(s.op));
  if (bad) return { ok: false, reason: 'op_not_allowed', op: bad.op };
  return { ok: true, template: { v: LEARN_FORMAT, signatureHash: candidate.signatureHash || signatureHash(sig), recipe: sig.recipe, steps: structuredClone(sig.steps) } };
}

function failuresOf(template, knownCases, evaluate) {
  const failures = [];
  (Array.isArray(knownCases) ? knownCases : []).forEach((c, i) => {
    let ok = false;
    try { ok = evaluate(template, c) === true; } catch { ok = false; }
    if (!ok) failures.push({ index: i });
  });
  return failures;
}

// Revisione: nessuna scrittura e nessuna mutazione; la promozione resta un atto manuale.
function review(candidate, opts) {
  const o = opts || {};
  const failures = failuresOf(candidate, o.knownCases, o.evaluate);
  if (failures.length) return { ok: false, failures, registry: o.registry, index: o.index };
  const previous = structuredClone({ registry: o.registry, index: o.index });
  return { ok: true, proposal: { revision: (Number.isInteger(o.revision) ? o.revision : 0) + 1, previous, template: structuredClone(candidate) } };
}

const rollback = (revision) => revision.previous;

module.exports = { MIN_RUNS, MIN_SESSIONS, LEARN_FORMAT, signatureOf, signatureHash, isRetry, countable, candidates, buildTemplate, review, rollback };
