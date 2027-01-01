'use strict';
// Comando check: esito, log, ricevuta ed evento di telemetria dei test mirati, nel progetto e nella copia isolata (F08 T07, F03 T09).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { SRC, gitRepo, tempDir } = require('./helpers/formal-lab.cjs');
const { moduleDigest } = require(path.join(SRC, '.claude', 'routing', 'isolation-guard.cjs'));
const delivery = require(path.join(SRC, '.claude', 'routing', 'delivery.cjs'));
const state = require(path.join(SRC, '.claude', 'routing', 'state.cjs'));
const telemetry = require(path.join(SRC, '.claude', 'routing', 'telemetry.cjs'));

// Queste fixture verificano check/review storici, non la guardia host (coperta in formal-effects).
const effects = require(path.join(SRC, '.claude', 'routing', 'formal', 'effects.cjs'));
const mocked = new WeakSet();
const PROFILE = 'implementazione-haiku';
const PASS = "require('node:test')('ok', () => {});\n";
const FAIL = `require('node:test')('no', () => { throw Error('rotto-' + 'x'.repeat(2000)); });\n`;
const NONE = { file: 'pass.test.cjs', selector: 'test che non esiste' };
const stateDir = root => path.join(root, '.git', 'claude-routing-work');
const receiptOf = (root, id) => JSON.parse(fs.readFileSync(path.join(stateDir(root), id, 'test.json'), 'utf8'));
const ORIGINAL = { ...process.env };
const setEnv = (t, values) => {
  Object.assign(process.env, values);
  t.after(() => { for (const key of Object.keys(values)) { if (key in ORIGINAL) process.env[key] = ORIGINAL[key]; else delete process.env[key]; } });
};
const isolationEnv = t => setEnv(t, {
  CARONTE_ISOLATION: '1', CARONTE_ISOLATION_BACKEND: 'fake', CARONTE_ISOLATION_WORK: tempDir(t),
  CARONTE_ISOLATION_MODULE: path.join(SRC, 'isolated-delivery.cjs'), CARONTE_ISOLATION_MODULE_SHA256: moduleDigest(SRC),
});
const CASES = { 'pass.test.cjs': PASS, 'fail.test.cjs': FAIL };
const LOCAL = '.claude/settings.local.json';
// Repository con un piano autorizzato e legato a un worker. isolated: il piano lavora su una copia candidata.
function planned(t, names, { files = {}, isolated = false, bound = true, runner = 'node' } = {}) {
  if (!mocked.has(t)) { t.mock.method(effects, 'ensureEffect', () => {}); t.mock.method(effects, 'checkEffect', () => {}); mocked.add(t); }
  const root = gitRepo(t, { 'a.txt': 'a\n', ...CASES, ...files, [LOCAL]: JSON.stringify({ env: { CARONTE_ISOLATION_ALLOW_FAKE: '1' } }) });
  telemetry.initialize(root);
  if (isolated) isolationEnv(t);
  const tests = names.map(name => ({ runner, because: 'prova', ...(typeof name === 'string' ? { file: name } : name) }));
  const plan = delivery.plan(root, {
    profile: PROFILE, files: ['a.txt'], tests, ...(tests.length ? {} : { noTestsReason: 'fixture' }),
    ...(isolated ? { criteria: [{ id: 'C1', description: 'a.txt aggiornato' }] } : {}),
  });
  delivery.authorize(root, plan.id, { session_id: 'sess', tool_use_id: 'tu-1', tool_input: { subagent_type: PROFILE, prompt: 'p' } });
  if (bound) state.bind(stateDir(root), state.readGrant(stateDir(root)), 'worker');
  return { root, id: plan.id, plan };
}
function testEvents(root) {
  const dir = path.join(root, '.git', 'caronte-telemetry');
  const lines = fs.readdirSync(dir).filter(name => name.endsWith('.jsonl')).flatMap(name => fs.readFileSync(path.join(dir, name), 'utf8').trim().split('\n'));
  return lines.map(line => JSON.parse(line)).filter(row => row.type === 'test');
}
const shape = result => [path.basename(result.log), result.exitCode, result.error, Boolean(result.tail)];

