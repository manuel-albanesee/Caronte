'use strict';
// Stop dopo due correzioni fallite sullo stesso test: calcolo da plan.json e review.json salvati.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const WINDOW = 40;
const MIN_REASON = 20;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PREMISE = new RegExp(`^(confermata|falsa|incerta)\\s+(\\S+)\\s+(\\S.{${MIN_REASON - 1},})$`);

const LINT = 'lint';
const LINT_PYTHON = 'lintPython';
const PY_EXT = /\.py$/i;
const LINT_FIELDS = ['analyzer', 'tool', 'rulesSha256', 'command', 'exit', 'base', 'files', 'new', 'old', 'excepted', 'log', 'logSha256'];

const cmp = (a, b) => a.at - b.at || a.id.localeCompare(b.id);

// Chiave della causa: runner + file (il selettore non conta).
function testKey(runner, file, platform = process.platform) {
  return `${runner}\0${platform === 'win32' ? file.toLowerCase() : file}`;
}

// File del piano che non sono test del piano.
function codeFiles(plan) {
  const tests = new Set(plan.tests.map((t) => t.file));
  return plan.files.filter((f) => !tests.has(f));
}

function realFailure(e) {
  return !e.simulated && e.outcome === 'fail' && !e.error && Number.isInteger(e.exitCode) && e.exitCode !== 0;
}

