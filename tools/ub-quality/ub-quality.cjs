#!/usr/bin/env node
'use strict';
// Wrapper dei tool di qualita' di ub-mode (crapper, dryer, mutator).
// Nessuna dipendenza, nessuna rete, nessuna installazione: stampa i comandi;
// esegue solo con --run e solo se i tool sono presenti.
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { SUPPORTED, TEST_PATTERN, sha256Text, stageOf } = require('../../.claude/routing/quality-receipt.cjs');

const TOOLS = ['crapper', 'dryer', 'mutator'];
const DRYER_EXT = new Set(['.clj', '.cljc', '.cljs', '.cljd', '.bb', '.java', '.go', '.ts', '.tsx', '.mts', '.cts', '.rs', '.py', '.swift']);
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const PIN_NOTE = 'Nota: se compare ImportError su `download`, nel .venv del tool eseguire: pip install "tree-sitter-language-pack<2"';

function defaultToolsDir(env = process.env) {
  return env.UB_TOOLS_DIR || path.join(os.homedir(), '.caronte', 'ub-tools');
}

function checkTools(toolsDir) {
  const missing = TOOLS.filter((t) => !fs.existsSync(path.join(toolsDir, t)));
  return { ok: missing.length === 0, missing };
}

function isRelevant(file) {
  return SUPPORTED.has(path.extname(file).toLowerCase()) && !TEST_PATTERN.test(file);
}

function supportsTool(tool, file) {
  return tool !== 'dryer' || DRYER_EXT.has(path.extname(file).toLowerCase());
}

function buildPlan({ files, toolsDir, root = PROJECT_ROOT }) {
  const kept = files.filter(isRelevant);
  const skipped = files.filter((f) => !isRelevant(f));
  const notes = kept.filter((f) => !supportsTool('dryer', f)).map((f) => `dryer: non supporta ${f}`);
  const commands = TOOLS
    .map((tool) => ({ tool, bin: path.join(toolsDir, tool), cwd: root, args: kept.filter((f) => supportsTool(tool, f)) }))
    .filter((c) => c.args.length > 0);
  return { commands, skipped, notes };
}

function cloneLines(missing) {
  return missing.map((t) => `git clone https://github.com/unclebob/${t}`);
}

function formatCommand(c) {
  return `${c.bin} ${c.args.join(' ')}`;
}

function describeSkipped(skipped) {
  return skipped.map((f) => `scartato (test, documentazione o estensione non supportata): ${f}`);
}

function describePlan(plan) {
  return [...describeSkipped(plan.skipped), ...plan.notes];
}

function cmdCheck(toolsDir, out) {
  const r = checkTools(toolsDir);
  if (r.ok) {
    out(`Tool presenti in ${toolsDir}`);
    out(PIN_NOTE);
    return 0;
  }
  out(`Tool mancanti in ${toolsDir}: ${r.missing.join(', ')}`);
  out(`Da eseguire a mano in ${toolsDir} (mutator richiede crapper accanto):`);
  cloneLines(r.missing).forEach(out);
  out(PIN_NOTE);
  return 1;
}

function cmdPlan(files, toolsDir, out) {
  const plan = buildPlan({ files, toolsDir });
  describePlan(plan).forEach(out);
  plan.commands.forEach((c) => out(formatCommand(c)));
  return 0;
}

const NODE_OPTIONS_MUTATOR = '--preserve-symlinks --preserve-symlinks-main';
const EPERM_HINT = 'Il mutator usa symlink: abilita la Modalita sviluppatore (Impostazioni > Sistema > Per sviluppatori) oppure assegna il privilegio "Creare collegamenti simbolici" (secpol.msc > Criteri locali > Assegnazione diritti utente) e riapri la sessione.';
const NO_SHELL_MSG = 'Impossibile eseguire: nessuna shell POSIX (sh o bash) trovata nel PATH ne in Program Files\\Git. Installa Git for Windows.';

function defaultDeps() {
  return { spawn: spawnSync, platform: process.platform, exists: fs.existsSync };
}

function parseRunArgs(args) {
  const files = [];
  let testCommand;
  let receipt;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--test-command') testCommand = args[++i];
    else if (args[i] === '--receipt') receipt = args[++i];
    else files.push(args[i]);
  }
  return { files, testCommand, receipt };
}

