'use strict';
// Test mirati ai mutanti sopravvissuti in isolated-delivery.cjs (fase 11_mut_deliv).
// File autonomo: gli helper sono copiati da tests/isolated-delivery.test.cjs, non importati.
// Portabile: fixture in directory temporanee, nessun symlink; i test con bit di modo sono solo POSIX.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const iso = require('../isolation.cjs');
const d = require('../isolated-delivery.cjs');

const POSIX = process.platform !== 'win32';
const tmpRoots = [];
function tmp(prefix = 'caronte-mutd-') {
  const p = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  tmpRoots.push(p);
  return p;
}
process.on('exit', () => { for (const p of tmpRoots) { try { fs.rmSync(p, { recursive: true, force: true }); } catch { /* best effort */ } } });

function write(root, rel, content) {
  const f = path.join(root, ...rel.split('/'));
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, content);
}
function withEnv(vars, fn) {
  const saved = {};
  for (const k of Object.keys(vars)) saved[k] = process.env[k];
  for (const [k, v] of Object.entries(vars)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  try { return fn(); } finally {
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
}

/** base e candidato come mappe percorso -> contenuto (null = assente). */
function pair(baseFiles, candFiles) {
  const baseDir = tmp(); const candidateDir = tmp();
  for (const [p, c] of Object.entries(baseFiles)) write(baseDir, p, c);
  for (const [p, c] of Object.entries(candFiles)) write(candidateDir, p, c);
  return { baseDir, candidateDir };
}
function thrownMessage(fn) {
  try { fn(); } catch (e) { return e.message; }
  return null;
}

// ---- freezeCandidate: argomenti, ordinamento, limiti, perimetro (L97-L199) ----

test('freezeCandidate: baseDir e candidateDir sono entrambi obbligatori (L199)', () => {
  const dir = tmp();
  const msg = 'freezeCandidate: baseDir e candidateDir obbligatori';
  assert.equal(thrownMessage(() => d.freezeCandidate({ baseDir: dir })), msg);
  assert.equal(thrownMessage(() => d.freezeCandidate({ candidateDir: dir })), msg);
  assert.equal(thrownMessage(() => d.freezeCandidate()), msg);
});

test('isProtectedPath: una componente .git annidata e protetta (L97)', () => {
  assert.equal(d.isProtectedPath('x/.git/config'), true);
  assert.equal(d.isProtectedPath('x/.git'), true);
  assert.equal(d.isProtectedPath('x/ok.txt'), false);
});

test('freezeCandidate: i file sono ordinati per percorso (L147)', () => {
  const { baseDir, candidateDir } = pair({ 'm.txt': 'old\n' }, { 'm.txt': 'new\n', 'z.txt': '1', 'a.txt': '2', 'k/b.txt': '3', 'c.txt': '4' });
  const fz = d.freezeCandidate({ baseDir, candidateDir, allowedWrite: ['a.txt', 'c.txt', 'k/', 'm.txt', 'z.txt'] });
  assert.deepEqual(fz.files.map((f) => f.path), ['a.txt', 'c.txt', 'k/b.txt', 'm.txt', 'z.txt']);
  // stesso insieme in ordine inverso di creazione: l'ordine non dipende dall'ingresso
  const { baseDir: b2, candidateDir: c2 } = pair({}, { 'b.txt': '1', 'a.txt': '2' });
  assert.deepEqual(d.freezeCandidate({ baseDir: b2, candidateDir: c2, allowedWrite: ['a.txt', 'b.txt'] }).files.map((f) => f.path), ['a.txt', 'b.txt']);
});

test('freezeCandidate: limite maxFiles esatto (L148)', () => {
  const { baseDir, candidateDir } = pair({}, { 'a.txt': '1', 'b.txt': '2' });
  const allowedWrite = ['a.txt', 'b.txt'];
  assert.equal(d.freezeCandidate({ baseDir, candidateDir, allowedWrite, limits: { maxFiles: 2 } }).files.length, 2);
  assert.equal(thrownMessage(() => d.freezeCandidate({ baseDir, candidateDir, allowedWrite, limits: { maxFiles: 1 } })), 'troppi file modificati: 2 > 1');
});

test('freezeCandidate: limite maxFileBytes esatto e messaggio (L167)', () => {
  const { baseDir, candidateDir } = pair({}, { 'big.txt': '12345' });
  const allowedWrite = ['big.txt'];
  assert.equal(d.freezeCandidate({ baseDir, candidateDir, allowedWrite, limits: { maxFileBytes: 5 } }).files.length, 1);
  assert.equal(thrownMessage(() => d.freezeCandidate({ baseDir, candidateDir, allowedWrite, limits: { maxFileBytes: 4 } })), 'file troppo grande: big.txt');
});

test('freezeCandidate: limite maxTotalBytes esatto, totale parte da 0, cancellazioni pesano 0 (L169, L182, L189)', () => {
  const { baseDir, candidateDir } = pair({}, { 'a.txt': '12345', 'b.txt': '67890' });
  const allowedWrite = ['a.txt', 'b.txt'];
  assert.equal(d.freezeCandidate({ baseDir, candidateDir, allowedWrite, limits: { maxTotalBytes: 10 } }).files.length, 2);
  assert.equal(thrownMessage(() => d.freezeCandidate({ baseDir, candidateDir, allowedWrite, limits: { maxTotalBytes: 9 } })), 'dimensione totale eccessiva: 10');
  const del = pair({ 'gone.txt': 'contenuto lungo' }, {});
  const fz = d.freezeCandidate({ baseDir: del.baseDir, candidateDir: del.candidateDir, allowedWrite: ['gone.txt'], limits: { maxTotalBytes: 0 } });
  assert.deepEqual(fz.files.map((f) => [f.path, f.status, f.mode, f.postimage]), [['gone.txt', 'D', null, null]]);
});

test('freezeCandidate: file protetto fuori perimetro, messaggio esatto', () => {
  const { baseDir, candidateDir } = pair({}, { '.git/hooks/x': 'h' });
  assert.equal(
    thrownMessage(() => d.freezeCandidate({ baseDir, candidateDir, allowedWrite: ['.git/hooks/x'] })),
    'file protetto fuori perimetro (serve allowedWrite e allowProtected esatti): .git/hooks/x',
  );
});

test('freezeCandidate: cambio del solo bit eseguibile (L108, L125) [POSIX]', { skip: POSIX ? false : 'bit di modo non supportati su Windows' }, () => {
  const mk = (extra = {}) => {
    const p = pair({ 'a.txt': 'x\n', 'sub/b.txt': 'y\n', 'c.txt': 'z\n' }, { 'a.txt': 'x\n', 'sub/b.txt': 'y\n', 'c.txt': 'z\n', ...extra });
    return p;
  };
  const chmod = (dir, rel, mode) => fs.chmodSync(path.join(dir, ...rel.split('/')), mode);
  // lista vuota: tutto e ammesso
  let p = mk(); chmod(p.baseDir, 'a.txt', 0o644); chmod(p.candidateDir, 'a.txt', 0o755);
  let fz = d.freezeCandidate({ baseDir: p.baseDir, candidateDir: p.candidateDir });
  assert.deepEqual(fz.files.map((f) => [f.path, f.status, f.preimageMode, f.mode]), [['a.txt', 'M', '100644', '100755']]);
  // allowedWrite esatto e directory con barra finale
  p = mk(); chmod(p.baseDir, 'a.txt', 0o644); chmod(p.candidateDir, 'a.txt', 0o755); chmod(p.baseDir, 'sub/b.txt', 0o644); chmod(p.candidateDir, 'sub/b.txt', 0o755);
  fz = d.freezeCandidate({ baseDir: p.baseDir, candidateDir: p.candidateDir, allowedWrite: ['a.txt', 'sub//'] });
  assert.deepEqual(fz.files.map((f) => f.path), ['a.txt', 'sub/b.txt']);
  // fuori perimetro
  p = mk(); chmod(p.baseDir, 'c.txt', 0o644); chmod(p.candidateDir, 'c.txt', 0o755);
  assert.equal(thrownMessage(() => d.freezeCandidate({ baseDir: p.baseDir, candidateDir: p.candidateDir, allowedWrite: ['a.txt'] })), 'candidato fuori perimetro: c.txt');
  // prefisso di nome non e directory
  p = mk(); chmod(p.baseDir, 'c.txt', 0o644); chmod(p.candidateDir, 'c.txt', 0o755);
  assert.equal(thrownMessage(() => d.freezeCandidate({ baseDir: p.baseDir, candidateDir: p.candidateDir, allowedWrite: ['c'] })), 'candidato fuori perimetro: c.txt');
  // contenuto e modo cambiati: una sola voce (known.has)
  p = mk(); chmod(p.baseDir, 'a.txt', 0o644); write(p.candidateDir, 'a.txt', 'nuovo\n'); chmod(p.candidateDir, 'a.txt', 0o755);
  fz = d.freezeCandidate({ baseDir: p.baseDir, candidateDir: p.candidateDir, allowedWrite: ['a.txt'] });
  assert.equal(fz.files.length, 1);
  // file cancellato nel candidato e directory: nessuna voce di solo-modo
  p = pair({ 'a.txt': 'x\n', 'k.txt': 'k\n' }, { 'a.txt': 'x\n' });
  fz = d.freezeCandidate({ baseDir: p.baseDir, candidateDir: p.candidateDir, allowedWrite: ['k.txt'] });
  assert.deepEqual(fz.files.map((f) => [f.path, f.status]), [['k.txt', 'D']]);
});

// ---- runner confinato (L286-L462) ----

const FAKE_ENV = { CARONTE_ISOLATION_BACKEND: 'fake', CARONTE_ISOLATION_ALLOW_FAKE: '1' };
function settingsDir(env) {
  const dir = tmp();
  write(dir, '.claude/settings.local.json', JSON.stringify({ env }));
  return dir;
}
function runFake(script, extra = {}) {
  const dir = tmp();
  return d.confinedSpawnSync(process.execPath, ['-e', script], { cwd: dir, timeoutMs: 20000, backendName: 'fake', allowFake: true, projectDir: dir, ...extra });
}

test('confinedSpawnSync: BLOCCATO con struttura completa (L312)', () => {
  const r = d.confinedSpawnSync(process.execPath, [], { cwd: tmp(), backendName: '', env: {} });
  assert.equal(r.blocked, true);
  assert.equal(r.category, 'backend-mancante');
  assert.equal(r.pid, 0);
  assert.equal(r.status, null);
  assert.equal(r.signal, null);
  assert.equal(r.output, null);
  assert.equal(r.stdout, '');
  assert.equal(r.error.code, 'ECARONTE_BLOCCATO');
  assert.equal(r.stderr, 'BLOCCATO (backend-mancante): nessun backend configurato (CARONTE_ISOLATION_BACKEND)');
});

test('confinedSpawnSync: fake richiede allowFake esplicito o settings con ALLOW_FAKE esatto (L292)', () => {
  const noAllow = (projectDir) => d.confinedSpawnSync(process.execPath, ['-e', ''], { cwd: tmp(), backendName: 'fake', projectDir, env: {} });
  assert.equal(noAllow(settingsDir({ CARONTE_ISOLATION_ALLOW_FAKE: '1' })) .category, undefined);
  assert.equal(noAllow(settingsDir({ CARONTE_ISOLATION_ALLOW_FAKE: '0' })).category, 'backend-fake-non-ammesso');
  assert.equal(noAllow(settingsDir({})).category, 'backend-fake-non-ammesso');
  const nullEnv = tmp(); write(nullEnv, '.claude/settings.local.json', 'null');
  assert.equal(noAllow(nullEnv).category, 'backend-fake-non-ammesso');
  const noEnv = tmp(); write(noEnv, '.claude/settings.local.json', '{}');
  assert.equal(noAllow(noEnv).category, 'backend-fake-non-ammesso');
  assert.equal(noAllow(tmp()).category, 'backend-fake-non-ammesso');
});

test('confinedSpawnSync: sandlock senza pin e messaggio esatto (L336)', () => {
  const half = (env) => d.confinedSpawnSync(process.execPath, [], { cwd: tmp(), backendName: 'sandlock', projectDir: settingsDir(env), env: {} });
  const msg = 'BLOCCATO (sandlock-non-fissato): rilancia caronte isolate enable per fissare il binario';
  assert.equal(half({}).stderr, msg);
  assert.equal(half({ CARONTE_ISOLATION_SANDLOCK_BIN: '/x/sandlock' }).stderr, msg);
  assert.equal(half({ CARONTE_ISOLATION_SANDLOCK_SHA256: 'abc' }).stderr, msg);
  assert.equal(half({ CARONTE_ISOLATION_SANDLOCK_BIN: 5, CARONTE_ISOLATION_SANDLOCK_SHA256: 'abc' }).stderr, msg);
});

test('confinedSpawnSync: backend fake esegue il comando, default e filtro env (L344-L348, L369, L409-L414, L423)', () => {
  const r = withEnv(FAKE_ENV, () => runFake('process.stdout.write("OUT");process.stderr.write("ERR")'));
  assert.equal(r.error, undefined);
  assert.equal(r.status, 0);
  assert.equal(r.stdout, 'OUT');
  assert.equal(r.stderr, 'ERR');
  assert.equal(r.simulated, true);
  assert.equal(r.signal, null);
  const ex = withEnv(FAKE_ENV, () => runFake('process.exit(7)'));
  assert.equal(ex.status, 7);
  assert.equal(ex.stdout, '');
});

test('confinedSpawnSync: timeout produce ETIMEDOUT con messaggio esatto (L376, L401, L403, L423)', () => {
  const r = withEnv(FAKE_ENV, () => runFake('setTimeout(()=>{},60000)', { timeoutMs: 800 }));
  assert.equal(r.error.code, 'ETIMEDOUT');
  assert.equal(r.error.message, 'spawnSync ETIMEDOUT');
  assert.equal(r.signal, 'SIGTERM');
  assert.equal(r.status, null);
  assert.equal(r.output, null);
  assert.equal(typeof r.stdout, 'string');
  assert.equal(typeof r.stderr, 'string');
  assert.equal(typeof r.pid, 'number');
});

test('confinedSpawnSync: timeoutMs non valido torna al default e non blocca (L423)', () => {
  for (const timeoutMs of [0, -5, NaN, undefined]) {
    const r = withEnv(FAKE_ENV, () => runFake('process.stdout.write("ok")', { timeoutMs }));
    assert.equal(r.stdout, 'ok');
    assert.equal(r.status, 0);
  }
});

test('confinedSpawnSync: la directory temporanea dello spec viene rimossa (L430)', () => {
  const list = () => fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('caronte-confined-'));
  const before = list().length;
  withEnv(FAKE_ENV, () => runFake('0'));
  assert.ok(list().length <= before);
});

// run-confined da riga di comando: backendFor, runConfinedMain, finishRun
function runCli(spec) {
  const dir = tmp();
  const specFile = path.join(dir, 'spec.json');
  fs.writeFileSync(specFile, typeof spec === 'string' ? spec : JSON.stringify(spec));
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'isolated-delivery.cjs'), 'run-confined', specFile], { encoding: 'utf8', env: { PATH: process.env.PATH, Path: process.env.Path, SystemRoot: process.env.SystemRoot } });
  let out = null;
  try { out = JSON.parse(r.stdout.trim().split('\n').pop()); } catch { /* resta null */ }
  return { r, out };
}

