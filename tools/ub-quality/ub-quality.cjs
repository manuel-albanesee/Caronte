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
const { SUPPORTED, TEST_PATTERN, sha256Text, stageOf, fingerprint, parseDryEdn, dryPairId } = require('../../.claude/routing/quality-receipt.cjs');

const { cleanStale } = require('./bail-runner.cjs');
const rules = require('../../.claude/routing/rules.cjs');
const runners = require('../../.claude/routing/runners.cjs');

const TOOLS = ['crapper', 'dryer', 'mutator'];
const DRYER_EXT = new Set(['.clj', '.cljc', '.cljs', '.cljd', '.bb', '.java', '.go', '.js', '.cjs', '.mjs', '.jsx', '.ts', '.tsx', '.mts', '.cts', '.rs', '.py', '.swift']);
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

const LINT_TOOLS = path.join(__dirname, '..', 'static-analysis', 'lint-tools.cjs'); // tools/static-analysis/lint-tools.cjs
const LINT_INSTALL = 'node tools/static-analysis/lint-tools.cjs install';

// Solo una riga: l'esito di --check dipende dai tre strumenti ub.
function staticAnalysisLine() {
  if (!fs.existsSync(LINT_TOOLS)) return 'Analisi statica assente: tools/static-analysis; aggiorna il kit Caronte';
  const res = spawnSync(process.execPath, [LINT_TOOLS, 'check'], { encoding: 'utf8', timeout: 30000 });
  return res.status === 0 ? null : `Analisi statica mancante: esegui ${LINT_INSTALL}`;
}

function cmdCheck(toolsDir, out) {
  const r = checkTools(toolsDir);
  const line = staticAnalysisLine();
  if (r.ok) {
    out(`Tool presenti in ${toolsDir}`);
    if (line) out(line);
    out(PIN_NOTE);
    return 0;
  }
  out(`Tool mancanti in ${toolsDir}: ${r.missing.join(', ')}`);
  out(`Da eseguire a mano in ${toolsDir} (mutator richiede crapper accanto):`);
  cloneLines(r.missing).forEach(out);
  if (line) out(line);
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
  let workers;
  const flags = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--test-command') testCommand = args[++i];
    else if (args[i] === '--receipt') receipt = args[++i];
    else if (args[i] === '--workers') workers = args[++i];
    else if (args[i] === '--all-tests') flags.allTests = true;
    else if (args[i] === '--full') flags.full = true;
    else files.push(args[i]);
  }
  return { files, testCommand, receipt, ...(workers === undefined ? {} : { workers }), ...flags };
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

const PY_HEAD = /^python3?(?=\s)/;

// Il mutator lancia da solo il comando dei test: la prima parola diventa l'interprete vero.
function withInterpreter(command, python) {
  if (!python || typeof command !== 'string') return command;
  return command.replace(PY_HEAD, () => python.interpreter);
}

function buildInvocation(c, { platform, shell, testCommand: ctxCommand, env, workers, python }) {
  const isMutator = c.tool === 'mutator';
  const testCommand = withInterpreter(c.testCommand || ctxCommand, python);
  const lead = isMutator && testCommand ? ['--test-command', testCommand] : [];
  const cap = isMutator && workers ? ['--max-workers', String(workers)] : [];
  const args = [...lead, ...cap, ...c.args];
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
  if (ctx.logDir) saveLog(c.logName || c.tool, res, ctx);
}

