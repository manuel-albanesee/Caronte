const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
// Isolate from the developer's own Caronte installation.
delete process.env.CARONTE_ECC_FULL;
delete process.env.CARONTE_DELEGATION;
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ptc install config-'));
test.after(() => fs.rmSync(process.env.CLAUDE_CONFIG_DIR, { recursive: true, force: true }));
const { install, kitAsset } = require('../install.cjs');

const kit = path.resolve(__dirname, '..');
const runnerRel = 'tools/ptc-local/ptc-local.cjs';
const skillRel = '.claude/skills/ptc-locale/SKILL.md';

function temporary(t, prefix = 'ptc install-') {
  const p = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(p, { recursive: true, force: true }));
  return p;
}
const read = (root, rel) => fs.readFileSync(path.join(root, rel));

test('kitAsset ammette il prefisso tools/ptc-local/ e i due asset extra', () => {
  assert.equal(kitAsset(runnerRel), true);
  for (const rel of ['tools/ub-quality/ub-quality.cjs', 'docs/Caronte_Autopilota.md']) assert.equal(kitAsset(rel), true, rel);
  for (const rel of ['tools/ub-quality/other.cjs', 'docs/Altro.md', 'tools/ptc-poc/ptc-runner.cjs',
    'tests/ptc-local.test.cjs', 'tools/ptc-localx/a.cjs']) assert.equal(kitAsset(rel), false, rel);
});

test('kitAsset esclude i dati generati sotto tools/ptc-local/', () => {
  for (const rel of ['tools/ptc-local/fixtures/a.json', 'tools/ptc-local/x/fixtures/a.json',
    'tools/ptc-local/reports/r.md', 'tools/ptc-local/attempts.jsonl', 'tools/ptc-local/sub/run.log',
    'tools/ptc-local/bench.report.json']) assert.equal(kitAsset(rel), false, rel);
  assert.equal(kitAsset('tools/ptc-local/recipes.cjs'), true);
});

test('installazione: runner e skill identici al kit, plan di esempio valido, matcher con Bash', t => {
  const root = temporary(t);
  install(root, false, null, true);
  assert.deepEqual(read(root, runnerRel), fs.readFileSync(path.join(kit, runnerRel)));
  assert.deepEqual(read(root, skillRel), fs.readFileSync(path.join(kit, skillRel)));
  const plan = /```json\n([\s\S]*?)\n```/.exec(read(root, skillRel).toString('utf8'))[1];
  const result = spawnSync(process.execPath, [runnerRel, '--validate', '-'], { cwd: root, input: plan, encoding: 'utf8', timeout: 15000 });
  assert.equal(result.status, 0, result.stderr + result.stdout);
  const settings = JSON.parse(read(root, '.claude/settings.local.json').toString('utf8'));
  const budget = settings.hooks.PreToolUse.find(entry => JSON.stringify(entry).includes('coordinator-budget'));
  assert.ok(new RegExp(budget.matcher).test('Bash'));
  assert.deepEqual(install(root, false, null, true).changed, []);
});

test('runner personalizzato: conflitto e nessuna modifica', t => {
  const root = temporary(t);
  fs.mkdirSync(path.join(root, 'tools/ptc-local'), { recursive: true });
  fs.writeFileSync(path.join(root, runnerRel), 'personalizzato');
  assert.throws(() => install(root), /Conflitto, file personalizzato: tools\/ptc-local\/ptc-local\.cjs/);
  assert.equal(read(root, runnerRel).toString('utf8'), 'personalizzato');
  assert.equal(fs.existsSync(path.join(root, 'CLAUDE.md')), false);
});

test('aggiornamento da revisione Git: porta il runner, non tests/', t => {
  const copy = temporary(t, 'ptc kit copy-');
  fs.cpSync(kit, copy, { recursive: true, dereference: true, filter: src => !['.git', 'node_modules', 'target'].includes(path.basename(src)) });
  const git = (...args) => {
    const r = spawnSync('git', ['-C', copy, '-c', 'user.name=T', '-c', 'user.email=t@example.com', '-c', 'core.autocrlf=false', ...args], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  };
  git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'fixture');
  const { installFromCheckout } = require(path.join(copy, 'auto-update.cjs'));
  const root = temporary(t);
  installFromCheckout(root, false, null, true);
  assert.deepEqual(read(root, runnerRel), fs.readFileSync(path.join(kit, runnerRel)));
  assert.equal(fs.existsSync(path.join(root, 'tests')), false);
});
