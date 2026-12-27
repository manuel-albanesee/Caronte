'use strict';
// Processo figlio: legge { toolsDir, root, files } da stdin e scrive i problemi di Ruff su stdout.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { SELECT, TEST_OFF, TEST_FILE } = require('./ruff-rules.cjs');
const { ruffBinary } = require('./lint-tools.cjs');

const GROUP_SIZE = 100;
const OK_STATUS = [0, 1];
const toPosix = p => String(p).replace(/\\/g, '/');

// Ruff 0.16 dà `invalid-syntax` per un errore di sintassi; le versioni precedenti null.
function ruleCode(code) {
  return code && code !== 'invalid-syntax' ? `ruff/${code}` : 'ruff/syntax-error';
}

function toFindings(filePath, messages) {
  return messages.map(m => ({
    path: filePath,
    ruleId: ruleCode(m.code),
    line: (m.location && m.location.row) || 1,
    column: (m.location && m.location.column) || 1,
    message: m.message,
  }));
}

function checkRelative(rel) {
  const p = toPosix(rel);
  const bad = !p || p.startsWith('/') || /^[A-Za-z]:/.test(p) || p.split('/').includes('..');
  if (bad) throw new Error(`percorso non valido: ${rel}`);
  return p;
}

function writeFiles(dir, files) {
  for (const f of files) {
    const rel = checkRelative(f.path);
    const target = path.join(dir, ...rel.split('/'));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, f.text);
  }
}

function groups(list) {
  const out = [];
  for (let i = 0; i < list.length; i += GROUP_SIZE) out.push(list.slice(i, i + GROUP_SIZE));
  return out;
}

function ruffArgs(files) {
  return ['check', '--isolated', '--no-cache', '--output-format', 'json', '--select', SELECT.join(','), '--ignore-noqa', ...files];
}

function runGroup(spawn, bin, cwd, files) {
  const r = spawn(bin, ruffArgs(files), { cwd, encoding: 'utf8', shell: false, maxBuffer: 256 * 1024 * 1024 });
  if (r.error || !OK_STATUS.includes(r.status)) {
    const why = r.error ? r.error.message : `uscita ${r.status}: ${String(r.stderr || '').trim()}`;
    throw new Error(`ruff fallito (${why})`);
  }
  return JSON.parse(String(r.stdout || '[]') || '[]');
}

function relativeName(dir, filename) {
  const abs = path.isAbsolute(filename) ? filename : path.join(dir, filename);
  return toPosix(path.relative(dir, abs));
}

function groupFindings(dir, messages) {
  const byFile = new Map();
  for (const m of messages) {
    const rel = relativeName(dir, m.filename);
    byFile.set(rel, [...(byFile.get(rel) || []), m]);
  }
  return [...byFile].flatMap(([rel, list]) => toFindings(rel, list));
}

function dropTestOff(findings) {
  return findings.filter(f => !(TEST_FILE.test(f.path) && Object.hasOwn(TEST_OFF, f.ruleId)));
}

// Analizza i file in una cartella temporanea; `spawn` è iniettabile per i test.
function analyze(input, spawn = spawnSync) {
  const rels = input.files.map(f => checkRelative(f.path));
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'ruff-run-')));
  try {
    writeFiles(dir, input.files);
    const bin = ruffBinary(input.toolsDir);
    const found = groups(rels).flatMap(g => groupFindings(dir, runGroup(spawn, bin, dir, g)));
    return dropTestOff(found);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function readStdin() {
  return new Promise((resolve, reject) => {
    const chunks = [];
    process.stdin.on('data', c => chunks.push(c));
    process.stdin.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    process.stdin.on('error', reject);
  });
}

async function main() {
  const input = JSON.parse(await readStdin());
  process.stdout.write(JSON.stringify(analyze(input)), () => {});
}

module.exports = { toFindings, analyze, GROUP_SIZE };

if (require.main === module) {
  main().catch(e => {
    process.stderr.write(String(e && e.stack || e) + '\n');
    process.exitCode = 1;
  });
}