test('run-confined: backend assente o sandlock non fissato (L436, L440, L450)', () => {
  const miss = runCli({ backendName: 'fake', allowFake: false, cwd: tmp(), command: process.execPath, args: [], timeoutMs: 1000 });
  assert.equal(miss.out.status, 'BLOCCATO');
  assert.equal(miss.out.category, 'backend-mancante');
  assert.notEqual(miss.r.status, 0);
  const noPin = (extra) => runCli({ backendName: 'sandlock', allowFake: false, cwd: tmp(), command: process.execPath, args: [], timeoutMs: 1000, ...extra });
  assert.equal(noPin({}).out.category, 'sandlock-non-fissato');
  assert.equal(noPin({ sandlockBin: 'relativo/sandlock', sandlockSha256: 'ab' }).out.category, 'sandlock-non-fissato');
  assert.equal(noPin({ sandlockBin: path.resolve('sandlock'), sandlockSha256: '' }).out.category, 'sandlock-non-fissato');
  assert.equal(noPin({ sandlockSha256: 'ab' }).out.category, 'sandlock-non-fissato');
  const unk = runCli({ backendName: 'zzz', cwd: tmp(), command: process.execPath, args: [], timeoutMs: 1000 });
  assert.equal(unk.out.category, 'backend-mancante');
});

