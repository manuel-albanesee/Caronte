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

// Chiave lintPython (Ruff): stessa logica, prefisso, estensioni ed eccezioni propri.
const PEXC = '.caronte/lint/ruff-exceptions.json';
const PEXP = { tool: 'ruff@0.9', rulesSha256: 'p1', since: '2020-01-01' };
const pdeps = (extra = {}) => deps({ expectedPython: PEXP, ...extra });
const PLOG = (over = {}) => ({ analyzer: 'ruff', tool: 'ruff@0.9', rulesSha256: 'p1', base: 'b', files: ['src/a.py'], new: [], old: [], fixed: [], excepted: [], texts: { 'src/a.py': sha('uno') }, ...over });
const PREV = { ...rev, baseCommit: 'b', reviewedAt: '2024-01-01' };

function pyCase(over = {}, files = {}) {
  const root = tmp();
  const text = JSON.stringify(PLOG(over));
  put(root, 'out/ruff.log', text);
  put(root, 'src/a.py', 'uno');
  for (const [rel, content] of Object.entries(files)) put(root, rel, content);
  const lintPython = { ...LINTOF(text), command: 'c', exit: 0, log: 'out/ruff.log' };
  const ctx = (o = {}) => ({ root, quality: { version: 2, lintPython }, review: PREV, outputs: ['src/a.py'], ...o });
  return { root, lintPython, ctx };
}

test('lintPython: ricevuta valida', () => {
  const { ctx } = pyCase();
  assert.deepEqual(lr.lintReasons(ctx(), pdeps()), []);
});

test('lintPython: mancante con file .py, ignorata senza', () => {
  const { ctx } = pyCase();
  const q = { version: 2 };
  assert.deepEqual(lr.lintReasons(ctx({ quality: q }), pdeps()), ['lintPython mancante: rigenera la ricevuta']);
  assert.deepEqual(lr.lintReasons(ctx({ quality: q, outputs: ['src/a.cjs'] }), pdeps()), ['lint mancante: rigenera la ricevuta']);
  assert.deepEqual(lr.lintReasons(ctx({ quality: q, outputs: ['README.md'] }), pdeps()), []);
  assert.deepEqual(lr.lintReasons(ctx({ quality: q, review: {} }), pdeps()), []);
});

test('lintPython: saltata', () => {
  const { ctx } = pyCase();
  const skip = (skipped, outputs) => lr.lintReasons(ctx({ quality: { version: 2, lintPython: { skipped } }, outputs }), pdeps());
  assert.deepEqual(skip('nessun file Python', ['src/a.py']), ['lintPython saltato ma il piano contiene file Python: rigenera la ricevuta']);
  assert.deepEqual(skip('nessun file Python', ['a.md']), []);
  assert.deepEqual(skip('nessun file JS/TS', ['a.md']), ['lintPython.skipped non valido: nessun file JS/TS']);
  assert.deepEqual(skip('strumento mancante', ['src/a.py']), ['lintPython non eseguito: strumento mancante; esegui node tools/static-analysis/lint-tools.cjs install ruff']);
});

test('lintPython: analizzatore sbagliato', () => {
  const { ctx, lintPython } = pyCase();
  assert.equal(lr.lintReasons(ctx({ quality: { version: 2, lintPython: { ...lintPython, analyzer: 'eslint' } } }), pdeps())[0], 'lintPython: analizzatore diverso da ruff');
  const js = lr.lintReasons({ root: '/', quality: { version: 2, lint: { ...lintPython, analyzer: 'ruff' } }, review: PREV, outputs: ['a.cjs'] }, pdeps());
  assert.ok(js.includes('lint: analizzatore diverso da eslint'));
});

test('lintPython: problema nuovo e vecchio non citato', () => {
  const n = { rule: 'F401', path: 'src/a.py', line: 2, id: 'p1' };
  const nuovo = pyCase({ new: [n] });
  assert.deepEqual(lr.lintReasons(nuovo.ctx(), pdeps()), ['lintPython: nuovo F401 in src/a.py:2 (p1)']);
  const fatal = pyCase({ new: [{ rule: 'fatal', path: 'src/a.py', message: 'boom', id: 'p2' }] });
  assert.deepEqual(lr.lintReasons(fatal.ctx(), pdeps()), ['lintPython non eseguito su src/a.py: boom']);
  const vecchio = pyCase({ old: [{ id: 'p-old' }] }, { 'h.md': 'niente' });
  assert.deepEqual(lr.lintReasons(vecchio.ctx({ handoff: () => 'h.md' }), pdeps()), ["lintPython: problema vecchio non corretto né citato nell'handoff: p-old"]);
  assert.deepEqual(lr.lintReasons(pyCase({ old: [{ id: 'p-old' }] }, { 'h.md': 'p-old' }).ctx({ handoff: () => 'h.md' }), pdeps()), []);
});