function shellCandidates(env) {
  const w = path.win32;
  const fromPath = (env.PATH || env.Path || '').split(path.delimiter).filter(Boolean)
    .filter((d) => !/system32/i.test(d))
    .flatMap((d) => [w.join(d, 'sh.exe'), w.join(d, 'bash.exe')]);
  const pf = env.ProgramFiles || 'C:\\Program Files';
  return [...fromPath, w.join(pf, 'Git', 'bin', 'sh.exe'), w.join(pf, 'Git', 'usr', 'bin', 'sh.exe')];
}

function findShell(env, exists) {
  return shellCandidates(env).find((p) => exists(p)) || null;
}

function buildInvocation(c, { platform, shell, testCommand, env }) {
  const isMutator = c.tool === 'mutator';
  const args = isMutator && testCommand ? ['--test-command', testCommand, ...c.args] : c.args;
  const childEnv = isMutator ? { ...env, NODE_OPTIONS: NODE_OPTIONS_MUTATOR } : env;
  if (platform === 'win32') return { cmd: shell, args: [path.join(c.bin, c.tool), ...args], env: childEnv };
  return { cmd: path.join(c.bin, c.tool), args, env: childEnv };
}

function isEperm(res) {
  return (res.error && res.error.code === 'EPERM') || /EPERM/.test(String(res.stderr || ''));
}

function failureReason(tool, res) {
  if (res.error) return `${tool}: errore di avvio (${res.error.message})`;
  if (res.status === null || res.status === undefined) return `${tool}: terminato senza codice di uscita (${res.signal || 'segnale sconosciuto'})`;
  return null;
}

function stdioFor(c, ctx) {
  if (ctx.logDir) return ['inherit', 'pipe', 'pipe'];
  return c.tool === 'mutator' ? ['inherit', 'inherit', 'pipe'] : 'inherit';
}

const textOf = (value) => (typeof value === 'string' ? value : '');

function saveLog(tool, res, ctx) {
  const stdout = textOf(res.stdout);
  fs.writeFileSync(path.join(ctx.logDir, `${tool}.log`), stdout + textOf(res.stderr));
  if (stdout) ctx.out(stdout.replace(/\n$/, ''));
}

function relay(c, res, ctx) {
  if (textOf(res.stderr)) process.stderr.write(res.stderr);
  if (ctx.logDir) saveLog(c.tool, res, ctx);
}

function runTool(c, ctx) {
  const inv = buildInvocation(c, ctx);
  ctx.out(`> ${formatCommand(c)}`);
  const res = ctx.spawn(inv.cmd, inv.args, { cwd: c.cwd, stdio: stdioFor(c, ctx), env: inv.env, encoding: 'utf8', ...(ctx.logDir ? { maxBuffer: 1 << 28 } : {}) });
  relay(c, res, ctx);
  const reason = failureReason(c.tool, res);
  if (reason) ctx.out(reason);
  if (c.tool === 'mutator' && isEperm(res)) ctx.out(EPERM_HINT);
  if (ctx.results) ctx.results[c.tool] = reason ? null : res.status;
  return reason ? 1 : res.status;
}

// ---- ricevuta di qualita' (--receipt) ----

const rawSha = (data) => crypto.createHash('sha256').update(data).digest('hex');
const shortSha = (text) => rawSha(text).slice(0, 12);
const toPosix = (p) => String(p).replace(/\\/g, '/').replace(/\/+$/, '');

const edn = {
  str(text, key) {
    const m = new RegExp(`:${key}\\s+"((?:[^"\\\\]|\\\\.)*)"`).exec(text);
    return m ? m[1] : null;
  },
  num(text, key) {
    const m = new RegExp(`:${key}\\s+(-?\\d+(?:\\.\\d+)?)`).exec(text);
    return m ? Number(m[1]) : null;
  },
};

function parseCrapEdn(text) {
  return (String(text).match(/\{[^{}]*:crap\s[^{}]*\}/g) || [])
    .map((m) => ({ name: edn.str(m, 'name'), namespace: edn.str(m, 'namespace'), crap: edn.num(m, 'crap') }))
    .filter((e) => e.name !== null && e.crap !== null);
}

function decodeKey(raw) {
  try {
    const key = JSON.parse(`"${raw}"`);
    const parts = JSON.parse(key);
    return Array.isArray(parts) && parts.length >= 5 ? { key, parts } : null;
  } catch {
    return null;
  }
}

function parseOutcomes(text) {
  return [...text.matchAll(/"((?:[^"\\]|\\.)*)"\s+:([\w-]+)/g)].flatMap(([, raw, result]) => {
    const k = decodeKey(raw);
    if (!k) return [];
    const [file, , form, start, end] = k.parts;
    return [{ key: k.key, file, form, start, end, result }];
  });
}

