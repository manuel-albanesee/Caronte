'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const q = require('../tools/caronte-bench/quality.cjs');

test('outOfScope', () => {
  assert.deepEqual(q.outOfScope(['src/a.ts', 'src/x.ts'], ['src/a.ts']), ['src/x.ts']);
  assert.deepEqual(q.outOfScope(['src\\a.ts', 'src\\x.ts', 'src/x.ts', 'z/y.ts'], ['src/a.ts']), ['src/x.ts', 'z/y.ts']);
  assert.deepEqual(q.outOfScope(['src/a.ts'], ['src\\a.ts']), []);
  assert.deepEqual(q.outOfScope([], ['a']), []);
});

test('killRate', () => {
  assert.equal(q.killRate([{ red: true }, { red: true }, { red: true }, { red: false }]), 0.75);
  assert.equal(q.killRate([]), null);
  assert.equal(q.killRate([{ red: 'yes' }, { red: 1 }]), 0);
  assert.equal(q.killRate([{ red: true }]), 1);
});

test('diffLines', () => {
  assert.equal(q.diffLines('a\nb', 'a\nb'), 0);
  assert.equal(q.diffLines('a\nb\nc', 'a\nX\nc'), 2);
  assert.equal(q.diffLines(null, 'a\nb'), 2);
  assert.equal(q.diffLines('a\nb\nc', undefined), 3);
  assert.equal(q.diffLines('', ''), 0);
  assert.equal(q.diffLines('a\nb', 'b\na'), 2);
  assert.equal(q.diffLines('a', 'a\nb\nc'), 2);
  assert.equal(q.diffLines('a\nb\nc\nd', 'c\nd'), 2);
  assert.equal(q.diffLines(null, 'a\n'), 1);
  assert.equal(q.diffLines('a\n', undefined), 1);
  assert.equal(q.diffLines('a\n', 'a'), 0);
  assert.equal(q.diffLines('a\n\n', 'a'), 1);
  assert.equal(q.diffLines('\n', ''), 0);
});

test('diffSize e diffRatio', () => {
  const before = { 'a.ts': 'x\ny', 'b.ts': 'k' };
  const after = { 'a.ts': 'x\nz', 'c.ts': 'n\nm' };
  assert.equal(q.diffSize(before, after), 2 + 1 + 2);
  assert.equal(q.diffSize(before, before), 0);
  assert.equal(q.diffSize({}, {}), 0);
  assert.equal(q.diffRatio(6, 3), 2);
  assert.equal(q.diffRatio(6, 0), null);
  assert.equal(q.diffRatio(0, 4), 0);
});

test('namespaceOf', () => {
  assert.equal(q.namespaceOf('src/a.ts'), 'a');
  assert.equal(q.namespaceOf('src\\sub\\a.ts'), 'sub.a');
  assert.equal(q.namespaceOf('tools/caronte-bench/tasks.cjs'), 'tools.caronte-bench.tasks');
  assert.equal(q.namespaceOf('tools\\caronte-bench\\tasks.cjs'), 'tools.caronte-bench.tasks');
  assert.equal(q.namespaceOf('x/src/a.ts'), 'x.src.a');
  assert.equal(q.namespaceOf('v1.2/a.ts'), 'v1.2.a');
});

test('maxCrap per file e namespace', () => {
  const entries = [
    { file: 'src/a.ts', name: 'f', crap: 3 },
    { file: 'src\\a.ts', name: 'g', crap: 7 },
    { namespace: 'a', name: 'h', crap: 5 },
    { namespace: 'b', name: 'i', crap: 99 },
    { file: 'src/b.ts', name: 'j', crap: 50 },
    { namespace: 'a', name: 'k', crap: null },
    { namespace: 'a', name: 'l', crap: NaN },
  ];
  assert.equal(q.maxCrap(entries, ['src/a.ts']), 7);
  assert.equal(q.maxCrap(entries.slice(2, 3), ['src/a.ts']), 5);
  assert.equal(q.maxCrap(entries, ['src/a.ts', 'src/b.ts']), 99);
  assert.equal(q.maxCrap(entries, ['src/zzz.ts']), null);
  assert.equal(q.maxCrap(null, ['src/a.ts']), null);
  assert.equal(q.maxCrap(undefined, ['src/a.ts']), null);
  assert.equal(q.maxCrap([{ namespace: 'a', crap: null }], ['src/a.ts']), null);
  assert.equal(q.maxCrap([{ namespace: 'a', crap: 0 }], ['src/a.ts']), 0);
});

test('deltaCrap', () => {
  const mk = (n) => [{ namespace: 'a', name: 'f', crap: n }];
  assert.equal(q.deltaCrap(mk(4), mk(9), ['src/a.ts']), 5);
  assert.equal(q.deltaCrap(mk(9), mk(4), ['src/a.ts']), -5);
  assert.equal(q.deltaCrap(null, mk(4), ['src/a.ts']), null);
  assert.equal(q.deltaCrap(mk(4), null, ['src/a.ts']), null);
});

test('parseDryer e dryerScore', () => {
  assert.deepEqual(q.parseDryer('DUPLICATE score=1.00\nDUPLICATE score=0.85'), [1, 0.85]);
  assert.deepEqual(q.parseDryer('candidate score 0.9'), [0.9]);
  assert.deepEqual(q.parseDryer('{:candidates [{:score 1.0}]}'), [1]);
  assert.deepEqual(q.parseDryer('score 7'), [7]);
  assert.deepEqual(q.parseDryer('No duplicate candidates found.'), []);
  assert.equal(q.dryerScore('DUPLICATE score=0.5\nDUPLICATE score=0.9'), 0.9);
  assert.equal(q.dryerScore('No duplicate candidates found.'), 0);
  assert.equal(q.dryerScore(null), null);
  assert.equal(q.dryerScore(undefined), null);
  assert.equal(q.dryerScore(''), 0);
});

test('deltaDryer', () => {
  assert.equal(q.deltaDryer(0.5, 0.75), 0.25);
  assert.equal(q.deltaDryer(null, 1), null);
  assert.equal(q.deltaDryer(1, null), null);
  assert.equal(q.deltaDryer(0, 0), 0);
});

test('il modulo non nomina live-v3', () => {
  assert.ok(!fs.readFileSync(path.join(__dirname, '..', 'tools', 'caronte-bench', 'quality.cjs'), 'utf8').includes('live-v3'));
});

test('diffLines: casi di sottosequenza', () => {
  assert.equal(q.diffLines('x', 'x\nx'), 1);
  assert.equal(q.diffLines('x\nx', 'x'), 1);
  assert.equal(q.diffLines('x', 'x'), 0);
  assert.equal(q.diffLines('y\nx', 'x'), 1);
  assert.equal(q.diffLines('x', 'y\nx'), 1);
  assert.equal(q.diffLines('x\ny', 'x\nz'), 2);
});

test('diffRatio: riferimento 1 e 0', () => {
  assert.equal(q.diffRatio(3, 1), 3);
  assert.equal(q.diffRatio(3, 0), null);
});