test('run-confined: spec non valida e codice di uscita (L462)', () => {
  const bad = runCli('{non json');
  assert.equal(bad.out.status, 'BLOCCATO');
  assert.equal(bad.out.category, 'spec-non-valida');
  assert.ok(bad.r.status > 0 && bad.r.status <= 255);
  const ok = runCli({ backendName: 'fake', allowFake: true, runId: 'r', attemptId: 'a', role: 'verifica', cwd: tmp(), env: {}, envAllow: [], visibleRoots: [], command: process.execPath, args: ['-e', 'process.exit(0)'], timeoutMs: 20000 });
  assert.equal(ok.r.status, 0);
  assert.equal(ok.out.exitCode, 0);
});

// ---- chiave host, ricevute, report (L471-L605) ----

const HEX = (c) => c.repeat(64);

test('loadHostKey: chiave esistente di lunghezza errata non e sovrascritta ne fa lanciare (L480)', () => {
  const state = tmp();
  fs.writeFileSync(path.join(state, 'host.key'), Buffer.from('corta'));
  assert.equal(d.loadHostKey(state, { create: true }), null);
  assert.equal(fs.readFileSync(path.join(state, 'host.key')).toString(), 'corta');
  assert.equal(d.loadHostKey(tmp()), null);
  const created = d.loadHostKey(tmp(), { create: true });
  assert.equal(created.length, 32);
});

