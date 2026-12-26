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

function sandlockUsable() {
  if (process.platform !== 'linux') return false;
  const r = spawnSync('sandlock', ['check'], { encoding: 'utf8', timeout: 15000 });
  if (r.error) return false;
  const m = /^\s*Status:\s*(.*?)\s*$/im.exec(String(r.stdout || ''));
  return !!m && /^(supported|ok|ready)\b/i.test(m[1]);
}

// Fissa binario e sha256 di sandlock nelle settings del progetto (unica fonte accettata dall'adapter)
function pinSandlock(dir) {
  let bin = '';
  for (const p of String(process.env.PATH || '').split(path.delimiter).filter(Boolean)) {
    const c = path.join(p, 'sandlock');
    try { if (fs.statSync(c).isFile()) { bin = fs.realpathSync.native(c); break; } } catch { /* prossimo */ }
  }
  assert.ok(bin, 'sandlock non trovato nel PATH');
  const sha = require('node:crypto').createHash('sha256').update(fs.readFileSync(bin)).digest('hex');
  fs.mkdirSync(path.join(dir, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.claude', 'settings.local.json'), JSON.stringify({ env: { CARONTE_ISOLATION_SANDLOCK_BIN: bin, CARONTE_ISOLATION_SANDLOCK_SHA256: sha } }));
}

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
function prepare({ mutate, allowedWrite = ['a.txt', 'sub/'] } = {}) {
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
  return { repo, baseDir, candDir, frozen, state, receipt, report, args, exp };
}

test('revisione: apply con allowedWrite vuoto e BLOCCATO parametri-non-validi', () => {
  const p = prepare();
  const r = d.applyCandidate({ ...p.args, allowedWrite: [] });
  assert.equal(r.status, 'BLOCCATO');
  assert.equal(r.category, 'parametri-non-validi');
});

test('revisione: validateReceipt con expectedRunId diverso e non valida', () => {
  const p = prepare();
  const key = d.loadHostKey(p.state);
  const base = { expectedCandidateDigest: p.frozen.candidateDigest, expectedPatchDigest: p.frozen.patchDigest, key };
  assert.equal(d.validateReceipt(p.receipt, { ...base, expectedRunId: 'run1' }).valid, true);
  const bad = d.validateReceipt(p.receipt, { ...base, expectedRunId: 'altro-run' });
  assert.equal(bad.valid, false);
  assert.ok(bad.reasons.some((x) => /runId diverso/.test(x)));
});

test('revisione: lock scaduto sostituito senza file stale residui', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-lock-'));
  try {
    const file = path.join(dir, 'caronte-isolation-apply.lock');
    fs.writeFileSync(file, JSON.stringify({ pid: 2147483646, at: new Date(Date.now() - 3600 * 1000).toISOString() }));
    assert.equal(d.acquireRepoLock(dir).ok, true);
    assert.deepEqual(fs.readdirSync(dir).filter((n) => n.includes('.stale-')), []);
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).pid, process.pid);
    assert.equal(d.acquireRepoLock(dir).ok, false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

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
  const key = d.loadHostKey(p.state);
  const pd = p.frozen.patchDigest;
  const V = (rc, cdig = cd) => d.validateReceipt(rc, { expectedCandidateDigest: cdig, expectedPatchDigest: pd, key });
  assert.equal(V(p.receipt).valid, true);
  // candidato alterato dopo la ricevuta
  write(p.candDir, 'a.txt', 'alterato\n');
  const altered = iso.digestTree(p.candDir);
  assert.notEqual(altered, cd);
  const r1 = V(p.receipt, altered);
  assert.equal(r1.valid, false);
  assert.ok(r1.reasons.includes('digest del candidato diverso'));
  const mk = (tests, ok) => d.writeTestReceipt(p.state, { runId: 'run2', attemptId: 'att1', candidateDigest: cd, patchDigest: pd, tests, ok }).receipt;
  const zero = V(mk([{ id: 't', status: 'passed', ran: 0 }], true));
  assert.equal(zero.valid, false);
  assert.match(zero.reasons.join(), /zero test eseguiti/);
  assert.equal(V(mk([{ id: 't', status: 'passed', ran: 0, expectMatch: false }], true)).valid, true);
  assert.equal(V(mk([], true)).valid, false);
  assert.equal(V(mk([{ id: 't', status: 'failed', ran: 2 }], false)).valid, false);
  assert.equal(V(mk([{ id: 't', status: 'passed', ran: 2 }], false)).valid, false);
  const forged = { ...p.receipt, tests: [{ id: 't', status: 'passed', ran: 99 }] };
  assert.equal(V(forged).valid, false);
  assert.equal(V(null).valid, false);
});

test('V15 ricevuta forgiata (producer host, digest ricalcolato) e' + " bloccata, nessun file fuori dal journal", () => {
  const p = prepare();
  const outside = tmp('caronte-out-');
  const forged = { ...p.receipt, tests: [{ id: 't', status: 'passed', ran: 99 }], runId: 'run1', attemptId: 'att1' };
  delete forged.signature;
  forged.receiptDigest = d.receiptDigestOf(forged);
  const before = fs.readdirSync(outside).length;
  const r = d.applyCandidate({ ...p.args, receipt: forged, journalDir: path.join(p.state, 'journal') });
  assert.equal(r.status, 'BLOCCATO');
  assert.equal(r.category, 'ricevuta-non-valida');
  assert.equal(read(p.repo, 'a.txt'), 'alfa\nbeta\ngamma\n');
  assert.equal(fs.readdirSync(outside).length, before);
  assert.equal(fs.existsSync(path.join(p.state, 'journal')), false);
  // chiave diversa: firma non valida
  const other = tmp('caronte-key2-');
  const rc2 = d.writeTestReceipt(other, { runId: 'run1', attemptId: 'att1', candidateDigest: p.frozen.candidateDigest, patchDigest: p.frozen.patchDigest, tests: [{ id: 't', status: 'passed', ran: 3 }], ok: true }).receipt;
  const r2 = d.applyCandidate({ ...p.args, receipt: rc2 });
  assert.equal(r2.status, 'BLOCCATO');
  // chiave host mancante
  const r3 = d.applyCandidate({ ...p.args, stateDir: tmp('caronte-nokey-') });
  assert.equal(r3.status, 'BLOCCATO');
  assert.equal(r3.category, 'chiave-host-mancante');
});

test('V15 runId con path traversal: bloccato, nessun file creato fuori dal journal', () => {
  const p = prepare();
  const rc = { ...p.receipt, runId: 'x/../../../pwn' };
  const key = d.loadHostKey(p.state);
  const v = d.validateReceipt(rc, { expectedCandidateDigest: p.frozen.candidateDigest, expectedPatchDigest: p.frozen.patchDigest, key });
  assert.equal(v.valid, false);
  assert.match(v.reasons.join(), /runId\/attemptId non validi/);
  const jd = path.join(p.state, 'sub', 'journal');
  const r = d.applyCandidate({ ...p.args, receipt: rc, journalDir: jd });
  assert.equal(r.status, 'BLOCCATO');
  assert.equal(fs.existsSync(path.join(p.state, 'pwn')), false);
  assert.equal(fs.existsSync(path.join(p.state, 'sub')), false);
  assert.equal(read(p.repo, 'a.txt'), 'alfa\nbeta\ngamma\n');
});

// ------------------------------------------------------------------ V12

test('V12 validateReviewReport: report completo e casi non validi', () => {
  const p = prepare();
  const ctx = { patchDigest: p.frozen.patchDigest, candidateDigest: p.frozen.candidateDigest, criteriaIds: ['C1', 'C2'], key: d.loadHostKey(p.state) };
  const sg = (r) => d.signReport(p.state, r);
  const ok = d.validateReviewReport(p.report, ctx);
  // criteri vuoti o criteri attesi assenti: mai approvato
  const empty = d.validateReviewReport(sg({ ...p.report, criteria: [] }), ctx);
  assert.equal(empty.valid, false);
  assert.notEqual(empty.approved, true);
  assert.equal(d.validateReviewReport(p.report, { ...ctx, criteriaIds: [] }).valid, false);
  assert.equal(d.validateReviewReport({ ...p.report, verdict: 'DA_CORREGGERE' }, ctx).valid, false); // firma non piu valida
  assert.deepEqual({ valid: ok.valid, approved: ok.approved }, { valid: true, approved: true });
  const incomplete = d.validateReviewReport(sg({ ...p.report, criteria: [p.report.criteria[0]] }), ctx);
  assert.equal(incomplete.valid, false);
  assert.match(incomplete.reasons.join(), /non coperto: C2/);
  const unknown = d.validateReviewReport(sg({ ...p.report, criteria: [...p.report.criteria, { id: 'X9', outcome: 'APPROVATO' }] }), ctx);
  assert.match(unknown.reasons.join(), /sconosciuto: X9/);
  const other = d.validateReviewReport(sg({ ...p.report, patchDigest: 'a'.repeat(64) }), ctx);
  assert.match(other.reasons.join(), /patchDigest diverso/);
  assert.match(d.validateReviewReport(sg({ ...p.report, candidateDigest: 'b'.repeat(64) }), ctx).reasons.join(), /candidateDigest diverso/);
  assert.equal(d.validateReviewReport(sg({ ...p.report, verdict: 'BOH' }), ctx).valid, false);
  assert.equal(d.validateReviewReport(sg({ ...p.report, criteria: [{ id: 'C1', outcome: 'DA_CORREGGERE' }, p.report.criteria[1]] }), ctx).valid, false);
  const fix = d.validateReviewReport(sg({ ...p.report, verdict: 'DA_CORREGGERE' }), ctx);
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
  // replay con tree registrato: NOOP storico; dopo una modifica successiva: stato-divergente
  const noop = d.applyCandidate(p.args);
  assert.equal(noop.status, 'NOOP');
  assert.equal(noop.historical, true);
  assert.equal(noop.satisfiesIcm, false);
  write(p.repo, 'a.txt', 'cambiato dopo\n');
  const again = d.applyCandidate(p.args);
  assert.equal(again.status, 'BLOCCATO');
  assert.equal(again.category, 'stato-divergente');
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
  assert.equal(inner.category, 'lock-attivo');
  assert.equal(inner.evidence.holder.pid, process.pid);
});

test('V14 lock stantio di un processo morto viene recuperato', () => {
  const p = prepare();
  fs.writeFileSync(path.join(p.repo, '.git', 'caronte-isolation-apply.lock'), JSON.stringify({ pid: 2147483646, at: new Date(Date.now() - 3600e3).toISOString() }));
  assert.equal(d.applyCandidate(p.args).status, 'APPLIED');
});

test('G lock con PID morto ma recente o senza timestamp valido non viene rubato', () => {
  for (const at of [new Date().toISOString(), undefined, 'old']) {
    const p = prepare();
    fs.writeFileSync(path.join(p.repo, '.git', 'caronte-isolation-apply.lock'), JSON.stringify({ pid: 2147483646, at }));
    const r = d.applyCandidate(p.args);
    assert.equal(r.status, 'BLOCCATO');
    assert.equal(r.category, 'lock-attivo');
  }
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

test('confinedSpawnSync: fake senza ALLOW_FAKE, backend sconosciuto e reali non attestati => BLOCCATO (sandlock solo se non usabile)', () => {
  const dir = tmp();
  const marker = path.join(dir, 'marker.txt');
  const script = `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'eseguito')`;
  withEnv({ CARONTE_ISOLATION_ALLOW_FAKE: undefined }, () => {
    // 'sandlock' resta bloccato solo se l'host non lo rende usabile: con Sandlock reale il run e' legittimo
    const senzaFake = sandlockUsable() ? ['fake', 'inventato', 'mxc'] : ['fake', 'inventato', 'sandlock', 'mxc'];
    for (const name of senzaFake) {
      const r = d.confinedSpawnSync(process.execPath, ['-e', script], { cwd: dir, backendName: name });
      assert.equal(r.status, null, name);
      assert.ok(r.error, name);
      assert.equal(fs.existsSync(marker), false, name);
    }
  });
  // reali con ALLOW_FAKE=1: restano BLOCCATI (probe o run non attestato)
  withEnv({ CARONTE_ISOLATION_ALLOW_FAKE: '1' }, () => {
    const reali = sandlockUsable() ? ['mxc'] : ['sandlock', 'mxc'];
    for (const name of reali) {
      const r = d.confinedSpawnSync(process.execPath, ['-e', script], { cwd: dir, backendName: name });
      assert.equal(r.status, null, name);
      assert.equal(r.blocked, true, name);
      assert.equal(fs.existsSync(marker), false, name);
    }
  });
});

test('confinedSpawnSync: sandlock utilizzabile => eseguito confinato, scrittura fuori dalla cwd negata', (t) => {
  if (!sandlockUsable()) { t.skip('sandlock non utilizzabile su questo host'); return; }
  const dir = tmp();
  const outside = path.join(tmp('caronte-out-'), 'fuga.txt');
  const proj = tmp('caronte-proj-');
  pinSandlock(proj);
  const script = `const fs=require('node:fs');fs.writeFileSync('marker.txt','eseguito');try{fs.writeFileSync(${JSON.stringify(outside)},'fuga')}catch(e){}`;
  withEnv({ CARONTE_ISOLATION_ALLOW_FAKE: undefined }, () => {
    const r = d.confinedSpawnSync(process.execPath, ['-e', script], { cwd: dir, backendName: 'sandlock', timeoutMs: 30000, projectDir: proj });
    assert.equal(r.error, undefined, String(r.stderr));
    assert.equal(r.status, 0, String(r.stderr));
    assert.notEqual(r.simulated, true);
    assert.notEqual(r.attested, false);
    assert.equal(fs.existsSync(path.join(dir, 'marker.txt')), true);
    assert.equal(fs.existsSync(outside), false);
  });
});

test('confinedSpawnSync: fake con ALLOW_FAKE=1 esegue con ambiente minimo', () => {
  const dir = tmp();
  withEnv({ CARONTE_ISOLATION_BACKEND: 'fake', CARONTE_ISOLATION_ALLOW_FAKE: '1', CARONTE_TEST_SEGRETO: 'segreto-sintetico' }, () => {
    const r = d.confinedSpawnSync(process.execPath, ['-e', 'console.log(JSON.stringify(Object.keys(process.env)));process.exit(3)'], { cwd: dir, timeoutMs: 20000, allowFake: true });
    assert.equal(r.error, undefined, String(r.stderr));
    assert.equal(r.attested, false);
    assert.equal(r.simulated, true);
    assert.equal(r.status, 3);
    const keys = JSON.parse(r.stdout.trim());
    assert.ok(!keys.includes('CARONTE_TEST_SEGRETO'));
    assert.ok(!keys.includes('CARONTE_ISOLATION_BACKEND'));
    assert.ok(keys.includes('TEMP'));
    const ok = d.confinedSpawnSync(process.execPath, ['-e', 'console.log("ciao")'], { cwd: dir, timeoutMs: 20000, allowFake: true });
    assert.equal(ok.status, 0);
    assert.equal(ok.stdout.trim(), 'ciao');
  });
});

test('fix3: fake con ALLOW_FAKE solo da env (senza settings/opts) => rifiutato, nessuna esecuzione', () => {
  const dir = tmp();
  const marker = path.join(dir, 'marker.txt');
  const script = `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'eseguito')`;
  withEnv({ CARONTE_ISOLATION_BACKEND: 'fake', CARONTE_ISOLATION_ALLOW_FAKE: '1', CLAUDE_PROJECT_DIR: dir }, () => {
    const r = d.confinedSpawnSync(process.execPath, ['-e', script], { cwd: dir });
    assert.equal(r.status, null);
    assert.ok(r.error);
    assert.equal(fs.existsSync(marker), false);
  });
  // con il flag nelle settings del progetto: ammesso
  fs.mkdirSync(path.join(dir, '.claude'));
  fs.writeFileSync(path.join(dir, '.claude', 'settings.local.json'), JSON.stringify({ env: { CARONTE_ISOLATION_ALLOW_FAKE: '1' } }));
  withEnv({ CARONTE_ISOLATION_BACKEND: 'fake', CLAUDE_PROJECT_DIR: dir }, () => {
    const r = d.confinedSpawnSync(process.execPath, ['-e', 'process.exit(0)'], { cwd: dir, timeoutMs: 20000 });
    assert.equal(r.status, 0, String(r.error));
    assert.equal(r.simulated, true);
  });
});

test('confinedSpawnSync: timeout => status null, ETIMEDOUT', () => {
  const dir = tmp();
  withEnv({ CARONTE_ISOLATION_BACKEND: 'fake', CARONTE_ISOLATION_ALLOW_FAKE: '1' }, () => {
    const r = d.confinedSpawnSync(process.execPath, ['-e', 'setTimeout(()=>{},30000)'], { cwd: dir, timeoutMs: 600, allowFake: true });
    assert.equal(r.status, null);
    assert.equal(r.error.code, 'ETIMEDOUT');
  });
});

// ------------------------------------------------------------------ V16 hardening

test('V16 patch sostituita dopo la verifica: nessun effetto fuori scope, esito controllato', () => {
  const p = prepare();
  const evil = 'diff --git a/b.txt b/b.txt\n--- a/b.txt\n+++ b/b.txt\n@@ -1,2 +1,2 @@\n-uno\n+PWN\n due\n';
  const r = d.applyCandidate({ ...p.args, hooks: { afterStarted: () => { fs.writeFileSync(p.args.patchFile, evil); } } });
  assert.equal(read(p.repo, 'b.txt'), 'uno\ndue\n');
  assert.equal(r.status, 'APPLIED', JSON.stringify(r));
  assert.equal(read(p.repo, 'a.txt'), 'alfa\nBETA\ngamma\n');
});

test('V16 postimage diverso dopo apply: FALLITO con rollback verificato', () => {
  const p = prepare();
  const r = d.applyCandidate({ ...p.args, hooks: { afterGitApply: () => { fs.writeFileSync(path.join(p.repo, 'a.txt'), 'alfa\nBETA\ngamma\n'); } } });
  assert.equal(r.status, 'APPLIED', JSON.stringify(r)); // postimage coerente
  const q = prepare();
  const f = d.applyCandidate({ ...q.args, hooks: { afterGitApply: () => { write(q.repo, 'intruso.txt', 'x\n'); git(q.repo, 'add', 'intruso.txt'); } } });
  assert.equal(f.status, 'FALLITO', JSON.stringify(f));
  assert.equal(f.evidence.rollbackVerified, true);
  assert.equal(read(q.repo, 'a.txt'), 'alfa\nbeta\ngamma\n');
  assert.equal(fs.existsSync(path.join(q.repo, 'sub', 'new.txt')), false);
});

test('V16 candidato modificato durante il congelamento: bloccato', () => {
  const p = prepare();
  assert.throws(() => d.freezeCandidate({ baseDir: p.baseDir, candidateDir: p.candDir, allowedWrite: ['a.txt', 'sub/'], hooks: { afterPatch: () => write(p.candDir, 'a.txt', 'cambiato in corsa\n') } }), /durante il congelamento/);
});

test('V16 GIT_DIR ereditato ignorato da gitRaw', () => {
  const p = prepare();
  const decoy = tmp('caronte-decoy-');
  withEnv({ GIT_DIR: path.join(decoy, 'nope'), GIT_WORK_TREE: decoy, GIT_INDEX_FILE: path.join(decoy, 'idx') }, () => {
    const r = d.applyCandidate(p.args);
    assert.equal(r.status, 'APPLIED', JSON.stringify(r));
  });
  assert.equal(read(p.repo, 'a.txt'), 'alfa\nBETA\ngamma\n');
});

test('V16 hardlink nel candidato rifiutato', (t) => {
  const p = prepare();
  try { fs.linkSync(path.join(p.candDir, 'a.txt'), path.join(p.candDir, 'sub', 'hl.txt')); } catch { t.skip('hardlink non creabili'); return; }
  assert.throws(() => d.freezeCandidate({ baseDir: p.baseDir, candidateDir: p.candDir, allowedWrite: ['a.txt', 'sub/'] }), /hardlink/);
});

test('V16 solo cambio di modo registrato', (t) => {
  if (process.platform === 'win32') { t.skip('modo non rappresentabile su Windows'); return; }
  const p = prepare({ mutate: (c) => fs.chmodSync(path.join(c, 'b.txt'), 0o755), allowedWrite: ['b.txt'] });
  assert.deepEqual(p.frozen.files.map((f) => `${f.status}:${f.path}`), ['M:b.txt']);
});

test('V16 cambio di modo fuori perimetro rifiutato', (t) => {
  if (process.platform === 'win32') { t.skip('modo non rappresentabile su Windows'); return; }
  // prepare() congela con allowedWrite di default (a.txt, sub/): b.txt e' fuori perimetro
  assert.throws(() => prepare({ mutate: (c) => fs.chmodSync(path.join(c, 'b.txt'), 0o755) }), /fuori perimetro/);
});

test('V16 .gitattributes fuori perimetro salvo concessione esplicita', () => {
  const p = prepare();
  write(p.candDir, '.gitattributes', '* -text\n');
  assert.throws(() => d.freezeCandidate({ baseDir: p.baseDir, candidateDir: p.candDir, allowedWrite: ['a.txt', 'sub/', '.gitattributes'] }), /file protetto/); // manca allowProtected
  assert.throws(() => d.freezeCandidate({ baseDir: p.baseDir, candidateDir: p.candDir, allowedWrite: ['a.txt', 'sub/', '.'] }), /configurazione git|fuori perimetro/);
  const ok = d.freezeCandidate({ baseDir: p.baseDir, candidateDir: p.candDir, allowedWrite: ['a.txt', 'sub/', '.gitattributes'], allowProtected: ['.gitattributes'] });
  assert.ok(ok.files.some((f) => f.path === '.gitattributes'));
});

// ------------------------------------------------------------------ fase 11 hardening residui

test('A settings del worker in cwd non abilitano il backend fake', () => {
  const dir = tmp();
  write(dir, '.claude/settings.local.json', JSON.stringify({ env: { CARONTE_ISOLATION_ALLOW_FAKE: '1' } }));
  withEnv({ CLAUDE_PROJECT_DIR: undefined, CARONTE_ISOLATION_BACKEND: undefined, CARONTE_ISOLATION_ALLOW_FAKE: undefined }, () => {
    const r = d.confinedSpawnSync(process.execPath, ['-e', '0'], { cwd: dir, backendName: 'fake', timeoutMs: 20000 });
    assert.equal(r.blocked, true);
    assert.equal(r.category, 'backend-fake-non-ammesso');
  });
});

test('A settings del progetto (projectDir o CLAUDE_PROJECT_DIR) abilitano il fake, mai cwd', () => {
  const proj = tmp();
  const work = tmp();
  write(proj, '.claude/settings.local.json', JSON.stringify({ env: { CARONTE_ISOLATION_ALLOW_FAKE: '1' } }));
  withEnv({ CLAUDE_PROJECT_DIR: undefined, CARONTE_ISOLATION_BACKEND: undefined, CARONTE_ISOLATION_ALLOW_FAKE: undefined }, () => {
    const r = d.confinedSpawnSync(process.execPath, ['-e', '0'], { cwd: work, projectDir: proj, backendName: 'fake', timeoutMs: 20000 });
    assert.notEqual(r.blocked, true, JSON.stringify(r));
  });
  withEnv({ CLAUDE_PROJECT_DIR: proj, CARONTE_ISOLATION_BACKEND: undefined, CARONTE_ISOLATION_ALLOW_FAKE: undefined }, () => {
    const r = d.confinedSpawnSync(process.execPath, ['-e', '0'], { cwd: work, backendName: 'fake', timeoutMs: 20000 });
    assert.notEqual(r.blocked, true, JSON.stringify(r));
  });
});

test('B freezeCandidate: file protetti bloccati salvo allowedWrite e allowProtected esatti', () => {
  const protectedFiles = ['.claude/settings.local.json', '.claude/routing/x.cjs', '.mcp.json', 'CLAUDE.md', '.icm/run.json', 'sub/.gitignore', '.CLAUDE/Settings.Local.json', '.git/hooks/pre-commit'];
  for (const f of protectedFiles) {
    const repo = mkRepo();
    const baseDir = path.join(tmp(), 'base');
    iso.exportCommit(repo, 'HEAD', baseDir);
    const cand = path.join(tmp(), 'cand');
    fs.cpSync(baseDir, cand, { recursive: true });
    write(cand, f, 'x\n');
    assert.throws(() => d.freezeCandidate({ baseDir, candidateDir: cand, allowedWrite: ['.claude/', '.icm/', '.git/', '.', 'sub/'] }), /file protetto|fuori perimetro/, f);
    assert.throws(() => d.freezeCandidate({ baseDir, candidateDir: cand, allowedWrite: [f] }), /file protetto|fuori perimetro/, f);
    assert.throws(() => d.freezeCandidate({ baseDir, candidateDir: cand, allowedWrite: ['.claude/'], allowProtected: [f] }), /file protetto|fuori perimetro/, f);
  }
  const repo = mkRepo();
  const baseDir = path.join(tmp(), 'base');
  iso.exportCommit(repo, 'HEAD', baseDir);
  const cand = path.join(tmp(), 'cand');
  fs.cpSync(baseDir, cand, { recursive: true });
  write(cand, '.claude/settings.local.json', '{}\n');
  const ok = d.freezeCandidate({ baseDir, candidateDir: cand, allowedWrite: ['.claude/settings.local.json'], allowProtected: ['.claude/settings.local.json'] });
  assert.ok(ok.files.some((x) => x.path === '.claude/settings.local.json'));
});

test('B applyCandidate: percorso protetto bloccato anche con patch costruita a mano', () => {
  const p = prepare();
  const prot = [{ path: '.claude/settings.local.json', status: 'A' }];
  const r = d.applyCandidate({ ...p.args, scopeFiles: [...p.args.scopeFiles, ...prot], allowedWrite: ['.claude/'] });
  assert.equal(r.status, 'BLOCCATO');
  assert.equal(r.category, 'percorso-protetto');
  assert.equal(read(p.repo, 'a.txt'), 'alfa\nbeta\ngamma\n');
  assert.equal(d.isProtectedPath('.GIT/config'), true);
  assert.equal(d.isProtectedPath('a/b/.gitignore'), true);
  assert.equal(d.isProtectedPath('sub/new.txt'), false);
});

test('C ricevuta simulata respinta salvo allowSimulated, e firmata', () => {
  const p = prepare();
  const { receipt } = d.writeTestReceipt(p.state, {
    runId: 'run1', attemptId: 'att2', candidateDigest: p.frozen.candidateDigest, patchDigest: p.frozen.patchDigest,
    policyDigest: 'p', tests: [{ id: 't', status: 'passed', ran: 3 }], ok: true, simulated: true,
  });
  assert.equal(receipt.simulated, true);
  const key = d.loadHostKey(p.state);
  const ctx = { expectedCandidateDigest: p.frozen.candidateDigest, expectedPatchDigest: p.frozen.patchDigest, key };
  const v = d.validateReceipt(receipt, ctx);
  assert.equal(v.valid, false);
  assert.match(v.reasons.join(), /ricevuta-simulata/);
  assert.equal(d.validateReceipt(receipt, { ...ctx, allowSimulated: true }).valid, true);
  assert.equal(d.validateReceipt({ ...receipt, simulated: false }, { ...ctx, allowSimulated: true }).valid, false); // payload firmato
  const r = d.applyCandidate({ ...p.args, receipt });
  assert.equal(r.status, 'BLOCCATO');
  assert.equal(r.category, 'ricevuta-simulata');
  assert.equal(d.applyCandidate({ ...p.args, receipt, allowSimulated: true }).status, 'APPLIED');
});

test('D validateReviewReport: key e digest HEX64 obbligatori', () => {
  const p = prepare();
  const key = d.loadHostKey(p.state);
  const ctx = { patchDigest: p.frozen.patchDigest, candidateDigest: p.frozen.candidateDigest, criteriaIds: ['C1', 'C2'], key };
  assert.equal(d.validateReviewReport(p.report, ctx).valid, true);
  assert.equal(d.validateReviewReport(p.report, { ...ctx, key: undefined }).valid, false);
  const noDig = d.signReport(p.state, { verdict: 'APPROVATO', criteria: p.report.criteria });
  assert.equal(d.validateReviewReport(noDig, { criteriaIds: ['C1', 'C2'], key }).valid, false);
  assert.equal(d.validateReviewReport(noDig, { ...ctx, patchDigest: undefined, candidateDigest: undefined }).valid, false);
  const bad = d.signReport(p.state, { ...noDig, patchDigest: 'zz', candidateDigest: 'zz' });
  assert.equal(d.validateReviewReport(bad, { ...ctx, patchDigest: 'zz', candidateDigest: 'zz' }).valid, false);
});

// ---------------------------------------------------------------- fase 23: nessun segreto nella copia

const SECRET_FIXTURE = ['.env', 'sub/.env.local', 'id_rsa', 'a.pem', '.aws/credentials'];
const SAFE_FIXTURE = ['.env.example', 'src/app.js'];

test('F23 isSecretPath: denylist su qualunque profondita, case-insensitive', () => {
  for (const p of [...SECRET_FIXTURE, 'X/.ENV', 'k/server.KEY', 'a/b/id_ed25519.pub', '.npmrc', '.ssh/config', 'c/credentials.json', 'd/.gnupg/x', 'x.p12', 'x.pfx', 'x.kdbx', '.netrc', '.pypirc']) {
    assert.equal(iso.isSecretPath(p), true, p);
  }
  for (const p of [...SAFE_FIXTURE, '.env.sample', 'sub/.env.template', 'src/keyboard.js', 'credentials-doc.md', 'environment.js']) {
    assert.equal(iso.isSecretPath(p), false, p);
  }
});

test('F23 coerenza con SECRET_PATH di .claude/routing/delivery.cjs', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '.claude', 'routing', 'delivery.cjs'), 'utf8');
  const m = /const SECRET_PATH = (\/.*\/i);/.exec(src);
  assert.ok(m, 'SECRET_PATH non trovata');
  // eslint-disable-next-line no-new-func
  const ref = new Function(`return ${m[1]}`)();
  const probes = [...SECRET_FIXTURE, ...SAFE_FIXTURE, '.env.production', 'a/.ENV.x', 'ID_RSA', 'k.PEM', '.aws', 'x/.ssh/y', 'credentials', 'credentials.json', 'foo.txt', 'envfile', '.envrc'];
  for (const p of probes) assert.equal(iso.isSecretPath(p), ref.test(p), p);
});

