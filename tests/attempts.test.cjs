'use strict';
// Test del modulo attempts.cjs: stop dopo due correzioni fallite sullo stesso test.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const A = require('../.claude/routing/attempts.cjs');

const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const T = 'tests/a.test.cjs';
const CODE = 'src/a.cjs';
const REASON = 'cambio strategia: nuova ipotesi';
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'attempts-'));
const ev = (o = {}) => ({ runner: 'node', file: T, selector: null, outcome: 'fail', exitCode: 1, error: null, ...o });

// Scrive plan.json e review.json di un piano con mtime fissato (secondi).
function put(dir, n, o = {}) {
  const d = path.join(dir, uid(n));
  fs.mkdirSync(d, { recursive: true });
  const plan = { id: uid(n), files: o.files || [CODE, T], tests: [{ runner: 'node', file: T }] };
  const review = {
    changed: o.changed || [CODE], diff: o.diff || 'present', checks: o.checks || 'fail',
    testEvidence: 'ev' in o ? o.ev : [ev()],
  };
  fs.writeFileSync(path.join(d, 'plan.json'), JSON.stringify(plan));
  fs.writeFileSync(path.join(d, 'review.json'), JSON.stringify(review));
  const at = o.at ?? n;
  fs.utimesSync(path.join(d, 'review.json'), at, at);
}
const fail = (dir, n, o) => put(dir, n, o);
const pass = (dir, n, o) => put(dir, n, { checks: 'pass', ev: [ev({ outcome: 'pass', exitCode: 0 })], ...o });
const probe = (dir, n, o) => pass(dir, n, { files: [T], changed: [T], ...o });
const cur = (o = {}) => ({ id: uid(99), files: [CODE, T], tests: [{ runner: 'node', file: T }], ...o });
const run = (dir, plan, premise, deps) => A.guard('/x', plan, premise, { dir, ...deps });
const BLOCK = (ids, n = ids.length) => `Stop correzioni: il test ${T} (node) è fallito in ${n} correzioni consecutive (${ids.map(uid).join(', ')}) senza un pass in mezzo. Prima di un'altra correzione esegui una prova che dia esiti diversi se la premessa è falsa: un piano di soli test, senza file di codice, chiuso con delivery review. Poi aggiungi in INPUT PREMESSA: confermata|falsa <REVIEW_ID della prova> <strategia distinta o nuova ipotesi, almeno 20 caratteri>. ESCALATION non sblocca questo stop.`;
const SYNTAX = 'PREMESSA non valida: usa PREMESSA: confermata|falsa|incerta <REVIEW_ID della prova> <motivo di almeno 20 caratteri>.';
const prem = (n, v = 'falsa', r = REASON) => `${v} ${uid(n)} ${r}`;
const twoFails = (dir) => { fail(dir, 1); fail(dir, 2); };
const denies = (dir, msg, plan = cur(), premise) => assert.throws(() => run(dir, plan, premise), { message: msg });

test('costanti ed export', () => {
  assert.equal(A.WINDOW, 40);
  assert.equal(A.MIN_REASON, 20);
  assert.ok(A.ID.test(uid(1)) && !A.ID.test('active.json'));
});

test('1 due fail reali: messaggio di blocco esatto', () => {
  const d = tmp(); twoFails(d);
  denies(d, BLOCK([1, 2]));
});

test('2 un solo fail: ammesso', () => {
  const d = tmp(); fail(d, 1);
  assert.equal(run(d, cur()), undefined);
});

test('3 fail, pass, fail: ammesso; pass con codice dopo lo stesso', () => {
  const d = tmp(); fail(d, 1); pass(d, 2); fail(d, 3);
  assert.equal(run(d, cur()), undefined);
});

test('4 selettore diverso: negato', () => {
  const d = tmp(); fail(d, 1, { ev: [ev({ selector: 'x' })] }); fail(d, 2);
  denies(d, BLOCK([1, 2]), cur({ tests: [{ runner: 'node', file: T, selector: 'y' }] }));
});

test('5 test assente ma codice in comune: negato; 6 piano estraneo: ammesso', () => {
  const d = tmp(); twoFails(d);
  const other = { runner: 'node', file: 'tests/b.test.cjs' };
  denies(d, BLOCK([1, 2]), cur({ tests: [other], files: [CODE, other.file] }));
  const free = cur({ files: ['src/z.cjs', other.file], tests: [other] });
  assert.equal(run(d, free), undefined);
});

