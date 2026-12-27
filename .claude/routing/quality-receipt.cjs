#!/usr/bin/env node
'use strict';
// Ricevuta di qualita' verificabile: review registra il diff revisionato, check valida la ricevuta
// prodotta dal wrapper dei tool di qualita'. Nessuna dipendenza, nessuna shell.
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const runners = require('./runners.cjs');

const SUPPORTED = new Set(['.js', '.cjs', '.mjs', '.ts', '.tsx', '.mts', '.cts', '.jsx', '.py', '.rs', '.go', '.java']);
const TEST_PATTERN = /(^|[\\/])(tests?|__tests__|spec)[\\/]|\.(test|spec)\.[^.]+$|_test\.[^.]+$|(^|[\\/])test_[^\\/]+$|(^|[\\/])conftest\.py$/;
const CRAP_LIMIT = 10;
const USO = 'Uso: quality-receipt.cjs review (<dir-fase> [--base <commit>|light:<id>] | --plan <id> [--base light:<id>]) [--equivalent <id>:<motivo>]... | check (<dir-fase> --tests <file...> | --plan <id> [--tests <file...>])';
// Stesso pattern degli ID di delivery.cjs (non esportato).
const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const LIGHT = 'light:';
const OBJECT_ID = /^[0-9a-f]{40}$|^[0-9a-f]{64}$/;

const { lintReasons } = require('./lint-receipt.cjs');

class UsageError extends Error {}

const normEol = (text) => String(text).replace(/\r\n/g, '\n');
const toPosix = (p) => String(p).replace(/\\/g, '/').replace(/\/+$/, '');
const rawSha = (data) => crypto.createHash('sha256').update(data).digest('hex');

function sha256Text(buf) {
  return rawSha(normEol(buf.toString('utf8')));
}