for (const isolated of [false, true]) {
  const where = isolated ? 'copia isolata' : 'progetto';
  test(`F08 T07: check, ${where}: esito di ogni test, log numerati, ricevuta ed evento`, t => {
    setEnv(t, { NODE_TEST_CONTEXT: 'child-v8' });
    const { root, id } = planned(t, ['pass.test.cjs', NONE], { isolated });
    const { ok, unchanged, results, isolated: marked } = delivery.check(root, id);
    assert.deepEqual([ok, unchanged, marked], [false, true, isolated || undefined]);
    assert.deepEqual(results.map(shape), [
      ['1.log', 0, undefined, false],
      ['2.log', 0, 'Filtro senza test corrispondenti', true],
    ]);
    assert.equal(results[0].ran, 1);
    results.forEach(result => assert.match(fs.readFileSync(result.log, 'utf8'), /^TAP version 13/));
    const receipt = receiptOf(root, id);
    assert.deepEqual([receipt.ok, receipt.isolated, receipt.simulated], [false, isolated || undefined, isolated || undefined]);
    if (isolated) {
      const { tests } = JSON.parse(fs.readFileSync(receipt.receiptFile, 'utf8'));
      assert.deepEqual(tests.map(({ id: name, status }) => [name, status]), [['pass.test.cjs', 'passed'], ['pass.test.cjs#' + NONE.selector, 'failed']]);
    }
    const [event, ...others] = testEvents(root);
    assert.deepEqual([event.outcome, event.checks, others.length], ['fail', 2, 0]);
    assert.ok(event.duration_ms >= 0 && event.duration_ms < 300000, String(event.duration_ms));
  });

  test(`F08 T07: check, ${where}: tutti passati, poi un fallimento con la coda del log`, t => {
    const good = planned(t, ['pass.test.cjs'], { isolated });
    assert.equal(delivery.check(good.root, good.id).ok, true);
    assert.equal(testEvents(good.root)[0].outcome, 'pass');
    const bad = planned(t, ['fail.test.cjs'], { isolated });
    const { ok, results: [result] } = delivery.check(bad.root, bad.id);
    assert.deepEqual([ok, result.exitCode, result.tail.length], [false, 1, 1200]);
    assert.ok(fs.readFileSync(result.log, 'utf8').endsWith(result.tail));
  });
}

test('F08 T07: check nel progetto con backend simulato lo dichiara nella ricevuta', t => {
  const { root, id } = planned(t, ['pass.test.cjs']);
  isolationEnv(t);
  assert.equal(delivery.check(root, id).results[0].simulated, true);
  assert.equal(receiptOf(root, id).simulated, true);
});

test('F08 T07: un file del piano cambiato durante i test rende il check superato', t => {
  const body = `require('node:test')('scrive', () => require('node:fs').appendFileSync(${JSON.stringify('a.txt')}, 'x'));\n`;
  const { root, id } = planned(t, ['pass.test.cjs'], { files: { 'pass.test.cjs': body } });
  const { ok, unchanged, results } = delivery.check(root, id);
  assert.deepEqual([ok, unchanged, results[0].exitCode], [false, false, 0]);
  assert.equal(testEvents(root)[0].outcome, 'stale');
});

test('F08 T07: il report di Vitest decide se qualche test è girato davvero', t => {
  const VITEST = 'node_modules/vitest/vitest.mjs';
  const body = passed => `import fs from 'node:fs';\nconst out = process.argv[process.argv.indexOf('--outputFile') + 1];\nif (!out.endsWith('1.json')) process.exit(3);\nfs.writeFileSync(out, JSON.stringify({ numPassedTests: ${passed} }));\n`;
  for (const [passed, ok] of [[1, true], [0, false]]) {
    const { root, id } = planned(t, ['pass.test.cjs'], { runner: 'vitest', files: { [VITEST]: body(passed) } });
    const { ok: seen, results } = delivery.check(root, id);
    assert.deepEqual([seen, results[0].exitCode, results[0].ran], [ok, 0, 1]);
  }
});

test('F08 T07: check rifiuta delega assente, di altro piano, senza worker o senza test', t => {
  const refused = ({ root, id }) => assert.throws(() => delivery.check(root, id), { message: 'Nessun test mirato autorizzato per questo piano.' });
  refused(planned(t, ['pass.test.cjs'], { bound: false }));
  refused(planned(t, []));
  const { root, id } = planned(t, ['pass.test.cjs']);
  const other = delivery.plan(root, { profile: PROFILE, files: ['a.txt'], tests: [{ runner: 'node', file: 'pass.test.cjs', because: 'prova' }] });
  refused({ root, id: other.id });
  state.release(stateDir(root), id);
  refused({ root, id });
});

