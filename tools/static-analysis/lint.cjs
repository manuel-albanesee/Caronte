'use strict';
// Impronta stabile dei problemi, elenco dei file, runner protetto, scansione e controllo dei file.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { ANALYZERS, analyzerFor, analyzerById } = require('./analyzers.cjs');
const lintCompare = require('./lint-compare.cjs');
const backlog = require('./lint-backlog.cjs');

const MAX_BUFFER = 256 * 1024 * 1024;
const EXCLUDED = /(^|\/)(node_modules|dist|build|coverage|vendor)\/|\.min\.js$/;
const PY_EXCLUDED = /(^|\/)(venv|\.venv|__pycache__|site-packages)\//;
const JAVA_EXCLUDED = /(^|\/)target\//;
const MIXED = 'un analizzatore per volta: separa i file JS/TS, Python e Java';
const EXIT_USAGE = 2;
const USAGE = 'uso: lint.cjs scan | check <file...> | check --base <sha> --json <file...> | expected [eslint|ruff|spotbugs] | old <file...> | prune | groups [--max N] | notice';
const BASE_HASH = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/i;
const EXIT_TOOL_MISSING = 3;
const NOTICE = 'Si correggono quando uno sviluppo tocca quei file.';
const DEFAULT_SEVERITY = 'media';

const eslint = analyzerById('eslint');
const { toPosix, readJson } = backlog;
const normalizeLine = s => s.replace(/\r\n/g, '\n').trim().replace(/[ \t]+/g, ' ');
function compare(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}
const sha256 = text => crypto.createHash('sha256').update(text).digest('hex');
function severityOf(analyzer, ruleId) {
  const rule = analyzer.rules.RULES[ruleId];
  return (rule && rule.severity) || DEFAULT_SEVERITY;
}

function lineText(text, line) {
  return normalizeLine((text || '').split(/\r?\n/)[line - 1] || '');
}

function byLineColumn(a, b) {
  return a.line - b.line || a.column - b.column;
}

// k = ordinale tra i problemi con stessa regola, percorso e riga normalizzata, per riga e colonna.
function withOrdinals(findings, textsByPath) {
  const seen = new Map();
  return findings.map(f => ({ ...f, path: toPosix(f.path) })).sort(byLineColumn).map(f => {
    const text = lineText(textsByPath[f.path], f.line);
    const key = [f.ruleId, f.path, text].join('\0');
    const k = seen.get(key) || 0;
    seen.set(key, k + 1);
    return { f, text, k };
  });
}

// Identita' per membro (SpotBugs): classe e metodo al posto di riga e ordinale.
function entryId(analyzer, { f, text, k }) {
  if (f.ruleId === 'fatal') return `fatal:${f.path}`;
  const parts = analyzer.identity === 'member' ? [analyzer.id, f.ruleId, f.path, f.className, f.methodName] : [analyzer.id, f.ruleId, f.path, text, k];
  return sha256(parts.join('\0')).slice(0, 16);
}

function toEntry(analyzer, w) {
  const { f } = w;
  const fatal = f.ruleId === 'fatal';
  const id = entryId(analyzer, w);
  return { id, rule: f.ruleId, severity: fatal ? 'alta' : severityOf(analyzer, f.ruleId), path: f.path, line: f.line, message: f.message };
}

function byEntryOrder(a, b) {
  return compare(a.path, b.path) || a.line - b.line || compare(a.rule, b.rule) || compare(a.id, b.id);
}

function fingerprint(findings, textsByPath, analyzer = eslint) {
  return withOrdinals(findings, textsByPath).map(w => toEntry(analyzer, w)).sort(byEntryOrder);
}

