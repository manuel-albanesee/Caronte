'use strict';
// Collegamento opt-in e fail-closed del runner confinato in delivery.cjs e icm.cjs (fase ICM 03_collegamento).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const kit = path.resolve(__dirname, '..');
const icmScript = path.join(kit, '.claude', 'routing', 'icm.cjs');
const deliveryScript = path.join(kit, '.claude', 'routing', 'delivery.cjs');
const isolatedModule = path.join(kit, 'isolated-delivery.cjs');
const CHILD_OUT = 'WIRING_CHILD_STDOUT_OK';

function tmp(prefix) {
  return fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
}
function cleanEnv(project, extra = {}) {
  const env = { ...process.env, CLAUDE_PROJECT_DIR: project };
  for (const k of Object.keys(env)) if (k.startsWith('CARONTE_ISOLATION') || k === 'NODE_TEST_CONTEXT') delete env[k];
  return { ...env, ...extra };
}
function runNode(script, args, cwd, env) {
  return spawnSync(process.execPath, [script, ...args], { cwd, env, encoding: 'utf8', timeout: 120000, windowsHide: true });
}

// Scenari di isolamento: [nome, env aggiuntivo, atteso]
const blockedScenarios = [
  ['2 modulo mancante', { CARONTE_ISOLATION: '1' }, /modulo-isolamento-mancante/],
  ['3a modulo non assoluto', { CARONTE_ISOLATION: '1', CARONTE_ISOLATION_MODULE: 'isolated-delivery.cjs', CARONTE_ISOLATION_BACKEND: 'fake', CARONTE_ISOLATION_ALLOW_FAKE: '1' }, /modulo-isolamento-mancante/],
  ['3b modulo inesistente', { CARONTE_ISOLATION: '1', CARONTE_ISOLATION_MODULE: path.join(os.tmpdir(), 'caronte-non-esiste-' + process.pid + '.cjs'), CARONTE_ISOLATION_BACKEND: 'fake', CARONTE_ISOLATION_ALLOW_FAKE: '1' }, /modulo-isolamento-non-caricabile/],
  ['4 backend mancante', { CARONTE_ISOLATION: '1', CARONTE_ISOLATION_MODULE: isolatedModule }, /backend-mancante/],
  ['6a backend sandlock', { CARONTE_ISOLATION: '1', CARONTE_ISOLATION_MODULE: isolatedModule, CARONTE_ISOLATION_BACKEND: 'sandlock' }, /BLOCCATO/],
  ['6b backend mxc', { CARONTE_ISOLATION: '1', CARONTE_ISOLATION_MODULE: isolatedModule, CARONTE_ISOLATION_BACKEND: 'mxc' }, /BLOCCATO/],
];
const fakeEnv = { CARONTE_ISOLATION: '1', CARONTE_ISOLATION_MODULE: isolatedModule, CARONTE_ISOLATION_BACKEND: 'fake', CARONTE_ISOLATION_ALLOW_FAKE: '1' };

// ---------------------------------------------------------------- ICM
function icmFixture() {
  const dir = tmp('caronte-wiring-icm-');
  fs.mkdirSync(path.join(dir, 'run'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'run', 'CONTEXT.md'), '# contratto\n');
  fs.writeFileSync(path.join(dir, 'run', 'out.txt'), 'output\n');
  const code = `require('fs').writeFileSync('marker.txt','x');console.log('${CHILD_OUT}')`;
  fs.writeFileSync(path.join(dir, 'run', 'run.json'), JSON.stringify({
    version: 1, runId: 'wiring', stages: [{
      id: 's1', dependsOn: [], contract: 'run/CONTEXT.md', inputs: [], outputs: ['run/out.txt'],
      verify: { command: process.execPath, args: ['-e', code], timeoutMs: 60000 },
    }],
  }));
  return { dir, marker: path.join(dir, 'marker.txt'), log: path.join(dir, 'run', '.state-wiring', 's1.log'), state: path.join(dir, 'run', '.state-wiring', 's1.json') };
}
function icmCheck(fx, extra) {
  return runNode(icmScript, ['check', 'run/run.json', 's1'], fx.dir, cleanEnv(fx.dir, extra));
}

test('1 ICM senza opt-in: check passa come prima', () => {
  const fx = icmFixture();
  try {
    const r = icmCheck(fx);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(fs.existsSync(fx.marker), 'il verificatore deve girare');
    assert.equal(JSON.parse(fs.readFileSync(fx.state, 'utf8')).status, 'pass');
  } finally { fs.rmSync(fx.dir, { recursive: true, force: true }); }
});

