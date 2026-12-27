'use strict';
// Elenco dei problemi esistenti: pulizia, gruppi da correggere e avviso. Non richiede lint.cjs: l'analisi arriva da opts.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { ANALYZERS, analyzerById } = require('./analyzers.cjs');

const eslint = analyzerById('eslint');
const BASELINE = eslint.baseline;
const SEVERITIES = ['alta', 'media', 'bassa'];
const DEFAULT_MAX = 5;
const KEY_LENGTH = 16;
const FIX_TAIL = 'Per correggerli a piccoli gruppi, dai più gravi, con test e commit separati, lancia /correggi-lint. Se non lo lanci, si correggono quando uno sviluppo tocca quei file.';
const OBSOLETE = 'elenco generato con altre regole o versione; esegui node tools/static-analysis/lint.cjs scan.';
const MAX_ARG = /^[1-9]\d*$/;

const toPosix = p => p.replace(/\\/g, '/');
const toolId = (analyzer = eslint) => analyzer.toolId();
const expectedHeader = (analyzer = eslint) => ({ tool: toolId(analyzer), rulesSha256: analyzer.rules.rulesSha256(), since: analyzer.rules.RULES_SINCE });
const labelOf = analyzer => (analyzer.id === 'eslint' ? 'Analisi statica' : `Analisi statica (${analyzer.id})`);
const memoryKey = (key, analyzer) => (analyzer.id === 'eslint' ? key : `${key}:${analyzer.id}`);

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function entriesOf(data) {
  const list = Array.isArray(data) ? data : (data || {}).entries;
  return Array.isArray(list) ? list : [];
}

function readExceptions(root, analyzer = eslint) {
  return entriesOf(readJson(path.join(root, analyzer.exceptions)));
}

// Gli elenchi esistenti, uno per analizzatore, con le loro eccezioni.
function loadSources(root) {
  return ANALYZERS.map(analyzer => ({ analyzer, baseline: readJson(path.join(root, analyzer.baseline)), exceptions: readExceptions(root, analyzer) }))
    .filter(src => src.baseline !== null);
}

const withEntries = sources => sources.filter(src => entriesOf(src.baseline).length > 0);

function activeEntries(baseline, exceptions = []) {
  const excepted = new Set(exceptions.map(x => x.id));
  return entriesOf(baseline).filter(e => !excepted.has(e.id));
}