test('lintPython: eccezione letta da ruff-exceptions.json', () => {
  const ex = { id: 'p1', rule: 'F401', path: 'src/a.py', reason: 'motivo lungo abbastanza qui' };
  const ok2 = pyCase({ excepted: [ex] }, { [PEXC]: JSON.stringify([ex]) });
  assert.deepEqual(lr.lintReasons(ok2.ctx(), pdeps()), []);
  const eslintFile = pyCase({ excepted: [ex] }, { [EXC]: JSON.stringify([ex]) });
  assert.deepEqual(lr.lintReasons(eslintFile.ctx(), pdeps()), [`lintPython: eccezione assente da ${PEXC}: p1`]);
  const corta = pyCase({ excepted: [{ ...ex, reason: 'corto' }] }, { [PEXC]: JSON.stringify([ex]) });
  assert.deepEqual(lr.lintReasons(corta.ctx(), pdeps()), ['lintPython: eccezione senza motivo valido: p1']);
});

test('lintPython: regole attese per voce e file non coperto', () => {
  const { ctx } = pyCase();
  const bad = { ...PEXP, rulesSha256: 'zz' };
  assert.deepEqual(lr.lintReasons(ctx(), pdeps({ expectedPython: bad })), ['lintPython: regole o versione diverse da quelle attese: rigenera la ricevuta']);
  assert.deepEqual(lr.lintReasons(ctx({ outputs: ['src/a.py', 'src/b.py'] }), pdeps()).length, 2);
  assert.deepEqual(lr.rulesReasons({ tool: 'x', rulesSha256: 'y' }, PREV, { expectedPython: { missing: true } }, { key: 'lintPython', depKey: 'expectedPython' }), ['lintPython: tools/static-analysis assente: aggiorna il kit Caronte']);
});

test('lint e lintPython: progetto misto, ogni voce vede solo i propri file', () => {
  const root = tmp();
  const js = JSON.stringify({ ...LOGDATA(), files: ['src/a.cjs'], texts: { 'src/a.cjs': sha('js') } });
  const py = JSON.stringify(PLOG());
  put(root, 'out/lint.log', js);
  put(root, 'out/ruff.log', py);
  put(root, 'src/a.cjs', 'js');
  put(root, 'src/a.py', 'uno');
  const lint = { ...LINTOF(js), command: 'c', exit: 0 };
  const lintPython = { ...LINTOF(py), command: 'c', exit: 0, log: 'out/ruff.log' };
  const ctx = (q, o = {}) => ({ root, quality: { version: 2, ...q }, review: PREV, outputs: ['src/a.cjs', 'src/a.py'], ...o });
  assert.deepEqual(lr.lintReasons(ctx({ lint, lintPython }), pdeps()), []);
  assert.deepEqual(lr.lintReasons(ctx({ lint }), pdeps()), ['lintPython mancante: rigenera la ricevuta']);
  assert.deepEqual(lr.lintReasons(ctx({ lintPython }), pdeps()), ['lint mancante: rigenera la ricevuta']);
  assert.deepEqual(lr.lintReasons(ctx({}), pdeps()), ['lint mancante: rigenera la ricevuta', 'lintPython mancante: rigenera la ricevuta']);
  assert.deepEqual(lr.coverageReasons(lint, ['src/a.cjs', 'src/a.py']), []);
  assert.deepEqual(lr.coverageReasons(lintPython, ['src/a.cjs', 'src/a.py'], { key: 'lintPython', ext: /\.py$/i }), []);
});

test('eccezione con impronta richiede i byte originali anche alla verifica della ricevuta', () => {
  const root = tmp();
  const file = 'archive/a.js';
  const bytes = Buffer.from('snapshot\n');
  const digest = require('node:crypto').createHash('sha256').update(bytes).digest('hex');
  const ex = { id: 'pin', rule: 'r', path: file, reason: 'motivo sufficientemente lungo', sha256: digest };
  put(root, file, bytes);
  put(root, EXC, JSON.stringify({ entries: [ex] }));
  const check = () => lr.exceptionReasons({ root }, { excepted: [ex] }, readOpt);
  assert.deepEqual(check(), []);
  put(root, file, 'snapshot\nchanged\n');
  assert.match(check()[0], /impronta eccezione non valida/);
  put(root, EXC, JSON.stringify({ entries: [{ ...ex, sha256: 'bad' }] }));
  assert.match(check()[0], /impronta eccezione non valida/);
});