function readOpt(file) {
  try {
    return fs.readFileSync(file);
  } catch {
    return null;
  }
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function writeAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`);
  fs.renameSync(tmp, file);
}

function stageOf(root, dir) {
  const d = toPosix(dir);
  const run = JSON.parse(fs.readFileSync(path.resolve(root, d, '..', 'run.json'), 'utf8'));
  const stage = run.stages.find((s) => path.posix.dirname(toPosix(s.contract)) === d);
  if (!stage) throw new Error(`fase non trovata in run.json per ${d}`);
  return stage;
}

function codeOutputs(stage) {
  return stage.outputs.filter((o) => !toPosix(o).startsWith('.icm/') && SUPPORTED.has(path.extname(o)));
}

function gitText(spawn, root, args) {
  const r = spawn('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
  return r.status === 0 ? r.stdout : null;
}

function parseHunks(text) {
  return [...text.matchAll(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm)].map((m) => {
    const start = Number(m[1]);
    const count = m[2] === undefined ? 1 : Number(m[2]);
    return count > 0 ? [start, start + count - 1] : [start, start + 1];
  });
}

function diffNoIndex(spawn, a, b) {
  const r = spawn('git', ['diff', '--no-index', '--no-color', '-U0', '--', a, b], { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0 && r.status !== 1) throw new Error(`git diff fallito (${r.status})`);
  return r.stdout;
}

function diffTexts(spawn, oldText, newText) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qr-diff-'));
  try {
    const a = path.join(tmp, 'vecchio');
    const b = path.join(tmp, 'nuovo');
    fs.writeFileSync(a, normEol(oldText));
    fs.writeFileSync(b, normEol(newText));
    return parseHunks(diffNoIndex(spawn, a, b));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function changedRanges(root, base, rel, spawn = spawnSync) {
  const old = gitText(spawn, root, ['show', `${base}:${rel}`]);
  if (old === null) return 'new';
  return diffTexts(spawn, old, fs.readFileSync(path.resolve(root, rel), 'utf8'));
}

function differs(root, base, rel, spawn = spawnSync) {
  const r = changedRanges(root, base, rel, spawn);
  return r === 'new' || r.length > 0;
}

function revParse(spawn, root, ref) {
  const out = gitText(spawn, root, ['rev-parse', '--verify', `${ref}^{commit}`]);
  if (out === null || !/^[0-9a-f]{40}$/.test(out.trim())) throw new Error(`commit base non valido: ${ref}`);
  return out.trim();
}

function reviewEntry(root, base, rel, spawn) {
  const sha256 = sha256Text(fs.readFileSync(path.resolve(root, rel)));
  return { path: rel, sha256, ranges: changedRanges(root, base, rel, spawn) };
}

const diffDigest = (files) => sha256Text(JSON.stringify(files.map((f) => ({ path: f.path, ranges: f.ranges }))));

function validId(id) {
  if (!ID_PATTERN.test(String(id))) throw new Error(`ID non valido: ${id}`);
  return id;
}

function workDir(root, spawn, id) {
  const gitDir = gitText(spawn, root, ['rev-parse', '--git-dir']);
  if (gitDir === null) throw new Error('git-dir non risolvibile');
  return path.resolve(root, gitDir.trim(), 'claude-routing-work', validId(id));
}

function loadPlanOf(root, id) {
  validId(id);
  try {
    return require('./delivery.cjs').loadPlan(root, id);
  } catch (e) {
    throw new Error(`piano non trovato o non leggibile: ${id} (${e.message})`);
  }
}

function planTests(plan, given, root) {
  const admitted = (plan.tests || []).filter((t) => runners.RUNNER_NAMES.includes(t.runner));
  if (!admitted.length) throw new Error('nessun test con ricevuta di qualità nel piano');
  const names = [...new Set(admitted.map((t) => t.runner))];
  if (names.length > 1) throw new Error(`runner diversi nello stesso piano: ${names.join(', ')}`);
  const own = [...new Set(admitted.map((t) => runners.testFileOf(root, t)))];
  if (!given) return own;
  const extra = given.filter((t) => !own.includes(t));
  if (extra.length) throw new Error(`tests fuori piano: ${extra.join(' ')}`);
  return given;
}

function planBaseline(spawn, root, plan) {
  const ref = String(plan.baseline);
  const out = OBJECT_ID.test(ref) ? gitText(spawn, root, ['rev-parse', '--verify', `${ref}^{tree}`]) : null;
  if (out === null) throw new Error(`baseline del piano non valida: ${ref}`);
  return out.trim();
}

const LIGHT_REF = /^light:([A-Za-z0-9._-]+)$/;

function lightRefBase(spawn, root, id) {
  validId(id);
  try {
    return revParse(spawn, root, `refs/caronte/light/${id}`);
  } catch {
    throw new UsageError(`ref light:${id} assente: concedi il rimedio dal gate`);
  }
}

function planBase(spawn, root, plan, ref) {
  if (!ref) return planBaseline(spawn, root, plan);
  const m = LIGHT_REF.exec(String(ref));
  if (!m) throw new UsageError('--base non ammesso con --plan');
  return lightRefBase(spawn, root, m[1]);
}

function planOutputs(root, plan, id, base, spawn) {
  const own = codeOutputs({ outputs: plan.files }).filter((rel) => fs.existsSync(path.resolve(root, rel)));
  const out = own.filter((rel) => differs(root, base, rel, spawn));
  if (!out.length) throw new Error(`nessun file di codice del piano ${id} differisce dalla base ${base}: niente da misurare`);
  return out;
}

function planTarget(root, id, spawn) {
  const plan = loadPlanOf(root, id);
  return {
    where: path.join(workDir(root, spawn, id), 'quality', 'output'),
    unresolved: 'piano non risolvibile',
    stage: () => id,
    outputs: (base) => planOutputs(root, plan, id, base, spawn),
    base: (ref) => planBase(spawn, root, plan, ref),
    recheck: (rev) => {
      const base = planBase(spawn, root, plan, rev.baseRef);
      if (base !== rev.baseCommit) throw new Error(`baseCommit di review.json non corrisponde alla base ammessa (${rev.baseRef || 'baseline del piano'})`);
      return base;
    },
    tests: (given) => planTests(plan, given, root),
  };
}

function checkTransferred(t, dir, stage) {
  const manifest = path.posix.normalize(toPosix(t.manifest || ''));
  if (manifest !== path.posix.join(toPosix(dir), '..', 'run.json')) throw new Error(`manifest di transferred.json non corrisponde alla fase: ${t.manifest}`);
  if (t.stage !== stage.id) throw new Error(`stage di transferred.json non corrisponde alla fase: ${t.stage}`);
}

function lightBase(root, spawn, id, dir, stage) {
  const t = readJson(path.join(workDir(root, spawn, id), 'transferred.json'));
  if (!t) throw new Error(`transferred.json mancante per ${id}`);
  checkTransferred(t, dir, stage);
  if (!OBJECT_ID.test(String(t.baseCommit))) throw new Error(`baseCommit assente o non valido in transferred.json per ${id}`);
  return revParse(spawn, root, t.baseCommit);
}

function phaseTarget(root, dir, spawn) {
  return {
    where: `${dir}/output`,
    unresolved: 'fase non risolvibile da run.json',
    stage: () => stageOf(root, dir).id,
    outputs: () => codeOutputs(stageOf(root, dir)),
    base: (base) => (typeof base === 'string' && base.startsWith(LIGHT)
      ? lightBase(root, spawn, base.slice(LIGHT.length), dir, stageOf(root, dir))
      : revParse(spawn, root, base || 'HEAD')),
    tests: (given) => given,
    out: path.resolve(root, dir, 'output'),
    handoff: () => stageOf(root, dir).outputs.find((o) => path.posix.basename(toPosix(o)) === 'handoff.md') || null,
  };
}

const targetOf = (root, dir, opts, spawn) => (opts.plan ? planTarget(root, opts.plan, spawn) : phaseTarget(root, dir, spawn));
const outDirOf = (t) => t.out || t.where;

function review(root, dir, opts = {}) {
  const spawn = opts.spawn || spawnSync;
  const t = targetOf(root, dir, opts, spawn);
  const stage = t.stage();
  const baseCommit = t.base(opts.base);
  const files = [...t.outputs(baseCommit)].sort().map((rel) => reviewEntry(root, baseCommit, rel, spawn));
  const data = {
    version: 1,
    stage,
    baseCommit,
    baseRef: opts.base || null,
    reviewedAt: new Date().toISOString(),
    files,
    diffSha256: diffDigest(files),
    equivalent: opts.equivalent || [],
    lintRequired: true,
  };
  const file = path.join(outDirOf(t), 'review.json');
  writeAtomic(file, data);
  if (opts.report) opts.report(file);
  return data;
}

// Voci CRAP toccate: la piu' interna che contiene l'intervallo, altrimenti quelle che lo intersecano.
const spanOf = (e) => e.endLine - e.line;

function innermost(entries, [start, end]) {
  const inside = entries.filter((e) => e.line <= start && e.endLine >= end);
  if (inside.length) return [inside.reduce((a, b) => (spanOf(b) < spanOf(a) ? b : a))];
  return entries.filter((e) => e.line <= end && e.endLine >= start);
}

function touchedEntries(entries, ranges) {
  if (ranges === 'new') return entries;
  const located = entries.filter((e) => e.line !== null);
  const hit = ranges.flatMap((r) => innermost(located, r));
  return entries.filter((e) => e.line === null || hit.includes(e));
}

const findEntry = (list, rel) => list.find((e) => e.path === rel);
const rangesOf = (review, rel) => (findEntry(review.files, rel) || { ranges: 'new' }).ranges;
const sourceFiles = (outputs) => outputs.filter((o) => !TEST_PATTERN.test(o));

function missingReceipt(where, quality, review) {
  return [['quality.json', quality], ['review.json', review]]
    .filter(([, data]) => !data)
    .map(([name]) => `${name} mancante o non valido in ${where}`);
}

function loadReceipt(t) {
  const out = outDirOf(t);
  const quality = readJson(path.join(out, 'quality.json'));
  const review = readJson(path.join(out, 'review.json'));
  const missing = missingReceipt(t.where, quality, review);
  if (missing.length) return { reasons: missing };
  try {
    return { reasons: [], quality, review, outputs: t.outputs(t.recheck && t.recheck(review)) };
  } catch (e) {
    return { reasons: [`${t.unresolved}: ${e.message}`] };
  }
}

function checkTestList(quality, tests) {
  const cmd = String(quality.testCommand);
  if (!runners.parseTestCommand(cmd)) return [`testCommand non valido: ${cmd}`];
  const tokens = cmd.split(/\s+/);
  return tests.filter((t) => !tokens.includes(t)).map((t) => `test non presente nel testCommand: ${t}`);
}

// Runner del testCommand della ricevuta, null se il comando non e' valido.
function runnerOf(quality) {
  const parsed = runners.parseTestCommand(String(quality.testCommand));
  return parsed ? parsed.runner : null;
}

function runTests(root, quality, tests, spawn) {
  const runner = runnerOf(quality);
  if (!runner) return [];
  const missing = runners.missingPrereqs(root, runner, { coverage: false, files: tests });
  if (missing.length) return missing;
  const sel = runner === 'maven' ? runners.javaTestSelector(tests, root) : null;
  const mods = sel ? reportModules(tests, root) : [];
  if (sel) runners.cleanSurefire(root, mods, sel.classes);
  const startMs = Date.now();
  const args = runners.runArgs(runner, tests, process.versions.node, root);
  const r = spawn(runners.executable(runner, root), args, { cwd: root, encoding: 'utf8', env: childEnv(runner) });
  return [...failReasons(runner, r.status, tests), ...mavenGreenReasons(root, sel, r.status, startMs, mods)];
}

// Verde falso: uscita 0 ma nessun report surefire nuovo con test eseguiti.
function mavenGreenReasons(root, sel, status, startMs, mods) {
  if (!sel || status !== 0) return [];
  return runners.surefireErrors(root, mods, sel.classes, startMs);
}

const JAVA_TEST_MODULE = /^(?:(.*?)\/)?src\/test\/java\//;

// Moduli dove stanno i report dei test ('' e' la radice); sel.modules e' vuoto se un test sta nella radice.
function reportModules(tests, root) {
  const rel = (t) => toPosix(path.isAbsolute(t) ? path.relative(root, t) : t);
  const found = tests.map((t) => JAVA_TEST_MODULE.exec(rel(t))).filter(Boolean).map((m) => m[1] || '');
  return [...new Set(found)].sort();
}

// Ambiente del figlio: senza NODE_TEST_CONTEXT; pytest non scrive bytecode nel repository.
function childEnv(runner) {
  const { NODE_TEST_CONTEXT: _ignorato, ...env } = process.env;
  return runner === 'pytest' ? { ...env, PYTHONDONTWRITEBYTECODE: '1' } : env;
}

const PYTEST_NO_TESTS = 5;

function failReasons(runner, status, tests) {
  if (status === 0) return [];
  if (runner === 'pytest' && status === PYTEST_NO_TESTS) return [`pytest: nessun test raccolto in ${tests.join(', ')} (exit ${status}): controlla nome del file e selettore`];
  return [`${runner === 'node' ? 'node --test' : runner} fallito (exit ${status})`];
}

const nonEmptyStr = (v) => isStr(v) && v.length > 0;

// Con pytest la ricevuta deve dichiarare le versioni di Python e pytest.
function pythonReasons(quality) {
  if (runnerOf(quality) !== 'pytest') return [];
  const p = quality.python;
  return isObj(p) && nonEmptyStr(p.version) && nonEmptyStr(p.pytest) ? [] : ['ricevuta Python incompleta: mancano le versioni di Python o pytest; rigenera la ricevuta'];
}

const JAVA_INCOMPLETE = 'ricevuta Java incompleta: mancano le versioni di Java, Maven, JaCoCo o SpotBugs; rigenera la ricevuta';

// Con Maven la ricevuta deve dichiarare le versioni di Java, Maven, JaCoCo e SpotBugs.
function javaReasons(quality) {
  if (runnerOf(quality) !== 'maven') return [];
  const j = quality.java;
  const ok = isObj(j) && ['version', 'maven', 'jacoco', 'spotbugs'].every((k) => nonEmptyStr(j[k]));
  return ok ? [] : [JAVA_INCOMPLETE];
}

function shaReason(name, rel, entry, current) {
  if (!entry) return [`${rel} assente da ${name}`];
  return entry.sha256 === current ? [] : [`sha256 di ${rel} diverso da quello in ${name}`];
}

function checkOutput(root, quality, review, rel) {
  const buf = readOpt(path.resolve(root, rel));
  const current = buf === null ? null : sha256Text(buf);
  return [
    ...shaReason('quality.json', rel, findEntry(quality.files, rel), current),
    ...shaReason('review.json', rel, findEntry(review.files, rel), current),
  ];
}

function rangeReasons(root, review, rel, spawn) {
  const entry = findEntry(review.files, rel);
  if (!entry) return [];
  const now = changedRanges(root, review.baseCommit, rel, spawn);
  if (JSON.stringify(now) !== JSON.stringify(entry.ranges)) return [`intervalli cambiati di ${rel} diversi da review.json`];
  return now.length === 0 ? [`nessuna riga cambiata in ${rel}`] : [];
}

function logReason(label, buf, expected) {
  if (buf === null) return [`${label}: log mancante`];
  return rawSha(buf) === expected ? [] : [`${label}: sha256 del log diverso dalla ricevuta`];
}

const JAVA_MAIN = /^(?:(.*?)\/)?src\/main\/java\/(?:(.+)\/)?([^/]+\.java)$/;

// Sorgenti .java di produzione tra gli output, con modulo, package e nome del file.
function javaSources(outputs) {
  return sourceFiles(outputs).map((f) => ({ f, m: JAVA_MAIN.exec(toPosix(f)) })).filter((x) => x.m)
    .map(({ f, m }) => ({ file: f, module: m[1] || '', pkg: m[2] || '', name: m[3] }));
}

const jacocoPathOf = (module) => (module ? `${module}/target/site/jacoco/jacoco.xml` : 'target/site/jacoco/jacoco.xml');

// Il file e' elencato nel suo package del report JaCoCo.
function inJacocoXml(xml, src) {
  const head = `name="${src.pkg}"`;
  return xml.split('<package ').slice(1).some((part) => part.startsWith(head) && part.includes(`<sourcefile name="${src.name}"`));
}

function jacocoXmlOf(root, files, module) {
  const entry = files.find((e) => isObj(e) && toPosix(e.path) === jacocoPathOf(module));
  const buf = entry && isStr(entry.log) ? readOpt(path.resolve(root, entry.log)) : null;
  return buf === null ? '' : buf.toString('utf8');
}

function jacocoEntryReasons(root, e) {
  if (!isObj(e) || !isStr(e.path) || !isStr(e.log)) return ['copertura jacoco: voce senza path o log'];
  return logReason(`jacoco ${e.path}`, readOpt(path.resolve(root, e.log)), e.sha256);
}

function jacocoReasons(root, quality, outputs) {
  const files = quality.coverage.files;
  if (runnerOf(quality) !== 'maven') return ['copertura jacoco ammessa solo con il runner maven'];
  if (!Array.isArray(files)) return ['copertura jacoco: files deve essere un array'];
  const absent = javaSources(outputs).filter((s) => !inJacocoXml(jacocoXmlOf(root, files, s.module), s));
  return [...files.flatMap((e) => jacocoEntryReasons(root, e)), ...absent.map((s) => `${s.file} assente dalla copertura JaCoCo`)];
}

function lcovReasons(root, quality, outputs) {
  const cov = quality.coverage;
  const buf = readOpt(path.resolve(root, cov.log));
  const sf = buf === null ? [] : toPosix(buf.toString('utf8')).split('\n').filter((l) => l.startsWith('SF:'));
  const absent = sourceFiles(outputs).filter((f) => !sf.some((l) => l.endsWith(f)));
  return [...logReason('coverage', buf, cov.sha256), ...absent.map((f) => `${f} assente dalla copertura lcov`)];
}

function checkCoverage(root, quality, outputs) {
  const format = isObj(quality.coverage) ? quality.coverage.format : undefined;
  if (format === 'jacoco') return jacocoReasons(root, quality, outputs);
  if (runnerOf(quality) === 'maven') return ['copertura Maven: il formato deve essere jacoco'];
  return lcovReasons(root, quality, outputs);
}

function checkTool(root, name, tool) {
  if (!tool || !Number.isInteger(tool.exit)) return [`${name}: exit mancante o non numerico`];
  return logReason(name, readOpt(path.resolve(root, tool.log)), tool.logSha256);
}

function checkToolLogs(root, tools, v2) {
  const names = ['crapper', 'mutator'].concat(v2 || tools.dryer ? ['dryer'] : []);
  return names.flatMap((name) => checkTool(root, name, tools[name]));
}

function crapReasons(quality, review, rel) {
  const entries = quality.crap.filter((c) => c.file === rel);
  if (!entries.length) return [`${rel}: nessuna voce CRAP`];
  return touchedEntries(entries, rangesOf(review, rel))
    .filter((e) => e.crap >= CRAP_LIMIT)
    .map((e) => `${rel}: ${e.name} ha CRAP ${e.crap} (limite ${CRAP_LIMIT})`);
}

function checkCrap(quality, review, outputs) {
  return sourceFiles(outputs).flatMap((rel) => crapReasons(quality, review, rel));
}

// Come per CRAP: conta solo la form che coincide con una voce toccata (la piu' interna).
function formTouched(item, quality, review) {
  const ranges = rangesOf(review, item.file);
  if (ranges === 'new' || item.line == null) return true;
  const entries = quality.crap.filter((c) => c.file === item.file);
  return touchedEntries(entries, ranges).some((e) => e.line === item.line && e.endLine === item.endLine);
}

function itemReason(kind, item, quality, review, motivated) {
  if (item.id === 'missing') return [`${item.file}: nessun risultato del mutator recente`];
  if (motivated.has(item.id) || !formTouched(item, quality, review)) return [];
  return [`${kind} ${item.id} (${item.form}) in ${item.file} senza motivazione`];
}

function checkForms(quality, review) {
  const motivated = new Set(review.equivalent.map((e) => e.id));
  const survivors = quality.survivors.flatMap((s) => itemReason('sopravvissuto', s, quality, review, motivated));
  const uncovered = quality.uncovered.filter((u) => u.count > 0).flatMap((u) => itemReason('sito non coperto', u, quality, review, motivated));
  return [...survivors, ...uncovered];
}

function staleReasons(rev, outputs) {
  return rev.files.filter((f) => !outputs.includes(f.path))
    .map((f) => `${f.path} in review.json non differisce più dalla base: rigenera review`);
}


// ---- Ricevuta v2: mutation per file (D5, D6, I3, I4, I9, I11, I12) e dryer (DR3, DR5-DR10) ----
const MODES = new Set(['full', 'incremental', 'lines']);
const FP_KEYS = ['mutator', 'command', 'node', 'timeoutFactor', 'tests', 'deps', 'runner', 'python', 'java', 'maven'];
const DEPS_EXCLUDED = ['.icm/', 'docs/', 'doc/', 'coverage/', 'target/', '.metrics/'];
const JS_NODE = new Set(['.js', '.cjs', '.mjs']);
const DRY_EXT = new Set(['.js', '.cjs', '.mjs', '.jsx', '.ts', '.tsx', '.mts', '.cts', '.py', '.java']);
const DRY_MAX = { threshold: 0.8, minLines: 4, minNodes: 20 };
const DRY_SCORE = 0.8;
const CANARY_FILES = ['__caronte_canary__.ts', '__caronte_canary__.py', '__caronte_canary__.java'];
// Copie del dryer: .js/.cjs/.mjs -> +".ts", .jsx -> +".tsx" (DR1); .ts .tsx .mts .cts restano.
const DRY_COPY = /\.(?:js|cjs|mjs)\.ts$|\.jsx\.tsx$/;

const isInt = Number.isInteger;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string';
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const hits = (ranges, a, b) => ranges === 'new' || ranges.some(([s, e]) => s <= b && e >= a);
const defaultToolsDir = () => process.env.UB_TOOLS_DIR || path.join(os.homedir(), '.caronte', 'ub-tools');
const differing = (a, b, keys) => keys.filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));

// Impronta (I3): sha256 aggregato dei file .py in <toolsDir>/mutator/src/mutator, ordinati per nome.
function mutatorDigest(toolsDir) {
  const dir = path.join(toolsDir, 'mutator', 'src', 'mutator');
  let names;
  try {
    names = fs.readdirSync(dir).filter((n) => n.endsWith('.py')).sort();
  } catch {
    return null;
  }
  const parts = names.map((n) => [n, readOpt(path.join(dir, n))]);
  if (!parts.length || parts.some(([, b]) => b === null)) return null;
  return rawSha(parts.map(([n, b]) => `${n}\0${rawSha(b)}`).join('\n'));
}

const isExcludedDep = (f) => f.endsWith('.md') || DEPS_EXCLUDED.some((p) => f.startsWith(p));

function depsDigest(root, spawn, source) {
  const out = gitText(spawn, root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
  if (out === null) return null;
  const skip = toPosix(source);
  const files = [...new Set(out.split('\0').filter(Boolean).map(toPosix))].filter((f) => f !== skip && !isExcludedDep(f)).sort();
  const part = (f) => {
    const b = readOpt(path.resolve(root, f));
    return `${f}\0${b === null ? '-' : rawSha(b)}`;
  };
  return rawSha(files.map(part).join('\n'));
}

function testsMap(root, tests) {
  const entries = [...tests].map(toPosix).sort().map((p) => [p, readOpt(path.resolve(root, p))]);
  if (entries.some(([, b]) => b === null)) return null;
  return Object.fromEntries(entries.map(([p, b]) => [p, { size: b.length, sha256: rawSha(b) }]));
}

// Restituisce {mutator, source, command, node, timeoutFactor, tests, deps} oppure null se git non risponde,
// se i sorgenti del mutator, il sorgente o un test non sono leggibili.
function fingerprint({ root, source, tests = [], command, timeoutFactor, runner, python, java, toolsDir = defaultToolsDir(), spawn = spawnSync, nodeVersion = process.version }) {
  const sourceBuf = readOpt(path.resolve(root, source));
  const mutator = mutatorDigest(toolsDir);
  const deps = depsDigest(root, spawn, source);
  const map = testsMap(root, tests);
  if ([sourceBuf, mutator, deps, map].some((v) => v === null)) return null;
  return { mutator, source: sha256Text(sourceBuf), command, node: nodeVersion, timeoutFactor, tests: map, deps, ...runnerPrint(root, runner), ...pythonPrint(python), ...mavenPrint(root, runner, java) };
}

// Solo con Maven entrano nell'impronta le versioni e i file di configurazione (pom, wrapper).
function mavenPrint(root, runner, java) {
  if (runner !== 'maven') return {};
  const files = Object.fromEntries(mavenFiles(root).map((f) => [f, rawSha(readOpt(path.resolve(root, f)))]));
  return { java, maven: files };
}

const MODULE_TAG = /<module>([^<]*)<\/module>/g;

function modulesOf(pomText) {
  const block = /<modules>([\s\S]*?)<\/modules>/.exec(pomText.replace(/<!--[\s\S]*?-->/g, ''));
  return block ? [...block[1].matchAll(MODULE_TAG)].map((m) => m[1].trim()).filter(Boolean) : [];
}

const insideRoot = (rel) => rel !== '..' && !rel.startsWith('../') && !path.posix.isAbsolute(rel);

// Pom dei moduli, letti ricorsivamente; chi esce dalla radice o non ha pom si ignora.
function modulePoms(root, dir, seen) {
  const pom = path.posix.join(dir, 'pom.xml');
  const buf = seen.has(dir) ? null : readOpt(path.resolve(root, pom));
  seen.add(dir);
  if (buf === null) return [];
  const subs = modulesOf(buf.toString('utf8')).map((m) => path.posix.normalize(path.posix.join(dir, toPosix(m)))).filter(insideRoot);
  return [pom, ...subs.flatMap((d) => modulePoms(root, d, seen))];
}

// File di configurazione Maven esistenti, percorsi posix ordinati.
function mavenFiles(root) {
  const wrapper = '.mvn/wrapper/maven-wrapper.properties';
  const poms = modulePoms(root, '.', new Set()).map((p) => p.replace(/^\.\//, ''));
  const all = [wrapper, ...poms].filter((f) => readOpt(path.resolve(root, f)) !== null);
  return [...new Set(all)].sort();
}

// La chiave python entra nell'impronta solo se presente: le ricevute esistenti restano uguali.
function pythonPrint(python) {
  return python === undefined ? {} : { python };
}

// Solo vitest e jest entrano nell'impronta: per node la chiave resta assente.
function runnerPrint(root, runner) {
  if (runner !== 'vitest' && runner !== 'jest') return {};
  return { runner: { name: runner, version: runners.runnerVersion(root, runner) } };
}

function mutationShape(rel, m) {
  return [
    ...(MODES.has(m.mode) ? [] : [`${rel}: mutation.mode non valido: ${m.mode}`]),
    ...(isInt(m.workers) && m.workers >= 1 ? [] : [`${rel}: mutation.workers non intero o minore di 1`]),
    ...(isInt(m.exit) ? [] : [`${rel}: mutation.exit non numerica`]),
  ];
}

function timeoutReasons(rel, m, quality) {
  if (runnerOf(quality) === 'maven') return m.timeouts === null ? [] : [`${rel}: timeouts deve essere null con Maven`];
  if (m.command === quality.testCommand) return m.timeouts === null ? [] : [`${rel}: timeouts deve essere null con il comando canonico`];
  return isInt(m.timeouts) && m.timeouts >= 0 ? [] : [`${rel}: timeouts deve essere un intero >= 0 con un comando diverso dal canonico`];
}

function selectedOf(m) {
  return isObj(m.tests) && Array.isArray(m.tests.selected) ? m.tests.selected : [];
}

const commandTests = (cmd) => (runners.parseTestCommand(cmd) || { tests: [] }).tests.map(toPosix);

function coverageReasons(rel, quality, declared) {
  const want = commandTests(quality.testCommand);
  const missing = want.filter((p) => !declared.includes(p));
  const foreign = declared.filter((p) => !want.includes(p));
  return [
    ...(missing.length ? [`${rel}: test del testCommand assenti da selected ed excluded: ${missing.join(' ')}`] : []),
    ...(foreign.length ? [`${rel}: test estranei al testCommand: ${foreign.join(' ')}`] : []),
  ];
}

function testListReasons(rel, m, quality) {
  const t = m.tests;
  if (!isObj(t) || !Array.isArray(t.selected) || !Array.isArray(t.excluded)) return [`${rel}: mutation.tests deve avere selected ed excluded come array`];
  const selected = t.selected.map(toPosix);
  const excluded = t.excluded.map(toPosix);
  const both = excluded.filter((p) => selected.includes(p));
  return [
    ...(both.length ? [`${rel}: test sia selezionati sia esclusi: ${both.join(' ')}`] : []),
    ...coverageReasons(rel, quality, [...selected, ...excluded]),
  ];
}

function mutationLogReasons(root, rel, m) {
  if (!isObj(m.log)) return [`${rel}: mutation.log mancante`];
  return logReason(`${rel} mutation`, readOpt(path.resolve(root, String(m.log.path))), m.log.sha256);
}

const formIsTouched = (f, ranges) => f.line == null || hits(ranges, f.line, f.endLine);

function normLines(lines) {
  if (!Array.isArray(lines)) return null;
  const out = lines.map((l) => (isInt(l) ? [l, l] : l));
  return out.every((r) => Array.isArray(r) && r.length === 2 && r.every(isInt)) ? out : null;
}

// Il mutator salta i siti con site.line fuori da lines: ogni riga a..b deve stare nell'unione.
function covers(ranges, a, b) {
  let at = a;
  for (const [s, e] of [...ranges].sort((x, y) => x[0] - y[0])) {
    if (s > at) break;
    if (e >= at) at = e + 1;
  }
  return at > b;
}

const linesEnforced = (m) => m.mode === 'lines' || (m.mode === 'incremental' && m.lines != null);

function linesReasons(rel, m, touched) {
  if (!linesEnforced(m)) return [];
  const ranges = normLines(m.lines);
  if (!ranges) return [`${rel}: mutation.lines mancante o non valido con modalità ${m.mode}`];
  return touched
    .filter((f) => f.line == null || !covers(ranges, f.line, f.endLine))
    .map((f) => `${rel}: funzione toccata ${f.id} (righe ${f.line}-${f.endLine}) fuori da lines`);
}

const isCount = (v) => isInt(v) && v >= 0;
const COUNTS = ['sites', 'killed', 'survived', 'uncovered'];

const countReasons = (rel, m) => ['sites', 'killed', 'survived', 'uncovered', 'executed']
  .filter((k) => !isCount(m[k])).map((k) => `${rel}: mutation.${k} non intero o negativo`);

const formCountReasons = (rel, f) => COUNTS.filter((k) => !isCount(f[k])).map((k) => `${rel}: ${f.id} ${k} non intero o negativo`);

function formReasons(rel, f) {
  const bad = formCountReasons(rel, f);
  return bad.length ? bad : sumReasons(rel, f);
}

const sumReasons = (rel, f) => (f.killed + f.survived + f.uncovered === f.sites ? [] : [`${rel}: ${f.id} killed+survived+uncovered diverso da sites`]);

function formsReasons(rel, m, ranges) {
  if (!Array.isArray(m.forms)) return [`${rel}: mutation.forms mancante`];
  const touched = m.forms.filter((f) => formIsTouched(f, ranges));
  const empty = m.forms.length === 0 && m.sites > 0 ? [`${rel}: mutation.forms vuoto con sites > 0`] : [];
  return [...empty, ...countReasons(rel, m), ...touched.flatMap((f) => formReasons(rel, f)), ...linesReasons(rel, m, touched)];
}

const newFileReasons = (rel, m, ranges) => (ranges === 'new' && m.mode !== 'full' ? [`${rel}: file assente alla base, la modalità ${m.mode} non è ammessa (solo full)`] : []);

function diffFingerprint(rel, stored, now) {
  if (!isObj(stored)) return [`${rel}: mutation.fingerprint mancante`];
  const rest = differing(stored, now, FP_KEYS);
  return [
    ...(stored.source === now.source ? [] : [`${rel}: sorgente cambiato, incremental vietato`]),
    ...(rest.length ? [`${rel}: impronta ricalcolata diversa (${rest.join(', ')})`] : []),
  ];
}

function fingerprintReasons(ctx, rel, m) {
  if (m.mode !== 'incremental') return [];
  const now = fingerprint({ root: ctx.root, source: rel, tests: selectedOf(m), command: m.command, timeoutFactor: m.timeoutFactor, runner: runnerOf(ctx.quality), python: ctx.quality.python, java: ctx.quality.java, toolsDir: ctx.toolsDir, spawn: ctx.spawn });
  return now === null ? [`${rel}: impronta non ricalcolabile, incremental non ammesso`] : diffFingerprint(rel, m.fingerprint, now);
}

function samePrintReasons(rel, prev, cur) {
  const d = differing(prev, cur, FP_KEYS);
  return d.length ? [`${rel}: reuse same con impronta diversa (${d.join(', ')})`] : [];
}

function prefixReason(root, rel, cur, [p, saved]) {
  const buf = readOpt(path.resolve(root, p));
  const gone = [`${rel}: test ${p} rimosso, reuse test-prefix non ammesso`];
  if (buf === null) return gone;
  if (!isObj(cur.tests) || !(p in cur.tests)) return gone;
  const ok = isObj(saved) && buf.length >= saved.size && rawSha(buf.subarray(0, saved.size)) === saved.sha256;
  return ok ? [] : [`${rel}: test ${p} non è un prefisso esatto di quello salvato, reuse test-prefix non ammesso`];
}

function prefixReasons(root, rel, prev, cur) {
  const d = differing(prev, cur, FP_KEYS.filter((k) => k !== 'tests'));
  const head = d.length ? [`${rel}: reuse test-prefix con impronta diversa (${d.join(', ')})`] : [];
  const saved = isObj(prev.tests) ? Object.entries(prev.tests) : [];
  return [...head, ...saved.flatMap((e) => prefixReason(root, rel, cur, e))];
}

function reuseReasons(root, rel, m) {
  const r = m.reuse;
  if (r === undefined) return [];
  if (!isObj(r) || !isObj(r.previous) || !isObj(m.fingerprint)) return [`${rel}: reuse non valido (servono kind, previous e fingerprint)`];
  if (r.kind === 'same') return samePrintReasons(rel, r.previous, m.fingerprint);
  if (r.kind === 'test-prefix') return prefixReasons(root, rel, r.previous, m.fingerprint);
  return [`${rel}: reuse.kind non ammesso: ${r.kind}`];
}

function mutationReasons(ctx, rel) {
  const entry = findEntry(ctx.quality.files, rel);
  if (!entry) return [];
  const m = entry.mutation;
  if (!isObj(m)) return [`${rel}: mutation mancante in quality.json v2`];
  const ranges = rangesOf(ctx.review, rel);
  return [
    ...mutationShape(rel, m),
    ...timeoutReasons(rel, m, ctx.quality),
    ...testListReasons(rel, m, ctx.quality),
    ...mutationLogReasons(ctx.root, rel, m),
    ...newFileReasons(rel, m, ranges),
    ...formsReasons(rel, m, ranges),
    ...fingerprintReasons(ctx, rel, m),
    ...reuseReasons(ctx.root, rel, m),
  ];
}

// ---- Dryer ----
const cmp = (x, y) => (x < y ? -1 : x > y ? 1 : 0);
const sideHash = (s) => (s.sha256 !== undefined ? s.sha256 : rawSha(normEol(s.text)));

// Identita' di coppia (DR6). Lato = {file, text} oppure {file, sha256}; file POSIX relativo alla root.
function dryPairId(a, b) {
  const sides = [a, b].map((s) => [toPosix(s.file), sideHash(s)]).sort((x, y) => cmp(x[0], y[0]) || cmp(x[1], y[1]));
  return rawSha(['dry', ...sides.flat()].join('\n')).slice(0, 12);
}

// Il percorso nell'esito del dryer e' quello della copia: si toglie il suffisso aggiunto (DR1).
function dryOriginalPath(file) {
  const p = toPosix(file);
  return DRY_COPY.test(p) ? p.slice(0, p.lastIndexOf('.')) : p;
}

function ednAtom(a) {
  if (a === 'nil') return null;
  if (a === 'true' || a === 'false') return a === 'true';
  return /^[-+]?\d/.test(a) && !Number.isNaN(Number(a)) ? Number(a) : a;
}

const EDN_ESCAPES = { n: '\n', t: '\t', r: '\r' };
const ednString = (raw) => raw.replace(/\\(.)/gs, (_, c) => (c in EDN_ESCAPES ? EDN_ESCAPES[c] : c));

function ednTokens(text) {
  return [...String(text).replace(/;[^\n]*/g, '').matchAll(/"((?:[^"\\]|\\.)*)"|([{}[\]])|([^\s,{}[\]"]+)/gs)]
    .map((m) => (m[1] !== undefined ? { t: 'str', v: ednString(m[1]) } : m[2] ? { t: 'p', v: m[2] } : { t: 'atom', v: m[3] }));
}

function ednMap(items) {
  if (items.length % 2) throw new Error('EDN: mappa con numero dispari di elementi');
  return items.reduce((out, v, i) => (i % 2 ? out : Object.assign(out, { [String(v).replace(/^:/, '')]: items[i + 1] })), {});
}

const isClose = (tok, close) => Boolean(tok) && tok.t === 'p' && tok.v === close;

function ednCollect(cur, close) {
  const out = [];
  while (!isClose(cur.tokens[cur.i], close)) {
    out.push(ednValue(cur));
  }
  cur.i += 1;
  return out;
}

function ednValue(cur) {
  const tok = cur.tokens[cur.i++];
  if (!tok) throw new Error('EDN incompleto');
  if (tok.t === 'str') return tok.v;
  if (tok.t === 'atom') return ednAtom(tok.v);
  if (tok.v === '[') return ednCollect(cur, ']');
  if (tok.v === '{') return ednMap(ednCollect(cur, '}'));
  throw new Error(`EDN: ${tok.v} inatteso`);
}

const readEdn = (text) => ednValue({ tokens: ednTokens(text), i: 0 });

function ednSide(s) {
  if (!isObj(s) || !isStr(s.file) || !isInt(s['start-line']) || !isInt(s['end-line'])) throw new Error('EDN: lato di coppia non valido');
  return { file: dryOriginalPath(s.file), start: s['start-line'], end: s['end-line'] };
}

function ednCandidate(c) {
  if (!isObj(c) || !isNum(c.score)) throw new Error('EDN: candidato senza :score');
  return { score: c.score, language: c.language, leftNodes: c['left-nodes'], rightNodes: c['right-nodes'], left: ednSide(c.left), right: ednSide(c.right) };
}

// Parser di dry.edn: restituisce [{score, language, leftNodes, rightNodes, left{file,start,end}, right{...}}]
// con i percorsi gia' riportati al nome originale (dryOriginalPath). Lancia Error se il formato non e' valido.
function parseDryEdn(text) {
  const doc = readEdn(text);
  if (!isObj(doc) || !Array.isArray(doc.candidates)) throw new Error('EDN: manca :candidates');
  return doc.candidates.map(ednCandidate);
}

const analyzedOk = (a) => isObj(a) && isStr(a.file) && isStr(a.ext) && typeof a.canary === 'boolean' && (a.nodeCheck === null || isInt(a.nodeCheck));
const sideOk = (s) => isObj(s) && isStr(s.file) && isInt(s.start) && isInt(s.end) && isStr(s.sha256);
const pairOk = (p) => isObj(p) && isStr(p.id) && isNum(p.score) && p.touched === true && sideOk(p.left) && sideOk(p.right);
const DRY_SHAPE = [
  ['threshold', isNum],
  ['minLines', isNum],
  ['minNodes', isNum],
  ['edn', (v) => isObj(v) && isStr(v.path) && isStr(v.sha256)],
  ['corpus', (v) => isObj(v) && isInt(v.count) && isStr(v.sha256)],
  ['analyzed', (v) => Array.isArray(v) && v.every(analyzedOk)],
  ['pairs', (v) => Array.isArray(v) && v.every(pairOk)],
  ['untouched', isInt],
];

const dryShape = (dry) => DRY_SHAPE.filter(([k, ok]) => !ok(dry[k])).map(([k]) => `dry.${k} mancante o di tipo errato`);
const dryLimits = (dry) => Object.entries(DRY_MAX).filter(([k, max]) => dry[k] > max).map(([k, max]) => `dry.${k} ${dry[k]} maggiore del massimo ${max}`);
const dryerExit = (d) => (d && isInt(d.exit) && d.exit !== 0 ? [`dryer: exit ${d.exit} diverso da 0`] : []);

function analyzedReason(rel, dry) {
  const ext = path.extname(rel);
  if (!DRY_EXT.has(ext)) return [`dryer: lettura non provabile per ${ext}`];
  const a = dry.analyzed.find((x) => toPosix(x.file) === toPosix(rel));
  if (!a) return [`dryer: ${rel} assente da dry.analyzed`];
  return [
    ...(a.canary === true ? [] : [`dryer: canarino non letto in ${rel}`]),
    ...(JS_NODE.has(ext) && a.nodeCheck !== 0 ? [`dryer: node --check non riuscito per ${rel} (${a.nodeCheck})`] : []),
  ];
}

// DR8.4 e DR10: ogni soggetto deve essere stato letto (canarino) e, se JS, passare node --check.
const dryAnalyzedReasons = (subjects, dry) => subjects.flatMap((rel) => analyzedReason(rel, dry));

const countLines = (text) => normEol(text).replace(/\n$/, '').split('\n').length;

function canarySide(root, side) {
  if (CANARY_FILES.includes(path.posix.basename(toPosix(side.file)))) return true;
  const buf = readOpt(path.resolve(root, side.file));
  return buf !== null && side.start > countLines(buf.toString('utf8'));
}

// Testo di un lato: righe start..end (1-based, incluse) del file corrente, normalizzate con normEol, unite da \n.
function sideText(root, file, start, end) {
  const buf = readOpt(path.resolve(root, file));
  return buf === null ? '' : normEol(buf.toString('utf8')).split('\n').slice(start - 1, end).join('\n');
}

function expectedPairs(ctx, subjects, cands) {
  const touched = (s) => subjects.has(s.file) && hits(rangesOf(ctx.review, s.file), s.start, s.end);
  const idOf = (c) => dryPairId(...[c.left, c.right].map((s) => ({ file: s.file, text: sideText(ctx.root, s.file, s.start, s.end) })));
  return cands
    .filter((c) => c.score >= DRY_SCORE && !canarySide(ctx.root, c.left) && !canarySide(ctx.root, c.right))
    .filter((c) => touched(c.left) || touched(c.right))
    .map((c) => ({ id: idOf(c), label: `${c.left.file}:${c.left.start}-${c.left.end} / ${c.right.file}:${c.right.start}-${c.right.end}` }));
}

function pairSetReasons(expected, dry) {
  const want = new Map(expected.map((e) => [e.id, e.label]));
  const have = new Set(dry.pairs.map((p) => p.id));
  return [
    ...[...want].filter(([id]) => !have.has(id)).map(([id, label]) => `dry.pairs: coppia toccata ${id} (${label}) assente dalla ricevuta`),
    ...[...have].filter((id) => !want.has(id)).map((id) => `dry.pairs: coppia ${id} non risulta toccata da dry.edn e review.json`),
  ];
}

function pairSideReasons(ctx, subjects, p) {
  const sides = [p.left, p.right];
  const stale = sides
    .filter((s) => subjects.has(toPosix(s.file)) && rawSha(sideText(ctx.root, s.file, s.start, s.end)) !== s.sha256)
    .map((s) => `dry.pairs ${p.id}: sha256 del lato ${s.file}:${s.start}-${s.end} diverso dalle righe correnti`);
  const canary = sides.some((s) => canarySide(ctx.root, s)) ? [`dry.pairs ${p.id}: contiene un canarino`] : [];
  const id = dryPairId(p.left, p.right) === p.id ? [] : [`dry.pairs ${p.id}: id non coerente con i lati`];
  return [...stale, ...canary, ...id];
}

const motivatedIds = (review) => new Set((Array.isArray(review.equivalent) ? review.equivalent : []).map((e) => e.id));

function dryEdnReasons(ctx, subjects, dry) {
  const buf = readOpt(path.resolve(ctx.root, dry.edn.path));
  if (buf === null) return [`dry.edn mancante: ${dry.edn.path}`];
  if (rawSha(buf) !== dry.edn.sha256) return ['dry.edn: sha256 diverso dalla ricevuta'];
  let cands;
  try {
    cands = parseDryEdn(buf.toString('utf8'));
  } catch (e) {
    return [`dry.edn non interpretabile: ${e.message}`];
  }
  const motivated = motivatedIds(ctx.review);
  return [
    ...pairSetReasons(expectedPairs(ctx, subjects, cands), dry),
    ...dry.pairs.flatMap((p) => pairSideReasons(ctx, subjects, p)),
    ...dry.pairs.filter((p) => !motivated.has(p.id)).map((p) => `dry.pairs: coppia toccata ${p.id} senza equivalente motivato in review.json`),
  ];
}

function handoffReasons(ctx, dry) {
  if (!ctx.handoff) return [];
  const rel = ctx.handoff();
  if (!rel) return ['handoff.md non dichiarato'];
  const buf = readOpt(path.resolve(ctx.root, rel));
  if (buf === null) return [`${rel}: file mancante`];
  const text = normEol(buf.toString('utf8'));
  const motivated = motivatedIds(ctx.review);
  const m = dry.pairs.filter((p) => motivated.has(p.id)).length;
  const line = `Dryer: ${dry.pairs.length} coppie toccate, ${m} motivate, ${dry.untouched} non toccate, log ${dry.edn.sha256.slice(0, 12)}`;
  return [
    ...(text.split('\n').some((l) => l.startsWith(line)) ? [] : [`${rel}: riga attesa assente: ${line}`]),
    ...dry.pairs.filter((p) => !text.includes(p.id)).map((p) => `${rel}: non cita la coppia ${p.id}`),
  ];
}

function dryReasons(ctx) {
  const { quality, outputs } = ctx;
  const dry = quality.dry;
  if (!isObj(dry)) return ['dry mancante in quality.json v2'];
  const shape = dryShape(dry);
  if (shape.length) return shape;
  const subjects = new Set(outputs.map(toPosix));
  return [
    ...dryerExit(quality.tools.dryer),
    ...dryLimits(dry),
    ...dryAnalyzedReasons(outputs, dry),
    ...dryEdnReasons(ctx, subjects, dry),
    ...handoffReasons(ctx, dry),
  ];
}

const v2Reasons = (ctx) => [...sourceFiles(ctx.outputs).flatMap((rel) => mutationReasons(ctx, rel)), ...dryReasons(ctx)];

// ---- Typecheck (C2, C6): campo facoltativo, check non rilancia tsc ----
const TS_OUTPUT = /\.(ts|tsx|mts|cts)$/;
const SKIPPED = 'tsconfig.json assente';

function skippedReasons(tc, hasTsconfig) {
  if (tc.skipped !== SKIPPED) return [`typecheck.skipped non valido: ${tc.skipped}`];
  return hasTsconfig ? ['typecheck saltato ma tsconfig.json esiste: rigenera la ricevuta'] : [];
}

function typecheckShape(tc) {
  const e = tc.errors;
  const ok = isStr(tc.command) && isInt(tc.exit) && isObj(e) && isInt(e.plan) && isInt(e.other) && isStr(tc.log) && isStr(tc.logSha256);
  return ok ? [] : ['typecheck non valido: servono command, exit, errors {plan, other}, log, logSha256'];
}

function typecheckFullReasons(root, tc) {
  const shape = typecheckShape(tc);
  if (shape.length) return shape;
  const plan = tc.errors.plan === 0 ? [] : [`typecheck: ${tc.errors.plan} errori nei file del piano`];
  return [...plan, ...logReason('typecheck', readOpt(path.resolve(root, tc.log)), tc.logSha256)];
}

function typecheckReasons(root, quality, outputs) {
  const tc = quality.typecheck;
  const hasTsconfig = fs.existsSync(path.join(root, 'tsconfig.json'));
  if (tc === undefined) {
    const needed = quality.version === 2 && hasTsconfig && outputs.some((o) => TS_OUTPUT.test(o));
    return needed ? ['typecheck mancante: rigenera la ricevuta'] : [];
  }
  if (!isObj(tc)) return ['typecheck non valido: deve essere un oggetto'];
  return 'skipped' in tc ? skippedReasons(tc, hasTsconfig) : typecheckFullReasons(root, tc);
}

function collectReasons(root, t, given, spawn, toolsDir) {
  const tests = t.tests(given);
  const rc = loadReceipt(t);
  if (rc.reasons.length) return rc.reasons;
  const { quality, review: rev, outputs } = rc;
  if (quality.version !== 1 && quality.version !== 2) return [`versione della ricevuta non supportata: ${quality.version}`];
  const v2 = quality.version === 2;
  const ctx = { root, quality, review: rev, outputs, spawn, toolsDir: toolsDir || defaultToolsDir(), handoff: t.handoff };
  return [
    ...checkTestList(quality, tests),
    ...runTests(root, quality, tests, spawn),
    ...outputs.flatMap((rel) => checkOutput(root, quality, rev, rel)),
    ...(t.recheck ? staleReasons(rev, outputs) : []),
    ...outputs.flatMap((rel) => rangeReasons(root, rev, rel, spawn)),
    ...checkCoverage(root, quality, outputs),
    ...checkToolLogs(root, quality.tools, v2),
    ...checkCrap(quality, rev, outputs),
    ...checkForms(quality, rev),
    ...typecheckReasons(root, quality, outputs),
    // lintReasons controlla anche lintPython (Ruff), vedi lint-receipt.cjs.
    ...lintReasons(ctx, { logReason, readOpt }),
    ...pythonReasons(quality),
    ...javaReasons(quality),
    ...(v2 ? v2Reasons(ctx) : []),
  ];
}

function check(root, dir, tests, opts = {}) {
  const spawn = opts.spawn || spawnSync;
  let reasons;
  try {
    reasons = collectReasons(root, targetOf(root, dir, opts, spawn), tests, spawn, opts.toolsDir);
  } catch (e) {
    reasons = [`ricevuta non valida: ${e.message}`];
  }
  return { ok: reasons.length === 0, reasons };
}

function parseEquivalent(text) {
  const m = /^([0-9a-f]{12}):(.{10,})$/s.exec(String(text));
  if (!m) throw new UsageError('--equivalent richiede <id di 12 esadecimali>:<motivo di almeno 10 caratteri>');
  return { id: m[1], reason: m[2] };
}

function parseReviewArgs(args) {
  const o = { dir: null, plan: undefined, base: undefined, equivalent: [] };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--base') o.base = args[++i];
    else if (args[i] === '--plan') o.plan = args[++i];
    else if (args[i] === '--equivalent') o.equivalent.push(parseEquivalent(args[++i]));
    else o.dir = args[i];
  }
  if (!o.dir && !o.plan) throw new UsageError(USO);
  return o;
}

function parsePlanCheck(args) {
  const rest = args.slice(2);
  if (!args[1] || (rest.length && (rest[0] !== '--tests' || rest.length < 2))) throw new UsageError(USO);
  return { plan: args[1], tests: rest.length ? rest.slice(1) : undefined };
}

function parseCheckArgs(args) {
  if (args[0] === '--plan') return parsePlanCheck(args);
  if (args.length < 3 || args[1] !== '--tests') throw new UsageError(USO);
  return { dir: args[0], tests: args.slice(2) };
}

function cmdReview(root, args, out, deps) {
  const o = parseReviewArgs(args);
  review(root, o.dir, { base: o.base, plan: o.plan, equivalent: o.equivalent, spawn: deps.spawn, report: (file) => out(`review: ${o.plan ? file : `${toPosix(o.dir)}/output/review.json`}`) });
  return 0;
}

function cmdCheck(root, args, out, deps) {
  const { dir, plan, tests } = parseCheckArgs(args);
  const res = check(root, dir, tests, { spawn: deps.spawn, plan });
  const label = plan ? `piano ${plan}` : dir;
  if (res.ok) out(`OK ${label}`);
  else res.reasons.forEach((r) => out(`RIFIUTO: ${r}`));
  return res.ok ? 0 : 1;
}

const COMMANDS = new Map([['review', cmdReview], ['check', cmdCheck]]);

function main(argv, env = process.env, out = (s) => console.log(s), err = (s) => console.error(s), deps = {}) {
  const [name, ...rest] = argv;
  const cmd = COMMANDS.get(name);
  if (!cmd) {
    err(USO);
    return 2;
  }
  try {
    return cmd(env.CLAUDE_PROJECT_DIR || process.cwd(), rest, out, deps);
  } catch (e) {
    err(`errore: ${e.message}`);
    return e instanceof UsageError ? 2 : 1;
  }
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { SUPPORTED, TEST_PATTERN, DRY_EXT, sha256Text, stageOf, codeOutputs, changedRanges, differs, review, check, main, fingerprint, diffFingerprint, samePrintReasons, dryPairId, parseDryEdn, dryOriginalPath, dryAnalyzedReasons, planTests, typecheckReasons, mavenFiles, javaReasons, javaSources, timeoutReasons, runTests };