for (const [name, extra, expected] of blockedScenarios) {
  test(`${name}: ICM fail-closed, verificatore non eseguito`, () => {
    const fx = icmFixture();
    try {
      const r = icmCheck(fx, extra);
      assert.notEqual(r.status, 0, 'il check deve fallire');
      assert.match(r.stderr, /BLOCCATO/);
      assert.match(r.stderr, expected);
      assert.equal(fs.existsSync(fx.marker), false, 'marcatore presente: verificatore eseguito senza confinamento');
      assert.equal(JSON.parse(fs.readFileSync(fx.state, 'utf8')).status, 'fail');
    } finally { fs.rmSync(fx.dir, { recursive: true, force: true }); }
  });
}

test('5 ICM backend fake ammesso: check passa, stdout nel log, ricevuta pass', () => {
  const fx = icmFixture();
  try {
    const r = icmCheck(fx, fakeEnv);
    assert.equal(r.status, 0, r.stderr + r.stdout);
    assert.match(fs.readFileSync(fx.log, 'utf8'), new RegExp(CHILD_OUT));
    assert.equal(JSON.parse(fs.readFileSync(fx.state, 'utf8')).status, 'pass');
  } finally { fs.rmSync(fx.dir, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------- delivery
function git(cwd, args) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}
function deliveryFixture() {
  const dir = tmp('caronte-wiring-del-');
  git(dir, ['init', '-q']);
  fs.writeFileSync(path.join(dir, 'src.txt'), 'src\n');
  fs.writeFileSync(path.join(dir, 'wiring.test.cjs'),
    `const t=require('node:test');const fs=require('node:fs');const path=require('node:path');
t.test('marker',()=>{fs.writeFileSync(path.join(__dirname,'marker.txt'),'x');console.log('${CHILD_OUT}');});\n`);
  const specFile = path.join(dir, 'plan-input.json');
  fs.writeFileSync(specFile, JSON.stringify({
    profile: 'implementazione-sonnet', files: ['src.txt'],
    tests: [{ runner: 'node', file: 'wiring.test.cjs', because: 'fixture di collegamento' }],
  }));
  const p = runNode(deliveryScript, ['plan', specFile], dir, cleanEnv(dir));
  assert.equal(p.status, 0, p.stderr);
  const id = JSON.parse(p.stdout).id;
  const stateDir = path.join(fs.realpathSync.native(path.resolve(dir, git(dir, ['rev-parse', '--absolute-git-dir']))), 'claude-routing-work');
  fs.writeFileSync(path.join(stateDir, 'active.json'), JSON.stringify({ id, session: 'wiring-session', agent: 'wiring-agent' }));
  return { dir, id, marker: path.join(dir, 'marker.txt'), receipt: path.join(stateDir, id, 'test.json') };
}
function deliveryCheck(fx, extra) {
  return runNode(deliveryScript, ['check', fx.id], fx.dir, cleanEnv(fx.dir, extra));
}

test('1 delivery senza opt-in: check passa come prima', () => {
  const fx = deliveryFixture();
  try {
    const r = deliveryCheck(fx);
    assert.equal(r.status, 0, r.stderr + r.stdout);
    assert.ok(fs.existsSync(fx.marker), 'il test deve girare');
    assert.equal(JSON.parse(fs.readFileSync(fx.receipt, 'utf8')).ok, true);
  } finally { fs.rmSync(fx.dir, { recursive: true, force: true }); }
});

for (const [name, extra] of blockedScenarios) {
  test(`${name}: delivery fail-closed, test non eseguito`, () => {
    const fx = deliveryFixture();
    try {
      const r = deliveryCheck(fx, extra);
      assert.notEqual(r.status, 0, 'il check deve fallire');
      assert.equal(fs.existsSync(fx.marker), false, 'marcatore presente: test eseguito senza confinamento');
      const receipt = JSON.parse(fs.readFileSync(fx.receipt, 'utf8'));
      assert.equal(receipt.ok, false);
      assert.equal(receipt.results[0].exitCode, null);
      const log = fs.readFileSync(receipt.results[0].log, 'utf8');
      assert.match(log, /BLOCCATO/);
    } finally { fs.rmSync(fx.dir, { recursive: true, force: true }); }
  });
}

test('5 delivery backend fake ammesso: check passa, stdout nel log, ricevuta pass', () => {
  const fx = deliveryFixture();
  try {
    const r = deliveryCheck(fx, fakeEnv);
    assert.equal(r.status, 0, r.stderr + r.stdout);
    const receipt = JSON.parse(fs.readFileSync(fx.receipt, 'utf8'));
    assert.equal(receipt.ok, true);
    assert.match(fs.readFileSync(receipt.results[0].log, 'utf8'), new RegExp(CHILD_OUT));
  } finally { fs.rmSync(fx.dir, { recursive: true, force: true }); }
});