// Revisione e applicazione della consegna isolata (F06 T14, T16, T31).
const candidateFile = ({ plan }, name = 'a.txt') => path.join(plan.candidateDir, name);
const recordFile = ({ root, id }) => path.join(stateDir(root), id, 'test.json');
const edit = (file, change) => fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), ...change }));
// Piano isolato con a.txt modificato nella copia candidata; checked: i test sono già stati eseguiti.
function isolatedPlan(t, names, { checked = true, files } = {}) {
  const work = planned(t, names, { isolated: true, files });
  fs.writeFileSync(candidateFile(work), 'a modificato\n');
  if (checked) delivery.check(work.root, work.id);
  return work;
}
const reviewOf = ({ root, id }) => delivery.review(root, id);
const outcomeOf = ({ checks, freshness, simulated }) => [checks, freshness, simulated];

test('F06 T31: revisione isolata senza check: nessuna prova e nessun legame', t => {
  const result = reviewOf(isolatedPlan(t, ['pass.test.cjs'], { checked: false }));
  assert.deepEqual(outcomeOf(result), ['not-run', 'unverified', false]);
  assert.deepEqual([result.testEvidence, result.binding, result.receipt, result.changed], [[], null, undefined, ['a.txt']]);
});

test('F06 T31: revisione isolata dopo il check: esito, prove di ogni test e legame alla ricevuta', t => {
  const good = isolatedPlan(t, ['pass.test.cjs']);
  const passed = reviewOf(good);
  assert.deepEqual(outcomeOf(passed), ['pass', 'current', true]);
  assert.deepEqual([passed.binding.runId, passed.isolated], [good.id, true]);
  const bad = isolatedPlan(t, ['pass.test.cjs', NONE, 'fail.test.cjs'], { files: { 'fail.test.cjs': PASS + FAIL } });
  const failed = reviewOf(bad);
  assert.deepEqual(outcomeOf(failed), ['fail', 'current', true]);
  const common = { runner: 'node', simulated: true };
  assert.deepEqual(failed.testEvidence.map(({ log, ...rest }) => rest), [
    { ...common, file: 'pass.test.cjs', selector: null, outcome: 'pass', exitCode: 0, error: null },
    { ...common, file: 'pass.test.cjs', selector: NONE.selector, outcome: 'fail', exitCode: 0, error: 'Filtro senza test corrispondenti' },
    { ...common, file: 'fail.test.cjs', selector: null, outcome: 'fail', exitCode: 1, error: null },
  ]);
  assert.deepEqual(failed.testEvidence.map(row => path.basename(row.log)), ['1.log', '2.log', '3.log']);
});

test('F06 T14: candidato cambiato dopo il check, le prove sono superate', t => {
  const work = isolatedPlan(t, ['pass.test.cjs']);
  fs.appendFileSync(candidateFile(work), 'altro\n');
  assert.deepEqual(outcomeOf(reviewOf(work)), ['stale', 'obsolete', true]);
  for (const digest of ['candidateDigest', 'patchDigest']) {
    const one = isolatedPlan(t, ['pass.test.cjs']);
    edit(recordFile(one), { [digest]: 'f'.repeat(64) });
    assert.deepEqual(outcomeOf(reviewOf(one)), ['stale', 'obsolete', true], digest);
  }
});

test('F06 T14: ricevuta assente o alterata, la revisione non è mai superata', t => {
  const missing = isolatedPlan(t, ['pass.test.cjs']);
  fs.rmSync(receiptOf(missing.root, missing.id).receiptFile);
  edit(recordFile(missing), { results: undefined });
  const result = reviewOf(missing);
  assert.deepEqual([...outcomeOf(result), result.binding, result.testEvidence], ['fail', 'current', false, null, []]);
  const forged = isolatedPlan(t, ['pass.test.cjs']);
  edit(receiptOf(forged.root, forged.id).receiptFile, { simulated: 'si' });
  assert.deepEqual(outcomeOf(reviewOf(forged)), ['fail', 'current', false]);
});

test('F06 T14: file fuori dal piano nella copia candidata, revisione respinta con la cartella da ispezionare', t => {
  const work = isolatedPlan(t, ['pass.test.cjs']);
  fs.writeFileSync(candidateFile(work, 'estraneo.txt'), 'x');
  const { reason, ...result } = reviewOf(work);
  assert.match(reason, /estraneo\.txt/);
  assert.deepEqual(result, { isolated: true, patch: null, changed: [], diff: 'rejected', checks: 'not-run', testEvidence: [], suite: 'not-run',
    freshness: 'unverified', nextCheck: 'ispezionare la copia candidata: ' + work.plan.candidateDir, noTestsReason: result.noTestsReason });
});

