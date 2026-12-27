'use strict';
// Unitari di lint-receipt.cjs: ogni funzione esportata, con l'elenco esatto dei motivi.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');

const lr = require('../.claude/routing/lint-receipt.cjs');

const sha = (d) => crypto.createHash('sha256').update(d).digest('hex');
const { put, tmpDir } = require('./helpers/lint-fixture.cjs');

const tmp = () => tmpDir('lr-');

const readOpt = (p) => {
  try {
    return fs.readFileSync(p);
  } catch {
    return null;
  }
};
const logReason = (label, buf, expected) => (buf !== null && sha(buf) === expected ? [] : ['log alterato']);
const deps = (extra = {}) => ({ logReason, readOpt, expected: { tool: 'eslint@9', rulesSha256: 'r1', since: '2020-01-01' }, ...extra });

const EXC = '.caronte/lint/eslint-exceptions.json';
const ok = { version: 2 };
const rev = { lintRequired: true };

test('needsLint', () => {
  const q = (v) => ({ quality: { version: v }, review: rev, outputs: ['src/a.cjs'] });
  assert.equal(lr.needsLint(q(2)), true);
  assert.equal(lr.needsLint(q(1)), false);
  assert.equal(lr.needsLint({ ...q(2), review: {} }), false);
  assert.equal(lr.needsLint({ ...q(2), review: { lintRequired: 'true' } }), false);
  assert.equal(lr.needsLint({ ...q(2), review: null }), false);
  assert.equal(lr.needsLint({ ...q(2), review: [] }), false);
  assert.equal(lr.needsLint({ ...q(2), outputs: ['README.md'] }), false);
  assert.equal(lr.needsLint({ ...q(2), outputs: [] }), false);
  for (const o of ['a.ts', 'a.mjs', 'a.TSX', 'a.jsx', 'src\\a.cjs']) assert.equal(lr.needsLint({ ...q(2), outputs: [o] }), true, o);
});

test('missingReasons', () => {
  const ctx = { quality: ok, review: rev, outputs: ['a.cjs'] };
  assert.deepEqual(lr.missingReasons(ctx), ['lint mancante: rigenera la ricevuta']);
  assert.deepEqual(lr.missingReasons({ ...ctx, quality: { version: 1 } }), []);
  assert.deepEqual(lr.missingReasons({ ...ctx, review: {} }), []);
  assert.deepEqual(lr.missingReasons({ ...ctx, outputs: ['a.md'] }), []);
  assert.deepEqual(lr.missingReasons({ ...ctx, review: null }), []);
});

test('lintReasons: chiave assente, non oggetto, skipped', () => {
  const ctx = (lint, o = {}) => ({ root: '/', quality: { version: 2, lint }, review: rev, outputs: ['a.cjs'], ...o });
  assert.deepEqual(lr.lintReasons(ctx(undefined), deps()), ['lint mancante: rigenera la ricevuta']);
  assert.deepEqual(lr.lintReasons(ctx(undefined, { review: {} }), deps()), []);
  assert.deepEqual(lr.lintReasons(ctx(undefined, { quality: { version: 1 } }), deps()), []);
  assert.deepEqual(lr.lintReasons(ctx(undefined, { outputs: ['a.md'] }), deps()), []);
  assert.deepEqual(lr.lintReasons(ctx(undefined, { review: null }), deps()), []);
  for (const bad of ['x', null, []]) assert.deepEqual(lr.lintReasons(ctx(bad), deps()), ['lint non valido: deve essere un oggetto']);
  assert.deepEqual(lr.lintReasons(ctx({ skipped: 'nessun file JS/TS' }, { outputs: ['a.md'] }), deps()), []);
  assert.deepEqual(lr.lintReasons(ctx({}), deps()), [lr.shapeReasons({})[0]]);
});

test('skippedReasons', () => {
  assert.deepEqual(lr.skippedReasons({ skipped: 'strumento mancante' }, ['a.cjs']), ['lint non eseguito: strumento mancante; esegui node tools/static-analysis/lint-tools.cjs install']);
  assert.deepEqual(lr.skippedReasons({ skipped: 'strumento mancante' }, []), ['lint non eseguito: strumento mancante; esegui node tools/static-analysis/lint-tools.cjs install']);
  assert.deepEqual(lr.skippedReasons({ skipped: 'boh' }, []), ['lint.skipped non valido: boh']);
  assert.deepEqual(lr.skippedReasons({ skipped: 'nessun file JS/TS' }, ['a.md']), []);
  assert.deepEqual(lr.skippedReasons({ skipped: 'nessun file JS/TS' }, []), []);
  assert.deepEqual(lr.skippedReasons({ skipped: 'nessun file JS/TS' }, ['a.cjs']), ['lint saltato ma il piano contiene file JS/TS: rigenera la ricevuta']);
  assert.deepEqual(lr.skippedReasons({ skipped: 'nessun file JS/TS' }, ['src\\a.ts']), ['lint saltato ma il piano contiene file JS/TS: rigenera la ricevuta']);
});

