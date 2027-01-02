'use strict';
// Confronto dei problemi correnti con quelli della revisione base, con le eccezioni motivate.
// Non richiede lint.cjs: le sue funzioni arrivano da opts (analyzeSent, readFiles).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const EXCEPTIONS = '.caronte/lint/eslint-exceptions.json';
const MIN_REASON = 20;
const MAX_BUFFER = 256 * 1024 * 1024;
const FIELDS = ['id', 'rule', 'path', 'reason'];

const sha256 = text => crypto.createHash('sha256').update(text).digest('hex');

function findException(entry, exceptions, hashes) {
  return exceptions.find(x => x.id === entry.id && x.rule === entry.rule && x.path === entry.path
    && (x.sha256 === undefined || (hashes && hashes[entry.path] === x.sha256)));
}

function countIds(list) {
  const counts = new Map();
  for (const e of list) counts.set(e.id, (counts.get(e.id) || 0) + 1);
  return counts;
}

// Una voce corrente non fatale e non eccepita consuma una unita' della base con lo stesso id.
function bucketOf(entry, left, exceptions, hashes) {
  if (entry.rule === 'fatal') return 'new';
  if (findException(entry, exceptions, hashes)) return 'excepted';
  const n = left.get(entry.id) || 0;
  if (n <= 0) return 'new';
  left.set(entry.id, n - 1);
  return 'old';
}

// Voci della base in eccesso rispetto alle correnti con lo stesso id.
function fixedOf(current, base) {
  const now = countIds(current);
  const seen = new Map();
  return base.filter(e => {
    const k = seen.get(e.id) || 0;
    seen.set(e.id, k + 1);
    return k >= (now.get(e.id) || 0);
  });
}

function classify(current, base, exceptions = [], hashes) {
  const left = countIds(base);
  const out = { new: [], old: [], fixed: fixedOf(current, base), excepted: [] };
  for (const e of current) {
    const bucket = bucketOf(e, left, exceptions, hashes);
    out[bucket].push(bucket === 'excepted' ? { ...e, reason: findException(e, exceptions, hashes).reason } : e);
  }
  return out;
}

function entryProblem(v, n, file) {
  if (!v || typeof v !== 'object') return `${file}: voce ${n} senza id, rule, path o reason`;
  if (!FIELDS.every(k => typeof v[k] === 'string' && v[k].trim() !== '')) {
    return `${file}: voce ${n} senza id, rule, path o reason`;
  }
  if (v.sha256 !== undefined && (typeof v.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(v.sha256))) return `${file}: sha256 non valido: ${v.id}`;
  if (v.reason.trim().length < MIN_REASON) return `${file}: motivo sotto ${MIN_REASON} caratteri: ${v.id}`;
  return null;
}

function validateEntries(list, file) {
  const entries = [];
  const errors = [];
  list.forEach((v, i) => {
    const problem = entryProblem(v, i + 1, file);
    if (problem) errors.push(problem);
    else entries.push({ id: v.id, rule: v.rule, path: v.path, reason: v.reason.trim(), ...(v.sha256 === undefined ? {} : { sha256: v.sha256 }) });
  });
  return { entries, errors };
}

function readExceptions(root, file = EXCEPTIONS) {
  let raw;
  try {
    raw = fs.readFileSync(path.join(root, file), 'utf8');
  } catch (e) {
    const errors = e.code === 'ENOENT' ? [] : [`${file}: non leggibile (${e.code || e.message})`];
    return { entries: [], errors };
  }
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return { entries: [], errors: [`${file}: JSON non valido`] };
  }
  const list = Array.isArray(data) ? data : data && data.entries;
  if (!Array.isArray(list)) return { entries: [], errors: [`${file}: atteso un elenco di voci`] };
  return validateEntries(list, file);
}

function git(root, args, spawn) {
  return spawn('git', args, { cwd: root, encoding: 'utf8', maxBuffer: MAX_BUFFER });
}

// Rinomine da `git diff -M --name-status -z`: stato, vecchio e nuovo percorso per R, un percorso per gli altri.
function parseRenames(stdout) {
  const tokens = String(stdout || '').split('\0');
  const renames = new Map();
  let i = 0;
  while (tokens[i]) {
    if (tokens[i].startsWith('R')) renames.set(tokens[i + 2], tokens[i + 1]);
    i += tokens[i].startsWith('R') ? 3 : 2;
  }
  return renames;
}