test('7 errori di avvio e exitCode null non contano', () => {
  for (const e of [ev({ error: 'ETIMEDOUT' }), ev({ error: 'Filtro senza test corrispondenti' }), ev({ exitCode: null })]) {
    const d = tmp(); fail(d, 1, { ev: [e] }); fail(d, 2, { ev: [e] });
    assert.equal(run(d, cur()), undefined);
  }
});

test('8 stale, not-run, diff vuoto, rejected e simulated non contano', () => {
  const variants = [
    { ev: [ev({ outcome: 'stale' })] }, { ev: [ev({ outcome: 'not-run' })] },
    { ev: [ev({ outcome: 'not-applicable' })] }, { diff: 'empty' },
    { checks: 'rejected', ev: undefined }, { ev: [ev({ simulated: true })] }, { checks: 'pass' },
  ];
  for (const v of variants) {
    const d = tmp(); fail(d, 1, v); fail(d, 2, v);
    if ('ev' in v && v.ev === undefined) { for (const n of [1, 2]) fs.writeFileSync(path.join(d, uid(n), 'review.json'), '{"checks":"rejected"}'); }
    assert.equal(run(d, cur()), undefined, JSON.stringify(v));
  }
});

test('9 TDD: piani di soli test rossi poi codice ammesso; un piano di soli test non azzera', () => {
  const d = tmp();
  fail(d, 1, { files: [T], changed: [T] }); fail(d, 2, { files: [T], changed: [T] });
  assert.equal(run(d, cur()), undefined);
  const e = tmp(); fail(e, 1); probe(e, 2); fail(e, 3);
  denies(e, BLOCK([1, 3]));
});

test('10 ordine: conta l\'mtime, a parità l\'id', () => {
  const a = tmp(); pass(a, 1, { at: 30 }); fail(a, 2, { at: 10 }); fail(a, 3, { at: 20 });
  assert.equal(run(a, cur()), undefined);
  const b = tmp(); pass(b, 1, { at: 5 }); fail(b, 2, { at: 5 }); fail(b, 3, { at: 5 });
  denies(b, BLOCK([2, 3]));
  const c = tmp(); fail(c, 1, { at: 5 }); fail(c, 2, { at: 5 }); pass(c, 3, { at: 5 });
  assert.equal(run(c, cur()), undefined);
});

test('11 PREMESSA: ogni errore ha il suo messaggio, le prove valide sbloccano', () => {
  const d = tmp(); twoFails(d);
  denies(d, BLOCK([1, 2]), cur(), undefined);
  denies(d, SYNTAX, cur(), 'boh');
  denies(d, SYNTAX, cur(), prem(3, 'falsa', 'x'.repeat(19)));
  denies(d, `PREMESSA incerta: lo stop resta. Riporta all'utente la domanda aperta e la prova ${uid(3)}; per proseguire serve una prova che confermi o smentisca la premessa.`, cur(), prem(3, 'incerta'));
  denies(d, `Prova ${uid(7)} non valida: piano o revisione assenti o illeggibili.`, cur(), prem(7));
  const bad = (n, msg, o) => { probe(d, n, { at: 10, ...o }); denies(d, `Prova ${uid(n)} non valida: ${msg}.`, cur(), prem(n)); };
  bad(3, 'modifica file di codice: una prova contiene solo test', { files: [T, 'src/b.cjs'] });
  bad(4, 'diff vuoto', { diff: 'empty' });
  bad(5, 'test non eseguiti, obsoleti o con errore di avvio', { ev: [ev({ outcome: 'pass', exitCode: 0, error: 'boom' })] });
  bad(6, 'test non eseguiti, obsoleti o con errore di avvio', { ev: [] });
  bad(8, 'test non eseguiti, obsoleti o con errore di avvio', { checks: 'stale' });
  bad(9, 'test non eseguiti, obsoleti o con errore di avvio', { ev: [ev({ exitCode: null })] });
  bad(10, `precede l'ultima correzione fallita (${uid(2)})`, { at: 1 });
  probe(d, 11, { at: 11 }); assert.equal(run(d, cur(), prem(11)), undefined);
  probe(d, 12, { at: 12, checks: 'fail', ev: [ev()] }); assert.equal(run(d, cur(), prem(12, 'confermata')), undefined);
  assert.equal(run(d, cur(), prem(11, 'falsa', 'x'.repeat(20))), undefined);
});