test('shapeReasons', () => {
  const full = () => ({ analyzer: 'eslint', tool: 't', rulesSha256: 'r', command: 'c', exit: 0, base: 'b', files: [], new: [], old: [], excepted: [], log: 'l', logSha256: 's' });
  const SHAPE = 'lint non valido: servono analyzer, tool, rulesSha256, command, exit, base, files, new, old, excepted, log, logSha256';
  assert.deepEqual(lr.shapeReasons(full()), []);
  for (const k of ['files', 'new', 'old', 'excepted']) {
    const without = full();
    delete without[k];
    assert.deepEqual(lr.shapeReasons(without), [SHAPE], `${k} assente`);
    assert.deepEqual(lr.shapeReasons({ ...full(), [k]: {} }), [SHAPE], `${k} oggetto`);
  }
  for (const k of ['analyzer', 'tool', 'rulesSha256', 'command', 'base', 'log', 'logSha256']) {
    const without = full();
    delete without[k];
    assert.deepEqual(lr.shapeReasons(without), [SHAPE], `${k} assente`);
    assert.deepEqual(lr.shapeReasons({ ...full(), [k]: 5 }), [SHAPE], `${k} numero`);
  }
  for (const bad of [undefined, '0', 1.5, null]) assert.deepEqual(lr.shapeReasons({ ...full(), exit: bad }), [SHAPE], `exit ${bad}`);
  assert.deepEqual(lr.shapeReasons({ ...full(), exit: 2 }), []);
});

test('expectedOf', () => {
  const given = { tool: 'x', rulesSha256: 'y', since: 'z' };
  assert.equal(lr.expectedOf({ expected: given }), given);
  const real = lr.expectedOf();
  assert.match(real.tool, /^eslint@/);
  assert.match(real.rulesSha256, /^[0-9a-f]{64}$/);
  assert.equal(typeof real.since, 'string');
  assert.ok(real.since.length > 0);
  assert.equal(lr.expectedOf({}), real);
  assert.equal(lr.expectedOf(), real);
});

test('rulesReasons', () => {
  const lint = { tool: 'eslint@9', rulesSha256: 'r1' };
  const run = (l, r, expected) => lr.rulesReasons(l, r, { expected });
  const exp = { tool: 'eslint@9', rulesSha256: 'r1', since: '2024-01-01' };
  const after = { reviewedAt: '2024-06-01' };
  assert.deepEqual(run(lint, after, { missing: true }), ['lint: tools/static-analysis assente: aggiorna il kit Caronte']);
  assert.deepEqual(run(lint, after, exp), []);
  const diff = ['lint: regole o versione diverse da quelle attese: rigenera la ricevuta'];
  assert.deepEqual(run({ ...lint, tool: 'eslint@8' }, after, exp), diff);
  assert.deepEqual(run({ ...lint, rulesSha256: 'r2' }, after, exp), diff);
  assert.deepEqual(run({ tool: 'eslint@8', rulesSha256: 'r2' }, after, exp), diff);
  assert.deepEqual(run({ tool: 'x', rulesSha256: 'y' }, { reviewedAt: '2023-12-31' }, exp), []);
  assert.deepEqual(run({ tool: 'x', rulesSha256: 'y' }, {}, exp), diff);
  assert.deepEqual(run(lint, { reviewedAt: '2024-01-01' }, exp), []);
  assert.deepEqual(run({ tool: 'x', rulesSha256: 'y' }, { reviewedAt: '2024-01-01' }, exp), diff);
});

const LOGDATA = () => ({ analyzer: 'eslint', tool: 'eslint@9', rulesSha256: 'r1', base: 'b', files: ['x.js'], new: [], old: [], fixed: [], excepted: [], texts: {} });
const LINTOF = (text, over = {}) => {
  const { texts, fixed, ...rest } = JSON.parse(text);
  return { ...rest, log: 'out/lint.log', logSha256: sha(text), ...over };
};