test('F23 exportCommit salta i segreti e li elenca in skippedSecrets', () => {
  const repo = fs.realpathSync(tmp('caronte-repo-'));
  git(repo, 'init', '-q'); git(repo, 'config', 'user.email', 't@example.invalid'); git(repo, 'config', 'user.name', 'T');
  for (const p of [...SECRET_FIXTURE, ...SAFE_FIXTURE]) write(repo, p, 'x\n');
  git(repo, 'add', '-f', '-A'); git(repo, 'commit', '-q', '-m', 'b');
  const dest = path.join(tmp(), 'out');
  const exp = iso.exportCommit(repo, 'HEAD', dest);
  assert.deepEqual([...exp.skippedSecrets].sort(), [...SECRET_FIXTURE].sort());
  assert.deepEqual(exp.files.map((f) => f.path).sort(), [...SAFE_FIXTURE].sort());
  for (const p of SECRET_FIXTURE) assert.equal(fs.existsSync(path.join(dest, ...p.split('/'))), false, p);
  for (const p of SAFE_FIXTURE) assert.equal(fs.existsSync(path.join(dest, ...p.split('/'))), true, p);
});

test('F23 freezeCandidate rifiuta un candidato che contiene un segreto', () => {
  const baseDir = path.join(tmp(), 'base');
  iso.exportCommit(mkRepo(), 'HEAD', baseDir);
  const candDir = path.join(tmp(), 'cand');
  fs.cpSync(baseDir, candDir, { recursive: true });
  write(candDir, 'a.txt', 'alfa\nX\ngamma\n');
  write(candDir, 'sub/.env.local', 'TOKEN=1\n');
  assert.throws(() => d.freezeCandidate({ baseDir, candidateDir: candDir, allowedWrite: ['a.txt', 'sub/'] }), /segreti.*sub\/\.env\.local/);
});