test('signReport e writeTestReceipt creano la chiave se manca (L577)', () => {
  const state = tmp();
  const rep = d.signReport(state, { verdict: 'APPROVATO' });
  assert.match(rep.signature, /^[0-9a-f]{64}$/);
  assert.equal(d.loadHostKey(state).length, 32);
});

test('writeTestReceipt: validazione degli argomenti con messaggi esatti (L503, L516)', () => {
  const base = { runId: 'run1', attemptId: 'att1', candidateDigest: HEX('a'), patchDigest: HEX('b'), tests: [] };
  const state = tmp();
  assert.equal(thrownMessage(() => d.writeTestReceipt(state, { ...base, runId: 'run 1!' })), 'runId/attemptId non validi');
  assert.equal(thrownMessage(() => d.writeTestReceipt(state, { ...base, attemptId: 'a/b' })), 'runId/attemptId non validi');
  assert.equal(thrownMessage(() => d.writeTestReceipt(state, { ...base, candidateDigest: 'x' })), 'ricevuta: candidateDigest non valido');
  assert.equal(thrownMessage(() => d.writeTestReceipt(state, { ...base, patchDigest: 'x' })), 'ricevuta: patchDigest non valido');
  assert.equal(thrownMessage(() => d.writeTestReceipt(state, { ...base, tests: 'no' })), 'ricevuta: tests deve essere un array');
  const { receipt } = d.writeTestReceipt(state, base);
  assert.equal(receipt.policyDigest, null);
  assert.equal(receipt.ok, false);
  assert.equal(receipt.simulated, false);
  assert.equal(d.writeTestReceipt(state, { ...base, policyDigest: 'pol', ok: true, simulated: true }).receipt.policyDigest, 'pol');
});

function goodReceipt(tests) {
  const state = tmp();
  const { receipt } = d.writeTestReceipt(state, { runId: 'r', attemptId: 'a', candidateDigest: HEX('c'), patchDigest: HEX('d'), tests, ok: true });
  return { receipt, key: d.loadHostKey(state), opts: { expectedCandidateDigest: HEX('c'), expectedPatchDigest: HEX('d') } };
}

test('validateReceipt: firma, chiave e test con motivi esatti (L491, L535, L538)', () => {
  const g = goodReceipt([{ id: 't', status: 'passed', ran: 1 }]);
  assert.deepEqual(d.validateReceipt(g.receipt, { ...g.opts, key: g.key }), { valid: true, reasons: [], warnings: [] });
  const sig = 'firma ricevuta non valida o chiave host mancante';
  assert.ok(d.validateReceipt(g.receipt, { ...g.opts, key: Buffer.alloc(31) }).reasons.includes(sig));
  assert.ok(d.validateReceipt(g.receipt, { ...g.opts, key: 'stringa' }).reasons.includes(sig));
  assert.ok(d.validateReceipt({ ...g.receipt, signature: 5 }, { ...g.opts, key: g.key }).reasons.includes(sig));
  assert.ok(d.validateReceipt({ ...g.receipt, signature: 'zz' }, { ...g.opts, key: g.key }).reasons.includes(sig));
  assert.ok(d.validateReceipt({ ...g.receipt, signature: undefined }, { ...g.opts, key: g.key }).reasons.includes(sig));
  assert.ok(d.validateReceipt({ ...g.receipt, signature: HEX('0') }, { ...g.opts, key: g.key }).reasons.includes(sig));
});

test('validateReceipt: conteggio dei test eseguiti e voci non valide (L535, L538)', () => {
  const run = (tests) => {
    const g = goodReceipt(tests);
    return d.validateReceipt(g.receipt, { ...g.opts, key: g.key }).reasons;
  };
  assert.deepEqual(run([{ id: 't', status: 'passed', ran: 1 }]), []);
  assert.deepEqual(run([{ id: 't', status: 'passed', ran: 0 }]), ['zero test eseguiti: t']);
  assert.deepEqual(run([{ id: 't', status: 'passed', ran: -1 }]), ['zero test eseguiti: t']);
  assert.deepEqual(run([{ id: 't', status: 'passed', ran: 1.5 }]), ['zero test eseguiti: t']);
  assert.deepEqual(run([{ id: 't', status: 'passed' }]), ['zero test eseguiti: t']);
  assert.deepEqual(run([{ id: 't', status: 'passed', expectMatch: false }]), []);
  assert.deepEqual(run([{ id: 't', status: 'failed', ran: 2 }]), ['test non superato: t']);
  assert.deepEqual(run([null]), ['test non valido']);
  assert.deepEqual(run(['x']), ['test non valido']);
  assert.deepEqual(run([{ status: 'passed', ran: 1 }]), ['test non valido']);
  assert.deepEqual(run([{ id: '', status: 'passed', ran: 1 }]), ['test non valido']);
});

