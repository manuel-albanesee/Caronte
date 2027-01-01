'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawnSync } = require('node:child_process');
const state = require('../.claude/routing/state.cjs');
const binding = require('../.claude/routing/formal/dispatch-state.cjs');
const req = { id: '11111111-1111-4111-8111-111111111111', session: 's', requestId: 'r', requestDigest: 'a'.repeat(64) };
const context = { runId: 'run', taskId: 'a', revision: 0, solutionDigest: 'b'.repeat(64) };
const open = (dir, ctx = context) => state.authorize(dir, req, () => [], () => {}, ctx);
test('binding e rilascio confermato sopravvivono al riavvio', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'binding-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const grant = open(dir); assert.equal(binding.read(dir, grant.generation).released, false);
  const script = `const s=require(${JSON.stringify(require.resolve('../.claude/routing/state.cjs'))}); s.release(process.argv[1], process.argv[2]);`;
  const child = spawnSync(process.execPath, ['-e', script, dir, req.id], { encoding: 'utf8' });
  assert.equal(child.status, 0, child.stderr); assert.equal(binding.read(dir, grant.generation).released, true);
});
test('errore o mismatch del binding non autorizza e assenza grant non prova rilascio', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'binding-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const grant = open(dir); assert.throws(() => open(dir, { ...context, taskId: 'b' }), /non corrispondente/);
  assert.equal(state.release(dir, '22222222-2222-4222-8222-222222222222'), null);
  assert.equal(binding.read(dir, grant.generation).released, false);
  fs.writeFileSync(path.join(dir, 'dispatch-bindings', grant.generation + '.json'), '{');
  assert.throws(() => state.release(dir, req.id), /illeggibile/);
  assert.throws(() => binding.read(dir, grant.generation), /illeggibile/);
});
test('guasto nella scrittura del binding non concede il permesso e non produce prova di rilascio', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'binding-failure-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'dispatch-bindings'), 'guasto');
  assert.throws(() => open(dir));
  assert.equal(state.readGrant(dir).id, req.id);
  assert.throws(() => state.release(dir, req.id));
  fs.unlinkSync(path.join(dir, 'dispatch-bindings'));
  assert.equal(binding.read(dir, '1'), null);
});

test('una ripetizione non ricrea un binding mancante', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'binding-retry-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const grant = open(dir);
  fs.unlinkSync(path.join(dir, 'dispatch-bindings', grant.generation + '.json'));
  assert.throws(() => open(dir), /Binding dispatch assente/);
  assert.equal(binding.read(dir, grant.generation), null);
});