function trackedNames(root, spawn) {
  const r = spawn('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: MAX_BUFFER });
  if (r.error || r.status !== 0) {
    const why = r.error ? r.error.code || r.error.message : `uscita ${r.status}`;
    throw new Error(`elenco dei file non disponibile: git ls-files ${why}`);
  }
  return String(r.stdout || '').split('\0').filter(Boolean).map(toPosix);
}

const EXTRA_EXCLUDED = { ruff: PY_EXCLUDED, spotbugs: JAVA_EXCLUDED };
const isExcluded = (analyzer, name) => EXCLUDED.test(name) || Boolean(EXTRA_EXCLUDED[analyzer.id] && EXTRA_EXCLUDED[analyzer.id].test(name));
const filterFiles = (names, analyzer) => names.filter(n => analyzer.matches(n) && !isExcluded(analyzer, n)).sort(compare);

function listFiles(root, spawn = spawnSync, analyzer = eslint) {
  return filterFiles(trackedNames(root, spawn), analyzer);
}

function readFiles(root, files) {
  const sent = [];
  const fatal = [];
  for (const rel of files) {
    try {
      const bytes = fs.readFileSync(path.join(root, rel));
      sent.push({ path: toPosix(rel), text: bytes.toString('utf8'), sha256: sha256(bytes) });
    } catch (e) {
      fatal.push({ path: rel, ruleId: 'fatal', line: 1, column: 1, message: `file non leggibile: ${e.code || e.message}` });
    }
  }
  return { sent, fatal };
}

function notRun(reason, findings = []) {
  return { status: 'non eseguito', reason, findings };
}

// Per SpotBugs il motivo porta la prima riga utile di stderr.
function exitReason(r, analyzer) {
  const base = `runner terminato con uscita ${r.status}`;
  const line = String(r.stderr || '').split(/\r?\n/).map(l => l.trim()).find(l => l !== '');
  return analyzer && analyzer.id === 'spotbugs' && line ? `${base}: ${line}` : base;
}

function parseOutput(r, analyzer) {
  if (r.error) return { reason: `runner non completato: ${r.error.code || r.error.message}` };
  if (r.status !== 0) return { reason: exitReason(r, analyzer) };
  try {
    const list = JSON.parse(r.stdout);
    return Array.isArray(list) ? { list } : { reason: 'uscita del runner non valida: atteso un elenco' };
  } catch {
    return { reason: 'uscita del runner non JSON' };
  }
}

function analyzeSent(root, sent, opts = {}) {
  const { env = process.env, home = os.homedir(), spawn = spawnSync, analyzer = eslint, check = analyzer.check, timeoutMs = analyzer.timeoutMs || 120000, fatal = [] } = opts;
  const tool = check({ env, home });
  if (!tool.ok) return notRun(tool.errors.join('\n'));
  const input = JSON.stringify({ toolsDir: tool.dir, root, files: sent.map(({ path, text }) => ({ path, text })) });
  const r = spawn(process.execPath, [analyzer.runner], { input, encoding: 'utf8', timeout: timeoutMs, maxBuffer: MAX_BUFFER });
  const out = parseOutput(r, analyzer);
  if (out.reason) return notRun(out.reason);
  const texts = Object.fromEntries(sent.map(s => [s.path, s.text]));
  return { status: 'ok', findings: fingerprint([...out.list, ...fatal], texts, analyzer), analyzed: sent.length + fatal.length };
}

function runAnalyzer(root, files, opts = {}) {
  const { sent, fatal } = readFiles(root, files);
  return analyzeSent(root, sent, { ...opts, fatal });
}

const analyzerHeader = (analyzer = eslint) => ({ analyzer: analyzer.id, tool: analyzer.toolId(), rulesSha256: analyzer.rules.rulesSha256() });

function isCurrent(existing, header) {
  return Boolean(existing) && existing.version === 1 && existing.tool === header.tool && existing.rulesSha256 === header.rulesSha256;
}

const failure = ({ status, reason }) => ({ written: false, count: 0, entries: [], status, reason });

function scanFiles(root, files, opts, analyzer) {
  const run = runAnalyzer(root, files, { ...opts, analyzer });
  if (run.status !== 'ok') return failure(run);
  const header = { version: 1, ...analyzerHeader(analyzer) };
  const file = path.join(root, analyzer.baseline);
  const existing = readJson(file);
  if (isCurrent(existing, header) && Array.isArray(existing.entries)) {
    return { written: false, count: existing.entries.length, entries: existing.entries, status: 'ok' };
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ ...header, files: run.analyzed, entries: run.findings }, null, 2) + '\n');
  return { written: true, count: run.findings.length, entries: run.findings, status: 'ok' };
}

