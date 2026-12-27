'use strict';
// Integrazione: review() e check() veri di quality-receipt.cjs con la chiave `lint`.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const qr = require('../.claude/routing/quality-receipt.cjs');
const { writeLint, put, tmpDir, git } = require('./helpers/lint-fixture.cjs');

const sha = (d) => crypto.createHash('sha256').update(d).digest('hex');
const DIR = '.icm/r/02';
const MISSING = 'lint mancante: rigenera la ricevuta';

function makeRepo() {
  const root = tmpDir('qrl-');
  git(root, 'init', '-q');
  put(root, '.icm/r/run.json', JSON.stringify({ stages: [{ id: '02', contract: `${DIR}/CONTEXT.md`, inputs: [], outputs: ['src/a.cjs'] }] }));
  put(root, 'src/a.cjs', "'use strict';\n");
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'base');
  put(root, 'src/a.cjs', "'use strict';\nmodule.exports = 1;\n");
  return root;
}

const fakeSpawn = (cmd, args, opts) => (cmd === process.execPath ? { status: 0 } : spawnSync(cmd, args, opts));

// Ricevuta minima: alla chiave `lint` pensa `mutate`.
function setup(version, mutate) {
  const root = makeRepo();
  qr.review(root, DIR, { spawn: fakeSpawn });
  const rp = path.join(root, DIR, 'output', 'review.json');
  const rv = JSON.parse(fs.readFileSync(rp, 'utf8'));
  assert.equal(rv.lintRequired, true);
  put(root, `${DIR}/output/logs/lcov.info`, 'SF:src/a.cjs\nend_of_record\n');
  const log = (name) => ({ exit: 0, log: `${DIR}/output/logs/${name}.log`, logSha256: sha(name) });
  put(root, `${DIR}/output/logs/crapper.log`, 'crapper');
  put(root, `${DIR}/output/logs/mutator.log`, 'mutator');
  const coverage = { log: `${DIR}/output/logs/lcov.info`, sha256: sha('SF:src/a.cjs\nend_of_record\n') };
  const q = { version, testCommand: 'node --test tests/a.test.cjs', files: [], coverage, tools: { crapper: log('crapper'), mutator: log('mutator') }, crap: [], survivors: [], uncovered: [] };
  mutate(q, root, rv);
  put(root, `${DIR}/output/quality.json`, JSON.stringify(q));
  return { root, rp, rv };
}

const reasonsOf = (root) => qr.check(root, DIR, ['tests/a.test.cjs'], { spawn: fakeSpawn }).reasons;
const has = (reasons, text) => reasons.some((r) => r.includes(text));
const none = () => {};
const withLint = (extra = {}) => (q, root, rv) => {
  q.lint = writeLint(root, DIR, ['src/a.cjs'], { base: rv.baseCommit, ...extra });
};

test('v2 senza chiave lint: lint mancante', () => {
  assert.ok(has(reasonsOf(setup(2, none).root), MISSING));
});

test('v1 senza chiave lint: nessun obbligo', () => {
  assert.ok(!has(reasonsOf(setup(1, none).root), MISSING));
});

test('v2 con lint scritto: nessun lint mancante e nessun nuovo', () => {
  const r = reasonsOf(setup(2, withLint()).root);
  assert.ok(!has(r, MISSING));
  assert.ok(!has(r, 'lint: nuovo'));
});

test('un problema nuovo compare tra i motivi', () => {
  const nuovo = [{ id: 'abc123', rule: 'no-unused-vars', path: 'src/a.cjs', line: 2, message: 'x' }];
  const r = reasonsOf(setup(2, withLint({ new: nuovo })).root);
  assert.ok(has(r, 'lint: nuovo no-unused-vars in src/a.cjs:2 (abc123)'));
});

test('senza lintRequired in review.json la chiave assente e ammessa', () => {
  const ctx = setup(2, none);
  const rv = { ...ctx.rv };
  delete rv.lintRequired;
  fs.writeFileSync(ctx.rp, JSON.stringify(rv));
  assert.ok(!has(reasonsOf(ctx.root), MISSING));
});

test('review: senza opts.spawn usa git vero; version 1, baseRef null senza base e HEAD con base', () => {
  const root = makeRepo();
  const plain = qr.review(root, DIR);
  assert.equal(plain.version, 1);
  assert.equal(plain.baseRef, null);
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, DIR, 'output', 'review.json'), 'utf8')).version, 1);
  const based = qr.review(root, DIR, { base: 'HEAD' });
  assert.equal(based.baseRef, 'HEAD');
});

test('collectReasons: versione 3 non supportata, 1 e 2 accettate', () => {
  assert.deepEqual(reasonsOf(setup(3, none).root), ['versione della ricevuta non supportata: 3']);
  for (const v of [1, 2]) assert.ok(!has(reasonsOf(setup(v, none).root), 'versione della ricevuta non supportata'), String(v));
});

test('collectReasons: i motivi propri della v2 compaiono solo con la versione 2', () => {
  const only2 = 'dry mancante in quality.json v2';
  assert.ok(has(reasonsOf(setup(2, none).root), only2));
  assert.ok(!has(reasonsOf(setup(1, none).root), only2));
});

test('check: opts.toolsDir ha la precedenza su UB_TOOLS_DIR', () => {
  const mk = (name) => {
    const d = tmpDir('qrt-');
    put(d, 'mutator/src/mutator/' + name + '.py', name);
    return d;
  };
  const withEntry = (q) => { q.files = [{ path: 'src/a.cjs', mutation: { mode: 'incremental' } }]; };
  const { root } = setup(2, withEntry);
  const saved = process.env.UB_TOOLS_DIR;
  process.env.UB_TOOLS_DIR = mk('env');
  try {
    const run = (opts) => qr.check(root, DIR, ['tests/a.test.cjs'], { spawn: fakeSpawn, ...opts }).reasons;
    assert.ok(has(run({ toolsDir: tmpDir('qrt-') }), 'impronta non ricalcolabile'));
    assert.ok(!has(run({ toolsDir: mk('arg') }), 'impronta non ricalcolabile'));
    const env = run({});
    assert.ok(has(env, 'src/a.cjs: mutation.fingerprint mancante'));
    assert.ok(!has(env, 'impronta non ricalcolabile'));
  } finally {
    if (saved === undefined) delete process.env.UB_TOOLS_DIR;
    else process.env.UB_TOOLS_DIR = saved;
  }
});