test('12 terzo fail dopo lo sblocco: negato con la stessa prova', () => {
  const d = tmp(); twoFails(d); probe(d, 3);
  assert.equal(run(d, cur(), prem(3)), undefined);
  fail(d, 4);
  denies(d, `Prova ${uid(3)} non valida: precede l'ultima correzione fallita (${uid(4)}).`, cur(), prem(3));
});

test('13 file illeggibili o estranei ignorati in silenzio', () => {
  const d = tmp(); twoFails(d);
  fail(d, 3); fs.writeFileSync(path.join(d, uid(3), 'review.json'), '{"changed":');
  fail(d, 4); fs.rmSync(path.join(d, uid(4), 'plan.json'));
  fs.mkdirSync(path.join(d, 'non-uuid')); fs.writeFileSync(path.join(d, 'active.json'), '{}');
  fs.mkdirSync(path.join(d, uid(5)));
  assert.deepEqual(A.readReviewed(d).map((h) => h.id), [uid(1), uid(2)]);
  assert.equal(A.readReviewed(path.join(d, 'manca')).length, 0);
  denies(d, BLOCK([1, 2]));
});

test('14 finestra: 41 piani escludono il più vecchio, 40 lo includono', () => {
  const mk = (extra) => {
    const d = tmp(); fail(d, 1);
    for (let n = 2; n <= 40 + extra; n++) put(d, n, n === 2 ? {} : { files: ['src/z.cjs'], changed: ['src/z.cjs'], ev: [] });
    return d;
  };
  assert.equal(run(mk(1), cur()), undefined);
  assert.equal(A.readReviewed(mk(1)).length, 40);
  denies(mk(0), BLOCK([1, 2]));
});

test('15 testKey su win32 e linux', () => {
  assert.equal(A.testKey('node', 'Tests/A.cjs', 'win32'), 'node\0tests/a.cjs');
  assert.equal(A.testKey('node', 'Tests/A.cjs', 'linux'), 'node\0Tests/A.cjs');
  assert.equal(A.testKey('node', 'Tests/A.cjs'), A.testKey('node', 'Tests/A.cjs', process.platform));
});

test('16 plan null o Git assente: undefined; stateDir su repository Git vero', () => {
  assert.equal(run(tmp(), null), undefined);
  const d = tmp();
  assert.equal(A.stateDir(d), null);
  assert.equal(A.guard(d, cur(), undefined), undefined);
  execFileSync('git', ['init', '-q'], { cwd: d });
  const want = path.join(fs.realpathSync.native(d), '.git', 'claude-routing-work').replace(/\\/g, '/');
  assert.equal(A.stateDir(d).replace(/\\/g, '/'), want);
});

test('17 il piano corrente è escluso dalla storia', () => {
  const d = tmp(); fail(d, 1); fail(d, 99);
  assert.equal(run(d, cur()), undefined);
});

test('18 due selettori falliti nello stesso piano contano uno', () => {
  const d = tmp(); fail(d, 1, { ev: [ev({ selector: 'a' }), ev({ selector: 'b' })] });
  assert.equal(run(d, cur()), undefined);
  const m = tmp(); fail(m, 1, { ev: [ev({ selector: 'a' }), ev({ outcome: 'pass', exitCode: 0, selector: 'b' })] }); fail(m, 2);
  denies(m, BLOCK([1, 2]));
  const p = tmp(); fail(p, 1); fail(p, 2, { ev: [ev({ outcome: 'pass', exitCode: 0, selector: 'b' })] });
  assert.equal(run(p, cur()), undefined);
});

test('codeFiles, realFailure e blocking: casi limite', () => {
  assert.deepEqual(A.codeFiles({ files: [CODE, T], tests: [{ file: T }] }), [CODE]);
  assert.deepEqual(A.codeFiles({ files: [T], tests: [{ file: T }] }), []);
  assert.ok(A.realFailure(ev()));
  for (const o of [{ simulated: true }, { outcome: 'pass' }, { error: 'x' }, { exitCode: 0 }, { exitCode: null }, { exitCode: '1' }]) assert.ok(!A.realFailure(ev(o)));
  assert.deepEqual(A.blocking(new Map(), { files: [T], tests: [{ file: T }] }), []);
  const one = new Map([['k', { count: 1, code: new Set([CODE]) }]]);
  assert.deepEqual(A.blocking(one, cur()), []);
  assert.throws(() => A.parsePremise('falsa x'), { message: SYNTAX });
  assert.deepEqual(A.parsePremise(prem(1, 'falsa', 'x'.repeat(20))), { verdict: 'falsa', probe: uid(1), reason: 'x'.repeat(20) });
});

