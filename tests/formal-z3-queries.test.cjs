'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const fs = require('node:fs');
const smt = require('../formal/z3/smt.cjs');
const { queries } = require('../formal/z3/queries.cjs');

const root = path.join(__dirname, '..');
const expected = JSON.parse(fs.readFileSync(path.join(root, 'formal/z3/expected.json'), 'utf8'));
const sha = (t) => crypto.createHash('sha256').update(t, 'utf8').digest('hex');

test('184 id unici', () => {
  const q = queries();
  assert.equal(q.length, 184);
  assert.equal(new Set(q.map((x) => x.id)).size, 184);
});

test('conteggi per kind', () => {
  const n = {};
  for (const x of queries()) n[x.kind] = (n[x.kind] || 0) + 1;
  assert.deepEqual(n, { safety: 22, mutation: 144, nonvacuity: 17, boundary: 1 });
});

test('ogni sha coincide con expected.json', () => {
  queries().forEach((x, i) => assert.equal(sha(x.text), expected[i].sha256, x.id));
});

test('metadati uguali a expected.json nello stesso ordine', () => {
  const meta = queries().map(({ id, property, kind, expected: e }) => ({ id, property, kind, expected: e }));
  assert.deepEqual(meta, expected.map(({ id, property, kind, expected: e }) => ({ id, property, kind, expected: e })));
});

test('un carattere alterato cambia lo sha', () => {
  const q = queries()[0];
  assert.notEqual(sha(q.text.replace('assert', 'Assert')), expected[0].sha256);
  assert.notEqual(sha(q.text + ' '), expected[0].sha256);
});

test('combinatori su input minimi', () => {
  assert.equal(smt.AND(), 'true');
  assert.equal(smt.AND('a'), 'a');
  assert.equal(smt.AND('a', 'b'), '(and a b)');
  assert.equal(smt.OR(), 'false');
  assert.equal(smt.OR('a'), 'a');
  assert.equal(smt.OR('a', 'b', 'c'), '(or a b c)');
  assert.equal(smt.NOT('a'), '(not a)');
  assert.equal(smt.EQ('a', 'b'), '(= a b)');
  assert.equal(smt.IMP('a', 'b'), '(=> a b)');
  assert.equal(smt.ITE('c', 'y', 'n'), '(ite c y n)');
});

test('render: struttura e (get-model) opzionale', () => {
  const q = { id: 'X', description: 'd', decls: { p: 'Bool', n: 'Int' }, constraints: ['(>= n 0)'], condition: 'p' };
  const base = '; X: d\n(set-option :produce-models true)\n(set-logic QF_LIA)\n'
    + '(declare-const p Bool)\n(declare-const n Int)\n(assert (>= n 0))\n(assert p)\n(check-sat)\n';
  assert.equal(smt.render(q), base);
  assert.equal(smt.render(q, true), base + '(get-model)\n');
  assert.equal(smt.declarations({}), '');
});

test('(get-model) solo per sat, niente CRLF', () => {
  for (const x of queries()) {
    assert.equal(x.text.includes('(get-model)'), x.expected === 'sat', x.id);
    assert.ok(x.text.endsWith(x.expected === 'sat' ? '(get-model)\n' : '(check-sat)\n'), x.id);
    assert.ok(!x.text.includes('\r'), x.id);
  }
});

test('queries() e ripetibile e nessun .smt2 sotto formal/', () => {
  assert.deepEqual(queries(), queries());
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [e.name]));
  assert.deepEqual(walk(path.join(root, 'formal')).filter((f) => f.endsWith('.smt2')), []);
});