function scan(root, opts = {}) {
  const spawn = opts.spawn || spawnSync;
  try {
    return scanFiles(root, listFiles(root, spawn, eslint), { ...opts, spawn }, eslint);
  } catch (e) {
    return failure(notRun(e.message));
  }
}

// Gli analizzatori con almeno un file; se nessuno ne ha, ESLint come prima.
function scanTargets(names) {
  const lists = ANALYZERS.map(analyzer => ({ analyzer, files: filterFiles(names, analyzer) }));
  const used = lists.filter(l => l.files.length > 0);
  return used.length > 0 ? used : lists.filter(l => l.analyzer === eslint);
}

function scanAll(root, opts = {}) {
  const spawn = opts.spawn || spawnSync;
  let names;
  try {
    names = trackedNames(root, spawn);
  } catch (e) {
    return [{ analyzer: eslint.id, ...failure(notRun(e.message)) }];
  }
  return scanTargets(names).map(t => ({ analyzer: t.analyzer.id, ...scanFiles(root, t.files, { ...opts, spawn }, t.analyzer) }));
}

function baselineEntries(root, analyzer) {
  const base = readJson(path.join(root, analyzer.baseline));
  return base && Array.isArray(base.entries) ? base.entries : [];
}

function groupByAnalyzer(files) {
  const map = new Map();
  for (const f of files) {
    const analyzer = analyzerFor(toPosix(f));
    if (analyzer) map.set(analyzer, [...(map.get(analyzer) || []), f]);
  }
  return map.size > 0 ? [...map] : [[eslint, []]];
}

function checkOne(root, analyzer, files, opts) {
  const run = runAnalyzer(root, files, { ...opts, analyzer });
  if (run.status !== 'ok') return run;
  const split = lintCompare.classify(run.findings, baselineEntries(root, analyzer));
  return { status: 'ok', findings: run.findings, old: split.old, new: split.new };
}

function checkFiles(root, files, opts = {}) {
  const runs = groupByAnalyzer(files).map(([analyzer, list]) => checkOne(root, analyzer, list, opts));
  const failed = runs.find(r => r.status !== 'ok');
  if (failed) return { status: failed.status, reason: failed.reason, findings: [], old: [], new: [] };
  return { status: 'ok', findings: runs.flatMap(r => r.findings), old: runs.flatMap(r => r.old), new: runs.flatMap(r => r.new) };
}

const summary = (entries, analyzer) => backlog.summaryLine(entries, NOTICE, analyzer);

function report(io, outcome) {
  if (outcome.status === 'ok') io.out(summary(outcome.entries, analyzerById(outcome.analyzer)));
  else io.err(outcome.reason);
}

function runScan(root, io, opts) {
  const outcomes = scanAll(root, opts);
  for (const o of outcomes) report(io, o);
  return outcomes.every(o => o.status === 'ok') ? 0 : 1;
}

function runCheck(root, files, io, opts) {
  const r = checkFiles(root, files, opts);
  if (r.status !== 'ok') {
    io.err(r.reason);
    return 1;
  }
  for (const f of r.new) io.out(`${f.path}:${f.line} ${f.rule} [${f.severity}] ${f.message}`);
  io.out(`Analisi statica: ${r.new.length} nuovi, ${r.old.length} vecchi.`);
  return 0;
}

const recognised = files => [...new Set(files.map(toPosix))].filter(f => analyzerFor(f));
const distinctAnalyzers = files => [...new Set(files.map(f => analyzerFor(f)))];

function compareFiles(root, files, base, opts = {}) {
  const wanted = recognised(files);
  const { analyzer = distinctAnalyzers(wanted)[0] || eslint } = opts;
  return lintCompare.compare(root, wanted, base, { ...opts, analyzer, exceptions: analyzer.exceptions, analyzeSent, readFiles });
}

function toolMissing(io, opts, analyzer = eslint) {
  const { env = process.env, home = os.homedir(), check = analyzer.check } = opts;
  const tool = check({ env, home });
  if (tool.ok) return null;
  io.err(tool.errors.join('\n'));
  return EXIT_TOOL_MISSING;
}