function parseForms(text) {
  const count = (m, key) => edn.num(m, key) ?? 0;
  return (text.match(/\{:id\s+"[^"]*"[^{}]*\}/g) || []).map((m) => ({
    id: edn.str(m, 'id'),
    line: edn.num(m, 'line'),
    endLine: edn.num(m, 'end-line'),
    killed: count(m, 'killed'),
    survived: count(m, 'survived'),
    uncovered: count(m, 'uncovered'),
    sites: count(m, 'sites'),
  }));
}

function parseMutateEdn(text) {
  const t = String(text);
  return {
    source: edn.str(t, 'source'),
    namespace: edn.str(t, 'namespace'),
    testedAt: edn.str(t, 'tested-at'),
    forms: parseForms(t),
    outcomes: parseOutcomes(t),
  };
}

function listEdn(dir) {
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => n.endsWith('.edn')).map((n) => path.join(dir, n)) : [];
}

function loadMutateDocs(root, startedAt) {
  return listEdn(path.join(root, '.metrics', 'mutate'))
    .map((f) => parseMutateEdn(fs.readFileSync(f, 'utf8')))
    .filter((d) => Date.parse(d.testedAt) >= startedAt - 1000);
}

function loadCrap(root) {
  const single = path.join(root, '.metrics', 'crap.edn');
  const files = fs.existsSync(single) ? [single] : listEdn(path.join(root, '.metrics', 'crap'));
  return files.flatMap((f) => parseCrapEdn(fs.readFileSync(f, 'utf8')));
}

const namespaceOf = (rel) => rel.replace(/\.[^./\\]+$/, '').replace(/[\\/]/g, '.');

function formLines(docs, id) {
  const form = docs.flatMap((d) => d.forms).find((f) => f.id === id);
  return { line: form ? form.line : null, endLine: form ? form.endLine : null };
}

function crapOf(crapAll, docs, rel) {
  const names = new Set(docs.map((d) => d.namespace).filter(Boolean));
  if (names.size === 0) names.add(namespaceOf(rel));
  return crapAll
    .filter((e) => names.has(e.namespace))
    .map((e) => ({ file: rel, name: e.name, ...formLines(docs, `defn/${e.name}`), crap: e.crap }));
}

function survivorsOf(docs) {
  return docs.flatMap((d) => d.outcomes
    .filter((o) => o.result === 'survived')
    .map((o) => ({ id: shortSha(o.key), file: d.source, form: o.form, start: o.start, end: o.end, ...formLines([d], o.form) })));
}

function uncoveredOf(docs) {
  return docs.flatMap((d) => d.forms
    .filter((f) => f.uncovered > 0)
    .map((f) => ({ id: shortSha(`uncovered\n${d.source}\n${f.id}`), file: d.source, form: f.id, line: f.line, endLine: f.endLine, count: f.uncovered })));
}

function receiptForFile(rel, allDocs, crapAll) {
  const docs = allDocs.filter((d) => d.source === rel);
  return {
    crap: crapOf(crapAll, docs, rel),
    survivors: docs.length ? survivorsOf(docs) : [{ id: 'missing', file: rel, form: null }],
    uncovered: uncoveredOf(docs),
  };
}

function toolEntry(root, base, tool, exit) {
  const log = `${base}/logs/${tool}.log`;
  return { exit, log, logSha256: rawSha(fs.readFileSync(path.resolve(root, log))) };
}

function fileEntries(root, files) {
  return files
    .filter((f) => fs.existsSync(path.join(root, f)))
    .map((f) => ({ path: f, test: TEST_PATTERN.test(f), sha256: sha256Text(fs.readFileSync(path.join(root, f))) }));
}

// Fase in un manifest; altrimenti, con cartella assoluta (piano di delivery), l'id e' la cartella del piano.
function stageIdOf(root, dir) {
  try {
    return stageOf(root, dir).id;
  } catch (e) {
    if (!path.isAbsolute(dir)) throw e;
    return path.basename(path.dirname(dir));
  }
}