// Piano isolato già revisionato e report del revisore salvato fuori dalle copie candidate.
function reviewed(t, reviewerId = 'revisore') {
  const work = isolatedPlan(t, ['pass.test.cjs']);
  const { patchDigest, candidateDigest, binding } = reviewOf(work);
  const report = path.join(tempDir(t), 'report.json');
  fs.writeFileSync(report, JSON.stringify({ patchDigest, candidateDigest, verdict: 'APPROVATO', reviewerId, criteria: [{ id: 'C1', outcome: 'APPROVATO' }], ...binding }));
  return { ...work, apply: (...options) => delivery.applyIsolated(work.root, work.id, report, ...options) };
}

test('F06 T16: apply rifiuta la ricevuta simulata se non ammessa, poi applica e toglie la copia candidata', t => {
  const work = reviewed(t);
  const refused = work.apply(true);
  assert.deepEqual([refused.status, refused.category, fs.existsSync(work.plan.candidateDir)], ['BLOCCATO', 'ricevuta-simulata', true]);
  assert.equal(work.apply(false, true).category, 'conferma-mancante');
  assert.equal(work.apply(true, true).status, 'APPLIED');
  assert.equal(fs.readFileSync(path.join(work.root, 'a.txt'), 'utf8'), 'a modificato\n');
  assert.equal(fs.existsSync(work.plan.candidateDir), false);
});

test('F06 T16: apply rifiuta il worker come revisore, un congelamento illeggibile e una ricevuta di altro piano', t => {
  assert.throws(() => reviewed(t, 'worker').apply(true, true), /autoapprovato dal worker/);
  const frozen = reviewed(t);
  edit(path.join(stateDir(frozen.root), frozen.id, 'frozen.json'), { files: 'a.txt' });
  assert.throws(() => frozen.apply(true, true), /Il congelamento tocca file fuori dal piano/);
  const bare = reviewed(t);
  edit(recordFile(bare), { receiptFile: undefined });
  assert.equal(bare.apply(true, true).category, 'ricevuta-non-valida');
  for (const change of [{ runId: 'altro' }, { tests: [{ id: 'altro.test.cjs' }] }]) {
    const other = reviewed(t);
    edit(receiptOf(other.root, other.id).receiptFile, change);
    assert.throws(() => other.apply(true, true), /La ricevuta dei test non corrisponde a questo piano/);
  }
});

test('F08 T07: ogni check ha il suo identificativo e la revisione registra un evento solo se chiude una delega con modifiche', t => {
  const reviews = root => {
    const dir = path.join(root, '.git', 'caronte-telemetry');
    return fs.readdirSync(dir).filter(name => name.endsWith('.jsonl')).flatMap(name => fs.readFileSync(path.join(dir, name), 'utf8').match(/"type":"review"/g) ?? []).length;
  };
  const unchanged = planned(t, ['pass.test.cjs']);
  delivery.review(unchanged.root, unchanged.id);
  assert.equal(reviews(unchanged.root), 0);
  const changed = planned(t, ['pass.test.cjs']);
  fs.writeFileSync(path.join(changed.root, 'a.txt'), 'b\n');
  delivery.review(changed.root, changed.id);
  delivery.review(changed.root, changed.id);
  assert.equal(reviews(changed.root), 1);
  const isolated = planned(t, ['pass.test.cjs'], { isolated: true });
  delivery.check(isolated.root, isolated.id);
  assert.match(path.basename(receiptOf(isolated.root, isolated.id).receiptFile), new RegExp(`^receipt-${isolated.id}-chk-[0-9a-z]+\\.json$`));
});

test('F08 T07: un runner senza controllo dei test corrispondenti decide con il solo codice di uscita', t => {
  const files = { gradlew: '#!/bin/sh\nexit 0\n', 'gradlew.bat': '@exit /b 0\r\n' };
  const { root, id } = planned(t, [{ file: 'gradlew', task: ':test', selector: 'pacchetto.Classe' }], { runner: 'gradle', files });
  fs.chmodSync(path.join(root, 'gradlew'), 0o755);
  const { ok, results: [result] } = delivery.check(root, id);
  assert.deepEqual([ok, result.exitCode, result.error, result.ran], [true, 0, undefined, 1]);
});

test('F08 T07: copia isolata, il log e la coda riportano anche lo standard error del runner', t => {
  const files = { 'node_modules/jest/bin/jest.js': "process.stdout.write('avvio\\n'); process.stderr.write('motivo-del-rosso\\n'); process.exitCode = 1;\n" };
  const { root, id } = planned(t, [{ file: 'pass.test.cjs', selector: 'ok' }], { isolated: true, runner: 'jest', files });
  const [run] = delivery.check(root, id).results;
  assert.equal(run.exitCode, 1);
  assert.equal(fs.readFileSync(run.log, 'utf8'), 'avvio\nmotivo-del-rosso\n');
  assert.equal(run.tail, 'avvio\nmotivo-del-rosso\n');
});