function summaryLine(entries, tail, analyzer = eslint) {
  const files = new Set(entries.map(e => e.path)).size;
  const n = s => entries.filter(e => e.severity === s).length;
  return `${labelOf(analyzer)}: ${entries.length} problemi esistenti in ${files} file (alta ${n('alta')}, media ${n('media')}, bassa ${n('bassa')}), elenco in ${analyzer.baseline}. ${tail}`;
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

// Prima per gravità, poi per analizzatore.
function groupsAll(sources, max = DEFAULT_MAX) {
  const tagged = sources.map(src => ({ id: src.analyzer.id, active: activeEntries(src.baseline, src.exceptions) }));
  return SEVERITIES.flatMap(severity => tagged.flatMap(t => {
    const list = groupsOfSeverity(t.active.filter(e => e.severity === severity), severity, max);
    return list.map(g => ({ ...g, analyzer: t.id }));
  }));
}

function isObsolete(baseline, expected) {
  return baseline.tool !== expected.tool || baseline.rulesSha256 !== expected.rulesSha256;
}

function isNewer(record, seen) {
  return !seen || !(record.count <= seen.count) || record.rulesSha256 !== seen.rulesSha256;
}

function textFor(baseline, active, expected, seen, record, analyzer) {
  if (active.length === 0) return '';
  if (isObsolete(baseline, expected)) return `${labelOf(analyzer)}: ${OBSOLETE}`;
  return isNewer(record, seen) ? summaryLine(active, FIX_TAIL, analyzer) : '';
}

function noticeText(baseline, exceptions, expected, seen, analyzer = eslint) {
  const active = activeEntries(baseline, exceptions);
  const record = { count: active.length, rulesSha256: baseline.rulesSha256 };
  return { text: textFor(baseline, active, expected, seen, record, analyzer), record };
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

function remember(file, memory, records) {
  try {
    writeAtomic(file, JSON.stringify({ version: 1, projects: { ...memory.projects, ...records } }, null, 2) + '\n');
  } catch {
    // la memoria è solo un comodo: un errore non deve fermare la sessione
  }
}

function noticeOne(src, memory, key) {
  const { analyzer, baseline, exceptions } = src;
  const slot = memoryKey(key, analyzer);
  const { text, record } = noticeText(baseline, exceptions, expectedHeader(analyzer), memory.projects[slot], analyzer);
  return { slot, text, record };
}

function runNotice(root, io, { home = os.homedir() } = {}) {
  const sources = withEntries(loadSources(root));
  if (sources.length === 0) return 0;
  const file = path.join(home, '.caronte', 'lint-notice.json');
  const memory = readMemory(file);
  const key = projectKey(root);
  const notices = sources.map(src => noticeOne(src, memory, key));
  for (const n of notices.filter(x => x.text)) io.out(n.text);
  remember(file, memory, Object.fromEntries(notices.map(n => [n.slot, n.record])));
  return 0;
}

function testsFor(root, rel, spawn = spawnSync, analyzer = eslint) {
  const file = toPosix(rel);
  if (analyzer.rules.TEST_FILE.test(file)) return [file];
  const name = path.basename(file, path.extname(file));
  const r = spawn('git', ['grep', '-l', '-F', name, '--', 'tests/', 'test/'], { cwd: root, encoding: 'utf8' });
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
  const tests = testsFor(root, g.path, spawn, analyzerById(g.analyzer)).join(', ');
  return `${g.severity} ${g.path} (${g.entries.length}): ${ids}\n  test: ${tests || '-'}`;
}

function runGroups(root, args, io, opts = {}) {
  const max = parseMax(args);
  if (max === null) return null;
  const list = groupsAll(loadSources(root), max);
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

function runAnalysis(root, files, opts, analyzer) {
  if (files.length === 0) return { status: 'ok', findings: [] };
  return opts.analyze(root, files, analyzer);
}

// Multinsieme: per ogni id si tengono al massimo tante voci quante sono oggi le occorrenze.
function keepByCount(entries, findings) {
  const left = new Map();
  for (const f of findings) left.set(f.id, (left.get(f.id) || 0) + 1);
  return entries.filter(e => {
    const n = left.get(e.id) || 0;
    left.set(e.id, n - 1);
    return n > 0;
  });
}

function pruneOne(root, src, opts) {
  const { analyzer, baseline, exceptions } = src;
  const entries = entriesOf(baseline);
  const run = runAnalysis(root, existingFiles(root, baseline, exceptions), opts, analyzer);
  if (run.status !== 'ok') return { status: run.status, reason: run.reason, removed: 0, entries, unused: [] };
  const ids = new Set(run.findings.map(f => f.id));
  const kept = keepByCount(entries, run.findings);
  const removed = entries.length - kept.length;
  if (removed > 0) writeAtomic(path.join(root, analyzer.baseline), JSON.stringify({ ...baseline, entries: kept }, null, 2) + '\n');
  return { status: 'ok', removed, entries: kept, unused: unusedMessages(exceptions, ids) };
}

function prune(root, opts) {
  const runs = loadSources(root).map(src => pruneOne(root, src, opts));
  const failed = runs.find(r => r.status !== 'ok');
  if (failed) return failed;
  const removed = runs.reduce((sum, r) => sum + r.removed, 0);
  return { status: 'ok', removed, entries: runs.flatMap(r => r.entries), unused: runs.flatMap(r => r.unused) };
}

module.exports = { BASELINE, toPosix, toolId, expectedHeader, readJson, entriesOf, loadSources, withEntries, summaryLine, groups, groupsAll, noticeText, runNotice, runGroups, testsFor, prune };
