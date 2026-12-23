#!/usr/bin/env node
'use strict';
// Ricevuta di qualita' verificabile: review registra il diff revisionato, check valida la ricevuta
// prodotta dal wrapper dei tool di qualita'. Nessuna dipendenza, nessuna shell.
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const SUPPORTED = new Set(['.js', '.cjs', '.mjs', '.ts', '.tsx', '.jsx', '.py', '.rs', '.go', '.java']);
const TEST_PATTERN = /(^|[\\/])(tests?|__tests__|spec)[\\/]|\.(test|spec)\.[^.]+$|_test\.[^.]+$|(^|[\\/])test_[^\\/]+$/;
const CRAP_LIMIT = 10;
const USO = 'Uso: quality-receipt.cjs review <dir-fase> [--base <commit>] [--equivalent <id>:<motivo>]... | check <dir-fase> --tests <file...>';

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

function review(root, dir, opts = {}) {
  const spawn = opts.spawn || spawnSync;
  const stage = stageOf(root, dir);
  const baseCommit = revParse(spawn, root, opts.base || 'HEAD');
  const files = [...codeOutputs(stage)].sort().map((rel) => reviewEntry(root, baseCommit, rel, spawn));
  const data = {
    version: 1,
    stage: stage.id,
    baseCommit,
    reviewedAt: new Date().toISOString(),
    files,
    diffSha256: diffDigest(files),
    equivalent: opts.equivalent || [],
  };
  writeAtomic(path.resolve(root, dir, 'output', 'review.json'), data);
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

function missingReceipt(dir, quality, review) {
  return [['quality.json', quality], ['review.json', review]]
    .filter(([, data]) => !data)
    .map(([name]) => `${name} mancante o non valido in ${dir}/output`);
}

function loadReceipt(root, dir) {
  const out = path.resolve(root, dir, 'output');
  const quality = readJson(path.join(out, 'quality.json'));
  const review = readJson(path.join(out, 'review.json'));
  const missing = missingReceipt(dir, quality, review);
  if (missing.length) return { reasons: missing };
  try {
    return { reasons: [], quality, review, outputs: codeOutputs(stageOf(root, dir)) };
  } catch (e) {
    return { reasons: [`fase non risolvibile da run.json: ${e.message}`] };
  }
}

function checkTestList(quality, tests) {
  const cmd = String(quality.testCommand);
  if (!cmd.startsWith('node --test ')) return [`testCommand non valido: ${cmd}`];
  const tokens = cmd.split(/\s+/);
  return tests.filter((t) => !tokens.includes(t)).map((t) => `test non presente nel testCommand: ${t}`);
}

function runTests(root, tests, spawn) {
  const { NODE_TEST_CONTEXT: _ignorato, ...env } = process.env;
  const r = spawn(process.execPath, ['--test', ...tests], { cwd: root, encoding: 'utf8', env });
  return r.status === 0 ? [] : [`node --test fallito (exit ${r.status})`];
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

function checkCoverage(root, quality, outputs) {
  const cov = quality.coverage;
  const buf = readOpt(path.resolve(root, cov.log));
  const sf = buf === null ? [] : toPosix(buf.toString('utf8')).split('\n').filter((l) => l.startsWith('SF:'));
  const absent = sourceFiles(outputs).filter((f) => !sf.some((l) => l.endsWith(f)));
  return [...logReason('coverage', buf, cov.sha256), ...absent.map((f) => `${f} assente dalla copertura lcov`)];
}

function checkTool(root, name, tool) {
  if (!tool || !Number.isInteger(tool.exit)) return [`${name}: exit mancante o non numerico`];
  return logReason(name, readOpt(path.resolve(root, tool.log)), tool.logSha256);
}

function checkToolLogs(root, tools) {
  const names = ['crapper', 'mutator'].concat(tools.dryer ? ['dryer'] : []);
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

function collectReasons(root, dir, tests, spawn) {
  const rc = loadReceipt(root, dir);
  if (rc.reasons.length) return rc.reasons;
  const { quality, review: rev, outputs } = rc;
  return [
    ...checkTestList(quality, tests),
    ...runTests(root, tests, spawn),
    ...outputs.flatMap((rel) => checkOutput(root, quality, rev, rel)),
    ...outputs.flatMap((rel) => rangeReasons(root, rev, rel, spawn)),
    ...checkCoverage(root, quality, outputs),
    ...checkToolLogs(root, quality.tools),
    ...checkCrap(quality, rev, outputs),
    ...checkForms(quality, rev),
  ];
}

function check(root, dir, tests, opts = {}) {
  let reasons;
  try {
    reasons = collectReasons(root, dir, tests, opts.spawn || spawnSync);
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
  const o = { dir: null, base: undefined, equivalent: [] };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--base') o.base = args[++i];
    else if (args[i] === '--equivalent') o.equivalent.push(parseEquivalent(args[++i]));
    else o.dir = args[i];
  }
  if (!o.dir) throw new UsageError(USO);
  return o;
}

function parseCheckArgs(args) {
  if (args.length < 3 || args[1] !== '--tests') throw new UsageError(USO);
  return { dir: args[0], tests: args.slice(2) };
}

function cmdReview(root, args, out, deps) {
  const o = parseReviewArgs(args);
  review(root, o.dir, { base: o.base, equivalent: o.equivalent, spawn: deps.spawn });
  out(`review: ${toPosix(o.dir)}/output/review.json`);
  return 0;
}

function cmdCheck(root, args, out, deps) {
  const { dir, tests } = parseCheckArgs(args);
  const res = check(root, dir, tests, { spawn: deps.spawn });
  if (res.ok) out(`OK ${dir}`);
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

module.exports = { SUPPORTED, TEST_PATTERN, sha256Text, stageOf, codeOutputs, changedRanges, review, check, main };