test('logReasons', () => {
  const root = tmp();
  const ctx = { root };
  const DIFF = ['lint: log diverso dalla ricevuta: rigenera la ricevuta'];
  const text = JSON.stringify(LOGDATA());
  put(root, 'out/lint.log', text);
  const lint = LINTOF(text);
  assert.deepEqual(lr.logReasons(ctx, lint, deps()), { reasons: [], data: LOGDATA() });
  assert.deepEqual(lr.logReasons(ctx, { ...lint, log: 'out/assente.log' }, deps()), { reasons: ['log alterato'], data: null });
  assert.deepEqual(lr.logReasons(ctx, { ...lint, logSha256: 'zz' }, deps()), { reasons: ['log alterato'], data: null });
  for (const raw of ['{rotto', '[1]', '"s"', 'null']) {
    put(root, 'out/b.log', raw);
    assert.deepEqual(lr.logReasons(ctx, { ...lint, log: 'out/b.log', logSha256: sha(raw) }, deps()), { reasons: DIFF, data: null }, raw);
  }
  for (const k of ['analyzer', 'tool', 'rulesSha256', 'base', 'files', 'new', 'old', 'fixed', 'excepted']) {
    assert.deepEqual(lr.logReasons(ctx, { ...lint, [k]: ['zz'] }, deps()), { reasons: DIFF, data: null }, k);
  }
  assert.equal('fixed' in lint, false);
  assert.deepEqual(lr.logReasons(ctx, { ...lint, fixed: [] }, deps()).reasons, []);
});

test('textReasons', () => {
  const root = tmp();
  put(root, 'src/a.js', 'uno');
  put(root, 'src/b.js', 'due');
  const cx = (outputs) => ({ root, outputs, readOpt });
  const texts = { 'src/a.js': sha('uno'), 'src/b.js': sha('due') };
  assert.deepEqual(lr.textReasons(cx(['src/a.js', 'src/b.js']), { texts }), []);
  assert.deepEqual(lr.textReasons(cx(['src/a.js']), { texts: { ...texts, 'src/a.js': sha('altro') } }), ["lint: src/a.js cambiato dopo l'analisi: rigenera la ricevuta"]);
  assert.deepEqual(lr.textReasons(cx(['src/gone.js']), { texts: { 'src/gone.js': sha('x') } }), ["lint: src/gone.js cambiato dopo l'analisi: rigenera la ricevuta"]);
  assert.deepEqual(lr.textReasons(cx(['src/a.js']), {}), ["lint: src/a.js cambiato dopo l'analisi: rigenera la ricevuta"]);
  assert.deepEqual(lr.textReasons(cx(['src/a.js']), { texts: 'x' }), ["lint: src/a.js cambiato dopo l'analisi: rigenera la ricevuta"]);
  assert.deepEqual(lr.textReasons(cx(['src/a.js']), { texts: [sha('uno')] }), ["lint: src/a.js cambiato dopo l'analisi: rigenera la ricevuta"]);
  assert.deepEqual(lr.textReasons(cx(['note.md']), {}), []);
  assert.deepEqual(lr.textReasons(cx(['src\\a.js']), { texts }), []);
});

test('coverageReasons', () => {
  const lint = { files: ['src/a.js'] };
  assert.deepEqual(lr.coverageReasons(lint, ['src/a.js']), []);
  assert.deepEqual(lr.coverageReasons(lint, ['src/a.js', 'src/b.ts']), ['lint: file del piano non analizzato: src/b.ts']);
  assert.deepEqual(lr.coverageReasons(lint, ['src/a.js', 'x.md']), []);
  assert.deepEqual(lr.coverageReasons(lint, ['src\\a.js']), []);
  assert.deepEqual(lr.coverageReasons({ files: ['src\\a.js'] }, ['src/a.js']), []);
  assert.deepEqual(lr.coverageReasons({ files: [] }, ['src\\c.js']), ['lint: file del piano non analizzato: src/c.js']);
});

test('findingReasons', () => {
  assert.deepEqual(lr.findingReasons({ new: [] }), []);
  const n = { rule: 'no-undef', path: 'src/a.js', line: 3, id: 'i1' };
  const f = { rule: 'fatal', path: 'src/b.js', message: 'Parsing error', line: 1, id: 'i2' };
  assert.deepEqual(lr.findingReasons({ new: [n] }), ['lint: nuovo no-undef in src/a.js:3 (i1)']);
  assert.deepEqual(lr.findingReasons({ new: [f] }), ['lint non eseguito su src/b.js: Parsing error']);
  assert.deepEqual(lr.findingReasons({ new: [n, f] }).length, 2);
});