function buildReceipt(root, dir, { files, testCommand, results, startedAt, finishedAt = Date.now() }) {
  const base = `${toPosix(dir)}/output`;
  const rels = files.map(toPosix);
  const docs = loadMutateDocs(root, startedAt);
  const crapAll = loadCrap(root);
  const per = rels.filter(isRelevant).map((rel) => receiptForFile(rel, docs, crapAll));
  const lcovLog = `${base}/logs/lcov.info`;
  return {
    version: 1,
    stage: stageIdOf(root, dir),
    createdAt: new Date(finishedAt).toISOString(),
    startedAt: new Date(startedAt).toISOString(),
    finishedAt: new Date(finishedAt).toISOString(),
    testCommand,
    files: fileEntries(root, rels),
    coverage: { log: lcovLog, sha256: rawSha(fs.readFileSync(path.resolve(root, lcovLog))) },
    tools: Object.fromEntries(Object.entries(results).map(([tool, exit]) => [tool, toolEntry(root, base, tool, exit)])),
    crap: per.flatMap((p) => p.crap),
    survivors: per.flatMap((p) => p.survivors),
    uncovered: per.flatMap((p) => p.uncovered),
  };
}

function testFilesOf(testCommand) {
  const tokens = String(testCommand || '').trim().split(/\s+/);
  return tokens[0] === 'node' && tokens[1] === '--test' && tokens.length > 2 ? tokens.slice(2) : null;
}

function coverageArgs(tests) {
  return ['--test', '--experimental-test-coverage', '--test-reporter=lcov', '--test-reporter-destination=coverage/lcov.info', ...tests];
}

function generateLcov(root, tests, ctx) {
  const lcov = path.join(root, 'coverage', 'lcov.info');
  fs.rmSync(lcov, { force: true });
  fs.mkdirSync(path.dirname(lcov), { recursive: true });
  const { NODE_TEST_CONTEXT: _ignorato, ...base } = ctx.env;
  const env = { ...base, NODE_OPTIONS: NODE_OPTIONS_MUTATOR };
  const res = ctx.spawn(process.execPath, coverageArgs(tests), { cwd: root, stdio: 'inherit', env });
  return res.status === 0 && fs.existsSync(lcov) && fs.statSync(lcov).size > 0;
}

function withCoverageDir(root, fn) {
  const covDir = path.join(root, 'coverage');
  const created = !fs.existsSync(covDir);
  try {
    return fn();
  } finally {
    fs.rmSync(path.join(covDir, 'lcov.info'), { force: true });
    if (created) fs.rmSync(covDir, { recursive: true, force: true });
  }
}

// Evita che crapper usi un risultato di un'esecuzione precedente.
function removeStaleCrap(root) {
  fs.rmSync(path.join(root, '.metrics', 'crap.edn'), { force: true });
  fs.rmSync(path.join(root, '.metrics', 'crap'), { recursive: true, force: true });
}