test('validateReviewReport: criteri, lista vuota e voci non valide (L583, L599)', () => {
  const state = tmp();
  const key = d.loadHostKey(state, { create: true });
  const rep = (criteria, verdict = 'DA_CORREGGERE') => d.signReport(state, { patchDigest: HEX('1'), candidateDigest: HEX('2'), verdict, criteria });
  const opts = { patchDigest: HEX('1'), candidateDigest: HEX('2'), criteriaIds: ['C1'], key };
  const outcomes = d.OUTCOMES;
  assert.ok(outcomes.includes('APPROVATO'));
  const other = outcomes.find((o) => o !== 'APPROVATO');
  assert.deepEqual(d.validateReviewReport(rep([]), opts).reasons, ['nessun criterio valutato', 'criterio non coperto: C1']);
  assert.deepEqual(d.validateReviewReport(rep([{ id: 'C1', outcome: other }]), opts).reasons, []);
  assert.deepEqual(d.validateReviewReport(rep([null]), opts).reasons, ['criterio non valido', 'criterio non coperto: C1']);
  assert.deepEqual(d.validateReviewReport(rep(['C1']), opts).reasons, ['criterio non valido', 'criterio non coperto: C1']);
  assert.deepEqual(d.validateReviewReport(rep([{ id: 5, outcome: other }]), opts).reasons, ['criterio non valido', 'criterio non coperto: C1']);
  assert.deepEqual(d.validateReviewReport(rep([{ id: 'C1', outcome: 'boh' }]), opts).reasons, ['esito non valido: C1']);
  assert.deepEqual(d.validateReviewReport(rep([{ id: 'C1', outcome: other }, { id: 'C1', outcome: other }]), opts).reasons, ['criterio duplicato: C1']);
  assert.deepEqual(d.validateReviewReport(rep([{ id: 'C1', outcome: other }, { id: 'Z', outcome: other }]), opts).reasons, ['criterio sconosciuto: Z']);
  assert.deepEqual(d.validateReviewReport(rep([{ id: 'C1', outcome: other }], 'APPROVATO'), opts).reasons, ['verdict APPROVATO con criteri non approvati']);
});

// ---- lock del repository (L643-L710) ----

function lockWith(holder) {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'caronte-isolation-apply.lock'), typeof holder === 'string' ? holder : JSON.stringify(holder));
  return dir;
}
const agoIso = (ms) => new Date(Date.now() - ms).toISOString();
const DEAD_PID = 2147483646;

test('acquireRepoLock: processo vivo mantiene il lock anche se vecchio (L648, L649)', () => {
  const dir = lockWith({ pid: process.pid, at: agoIso(3600000) });
  const r = d.acquireRepoLock(dir);
  assert.equal(r.ok, false);
  assert.equal(r.category, 'lock-attivo');
  assert.equal(r.detail, 'lock occupato');
  assert.equal(r.holder.pid, process.pid);
});

test('acquireRepoLock: pid non valido o morto con lock vecchio viene recuperato (L648)', () => {
  for (const pid of [0, -1, 1.5, 'abc', null, DEAD_PID]) {
    const dir = lockWith({ pid, at: agoIso(3600000) });
    const r = d.acquireRepoLock(dir);
    assert.equal(r.ok, true, `pid ${String(pid)}`);
    d.releaseRepoLock(r);
  }
});

test('acquireRepoLock: soglia di eta del lock e holder illeggibile (L666, L668)', () => {
  const fresh = d.acquireRepoLock(lockWith({ pid: DEAD_PID, at: agoIso(300000) }));
  assert.equal(fresh.ok, false);
  assert.equal(fresh.category, 'lock-attivo');
  const old = d.acquireRepoLock(lockWith({ pid: DEAD_PID, at: agoIso(900000) }));
  assert.equal(old.ok, true);
  const noAt = d.acquireRepoLock(lockWith({ pid: DEAD_PID }));
  assert.equal(noAt.ok, false);
  const badAt = d.acquireRepoLock(lockWith({ pid: DEAD_PID, at: 'non una data' }));
  assert.equal(badAt.ok, false);
  const garbage = d.acquireRepoLock(lockWith('non json'));
  assert.equal(garbage.ok, false);
  assert.equal(garbage.category, 'lock-attivo');
  assert.equal(garbage.holder, null);
});

test('acquireRepoLock: errore diverso da EEXIST e restituito senza categoria (L703)', () => {
  const r = d.acquireRepoLock(path.join(tmp(), 'inesistente'));
  assert.equal(r.ok, false);
  assert.equal(r.category, undefined);
  assert.match(r.detail, /ENOENT/);
});

test('acquireRepoLock: dopo il recupero lascia un lock valido e rimuove i file stale (L687, L690)', () => {
  const dir = lockWith({ pid: DEAD_PID, at: agoIso(3600000) });
  const r = d.acquireRepoLock(dir);
  assert.equal(r.ok, true);
  const left = fs.readdirSync(dir);
  assert.deepEqual(left, ['caronte-isolation-apply.lock']);
  assert.equal(JSON.parse(fs.readFileSync(r.file, 'utf8')).pid, process.pid);
  d.releaseRepoLock(r);
  assert.deepEqual(fs.readdirSync(dir), []);
});

// ---- applyCandidate (L726-L979) ----

