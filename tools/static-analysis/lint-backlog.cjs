'use strict';
// Elenco dei problemi esistenti: pulizia, gruppi da correggere e avviso. Non richiede lint.cjs: l'analisi arriva da opts.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const lintTools = require('./lint-tools.cjs');
const rules = require('./eslint-rules.cjs');

const BASELINE = '.caronte/lint/eslint-baseline.json';
const EXCEPTIONS = '.caronte/lint/eslint-exceptions.json';
const SEVERITIES = ['alta', 'media', 'bassa'];
const DEFAULT_MAX = 5;
const KEY_LENGTH = 16;
const FIX_TAIL = 'Per correggerli a piccoli gruppi, dai più gravi, con test e commit separati, lancia /correggi-lint. Se non lo lanci, si correggono quando uno sviluppo tocca quei file.';
const OBSOLETE = 'Analisi statica: elenco generato con altre regole o versione; esegui node tools/static-analysis/lint.cjs scan.';
const MAX_ARG = /^[1-9]\d*$/;

const toPosix = p => p.replace(/\\/g, '/');
const toolId = () => `eslint@${lintTools.PINNED.eslint}`;
const expectedHeader = () => ({ tool: toolId(), rulesSha256: rules.rulesSha256(), since: rules.RULES_SINCE });

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function entriesOf(data) {
  const list = Array.isArray(data) ? data : (data || {}).entries;
  return Array.isArray(list) ? list : [];
}

function readExceptions(root) {
  return entriesOf(readJson(path.join(root, EXCEPTIONS)));
}

function activeEntries(baseline, exceptions = []) {
  const excepted = new Set(exceptions.map(x => x.id));
  return entriesOf(baseline).filter(e => !excepted.has(e.id));
}

function summaryLine(entries, tail) {
  const files = new Set(entries.map(e => e.path)).size;
  const n = s => entries.filter(e => e.severity === s).length;
  return `Analisi statica: ${entries.length} problemi esistenti in ${files} file (alta ${n('alta')}, media ${n('media')}, bassa ${n('bassa')}), elenco in ${BASELINE}. ${tail}`;
}