test('F23 deriveVerifyCopy non copia segreti e il digest resta coerente', () => {
  const p = prepare();
  const ok = d.deriveVerifyCopy(p.candDir, path.join(tmp(), 'v'));
  assert.equal(ok.candidateDigest, iso.digestTree(p.candDir));
  write(p.candDir, '.aws/credentials', 's\n');
  assert.throws(() => d.deriveVerifyCopy(p.candDir, path.join(tmp(), 'v2')), /segreto/);
});

test('confinedSpawnSync: opts.netAllow inoltrato nella spec, fake => rete-non-supportata', () => {
  const dir = tmp();
  const marker = path.join(dir, 'marker.txt');
  const script = `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'eseguito')`;
  withEnv({ CARONTE_ISOLATION_ALLOW_FAKE: '1' }, () => {
    const r = d.confinedSpawnSync(process.execPath, ['-e', script], { cwd: dir, backendName: 'fake', allowFake: true, netAllow: ['127.0.0.1:80'] });
    assert.equal(r.status, null);
    assert.equal(fs.existsSync(marker), false);
    assert.match(JSON.stringify(r), /rete-non-supportata/);
  });
});

test('backend sandlock senza chiavi fissate: BLOCCATO sandlock-non-fissato', () => {
  const d = require('../isolated-delivery.cjs');
  const r = d.confinedSpawnSync(process.execPath, ['-e', '0'], { cwd: process.cwd(), backendName: 'sandlock', env: {}, projectDir: require('node:os').tmpdir() });
  assert.match(JSON.stringify(r), /sandlock-non-fissato/);
});

test('C1 pin sandlock in env ignorato: conta solo settings.local.json', () => {
  const d = require('../isolated-delivery.cjs');
  const dir = tmp();
  const marker = path.join(dir, 'marker.txt');
  const fake = path.join(dir, 'fake.js');
  fs.writeFileSync(fake, `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'x');`);
  const sha = require('node:crypto').createHash('sha256').update(fs.readFileSync(process.execPath)).digest('hex');
  const env = { CARONTE_ISOLATION_SANDLOCK_BIN: process.execPath, CARONTE_ISOLATION_SANDLOCK_SHA256: sha };
  for (const settings of [null, { env: { CARONTE_ISOLATION_SANDLOCK_BIN: process.execPath, CARONTE_ISOLATION_SANDLOCK_SHA256: '0'.repeat(64) } }]) {
    const proj = tmp();
    if (settings) write(proj, '.claude/settings.local.json', JSON.stringify(settings));
    const r = d.confinedSpawnSync(process.execPath, [fake], { cwd: dir, backendName: 'sandlock', env, projectDir: proj });
    assert.match(JSON.stringify(r), /sandlock-non-fissato|binario-alterato/);
    assert.equal(fs.existsSync(marker), false);
  }
});