function git(cwd, ...args) {
  const r = spawnSync('git', ['-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}
function mkRepo() {
  const repo = tmp('caronte-repo-');
  git(repo, 'init', '-q');
  git(repo, 'config', 'user.email', 't@example.invalid');
  git(repo, 'config', 'user.name', 'Test');
  git(repo, 'config', 'core.autocrlf', 'false');
  write(repo, 'a.txt', 'alfa\nbeta\ngamma\n');
  write(repo, 'b.txt', 'uno\ndue\n');
  write(repo, 'sub/c.txt', 'cc\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'base');
  return repo;
}
function prepare() {
  const allowedWrite = ['a.txt', 'sub/'];
  const repo = mkRepo();
  const baseDir = path.join(tmp(), 'base');
  const exp = iso.exportCommit(repo, 'HEAD', baseDir);
  const candDir = path.join(tmp(), 'cand');
  fs.cpSync(baseDir, candDir, { recursive: true });
  write(candDir, 'a.txt', 'alfa\nBETA\ngamma\n');
  write(candDir, 'sub/new.txt', 'nuovo\n');
  fs.rmSync(path.join(candDir, 'sub', 'c.txt'));
  const frozen = d.freezeCandidate({ baseDir, candidateDir: candDir, allowedWrite });
  const state = tmp('caronte-state-');
  const patchFile = path.join(state, 'cand.patch');
  fs.writeFileSync(patchFile, frozen.patch);
  const { receipt } = d.writeTestReceipt(state, {
    runId: 'run1', attemptId: 'att1', candidateDigest: frozen.candidateDigest, patchDigest: frozen.patchDigest,
    policyDigest: 'p', tests: [{ id: 't', status: 'passed', ran: 3 }], ok: true,
  });
  const report = d.signReport(state, {
    patchDigest: frozen.patchDigest, candidateDigest: frozen.candidateDigest, verdict: 'APPROVATO',
    criteria: [{ id: 'C1', outcome: 'APPROVATO' }, { id: 'C2', outcome: 'APPROVATO' }],
  });
  const args = {
    repoRoot: repo, patchFile, patchDigest: frozen.patchDigest, baseCommit: exp.commit,
    scopeFiles: frozen.files, receipt, report, confirm: true, journalDir: path.join(state, 'journal'),
    expectedCandidateDigest: frozen.candidateDigest, criteriaIds: ['C1', 'C2'], stateDir: state, allowedWrite,
  };
  return { repo, frozen, state, args, journal: path.join(state, 'journal', 'apply-run1-att1.json') };
}
const brief = (r) => ({ status: r.status, category: r.category, detail: r.detail });

test('applyCandidate: argomenti obbligatori con messaggi esatti (L766, L771)', () => {
  const p = prepare();
  assert.deepEqual(brief(d.applyCandidate({ ...p.args, confirm: undefined })), { status: 'BLOCCATO', category: 'conferma-mancante', detail: 'apply richiede confirm === true' });
  const detail = 'repoRoot, patchFile, journalDir, scopeFiles obbligatori';
  for (const k of ['repoRoot', 'patchFile', 'journalDir']) {
    assert.deepEqual(brief(d.applyCandidate({ ...p.args, [k]: undefined })), { status: 'BLOCCATO', category: 'parametri-non-validi', detail }, k);
  }
  assert.deepEqual(brief(d.applyCandidate({ ...p.args, scopeFiles: 'no' })), { status: 'BLOCCATO', category: 'parametri-non-validi', detail });
  const aw = 'allowedWrite vuoto: perimetro di scrittura obbligatorio';
  assert.deepEqual(brief(d.applyCandidate({ ...p.args, allowedWrite: [] })), { status: 'BLOCCATO', category: 'parametri-non-validi', detail: aw });
  assert.deepEqual(brief(d.applyCandidate({ ...p.args, allowedWrite: 'a.txt' })), { status: 'BLOCCATO', category: 'parametri-non-validi', detail: aw });
  // scope vuoto: allowedWrite vuoto non basta a bloccare, si passa al controllo successivo
  assert.deepEqual(brief(d.applyCandidate({ ...p.args, scopeFiles: [], allowedWrite: [], stateDir: undefined })),
    { status: 'BLOCCATO', category: 'chiave-host-mancante', detail: 'stateDir obbligatorio' });
});

test('applyCandidate: chiave host assente e repository non valido (L784)', () => {
  const p = prepare();
  assert.deepEqual(brief(d.applyCandidate({ ...p.args, stateDir: tmp() })), { status: 'BLOCCATO', category: 'chiave-host-mancante', detail: 'host.key assente o non valida' });
  assert.deepEqual(brief(d.applyCandidate({ ...p.args, repoRoot: tmp() })), { status: 'BLOCCATO', category: 'repo-non-valido', detail: 'non e un repository git' });
  const sub = path.join(p.args.repoRoot, 'sub');
  assert.deepEqual(brief(d.applyCandidate({ ...p.args, repoRoot: sub })), { status: 'BLOCCATO', category: 'repo-non-valido', detail: 'repoRoot non e la radice del repository' });
  const missing = d.applyCandidate({ ...p.args, repoRoot: path.join(tmp(), 'nulla') });
  assert.equal(missing.category, 'repo-non-valido');
  assert.match(missing.detail, /ENOENT/);
});

test('applyCandidate: report valido ma non approvato usa il verdict nel dettaglio (L825)', () => {
  const p = prepare();
  const rep = d.signReport(p.state, {
    patchDigest: p.frozen.patchDigest, candidateDigest: p.frozen.candidateDigest, verdict: 'DA_CORREGGERE',
    criteria: [{ id: 'C1', outcome: 'DA_CORREGGERE' }, { id: 'C2', outcome: 'APPROVATO' }],
  });
  assert.deepEqual(brief(d.applyCandidate({ ...p.args, report: rep })), { status: 'BLOCCATO', category: 'report-non-approvato', detail: 'verdict DA_CORREGGERE' });
  const bad = d.applyCandidate({ ...p.args, report: { ...p.args.report, verdict: 'boh' } });
  assert.equal(bad.category, 'report-non-approvato');
  assert.ok(bad.detail.includes('firma report non valida o chiave mancante'));
  assert.ok(!bad.detail.startsWith('verdict'));
  assert.ok(Array.isArray(bad.evidence.reasons) && bad.evidence.reasons.length > 0);
});

test('applyCandidate: APPLIED con indexUnchanged e replay NOOP (L950)', () => {
  const p = prepare();
  const r = d.applyCandidate(p.args);
  assert.equal(r.status, 'APPLIED');
  assert.equal(r.evidence.indexUnchanged, true);
  assert.equal(fs.readFileSync(path.join(p.repo, 'a.txt'), 'utf8'), 'alfa\nBETA\ngamma\n');
  const again = d.applyCandidate(p.args);
  assert.equal(again.status, 'NOOP');
  assert.equal(again.replay, true);
});

test('applyCandidate: ripresa di un apply interrotto gia a postimage (L883, L884)', () => {
  const p = prepare();
  assert.equal(d.applyCandidate(p.args).status, 'APPLIED');
  const j = JSON.parse(fs.readFileSync(p.journal, 'utf8'));
  delete j.recovered;
  j.state = 'started';
  fs.writeFileSync(p.journal, JSON.stringify(j));
  const r = d.applyCandidate({ ...p.args, baseCommit: j.baseCommit });
  assert.equal(r.status, 'RECOVERED');
  assert.equal(r.replay, true);
  assert.equal(r.journal, p.journal);
  assert.ok(r.evidence.fingerprints);
  const after = JSON.parse(fs.readFileSync(p.journal, 'utf8'));
  assert.equal(after.state, 'applied');
  assert.equal(after.recovered, true);
});

test('applyCandidate: rollback verificato quando solo l indice diverge (L956-L958)', () => {
  const p = prepare();
  const hooks = { afterGitApply() { write(p.repo, 'b.txt', 'x\n'); git(p.repo, 'add', 'b.txt'); } };
  const r = d.applyCandidate({ ...p.args, hooks });
  assert.equal(r.status, 'FALLITO');
  assert.deepEqual(r.evidence, { mismatch: [], indexUnchanged: false, rollbackVerified: true });
  const j = JSON.parse(fs.readFileSync(p.journal, 'utf8'));
  assert.equal(j.state, 'failed');
  assert.deepEqual(j.mismatch, []);
  assert.equal(j.rollback.attempted, true);
  assert.equal(j.rollback.verified, true);
  assert.equal(fs.readFileSync(path.join(p.repo, 'a.txt'), 'utf8'), 'alfa\nbeta\ngamma\n');
});

test('applyCandidate: rollback non verificato se la postimmagine e manomessa (L956-L958)', () => {
  const p = prepare();
  const hooks = { afterGitApply() { write(p.repo, 'a.txt', 'manomesso\n'); } };
  const r = d.applyCandidate({ ...p.args, hooks });
  assert.equal(r.status, 'FALLITO');
  assert.deepEqual(r.evidence.mismatch, ['a.txt']);
  assert.equal(r.evidence.indexUnchanged, true);
  assert.equal(r.evidence.rollbackVerified, false);
  const j = JSON.parse(fs.readFileSync(p.journal, 'utf8'));
  assert.equal(j.rollback.attempted, true);
  assert.equal(j.rollback.verified, false);
});

// ---- round 3: sopravvissuti residui ----

test('confinedSpawnSync: extraEnv raggiunge il figlio e pid positivo (L347, L393)', () => {
  const r = withEnv(FAKE_ENV, () => runFake('process.stdout.write(process.env.MUTD_X || "none")', { extraEnv: { MUTD_X: 'v1' } }));
  assert.equal(r.stdout, 'v1');
  assert.equal(typeof r.pid, 'number');
  assert.ok(r.pid > 0);
  const none = withEnv(FAKE_ENV, () => runFake('process.stdout.write(process.env.MUTD_X || "none")'));
  assert.equal(none.stdout, 'none');
});

test('confinedSpawnSync: timeout conserva stdout e pid del figlio (L376)', () => {
  const r = withEnv(FAKE_ENV, () => runFake('process.stdout.write("P");process.stderr.write("E");setTimeout(()=>{},60000)', { timeoutMs: 1500 }));
  assert.equal(r.error.code, 'ETIMEDOUT');
  assert.equal(r.stdout, 'P');
  assert.equal(r.stderr, 'E');
  assert.ok(r.pid > 0);
});

test('confinedSpawnSync: timeoutMs 0 usa il default e non scade subito (L423)', () => {
  const r = withEnv(FAKE_ENV, () => runFake('setTimeout(()=>process.stdout.write("done"),600)', { timeoutMs: 0 }));
  assert.equal(r.error, undefined);
  assert.equal(r.stdout, 'done');
  assert.equal(r.status, 0);
});

test('run-confined: codice di uscita esatto (L462)', () => {
  const expected = (o) => (o.exitCode === 0 ? 0 : (o.exitCode || 1) & 0xff);
  const bad = runCli('{non json');
  assert.equal(bad.r.status, expected(bad.out));
  assert.notEqual(bad.r.status, 0);
  const fail = runCli({ backendName: 'fake', allowFake: true, runId: 'r', attemptId: 'a', role: 'verifica', cwd: tmp(), env: {}, envAllow: [], visibleRoots: [], command: process.execPath, args: ['-e', 'process.exit(7)'], timeoutMs: 20000 });
  assert.notEqual(fail.out.exitCode, 0);
  assert.equal(fail.r.status, expected(fail.out));
});

test('validateReceipt: firma non stringa con testo esadecimale e rifiutata (L491)', () => {
  const g = goodReceipt([{ id: 't', status: 'passed', ran: 1 }]);
  const sig = 'firma ricevuta non valida o chiave host mancante';
  const fake = { toString: () => g.receipt.signature };
  assert.ok(d.validateReceipt({ ...g.receipt, signature: fake }, { ...g.opts, key: g.key }).reasons.includes(sig));
  assert.ok(d.validateReceipt({ ...g.receipt, signature: 'g'.repeat(64) }, { ...g.opts, key: g.key }).reasons.includes(sig));
  assert.deepEqual(d.validateReceipt(g.receipt, { ...g.opts, key: g.key }), { valid: true, reasons: [], warnings: [] });
});

test('acquireRepoLock: soglia esatta di 10 minuti (L668)', () => {
  const at = '2026-01-01T00:00:00.000Z';
  const orig = Date.now;
  try {
    Date.now = () => Date.parse(at) + 600000;
    assert.equal(d.acquireRepoLock(lockWith({ pid: DEAD_PID, at })).ok, false);
    Date.now = () => Date.parse(at) + 599999;
    assert.equal(d.acquireRepoLock(lockWith({ pid: DEAD_PID, at })).ok, false);
    Date.now = () => Date.parse(at) + 600001;
    const r = d.acquireRepoLock(lockWith({ pid: DEAD_PID, at }));
    assert.equal(r.ok, true);
    d.releaseRepoLock(r);
  } finally { Date.now = orig; }
});

test('acquireRepoLock: pid 1 e un processo vivo [POSIX] (L648)', { skip: POSIX ? false : 'pid 1 non significativo su Windows' }, () => {
  const r = d.acquireRepoLock(lockWith({ pid: 1, at: agoIso(3600000) }));
  assert.equal(r.ok, false);
  assert.equal(r.category, 'lock-attivo');
});

test('freezeCandidate: molti file sono ordinati per percorso (L147)', () => {
  const files = {};
  for (let i = 60; i >= 0; i--) files[`d/f${String(i).padStart(3, '0')}.txt`] = String(i);
  const { baseDir, candidateDir } = pair({}, files);
  const fz = d.freezeCandidate({ baseDir, candidateDir, allowedWrite: ['d/'], limits: { maxFiles: 100 } });
  const got = fz.files.map((f) => f.path);
  assert.deepEqual(got, [...got].sort());
  assert.equal(got.length, 61);
});

test('applyCandidate: rollback fallito con file gia alla preimmagine non e verificato (L956)', () => {
  const p = prepare();
  const hooks = {
    afterGitApply() {
      write(p.repo, 'a.txt', 'alfa\nbeta\ngamma\n');
      fs.rmSync(path.join(p.repo, 'sub', 'new.txt'), { force: true });
      write(p.repo, 'sub/c.txt', 'cc\n');
      write(p.repo, 'b.txt', 'x\n');
      git(p.repo, 'add', 'b.txt');
    },
  };
  const r = d.applyCandidate({ ...p.args, hooks });
  assert.equal(r.status, 'FALLITO');
  assert.equal(r.evidence.indexUnchanged, false);
  assert.equal(r.evidence.rollbackVerified, false);
});

// Ricarica isolated-delivery.cjs con un Git sostituito: `answer` restituisce null per usare quello vero.
function applyWithGit(t, args, answer) {
  const cp = require('node:child_process');
  const file = require.resolve('../isolated-delivery.cjs');
  const real = cp.spawnSync;
  t.mock.method(cp, 'spawnSync', (command, argv, options) => answer(argv) || real(command, argv, options));
  delete require.cache[file];
  try { return require(file).applyCandidate(args); } finally { t.mock.restoreAll(); delete require.cache[file]; }
}

test('applyCandidate: Git muto una volta sola non blocca, due volte sì', (t) => {
  const p = prepare();
  const mute = (times) => (argv) => (argv.includes('--show-toplevel') && times-- > 0
    ? { status: 1, signal: null, stdout: Buffer.alloc(0), stderr: Buffer.alloc(0) } : null);
  assert.deepEqual(brief(applyWithGit(t, p.args, mute(2))), { status: 'BLOCCATO', category: 'repo-non-valido', detail: 'non e un repository git' });
  assert.equal(applyWithGit(t, p.args, mute(1)).status, 'APPLIED');
});

test('applyCandidate: Git assente, non avviato o in errore blocca con il motivo', (t) => {
  const p = prepare();
  const invalid = { status: 'BLOCCATO', category: 'repo-non-valido', detail: 'non e un repository git' };
  assert.deepEqual(brief(applyWithGit(t, p.args, () => ({ status: null, signal: null, error: new Error('ENOENT') }))), invalid);
  const missing = t.mock.method(iso, 'hostTool', () => null);
  assert.deepEqual(brief(d.applyCandidate(p.args)), invalid);
  missing.mock.restore();
  const fatal = (argv) => (argv.at(-1) === 'HEAD' && argv.at(-2) === 'rev-parse' ? { status: 128, signal: null, stdout: Buffer.alloc(0), stderr: Buffer.from('fatal: rotto\n') } : null);
  let detail;
  try { detail = JSON.stringify(applyWithGit(t, p.args, fatal)); } catch (error) { detail = error.message; }
  assert.match(detail, /git rev-parse fallito: fatal: rotto/);
});