function writeAtomic(file, text) {
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

function collectReceipt(plan, ctx, o, tests) {
  const startedAt = Date.now();
  if (!generateLcov(o.root, tests, ctx)) {
    ctx.out('copertura lcov non generata: test falliti o lcov assente');
    return 1;
  }
  removeStaleCrap(o.root);
  plan.commands.forEach((c) => runTool(c, ctx));
  if (Object.values(ctx.results).includes(null)) return 1;
  fs.copyFileSync(path.join(o.root, 'coverage', 'lcov.info'), path.join(ctx.logDir, 'lcov.info'));
  const receipt = buildReceipt(o.root, o.receipt, { files: o.files, testCommand: o.testCommand, results: ctx.results, startedAt });
  writeAtomic(path.resolve(o.root, o.receipt, 'output', 'quality.json'), `${JSON.stringify(receipt, null, 2)}\n`);
  ctx.out(`ricevuta: ${toPosix(o.receipt)}/output/quality.json`);
  return 0;
}

function runReceipt(plan, ctx, o) {
  const tests = testFilesOf(o.testCommand);
  if (!tests) {
    ctx.out('--receipt richiede --test-command "node --test <file...>"');
    return 2;
  }
  const logDir = path.resolve(o.root, o.receipt, 'output', 'logs');
  fs.mkdirSync(logDir, { recursive: true });
  const rctx = { ...ctx, logDir, results: {} };
  return withCoverageDir(o.root, () => collectReceipt(plan, rctx, o, tests));
}

// ---- .metrics: non resta nella root del progetto ----

const METRICS = '.metrics';
const CARONTE_DIR = '.caronte';
const METRICS_MARK = '# Dati locali di Caronte: non versionare.\n*\n';

const attempt = (fn) => {
  try {
    fn();
    return undefined;
  } catch (e) {
    return e;
  }
};

const warnMetrics = (out, e) => out(`avviso: ${METRICS} non gestita (${e.code})`);

function isMarked(f, dir) {
  return attempt(() => {
    if (f.readFileSync(path.join(dir, '.gitignore'), 'utf8') !== METRICS_MARK) throw new Error('marcatore diverso');
  }) === undefined;
}

function isDir(f, p) {
  try {
    return f.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function markMetrics(f, dir) {
  if (!isMarked(f, dir)) f.writeFileSync(path.join(dir, '.gitignore'), METRICS_MARK);
}

function resumeMetrics(f, dir, cache, out) {
  const e = f.existsSync(cache) ? attempt(() => f.renameSync(cache, dir)) : undefined;
  if (e) warnMetrics(out, e);
  if (!f.existsSync(dir)) f.mkdirSync(dir);
}

// Ritorna true se la cartella e' nostra (assente o con il marcatore).
function prepareMetrics(f, root, out) {
  const dir = path.join(root, METRICS);
  if (f.existsSync(dir) && !isMarked(f, dir)) return false;
  const e = attempt(() => {
    if (!f.existsSync(dir)) resumeMetrics(f, dir, path.join(root, CARONTE_DIR, METRICS), out);
    markMetrics(f, dir);
  });
  if (e) warnMetrics(out, e);
  return true;
}

function parkMetrics(f, root, dir) {
  const home = path.join(root, CARONTE_DIR);
  const gone = { recursive: true, force: true, maxRetries: 3 };
  if (isDir(f, home)) {
    const cache = path.join(home, METRICS);
    f.rmSync(cache, gone);
    f.renameSync(dir, cache);
  } else f.rmSync(dir, gone);
}

function finishMetrics(f, root, out) {
  const dir = path.join(root, METRICS);
  if (!f.existsSync(dir)) return;
  const e = attempt(() => {
    markMetrics(f, dir);
    parkMetrics(f, root, dir);
  });
  if (!e) return;
  attempt(() => f.existsSync(dir) && markMetrics(f, dir));
  warnMetrics(out, e);
}

function withMetricsDir(root, fn, out, f = fs) {
  const owned = prepareMetrics(f, root, out);
  try {
    return fn();
  } finally {
    if (owned) finishMetrics(f, root, out);
  }
}

// Ritorna la shell (o null) se i prerequisiti ci sono, false altrimenti.
function preflight(toolsDir, env, deps, out) {
  const r = checkTools(toolsDir);
  if (!r.ok) {
    out(`Impossibile eseguire: tool mancanti (${r.missing.join(', ')}). Usa --check.`);
    cloneLines(r.missing).forEach(out);
    return false;
  }
  const shell = deps.platform === 'win32' ? findShell(env, deps.exists) : null;
  if (deps.platform === 'win32' && !shell) {
    out(NO_SHELL_MSG);
    return false;
  }
  return shell;
}

function cmdRun(files, toolsDir, out, { testCommand, receipt, env = process.env, deps = defaultDeps() } = {}) {
  const shell = preflight(toolsDir, env, deps, out);
  if (shell === false) return 1;
  const root = deps.root || PROJECT_ROOT;
  const plan = buildPlan({ files, toolsDir, root });
  describePlan(plan).forEach(out);
  const ctx = { out, spawn: deps.spawn, platform: deps.platform, shell, testCommand, env };
  const run = () => (receipt
    ? runReceipt(plan, ctx, { receipt, files, testCommand, root })
    : plan.commands.reduce((worst, c) => Math.max(worst, runTool(c, ctx)), 0));
  return withMetricsDir(root, run, out, deps.fs);
}

function main(argv, env = process.env, out = (s) => console.log(s), deps = defaultDeps()) {
  const [mode, ...rest] = argv;
  const toolsDir = defaultToolsDir(env);
  const { files, testCommand, receipt } = parseRunArgs(rest);
  const modes = {
    '--check': () => cmdCheck(toolsDir, out),
    '--plan': () => cmdPlan(files, toolsDir, out),
    '--run': () => cmdRun(files, toolsDir, out, { testCommand, receipt, env, deps }),
  };
  if (!modes[mode]) {
    out('Uso: ub-quality.cjs --check | --plan <file...> | --run [--test-command "<cmd>"] [--receipt <dir-fase>] <file...>');
    return 2;
  }
  return modes[mode]();
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { buildPlan, checkTools, defaultToolsDir, main, findShell, buildInvocation, parseRunArgs, parseCrapEdn, parseMutateEdn, buildReceipt };
