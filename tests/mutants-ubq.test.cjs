'use strict';
// Test mirati ai mutanti sopravvissuti di tools/ub-quality/ub-quality.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const cli = path.join(__dirname, '..', 'tools', 'ub-quality', 'ub-quality.cjs');
const { main, findShell } = require(cli);
const w = path.win32;
const D = path.delimiter;
const DEFAULT_SH = 'C:\\Program Files\\Git\\bin\\sh.exe';

function fakeTools() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ubq-mut-'));
  for (const t of ['crapper', 'dryer', 'mutator']) fs.mkdirSync(path.join(dir, t));
  return dir;
}

function drive({ platform = 'linux', results = {}, files = ['a.py'] } = {}) {
  const dir = fakeTools();
  const calls = [];
  const lines = [];
  const spawn = (cmd, args, opts) => {
    calls.push({ cmd, args, opts });
    const tool = [cmd, ...args].map((x) => path.basename(x)).find((x) => ['crapper', 'dryer', 'mutator'].includes(x));
    return results[tool] || { status: 0 };
  };
  const status = main(['--run', ...files], { UB_TOOLS_DIR: dir, PATH: '', ProgramFiles: 'C:\\Program Files' },
    (s) => lines.push(s), { spawn, platform, exists: () => true });
  return { status, calls, lines };
}

function captureStderr(fn) {
  const orig = process.stderr.write;
  const writes = [];
  process.stderr.write = (chunk) => { writes.push(String(chunk)); return true; };
  try { fn(); } finally { process.stderr.write = orig; }
  return writes;
}

const HINT = /Modalita sviluppatore/;

test('findShell legge PATH quando Path non esiste (riga 102)', () => {
  const exists = (p) => p === w.join('onlyupper', 'sh.exe');
  assert.equal(findShell({ PATH: 'onlyupper' }, exists), w.join('onlyupper', 'sh.exe'));
});

test('findShell legge Path quando PATH non esiste (riga 102)', () => {
  const exists = (p) => p === w.join('onlymixed', 'bash.exe');
  assert.equal(findShell({ Path: 'onlymixed' }, exists), w.join('onlymixed', 'bash.exe'));
});

test('findShell scarta system32 e prende la prima cartella valida (riga 103)', () => {
  const env = { PATH: ['sysx\\System32', 'SYSY\\SYSTEM32\\wbem', 'good'].join(D), ProgramFiles: 'PF' };
  assert.equal(findShell(env, () => true), w.join('good', 'sh.exe'));
  const onlySys = (p) => p.toLowerCase().includes('system32');
  assert.equal(findShell(env, onlySys), null);
});

test('findShell senza ProgramFiles usa C:\\Program Files (riga 105)', () => {
  const exists = (p) => p === DEFAULT_SH;
  assert.equal(findShell({ PATH: '' }, exists), DEFAULT_SH);
});

test('findShell con ProgramFiles impostato lo usa al posto del default (riga 105)', () => {
  const custom = w.join('PFX', 'Git', 'usr', 'bin', 'sh.exe');
  assert.equal(findShell({ PATH: '', ProgramFiles: 'PFX' }, (p) => p === custom), custom);
  assert.equal(findShell({ PATH: '', ProgramFiles: 'PFX' }, (p) => p === DEFAULT_SH), null);
});

test('EPERM solo su stderr stampa il suggerimento (riga 122)', () => {
  let r;
  captureStderr(() => { r = drive({ results: { mutator: { status: 1, stderr: 'EPERM: operation not permitted, symlink' } } }); });
  assert.match(r.lines.join('\n'), HINT);
});

test('EPERM solo su error.code stampa il suggerimento (riga 122)', () => {
  const r = drive({ results: { mutator: { status: 1, error: Object.assign(new Error('x'), { code: 'EPERM' }) } } });
  assert.match(r.lines.join('\n'), HINT);
});

test('senza EPERM nessun suggerimento, anche per il mutator (righe 122, 139)', () => {
  let r;
  captureStderr(() => { r = drive({ results: { mutator: { status: 1, stderr: 'altro errore' } } }); });
  assert.doesNotMatch(r.lines.join('\n'), HINT);
  const r2 = drive({ results: { mutator: { status: 1, error: Object.assign(new Error('x'), { code: 'ENOENT' }) } } });
  assert.doesNotMatch(r2.lines.join('\n'), HINT);
});

test('EPERM su un tool diverso dal mutator non stampa il suggerimento (riga 139)', () => {
  let r;
  captureStderr(() => { r = drive({ results: { crapper: { status: 1, stderr: 'EPERM' }, dryer: { status: 1, error: Object.assign(new Error('x'), { code: 'EPERM' }) } } }); });
  assert.doesNotMatch(r.lines.join('\n'), HINT);
});

test('stdio: pipe su stderr solo per il mutator (riga 134)', () => {
  const r = drive();
  const byTool = Object.fromEntries(r.calls.map((c) => [path.basename(c.cmd), c.opts.stdio]));
  assert.deepEqual(byTool.mutator, ['inherit', 'inherit', 'pipe']);
  assert.equal(byTool.crapper, 'inherit');
  assert.equal(byTool.dryer, 'inherit');
});

test('lo stderr del mutator viene riemesso solo se stringa non vuota (riga 136)', () => {
  const writes = captureStderr(() => { drive({ results: { mutator: { status: 0, stderr: 'avviso-mutator' } } }); });
  assert.deepEqual(writes, ['avviso-mutator']);
  assert.deepEqual(captureStderr(() => { drive({ results: { mutator: { status: 0, stderr: '' } } }); }), []);
  assert.deepEqual(captureStderr(() => { drive({ results: { mutator: { status: 0 } } }); }), []);
});
