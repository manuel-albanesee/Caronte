'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const iso = require('../isolation.cjs');
const d = require('../isolated-delivery.cjs');

const tmpRoots = [];
function tmp(prefix = 'caronte-deliv-') {
  const p = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tmpRoots.push(p);
  return p;
}
process.on('exit', () => { for (const p of tmpRoots) { try { fs.rmSync(p, { recursive: true, force: true }); } catch { /* best effort */ } } });

function git(cwd, ...args) {
  const r = spawnSync('git', ['-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}
function write(root, rel, content) {
  const p = path.join(root, ...rel.split('/'));
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
}
function read(root, rel) { return fs.readFileSync(path.join(root, ...rel.split('/')), 'utf8'); }

function mkRepo() {
  const repo = fs.realpathSync(tmp('caronte-repo-'));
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

/** Prepara un candidato modificando a.txt, aggiungendo sub/new.txt, cancellando sub/c.txt. */
function prepare({ mutate } = {}) {
  const repo = mkRepo();
  const baseDir = path.join(tmp(), 'base');
  const exp = iso.exportCommit(repo, 'HEAD', baseDir);
  const candDir = path.join(tmp(), 'cand');
  fs.cpSync(baseDir, candDir, { recursive: true });
  if (mutate) mutate(candDir); else {
    write(candDir, 'a.txt', 'alfa\nBETA\ngamma\n');
    write(candDir, 'sub/new.txt', 'nuovo\n');
    fs.rmSync(path.join(candDir, 'sub', 'c.txt'));
  }
  const frozen = d.freezeCandidate({ baseDir, candidateDir: candDir, allowedWrite: ['a.txt', 'sub/'] });
  const state = tmp('caronte-state-');
  const patchFile = path.join(state, 'cand.patch');
  fs.writeFileSync(patchFile, frozen.patch);
  const { receipt } = d.writeTestReceipt(state, {
    runId: 'run1', attemptId: 'att1', candidateDigest: frozen.candidateDigest, patchDigest: frozen.patchDigest,
    policyDigest: 'p', tests: [{ id: 't', status: 'passed', ran: 3 }], ok: true,
  });
  const report = {
    patchDigest: frozen.patchDigest, candidateDigest: frozen.candidateDigest, verdict: 'APPROVATO',
    criteria: [{ id: 'C1', outcome: 'APPROVATO' }, { id: 'C2', outcome: 'APPROVATO' }],
  };
  const args = {
    repoRoot: repo, patchFile, patchDigest: frozen.patchDigest, baseCommit: exp.commit,
    scopeFiles: frozen.files, receipt, report, confirm: true, journalDir: path.join(state, 'journal'),
  };
  return { repo, baseDir, candDir, frozen, state, receipt, report, args, exp };
}

// ------------------------------------------------------------------ V11

test('V11 freezeCandidate: patch deterministica con aggiunte, modifiche, cancellazioni', () => {
  const p = prepare();
  const again = d.freezeCandidate({ baseDir: p.baseDir, candidateDir: p.candDir, allowedWrite: ['a.txt', 'sub/'] });
  assert.equal(again.patchDigest, p.frozen.patchDigest);
  assert.equal(again.candidateDigest, iso.digestTree(p.candDir));
  assert.deepEqual(p.frozen.files.map((f) => `${f.status}:${f.path}`), ['M:a.txt', 'D:sub/c.txt', 'A:sub/new.txt']);
  assert.match(p.frozen.patch, /diff --git a\/a\.txt b\/a\.txt/);
  assert.match(p.frozen.patch, /new file mode 100644/);
  assert.match(p.frozen.patch, /deleted file mode 100644/);
});

test('V11 freezeCandidate: scope, limiti e symlink', (t) => {
  const p = prepare();
  write(p.candDir, 'b.txt', 'fuori scope\n');
  assert.throws(() => d.freezeCandidate({ baseDir: p.baseDir, candidateDir: p.candDir, allowedWrite: ['a.txt', 'sub/'] }), /fuori perimetro/);
  assert.throws(() => d.freezeCandidate({ baseDir: p.baseDir, candidateDir: p.candDir, allowedWrite: ['a.txt', 'b.txt', 'sub/'], limits: { maxFiles: 1 } }), /troppi file/);
  assert.throws(() => d.freezeCandidate({ baseDir: p.baseDir, candidateDir: p.candDir, allowedWrite: ['a.txt', 'b.txt', 'sub/'], limits: { maxFileBytes: 3 } }), /troppo grande/);
  let linked = true;
  try { fs.symlinkSync('a.txt', path.join(p.candDir, 'sub', 'lnk')); } catch { linked = false; }
  if (!linked) { t.skip('symlink non creabili su questo host'); return; }
  assert.throws(() => d.freezeCandidate({ baseDir: p.baseDir, candidateDir: p.candDir, allowedWrite: ['a.txt', 'b.txt', 'sub/'] }), /fuori perimetro/);
});

test('V11 freezeCandidate: bit eseguibile nella patch', (t) => {
  if (process.platform === 'win32') { t.skip('bit eseguibile non rappresentabile su Windows'); return; }
  const p = prepare({ mutate: (c) => { write(c, 'sub/run.sh', '#!/bin/sh\n'); fs.chmodSync(path.join(c, 'sub', 'run.sh'), 0o755); } });
  assert.match(p.frozen.patch, /new file mode 100755/);
});

test('V11 deriveVerifyCopy: stesso digest del candidato', () => {
  const p = prepare();
  const copy = d.deriveVerifyCopy(p.candDir, path.join(tmp(), 'verify'));
  assert.equal(copy.candidateDigest, p.frozen.candidateDigest);
  assert.equal(iso.digestTree(copy.dir), p.frozen.candidateDigest);
  assert.throws(() => d.deriveVerifyCopy(p.candDir, copy.dir), /non vuota/);
});

test('V11 ricevuta: positiva, zero match, candidato alterato, esito non ok, ricevuta manomessa', () => {
  const p = prepare();
  const cd = p.frozen.candidateDigest;
  assert.equal(d.validateReceipt(p.receipt, cd).valid, true);
  // candidato alterato dopo la ricevuta
  write(p.candDir, 'a.txt', 'alterato\n');
  const altered = iso.digestTree(p.candDir);
  assert.notEqual(altered, cd);
  const r1 = d.validateReceipt(p.receipt, altered);
  assert.equal(r1.valid, false);
  assert.ok(r1.reasons.includes('digest del candidato diverso'));
  const mk = (tests, ok) => d.writeTestReceipt(p.state, { runId: 'run2', attemptId: 'att1', candidateDigest: cd, patchDigest: p.frozen.patchDigest, tests, ok }).receipt;
  const zero = d.validateReceipt(mk([{ id: 't', status: 'passed', ran: 0 }], true), cd);
  assert.equal(zero.valid, false);
  assert.match(zero.reasons.join(), /zero test eseguiti/);
  assert.equal(d.validateReceipt(mk([{ id: 't', status: 'passed', ran: 0, expectMatch: false }], true), cd).valid, true);
  assert.equal(d.validateReceipt(mk([], true), cd).valid, false);
  assert.equal(d.validateReceipt(mk([{ id: 't', status: 'failed', ran: 2 }], false), cd).valid, false);
  assert.equal(d.validateReceipt(mk([{ id: 't', status: 'passed', ran: 2 }], false), cd).valid, false);
  const forged = { ...p.receipt, tests: [{ id: 't', status: 'passed', ran: 99 }] };
  assert.match(d.validateReceipt(forged, cd).reasons.join(), /alterata/);
  assert.equal(d.validateReceipt(null, cd).valid, false);
});

// ------------------------------------------------------------------ V12

test('V12 validateReviewReport: report completo e casi non validi', () => {
  const p = prepare();
  const ctx = { patchDigest: p.frozen.patchDigest, candidateDigest: p.frozen.candidateDigest, criteriaIds: ['C1', 'C2'] };
  const ok = d.validateReviewReport(p.report, ctx);
  assert.deepEqual({ valid: ok.valid, approved: ok.approved }, { valid: true, approved: true });
  const incomplete = d.validateReviewReport({ ...p.report, criteria: [p.report.criteria[0]] }, ctx);
  assert.equal(incomplete.valid, false);
  assert.match(incomplete.reasons.join(), /non coperto: C2/);
  const unknown = d.validateReviewReport({ ...p.report, criteria: [...p.report.criteria, { id: 'X9', outcome: 'APPROVATO' }] }, ctx);
  assert.match(unknown.reasons.join(), /sconosciuto: X9/);
  const other = d.validateReviewReport({ ...p.report, patchDigest: 'a'.repeat(64) }, ctx);
  assert.match(other.reasons.join(), /patchDigest diverso/);
  assert.match(d.validateReviewReport({ ...p.report, candidateDigest: 'b'.repeat(64) }, ctx).reasons.join(), /candidateDigest diverso/);
  assert.equal(d.validateReviewReport({ ...p.report, verdict: 'BOH' }, ctx).valid, false);
  assert.equal(d.validateReviewReport({ ...p.report, criteria: [{ id: 'C1', outcome: 'DA_CORREGGERE' }, p.report.criteria[1]] }, ctx).valid, false);
  const fix = d.validateReviewReport({ ...p.report, verdict: 'DA_CORREGGERE' }, ctx);
  assert.deepEqual({ valid: fix.valid, approved: fix.approved }, { valid: true, approved: false });
  assert.equal(d.validateReviewReport(null, ctx).valid, false);
});

test('V12 solo candidato verificato e approvato arriva all\'apply', () => {
  const p = prepare();
  const before = read(p.repo, 'a.txt');
  const blockedWith = (over, category) => {
    const r = d.applyCandidate({ ...p.args, ...over });
    assert.equal(r.status, 'BLOCCATO');
    assert.equal(r.category, category);
    assert.equal(read(p.repo, 'a.txt'), before);
  };
  blockedWith({ confirm: false }, 'conferma-mancante');
  blockedWith({ confirm: 'si' }, 'conferma-mancante');
  blockedWith({ report: { ...p.report, verdict: 'DA_CORREGGERE' } }, 'report-non-approvato');
  blockedWith({ report: { ...p.report, verdict: 'NON_VERIFICATO' } }, 'report-non-approvato');
  blockedWith({ report: { ...p.report, patchDigest: 'c'.repeat(64) } }, 'report-non-approvato');
  blockedWith({ report: null }, 'report-non-approvato');
  blockedWith({ receipt: { ...p.receipt, ok: false } }, 'ricevuta-non-valida');
  blockedWith({ receipt: null }, 'ricevuta-non-valida');
  blockedWith({ patchDigest: 'd'.repeat(64) }, 'patch-digest-diverso');
  fs.appendFileSync(p.args.patchFile, '\n');
  blockedWith({}, 'patch-digest-diverso');
});

// ------------------------------------------------------------------ V13

test('V13 apply: modifiche estranee e staging preesistente conservati, replay no-op', () => {
  const p = prepare();
  write(p.repo, 'b.txt', 'uno\ndue\nmodifica estranea\n');
  write(p.repo, 'staged.txt', 'in staging\n');
  git(p.repo, 'add', 'staged.txt');
  write(p.repo, 'untracked.txt', 'x\n');
  const stagedBefore = git(p.repo, 'diff', '--cached', '--name-status');
  const r = d.applyCandidate(p.args);
  assert.equal(r.status, 'APPLIED', JSON.stringify(r));
  assert.equal(read(p.repo, 'a.txt'), 'alfa\nBETA\ngamma\n');
  assert.equal(read(p.repo, 'sub/new.txt'), 'nuovo\n');
  assert.equal(fs.existsSync(path.join(p.repo, 'sub', 'c.txt')), false);
  assert.equal(read(p.repo, 'b.txt'), 'uno\ndue\nmodifica estranea\n');
  assert.equal(read(p.repo, 'untracked.txt'), 'x\n');
  assert.equal(git(p.repo, 'diff', '--cached', '--name-status'), stagedBefore);
  assert.equal(git(p.repo, 'rev-parse', 'HEAD').trim(), p.exp.commit);
  assert.equal(fs.existsSync(path.join(p.repo, '.git', 'caronte-isolation-apply.lock')), false);
  const journal = JSON.parse(fs.readFileSync(r.journal, 'utf8'));
  assert.equal(journal.state, 'applied');
  assert.equal(journal.patchDigest, p.frozen.patchDigest);
  assert.equal(journal.receiptDigest, p.receipt.receiptDigest);
  assert.ok(journal.before && journal.after);
  // replay: no-op anche se il file nel frattempo cambia
  write(p.repo, 'a.txt', 'cambiato dopo\n');
  const again = d.applyCandidate(p.args);
  assert.equal(again.status, 'NOOP');
  assert.equal(again.replay, true);
  assert.equal(read(p.repo, 'a.txt'), 'cambiato dopo\n');
});

test('V13 apply: conflitto su file in scope e cambio HEAD bloccano senza modificare', () => {
  const p = prepare();
  write(p.repo, 'a.txt', 'alfa\nbeta modificata altrove\ngamma\n');
  const r = d.applyCandidate(p.args);
  assert.equal(r.status, 'BLOCCATO');
  assert.equal(r.category, 'conflitto');
  assert.deepEqual(r.evidence.conflicts, ['a.txt']);
  assert.equal(read(p.repo, 'a.txt'), 'alfa\nbeta modificata altrove\ngamma\n');
  assert.equal(fs.existsSync(path.join(p.repo, 'sub', 'new.txt')), false);

  const q = prepare();
  write(q.repo, 'b.txt', 'nuovo commit\n');
  git(q.repo, 'add', 'b.txt');
  git(q.repo, 'commit', '-q', '-m', 'avanza');
  const h = d.applyCandidate(q.args);
  assert.equal(h.status, 'BLOCCATO');
  assert.equal(h.category, 'head-cambiato');
  assert.equal(h.evidence.expected, q.exp.commit);
  assert.equal(read(q.repo, 'a.txt'), 'alfa\nbeta\ngamma\n');
});

test('V13 apply: file nuovo gia presente in scope e patch fuori scope sono bloccati', () => {
  const p = prepare();
  write(p.repo, 'sub/new.txt', 'gia qui\n');
  const r = d.applyCandidate(p.args);
  assert.equal(r.category, 'conflitto');
  const q = prepare();
  const narrowed = q.frozen.files.filter((f) => f.path === 'a.txt');
  const o = d.applyCandidate({ ...q.args, scopeFiles: narrowed });
  assert.equal(o.status, 'BLOCCATO');
  assert.equal(o.category, 'patch-fuori-scope');
  assert.equal(read(q.repo, 'a.txt'), 'alfa\nbeta\ngamma\n');
});

// ------------------------------------------------------------------ V14

test('V14 apply concorrenti: il secondo e bloccato dal lock', () => {
  const p = prepare();
  let inner = null;
  const r = d.applyCandidate({ ...p.args, hooks: { afterLock: () => { inner = d.applyCandidate(p.args); } } });
  assert.equal(r.status, 'APPLIED');
  assert.equal(inner.status, 'BLOCCATO');
  assert.equal(inner.category, 'lock-occupato');
  assert.equal(inner.evidence.holder.pid, process.pid);
});

test('V14 lock stantio di un processo morto viene recuperato', () => {
  const p = prepare();
  fs.writeFileSync(path.join(p.repo, '.git', 'caronte-isolation-apply.lock'), JSON.stringify({ pid: 2147483646, at: 'old' }));
  assert.equal(d.applyCandidate(p.args).status, 'APPLIED');
});

test('V14 interruzione prima di git apply: journal started, ripartenza consentita', () => {
  const p = prepare();
  assert.throws(() => d.applyCandidate({ ...p.args, hooks: { afterStarted: () => { throw new Error('crash simulato'); } } }), /crash simulato/);
  const jf = path.join(p.args.journalDir, 'apply-run1-att1.json');
  assert.equal(JSON.parse(fs.readFileSync(jf, 'utf8')).state, 'started');
  assert.equal(read(p.repo, 'a.txt'), 'alfa\nbeta\ngamma\n');
  assert.equal(fs.existsSync(path.join(p.repo, '.git', 'caronte-isolation-apply.lock')), false);
  const r = d.applyCandidate(p.args);
  assert.equal(r.status, 'APPLIED');
  assert.equal(read(p.repo, 'a.txt'), 'alfa\nBETA\ngamma\n');
});

test('V14 interruzione dopo git apply: confronto contenuti, RECOVERED senza riapplicare', () => {
  const p = prepare();
  assert.throws(() => d.applyCandidate({ ...p.args, hooks: { afterGitApply: () => { throw new Error('crash simulato'); } } }), /crash simulato/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(p.args.journalDir, 'apply-run1-att1.json'), 'utf8')).state, 'started');
  assert.equal(read(p.repo, 'a.txt'), 'alfa\nBETA\ngamma\n');
  const r = d.applyCandidate(p.args);
  assert.equal(r.status, 'RECOVERED');
  assert.equal(JSON.parse(fs.readFileSync(r.journal, 'utf8')).state, 'applied');
  assert.equal(read(p.repo, 'a.txt'), 'alfa\nBETA\ngamma\n');
});

test('V14 interruzione con stato ambiguo: blocco con decisione esplicita', () => {
  const p = prepare();
  assert.throws(() => d.applyCandidate({ ...p.args, hooks: { afterGitApply: () => { throw new Error('crash simulato'); } } }), /crash simulato/);
  write(p.repo, 'a.txt', 'ne pre ne post\n');
  const r = d.applyCandidate(p.args);
  assert.equal(r.status, 'BLOCCATO');
  assert.equal(r.category, 'stato-ambiguo');
  assert.equal(read(p.repo, 'a.txt'), 'ne pre ne post\n');
});

// ------------------------------------------------------------------ confinedSpawnSync

function withEnv(vars, fn) {
  const saved = {};
  for (const k of Object.keys(vars)) { saved[k] = process.env[k]; if (vars[k] === undefined) delete process.env[k]; else process.env[k] = vars[k]; }
  try { return fn(); } finally { for (const k of Object.keys(saved)) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } }
}

test('confinedSpawnSync: backend assente => errore, nessuna esecuzione', () => {
  const dir = tmp();
  const marker = path.join(dir, 'marker.txt');
  const script = `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'eseguito')`;
  withEnv({ CARONTE_ISOLATION_BACKEND: undefined, CARONTE_ISOLATION_ALLOW_FAKE: undefined }, () => {
    const r = d.confinedSpawnSync(process.execPath, ['-e', script], { cwd: dir });
    assert.equal(r.status, null);
    assert.ok(r.error instanceof Error);
    assert.equal(r.error.category, 'backend-mancante');
    assert.equal(fs.existsSync(marker), false);
  });
});

test('confinedSpawnSync: fake senza ALLOW_FAKE, backend sconosciuto e reali non attestati => BLOCCATO', () => {
  const dir = tmp();
  const marker = path.join(dir, 'marker.txt');
  const script = `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'eseguito')`;
  withEnv({ CARONTE_ISOLATION_ALLOW_FAKE: undefined }, () => {
    for (const name of ['fake', 'inventato', 'sandlock', 'mxc']) {
      const r = d.confinedSpawnSync(process.execPath, ['-e', script], { cwd: dir, backendName: name });
      assert.equal(r.status, null, name);
      assert.ok(r.error, name);
      assert.equal(fs.existsSync(marker), false, name);
    }
  });
  // reali con ALLOW_FAKE=1: restano BLOCCATI (probe o run non attestato)
  withEnv({ CARONTE_ISOLATION_ALLOW_FAKE: '1' }, () => {
    for (const name of ['sandlock', 'mxc']) {
      const r = d.confinedSpawnSync(process.execPath, ['-e', script], { cwd: dir, backendName: name });
      assert.equal(r.status, null, name);
      assert.equal(r.blocked, true, name);
      assert.equal(fs.existsSync(marker), false, name);
    }
  });
});

test('confinedSpawnSync: fake con ALLOW_FAKE=1 esegue con ambiente minimo', () => {
  const dir = tmp();
  withEnv({ CARONTE_ISOLATION_BACKEND: 'fake', CARONTE_ISOLATION_ALLOW_FAKE: '1', CARONTE_TEST_SEGRETO: 'segreto-sintetico' }, () => {
    const r = d.confinedSpawnSync(process.execPath, ['-e', 'console.log(JSON.stringify(Object.keys(process.env)));process.exit(3)'], { cwd: dir, timeoutMs: 20000 });
    assert.equal(r.error, undefined, String(r.stderr));
    assert.equal(r.status, 3);
    const keys = JSON.parse(r.stdout.trim());
    assert.ok(!keys.includes('CARONTE_TEST_SEGRETO'));
    assert.ok(!keys.includes('CARONTE_ISOLATION_BACKEND'));
    assert.ok(keys.includes('TEMP'));
    const ok = d.confinedSpawnSync(process.execPath, ['-e', 'console.log("ciao")'], { cwd: dir, timeoutMs: 20000 });
    assert.equal(ok.status, 0);
    assert.equal(ok.stdout.trim(), 'ciao');
  });
});

test('confinedSpawnSync: timeout => status null, ETIMEDOUT', () => {
  const dir = tmp();
  withEnv({ CARONTE_ISOLATION_BACKEND: 'fake', CARONTE_ISOLATION_ALLOW_FAKE: '1' }, () => {
    const r = d.confinedSpawnSync(process.execPath, ['-e', 'setTimeout(()=>{},30000)'], { cwd: dir, timeoutMs: 600 });
    assert.equal(r.status, null);
    assert.equal(r.error.code, 'ETIMEDOUT');
  });
});