function chunk(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

function byPath(entries) {
  const map = new Map();
  for (const e of entries) map.set(e.path, [...(map.get(e.path) || []), e]);
  return [...map];
}

// I percorsi arrivano da una Map: sono sempre diversi, quindi il confronto non produce mai 0.
function byCountThenPath(a, b) {
  if (a[1].length !== b[1].length) return b[1].length - a[1].length;
  return a[0] < b[0] ? -1 : 1;
}

function groupsOfSeverity(entries, severity, max) {
  return byPath(entries).sort(byCountThenPath).flatMap(([file, list]) => chunk(list, max).map(part => ({ severity, path: file, entries: part })));
}

function groups(baseline, exceptions, max = DEFAULT_MAX) {
  const active = activeEntries(baseline, exceptions);
  return SEVERITIES.flatMap(s => groupsOfSeverity(active.filter(e => e.severity === s), s, max));
}

function isObsolete(baseline, expected) {
  return baseline.tool !== expected.tool || baseline.rulesSha256 !== expected.rulesSha256;
}

function isNewer(record, seen) {
  return !seen || !(record.count <= seen.count) || record.rulesSha256 !== seen.rulesSha256;
}

function textFor(baseline, active, expected, seen, record) {
  if (active.length === 0) return '';
  if (isObsolete(baseline, expected)) return OBSOLETE;
  return isNewer(record, seen) ? summaryLine(active, FIX_TAIL) : '';
}

function noticeText(baseline, exceptions, expected, seen) {
  const active = activeEntries(baseline, exceptions);
  const record = { count: active.length, rulesSha256: baseline.rulesSha256 };
  return { text: textFor(baseline, active, expected, seen, record), record };
}

function projectKey(root) {
  return crypto.createHash('sha256').update(fs.realpathSync(root)).digest('hex').slice(0, KEY_LENGTH);
}

function readMemory(file) {
  const data = readJson(file);
  const valid = data && data.version === 1 && data.projects && typeof data.projects === 'object';
  return valid ? data : { version: 1, projects: {} };
}

function writeAtomic(file, text) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

function remember(file, memory, key, record) {
  try {
    writeAtomic(file, JSON.stringify({ version: 1, projects: { ...memory.projects, [key]: record } }, null, 2) + '\n');
  } catch {
    // la memoria è solo un comodo: un errore non deve fermare la sessione
  }
}

function runNotice(root, io, { home = os.homedir() } = {}) {
  const baseline = readJson(path.join(root, BASELINE));
  if (entriesOf(baseline).length === 0) return 0;
  const file = path.join(home, '.caronte', 'lint-notice.json');
  const memory = readMemory(file);
  const key = projectKey(root);
  const { text, record } = noticeText(baseline, readExceptions(root), expectedHeader(), memory.projects[key]);
  if (text) io.out(text);
  remember(file, memory, key, record);
  return 0;
}

function testsFor(root, rel, spawn = spawnSync) {
  const file = toPosix(rel);
  if (rules.TEST_FILE.test(file)) return [file];
  const name = path.basename(file, path.extname(file));
  const r = spawn('git', ['grep', '-l', '-F', name, '--', 'tests/'], { cwd: root, encoding: 'utf8' });
  if (r.status !== 0) return [];
  return String(r.stdout || '').split('\n').filter(Boolean).map(toPosix).sort();
}

function parseMax(args) {
  if (args.length === 0) return DEFAULT_MAX;
  if (args.length !== 2 || args[0] !== '--max' || !MAX_ARG.test(args[1])) return null;
  return Number(args[1]);
}

function describeGroup(g, root, spawn) {
  const ids = g.entries.map(e => `${e.id} ${e.rule}:${e.line}`).join(', ');
  const tests = testsFor(root, g.path, spawn).join(', ');
  return `${g.severity} ${g.path} (${g.entries.length}): ${ids}\n  test: ${tests || '-'}`;
}

function runGroups(root, args, io, opts = {}) {
  const max = parseMax(args);
  if (max === null) return null;
  const list = groups(readJson(path.join(root, BASELINE)), readExceptions(root), max);
  for (const g of list) io.out(describeGroup(g, root, opts.spawn));
  return 0;
}

function existingFiles(root, baseline, exceptions) {
  const names = new Set([...entriesOf(baseline), ...exceptions].map(e => e.path));
  return [...names].filter(n => fs.existsSync(path.join(root, n))).sort();
}

function unusedMessages(exceptions, ids) {
  return exceptions.filter(x => !ids.has(x.id)).map(x => `eccezione non più usata: ${x.id}`);
}

function runAnalysis(root, files, opts) {
  if (files.length === 0) return { status: 'ok', findings: [] };
  return opts.analyze(root, files);
}

function prune(root, opts) {
  const baseline = readJson(path.join(root, BASELINE));
  const entries = entriesOf(baseline);
  const exceptions = readExceptions(root);
  const run = runAnalysis(root, existingFiles(root, baseline, exceptions), opts);
  if (run.status !== 'ok') return { status: run.status, reason: run.reason, removed: 0, entries, unused: [] };
  const ids = new Set(run.findings.map(f => f.id));
  const kept = entries.filter(e => ids.has(e.id));
  const removed = entries.length - kept.length;
  if (removed > 0) writeAtomic(path.join(root, BASELINE), JSON.stringify({ ...baseline, entries: kept }, null, 2) + '\n');
  return { status: 'ok', removed, entries: kept, unused: unusedMessages(exceptions, ids) };
}

module.exports = { BASELINE, toPosix, toolId, expectedHeader, readJson, summaryLine, groups, noticeText, runNotice, runGroups, testsFor, prune };
