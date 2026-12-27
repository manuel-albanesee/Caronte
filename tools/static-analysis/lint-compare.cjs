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

function findException(entry, exceptions) {
  return exceptions.find(x => x.id === entry.id && x.rule === entry.rule && x.path === entry.path);
}

function bucketOf(entry, baseIds, exceptions) {
  if (entry.rule === 'fatal') return 'new';
  if (findException(entry, exceptions)) return 'excepted';
  return baseIds.has(entry.id) ? 'old' : 'new';
}

function classify(current, base, exceptions = []) {
  const baseIds = new Set(base.map(e => e.id));
  const nowIds = new Set(current.map(e => e.id));
  const out = { new: [], old: [], fixed: base.filter(e => !nowIds.has(e.id)), excepted: [] };
  for (const e of current) {
    const bucket = bucketOf(e, baseIds, exceptions);
    out[bucket].push(bucket === 'excepted' ? { ...e, reason: findException(e, exceptions).reason } : e);
  }
  return out;
}

function entryProblem(v, n, file) {
  if (!v || typeof v !== 'object') return `${file}: voce ${n} senza id, rule, path o reason`;
  if (!FIELDS.every(k => typeof v[k] === 'string' && v[k].trim() !== '')) {
    return `${file}: voce ${n} senza id, rule, path o reason`;
  }
  if (v.reason.trim().length < MIN_REASON) return `${file}: motivo sotto ${MIN_REASON} caratteri: ${v.id}`;
  return null;
}

function validateEntries(list, file) {
  const entries = [];
  const errors = [];
  list.forEach((v, i) => {
    const problem = entryProblem(v, i + 1, file);
    if (problem) errors.push(problem);
    else entries.push({ id: v.id, rule: v.rule, path: v.path, reason: v.reason.trim() });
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

function compare(root, files, base, opts) {
  const exceptions = readExceptions(root, opts.exceptions);
  if (exceptions.errors.length) return notRun(exceptions.errors.join('\n'));
  const before = baseTexts(root, base, files, opts.spawn || spawnSync);
  if (before.reason) return notRun(before.reason);
  const now = opts.readFiles(root, files);
  const current = opts.analyzeSent(root, now.sent, { ...opts, fatal: now.fatal });
  if (current.status !== 'ok') return notRun(current.reason);
  const old = opts.analyzeSent(root, before, { ...opts, fatal: [] });
  if (old.status !== 'ok') return notRun(old.reason);
  const texts = Object.fromEntries(now.sent.map(s => [s.path, sha256(s.text)]));
  return { status: 'ok', result: { files, texts, ...classify(current.findings, old.findings, exceptions.entries) } };
}

module.exports = { classify, readExceptions, baseTexts, compare };