test('cmp via probeError: at e id, anche con mtime inversi rispetto agli id', () => {
  const blk = (at, id) => [{ lastAt: at, lastId: uid(id) }];
  const entry = (at, id) => ({ id: uid(id), at, plan: { files: [T], tests: [{ file: T }] }, review: { diff: 'present', checks: 'pass', testEvidence: [ev({ outcome: 'pass', exitCode: 0 })] } });
  const late = (m) => `precede l'ultima correzione fallita (${uid(m)})`;
  assert.equal(A.probeError(entry(5, 1), blk(5, 2)), late(2));
  assert.equal(A.probeError(entry(5, 2), blk(5, 2)), late(2));
  assert.equal(A.probeError(entry(5, 3), blk(5, 2)), null);
  assert.equal(A.probeError(entry(7, 1), blk(5, 2)), null);
  assert.equal(A.probeError(entry(4, 3), blk(5, 2)), late(2));
  const d = tmp(); fail(d, 1, { at: 30 }); fail(d, 2, { at: 20 }); fail(d, 3, { at: 10 });
  assert.deepEqual(A.readReviewed(d).map((h) => h.id), [uid(3), uid(2), uid(1)]);
});

test('review.json con null o numero: piano ignorato', () => {
  for (const raw of ['null', '5']) {
    const d = tmp(); fail(d, 1); fs.writeFileSync(path.join(d, uid(1), 'review.json'), raw);
    assert.deepEqual(A.readReviewed(d), []);
  }
});

const LKEY = `lint:${CODE}:no-unused-vars`;
const LINT_FULL = Object.fromEntries(['analyzer', 'tool', 'rulesSha256', 'command', 'exit', 'base', 'files', 'new', 'old', 'excepted', 'log', 'logSha256'].map((k) => [k, k === 'files' ? [CODE] : 'x']));
const LBLOCK = (ids) => `Stop correzioni: il problema di lint ${LKEY} è rimasto in ${ids.length} correzioni consecutive (${ids.map(uid).join(', ')}) senza una lint completa che lo escluda in mezzo.`;

// Scrive quality/output di un piano: chiavi di lint fallite e/o campo lint di quality.json.
function lintOut(dir, n, { keys, lint } = {}) {
  const out = path.join(dir, uid(n), 'quality', 'output');
  fs.mkdirSync(out, { recursive: true });
  if (keys) fs.writeFileSync(path.join(out, 'lint-failed.json'), JSON.stringify({ version: 1, keys, logSha256: 'a'.repeat(64) }));
  if (lint) fs.writeFileSync(path.join(out, 'quality.json'), JSON.stringify({ version: 2, lint }));
}

test('37 la stessa chiave di lint in due piani blocca; una sola no', () => {
  const d = tmp(); pass(d, 1); lintOut(d, 1, { keys: [LKEY] });
  assert.equal(run(d, cur()), undefined);
  pass(d, 2); lintOut(d, 2, { keys: [LKEY] });
  assert.throws(() => run(d, cur()), (e) => e.message.startsWith(LBLOCK([1, 2])) && e.message.includes('PREMESSA'));
  assert.equal(run(d, cur({ files: ['src/z.cjs', T] })), undefined);
});

test('38 la lint completa senza la chiave azzera; incompleta o senza files no', () => {
  const d = tmp(); pass(d, 1); lintOut(d, 1, { keys: [LKEY] }); pass(d, 2); lintOut(d, 2, { keys: [LKEY] });
  pass(d, 3); lintOut(d, 3, { lint: { analyzer: 'eslint' } });
  assert.throws(() => run(d, cur()), (e) => e.message.startsWith(LBLOCK([1, 2])));
  pass(d, 4); lintOut(d, 4, { lint: { ...LINT_FULL, files: undefined } });
  assert.throws(() => run(d, cur()), (e) => e.message.startsWith(LBLOCK([1, 2])));
  pass(d, 5); lintOut(d, 5, { lint: LINT_FULL });
  assert.equal(run(d, cur()), undefined);
});

test('lint: piano senza codice modificato non conta e lint completa con la chiave non azzera', () => {
  const d = tmp(); pass(d, 1); lintOut(d, 1, { keys: [LKEY] });
  probe(d, 2); lintOut(d, 2, { keys: [LKEY] });
  assert.equal(run(d, cur()), undefined);
  pass(d, 3); lintOut(d, 3, { keys: [LKEY], lint: LINT_FULL });
  assert.throws(() => run(d, cur()), (e) => e.message.startsWith(LBLOCK([1, 3])));
  assert.equal(A.chains(A.readReviewed(d)).size, 1);
});

