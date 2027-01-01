'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), cp = require('node:child_process');
const { compile, materialize } = require('../.claude/routing/factory/compile.cjs');
const icm = require('../.claude/routing/icm.cjs');
const { makeIntent } = require('../.claude/routing/factory/domain.cjs');
const cli = path.resolve(__dirname, '../caronte.cjs');
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'm0503-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const git = (...args) => { const r = cp.spawnSync('git', args, { cwd: root, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); };
  git('init', '-q'); fs.writeFileSync(path.join(root, 'a.js'), 'before\n'); fs.writeFileSync(path.join(root, 'a.test.cjs'), '');
  git('add', '.'); git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'base');
  const intent = { recipe: 'change', version: 1, files: ['a.js'], outputs: ['a.js'], expected: 'fix', verify: 'a.test.cjs' };
  fs.writeFileSync(path.join(root, 'intent.json'), JSON.stringify(intent));
  return { root, intent };
}
function snapshot(root) {
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).flatMap(e => {
    const p = path.join(dir, e.name); if (e.isDirectory()) return walk(p);
    return [[path.relative(root, p), fs.readFileSync(p).toString('base64')]];
  });
  return walk(root);
}
test('preview CLI: diff HEAD, capacità e nessuna scrittura persistente anche in .git', t => {
  const { root } = fixture(t); fs.writeFileSync(path.join(root, 'a.js'), 'after\n');
  const before = snapshot(root), result = cp.spawnSync(process.execPath, [cli, 'factory', 'preview', 'intent.json'], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr); const value = JSON.parse(result.stdout);
  assert.match(value.diff, /-before/); assert.match(value.diff, /\+after/); assert.match(value.revision, /^[a-f0-9]{40,64}$/);
  assert.deepEqual(value.capabilities, ['read', 'write', 'test', 'review']); assert.equal(value.plan.tasks.length, 4);
  assert.deepEqual(snapshot(root), before);
});
test('due processi materializzano simultaneamente: un solo vincitore senza sovrascrittura', async t => {
  const { root } = fixture(t);
  const run = () => new Promise(resolve => { const p = cp.spawn(process.execPath, [cli, 'factory', 'materialize', 'intent.json'], { cwd: root }); let out = '', err = ''; p.stdout.on('data', x => out += x); p.stderr.on('data', x => err += x); p.on('close', code => resolve({ code, out, err })); });
  const results = await Promise.all([run(), run()]); assert.deepEqual(results.map(x => x.code).sort(), [0, 1]);
  assert.match(results.find(x => x.code).err, /EEXIST/);
  const name = results.find(x => !x.code).out.trim(); assert.equal(icm.loadRun(root, name).data.stages.length, 4);
});
test('handoff e catena manuale equivalente usano gate e check ICM identici', t => {
  const { root, intent } = fixture(t); const built = compile(root, makeIntent(intent));
  const generated = icm.loadRun(root, materialize(root, built));
  const base = built.base, snapshotFile = base + '/inputs/0.snapshot';
  const reportVerify = output => ({ command: 'node', args: ['-e', "const fs=require('node:fs');if(!fs.readFileSync(process.argv[1]).length)process.exit(1)", output] });
  const makeStage = (id, dependsOn, output, profile, cls, verify) => ({ id, contract: base + '/' + id + '/CONTEXT.md', inputs: [snapshotFile], outputs: [output], dependsOn, profile, class: cls, verify });
  const nodeTest = { command: 'node', args: ['--test', 'a.test.cjs'] };
  const manualManifest = { version: 1, runId: 'manual-equivalent', objective: 'fix', formalPlan: base + '/plan.json', stages: [
    makeStage('analysis', [], base + '/analysis/output.md', 'ricerca-haiku', 'ricerca', reportVerify(base + '/analysis/output.md')),
    makeStage('implementation', ['analysis'], 'a.js', 'implementazione-sonnet', 'sviluppo', nodeTest),
    makeStage('test', ['implementation'], base + '/test/output.md', 'implementazione-sonnet', 'sviluppo', nodeTest),
    makeStage('review', ['test'], base + '/review/output.md', 'ricerca-haiku', 'ricerca', reportVerify(base + '/review/output.md')),
  ] };
  assert.deepEqual(manualManifest.stages, built.manifest.stages);
  const manualName = base + '/manual.json'; fs.writeFileSync(path.join(root, manualName), JSON.stringify(manualManifest));
  const manual = icm.loadRun(root, manualName);
  for (const run of [generated, manual]) {
    assert.throws(() => icm.gate(run, 'implementation'), /BLOCCATO/);
    fs.writeFileSync(path.join(root, built.base, 'analysis/output.md'), 'analysis');
    assert.equal(icm.check(run, 'analysis').status, 'pass');
    assert.equal(icm.check(run, 'implementation').status, 'pass');
    fs.writeFileSync(path.join(root, built.base, 'test/output.md'), 'test'); assert.equal(icm.check(run, 'test').status, 'pass');
    fs.writeFileSync(path.join(root, built.base, 'review/output.md'), 'review'); assert.equal(icm.check(run, 'review').status, 'pass');
    assert.ok(run.data.stages.every(s => icm.valid(run, s.id).ok));
    fs.chmodSync(path.join(root, built.base, 'inputs/0.snapshot'), 0o644);
    fs.writeFileSync(path.join(root, built.base, 'inputs/0.snapshot'), 'tampered');
    assert.equal(icm.valid(run, 'review').ok, false);
    fs.writeFileSync(path.join(root, built.base, 'inputs/0.snapshot'), 'before\n');
  }
});
