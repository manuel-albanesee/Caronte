'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { evaluate } = require('../formal/synthesis/core.cjs');
const { checkArtifact, isCurrent } = require('../formal/synthesis/translation.cjs');
const v = name => ({ op: 'var', name });
const ast = { op: 'le', left: { op: 'add', left: { op: 'add', left: v('consumed'), right: v('reserved') }, right: v('quota') }, right: v('limit') };
test('interprete controlla frontiera, input e getter', () => {
  const values = { consumed: 2, reserved: 3, quota: 5, limit: 10 };
  assert.equal(evaluate(ast, values), true);
  assert.equal(evaluate({ ...ast, op: 'lt' }, values), false);
  assert.throws(() => evaluate(ast, { ...values, quota: -1 }), /Input/);
  const bad = { ...values }; Object.defineProperty(bad, 'quota', { enumerable: true, get() { throw Error('getter eseguito'); } });
  assert.throws(() => evaluate(ast, bad), /Input/);
});
test('il file letto viene ricontrollato e la mutazione della soglia è rilevata', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'f05-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'artifact.cjs');
  const source = op => `module.exports = (consumed, reserved, quota, limit) => consumed + reserved + quota ${op} limit;\n`;
  fs.writeFileSync(file, source('<='));
  const report = checkArtifact(file); assert.equal(report.status, 'equivalent-in-domain'); assert.equal(isCurrent(file, report), true);
  fs.writeFileSync(file, source('<')); assert.equal(isCurrent(file, report), false); assert.equal(checkArtifact(file).status, 'counterexample');
  fs.writeFileSync(file, 'process.exit()\n'); assert.equal(checkArtifact(file).status, 'unsupported');
});

test('artefatto JS caricato e interprete concordano con reserve su stati concreti', t => {
  const budget = require('../.claude/routing/formal/budget.cjs');
  const { project } = require('../formal/synthesis/projection.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'f05-exec-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'artifact.cjs');
  fs.writeFileSync(file, 'module.exports = (consumed, reserved, quota, limit) => consumed + reserved + quota <= limit;\n');
  assert.equal(checkArtifact(file).status, 'equivalent-in-domain');
  const artifact = require(file);
  const req = (id, quota) => ({ id, digest: id, kind: 'delega', quota, at: 1 });
  for (let limit = 1; limit <= 10; limit++) for (let held = 0; held <= limit; held++) for (let quota = 0; quota <= limit + 1; quota++) {
    const ledger = budget.reserve(budget.emptyLedger('r', limit), req('held', held), { enforce: true }).ledger;
    const state = project(ledger);
    const expected = budget.reserve(ledger, req('next', quota), { enforce: true }).outcome === 'accepted';
    const values = { consumed: state.consumed, reserved: state.reserved, quota, limit: state.limit };
    assert.equal(evaluate(ast, values), expected);
    assert.equal(artifact(values.consumed, values.reserved, quota, values.limit), expected);
  }
  assert.throws(() => project({}), /Registro non valido/);
});