// Cartella di stato dei piani; null se Git fallisce.
function stateDir(root) {
  try {
    const out = execFileSync('git', ['rev-parse', '--absolute-git-dir'], {
      cwd: root, encoding: 'utf8', timeout: 20000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return out ? path.join(out, 'claude-routing-work') : null;
  } catch {
    return null;
  }
}

function readJson(file) {
  try {
    const v = JSON.parse(fs.readFileSync(file, 'utf8'));
    return v && typeof v === 'object' ? v : null;
  } catch {
    return null;
  }
}

// Chiavi di lint fallite (quality/output/lint-failed.json) di un piano.
function lintFailedKeys(dir, id) {
  const j = readJson(path.join(dir, id, 'quality', 'output', 'lint-failed.json'));
  return j && Array.isArray(j.keys) ? j.keys.filter((k) => typeof k === 'string') : [];
}

// Vero se quality.json ha una lint completa (tutti i campi della ricevuta, con files).
function lintComplete(dir, id, key = LINT) {
  const q = readJson(path.join(dir, id, 'quality', 'output', 'quality.json'));
  const l = q && q[key];
  return Boolean(l) && typeof l === 'object' && LINT_FIELDS.every((k) => k in l) && Array.isArray(l.files);
}

// File di una chiave `lint:<percorso>:<regola>`.
function lintKeyFile(key) {
  return key.slice(LINT.length + 1, key.lastIndexOf(':'));
}

// Una chiave con percorso .py appartiene a Ruff, le altre a ESLint.
const isPythonKey = (key) => PY_EXT.test(lintKeyFile(key));

function listReviews(dir) {
  let names;
  try { names = fs.readdirSync(dir); } catch { return []; }
  return names.filter((n) => ID.test(n)).flatMap((id) => {
    try { return [{ id, at: fs.statSync(path.join(dir, id, 'review.json')).mtimeMs }]; } catch { return []; }
  });
}

// Ultimi WINDOW piani revisionati, in ordine (mtime, id); gli illeggibili sono scartati.
function readReviewed(dir) {
  const last = listReviews(dir).sort(cmp).slice(-WINDOW);
  return last.map((h) => ({
    ...h,
    plan: readJson(path.join(dir, h.id, 'plan.json')),
    review: readJson(path.join(dir, h.id, 'review.json')),
    lintKeys: lintFailedKeys(dir, h.id),
    lintDone: lintComplete(dir, h.id),
    lintPythonDone: lintComplete(dir, h.id, LINT_PYTHON),
  })).filter((h) => h.plan && h.review);
}

// Esito per test in un piano: un fallimento reale prevale sui pass.
function verdicts(h, platform) {
  const out = new Map();
  const valid = h.review.checks === 'fail' && h.review.diff === 'present';
  for (const e of h.review.testEvidence || []) {
    if (e.simulated) continue;
    const k = testKey(e.runner, e.file, platform);
    if (realFailure(e) && valid) out.set(k, { fail: true, e });
    else if (e.outcome === 'pass' && !out.has(k)) out.set(k, { fail: false, e });
  }
  return out;
}

function addFailure(map, k, h, e, code) {
  const c = map.get(k) || { runner: e.runner, file: e.file, count: 0, ids: [], code: new Set() };
  c.count++;
  c.ids.push(h.id);
  code.forEach((f) => c.code.add(f));
  c.lastAt = h.at;
  c.lastId = h.id;
  map.set(k, c);
}

function applyTests(map, h, code, platform) {
  for (const [k, v] of verdicts(h, platform)) {
    if (v.fail) addFailure(map, k, h, v.e, code);
    else map.delete(k);
  }
}

// Una lint completa senza la chiave azzera la catena della propria lingua; incompleta no.
function applyLint(map, h, code, platform) {
  const failed = new Set(h.lintKeys || []);
  for (const [k, c] of [...map]) {
    if (c.runner !== LINT || failed.has(c.file)) continue;
    if (isPythonKey(c.file) ? h.lintPythonDone : h.lintDone) map.delete(k);
  }
  for (const key of failed) {
    addFailure(map, testKey(LINT, key, platform), h, { runner: LINT, file: key }, [...code, lintKeyFile(key)]);
  }
}

// Catene di correzioni fallite consecutive per test e per chiave di lint.
function chains(history, platform = process.platform) {
  const map = new Map();
  for (const h of history) {
    const changed = new Set(h.review.changed);
    const code = codeFiles(h.plan).filter((f) => changed.has(f));
    if (!code.length) continue;
    applyTests(map, h, code, platform);
    applyLint(map, h, code, platform);
  }
  return map;
}

// Catene con almeno due fallimenti che il piano tocca (test o codice).
function blocking(map, plan, platform = process.platform) {
  const mine = codeFiles(plan);
  if (!mine.length) return [];
  const keys = new Set(plan.tests.map((t) => testKey(t.runner, t.file, platform)));
  return [...map].filter(([k, c]) => c.count >= 2 && (keys.has(k) || mine.some((f) => c.code.has(f)))).map(([, c]) => c);
}

function parsePremise(text) {
  const m = PREMISE.exec(text);
  if (!m) throw new Error('PREMESSA non valida: usa PREMESSA: confermata|falsa|incerta <REVIEW_ID della prova> <motivo di almeno 20 caratteri>.');
  return { verdict: m[1], probe: m[2], reason: m[3] };
}

function executed(r) {
  const ev = r.testEvidence;
  return ['pass', 'fail'].includes(r.checks) && Array.isArray(ev) && ev.length > 0
    && ev.every((e) => !e.error && Number.isInteger(e.exitCode));
}

// Motivo per cui la prova non vale, oppure null.
function probeError(entry, blocks) {
  if (!entry) return 'piano o revisione assenti o illeggibili';
  if (codeFiles(entry.plan).length) return 'modifica file di codice: una prova contiene solo test';
  if (entry.review.diff !== 'present') return 'diff vuoto';
  if (!executed(entry.review)) return 'test non eseguiti, obsoleti o con errore di avvio';
  const late = blocks.find((c) => cmp(entry, { at: c.lastAt, id: c.lastId }) <= 0);
  return late ? `precede l'ultima correzione fallita (${late.lastId})` : null;
}

function blockSubject(c) {
  if (c.runner === LINT) return `il problema di lint ${c.file} è rimasto in ${c.count} correzioni consecutive (${c.ids.join(', ')}) senza una lint completa che lo escluda in mezzo.`;
  return `il test ${c.file} (${c.runner}) è fallito in ${c.count} correzioni consecutive (${c.ids.join(', ')}) senza un pass in mezzo.`;
}

function blockMessage(c) {
  return `Stop correzioni: ${blockSubject(c)} Prima di un'altra correzione esegui una prova che dia esiti diversi se la premessa è falsa: un piano di soli test, senza file di codice, chiuso con delivery review. Poi aggiungi in INPUT PREMESSA: confermata|falsa <REVIEW_ID della prova> <strategia distinta o nuova ipotesi, almeno 20 caratteri>. ESCALATION non sblocca questo stop.`;
}

function checkPremise(text, history, blocks) {
  const p = parsePremise(text);
  if (p.verdict === 'incerta') {
    throw new Error(`PREMESSA incerta: lo stop resta. Riporta all'utente la domanda aperta e la prova ${p.probe}; per proseguire serve una prova che confermi o smentisca la premessa.`);
  }
  const why = probeError(history.find((h) => h.id === p.probe) || null, blocks);
  if (why) throw new Error(`Prova ${p.probe} non valida: ${why}.`);
}

// Lancia se la delega di scrittura è fermata e non sbloccata da una PREMESSA valida.
function guard(root, plan, premiseText, deps = {}) {
  if (!plan) return;
  const dir = deps.dir || stateDir(root);
  if (!dir) return;
  const history = readReviewed(dir).filter((h) => h.id !== plan.id);
  const blocks = blocking(chains(history, deps.platform), plan, deps.platform);
  if (!blocks.length) return;
  if (premiseText === undefined) throw new Error(blockMessage(blocks[0]));
  checkPremise(premiseText, history, blocks);
}

module.exports = {
  WINDOW, MIN_REASON, ID, testKey, codeFiles, realFailure, stateDir, readReviewed, chains, blocking,
  parsePremise, probeError, guard,
};
