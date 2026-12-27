'use strict';
// Impronta stabile dei problemi, elenco dei file, runner protetto, scansione e controllo dei file.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const lintTools = require('./lint-tools.cjs');
const rules = require('./eslint-rules.cjs');
const { analyzerFor } = require('./analyzers.cjs');
const lintCompare = require('./lint-compare.cjs');
const backlog = require('./lint-backlog.cjs');

const RUNNER = path.join(__dirname, 'eslint-runner.cjs');
const BASELINE = path.join('.caronte', 'lint', 'eslint-baseline.json');
const MAX_BUFFER = 256 * 1024 * 1024;
const EXCLUDED = /(^|\/)(node_modules|dist|build|coverage|vendor)\/|\.min\.js$/;
const USAGE = 'uso: lint.cjs scan | check <file...> | check --base <sha> --json <file...> | expected | old <file...> | prune | groups [--max N] | notice';
const BASE_HASH = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/i;
const EXIT_TOOL_MISSING = 3;
const NOTICE = 'Si correggono quando uno sviluppo tocca quei file.';
const DEFAULT_SEVERITY = 'media';

const { toPosix, readJson } = backlog;
const normalizeLine = s => s.replace(/\r\n/g, '\n').trim().replace(/[ \t]+/g, ' ');
function compare(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}
const sha256 = text => crypto.createHash('sha256').update(text).digest('hex');
const severityOf = ruleId => (rules.RULES[ruleId] && rules.RULES[ruleId].severity) || DEFAULT_SEVERITY;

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

function toEntry({ f, text, k }) {
  const fatal = f.ruleId === 'fatal';
  const id = fatal ? `fatal:${f.path}` : sha256(['eslint', f.ruleId, f.path, text, k].join('\0')).slice(0, 16);
  return { id, rule: f.ruleId, severity: fatal ? 'alta' : severityOf(f.ruleId), path: f.path, line: f.line, message: f.message };
}

function byEntryOrder(a, b) {
  return compare(a.path, b.path) || a.line - b.line || compare(a.rule, b.rule) || compare(a.id, b.id);
}

function fingerprint(findings, textsByPath) {
  return withOrdinals(findings, textsByPath).map(toEntry).sort(byEntryOrder);
}

function listFiles(root, spawn = spawnSync) {
  const r = spawn('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: MAX_BUFFER });
  if (r.error || r.status !== 0) {
    const why = r.error ? r.error.code || r.error.message : `uscita ${r.status}`;
    throw new Error(`elenco dei file non disponibile: git ls-files ${why}`);
  }
  const names = String(r.stdout || '').split('\0').filter(Boolean).map(toPosix);
  return names.filter(n => rules.LINT_FILE.test(n) && !EXCLUDED.test(n)).sort(compare);
}

function readFiles(root, files) {
  const sent = [];
  const fatal = [];
  for (const rel of files) {
    try {
      sent.push({ path: toPosix(rel), text: fs.readFileSync(path.join(root, rel), 'utf8') });
    } catch (e) {
      fatal.push({ path: rel, ruleId: 'fatal', line: 1, column: 1, message: `file non leggibile: ${e.code || e.message}` });
    }
  }
  return { sent, fatal };
}

function notRun(reason, findings = []) {
  return { status: 'non eseguito', reason, findings };
}

function parseOutput(r) {
  if (r.error) return { reason: `runner non completato: ${r.error.code || r.error.message}` };
  if (r.status !== 0) return { reason: `runner terminato con uscita ${r.status}` };
  try {
    const list = JSON.parse(r.stdout);
    return Array.isArray(list) ? { list } : { reason: 'uscita del runner non valida: atteso un elenco' };
  } catch {
    return { reason: 'uscita del runner non JSON' };
  }
}

function analyzeSent(root, sent, opts = {}) {
  const { env = process.env, home = os.homedir(), spawn = spawnSync, check = lintTools.check, timeoutMs = 120000, fatal = [] } = opts;
  const tool = check({ env, home });
  if (!tool.ok) return notRun(tool.errors.join('\n'));
  const input = JSON.stringify({ toolsDir: tool.dir, root, files: sent });
  const r = spawn(process.execPath, [RUNNER], { input, encoding: 'utf8', timeout: timeoutMs, maxBuffer: MAX_BUFFER });
  const out = parseOutput(r);
  if (out.reason) return notRun(out.reason);
  const texts = Object.fromEntries(sent.map(s => [s.path, s.text]));
  return { status: 'ok', findings: fingerprint([...out.list, ...fatal], texts), analyzed: sent.length + fatal.length };
}

function runAnalyzer(root, files, opts = {}) {
  const { sent, fatal } = readFiles(root, files);
  return analyzeSent(root, sent, { ...opts, fatal });
}

const analyzerHeader = () => ({ analyzer: 'eslint', tool: backlog.toolId(), rulesSha256: rules.rulesSha256() });

function isCurrent(existing, header) {
  return Boolean(existing) && existing.version === 1 && existing.tool === header.tool && existing.rulesSha256 === header.rulesSha256;
}

function analyzeAll(root, opts) {
  const spawn = opts.spawn || spawnSync;
  try {
    return runAnalyzer(root, listFiles(root, spawn), { ...opts, spawn });
  } catch (e) {
    return notRun(e.message);
  }
}

function scan(root, opts = {}) {
  const run = analyzeAll(root, opts);
  if (run.status !== 'ok') return { written: false, count: 0, entries: [], status: run.status, reason: run.reason };
  const header = { version: 1, ...analyzerHeader() };
  const file = path.join(root, BASELINE);
  const existing = readJson(file);
  if (isCurrent(existing, header) && Array.isArray(existing.entries)) {
    return { written: false, count: existing.entries.length, entries: existing.entries, status: 'ok' };
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ ...header, files: run.analyzed, entries: run.findings }, null, 2) + '\n');
  return { written: true, count: run.findings.length, entries: run.findings, status: 'ok' };
}

