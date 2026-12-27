'use strict';
// F06: l'apply e legato alle prove correnti (patch, ricevuta, report, criteri, policy). Casi T14, T15, T16, T31.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const iso = require('../isolation.cjs');
const d = require('../isolated-delivery.cjs');
const { moduleDigest } = require('../.claude/routing/isolation-guard.cjs');

const TEST_TMP_ROOT = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'caronte-apply-binding-'));
process.on('exit', () => fs.rmSync(TEST_TMP_ROOT, { recursive: true, force: true }));
const tmp = (prefix = 'ab-') => fs.mkdtempSync(path.join(TEST_TMP_ROOT, prefix));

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
const read = (root, rel) => fs.readFileSync(path.join(root, ...rel.split('/')), 'utf8');
const exists = (root, rel) => fs.existsSync(path.join(root, ...rel.split('/')));

// ---------------------------------------------------------------- aiuti del livello modulo

const CRITERIA = ['C1', 'C2'];
const POST_A = 'alfa\nBETA\ngamma\n';

function mkRepo() {
  const repo = fs.realpathSync(tmp('repo-'));
  git(repo, 'init', '-q');
  git(repo, 'config', 'user.email', 't@example.invalid');
  git(repo, 'config', 'user.name', 'Test');
  write(repo, 'a.txt', 'alfa\nbeta\ngamma\n');
  write(repo, 'b.txt', 'uno\ndue\n');
  write(repo, 'sub/c.txt', 'cc\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'base');
  return repo;
}

/** Repository con candidato congelato (M a.txt, A sub/new.txt, D sub/c.txt) e lavoro estraneo gia presente. */
function setup() {
  const repo = mkRepo();
  const baseDir = path.join(tmp('base-'), 'base');
  const exp = iso.exportCommit(repo, 'HEAD', baseDir);
  const candDir = path.join(tmp('cand-'), 'cand');
  fs.cpSync(baseDir, candDir, { recursive: true });
  write(candDir, 'a.txt', POST_A);
  write(candDir, 'sub/new.txt', 'nuovo\n');
  fs.rmSync(path.join(candDir, 'sub', 'c.txt'));
  const allowedWrite = ['a.txt', 'sub/'];
  const frozen = d.freezeCandidate({ baseDir, candidateDir: candDir, allowedWrite });
  const state = tmp('state-');
  const patchFile = path.join(state, 'cand.patch');
  fs.writeFileSync(patchFile, frozen.patch);
  // Lavoro estraneo: file modificato, file in staging, file non tracciato.
  write(repo, 'b.txt', 'uno\ndue\nestraneo\n');
  write(repo, 'staged.txt', 'in staging\n');
  git(repo, 'add', 'staged.txt');
  write(repo, 'untracked.txt', 'x\n');
  return { repo, frozen, state, patchFile, exp, allowedWrite, journalDir: path.join(state, 'journal') };
}

const receiptFor = (s, over = {}) => d.writeTestReceipt(s.state, {
  runId: 'run1', attemptId: 'att1', candidateDigest: s.frozen.candidateDigest, patchDigest: s.frozen.patchDigest,
  policyDigest: 'pol1', tests: [{ id: 't', status: 'passed', ran: 3 }], ok: true, ...over,
}).receipt;

function reportFor(s, receipt, { omit = [], ...over } = {}, signOpts = {}) {
  const body = {
    patchDigest: s.frozen.patchDigest, candidateDigest: s.frozen.candidateDigest, verdict: 'APPROVATO', reviewerId: 'rev',
    criteria: CRITERIA.map((id) => ({ id, outcome: 'APPROVATO' })),
    runId: receipt.runId, attemptId: receipt.attemptId, receiptDigest: receipt.receiptDigest,
    policyDigest: receipt.policyDigest, criteriaDigest: d.criteriaDigestOf(CRITERIA), ...over,
  };
  for (const k of omit) delete body[k];
  return d.signReport(s.state, body, signOpts);
}

/** Insieme coerente di prove e argomenti per applyCandidate; `over` ritocca ricevuta, report, attese. */
function make(over = {}) {
  const s = setup();
  const receipt = receiptFor(s, over.receipt);
  const report = reportFor(s, receipt, over.report);
  const cur = { digest: 'pol1' };
  const expected = { runId: 'run1', attemptId: 'att1', policyDigest: 'pol1', testIds: ['t'], testsRequired: false, producerId: 'wrk', mode: 'enforce', ...over.expected };
  const args = {
    repoRoot: s.repo, patchFile: s.patchFile, patchDigest: s.frozen.patchDigest, baseCommit: s.exp.commit, scopeFiles: s.frozen.files,
    receipt, report, confirm: true, journalDir: s.journalDir, expectedCandidateDigest: s.frozen.candidateDigest, criteriaIds: CRITERIA,
    stateDir: s.state, allowedWrite: s.allowedWrite, expected, readPolicy: () => cur, hooks: {},
  };
  return { ...s, receipt, report, expected, cur, args };
}

/** Impronta osservabile: contenuto dei file, indice, stato Git e file estranei. */
function snap(s) {
  return {
    a: read(s.repo, 'a.txt'), b: read(s.repo, 'b.txt'), newTxt: exists(s.repo, 'sub/new.txt') ? read(s.repo, 'sub/new.txt') : null,
    c: exists(s.repo, 'sub/c.txt') ? read(s.repo, 'sub/c.txt') : null, staged: read(s.repo, 'staged.txt'), untracked: read(s.repo, 'untracked.txt'),
    cached: git(s.repo, 'diff', '--cached', '--binary', '--full-index'), status: git(s.repo, 'status', '--porcelain'),
    head: git(s.repo, 'rev-parse', 'HEAD'),
  };
}

/** Un diniego: categoria e motivo attesi, e nulla cambia (file, indice, estranei). */
function denied(s, over, category, reason) {
  const before = snap(s);
  const r = d.applyCandidate({ ...s.args, ...over });
  assert.equal(r.status, 'BLOCCATO', JSON.stringify(r));
  assert.equal(r.category, category, JSON.stringify(r));
  if (reason) assert.match(r.detail, reason);
  assert.deepEqual(snap(s), before);
  assert.equal(exists(s.repo, path.join('.git', 'caronte-isolation-apply.lock')), false, 'lock rilasciato');
  return r;
}

const applied = (s, over = {}) => {
  const r = d.applyCandidate({ ...s.args, ...over });
  assert.equal(r.status, 'APPLIED', JSON.stringify(r));
  return r;
};
const journalOf = (s) => JSON.parse(fs.readFileSync(path.join(s.journalDir, 'apply-run1-att1.json'), 'utf8'));
const untouchedForeign = (s) => {
  assert.equal(read(s.repo, 'b.txt'), 'uno\ndue\nestraneo\n');
  assert.equal(read(s.repo, 'staged.txt'), 'in staging\n');
  assert.equal(read(s.repo, 'untracked.txt'), 'x\n');
  assert.equal(git(s.repo, 'diff', '--cached', '--name-status').trim(), 'A\tstaged.txt');
};
const throwsOnce = (msg) => { let done = false; return () => { if (!done) { done = true; throw new Error(msg); } }; };

// ---------------------------------------------------------------- T14

test('F06 T14: patch scambiata dopo il congelamento', () => {
  const s = make();
  const swapped = s.frozen.patch.toString('utf8').replace('BETA', 'beta2');
  assert.notEqual(swapped, s.frozen.patch.toString('utf8'));
  fs.writeFileSync(s.patchFile, swapped);
  denied(s, {}, 'patch-digest-diverso', /non corrisponde/);
  fs.writeFileSync(s.patchFile, s.frozen.patch);
  denied(s, { patchDigest: 'c'.repeat(64) }, 'patch-digest-diverso');
});

test('F06 T14: ricevuta di un altro tentativo', () => {
  const s = make({ receipt: { attemptId: 'att0' } });
  denied(s, {}, 'ricevuta-non-valida', /attemptId diverso da quello atteso/);
  const other = make({ receipt: { runId: 'run0' } });
  denied(other, {}, 'ricevuta-non-valida', /runId diverso da quello atteso/);
});

test('F06 T14: report con receiptDigest o tentativo diverso', () => {
  const s = make();
  denied(s, { report: reportFor(s, s.receipt, { receiptDigest: 'f'.repeat(64) }) }, 'report-non-approvato', /receiptDigest diverso/);
  denied(s, { report: reportFor(s, s.receipt, { attemptId: 'att9' }) }, 'report-non-approvato', /attemptId diverso/);
  denied(s, { report: reportFor(s, s.receipt, { runId: 'run9' }) }, 'report-non-approvato', /runId diverso/);
  denied(s, { report: reportFor(s, s.receipt, { policyDigest: 'pol9' }) }, 'report-non-approvato', /policyDigest diverso/);
});

test('F06 T14: criteri cambiati dopo la review', () => {
  const s = make();
  denied(s, { report: reportFor(s, s.receipt, { criteriaDigest: d.criteriaDigestOf(['C1']) }) }, 'report-non-approvato', /criteriaDigest diverso/);
  denied(s, { criteriaIds: ['C1', 'C2', 'C3'] }, 'report-non-approvato', /criteriaDigest diverso/);
});

test('F06 T14: policy cambiata durante l\'attesa del lock', () => {
  const s = make();
  const hooks = { afterLock: () => { s.cur.digest = 'pol2'; } };
  const r = denied(s, { hooks }, 'policy-cambiata', /policy host cambiata dopo la review/);
  assert.equal(r.evidence && typeof r.evidence, 'object');
  assert.equal(fs.existsSync(s.journalDir) ? fs.readdirSync(s.journalDir).length : 0, 0, 'nessun journal scritto');
});

test('F06 T14: policy invariata dopo il lock, apply riuscito', () => {
  const s = make();
  let letto = 0;
  const hooks = { afterLock: () => { letto += 1; } };
  applied(s, { hooks });
  assert.equal(letto, 1);
  assert.equal(read(s.repo, 'a.txt'), POST_A);
  untouchedForeign(s);
});

// ---------------------------------------------------------------- T15

test('F06 T15: crash dopo started, il secondo apply applica una volta sola', () => {
  const s = make();
  assert.throws(() => d.applyCandidate({ ...s.args, hooks: { afterStarted: throwsOnce('crash dopo started') } }), /crash dopo started/);
  assert.equal(journalOf(s).state, 'started');
  assert.equal(read(s.repo, 'a.txt'), 'alfa\nbeta\ngamma\n', 'nulla applicato prima del crash');
  assert.equal(exists(s.repo, path.join('.git', 'caronte-isolation-apply.lock')), false);
  applied(s);
  assert.equal(read(s.repo, 'a.txt'), POST_A);
  assert.equal(read(s.repo, 'sub/new.txt'), 'nuovo\n');
  assert.equal(exists(s.repo, 'sub/c.txt'), false);
  const noop = d.applyCandidate(s.args);
  assert.equal(noop.status, 'NOOP', JSON.stringify(noop));
  assert.equal(read(s.repo, 'a.txt'), POST_A);
  untouchedForeign(s);
});

test('F06 T15: crash dopo git apply, RECOVERED e poi NOOP storico che non soddisfa ICM', () => {
  const s = make();
  assert.throws(() => d.applyCandidate({ ...s.args, hooks: { afterGitApply: throwsOnce('crash dopo git apply') } }), /crash dopo git apply/);
  assert.equal(read(s.repo, 'a.txt'), POST_A, 'la patch era gia applicata');
  assert.equal(journalOf(s).state, 'started');
  const rec = d.applyCandidate(s.args);
  assert.equal(rec.status, 'RECOVERED', JSON.stringify(rec));
  assert.equal(journalOf(s).state, 'applied');
  assert.equal(journalOf(s).recovered, true);
  const noop = d.applyCandidate(s.args);
  assert.equal(noop.status, 'NOOP', JSON.stringify(noop));
  assert.equal(noop.historical, true);
  assert.equal(noop.satisfiesIcm, false);
  assert.equal(read(s.repo, 'a.txt'), POST_A);
  untouchedForeign(s);
});

test('F06 T15: tree misto dopo il crash, stato-ambiguo', () => {
  const s = make();
  assert.throws(() => d.applyCandidate({ ...s.args, hooks: { afterGitApply: throwsOnce('crash') } }), /crash/);
  write(s.repo, 'sub/c.txt', 'cc\n'); // un file torna alla preimage, gli altri restano postimage
  denied(s, {}, 'stato-ambiguo', /ne preimage ne postimage/);
  assert.equal(journalOf(s).state, 'started');
  write(s.repo, 'a.txt', 'contenuto sconosciuto\n');
  denied(s, {}, 'stato-ambiguo');
});

test('F06 T15: crash e poi prove diverse, stato-ambiguo', () => {
  const s = make();
  assert.throws(() => d.applyCandidate({ ...s.args, hooks: { afterGitApply: throwsOnce('crash') } }), /crash/);
  const receipt2 = receiptFor(s, { tests: [{ id: 't', status: 'passed', ran: 4 }] });
  assert.notEqual(receipt2.receiptDigest, s.receipt.receiptDigest);
  const r = denied(s, { receipt: receipt2, report: reportFor(s, receipt2) }, 'stato-ambiguo', /prove diverse/);
  assert.ok(r.evidence.journal);
  assert.equal(journalOf(s).state, 'started');
});

// ---------------------------------------------------------------- T16

test('F06 T16: conferma omessa', () => {
  const s = make();
  denied(s, { confirm: undefined }, 'conferma-mancante');
  denied(s, { confirm: false }, 'conferma-mancante');
  denied(s, { confirm: 'true' }, 'conferma-mancante');
  assert.equal(fs.existsSync(s.journalDir), false);
});

test('F06 T16: revisore uguale al produttore', () => {
  const s = make({ expected: { producerId: 'rev' } });
  const body = { patchDigest: s.frozen.patchDigest, candidateDigest: s.frozen.candidateDigest, verdict: 'APPROVATO', reviewerId: 'rev',
    criteria: CRITERIA.map((id) => ({ id, outcome: 'APPROVATO' })) };
  assert.throws(() => d.signReport(s.state, body, { producerId: 'rev' }), /report autoapprovato dal worker/);
  assert.doesNotThrow(() => d.signReport(s.state, body, { producerId: 'altro' }));
  assert.doesNotThrow(() => d.signReport(s.state, body));
  denied(s, {}, 'report-non-approvato', /report autoapprovato dal worker/);
  const ok = make({ expected: { producerId: 'altro' } });
  applied(ok);
});

test('F06 T16: ricevuta simulata in enforce anche con allowSimulated', () => {
  const s = make({ receipt: { simulated: true } });
  denied(s, { allowSimulated: true }, 'ricevuta-simulata', /ricevuta-simulata/);
  denied(s, { allowSimulated: false }, 'ricevuta-simulata');
  const obs = make({ receipt: { simulated: true }, expected: { mode: 'observe' } });
  denied(obs, { allowSimulated: false }, 'ricevuta-simulata');
  applied(obs, { allowSimulated: true });
});

// ---------------------------------------------------------------- T31

test('F06 T31: ricevuta con policyDigest precedente', () => {
  const s = make({ receipt: { policyDigest: 'pol0' } });
  denied(s, {}, 'ricevuta-non-valida', /policyDigest diverso da quello attuale/);
});

test('F06 T31: ricevuta di un tentativo precedente', () => {
  const s = make({ expected: { attemptId: 'att2' } });
  denied(s, {}, 'ricevuta-non-valida', /attemptId diverso da quello atteso/);
});

test('F06 T31: replay dopo una modifica successiva, stato-divergente', () => {
  const s = make();
  applied(s);
  write(s.repo, 'a.txt', 'modificato dopo l\'apply\n');
  denied(s, {}, 'stato-divergente', /modifica successiva all'apply/);
  assert.equal(read(s.repo, 'a.txt'), 'modificato dopo l\'apply\n');
});

test('F06 T31: prove diverse con journal applicato, journal-evidenza-diversa', () => {
  const s = make();
  applied(s);
  const receipt2 = receiptFor(s, { tests: [{ id: 't', status: 'passed', ran: 4 }] });
  denied(s, { receipt: receipt2, report: reportFor(s, receipt2) }, 'journal-evidenza-diversa', /prove diverse/);
  const journal = journalOf(s);
  fs.writeFileSync(path.join(s.journalDir, 'apply-run1-att1.json'), JSON.stringify({ ...journal, criteriaDigest: 'e'.repeat(64) }));
  denied(s, {}, 'journal-evidenza-diversa');
  fs.writeFileSync(path.join(s.journalDir, 'apply-run1-att1.json'), JSON.stringify({ ...journal, policyDigest: 'x', reportDigest: 'e'.repeat(64) }));
  denied(s, {}, 'journal-evidenza-diversa');
});

test('F06 T31: NOOP storico con la policy precedente nella ricevuta', () => {
  const s = make();
  applied(s);
  const expected = { ...s.expected, policyDigest: 'pol2' };
  const r = d.applyCandidate({ ...s.args, expected, readPolicy: () => ({ digest: 'pol2' }) });
  assert.equal(r.status, 'NOOP', JSON.stringify(r));
  assert.equal(r.historical, true);
  assert.equal(r.satisfiesIcm, false);
  assert.equal(r.replay, true);
  assert.ok(r.evidence.appliedAt);
  assert.equal(read(s.repo, 'a.txt'), POST_A);
  // Una prima apply con la policy nuova e la ricevuta vecchia resta invece negata.
  const fresh = make({ expected: { policyDigest: 'pol2' } });
  denied(fresh, { readPolicy: () => ({ digest: 'pol2' }) }, 'ricevuta-non-valida', /policyDigest diverso da quello attuale/);
});

test('F06 T31: un journal vecchio senza criteriaDigest vale NOOP', () => {
  const s = make();
  applied(s);
  const { criteriaDigest, ...old } = journalOf(s);
  assert.ok(criteriaDigest);
  fs.writeFileSync(path.join(s.journalDir, 'apply-run1-att1.json'), JSON.stringify(old));
  const r = d.applyCandidate(s.args);
  assert.equal(r.status, 'NOOP', JSON.stringify(r));
});

test('F06 T31: campi mancanti, avvisi in osservazione ed errori in enforce', () => {
  const s = make();
  const key = d.loadHostKey(s.state);
  const bare = receiptFor(s, { policyDigest: undefined });
  assert.equal(bare.policyDigest, null);
  const rOpts = (mode) => ({ expectedCandidateDigest: s.frozen.candidateDigest, expectedPatchDigest: s.frozen.patchDigest, key, expectedPolicyDigest: 'pol1', mode });
  const obsR = d.validateReceipt(bare, rOpts('observe'));
  assert.deepEqual({ valid: obsR.valid, warnings: obsR.warnings }, { valid: true, warnings: ['ricevuta senza policyDigest: ripetere i test'] });
  const enfR = d.validateReceipt(bare, rOpts('enforce'));
  assert.equal(enfR.valid, false);
  assert.deepEqual(enfR.reasons, ['ricevuta senza policyDigest: ripetere i test']);
  assert.deepEqual(enfR.warnings, []);
  const full = {
    runId: 'run1', attemptId: 'att1', receiptDigest: s.receipt.receiptDigest, policyDigest: 'pol1', criteriaDigest: d.criteriaDigestOf(CRITERIA),
  };
  const vOpts = (mode) => ({ patchDigest: s.frozen.patchDigest, candidateDigest: s.frozen.candidateDigest, criteriaIds: CRITERIA, key, expected: full, mode });
  for (const k of Object.keys(full)) {
    const missing = reportFor(s, s.receipt, { omit: [k] });
    const obs = d.validateReviewReport(missing, vOpts('observe'));
    assert.deepEqual({ k, valid: obs.valid, approved: obs.approved, reasons: obs.reasons, warnings: obs.warnings },
      { k, valid: true, approved: true, reasons: [], warnings: [`report senza ${k}`] });
    const enf = d.validateReviewReport(missing, vOpts('enforce'));
    assert.deepEqual({ k, valid: enf.valid, approved: enf.approved, reasons: enf.reasons, warnings: enf.warnings },
      { k, valid: false, approved: false, reasons: [`report senza ${k}`], warnings: [] });
    const wrong = reportFor(s, s.receipt, { [k]: k === 'criteriaDigest' || k === 'receiptDigest' || k === 'policyDigest' ? 'a'.repeat(8) : 'zz9' });
    for (const mode of ['observe', 'enforce']) {
      const r = d.validateReviewReport(wrong, vOpts(mode));
      assert.deepEqual({ k, mode, valid: r.valid, reasons: r.reasons }, { k, mode, valid: false, reasons: [`${k} diverso`] });
    }
  }
  const complete = d.validateReviewReport(reportFor(s, s.receipt), vOpts('enforce'));
  assert.deepEqual({ valid: complete.valid, approved: complete.approved, warnings: complete.warnings }, { valid: true, approved: true, warnings: [] });
});

test('F06 T31: apply con campi mancanti, osservazione con avvisi ed enforce negato', () => {
  const obs = make({ receipt: { policyDigest: undefined }, report: { omit: ['criteriaDigest'], policyDigest: 'pol1' }, expected: { mode: 'observe' } });
  const r = applied(obs);
  assert.deepEqual(r.warnings.slice().sort(), ['report senza criteriaDigest', 'ricevuta senza policyDigest: ripetere i test']);
  untouchedForeign(obs);
  const enf = make({ receipt: { policyDigest: undefined }, report: { policyDigest: 'pol1' } });
  denied(enf, {}, 'ricevuta-non-valida', /ricevuta senza policyDigest/);
  const enf2 = make({ report: { omit: ['attemptId'] } });
  denied(enf2, {}, 'report-non-approvato', /report senza attemptId/);
});

// ---------------------------------------------------------------- diretti per il mutator

function receiptCase(over, vopts = {}) {
  const s = setup();
  const key = d.loadHostKey(s.state, { create: true });
  const receipt = receiptFor(s, over);
  return d.validateReceipt(receipt, { expectedCandidateDigest: s.frozen.candidateDigest, expectedPatchDigest: s.frozen.patchDigest, key, ...vopts });
}
const NEEDS_EXCEPTION = 'test richiesti dal profilo: serve eccezione esplicita';

test('F06 T31: ricevuta senza test con noTestsReason', () => {
  const noTests = { tests: [], noTestsReason: 'solo documentazione' };
  assert.equal(receiptCase(noTests).valid, true, 'ammessa se il profilo non impone test');
  assert.equal(receiptCase(noTests, { testsRequired: false }).valid, true);
  const required = receiptCase(noTests, { testsRequired: true });
  assert.deepEqual(required.reasons, [NEEDS_EXCEPTION]);
  assert.deepEqual(receiptCase(noTests, { testsRequired: true, noTestsException: 'solo documentazione' }).reasons, []);
  assert.deepEqual(receiptCase(noTests, { testsRequired: true, noTestsException: 'altro motivo' }).reasons, [NEEDS_EXCEPTION]);
  assert.deepEqual(receiptCase(noTests, { testsRequired: true, noTestsException: undefined }).reasons, [NEEDS_EXCEPTION]);
  assert.deepEqual(receiptCase({ tests: [], noTestsReason: '' }).reasons, ['nessun test registrato']);
  assert.deepEqual(receiptCase({ tests: [] }).reasons, ['nessun test registrato']);
  assert.deepEqual(receiptCase({ tests: [] }, { testsRequired: true, noTestsException: '' }).reasons, ['nessun test registrato']);
  const kept = receiptCase({ tests: [], noTestsReason: 'solo documentazione' }, { testsRequired: true, noTestsException: 'solo documentazione' });
  assert.equal(kept.valid, true);
});

test('F06 T31: insieme dei test del piano', () => {
  const t = (id) => ({ id, status: 'passed', ran: 1 });
  const two = { tests: [t('a'), t('b')] };
  const DIVERSO = ['insieme dei test diverso dal piano'];
  assert.deepEqual(receiptCase(two, { expectedTestIds: ['b', 'a'] }).reasons, []);
  assert.deepEqual(receiptCase(two, { expectedTestIds: [{ id: 'b' }, { id: 'a' }] }).reasons, []);
  assert.deepEqual(receiptCase(two, { expectedTestIds: ['a', 'b', 'c'] }).reasons, DIVERSO);
  assert.deepEqual(receiptCase(two, { expectedTestIds: ['a'] }).reasons, DIVERSO);
  assert.deepEqual(receiptCase(two, { expectedTestIds: ['a', 'a', 'b'] }).reasons, DIVERSO);
  assert.deepEqual(receiptCase({ tests: [t('a'), t('a'), t('b')] }, { expectedTestIds: ['a', 'b'] }).reasons, DIVERSO);
  assert.deepEqual(receiptCase(two, { expectedTestIds: [] }).reasons, DIVERSO);
  assert.deepEqual(receiptCase(two, { expectedTestIds: 'a' }).reasons, DIVERSO);
  assert.deepEqual(receiptCase({ tests: [], noTestsReason: 'm' }, { expectedTestIds: [] }).reasons, []);
});

test('F06 T31: criteriaDigestOf non dipende dall\'ordine ne altera l\'ingresso', () => {
  const ids = ['C2', 'C1', 'C3'];
  const digest = d.criteriaDigestOf(ids);
  assert.match(digest, /^[0-9a-f]{64}$/);
  assert.equal(d.criteriaDigestOf(['C1', 'C2', 'C3']), digest);
  assert.equal(d.criteriaDigestOf(['C3', 'C1', 'C2']), digest);
  assert.deepEqual(ids, ['C2', 'C1', 'C3']);
  assert.notEqual(d.criteriaDigestOf(['C1', 'C2']), digest);
  assert.notEqual(d.criteriaDigestOf(['C1', 'C2', 'C3', 'C4']), digest);
});

test('F06 T31: le attese non fornite non vengono controllate', () => {
  const bare = receiptCase({ policyDigest: undefined, attemptId: 'zz' });
  assert.deepEqual({ valid: bare.valid, reasons: bare.reasons, warnings: bare.warnings }, { valid: true, reasons: [], warnings: [] });
  const s = setup();
  const key = d.loadHostKey(s.state, { create: true });
  const receipt = receiptFor(s);
  const report = reportFor(s, receipt, { omit: ['runId', 'attemptId', 'receiptDigest', 'policyDigest', 'criteriaDigest'] });
  const base = { patchDigest: s.frozen.patchDigest, candidateDigest: s.frozen.candidateDigest, criteriaIds: CRITERIA, key };
  for (const expected of [undefined, {}, { runId: undefined, policyDigest: undefined }]) {
    for (const mode of ['observe', 'enforce']) {
      const r = d.validateReviewReport(report, { ...base, expected, mode });
      assert.deepEqual({ valid: r.valid, approved: r.approved, warnings: r.warnings }, { valid: true, approved: true, warnings: [] });
    }
  }
  const partial = d.validateReviewReport(report, { ...base, expected: { runId: 'run1' }, mode: 'enforce' });
  assert.deepEqual(partial.reasons, ['report senza runId']);
  const nullField = d.validateReviewReport(reportFor(s, receipt, { runId: null }), { ...base, expected: { runId: 'run1' }, mode: 'observe' });
  assert.deepEqual({ valid: nullField.valid, warnings: nullField.warnings }, { valid: true, warnings: ['report senza runId'] });
});

// ---------------------------------------------------------------- percorso CLI

const kit = path.resolve(__dirname, '..');
const deliveryScript = path.join(kit, '.claude', 'routing', 'delivery.cjs');
const isolatedModule = path.join(kit, 'isolated-delivery.cjs');
const CLI_CRITERIA = [{ id: 'C1', description: 'criterio di prova' }];

function cliGit(cwd, args) {
  const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}

function cliFixture(t) {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(TEST_TMP_ROOT, 'fx-')));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const repo = path.join(base, 'repo'), work = path.join(base, 'work'), config = path.join(base, 'config');
  for (const dir of [repo, work, config]) fs.mkdirSync(dir);
  cliGit(repo, ['init', '-q']);
  fs.writeFileSync(path.join(repo, 'src.txt'), 'src\n');
  fs.writeFileSync(path.join(repo, 'other.txt'), 'other\n');
  fs.writeFileSync(path.join(repo, 'CLAUDE.md'), 'regole\n');
  fs.writeFileSync(path.join(repo, 'cand.test.cjs'), "require('node:test').test('ok', () => {});\n");
  fs.writeFileSync(path.join(repo, 'a.txt'), 'a\n');
  cliGit(repo, ['add', '-A']);
  cliGit(repo, ['commit', '-q', '-m', 'base']);
  fs.mkdirSync(path.join(repo, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(repo, '.claude', 'settings.local.json'), JSON.stringify({ env: { CARONTE_ISOLATION_ALLOW_FAKE: '1' } }));
  const gitDir = fs.realpathSync.native(path.resolve(repo, cliGit(repo, ['rev-parse', '--absolute-git-dir'])));
  return { base, repo, work, config, state: path.join(gitDir, 'claude-routing-work') };
}

function cliEnv(fx) {
  const env = { ...process.env, CLAUDE_PROJECT_DIR: fx.repo, CLAUDE_CONFIG_DIR: fx.config, TMPDIR: TEST_TMP_ROOT, TEMP: TEST_TMP_ROOT, TMP: TEST_TMP_ROOT };
  for (const key of Object.keys(env)) if (key.startsWith('CARONTE_') || key === 'NODE_TEST_CONTEXT') delete env[key];
  return Object.assign(env, { CARONTE_ISOLATION_WORK: fx.work, CARONTE_ISOLATION: '1', CARONTE_ISOLATION_BACKEND: 'fake',
    CARONTE_ISOLATION_MODULE: isolatedModule, CARONTE_ISOLATION_MODULE_SHA256: moduleDigest(kit) });
}

const cli = (fx, args, env) => spawnSync(process.execPath, [deliveryScript, ...args], { cwd: fx.repo, env, encoding: 'utf8', timeout: 120000, windowsHide: true });
function cliRun(fx, env, action, ...args) {
  const r = cli(fx, [action, ...args], env);
  assert.equal(r.status, 0, action + ': ' + r.stderr + r.stdout);
  return JSON.parse(r.stdout);
}

/** Piano isolato con a.txt modificato, check e review eseguiti: pronto per apply. */
function cliReady(t) {
  const fx = cliFixture(t), env = cliEnv(fx);
  const spec = { profile: 'implementazione-sonnet', files: ['a.txt'], tests: [{ runner: 'node', file: 'cand.test.cjs', because: 'prova' }], criteria: CLI_CRITERIA };
  const specFile = path.join(fx.base, 'plan.json');
  fs.writeFileSync(specFile, JSON.stringify(spec));
  const plan = cliRun(fx, env, 'plan', specFile);
  fs.writeFileSync(path.join(fx.state, 'active.json'), JSON.stringify({ id: plan.id, session: 's', agent: 'w1' }));
  fs.writeFileSync(path.join(plan.candidateDir, 'a.txt'), 'a modificato\n');
  assert.equal(cliRun(fx, env, 'check', plan.id).ok, true);
  const review = cliRun(fx, env, 'review', plan.id);
  assert.equal(review.checks, 'pass');
  return { fx, env, plan, review };
}

function cliApply(ctx, report) {
  const file = path.join(ctx.fx.base, 'report-' + Math.random().toString(36).slice(2) + '.json');
  fs.writeFileSync(file, JSON.stringify(report));
  const r = cli(ctx.fx, ['apply', ctx.plan.id, file, '--confirm', '--allow-simulated'], ctx.env);
  let out = null;
  try { out = JSON.parse(r.stdout); } catch { /* uscita non JSON */ }
  return { status: r.status, out, stderr: r.stderr };
}

const cliReport = (ctx, over = {}) => ({ patchDigest: ctx.review.patchDigest, candidateDigest: ctx.review.candidateDigest, verdict: 'APPROVATO',
  criteria: CLI_CRITERIA.map((c) => ({ id: c.id, outcome: 'APPROVATO' })), ...ctx.review.binding, ...over });

test('F06 T31: CLI review restituisce il binding a cinque campi e apply con report che lo riporta riesce', (t) => {
  const ctx = cliReady(t);
  assert.deepEqual(Object.keys(ctx.review.binding).sort(), ['attemptId', 'criteriaDigest', 'policyDigest', 'receiptDigest', 'runId']);
  for (const k of Object.keys(ctx.review.binding)) assert.ok(ctx.review.binding[k], k);
  assert.equal(ctx.review.binding.runId, ctx.plan.id);
  assert.equal(ctx.review.binding.criteriaDigest, d.criteriaDigestOf(['C1']));
  const r = cliApply(ctx, cliReport(ctx));
  assert.equal(r.status, 0, JSON.stringify(r));
  assert.equal(r.out.status, 'APPLIED');
  assert.equal(fs.readFileSync(path.join(ctx.fx.repo, 'a.txt'), 'utf8'), 'a modificato\n');
});

test('F06 T14: CLI apply con receiptDigest sbagliato nel report e bloccato', (t) => {
  const ctx = cliReady(t);
  const r = cliApply(ctx, cliReport(ctx, { receiptDigest: 'f'.repeat(64) }));
  assert.notEqual(r.status, 0, JSON.stringify(r));
  assert.equal(r.out.status, 'BLOCCATO');
  assert.equal(r.out.category, 'report-non-approvato');
  assert.match(r.out.detail, /receiptDigest diverso/);
  assert.equal(fs.readFileSync(path.join(ctx.fx.repo, 'a.txt'), 'utf8'), 'a\n');
  assert.equal(cliGit(ctx.fx.repo, ['status', '--porcelain', '--untracked-files=no']), '');
  assert.equal(cliGit(ctx.fx.repo, ['diff', '--cached']), '');
  assert.equal(fs.readFileSync(path.join(ctx.fx.repo, 'other.txt'), 'utf8'), 'other\n');
});

test('F06 T14: ricevuta non scritta con identificativi, digest o test non validi', () => {
  const s = setup();
  const refused = (over, message) => assert.throws(() => receiptFor(s, over), { message });
  refused({ runId: '../x' }, 'runId/attemptId non validi');
  refused({ attemptId: '../x' }, 'runId/attemptId non validi');
  refused({ candidateDigest: 'zz' }, 'ricevuta: candidateDigest non valido');
  refused({ patchDigest: undefined }, 'ricevuta: patchDigest non valido');
  refused({ tests: 'nessuno' }, 'ricevuta: tests deve essere un array');
  assert.equal(fs.existsSync(path.join(s.state, 'host.key')), false);
  fs.writeFileSync(path.join(s.state, 'host.key'), 'corta');
  refused({}, 'chiave host non valida');
});

test('F06 T31: noTestsReason resta solo se e un testo non vuoto', () => {
  const s = setup();
  for (const [given, kept] of [['solo documenti', 'solo documenti'], ['', null], [7, null], [undefined, null]]) {
    assert.equal(receiptFor(s, { noTestsReason: given }).noTestsReason, kept);
  }
});

test('F06 T15: il ripristino dopo un crash si dichiara replay e la copia privata della patch sparisce', () => {
  const s = make();
  assert.throws(() => d.applyCandidate({ ...s.args, hooks: { afterGitApply: throwsOnce('crash') } }), /crash/);
  const { status, replay } = d.applyCandidate(s.args);
  assert.deepEqual([status, replay], ['RECOVERED', true]);
});

test('F06 T16: verdetto respinto, il motivo riporta il verdetto', () => {
  const s = make({ report: { verdict: 'DA_CORREGGERE', criteria: CRITERIA.map((id) => ({ id, outcome: 'DA_CORREGGERE' })) } });
  denied(s, {}, 'report-non-approvato', /^verdict DA_CORREGGERE$/);
});

test('F06 T31: senza attese o senza rilettura della policy, apply riesce e il journal registra revisore e policy', () => {
  const seen = ({ policyDigest, reviewerId }) => [policyDigest, reviewerId];
  const full = make();
  applied(full, { readPolicy: undefined });
  assert.deepEqual(seen(journalOf(full)), ['pol1', 'rev']);
  const free = make({ report: { reviewerId: 7 } });
  applied(free, { expected: undefined, readPolicy: () => ({ digest: 'altra' }) });
  assert.deepEqual(seen(journalOf(free)), [null, null]);
});