test('exceptionReasons', () => {
  const e = (over = {}) => ({ id: 'i1', rule: 'no-undef', path: 'src/a.js', reason: 'motivo lungo abbastanza qui', ...over });
  const run = (excepted, content) => {
    const root = tmp();
    if (content !== undefined) put(root, EXC, typeof content === 'string' ? content : JSON.stringify(content));
    return lr.exceptionReasons({ root }, { excepted }, readOpt);
  };
  const absent = (id = 'i1') => [`lint: eccezione assente da ${EXC}: ${id}`];
  assert.deepEqual(run([], undefined), []);
  assert.deepEqual(run([e()], [e()]), []);
  assert.deepEqual(run([e()], { entries: [e()] }), []);
  assert.deepEqual(run([e()], undefined), absent());
  assert.deepEqual(run([e()], '{rotto'), absent());
  assert.deepEqual(run([e()], { altro: [e()] }), absent());
  assert.deepEqual(run([e()], [e({ id: 'i9' })]), absent());
  assert.deepEqual(run([e()], [e({ rule: 'x' })]), absent());
  assert.deepEqual(run([e()], [e({ path: 'src/z.js' })]), absent());
  assert.deepEqual(run([e()], ['stringa', null, e()]), []);
  assert.deepEqual(run([e()], ['stringa']), absent());
  assert.deepEqual(run(['x'], [e()]), absent('undefined'));
  assert.deepEqual(run([e({ reason: 'a'.repeat(19) })], [e()]), ['lint: eccezione senza motivo valido: i1']);
  assert.deepEqual(run([e({ reason: 'a'.repeat(20) })], [e()]), []);
  assert.deepEqual(run([e({ reason: ' '.repeat(25) })], [e()]), ['lint: eccezione senza motivo valido: i1']);
  assert.deepEqual(run([e({ reason: `  ${'a'.repeat(19)}  ` })], [e()]), ['lint: eccezione senza motivo valido: i1']);
  assert.deepEqual(run([e({ reason: 5 })], [e()]), ['lint: eccezione senza motivo valido: i1']);
  assert.deepEqual(run([e({ reason: undefined })], [e()]), ['lint: eccezione senza motivo valido: i1']);
});

test('oldReasons', () => {
  const root = tmp();
  put(root, 'h.md', '# handoff\nvecchio id-uno citato\n');
  const lint = { old: [{ id: 'id-uno' }, { id: 'id-due' }] };
  const run = (ctx) => lr.oldReasons({ root, ...ctx }, lint, readOpt);
  assert.deepEqual(run({}), []);
  assert.deepEqual(run({ handoff: () => null }), []);
  assert.deepEqual(run({ handoff: () => '' }), []);
  assert.deepEqual(run({ handoff: () => 'manca.md' }), []);
  assert.deepEqual(run({ handoff: () => 'h.md' }), ["lint: problema vecchio non corretto né citato nell'handoff: id-due"]);
  put(root, 'h2.md', 'id-uno id-due');
  assert.deepEqual(run({ handoff: () => 'h2.md' }), []);
  put(root, 'h3.md', 'niente');
  assert.equal(run({ handoff: () => 'h3.md' }).length, 2);
});

test('lintReasons: forma sbagliata e ricevuta completa', () => {
  const root = tmp();
  const text = JSON.stringify({ ...LOGDATA(), files: ['src/a.js'], texts: { 'src/a.js': sha('uno') } });
  put(root, 'out/lint.log', text);
  put(root, 'src/a.js', 'uno');
  const lint = { ...LINTOF(text), command: 'c', exit: 0 };
  const ctx = (l, o = {}) => ({ root, quality: { version: 2, lint: l }, review: { ...rev, baseCommit: 'b', reviewedAt: '2024-01-01' }, outputs: ['src/a.js'], ...o });
  assert.deepEqual(lr.lintReasons(ctx(lint), deps()), []);
  assert.equal(lr.lintReasons(ctx({ ...lint, exit: 'x' }), deps()).length, 1);
  assert.deepEqual(lr.lintReasons(ctx(lint, { review: { ...rev, baseCommit: 'zz', reviewedAt: '2024-01-01' } }), deps()), ['lint: base diversa da review.json: rigenera la ricevuta']);
});

test('expectedOf senza tools/static-analysis: segnala assenza e rulesReasons la riporta', () => {
  const root = tmp();
  const src = fs.readFileSync(require.resolve('../.claude/routing/lint-receipt.cjs'), 'utf8');
  put(root, '.claude/routing/lint-receipt.cjs', src);
  const copy = require(`${root}/.claude/routing/lint-receipt.cjs`);
  assert.deepEqual(copy.expectedOf(), { missing: true });
  assert.deepEqual(copy.rulesReasons({ tool: 'x', rulesSha256: 'y' }, { reviewedAt: '2030' }, {}), ['lint: tools/static-analysis assente: aggiorna il kit Caronte']);
});
