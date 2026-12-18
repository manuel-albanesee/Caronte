'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const iso = require('../isolation.cjs');

const POSIX = process.platform !== 'win32';
const SKIP_EXEC = POSIX ? false : 'esegue un finto binario shell: solo POSIX';
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const mk = (p) => fs.mkdtempSync(path.join(os.tmpdir(), `caronte-toctou-${p}-`));
const privDirs = () => fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('caronte-sandlock-')).sort();
const fakeScript = (marker, runTail = '') => `#!/bin/sh\ncase "$1" in\n  --version) echo "sandlock 1.0";;\n  check) echo "Status: supported";;\n  *) ${runTail || `echo ${marker}`};;\nesac\n`;

function fakeBin(content) {
  const d = mk('bin');
  const bin = path.join(d, 'sandlock');
  fs.writeFileSync(bin, content, { mode: 0o700 });
  if (POSIX) fs.chmodSync(bin, 0o700);
  return { d, bin };
}

function spec(over = {}) {
  return { runId: 'rt', attemptId: 'a1', cwd: mk('cwd'), command: process.execPath, args: ['-e', '1'], timeoutMs: 1500, ...over };
}

test('snapshotVerifiedBinary: copia i byte, sha identico, cleanup rimuove la cartella', () => {
  const { d, bin } = fakeBin('contenuto-verificato');
  try {
    const before = privDirs();
    const s = iso.snapshotVerifiedBinary(bin, sha('contenuto-verificato'));
    assert.ok(s.path && typeof s.cleanup === 'function');
    assert.notEqual(path.resolve(s.path), path.resolve(bin));
    assert.equal(fs.readFileSync(s.path, 'utf8'), 'contenuto-verificato');
    assert.ok(!path.resolve(s.path).startsWith(path.resolve(process.cwd())));
    s.cleanup();
    assert.equal(fs.existsSync(path.dirname(s.path)), false);
    assert.deepEqual(privDirs(), before);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('(d) la copia e 0o500 e la cartella 0o700 (solo POSIX)', { skip: POSIX ? false : 'mode POSIX' }, () => {
  const { d, bin } = fakeBin('x');
  try {
    const s = iso.snapshotVerifiedBinary(bin, sha('x'));
    assert.equal(fs.statSync(s.path).mode & 0o777, 0o500);
    assert.equal(fs.statSync(path.dirname(s.path)).mode & 0o777, 0o700);
    s.cleanup();
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('(b) sha atteso diverso: BLOCCATO binario-alterato, nessuna cartella creata', () => {
  const { d, bin } = fakeBin('sostituito');
  try {
    const before = privDirs();
    const r = iso.snapshotVerifiedBinary(bin, sha('originale'));
    assert.equal(r.status, 'BLOCCATO');
    assert.equal(r.category, 'binario-alterato');
    assert.deepEqual(privDirs(), before);
    const gone = iso.snapshotVerifiedBinary(path.join(d, 'assente'), sha('x'));
    assert.equal(gone.category, 'binario-alterato');
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('(e) copia alterata: BLOCCATO e cartella rimossa', () => {
  const { d, bin } = fakeBin('buono');
  try {
    const before = privDirs();
    const r = iso.snapshotVerifiedBinary(bin, sha('buono'), { write: (dest) => fs.writeFileSync(dest, 'malevolo') });
    assert.equal(r.status, 'BLOCCATO');
    assert.equal(r.category, 'binario-alterato');
    assert.match(r.detail, /copia/);
    assert.deepEqual(privDirs(), before);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('(a) sostituzione dopo la verifica: gira il contenuto verificato', { skip: SKIP_EXEC }, async () => {
  const orig = fakeScript('MARCATORE_ORIGINALE');
  const { d, bin } = fakeBin(orig);
  const before = privDirs();
  try {
    const a = iso.createSandlockAdapter({
      bin, hostPlatform: 'linux', expectedSha256: sha(orig),
      afterVerify: () => { fs.chmodSync(bin, 0o700); fs.writeFileSync(bin, fakeScript('MARCATORE_SOSTITUITO')); },
    });
    const r = await a.run(spec(), {});
    assert.equal(r.status, 'OK');
    assert.match(r.stdout, /MARCATORE_ORIGINALE/);
    assert.doesNotMatch(r.stdout, /SOSTITUITO/);
    assert.deepEqual(privDirs(), before);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('(b) sostituzione prima della verifica: BLOCCATO, nessuna esecuzione', { skip: SKIP_EXEC }, async () => {
  const orig = fakeScript('MARCATORE_ORIGINALE');
  const { d, bin } = fakeBin(fakeScript('MARCATORE_SOSTITUITO'));
  try {
    const a = iso.createSandlockAdapter({ bin, hostPlatform: 'linux', expectedSha256: sha(orig) });
    const r = await a.run(spec(), {});
    assert.equal(r.status, 'BLOCCATO');
    assert.equal(r.category, 'binario-alterato');
    assert.equal(r.stdout, undefined);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('(c) cartella privata rimossa dopo esito FALLITO, spec non valida e timeout', { skip: SKIP_EXEC }, async () => {
  const script = fakeScript('M', 'if [ "$FAKE" = x ]; then :; fi; case "$*" in *SLEEPME*) sleep 30;; *) exit 3;; esac');
  const { d, bin } = fakeBin(script);
  const before = privDirs();
  try {
    const a = iso.createSandlockAdapter({ bin, hostPlatform: 'linux', expectedSha256: sha(script) });
    const failed = await a.run(spec(), {});
    assert.equal(failed.status, 'FALLITO');
    assert.deepEqual(privDirs(), before);
    const bad = await a.run(spec({ cwd: '-non-valido' }), {});
    assert.equal(bad.status, 'BLOCCATO');
    assert.deepEqual(privDirs(), before);
    const slow = await a.run(spec({ args: ['SLEEPME'], timeoutMs: 300 }), {});
    assert.equal(slow.status, 'TIMEOUT');
    assert.deepEqual(privDirs(), before);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