function baselineIds(root) {
  const base = readJson(path.join(root, BASELINE));
  return new Set(base && Array.isArray(base.entries) ? base.entries.map(e => e.id) : []);
}

function checkFiles(root, files, opts = {}) {
  const run = runAnalyzer(root, files.filter(f => analyzerFor(toPosix(f))), opts);
  if (run.status !== 'ok') return { status: run.status, reason: run.reason, findings: [], old: [], new: [] };
  const ids = baselineIds(root);
  return {
    status: 'ok',
    findings: run.findings,
    old: run.findings.filter(f => ids.has(f.id)),
    new: run.findings.filter(f => !ids.has(f.id)),
  };
}

const summary = entries => backlog.summaryLine(entries, NOTICE);

function runScan(root, io, opts) {
  const r = scan(root, opts);
  if (r.status !== 'ok') {
    io.err(r.reason);
    return 1;
  }
  io.out(summary(r.entries));
  return 0;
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

function compareFiles(root, files, base, opts = {}) {
  const wanted = [...new Set(files.map(toPosix))].filter(f => analyzerFor(f));
  return lintCompare.compare(root, wanted, base, { ...opts, analyzeSent, readFiles });
}

function toolMissing(io, opts) {
  const { env = process.env, home = os.homedir(), check = lintTools.check } = opts;
  const tool = check({ env, home });
  if (tool.ok) return null;
  io.err(tool.errors.join('\n'));
  return EXIT_TOOL_MISSING;
}

function runCompare(root, base, files, io, opts) {
  const missing = toolMissing(io, opts);
  if (missing !== null) return missing;
  const r = compareFiles(root, files, base, opts);
  if (r.status !== 'ok') {
    io.err(r.reason);
    return 1;
  }
  io.out(JSON.stringify({ version: 1, ...analyzerHeader(), base, ...r.result }));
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
  if (args.length > 0) return null;
  io.out(JSON.stringify(backlog.expectedHeader()));
  return 0;
}

function runOld(root, args, io) {
  if (args.length === 0) return null;
  const wanted = new Set(args.map(toPosix));
  const base = readJson(path.join(root, BASELINE));
  const entries = base && Array.isArray(base.entries) ? base.entries : [];
  for (const e of entries.filter(x => wanted.has(x.path))) io.out(`${e.path}:${e.line} ${e.rule} [${e.severity}] ${e.message} (${e.id})`);
  return 0;
}

function runPrune(root, args, io, opts) {
  if (args.length > 0) return null;
  const missing = toolMissing(io, opts);
  if (missing !== null) return missing;
  const r = backlog.prune(root, { analyze: (dir, files) => runAnalyzer(dir, files, opts) });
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

module.exports = { normalizeLine, fingerprint, listFiles, readFiles, analyzeSent, runAnalyzer, scan, checkFiles, compareFiles, cli };

if (require.main === module) process.exitCode = cli(process.argv.slice(2));