test('lint: la chiave usa il percorso esatto del file di lint', () => {
  const d = tmp();
  const K = 'lint:src/x.cjs:regola';
  const T2 = 'tests/b.test.cjs';
  // due piani con la chiave, codice modificato src/altro.cjs e nessun fallimento di test
  fail(d, 1, { files: ['src/altro.cjs', T], changed: ['src/altro.cjs'], ev: [] }); lintOut(d, 1, { keys: [K] });
  fail(d, 2, { files: ['src/altro.cjs', T], changed: ['src/altro.cjs'], ev: [] }); lintOut(d, 2, { keys: [K] });
  // piano con test diversi che tocca src/x.cjs: fermato
  const same = cur({ files: ['src/x.cjs', T2], tests: [{ runner: 'node', file: T2 }] });
  assert.throws(() => run(d, same), (e) => e.message.startsWith(`Stop correzioni: il problema di lint ${K} è rimasto in 2 correzioni consecutive`));
  // piano con test diversi che tocca solo src/terzo.cjs: ammesso
  assert.equal(run(d, cur({ files: ['src/terzo.cjs', T2], tests: [{ runner: 'node', file: T2 }] })), undefined);
});

const PYCODE = 'src/a.py';
const PKEY = `lint:${PYCODE}:F401`;
const FIELDS = ['analyzer', 'tool', 'rulesSha256', 'command', 'exit', 'base', 'files', 'new', 'old', 'excepted', 'log', 'logSha256'];
const PY_FULL = Object.fromEntries(FIELDS.map((k) => [k, k === 'files' ? [PYCODE] : 'x']));
const pyPlan = () => cur({ files: [PYCODE, CODE, T] });
const both = (n) => ({ files: [PYCODE, CODE, T], changed: [PYCODE, CODE], ...n });

// Scrive quality.json con chiavi lint e lintPython indipendenti.
function qualityOut(dir, n, q) {
  const out = path.join(dir, uid(n), 'quality', 'output');
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'quality.json'), JSON.stringify({ version: 2, ...q }));
}

test('lintPython: una lint ESLint completa non azzera la catena di un .py', () => {
  const d = tmp();
  pass(d, 1, both()); lintOut(d, 1, { keys: [PKEY] });
  pass(d, 2, both()); lintOut(d, 2, { keys: [PKEY] });
  pass(d, 3, both()); qualityOut(d, 3, { lint: LINT_FULL });
  assert.throws(() => run(d, pyPlan()), (e) => e.message.includes(`il problema di lint ${PKEY} è rimasto in 2 correzioni`));
  const h = A.readReviewed(d).find((x) => x.id === uid(3));
  assert.equal(h.lintDone, true);
  assert.equal(h.lintPythonDone, false);
});

test('lintPython: una lint Ruff completa azzera solo le catene .py', () => {
  const d = tmp();
  pass(d, 1, both()); lintOut(d, 1, { keys: [PKEY, LKEY] });
  pass(d, 2, both()); lintOut(d, 2, { keys: [PKEY, LKEY] });
  pass(d, 3, both()); qualityOut(d, 3, { lintPython: PY_FULL });
  const chains = A.chains(A.readReviewed(d));
  assert.deepEqual([...chains.values()].map((c) => c.file), [LKEY]);
  assert.throws(() => run(d, pyPlan()), (e) => e.message.includes(`il problema di lint ${LKEY} è rimasto in 2 correzioni`));
  assert.equal(run(d, cur({ files: ['src/z.cjs', T] })), undefined);
});

test('lintPython: lintPython incompleta non azzera e la completa senza files no', () => {
  const d = tmp();
  pass(d, 1, both()); lintOut(d, 1, { keys: [PKEY] });
  pass(d, 2, both()); lintOut(d, 2, { keys: [PKEY] });
  pass(d, 3, both()); qualityOut(d, 3, { lintPython: { analyzer: 'ruff' } });
  pass(d, 4, both()); qualityOut(d, 4, { lintPython: { ...PY_FULL, files: undefined } });
  assert.equal(A.chains(A.readReviewed(d)).size, 1);
  pass(d, 5, both()); qualityOut(d, 5, { lintPython: PY_FULL });
  assert.equal(A.chains(A.readReviewed(d)).size, 0);
});
