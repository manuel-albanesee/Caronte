'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeIntent } = require('../.claude/routing/factory/domain.cjs');
const { RECIPES, validateIntent } = require('../.claude/routing/factory/recipes.cjs');
test('catalogo analisi solo lettura e modifica con test e output obbligatori', () => {
  assert.deepEqual(RECIPES.analysis.capabilities, ['read']);
  assert.doesNotThrow(() => validateIntent({ recipe: 'analysis', version: 1, files: ['a'], expected: 'rapporto', verify: 'verifica' }));
  const change = { recipe: 'change', version: 1, files: ['a'], expected: 'correzione', verify: 'test', outputs: ['b'] };
  assert.doesNotThrow(() => validateIntent(change));
  for (const key of ['verify', 'outputs']) { const bad = { ...change }; delete bad[key]; assert.throws(() => validateIntent(bad)); }
  assert.throws(() => validateIntent({ ...change, version: 2 }));
  assert.throws(() => validateIntent({ ...change, capability: 'admin' }));
});

test('compilazione deterministica, anteprima senza scritture e materializzazione esclusiva', t => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const { compile, materialize } = require('../.claude/routing/factory/compile.cjs');
  const { loadRun } = require('../.claude/routing/icm.cjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, '.icm')); fs.writeFileSync(path.join(root, 'a.js'), 'x'); fs.writeFileSync(path.join(root, 'a.test.cjs'), '');
  const intent = { recipe: 'change', version: 1, files: ['a.js'], expected: 'correzione', verify: 'a.test.cjs', outputs: ['a.js'] };
  assert.throws(() => compile(root, intent), /non costruita/);
  const a = compile(root, makeIntent(intent)), b = compile(root, makeIntent(intent));
  assert.deepEqual(a, b); assert.equal(a.manifest.stages[0].verify.args[0], '-e'); assert.deepEqual(fs.readdirSync(path.join(root, '.icm')), []);
  const name = materialize(root, a); assert.equal(loadRun(root, name).data.stages.length, 4);
  assert.throws(() => materialize(root, b), /EEXIST/);
  assert.throws(() => compile(root, makeIntent({ ...intent, verify: '../outside.test.cjs' })));
});

test('la modifica della sorgente non altera lo snapshot dell’analisi', t => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const { compile, materialize } = require('../.claude/routing/factory/compile.cjs');
  const { loadRun, check, valid } = require('../.claude/routing/icm.cjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-chain-')); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, '.icm')); fs.writeFileSync(path.join(root, 'a.js'), 'before'); fs.writeFileSync(path.join(root, 'a.test.cjs'), '');
  const result = compile(root, makeIntent({ recipe: 'change', version: 1, files: ['a.js'], expected: 'modifica', verify: 'a.test.cjs', outputs: ['a.js'] }));
  const run = loadRun(root, materialize(root, result));
  fs.writeFileSync(path.join(root, result.base, 'analysis/output.md'), 'rapporto');
  check(run, 'analysis'); fs.writeFileSync(path.join(root, 'a.js'), 'after');
  assert.equal(valid(run, 'analysis').ok, true); check(run, 'implementation');
  assert.equal(valid(run, 'implementation').ok, true);
  assert.equal(fs.readFileSync(path.join(root, result.base, 'inputs/0.snapshot'), 'utf8'), 'before');
  const stale = compile(root, makeIntent({ recipe: 'analysis', version: 1, files: ['a.js'], expected: 'rapporto', verify: 'a.test.cjs' }));
  fs.writeFileSync(path.join(root, 'a.js'), 'changed again');
  assert.throws(() => materialize(root, stale), /input modificato/);
});

test('CLI anteprima e materializzazione: processi reali', t => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), cp = require('node:child_process');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-cli-')); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  assert.equal(cp.spawnSync('git', ['init', '-q', root]).status, 0);
  cp.spawnSync('git', ['-C', root, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '--allow-empty', '-qm', 'base']);
  fs.writeFileSync(path.join(root, 'a.js'), 'x'); fs.writeFileSync(path.join(root, 'a.test.cjs'), '');
  const file = path.join(root, 'intent.json'); fs.writeFileSync(file, JSON.stringify({ recipe: 'analysis', version: 1, files: ['a.js'], expected: 'rapporto', verify: 'a.test.cjs' }));
  const command = path.resolve(__dirname, '../caronte.cjs');
  const run = action => cp.spawnSync(process.execPath, [command, 'factory', action, file], { cwd: root, encoding: 'utf8' });
  const preview = run('preview'); assert.equal(preview.status, 0, preview.stderr); const parsed = JSON.parse(preview.stdout);
  assert.match(parsed.revision, /^[0-9a-f]{40}$/); assert.equal(fs.existsSync(path.join(root, '.icm')), false);
  const done = run('materialize'); assert.equal(done.status, 0, done.stderr); assert.ok(fs.existsSync(path.join(root, done.stdout.trim())));
  assert.notEqual(run('materialize').status, 0);
});
