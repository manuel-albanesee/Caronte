'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { compile, verifyCompilation } = require('../.claude/routing/factory/compile.cjs');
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
    assert.throws(() => compile(root, { ...intent, [key]: value }), new RegExp('Intenzione non supportata: ' + key));
  }
});
