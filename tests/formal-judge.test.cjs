'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { parseStats, judgeTlc, parseVerdict, judgeZ3, tlcArgs, z3Args } = require('../formal/lib/judge.cjs');
const { runPool, defaultLimit } = require('../formal/lib/pool.cjs');

const OK = 'No error has been found\n10 states generated, 5 distinct states found, 0 states left on queue.';
const reg = { id: 'NONE', exit: 0, marker: 'No error has been found' };
const mut = { id: 'SPLIT', exit: 12, marker: 'Invariant UniqueOwner is violated' };

test('parseStats: ultima corrispondenza, virgole e CRLF', () => {
  const out = '1 states generated, 1 distinct states found, 1 states left on queue\r\n' +
    '1,234 states generated, 5,678 distinct states found, 0 states left on queue\r\n';
  assert.deepStrictEqual(parseStats(out), { generated: 1234, distinct: 5678, remaining: 0 });
});

test('parseStats: assenti o non stringa danno null', () => {
  assert.strictEqual(parseStats('niente'), null);
  assert.strictEqual(parseStats(undefined), null);
});

test('judgeTlc: caso regge ok', () => {
  assert.deepStrictEqual(judgeTlc(reg, { code: 0, out: OK }), { ok: true, reason: null });
});

test('judgeTlc: timeout ha la precedenza', () => {
  assert.deepStrictEqual(judgeTlc(reg, { timedOut: true, out: OK, code: 0 }), { ok: false, reason: 'timeout' });
});

test('judgeTlc: avvio fallito, anche senza code', () => {
  const r = judgeTlc(reg, { error: new Error('ENOENT'), out: '' });
  assert.deepStrictEqual(r, { ok: false, reason: 'avvio fallito: ENOENT' });
});

test('judgeTlc: output vuoto', () => {
  assert.strictEqual(judgeTlc(reg, { code: 0, out: '' }).reason, 'output vuoto');
});

test('judgeTlc: exit diverso', () => {
  assert.strictEqual(judgeTlc(reg, { code: 12, out: OK }).reason, 'exit 12 atteso 0');
});

test('judgeTlc: marcatore assente', () => {
  assert.strictEqual(judgeTlc(reg, { code: 0, out: 'altro' }).reason, 'marcatore assente');
});

test('judgeTlc: statistiche assenti con exit 0', () => {
  assert.strictEqual(judgeTlc(reg, { code: 0, out: 'No error has been found' }).reason, 'statistiche assenti');
});

test('judgeTlc: coda non vuota', () => {
  const out = 'No error has been found\n3 states generated, 2 distinct states found, 4 states left on queue';
  assert.strictEqual(judgeTlc(reg, { code: 0, out }).reason, 'coda non vuota: 4');
});

test('judgeTlc: mutanti exit 12 e 13 senza statistiche sono ok', () => {
  assert.deepStrictEqual(judgeTlc(mut, { code: 12, out: 'Invariant UniqueOwner is violated' }), { ok: true, reason: null });
  const m13 = { id: 'X', exit: 13, marker: 'Temporal properties were violated' };
  assert.strictEqual(judgeTlc(m13, { code: 13, out: 'Temporal properties were violated' }).ok, true);
});

test('parseVerdict: BOM, righe vuote iniziali, spazi, CRLF', () => {
  assert.strictEqual(parseVerdict('\uFEFF\r\n\n  unsat \r\n(model)'), 'unsat');
  assert.strictEqual(parseVerdict('   \n'), '');
  assert.strictEqual(parseVerdict(undefined), '');
});

test('judgeZ3: ok, exit code ignorato', () => {
  assert.deepStrictEqual(judgeZ3({ expected: 'unsat' }, { code: 1, out: 'unsat\n' }), { ok: true, reason: null });
});

test('judgeZ3: unknown, vuoto, timeout, errore mai ok', () => {
  assert.strictEqual(judgeZ3({ expected: 'unsat' }, { out: 'unknown' }).ok, false);
  assert.strictEqual(judgeZ3({ expected: 'unsat' }, { out: '' }).reason, 'verdetto vuoto atteso unsat');
  assert.strictEqual(judgeZ3({ expected: 'unsat' }, { timedOut: true, out: 'unsat' }).reason, 'timeout');
  assert.strictEqual(judgeZ3({ expected: 'sat' }, { error: new Error('boom'), out: 'sat' }).reason, 'avvio fallito: boom');
  assert.strictEqual(judgeZ3({ expected: 'sat' }, { out: 'unsat' }).reason, 'verdetto unsat atteso sat');
});

test('tlcArgs e z3Args esatti', () => {
  assert.deepStrictEqual(tlcArgs('t.jar', { id: 'A', module: 'M.tla' }, '/tmp/m'),
    ['-XX:+UseParallelGC', '-cp', 't.jar', 'tlc2.TLC', '-workers', '1', '-config', 'A.cfg', '-metadir', '/tmp/m', 'M.tla']);
  assert.deepStrictEqual(z3Args(30), ['-smt2', '-in', '-T:30']);
});

test('runPool: ordine dei risultati e concorrenza esatta 2', async () => {
  let cur = 0;
  let max = 0;
  const delays = [20, 1, 10, 1, 5];
  const tasks = delays.map((d, i) => async () => {
    cur++; max = Math.max(max, cur);
    await new Promise((r) => setTimeout(r, d));
    cur--;
    return i;
  });
  assert.deepStrictEqual(await runPool(tasks, 2), [0, 1, 2, 3, 4]);
  assert.strictEqual(max, 2);
});

test('runPool: limite 1 e lista vuota', async () => {
  let cur = 0;
  let max = 0;
  const t = () => async () => { cur++; max = Math.max(max, cur); await null; cur--; return 'x'; };
  assert.deepStrictEqual(await runPool([t(), t(), t()], 1), ['x', 'x', 'x']);
  assert.strictEqual(max, 1);
  assert.deepStrictEqual(await runPool([], 3), []);
});

test('runPool: limite zero si porta a 1', async () => {
  assert.deepStrictEqual(await runPool([async () => 7], 0), [7]);
});

test('defaultLimit: 8 CPU, 1 CPU, 4 CPU senza availableParallelism', () => {
  assert.strictEqual(defaultLimit({ availableParallelism: () => 8 }), 7);
  assert.strictEqual(defaultLimit({ availableParallelism: () => 1 }), 1);
  assert.strictEqual(defaultLimit({ cpus: () => [1, 2, 3, 4] }), 3);
});