function baseTexts(root, base, files, spawn = spawnSync) {
  const diff = git(root, ['diff', '-M', '--name-status', '-z', base, '--'], spawn);
  if (diff.error) return { reason: `git non disponibile: ${diff.error.code || diff.error.message}` };
  if (diff.status !== 0) return { reason: `base ${base} non trovata nel repository; esegui git fetch` };
  const renames = parseRenames(diff.stdout);
  return files.map(file => {
    const shown = git(root, ['show', `${base}:${renames.get(file) || file}`], spawn);
    return { path: file, text: shown.status === 0 ? String(shown.stdout) : '' };
  });
}

function notRun(reason) {
  return { status: 'non eseguito', reason };
}

const BASELINE_MISSING = 'elenco SpotBugs assente: esegui node tools/static-analysis/lint.cjs scan prima di modificare il codice';
const BASELINE_INVALID = 'elenco SpotBugs non valido o di un\'altra versione: esegui node tools/static-analysis/lint.cjs scan';

// Controlla che la base git esista; la stessa verifica di baseTexts.
function checkBase(root, base, spawn) {
  const diff = git(root, ['diff', '-M', '--name-status', '-z', base, '--'], spawn);
  if (diff.error) return `git non disponibile: ${diff.error.code || diff.error.message}`;
  return diff.status === 0 ? null : `base ${base} non trovata nel repository; esegui git fetch`;
}

// Testo dell'elenco: prima la revisione base, poi il worktree.
function baselineText(root, base, file, spawn) {
  const shown = git(root, ['show', `${base}:${file}`], spawn);
  if (shown.status === 0) return String(shown.stdout);
  try {
    return fs.readFileSync(path.join(root, file), 'utf8');
  } catch {
    return null;
  }
}

function parseBaseline(text, analyzer) {
  try {
    const data = JSON.parse(text);
    const same = data && data.tool === analyzer.toolId() && data.rulesSha256 === analyzer.rules.rulesSha256();
    return same && Array.isArray(data.entries) ? data.entries : null;
  } catch {
    return null;
  }
}

// Voci vecchie dall'elenco esistente, limitate ai file richiesti: nessuna ricompilazione della base.
function listedBase(root, base, files, opts) {
  const missing = checkBase(root, base, opts.spawn || spawnSync);
  if (missing) return { reason: missing };
  const text = baselineText(root, base, opts.analyzer.baseline, opts.spawn || spawnSync);
  if (text === null) return { reason: BASELINE_MISSING };
  const entries = parseBaseline(text, opts.analyzer);
  if (entries === null) return { reason: BASELINE_INVALID };
  const wanted = new Set(files);
  return { findings: entries.filter(e => wanted.has(e.path)) };
}

// Prepara la base: testi da analizzare, oppure (analizzatori con build) l'elenco gia' scritto.
function prepareBase(root, files, base, opts) {
  if (opts.analyzer && opts.analyzer.needsBuild) return listedBase(root, base, files, opts);
  return baseTexts(root, base, files, opts.spawn || spawnSync);
}

function oldFindings(root, before, opts) {
  if (before.findings) return { findings: before.findings };
  const old = opts.analyzeSent(root, before, { ...opts, fatal: [] });
  return old.status === 'ok' ? { findings: old.findings } : { reason: old.reason };
}

function compare(root, files, base, opts) {
  const exceptions = readExceptions(root, opts.exceptions);
  if (exceptions.errors.length) return notRun(exceptions.errors.join('\n'));
  const before = prepareBase(root, files, base, opts);
  if (before.reason) return notRun(before.reason);
  const now = opts.readFiles(root, files);
  const current = opts.analyzeSent(root, now.sent, { ...opts, fatal: now.fatal });
  if (current.status !== 'ok') return notRun(current.reason);
  const old = oldFindings(root, before, opts);
  if (old.reason) return notRun(old.reason);
  const texts = Object.fromEntries(now.sent.map(s => [s.path, sha256(s.text)]));
  const hashes = Object.fromEntries(now.sent.map(s => [s.path, s.sha256]));
  return { status: 'ok', result: { files, texts, ...classify(current.findings, old.findings, exceptions.entries, hashes) } };
}

module.exports = { classify, readExceptions, baseTexts, compare };
