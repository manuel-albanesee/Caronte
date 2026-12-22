'use strict';
// Casi reali R1-R8 del runner live: copia fissa del repository e oracoli calcolati con fs e git.
// Contratto: .icm/ptc-real-cases/02_scenari/CONTEXT.md.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const REPO = path.resolve(__dirname, '..', '..');
const FIXED_COMMIT = '504c0903bf3d9e7f4f7f5589cd18719b8da05901';
const CASE_IDS = ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8'];
const EXCLUDES = ['.icm/ptc-bench*', '.icm/ptc-recipes-desc', '.icm/ptc-real-cases', 'docs/*Benchmark*', 'tools/ptc-local', '.claude/skills/ptc-locale', 'CLAUDE.md'];
const BIG = 1024 * 1024 * 1024;

// ---------- copia ----------
function writeCopy(root, repo = REPO, commit = FIXED_COMMIT) {
  const specs = ['.', ...EXCLUDES.map((e) => `:(exclude)${e}`)];
  const tar = execFileSync('git', ['-c', 'core.autocrlf=false', '-c', 'core.eol=lf', 'archive', '--format=tar', commit, '--', ...specs], { cwd: repo, maxBuffer: BIG });
  fs.mkdirSync(root, { recursive: true });
  execFileSync('tar', ['-x', '-C', root], { input: tar, maxBuffer: BIG });
}

// ---------- utilita ----------
function trackedFiles(root) {
  const out = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8', maxBuffer: BIG });
  return out.split('\n').filter((f) => f !== '').sort();
}

const readText = (root, rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const linesOf = (text) => text.split('\n');
const countMatching = (text, test) => linesOf(text).filter(test).length;
const directChildren = (files, dir, ext) => files.filter((f) => path.posix.dirname(f) === dir && f.endsWith(ext));

function lineCount(text) {
  if (text === '') return 0;
  const breaks = text.split('\n').length - 1;
  return text.endsWith('\n') ? breaks : breaks + 1;
}

// ---------- oracoli ----------
function oracleR1(root) {
  const icm = require(path.join(root, '.claude', 'routing', 'icm.cjs'));
  const st = icm.status(icm.loadRun(root, '.icm/ptc-locale-v2/run.json'));
  return { runId: st.runId, next: st.next, stages: st.stages.map((s) => ({ id: s.id, ok: s.ok })) };
}

function oracleR2(root) {
  const re = /isolationStrict|CARONTE_ISOLATION/;
  const rows = trackedFiles(root).filter((f) => f.endsWith('.cjs')).map((f) => ({ path: f, righe: countMatching(readText(root, f), (l) => re.test(l)) }));
  return rows.filter((r) => r.righe > 0);
}

function r3Counts(text) {
  const has = (needle) => countMatching(text, (l) => l.includes(needle));
  return { kitAsset: has('kitAsset'), snapshotAt: has('snapshotAt'), 'previous-files': has('previous-files') };
}

function oracleR3(root) {
  return { 'install.cjs': r3Counts(readText(root, 'install.cjs')), 'auto-update.cjs': r3Counts(readText(root, 'auto-update.cjs')) };
}

function frontmatter(text) {
  const lines = text.split(/\r?\n/);
  if (lines[0] !== '---') return [];
  const end = lines.indexOf('---', 1);
  return end < 0 ? [] : lines.slice(1, end);
}

function unquote(v) {
  const q = v.length >= 2 && (v[0] === '"' || v[0] === "'") && v[v.length - 1] === v[0];
  return q ? v.slice(1, -1) : v;
}

function fmValue(lines, key) {
  const line = lines.find((l) => l.startsWith(`${key}:`));
  if (line === undefined) return null;
  const v = unquote(line.slice(key.length + 1).trim());
  return v === '' ? null : v;
}

function oracleR4(root) {
  return directChildren(trackedFiles(root), '.claude/agents', '.md').map((f) => {
    const fm = frontmatter(readText(root, f));
    return { file: f, name: fmValue(fm, 'name'), model: fmValue(fm, 'model') };
  });
}

function oracleR5(root) {
  return directChildren(trackedFiles(root), 'tools/ptc-bench', '.cjs').map((f) => {
    const buf = fs.readFileSync(path.join(root, f));
    return { path: f, bytes: buf.length, righe: lineCount(buf.toString('utf8')) };
  });
}

const REQUIRE_RE = /require\((['"])(\.\.?\/[^'"]*)\1\)/g;
const PROCESS_RE = /spawnSync|execFileSync|execSync/;
const DELETE_RE = /rmSync|unlinkSync/;

function relativeRequires(text) {
  return [...new Set([...text.matchAll(REQUIRE_RE)].map((m) => m[2]))].sort();
}

function oracleR6(root) {
  return directChildren(trackedFiles(root), '.claude/hooks', '.cjs').map((f) => ({ path: f, moduli: relativeRequires(readText(root, f)) }));
}

function lineNumbers(text, re) {
  return linesOf(text).flatMap((l, i) => (re.test(l) ? [i + 1] : []));
}

function oracleR7(root) {
  const files = trackedFiles(root).filter((f) => f.startsWith('.claude/') && f.endsWith('.cjs'));
  const rows = files.map((f) => {
    const text = readText(root, f);
    return { path: f, processi: lineNumbers(text, PROCESS_RE), cancellazioni: lineNumbers(text, DELETE_RE) };
  });
  return rows.filter((r) => r.processi.length > 0 || r.cancellazioni.length > 0);
}

function oracleR8(root) {
  const file = path.join(root, '.claude', 'routing', 'policy.cjs');
  const none = { riga: null, valori: [] };
  if (!fs.existsSync(file)) return none;
  const lines = linesOf(fs.readFileSync(file, 'utf8'));
  const i = lines.findIndex((l) => l.startsWith('const EFFORTS = '));
  if (i < 0) return none;
  return { riga: i + 1, valori: [...lines[i].matchAll(/(['"])([^'"]*)\1/g)].map((m) => m[2]) };
}

const ORACLES = { R1: oracleR1, R2: oracleR2, R3: oracleR3, R4: oracleR4, R5: oracleR5, R6: oracleR6, R7: oracleR7, R8: oracleR8 };

function oracleFor(id, root) {
  const fn = ORACLES[id];
  if (!fn) throw new Error(`caso sconosciuto: ${id}`);
  return fn(root);
}

module.exports = { FIXED_COMMIT, CASE_IDS, writeCopy, oracleFor, lineCount, frontmatter, fmValue };