function runTool(c, ctx) {
  const inv = buildInvocation(c, ctx);
  ctx.out(`> ${formatCommand(c)}`);
  const res = ctx.spawn(inv.cmd, inv.args, { cwd: c.cwd, stdio: stdioFor(c, ctx), env: inv.env, encoding: 'utf8', ...(ctx.logDir ? { maxBuffer: 1 << 28 } : {}) });
  relay(c, res, ctx);
  ctx.lastRes = res;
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

function loadMutateDocs(root) {
  return listEdn(path.join(root, '.metrics', 'mutate')).map((f) => parseMutateEdn(fs.readFileSync(f, 'utf8')));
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

function fileEntries(root, files, mutations = {}) {
  return files
    .filter((f) => fs.existsSync(path.join(root, f)))
    .map((f) => ({ path: f, test: TEST_PATTERN.test(f), sha256: sha256Text(fs.readFileSync(path.join(root, f))), ...(mutations[f] ? { mutation: mutations[f] } : {}) }));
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

function buildReceipt(root, dir, { files, testCommand, results, startedAt, finishedAt = Date.now(), mutations = {}, dry = null, typecheck = null, lint = null, lintPython = null, lintJava = null, python = null, java = null, coverage = null }) {
  const base = `${toPosix(dir)}/output`;
  const rels = files.map(toPosix);
  const docs = loadMutateDocs(root).filter((d) => mutations[d.source]);
  const crapAll = loadCrap(root);
  const per = rels.filter(isRelevant).map((rel) => receiptForFile(rel, docs, crapAll));
  const lcovLog = `${base}/logs/lcov.info`;
  return {
    version: 2,
    host: { cpus: os.cpus().length, loadavg: os.loadavg() },
    stage: stageIdOf(root, dir),
    createdAt: new Date(finishedAt).toISOString(),
    startedAt: new Date(startedAt).toISOString(),
    finishedAt: new Date(finishedAt).toISOString(),
    testCommand,
    files: fileEntries(root, rels, mutations),
    coverage: coverage || { log: lcovLog, sha256: rawSha(fs.readFileSync(path.resolve(root, lcovLog))) },
    tools: Object.fromEntries(Object.entries(results).map(([tool, exit]) => [tool, toolEntry(root, base, tool, exit)])),
    ...(dry ? { dry } : {}),
    ...(typecheck ? { typecheck } : {}),
    ...(lint ? { lint } : {}),
    ...(lintPython ? { lintPython } : {}),
    ...(lintJava ? { lintJava } : {}),
    ...(python ? { python } : {}),
    ...(java ? { java } : {}),
    crap: per.flatMap((p) => p.crap),
    survivors: per.flatMap((p) => p.survivors),
    uncovered: per.flatMap((p) => p.uncovered),
  };
}

const isWinRoot = (root) => /^[A-Za-z]:/.test(toPosix(root));

// Percorso relativo alla root, con "/" e senza "./" iniziale; resta com'e' se sta fuori.
// Righe SF: stessa forma per ogni runner.
function relToRoot(root, p) {
  const f = toPosix(p).replace(/^(?:\.\/)+/, '');
  const head = `${toPosix(root)}/`;
  const same = isWinRoot(root) ? f.slice(0, head.length).toLowerCase() === head.toLowerCase() : f.startsWith(head);
  return (same ? f.slice(head.length) : f).replace(/^(?:\.\/)+/, '');
}

function normalizeLcov(root, text) {
  return String(text).replace(/^SF:([^\r\n]*)/gm, (_, file) => `SF:${relToRoot(root, file)}`);
}

function normalizeLcovFile(root, lcov) {
  const text = fs.readFileSync(lcov, 'utf8');
  const fixed = normalizeLcov(root, text);
  if (fixed !== text) fs.writeFileSync(lcov, fixed);
}

const PYTHON_LCOV = ['target', 'coverage', 'python', 'lcov.info'];

// File lcov del runner: per pytest sta sotto target, per gli altri in coverage.
const lcovPath = (root, runner) => path.join(root, ...(runner === 'pytest' ? PYTHON_LCOV : ['coverage', 'lcov.info']));

// Cartelle che il run puo' creare per l'lcov, dalla piu' esterna alla piu' interna.
function coverageDirs(root, runner) {
  const parts = path.relative(root, path.dirname(lcovPath(root, runner))).split(path.sep);
  return parts.map((_, i) => path.join(root, ...parts.slice(0, i + 1)));
}

const pythonEnv = (ctx) => ({ ...ctx.env, PYTHONDONTWRITEBYTECODE: '1' });

function nodeCoverageRun(root, o, tests, ctx) {
  const { NODE_TEST_CONTEXT: _ignorato, ...base } = ctx.env;
  const env = { ...base, NODE_OPTIONS: NODE_OPTIONS_MUTATOR };
  const args = runners.coverageArgs(o.runner, tests, sourcesOf(o.files, tests), root, nodeVersionOf(ctx));
  return ctx.spawn(process.execPath, args, { cwd: root, stdio: 'inherit', env }).status === 0;
}

function pytestCoverageSteps(root, o, tests, ctx, dataFile) {
  const { run, lcov } = runners.coverageArgs('pytest', tests, sourcesOf(o.files, tests), root, null, dataFile);
  const opts = { cwd: root, stdio: 'inherit', env: pythonEnv(ctx) };
  const first = ctx.spawn(ctx.python.interpreter, run, opts);
  if (first.status === 5) {
    ctx.out(`pytest: nessun test raccolto in ${tests.join(', ')} (exit 5): controlla nome del file e selettore`);
    return false;
  }
  return first.status === 0 && ctx.spawn(ctx.python.interpreter, lcov, opts).status === 0;
}

function pytestCoverageRun(root, o, tests, ctx) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-cov-'));
  try {
    return pytestCoverageSteps(root, o, tests, ctx, path.join(dir, '.coverage'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// ---- copertura Maven: JaCoCo ----

const JAVA_COVERAGE_PARTS = [['target', 'jacoco.exec'], ['target', 'site', 'jacoco'], ['target', 'mutation-workers']];
const JACOCO_REPORT = 'target/site/jacoco/jacoco.xml';
const JAVA_MODULE = /^(?:(.*)\/)?src\/(?:main|test)\/java\//;

const moduleList = (modules) => (modules && modules.length ? modules : ['']);

// Toglie solo i prodotti di copertura dei moduli e i report surefire delle classi.
function cleanJavaCoverage(root, modules, classes) {
  moduleList(modules).forEach((m) => {
    JAVA_COVERAGE_PARTS.forEach((parts) => fs.rmSync(path.join(root, m, ...parts), { recursive: true, force: true }));
  });
  runners.cleanSurefire(root, modules, classes);
}

function surefireErrors(root, modules, classes, startMs) {
  return runners.surefireErrors(root, modules, classes, startMs);
}

function jacocoCoverage(root, modules) {
  const files = moduleList(modules).map((m) => {
    const rel = path.posix.join(toPosix(m), JACOCO_REPORT);
    const abs = path.resolve(root, rel);
    if (!fs.existsSync(abs)) throw new Error(`Report JaCoCo assente dopo il lancio: ${rel}`);
    return { path: rel, sha256: rawSha(fs.readFileSync(abs)) };
  });
  return { format: 'jacoco', files };
}

// Moduli dei test e dei sorgenti, senza doppioni; '' e' la radice.
function coverageModules(tests, files) {
  const mods = [...tests, ...files].map((f) => JAVA_MODULE.exec(toPosix(f))).filter(Boolean).map((m) => m[1] || '');
  return [...new Set(mods)].sort();
}

// Copia i report: target cambia ai giri successivi.
function saveJacocoLogs(o, ctx, cov) {
  const rel = `${toPosix(o.receipt)}/output/logs`;
  const files = cov.files.map((f, i) => {
    const log = `${rel}/jacoco-${i + 1}.xml`;
    fs.copyFileSync(path.resolve(o.root, f.path), path.resolve(o.root, log));
    return { ...f, log };
  });
  return { ...cov, files };
}

function mavenSpawn(root, tests, o, ctx) {
  const args = runners.coverageArgs('maven', tests, sourcesOf(o.files, tests), root);
  return ctx.spawn(runners.executable('maven', root), args, { cwd: root, stdio: 'inherit', env: ctx.env });
}

function mavenCoverageRun(root, o, tests, ctx) {
  const startMs = Date.now();
  const mods = coverageModules(tests, o.files.map(toPosix));
  const sel = runners.javaTestSelector(tests, root);
  cleanJavaCoverage(root, mods, sel.classes);
  if (mavenSpawn(root, tests, o, ctx).status !== 0) return false;
  const errors = surefireErrors(root, mods, sel.classes, startMs);
  errors.forEach((e) => ctx.out(e));
  if (errors.length) return false;
  try {
    ctx.coverage = saveJacocoLogs(o, ctx, jacocoCoverage(root, mods));
  } catch (e) {
    ctx.out(e.message);
    return false;
  }
  return true;
}

const COVERAGE_FAILED = { maven: 'copertura JaCoCo non generata: test falliti o report assente' };

function generateCoverage(root, o, tests, ctx) {
  return o.runner === 'maven' ? mavenCoverageRun(root, o, tests, ctx) : generateLcov(root, o, tests, ctx);
}

function generateLcov(root, o, tests, ctx) {
  const lcov = lcovPath(root, o.runner);
  fs.rmSync(lcov, { force: true });
  fs.mkdirSync(path.dirname(lcov), { recursive: true });
  const run = o.runner === 'pytest' ? pytestCoverageRun : nodeCoverageRun;
  const ok = run(root, o, tests, ctx) && fs.existsSync(lcov) && fs.statSync(lcov).size > 0;
  if (ok) normalizeLcovFile(root, lcov);
  return ok;
}

const nodeVersionOf = (ctx) => ctx.nodeVersion || process.versions.node;
// Sorgenti del piano: i file che non sono tra i test.
const sourcesOf = (files, tests) => files.map(toPosix).filter((f) => !tests.includes(f));

function withCoverageDir(root, fn, runner = 'node') {
  if (runner === 'maven') return fn();
  const created = coverageDirs(root, runner).filter((d) => !fs.existsSync(d));
  try {
    return fn();
  } finally {
    fs.rmSync(lcovPath(root, runner), { force: true });
    created.reverse().forEach((d) => fs.rmSync(d, { recursive: true, force: true }));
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

// ---- mutator per file: selezione test, modalita', cache (B) ----

const UB_TIMEOUT_FACTOR = 10;
const LINES_MAX = 8000;
const BAIL_RUNNER_REL = 'tools/ub-quality/bail-runner.cjs';
const CACHE_PARTS = ['mutate', 'ub-fp'];
const FOLLOWED = new Set(rules.FOLLOWED);
const LEAVES = new Set(rules.LEAVES);
const REQUIRE_RE = /\brequire\s*\(\s*(['"])([^'"]+)\1\s*\)|\bfrom\s+(['"])([^'"]+)\3|\bimport\s+(['"])([^'"]+)\5/g;
const escapeRe = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// require( e import( valgono come promemoria: solo l'argomento non letterale e ogni import dinamico.
const OPAQUE_TEXT = rules.OPAQUE.filter((w) => w !== 'require(' && w !== 'import(').map(escapeRe);
// Un test e' escluso solo se provato estraneo: processi figli, mock o require dinamici lo mantengono.
const OPAQUE_RE = new RegExp([...OPAQUE_TEXT, '\\brequire\\s*\\((?!\\s*([\'"])[^\'"]+\\1\\s*\\))', '\\bimport\\s*\\('].join('|'));
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const readBuf = (p) => { try { return fs.readFileSync(p); } catch { return null; } };
const isFile = (f) => { try { return fs.statSync(f).isFile(); } catch { return false; } };

// Nomi candidati per uno specificatore relativo o assoluto.
function candidateNames(base) {
  const ext = path.extname(base);
  const stem = base.slice(0, base.length - ext.length);
  const mapped = (rules.TS_MAP[ext] || []).map((x) => stem + x);
  const exts = [...rules.FOLLOWED, '.json'];
  return [base, ...mapped, ...exts.map((x) => base + x), ...exts.map((x) => path.join(base, `index${x}`))];
}

// Tutti i file esistenti che lo specificatore puo' indicare.
function resolveAll(from, spec) {
  const base = path.resolve(path.dirname(from), spec);
  return [...new Set(candidateNames(base))].filter(isFile);
}

function specsOf(text) {
  return [...text.matchAll(REQUIRE_RE)].map((m) => m[2] || m[4] || m[6]);
}

function packageName(spec) {
  const parts = spec.split('/');
  return spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}

// Un pacchetto e' provato estraneo solo se e' una cartella reale (non un link) in node_modules della root.
function isRealPackage(root, spec) {
  if (spec.startsWith('@') && !spec.includes('/')) return false;
  try {
    return fs.lstatSync(path.join(root, 'node_modules', ...packageName(spec).split('/'))).isDirectory();
  } catch { return false; }
}

const isBuiltin = (spec) => require('node:module').isBuiltin(spec);
const isPathSpec = (spec) => spec.startsWith('.') || path.isAbsolute(spec);

// true se lo specificatore non porta al sorgente ne' a un file da seguire.
function provenIrrelevant(ctx, spec) {
  return isBuiltin(spec) || isRealPackage(ctx.root, spec);
}

// Non e' file seguito: foglia nota (ignorata) o estensione sconosciuta (si tiene il test).
function unfollowedKeeps(file) {
  return !LEAVES.has(path.extname(file).toLowerCase());
}

// Candidati di uno specificatore: null se non provabile (si tiene il test), altrimenti i file da visitare.
function nextFiles(ctx, file, spec) {
  if (!isPathSpec(spec)) return provenIrrelevant(ctx, spec) ? [] : null;
  const found = resolveAll(file, spec);
  return found.length ? found : null;
}

function followedFile(file) { return FOLLOWED.has(path.extname(file).toLowerCase()); }

// Esito della lettura di un file seguito: {keep} oppure {next}.
function scanFile(ctx, file) {
  const buf = readBuf(file);
  if (buf === null) return { keep: true };
  const text = buf.toString('utf8');
  if (OPAQUE_RE.test(text)) return { keep: true };
  const lists = specsOf(text).map((s) => nextFiles(ctx, file, s));
  if (lists.includes(null)) return { keep: true };
  return { next: lists.flat() };
}

// true se il test puo' raggiungere il sorgente o non si puo' provare il contrario.
function mayReach(test, target, ctx = { root: path.dirname(test) }) {
  const seen = new Set();
  const todo = [test];
  while (todo.length) {
    const file = todo.pop();
    if (file === target) return true;
    if (seen.has(file)) continue;
    seen.add(file);
    if (!followedFile(file)) { if (unfollowedKeeps(file)) return true; continue; }
    const r = scanFile(ctx, file);
    if (r.keep) return true;
    todo.push(...r.next);
  }
  return false;
}

const hasRemapWord = (text) => rules.REMAP_WORDS.some((w) => text.includes(w));
const hasRelativeImport = (text) => specsOf(text).some((s) => s.startsWith('.'));
const readUtf8 = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return null; } };

function remapConfigNames(root) {
  let names = [];
  try { names = fs.readdirSync(root); } catch { return []; }
  return names.filter((n) => rules.REMAP_CONFIG.some((c) => n === c || n.startsWith(`${c}.`)));
}

function packageJestRemaps(root) {
  const text = readUtf8(path.join(root, 'package.json'));
  if (text === null) return false;
  try {
    const jest = JSON.parse(text).jest;
    return jest !== undefined && hasRemapWord(JSON.stringify(jest));
  } catch { return text.includes('"jest"') && hasRemapWord(text); }
}

// Un file vitest.workspace.* elenca progetti con config proprie: la sola presenza tiene tutti i test.
const isWorkspaceConfig = (n) => n === 'vitest.workspace' || n.startsWith('vitest.workspace.');

function configRemaps(root) {
  const fromFiles = remapConfigNames(root).some((n) => {
    if (isWorkspaceConfig(n)) return true;
    const text = readUtf8(path.join(root, n));
    return text === null || hasRemapWord(text) || hasRelativeImport(text);
  });
  return fromFiles || packageJestRemaps(root);
}

// Il runner puo' caricare file che gli import non nominano: si tengono tutti i test.
function mayRemap(root, runner, flags) {
  if (runner === 'pytest' || runner === 'maven') return true;
  if (runner === 'node') return (flags || []).some((f) => rules.REMAP_FLAGS.some((r) => f.startsWith(r)));
  return configRemaps(root);
}

function selectTests(root, source, tests, opts = {}) {
  const runner = opts.runner || 'node';
  if (mayRemap(root, runner, opts.flags)) return { selected: tests, excluded: [] };
  const target = path.resolve(root, source);
  const picked = tests.filter((t) => mayReach(path.resolve(root, t), target, { root }));
  const selected = picked.length ? picked : tests;
  return { selected, excluded: tests.filter((t) => !selected.includes(t)) };
}

const stemOf = (p) => path.posix.basename(toPosix(p).toLowerCase()).replace(/\.[^.]*$/, '').replace(/[._-](test|spec)$/, '').replace(/^test_/, '');

function sizeOfTest(root, t) {
  try { return fs.statSync(path.resolve(root, t)).size; } catch { return 0; }
}

function orderTests(root, rel, tests) {
  const stem = stemOf(rel);
  const keyOf = (t) => ({ t, rank: stem !== '' && stemOf(t) === stem ? 0 : 1, size: sizeOfTest(root, t) });
  return tests.map(keyOf).sort((a, b) => a.rank - b.rank || a.size - b.size).map((x) => x.t);
}

const touches = (f, ranges) => ranges.some(([s, e]) => s <= f.endLine && e >= f.line);

function deriveLines(forms, ranges) {
  if (!Array.isArray(ranges) || forms.length === 0 || forms.some((f) => f.line == null || f.endLine == null)) return null;
  const set = new Set();
  forms
    .filter((f) => touches(f, ranges))
    .forEach((f) => { for (let l = f.line; l <= f.endLine; l++) set.add(l); });
  return set.size ? [...set].sort((a, b) => a - b) : null;
}

function testsArePrefix(root, saved, cur) {
  return Object.entries(saved || {}).every(([p, s]) => {
    const buf = cur && cur[p] ? readBuf(path.resolve(root, p)) : null;
    return buf !== null && buf.length >= s.size && rawSha(buf.subarray(0, s.size)) === s.sha256;
  });
}

function reuseOf(root, prev, fp) {
  if (sameJson(prev, fp)) return { kind: 'same', previous: prev };
  const { tests: pt, ...pr } = prev;
  const { tests: ct, ...cr } = fp;
  return sameJson(pr, cr) && testsArePrefix(root, pt, ct) ? { kind: 'test-prefix', previous: prev } : null;
}

const linesCsv = (lines) => lines.join(',');
const coveredBy = (saved, lines) => saved === null || (lines || []).every((l) => saved.includes(l));
const FULL = { mode: 'full', lines: null, reuse: null };

const staleSource = (prev, fp, reuse) => prev && prev.source === fp.source && !reuse;

function linesPlan(lines) {
  return lines && linesCsv(lines).length <= LINES_MAX ? { mode: 'lines', lines, reuse: null } : FULL;
}

function planFrom({ root, ranges, fp, saved, forms }) {
  const prev = saved && saved.fingerprint;
  const lines = deriveLines(forms, ranges);
  const reuse = prev ? reuseOf(root, prev, fp) : null;
  if (reuse && coveredBy(saved.lines, lines)) return { mode: 'incremental', lines: saved.lines, reuse };
  return staleSource(prev, fp, reuse) ? FULL : linesPlan(lines);
}

function planMode({ root, full, ranges, fp, saved, forms }) {
  if (full || !Array.isArray(ranges) || fp === null) return FULL;
  return planFrom({ root, ranges, fp, saved, forms });
}

function mutatorArgs(p, rel) {
  const lines = p.lines ? ['--lines', linesCsv(p.lines)] : [];
  const base = p.mode === 'incremental' ? ['--since-last-run'] : ['--mutate-all'];
  return ['--use-existing-coverage', ...base, ...lines, rel];
}

function timeoutsOf(bailText, canonical) {
  if (canonical) return null;
  const lines = String(bailText).split('\n').map((l) => l.trim().split(/\s+/));
  const ended = new Set(lines.filter((p) => p[0] === 'end').map((p) => p[1]));
  return lines.filter((p) => p[0] === 'start' && !ended.has(p[1])).length;
}

function cacheOf(root, spawn) {
  if (fs.existsSync(path.join(root, CARONTE_DIR))) return { shared: true };
  const res = spawn('git', ['rev-parse', '--git-common-dir'], { cwd: root, encoding: 'utf8' });
  const out = res && res.status === 0 ? textOf(res.stdout).trim() : '';
  return out ? { dir: path.join(path.resolve(root, out), 'caronte-ub-quality') } : null;
}

function syncParts(from, to) {
  CACHE_PARTS.filter((p) => fs.existsSync(path.join(from, p))).forEach((p) => fs.cpSync(path.join(from, p), path.join(to, p), { recursive: true, dereference: true }));
}

const stateFile = (root, rel) => path.join(root, METRICS, 'ub-fp', `${namespaceOf(rel)}.json`);

function readState(root, rel) {
  try { return JSON.parse(fs.readFileSync(stateFile(root, rel), 'utf8')); } catch { return null; }
}

function writeState(root, rel, state) {
  fs.mkdirSync(path.dirname(stateFile(root, rel)), { recursive: true });
  fs.writeFileSync(stateFile(root, rel), JSON.stringify(state));
}

function snapshotSha(root, rel) {
  const own = listEdn(path.join(root, METRICS, 'mutate')).sort()
    .map((f) => fs.readFileSync(f, 'utf8')).filter((t) => parseMutateEdn(t).source === rel);
  return rawSha(own.join('\0'));
}

function loadReview(root, receipt) {
  try {
    const doc = JSON.parse(fs.readFileSync(path.resolve(root, receipt, 'output', 'review.json'), 'utf8'));
    return Array.isArray(doc.files) ? doc.files : null;
  } catch { return null; }
}

function rangesOf(review, rel) {
  const entry = review && review.find((f) => toPosix(f.path) === rel);
  const r = entry && entry.ranges;
  const pairs = Array.isArray(r) && r.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isInteger));
  return r === 'new' || pairs ? r : null;
}

function invokeMutator(c, rel, n, p, sel, k) {
  const { ctx, root } = k;
  const cmd = { ...c, args: mutatorArgs(p, rel), testCommand: sel.command, logName: `mutator-${n}` };
  const before = snapshotSha(root, rel);
  runGuarded(cmd, ctx);
  const exit = ctx.aborted ? null : (ctx.results.mutator ?? null);
  const text = readText(fs, path.join(ctx.logDir, `mutator-${n}.log`));
  return { exit, before, after: snapshotSha(root, rel), bail: ctx.lastBail || '', text };
}

function docsOf(root, rel) {
  return loadMutateDocs(root).filter((d) => d.source === rel);
}

function startsOf(bailText) {
  return String(bailText || '').split('\n').filter((l) => l.trim().split(/\s+/)[0] === 'start').length;
}

function outcomeLinesOf(text, lines) {
  const found = [...String(text).matchAll(/^(KILLED|SURVIVED) +\S+:(\d+) /gm)].filter((m) => !lines || lines.includes(Number(m[2])));
  return { covered: found.length, survived: found.filter((m) => m[1] === 'SURVIVED').length };
}

function executedOf({ bail, text, plan, canonical }) {
  const o = outcomeLinesOf(text, plan.lines);
  const incremental = plan.mode === 'incremental';
  if (canonical) return incremental ? null : o.covered;
  const s = startsOf(bail);
  const e = s === 0 ? 0 : s - 2;
  return s !== 1 && e >= (incremental ? o.survived : o.covered) && e <= o.covered ? e : null;
}

function canonicalPlan(plan, canonical) {
  if (!canonical || plan.mode !== 'incremental') return plan;
  return Array.isArray(plan.lines) ? { mode: 'lines', lines: plan.lines, reuse: null } : FULL;
}

// Maven non scrive righe start/end: il giro vale come canonico.
function isCanonical(k, sel) {
  return k.o.runner === 'maven' || sel.command === k.o.testCommand;
}

function executedFor(k, rel, x) {
  const canonical = isCanonical(k, x.sel);
  const value = executedOf({ bail: x.run.bail, text: x.run.text, plan: x.plan, canonical });
  if (value === null) {
    const o = outcomeLinesOf(x.run.text, x.plan.lines);
    k.ctx.out(`ub-quality: executed non misurabile per ${rel}: avvii ${startsOf(x.run.bail)}, coperti ${o.covered}, sopravvissuti ${o.survived}, mode ${x.plan.mode}`);
  }
  return value;
}

const sum = (forms, key) => forms.reduce((t, f) => t + f[key], 0);

function mutationOf(k, rel, n, x) {
  const docs = docsOf(k.root, rel);
  const forms = docs.flatMap((d) => d.forms).map(({ id, line, endLine, sites, killed, survived, uncovered }) => ({ id, line, endLine, sites, killed, survived, uncovered }));
  const logPath = `${k.base}/logs/mutator-${n}.log`;
  return {
    mode: x.plan.mode,
    lines: x.plan.lines,
    fingerprint: x.fp,
    workers: k.ctx.workers,
    exit: x.run.exit,
    log: { path: logPath, sha256: rawSha(fs.readFileSync(path.resolve(k.root, logPath))) },
    command: x.sel.command,
    sites: sum(forms, 'sites'),
    killed: sum(forms, 'killed'),
    survived: sum(forms, 'survived'),
    uncovered: sum(forms, 'uncovered'),
    executed: executedFor(k, rel, x),
    forms,
    outcomes: docs.flatMap((d) => d.outcomes.map((o) => ({ id: shortSha(o.key), outcome: o.result }))),
    timeoutFactor: UB_TIMEOUT_FACTOR,
    ...(x.plan.reuse ? { reuse: x.plan.reuse } : {}),
    tests: { selected: x.sel.selected, excluded: x.sel.excluded },
    timeouts: timeoutsOf(x.run.bail, isCanonical(k, x.sel)),
    snapshot: { before: x.run.before, after: x.run.after },
  };
}

function testsFor(k, rel) {
  if (k.ctx.allTests) return { selected: k.tests, excluded: [], command: k.o.testCommand };
  const sel = selectTests(k.root, rel, k.tests, { runner: k.o.runner, flags: k.o.flags });
  if (toPosix(rel) === BAIL_RUNNER_REL) return { ...sel, selected: k.tests, excluded: [], command: k.o.testCommand };
  const selected = orderTests(k.root, rel, sel.selected);
  return { ...sel, selected, command: runners.bailCommand(k.o.runner, selected, k.root) };
}

function touchedUncovered(k, rel, plan) {
  const ranges = rangesOf(k.review, rel);
  const forms = docsOf(k.root, rel).flatMap((d) => d.forms);
  return plan.mode === 'lines' && Array.isArray(ranges) && forms
    .filter((f) => f.line == null || touches(f, ranges))
    .some((f) => f.line == null || !deriveLines([f], [[f.line, f.endLine]]).every((l) => plan.lines.includes(l)));
}

// Sonda: una run --lines 1 riscrive nello snapshot tutte le forme con line/endLine attuali.
function needsProbe({ ctx, review, rel, forms, saved, fp }) {
  if (ctx.full || !Array.isArray(rangesOf(review, rel)) || fp === null) return false;
  return forms.length === 0 || !saved || !saved.fingerprint || saved.fingerprint.source !== fp.source;
}

const isDone = (exit) => exit === 0 || exit === 3;

function probeForms(c, rel, n, sel, k) {
  const cmd = { ...c, args: mutatorArgs({ mode: 'full', lines: [1] }, rel), testCommand: sel.command, logName: `mutator-${n}-sonda` };
  runGuarded(cmd, k.ctx);
  const exit = k.ctx.aborted ? null : (k.ctx.results.mutator ?? null);
  return isDone(exit) ? docsOf(k.root, rel).flatMap((d) => d.forms) : null;
}

function invokeRetry(c, rel, n, plan, { sel, k }) {
  const run = invokeMutator(c, rel, n, plan, sel, k);
  if (k.ctx.aborted || !touchedUncovered(k, rel, plan)) return { plan, run };
  return { plan: FULL, run: invokeMutator(c, rel, n, FULL, sel, k) };
}

function firstPlan(k, rel, { forms, fp, saved, canonical }) {
  const plan = forms === null ? FULL : planMode({ root: k.root, full: k.ctx.full, ranges: rangesOf(k.review, rel), fp, saved, forms });
  return canonicalPlan(plan, canonical);
}

function mutateFile(c, rel, n, k) {
  const sel = testsFor(k, rel);
  const fp = fingerprint({ root: k.root, source: rel, tests: sel.selected, command: sel.command, timeoutFactor: UB_TIMEOUT_FACTOR, runner: k.o.runner, python: k.ctx.python, java: k.ctx.java, toolsDir: k.ctx.toolsDir, spawn: k.ctx.spawn });
  const saved = readState(k.root, rel);
  let forms = docsOf(k.root, rel).flatMap((d) => d.forms);
  if (needsProbe({ ctx: k.ctx, review: k.review, rel, forms, saved, fp })) {
    forms = probeForms(c, rel, n, sel, k);
    if (k.ctx.aborted) return { exit: null };
  }
  const first = firstPlan(k, rel, { forms, fp, saved, canonical: isCanonical(k, sel) });
  const { plan, run } = invokeRetry(c, rel, n, first, { sel, k });
  if (fp && isDone(run.exit)) writeState(k.root, rel, { fingerprint: fp, lines: plan.lines });
  return run.exit === null ? { exit: null } : mutationOf(k, rel, n, { plan, run, fp, sel });
}

function runMutators(c, ctx, o, tests) {
  const base = `${toPosix(o.receipt)}/output`;
  const k = { ctx, o, root: o.root, base, tests: tests.map(toPosix), review: loadReview(o.root, o.receipt), cache: cacheOf(o.root, ctx.spawn) };
  const metrics = path.join(o.root, METRICS);
  if (k.cache && k.cache.dir) syncParts(k.cache.dir, metrics);
  const exits = [];
  try {
    c.args.forEach((arg, i) => {
      if (ctx.aborted) return;
      const rel = toPosix(arg);
      const m = mutateFile(c, rel, i + 1, k);
      if (m.exit !== null) ctx.mutations[rel] = m;
      exits.push(m.exit);
    });
  } finally {
    if (k.cache && k.cache.dir) { fs.mkdirSync(k.cache.dir, { recursive: true }); syncParts(metrics, k.cache.dir); }
  }
  if (ctx.aborted) return;
  const logs = c.args.map((_, i) => readText(fs, path.join(ctx.logDir, `mutator-${i + 1}.log`)));
  fs.writeFileSync(path.join(ctx.logDir, 'mutator.log'), logs.join(''));
  ctx.results.mutator = exits.includes(null) ? null : Math.max(...exits);
}

// Con pytest e maven crapper legge la copertura gia' prodotta.
function crapperCommand(c, o) {
  return (o.runner === 'pytest' || o.runner === 'maven') && c.tool === 'crapper' ? { ...c, args: ['--use-existing-coverage', ...c.args] } : c;
}

function coverageStep(ctx, o, tests) {
  if (generateCoverage(o.root, o, tests, ctx)) return 0;
  ctx.out(COVERAGE_FAILED[o.runner] || 'copertura lcov non generata: test falliti o lcov assente');
  return 1;
}

// Con maven la copertura compila le classi lette da SpotBugs: gira prima del lint.
function lintAndCoverage(ctx, o, tests) {
  const steps = o.runner === 'maven' ? [coverageStep, lintPhase] : [lintPhase, coverageStep];
  for (const step of steps) {
    const code = step(ctx, o, tests);
    if (code) return code;
  }
  return 0;
}

function receiptCoverage(ctx, o) {
  if (o.runner === 'maven') return { coverage: ctx.coverage };
  fs.copyFileSync(lcovPath(o.root, o.runner), path.join(ctx.logDir, 'lcov.info'));
  return {};
}

function collectReceipt(plan, ctx, o, tests) {
  const startedAt = Date.now();
  const tc = typecheckStep(ctx, o, tests);
  if (tc.code) return tc.code;
  ctx.typecheck = tc.entry;
  const early = lintAndCoverage(ctx, o, tests);
  if (early) return early;
  removeStaleCrap(o.root);
  plan.commands.forEach((c) => {
    if (ctx.aborted) return;
    if (c.tool === 'mutator') runMutators(c, ctx, o, tests);
    else if (c.tool === 'dryer') runDryer(c, ctx, o);
    else runGuarded(crapperCommand(c, o), ctx);
  });
  if (ctx.aborted || Object.values(ctx.results).includes(null)) return 1;
  const cov = receiptCoverage(ctx, o);
  const receipt = buildReceipt(o.root, o.receipt, { ...cov, files: o.files, testCommand: o.testCommand, results: ctx.results, startedAt, mutations: ctx.mutations, dry: ctx.dry, typecheck: ctx.typecheck, lint: ctx.lint, lintPython: ctx.lintPython, lintJava: ctx.lintJava, python: ctx.python, java: ctx.java });
  writeAtomic(path.resolve(o.root, o.receipt, 'output', 'quality.json'), `${JSON.stringify(receipt, null, 2)}\n`);
  ctx.out(`ricevuta: ${toPosix(o.receipt)}/output/quality.json`);
  return 0;
}

const RECEIPT_USAGE = [
  '--receipt richiede --test-command "node --test <file...>"',
  'oppure: node node_modules/vitest/vitest.mjs run <file...> | node node_modules/jest/bin/jest.js --runInBand --runTestsByPath <file...> | python -m pytest -p no:cacheprovider <file...>',
];

const PY_PROBE = 'import sys,pytest,coverage;print(sys.version.split()[0],pytest.__version__,coverage.__version__)';
const PY_INSTALL = 'installalo nel progetto (Caronte non installa dipendenze)';

function probeFailure(py, res) {
  if (res.error) return 'interprete Python non trovato: crea .venv o rendi disponibile python3';
  const err = textOf(res.stderr);
  const missing = /No module named ['"]?(pytest|coverage)(?:\.[\w.]+)?['"]?/.exec(err);
  if (missing && missing[1] === 'pytest') return `pytest non trovato nell'interprete ${py}: ${PY_INSTALL}`;
  if (missing) return `copertura Python non disponibile: manca il modulo coverage nell'interprete ${py}; ${PY_INSTALL}`;
  const lines = err.split(/\r?\n/).filter((l) => l.trim());
  return lines[lines.length - 1] || `${py}: uscita ${res.status}`;
}

// Un solo spawn: interprete, pytest e coverage con le versioni.
function pythonProbe(ctx, root) {
  const py = runners.executable('pytest', root);
  const res = ctx.spawn(py, ['-c', PY_PROBE], { cwd: root, encoding: 'utf8', env: pythonEnv(ctx) });
  if (res.error || res.status !== 0) return { errors: [probeFailure(py, res)] };
  const [version, pytest, coverage] = textOf(res.stdout).trim().split(/\s+/);
  return { errors: [], python: { interpreter: py, version, pytest, coverage } };
}

function pythonErrors(ctx, o, parsed) {
  if (parsed.runner !== 'pytest') return [];
  const found = pythonProbe(ctx, o.root);
  ctx.python = found.python;
  return found.errors;
}

const JAVA_UNREADABLE = 'versioni di Maven o Java non leggibili';
const SPOTBUGS_FALLBACK = '4.10.5';
const lintToolsFile = () => path.join(__dirname, '..', 'static-analysis', 'lint-tools.cjs');

function spotbugsVersion(ctx) {
  const exists = ctx.exists || fs.existsSync;
  if (!exists(lintToolsFile())) return SPOTBUGS_FALLBACK;
  return require(lintToolsFile()).SPOTBUGS_VERSION || SPOTBUGS_FALLBACK;
}

function mavenVersions(res) {
  const text = `${textOf(res.stdout)}\n${textOf(res.stderr)}`;
  const maven = /Apache Maven (\S+)/.exec(text);
  const java = /Java version: ([^,\r\n]+),/.exec(text);
  return maven && java ? { maven: maven[1], version: java[1].trim() } : null;
}

// Un solo spawn di Maven con -v: versioni di Maven e Java.
function javaProbe(ctx, root) {
  let res;
  try {
    const launcher = runners.mavenLauncher(root);
    res = ctx.spawn(launcher.command, [...launcher.prefix, '-v'], { cwd: root, encoding: 'utf8', env: ctx.env });
  } catch (e) {
    return { errors: [e.message] };
  }
  const found = res && !res.error && res.status === 0 ? mavenVersions(res) : null;
  if (!found) return { errors: [JAVA_UNREADABLE] };
  const jacoco = runners.JACOCO_VERSION || '0.8.12';
  return { errors: [], java: { version: found.version, maven: found.maven, jacoco, spotbugs: spotbugsVersion(ctx) } };
}

function javaErrors(ctx, o, parsed) {
  if (parsed.runner !== 'maven') return [];
  const found = javaProbe(ctx, o.root);
  ctx.java = found.java;
  return found.errors;
}

// Messaggi dei prerequisiti mancanti del runner, prima di qualsiasi esecuzione.
function prereqErrors(ctx, o, parsed) {
  const files = [...parsed.tests, ...o.files.map(toPosix)];
  const base = runners.missingPrereqs(o.root, parsed.runner, { coverage: true, files, nodeVersion: nodeVersionOf(ctx) });
  if (parsed.runner === 'maven' && base.length) return base;
  return [...base, ...pythonErrors(ctx, o, parsed), ...javaErrors(ctx, o, parsed), ...tscPrereqs(o.root, files)];
}

// ---- controllo dei tipi con il tsc del progetto, prima della copertura ----

const TS_EXT = /\.(?:ts|tsx|mts|cts)$/i;
const TSC_REL = 'node_modules/typescript/bin/tsc';
const TSC_ARGS = [TSC_REL, '--noEmit', '--pretty', 'false', '--listFiles', '-p', 'tsconfig.json'];
const TSC_COMMAND = `node ${TSC_ARGS.join(' ')}`;
const TSC_ERROR = /^(?:(.+?)\((\d+),\d+\): )?error (TS\d+):/;
const TSC_LISTED = /^(?:[A-Za-z]:)?\//;
// Analisi pura dell'uscita di tsc: errori (file|null, riga, codice) e file elencati da --listFiles.
function parseTsc(root, text) {
  const errors = [];
  const listed = [];
  for (const line of String(text).split(/\r?\n/)) {
    const e = TSC_ERROR.exec(line);
    if (e) errors.push({ file: e[1] ? relToRoot(root, e[1]) : null, line: e[2] ? Number(e[2]) : null, code: e[3] });
    else if (TSC_LISTED.test(line)) listed.push(relToRoot(root, line.trim()));
  }
  return { errors, listed };
}

const planPaths = (files) => files.map(toPosix).map((f) => f.replace(/^(?:\.\/)+/, ''));
const needsTypecheck = (files) => planPaths(files).some((f) => TS_EXT.test(f));

function tscPrereqs(root, files) {
  const present = fs.existsSync(path.join(root, 'tsconfig.json'));
  if (!needsTypecheck(files) || !present || fs.existsSync(path.join(root, TSC_REL))) return [];
  return ['controllo dei tipi impossibile: manca node_modules/typescript/bin/tsc nel progetto (Caronte non installa dipendenze)'];
}

function runTsc(ctx, root) {
  const res = ctx.spawn(process.execPath, TSC_ARGS, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 }) || {};
  const text = `${res.stdout || ''}${res.stderr || ''}`;
  return { text, exit: typeof res.status === 'number' ? res.status : null };
}

const tscBroken = (parsed, exit) => exit === null || parsed.errors.some((e) => e.file === null) || (exit !== 0 && !parsed.errors.length);

// Esito del controllo: messaggi, esito bloccante e conteggi; senza errori nei file del piano passa.
function judgeTsc(root, plan, parsed, exit, log) {
  const generic = `controllo dei tipi non riuscito: vedi ${log}`;
  if (tscBroken(parsed, exit)) return { fail: generic };
  const fold = (f) => (isWinRoot(root) ? f.toLowerCase() : f);
  const inPlan = new Set(plan.map(fold));
  const listed = new Set(parsed.listed.map(fold));
  const out = plan.find((f) => TS_EXT.test(f) && !listed.has(fold(f)));
  if (out) return { fail: `controllo dei tipi non riuscito: ${out} fuori da tsconfig.json` };
  const mine = parsed.errors.filter((e) => inPlan.has(fold(e.file))).length;
  if (mine) return { fail: `errori di tipo nei file del piano: ${mine}, vedi ${log}` };
  const counts = { plan: 0, other: parsed.errors.length };
  return { counts, note: counts.other ? `errori di tipo in altri file: ${counts.other}, vedi ${log}` : null };
}

function typecheckStep(ctx, o, tests) {
  const plan = planPaths([...tests, ...o.files]);
  if (!needsTypecheck(plan)) return { code: 0, entry: null };
  if (!fs.existsSync(path.join(o.root, 'tsconfig.json'))) {
    ctx.out('tipi non controllati: tsconfig.json assente');
    return { code: 0, entry: { skipped: 'tsconfig.json assente' } };
  }
  const log = `${toPosix(o.receipt)}/output/logs/tsc.log`;
  const { text, exit } = runTsc(ctx, o.root);
  fs.writeFileSync(path.resolve(o.root, log), text);
  const verdict = judgeTsc(o.root, plan, parseTsc(o.root, text), exit, log);
  if (verdict.fail) {
    ctx.out(verdict.fail);
    return { code: 1, entry: null };
  }
  if (verdict.note) ctx.out(verdict.note);
  return { code: 0, entry: { command: TSC_COMMAND, exit, errors: verdict.counts, log, logSha256: rawSha(text) } };
}

// ---- passo lint bloccante: lancia static-analysis/lint.cjs check --base, senza require ----

const LINT_EXT = /\.[cm]?[jt]sx?$/i;
const LINT_TIMEOUT = 180000;
const LINT_BASE = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/i;
const LINT_NO_REVIEW = 'lint non eseguito: review.json assente o senza baseCommit; esegui prima la revisione';
const lintScript = () => path.join(__dirname, '..', 'static-analysis', 'lint.cjs'); // tools/static-analysis/lint.cjs

function readReviewBase(root, receipt) {
  try {
    const review = JSON.parse(fs.readFileSync(path.resolve(root, receipt, 'output', 'review.json'), 'utf8'));
    const base = review && review.baseCommit;
    if (typeof base === 'string' && LINT_BASE.test(base)) return { base };
  } catch { /* review.json assente o illeggibile */ }
  return { error: LINT_NO_REVIEW };
}

function lintFailure(res) {
  const first = String(res.stderr || '').split(/\r?\n/).find((l) => l.trim());
  if (first) return first;
  if (res.error) return res.error.message;
  return res.signal ? `terminato da ${res.signal}` : `uscita ${res.status}`;
}

function spawnLint(ctx, o, base, files, step = {}) {
  const args = [lintScript(), 'check', '--base', base, '--json', ...files];
  try {
    return ctx.spawn(process.execPath, args, { cwd: o.root, encoding: 'utf8', timeout: step.timeout || LINT_TIMEOUT, maxBuffer: 1 << 28 }) || {};
  } catch (e) {
    return { error: e };
  }
}

const LINT_LISTS = ['files', 'new', 'old', 'fixed', 'excepted'];

function parseLint(res) {
  try {
    const json = JSON.parse(res.stdout);
    return LINT_LISTS.every((k) => Array.isArray(json[k])) ? { json } : { reason: 'risposta non valida' };
  } catch {
    return { reason: 'risposta non valida' };
  }
}

// { reason } oppure { json }
function lintVerdict(res, step) {
  if (res.status === 3) return { reason: `strumento mancante; esegui ${step.install}` };
  if (res.status !== 0) return { reason: lintFailure(res) };
  return parseLint(res);
}

function lintStop(ctx, line) {
  ctx.out(line);
  return { code: 1, entry: null };
}

function lintLine(f, label) {
  if (f.rule === 'fatal') return `${label} non eseguito su ${f.path}: ${f.message}`;
  return `${label}: nuovo ${f.rule} in ${f.path}:${f.line} (${f.id})`;
}

function lintEntry(json, command, log, stdout) {
  const { analyzer, tool, rulesSha256, base, files } = json;
  return { analyzer, tool, rulesSha256, command, exit: 0, base, files, new: json.new, old: json.old, fixed: json.fixed, excepted: json.excepted, log, logSha256: rawSha(stdout) };
}

// I problemi nuovi non scrivono nulla: le chiavi le raccoglie lintPhase in un solo lint-failed.json.
function lintReport(ctx, step, entry) {
  entry.new.forEach((f) => ctx.out(lintLine(f, step.label)));
  ctx.out(`${step.label}: ${entry.new.length} nuovi, ${entry.old.length} vecchi, ${entry.fixed.length} corretti, ${entry.excepted.length} eccezioni`);
  if (!entry.new.length) return { code: 0, entry };
  const keys = [...new Set(entry.new.map((f) => `lint:${f.path}:${f.rule}`))];
  return { code: 1, entry: null, failed: { keys, logSha256: entry.logSha256 } };
}

function lintFinish(ctx, o, { files, base, res, json, step }) {
  const log = `${toPosix(o.receipt)}/output/logs/${step.log}`;
  try {
    fs.mkdirSync(path.resolve(o.root, o.receipt, 'output', 'logs'), { recursive: true });
    fs.writeFileSync(path.resolve(o.root, log), res.stdout);
  } catch (e) {
    return lintStop(ctx, `${step.label} non eseguito: ${e.message}`);
  }
  const command = `node tools/static-analysis/lint.cjs check --base ${base} --json ${files.join(' ')}`;
  return lintReport(ctx, step, lintEntry(json, command, log, res.stdout));
}

// Passi lint: ESLint (JS/TS, chiave lint), Ruff (Python, lintPython) e SpotBugs (Java, lintJava).
const LINT_STEPS = [
  { key: 'lint', ext: LINT_EXT, none: 'nessun file JS/TS', label: 'lint', log: 'lint.log', failed: 'lint-failed.json', install: LINT_INSTALL },
  { key: 'lintPython', ext: /\.py$/i, none: 'nessun file Python', label: 'lintPython', log: 'lint-python.log', install: 'node tools/static-analysis/lint-tools.cjs install ruff' },
  { key: 'lintJava', ext: /\.java$/i, none: 'nessun file Java', label: 'lintJava', log: 'lint-java.log', install: 'node tools/static-analysis/lint-tools.cjs install spotbugs', timeout: 660000 },
];

function lintStep(ctx, o, tests, step = LINT_STEPS[0]) {
  const files = [...new Set(planPaths([...tests, ...o.files]))].filter((f) => step.ext.test(f));
  if (!files.length) return { code: 0, entry: { skipped: step.none } };
  const exists = ctx.exists || fs.existsSync;
  if (!exists(lintScript())) return lintStop(ctx, `${step.label} non eseguito: tools/static-analysis assente; aggiorna il kit Caronte`);
  const b = readReviewBase(o.root, o.receipt);
  if (b.error) return lintStop(ctx, b.error);
  const res = spawnLint(ctx, o, b.base, files, step);
  const v = res.error ? { reason: lintFailure(res) } : lintVerdict(res, step);
  if (v.reason) return lintStop(ctx, `${step.label} non eseguito: ${v.reason}`);
  return lintFinish(ctx, o, { files, base: b.base, res, json: v.json, step });
}

// Un solo lint-failed.json con le chiavi di tutti i passi; il log e' quello del primo passo fallito.
function lintFailedOf(runs) {
  const failed = runs.map((r) => r.failed).filter(Boolean);
  if (!failed.length) return null;
  return { version: 1, keys: [...new Set(failed.flatMap((f) => f.keys))], logSha256: failed[0].logSha256 };
}

function settleLintFailed(o, runs) {
  const file = path.resolve(o.root, o.receipt, 'output', LINT_STEPS[0].failed);
  const merged = lintFailedOf(runs);
  if (merged) writeAtomic(file, `${JSON.stringify(merged, null, 2)}\n`);
  else if (runs.every((r) => !r.code)) fs.rmSync(file, { force: true });
}

// Esegue tutti i passi, poi si ferma al primo che da' codice; una voce saltata di Ruff non entra nella ricevuta.
function lintPhase(ctx, o, tests) {
  const runs = LINT_STEPS.map((step) => ({ step, ...lintStep(ctx, o, tests, step) }));
  settleLintFailed(o, runs);
  const stop = runs.find((r) => r.code);
  if (stop) return stop.code;
  runs.filter((r) => !r.entry.skipped || r.step === LINT_STEPS[0]).forEach((r) => { ctx[r.step.key] = r.entry; });
  return 0;
}

// Maven: al massimo 2 worker del mutator.
function workersFor(runner, workers) {
  return runner === 'maven' ? Math.min(2, workers) : workers;
}

function runReceipt(plan, ctx, o0) {
  const parsed = runners.parseTestCommand(o0.testCommand);
  if (!parsed) {
    RECEIPT_USAGE.forEach((line) => ctx.out(line));
    return 2;
  }
  const missing = prereqErrors(ctx, o0, parsed);
  if (missing.length) {
    missing.forEach((line) => ctx.out(line));
    return 2;
  }
  const o = { ...o0, runner: parsed.runner, flags: parsed.flags };
  const tests = parsed.tests;
  const logDir = path.resolve(o.root, o.receipt, 'output', 'logs');
  fs.mkdirSync(logDir, { recursive: true });
  const rctx = { ...ctx, logDir, results: {}, mutations: {}, workers: workersFor(o.runner, ctx.workers) };
  try {
    return withCoverageDir(o.root, () => collectReceipt(plan, rctx, o, tests), o.runner);
  } finally {
    Object.assign(ctx, { minBytes: rctx.minBytes, minInodes: rctx.minInodes, aborted: rctx.aborted });
  }
}

// ---- dryer su copie (DR1-DR10) ----

const DRY = { threshold: 0.8, minLines: 4, minNodes: 20 };
// Una voce per famiglia: file canarino, sorgente e testo che separa il canarino dal soggetto.
const CANARIES = {
  ts: {
    file: '__caronte_canary__.ts',
    lead: '',
    src: [
      'function __caronteDryCanary__(items, limit) {',
      '  const out = [];',
      '  for (const item of items) {',
      '    if (item.value > limit) {',
      '      out.push({ key: item.key, value: item.value * 2 });',
      '    }',
      '  }',
      '  return out;',
      '}',
      '',
    ].join('\n'),
  },
  py: {
    file: '__caronte_canary__.py',
    lead: '\n',
    src: [
      'def __caronte_dry_canary__(items, limit):',
      '    out = []',
      '    for item in items:',
      '        if item["value"] > limit:',
      '            out.append({"key": item["key"], "value": item["value"] * 2})',
      '    return out',
      '',
    ].join('\n'),
  },
  java: {
    file: '__caronte_canary__.java',
    lead: '',
    src: [
      'class __CaronteDryCanary__ {',
      '  static java.util.List<String> scan(java.util.List<String> items, int limit) {',
      '    java.util.List<String> out = new java.util.ArrayList<>();',
      '    for (String item : items) {',
      '      if (item.length() > limit) {',
      '        out.add(item.trim() + ":" + limit);',
      '      }',
      '    }',
      '    return out;',
      '  }',
      '}',
      '',
    ].join('\n'),
  },
};
const COPY_SUFFIX = { '.js': '.ts', '.cjs': '.ts', '.mjs': '.ts', '.jsx': '.tsx' };
const FAMILY = new Map([
  ...['.js', '.cjs', '.mjs', '.jsx', '.ts', '.tsx', '.mts', '.cts'].map((ext) => [ext, 'ts']),
  ['.py', 'py'],
  ['.java', 'java'],
]);
const NODE_CHECKED = new Set(['.js', '.cjs', '.mjs']);
const CORPUS_SKIP = /(^|\/)(\.icm|coverage|target|\.metrics|node_modules|\.?venv|__pycache__|site-packages)\//;

const normEol = (text) => String(text).replace(/\r\n/g, '\n');
const lineCount = (text) => normEol(text).replace(/\n$/, '').split('\n').length;
const copyName = (rel) => rel + (COPY_SUFFIX[path.extname(rel)] || '');
const familyOf = (rel) => FAMILY.get(path.extname(rel));
const inFamily = (rel) => FAMILY.has(path.extname(rel));
const canaryFamily = (file) => Object.keys(CANARIES).find((k) => CANARIES[k].file === path.posix.basename(toPosix(file)));
const isCanaryFile = (file) => canaryFamily(file) !== undefined;
const canaryTail = (rel) => CANARIES[familyOf(rel)].lead + CANARIES[familyOf(rel)].src;

function dryHits(ranges, start, end) {
  return ranges === 'new' || ranges.some(([s, e]) => s <= end && e >= start);
}

function drySubjects(o) {
  const seen = new Set();
  const reviewed = (loadReview(o.root, o.receipt) || []).map((f) => f && f.path).filter((x) => typeof x === 'string');
  return [...o.files, ...reviewed].map(toPosix).filter((rel) => {
    const ok = !seen.has(rel) && SUPPORTED.has(path.extname(rel)) && !rel.startsWith('.icm/') && fs.existsSync(path.join(o.root, rel));
    seen.add(rel);
    return ok;
  });
}

function hasNestedGit(root, rel) {
  const parts = rel.split('/').slice(0, -1);
  return parts.some((_, i) => fs.existsSync(path.join(root, ...parts.slice(0, i + 1), '.git')));
}

function realOf(root, rel) {
  try { return fs.realpathSync(path.join(root, rel)); } catch { return null; }
}

function gitList(root, spawn) {
  const r = spawn('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (!r || r.status !== 0 || typeof r.stdout !== 'string') return null;
  return r.stdout.split('\0').filter(Boolean).map(toPosix);
}

// Corpus (DR4): soggetti JS/TS, poi i file tracciati o non ignorati della famiglia; un link non raddoppia le coppie.
function corpusFiles(root, spawn, subjects) {
  const listed = gitList(root, spawn);
  if (listed === null) return null;
  const wanted = listed.filter((rel) => inFamily(rel) && !CORPUS_SKIP.test(rel) && !hasNestedGit(root, rel));
  const seen = new Set();
  return [...subjects.filter(inFamily), ...wanted].filter((rel) => {
    const real = realOf(root, rel);
    if (real === null || seen.has(real)) return false;
    seen.add(real);
    return true;
  });
}

function withNewline(text) {
  return text.endsWith('\n') ? text : text + '\n';
}

function writeCopy(tmp, root, rel, isSubject) {
  const dest = path.join(tmp, ...copyName(rel).split('/'));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const text = fs.readFileSync(path.join(root, rel), 'utf8');
  const body = isSubject ? withNewline(text) + canaryTail(rel) : text;
  fs.writeFileSync(dest, body);
}

function makeCopies(tmp, root, corpus, subjects) {
  const subj = new Set(subjects);
  corpus.forEach((rel) => writeCopy(tmp, root, rel, subj.has(rel)));
  const present = Object.keys(CANARIES).filter((k) => corpus.some((rel) => familyOf(rel) === k));
  present.forEach((k) => fs.writeFileSync(path.join(tmp, CANARIES[k].file), CANARIES[k].src));
  return [...corpus.map(copyName), ...present.map((k) => CANARIES[k].file)];
}

function relInTmp(dirs, file) {
  const f = toPosix(file);
  const base = dirs.map(toPosix).find((d) => f.startsWith(`${d}/`));
  return base ? f.slice(base.length + 1) : f;
}

function readDryEdn(tmp) {
  try {
    const text = fs.readFileSync(path.join(tmp, '.metrics', 'dry.edn'), 'utf8');
    return { text, cands: parseDryEdn(text) };
  } catch (e) { return { error: e.message }; }
}

function relativeCands(cands, tmp) {
  const dirs = [tmp, fs.realpathSync(tmp)];
  const fix = (s) => ({ ...s, file: relInTmp(dirs, s.file) });
  return cands.map((c) => ({ ...c, left: fix(c.left), right: fix(c.right) }));
}

function linesOfSubjects(root, subjects) {
  return new Map(subjects.map((rel) => [rel, lineCount(fs.readFileSync(path.join(root, rel), 'utf8'))]));
}

const isCanarySide = (lines, s) => isCanaryFile(s.file) || (lines.has(s.file) && s.start > lines.get(s.file));

// Il canarino conta solo se e' della famiglia del soggetto.
const sameFamilyCanary = (a, b) => isCanaryFile(b.file) && canaryFamily(b.file) === familyOf(a.file);

function readsCanary(a, b, lines) {
  return sameFamilyCanary(a, b) && lines.has(a.file) && a.start > lines.get(a.file);
}

// Un soggetto e' letto solo se compare una coppia canarino-del-soggetto / file canarino (DR2).
function canaryRead(cands, lines) {
  const read = new Set();
  cands.filter((c) => c.score >= DRY.threshold).forEach((c) => {
    const [a, b] = isCanaryFile(c.left.file) ? [c.right, c.left] : [c.left, c.right];
    if (readsCanary(a, b, lines)) read.add(a.file);
  });
  return read;
}

function nodeCheck(root, rel, env) {
  if (!NODE_CHECKED.has(path.extname(rel))) return null;
  const r = spawnSync(process.execPath, ['--check', path.join(root, rel)], { encoding: 'utf8', env });
  return typeof r.status === 'number' ? r.status : 1;
}

function analyzedOf(root, subjects, read, env) {
  return subjects.map((rel) => {
    const ext = path.extname(rel);
    return { file: rel, ext, canary: inFamily(rel) && read.has(rel), nodeCheck: nodeCheck(root, rel, env) };
  });
}

function sideOf(root, s) {
  const lines = normEol(fs.readFileSync(path.join(root, s.file), 'utf8')).split('\n').slice(s.start - 1, s.end);
  return { file: s.file, start: s.start, end: s.end, sha256: rawSha(lines.join('\n')) };
}

function dryPairs(root, cands, lines, review) {
  const kept = cands.filter((c) => !isCanarySide(lines, c.left) && !isCanarySide(lines, c.right));
  const touched = (s) => lines.has(s.file) && dryHits(rangesOf(review, s.file) || 'new', s.start, s.end);
  const hit = kept.filter((c) => touched(c.left) || touched(c.right));
  const pairs = hit.map((c) => {
    const left = sideOf(root, c.left);
    const right = sideOf(root, c.right);
    return { id: dryPairId(left, right), score: c.score, touched: true, left, right };
  });
  return { pairs, untouched: kept.length - hit.length };
}

function corpusDigest(root, corpus) {
  const rows = corpus.map((rel) => `${rel}\t${rawSha(fs.readFileSync(path.join(root, rel)))}`).sort();
  return { count: corpus.length, sha256: rawSha(rows.join('\n')) };
}

function dryRecord(o, ctx, parsed, corpus, subjects) {
  const lines = linesOfSubjects(o.root, subjects.filter(inFamily));
  const cands = relativeCands(parsed.cands, parsed.tmp);
  const { pairs, untouched } = dryPairs(o.root, cands, lines, loadReview(o.root, o.receipt));
  const ednRel = `${toPosix(o.receipt)}/output/logs/dry.edn`;
  return {
    ...DRY,
    edn: { path: ednRel, sha256: rawSha(parsed.text) },
    corpus: corpusDigest(o.root, corpus),
    analyzed: analyzedOf(o.root, subjects, canaryRead(cands, lines), ctx.env),
    pairs,
    untouched,
  };
}

function dryArgs(tmp, names) {
  return ['--root', tmp, '--threshold', String(DRY.threshold), '--min-lines', String(DRY.minLines), '--min-nodes', String(DRY.minNodes), '--format', 'edn', ...names];
}

function runDryer(c, ctx, o) {
  const subjects = drySubjects(o);
  const base = ctx.scratch || os.tmpdir();
  const tmp = fs.mkdtempSync(path.join(base, 'dry-'));
  try {
    const corpus = corpusFiles(o.root, ctx.spawn, subjects);
    if (corpus === null) {
      ctx.out('dryer: git ls-files fallito, corpus non determinabile');
      ctx.results.dryer = null;
      return;
    }
    const names = makeCopies(tmp, o.root, corpus, subjects);
    const code = runTool({ ...c, cwd: tmp, args: dryArgs(tmp, names) }, ctx);
    if (code !== 0) return;
    const parsed = readDryEdn(tmp);
    if (parsed.error) {
      ctx.out(`dryer: dry.edn non leggibile (${parsed.error})`);
      ctx.results.dryer = null;
      return;
    }
    fs.writeFileSync(path.join(ctx.logDir, 'dry.edn'), parsed.text);
    ctx.dry = dryRecord(o, ctx, { ...parsed, tmp }, corpus, subjects);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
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

const MIN_BYTES = 1073741824;
const MIN_INODES = 200000;
const NO_SPACE = [/ENOSPC/i, /No space left on device/i, /There is not enough space on the disk/i];

function resolveWorkers({ flag, env, cpus }) {
  const raw = flag !== undefined ? flag : env.UB_MUTATOR_WORKERS;
  if (raw === undefined) return { workers: Math.max(1, cpus - 1) };
  if (!/^[1-9][0-9]*$/.test(String(raw))) return { error: `ub-quality: numero di worker non valido: ${raw}` };
  return { workers: Number(raw) };
}

function measure(statfs, p) {
  const s = statfs(p);
  return { path: p, bytes: Number(s.bavail) * Number(s.bsize), inodes: Number(s.files) > 0 ? Number(s.ffree) : null };
}

function spaceProblem(m) {
  if (m.bytes < MIN_BYTES) return `ub-quality: spazio insufficiente su ${m.path}: ${m.bytes} byte liberi (minimo ${MIN_BYTES})`;
  if (m.inodes !== null && m.inodes < MIN_INODES) return `ub-quality: inode insufficienti su ${m.path}: ${m.inodes} liberi (minimo ${MIN_INODES})`;
  return null;
}

function checkSpace(ctx) {
  const ms = [];
  for (const p of ctx.measurePaths) {
    try { ms.push(measure(ctx.statfs, p)); } catch (e) { return { problem: `ub-quality: misura dello spazio non riuscita su ${p}: ${e.message}` }; }
    const problem = spaceProblem(ms[ms.length - 1]);
    if (problem) return { problem };
  }
  return { ms };
}

function noteMin(ctx, ms) {
  ms.forEach((m) => {
    ctx.minBytes = ctx.minBytes === undefined ? m.bytes : Math.min(ctx.minBytes, m.bytes);
    if (m.inodes !== null) ctx.minInodes = ctx.minInodes === undefined ? m.inodes : Math.min(ctx.minInodes, m.inodes);
  });
}

function readText(f, p) {
  try { return fs.readFileSync(p, 'utf8'); } catch { return ''; }
}

function logProblem(ctx, sources) {
  const hit = sources.find(({ text }) => NO_SPACE.some((re) => re.test(text)));
  return hit ? `ub-quality: ENOSPC nel log ${hit.path}` : null;
}

function abortRun(ctx, message) {
  ctx.out(message);
  ctx.aborted = true;
  if (ctx.receiptFile) fs.rmSync(ctx.receiptFile, { force: true });
  return 1;
}

function mutatorSources(ctx, bailLog, logName) {
  const own = ctx.logDir ? path.join(ctx.logDir, `${logName || 'mutator'}.log`) : 'mutator';
  const res = ctx.lastRes || {};
  return [
    { path: own, text: `${textOf(res.stdout)}${textOf(res.stderr)}` },
    { path: bailLog, text: readText(fs, bailLog) },
  ];
}

function runGuarded(c, ctx) {
  if (c.tool !== 'mutator') return runTool(c, ctx);
  const before = checkSpace(ctx);
  if (before.problem) return abortRun(ctx, before.problem);
  const m = fs.mkdtempSync(path.join(ctx.scratch, 'm-'));
  const bailLog = path.join(ctx.scratch, 'bail.log');
  fs.writeFileSync(bailLog, '');
  const env = { ...ctx.env, TMPDIR: m, TMP: m, TEMP: m, UB_BAIL_TMP: m, UB_BAIL_LOG: bailLog };
  const inner = { ...ctx, env };
  let code;
  let after;
  try {
    code = runTool(c, inner);
    after = checkSpace(ctx);
  } finally {
    fs.rmSync(m, { recursive: true, force: true, maxRetries: 3 });
  }
  ctx.lastBail = readText(fs, bailLog);
  const problem = after.problem || logProblem(ctx, mutatorSources(inner, bailLog, c.logName));
  if (problem) return abortRun(ctx, problem);
  noteMin(ctx, [...before.ms, ...after.ms]);
  return code;
}

function isInside(inner, outer) {
  const rel = path.relative(outer, inner);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function withScratch(root, o, fn) {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-ubq-'));
  try {
    fs.writeFileSync(path.join(scratch, '.owner'), String(process.pid));
    cleanStale(path.dirname(scratch), fs, process.pid, 'caronte-ubq-');
    if (isInside(fs.realpathSync(scratch), fs.realpathSync(root))) {
      o.out(`ub-quality: cartella temporanea dentro la root: ${scratch}`);
      if (o.receiptFile) fs.rmSync(o.receiptFile, { force: true });
      return 2;
    }
    return fn(scratch);
  } finally {
    try { fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 3 }); } catch (e) { o.out(`avviso: cartella temporanea non rimossa: ${scratch} (${e.code})`); }
  }
}

const cpusOf = (deps) => (deps.cpus === undefined ? os.cpus().length : deps.cpus);
const receiptFileOf = (root, receipt) => (receipt ? path.resolve(root, receipt, 'output', 'quality.json') : null);

function minFreeLine(ctx) {
  if (ctx.aborted || ctx.minBytes === undefined) return null;
  return `ub-quality: minimo libero ${ctx.minBytes} byte, ${ctx.minInodes === undefined ? 'n/d' : ctx.minInodes} inode`;
}

function cmdRun(files, toolsDir, out, { testCommand, receipt, workers: flag, allTests, full, env = process.env, deps = defaultDeps() } = {}) {
  const shell = preflight(toolsDir, env, deps, out);
  if (shell === false) return 1;
  const root = deps.root || PROJECT_ROOT;
  const w = resolveWorkers({ flag, env, cpus: cpusOf(deps) });
  if (w.error) { out(w.error); return 2; }
  const plan = buildPlan({ files, toolsDir, root });
  describePlan(plan).forEach(out);
  const receiptFile = receiptFileOf(root, receipt);
  return withScratch(root, { out, receiptFile }, (scratch) => {
    const childEnv = { ...env, TMPDIR: scratch, TMP: scratch, TEMP: scratch };
    const ctx = { out, spawn: deps.spawn, platform: deps.platform, shell, testCommand, env: childEnv, workers: w.workers, statfs: deps.statfs || fs.statfsSync, measurePaths: [scratch, root], scratch, receiptFile, toolsDir, allTests, full, nodeVersion: deps.nodeVersion };
    const run = () => (receipt
      ? runReceipt(plan, ctx, { receipt, files, testCommand, root })
      : plan.commands.reduce((worst, c) => Math.max(worst, runGuarded(c, ctx)), 0));
    const code = withMetricsDir(root, run, out, deps.fs);
    const free = minFreeLine(ctx);
    if (free) out(free);
    return code;
  });
}

// ---- --compare A B C (A4) ----

const outcomeMap = (m) => new Map((m.outcomes || []).map((o) => [o.id, o.outcome]));
const survivorsOfMutation = (m) => (m.outcomes || []).filter((o) => o.outcome === 'survived').length;

function fileMap(q) {
  return new Map((q.files || []).map((f) => [f.path, f]));
}

function sameSet(a, b) {
  return a.size === b.size && [...a.keys()].every((k) => b.has(k));
}

function checkSetAndHash(A, B, C, why) {
  for (const [name, X] of [['B', B], ['C', C]]) {
    if (!sameSet(fileMap(A), fileMap(X))) why.push(`insiemi di file diversi tra A e ${name}`);
  }
  for (const [p, f] of fileMap(A)) {
    for (const [name, X] of [['B', B], ['C', C]]) {
      const g = fileMap(X).get(p);
      if (g && g.sha256 !== f.sha256) why.push(`sha256 diverso per ${p} tra A e ${name}`);
    }
    if (!(f.mutation && f.mutation.sites < 60)) why.push(`${p}: siti non inferiori a 60 o assenti`);
  }
}

function checkModeA(A, f, why) {
  const m = f.mutation || {};
  if (m.workers !== 1 || m.mode !== 'full' || m.command !== A.testCommand) why.push(`A ${f.path}: attesi workers 1, mode full, comando canonico`);
}

function checkModeB(f, why) {
  const m = f.mutation || {};
  if (!(m.workers >= 2) || m.mode !== 'full') why.push(`B ${f.path}: attesi workers >= 2 e mode full`);
  const t = m.tests || { selected: [], excluded: [] };
  if (t.excluded.length < 1 || t.selected.length < 2) why.push(`B ${f.path}: servono almeno 1 test escluso e 2 selezionati`);
}

function checkModes(A, B, C, why) {
  for (const f of A.files || []) checkModeA(A, f, why);
  for (const f of B.files || []) checkModeB(f, why);
}

function diffOutcome(p, id, o, other) {
  return o === 'killed' && other === 'survived' ? `${p}: mutante ${id} ucciso in A e sopravvissuto in B` : `${p}: esito diverso per ${id}`;
}

function checkPairAB(p, f, g, why) {
  const ma = outcomeMap(f.mutation || {});
  const mb = outcomeMap(g.mutation || {});
  if (!sameSet(ma, mb)) why.push(`${p}: id degli esiti diversi tra A e B`);
  for (const [id, o] of ma) {
    if (mb.has(id) && o !== mb.get(id)) why.push(diffOutcome(p, id, o, mb.get(id)));
  }
}

function checkAB(A, B, why) {
  const b = fileMap(B);
  for (const [p, f] of fileMap(A)) {
    if (b.has(p)) checkPairAB(p, f, b.get(p), why);
  }
}

function checkPairBC(p, m, gm, why) {
  if (JSON.stringify(m.fingerprint) !== JSON.stringify(gm.fingerprint)) why.push(`C ${p}: fingerprint diverso da B`);
  const mo = outcomeMap(m);
  const go = outcomeMap(gm);
  if (!sameSet(mo, go) || [...mo].some(([id, o]) => go.get(id) !== o)) why.push(`C ${p}: esiti diversi da B`);
  if (m.executed !== survivorsOfMutation(gm)) why.push(`C ${p}: executed ${m.executed} diverso dai sopravvissuti di B (${survivorsOfMutation(gm)})`);
}

function checkBC(B, C, why) {
  const b = fileMap(B);
  for (const [p, f] of fileMap(C)) {
    const m = f.mutation || {};
    if (m.mode !== 'incremental') why.push(`C ${p}: atteso mode incremental`);
    if (b.has(p)) checkPairBC(p, m, b.get(p).mutation || {}, why);
  }
}

function checkTimeouts(name, q, why) {
  if (name === 'A') return;
  for (const f of q.files || []) {
    const t = (f.mutation || {}).timeouts;
    if (t !== 0) why.push(`${name} ${f.path}: timeouts ${t}, atteso 0`);
  }
}

function checkHost(name, q, why) {
  if (!q.host || q.startedAt === undefined || q.finishedAt === undefined) why.push(`${name}: mancano host, startedAt o finishedAt`);
}

function checkTimeoutsAndHost(Q, why) {
  for (const [name, q] of Object.entries(Q)) {
    checkTimeouts(name, q, why);
    checkHost(name, q, why);
  }
}

function compareReceipts(A, B, C) {
  const why = [];
  checkSetAndHash(A, B, C, why);
  checkModes(A, B, C, why);
  checkAB(A, B, why);
  checkBC(B, C, why);
  checkTimeoutsAndHost({ A, B, C }, why);
  return why;
}

function cmdCompare(paths, out, read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'))) {
  if (paths.length !== 3) { out('Uso: ub-quality.cjs --compare A.json B.json C.json'); return 2; }
  let docs;
  try { docs = paths.map(read); } catch (e) { out(`ub-quality: ricevuta illeggibile: ${e.message}`); return 2; }
  const why = compareReceipts(...docs);
  why.forEach((w) => out(`ub-quality: confronto fallito: ${w}`));
  if (!why.length) out('ub-quality: confronto riuscito');
  return why.length ? 1 : 0;
}

function main(argv, env = process.env, out = (s) => console.log(s), deps = defaultDeps()) {
  const [mode, ...rest] = argv;
  const toolsDir = defaultToolsDir(env);
  const { files, testCommand, receipt, workers, allTests, full } = parseRunArgs(rest);
  const modes = {
    '--check': () => cmdCheck(toolsDir, out),
    '--plan': () => cmdPlan(files, toolsDir, out),
    '--compare': () => cmdCompare(rest, out),
    '--run': () => cmdRun(files, toolsDir, out, { testCommand, receipt, workers, allTests, full, env, deps }),
  };
  if (!modes[mode]) {
    out('Uso: ub-quality.cjs --check | --plan <file...> | --run [--test-command "<cmd>"] [--receipt <dir-fase>] [--workers N] [--all-tests] [--full] <file...> | --compare A.json B.json C.json');
    return 2;
  }
  return modes[mode]();
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { probeFailure, pythonSources: runners.pythonSources, lcovPath, withCoverageDir, generateLcov, prereqErrors, crapperCommand, makeCopies, lintPhase, LINT_STEPS, buildPlan, checkTools, defaultToolsDir, main, findShell, buildInvocation, parseRunArgs, parseCrapEdn, parseMutateEdn, buildReceipt, resolveWorkers, compareReceipts, cmdCompare, selectTests, orderTests, normalizeLcov, resolveAll, planMode, deriveLines, timeoutsOf, startsOf, outcomeLinesOf, executedOf, canonicalPlan, cacheOf, mutatorArgs, reuseOf, rangesOf, snapshotSha, copyName, corpusFiles, runDryer, dryPairs, canaryRead, testsArePrefix, relInTmp, hasNestedGit, measure, noteMin, gitList, abortRun, syncParts, nodeCheck, parseTsc, lintStep, readReviewBase, cleanJavaCoverage, surefireErrors, jacocoCoverage, coverageModules, mavenCoverageRun, generateCoverage, javaProbe, isCanonical, workersFor, lintAndCoverage, collectReceipt, saveJacocoLogs };
