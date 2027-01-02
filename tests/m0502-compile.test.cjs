'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { compile, materialize, verifyCompilation } = require('../.claude/routing/factory/compile.cjs');
const { canonicalize } = require('../.claude/routing/formal/config.cjs');
const icm = require('../.claude/routing/icm.cjs');
const { makeIntent } = require('../.claude/routing/factory/domain.cjs');
const { locateZ3 } = require('../.claude/routing/formal/z3.cjs');
test('catalogo statico, IR, caricamento ICM e Z3 con testimone indipendente', t => {
  assert.ok(locateZ3().file, 'Z3 verificato richiesto');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'm0502-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'a.js'), 'x'); fs.writeFileSync(path.join(root, 'a.test.cjs'), '');
  const intent = { recipe: 'change', version: 1, files: ['a.js'], outputs: ['a.js'], expected: 'fix', verify: 'a.test.cjs' };
  for (const patch of [{recipe:'constructor'}, {recipe:['change']}, {version:'1'}, {version:2}, {catalog:{}}]) assert.throws(() => compile(root, { ...intent, ...patch }));
  const before = fs.readdirSync(root).sort();
  const a = compile(root, makeIntent(intent)), b = compile(root, makeIntent({ ...intent }));
  assert.equal(canonicalize(a), canonicalize(b)); assert.deepEqual(fs.readdirSync(root).sort(), before);
  assert.deepEqual(a.ir.stages.map(s => s.id), ['analysis', 'implementation', 'test', 'review']);
  assert.equal(verifyCompilation(root, a).code, 'FV_PLAN_SAT');
  fs.writeFileSync(path.join(root, 'run.json'), canonicalize(a.manifest));
  assert.deepEqual(icm.loadRun(root, 'run.json').data, a.manifest);
  for (const mutate of [x => x.plan.tasks[1].dependsOn = [], x => x.plan.tasks[1].allowedProfiles = ['other'], x => x.plan.tasks[1].worktreeId = 'other', x => x.manifest.stages[1].profile = 'other', x => { x.ir.stages[1].worktreeId = 'other'; x.plan.tasks[1].worktreeId = 'other'; }]) {
    const altered = structuredClone(a); mutate(altered); assert.throws(() => verifyCompilation(root, altered));
  }
});

test('la versione 1 rifiuta requisiti strutturati di DAG e risorse non rappresentabili', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'm0502-unsupported-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'a.js'), 'x'); fs.writeFileSync(path.join(root, 'a.test.cjs'), '');
  const intent = { recipe: 'analysis', version: 1, files: ['a.js'], expected: 'inspect', verify: 'a.test.cjs' };
  for (const [key, value] of Object.entries({ requirements: { stages: [{ id: 'left', reservation: 'scanner' }] }, stages: [], dependsOn: [], reservation: 'scanner' })) {
    assert.throws(() => makeIntent({ ...intent, [key]: value }), new RegExp('Intenzione non supportata: ' + key));
  }
});

test('v2: DAG di lettura esplicito conserva dipendenze e prenotazioni nel piano verificato', t => {
  assert.ok(locateZ3().file, 'Z3 verificato richiesto');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'm0502-dag-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'a.js'), 'x'); fs.writeFileSync(path.join(root, 'a.test.cjs'), '');
  const intent = { recipe: 'analysis', version: 2, files: ['a.js'], expected: 'inspect', verify: 'a.test.cjs', stages: [
    { id: 'one', dependsOn: [], reservation: 'device' }, { id: 'two', dependsOn: [], reservation: 'device' }, { id: 'join', dependsOn: ['one', 'two'] },
  ] };
  assert.throws(() => compile(root, intent), /Intenzione non costruita dal validatore/);
  const result = compile(root, makeIntent(intent)), solved = verifyCompilation(root, result);
  assert.deepEqual(result.manifest.stages.map(s => [s.id, s.dependsOn]), intent.stages.map(s => [s.id, s.dependsOn]));
  assert.deepEqual(result.plan.tasks.map(s => [s.taskId, s.dependsOn, s.access, s.reservation]), [['one', [], 'read', 'device'], ['two', [], 'read', 'device'], ['join', ['one', 'two'], 'read', undefined]]);
  assert.equal(solved.code, 'FV_PLAN_SAT');
  const w = solved.witness; assert.ok(w.one.start + 1 <= w.two.start || w.two.start + 1 <= w.one.start);
  assert.ok(w.join.start >= w.one.start + 1 && w.join.start >= w.two.start + 1);
  icm.validateManifest(root, result.manifest);
  assert.deepEqual(icm.loadRun(root, materialize(root, result)).data, result.manifest);
  for (const stages of [[], [{ id: '../bad', dependsOn: [] }], [{ id: 'a', dependsOn: ['b'] }], [{ id: 'a', dependsOn: [] }, { id: 'a', dependsOn: [] }], [{ id: 'a', dependsOn: [], access: 'write' }], [{ id: 'a', dependsOn: [], reservation: '../bad' }]]) assert.throws(() => makeIntent({ ...intent, stages }));
  const changed = structuredClone(result); delete changed.plan.tasks[0].reservation; assert.throws(() => verifyCompilation(root, changed));
});