function runCompare(root, base, files, io, opts) {
  const wanted = recognised(files);
  const found = distinctAnalyzers(wanted);
  if (found.length > 1) {
    io.err(MIXED);
    return EXIT_USAGE;
  }
  const analyzer = found[0] || eslint;
  const missing = toolMissing(io, opts, analyzer);
  if (missing !== null) return missing;
  const r = compareFiles(root, wanted, base, { ...opts, analyzer });
  if (r.status !== 'ok') {
    io.err(r.reason);
    return 1;
  }
  io.out(JSON.stringify({ version: 1, ...analyzerHeader(analyzer), base, ...r.result }));
  return 0;
}

function parseCheckArgs(args) {
  const i = args.indexOf('--base');
  if (i < 0) return args.includes('--json') ? null : { base: null, files: args };
  const base = args[i + 1];
  const rest = args.filter((a, j) => j !== i && j !== i + 1);
  if (!BASE_HASH.test(base || '') || !rest.includes('--json')) return null;
  return { base, files: rest.filter(a => a !== '--json') };
}

function runCheckArgs(root, args, io, opts) {
  const p = parseCheckArgs(args);
  if (!p || p.files.length === 0) return null;
  return p.base ? runCompare(root, p.base, p.files, io, opts) : runCheck(root, p.files, io, opts);
}

function runExpected(args, io) {
  if (args.length > 1) return null;
  const analyzer = args.length === 0 ? eslint : analyzerById(args[0]);
  if (!analyzer) return null;
  io.out(JSON.stringify(backlog.expectedHeader(analyzer)));
  return 0;
}

function runOld(root, args, io) {
  if (args.length === 0) return null;
  const wanted = new Set(args.map(toPosix));
  const entries = backlog.loadSources(root).flatMap(src => backlog.entriesOf(src.baseline));
  for (const e of entries.filter(x => wanted.has(x.path))) io.out(`${e.path}:${e.line} ${e.rule} [${e.severity}] ${e.message} (${e.id})`);
  return 0;
}

function missingTool(analyzers, io, opts) {
  for (const analyzer of analyzers) {
    const code = toolMissing(io, opts, analyzer);
    if (code !== null) return code;
  }
  return null;
}

function runPrune(root, args, io, opts) {
  if (args.length > 0) return null;
  const missing = missingTool(backlog.withEntries(backlog.loadSources(root)).map(src => src.analyzer), io, opts);
  if (missing !== null) return missing;
  const r = backlog.prune(root, { analyze: (dir, files, analyzer) => runAnalyzer(dir, files, { ...opts, analyzer }) });
  if (r.status !== 'ok') {
    io.err(r.reason);
    return 1;
  }
  for (const u of r.unused) io.out(u);
  io.out(`Analisi statica: ${r.removed} voci tolte, ${r.entries.length} restano.`);
  return 0;
}

const COMMANDS = {
  scan: (root, args, io, opts) => (args.length === 0 ? runScan(root, io, opts) : null),
  check: runCheckArgs,
  expected: (root, args, io) => runExpected(args, io),
  old: (root, args, io) => runOld(root, args, io),
  prune: runPrune,
  groups: (root, args, io, opts) => backlog.runGroups(root, args, io, opts),
  notice: (root, args, io, opts) => (args.length === 0 ? backlog.runNotice(root, io, { home: opts.home }) : null),
};

function cli(argv, io = {}, opts = {}) {
  const out = io.out || (s => process.stdout.write(s + '\n'));
  const err = io.err || (s => process.stderr.write(s + '\n'));
  const [command, ...args] = argv;
  const { root = process.cwd() } = opts;
  const handler = Object.hasOwn(COMMANDS, command) ? COMMANDS[command] : null;
  const code = handler ? handler(root, args, { out, err }, opts) : null;
  if (code !== null) return code;
  err(USAGE);
  return 2;
}

module.exports = { normalizeLine, fingerprint, listFiles, readFiles, analyzeSent, runAnalyzer, scan, scanAll, checkFiles, compareFiles, cli };

if (require.main === module) process.exitCode = cli(process.argv.slice(2));
