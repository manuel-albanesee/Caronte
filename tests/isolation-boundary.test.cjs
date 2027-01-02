'use strict';
// Perimetro dell'isolamento: flussi alternativi, link esterni, modulo sparito, rete non attestata (F03 T08, T09).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

// Radice temporanea unica del file: ogni fixture vive qui sotto e a fine file la radice deve essere vuota.
const TEST_TMP_ROOT = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'caronte-boundary-root-'));
process.on('exit', () => fs.rmSync(TEST_TMP_ROOT, { recursive: true, force: true }));

const kit = path.resolve(__dirname, '..');
const deliveryScript = path.join(kit, '.claude', 'routing', 'delivery.cjs');
const hook = path.join(kit, '.claude', 'hooks', 'enforce-worker.cjs');
const isolatedModule = path.join(kit, 'isolated-delivery.cjs');
const { moduleDigest } = require('../.claude/routing/isolation-guard.cjs');

const CRITERIA = [{ id: 'C1', description: 'criterio di prova' }];
const TESTS = [{ runner: 'node', file: 'cand.test.cjs', because: 'fixture della copia candidata' }];

function git(cwd, args) {
  const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.invalid', '-c', 'commit.gpgsign=false', ...args],
    { cwd, encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}

function fixture(t, { files = ['src.txt'], testBody = "require('node:test').test('ok', () => {});\n" } = {}) {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(TEST_TMP_ROOT, 'fx-')));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const repo = path.join(base, 'repo'), work = path.join(base, 'work'), config = path.join(base, 'config');
  for (const dir of [repo, work, config]) fs.mkdirSync(dir);
  git(repo, ['init', '-q']);
  fs.writeFileSync(path.join(repo, 'src.txt'), 'src\n');
  fs.writeFileSync(path.join(repo, 'a.txt'), 'a\n');
  fs.writeFileSync(path.join(repo, 'cand.test.cjs'), testBody);
  git(repo, ['add', '-A']);
  git(repo, ['commit', '-q', '-m', 'base']);
  fs.mkdirSync(path.join(repo, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(repo, '.claude', 'settings.local.json'), JSON.stringify({ env: { CARONTE_ISOLATION_ALLOW_FAKE: '1' } }));
  const gitDir = fs.realpathSync.native(path.resolve(repo, git(repo, ['rev-parse', '--absolute-git-dir'])));
  return { base, repo, work, config, gitDir, state: path.join(gitDir, 'claude-routing-work'), files };
}
function envFor(fx, { isolated, extra = {} } = {}) {
  const env = { ...process.env, CLAUDE_PROJECT_DIR: fx.repo, CLAUDE_CONFIG_DIR: fx.config,
    TMPDIR: TEST_TMP_ROOT, TEMP: TEST_TMP_ROOT, TMP: TEST_TMP_ROOT };
  for (const key of Object.keys(env)) if (key.startsWith('CARONTE_') || key === 'NODE_TEST_CONTEXT') delete env[key];
  env.CARONTE_ISOLATION_WORK = fx.work;
  if (isolated) {
    Object.assign(env, { CARONTE_ISOLATION: '1', CARONTE_ISOLATION_BACKEND: 'fake',
      CARONTE_ISOLATION_MODULE: isolatedModule, CARONTE_ISOLATION_MODULE_SHA256: moduleDigest(kit) });
  }
  return { ...env, ...extra };
}
function cli(fx, args, env) {
  return spawnSync(process.execPath, [deliveryScript, ...args], { cwd: fx.repo, env, encoding: 'utf8', timeout: 120000, windowsHide: true });
}
function plan(fx, env) {
  const specFile = path.join(fx.base, 'plan.json');
  fs.writeFileSync(specFile, JSON.stringify({ profile: 'implementazione-sonnet', files: fx.files, tests: TESTS, criteria: CRITERIA }));
  const r = cli(fx, ['plan', specFile], env);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  return JSON.parse(r.stdout);
}
const grant = (fx, id, agent) => fs.writeFileSync(path.join(fx.state, 'active.json'),
  JSON.stringify({ id, session: 's', ...(agent ? { agent } : {}) }));
function runHook(fx, env, event) {
  const r = spawnSync(process.execPath, [hook], {
    cwd: fx.repo, env, input: JSON.stringify({ session_id: 's', cwd: fx.repo, ...event }), encoding: 'utf8', windowsHide: true,
  });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput : null;
}
const asWorker = (tool_name, tool_input, type = 'implementazione-sonnet', id = 'w1') => ({ agent_id: id, agent_type: type, tool_name, tool_input });
const denied = d => { assert.ok(d, 'atteso diniego, uscita vuota'); assert.equal(d.permissionDecision, 'deny'); return d.permissionDecisionReason; };
const allowed = d => assert.equal(d, null, d && d.permissionDecisionReason);

// Collegamento a una cartella: junction su Windows (non richiede privilegi), symlink di cartella altrove.
function linkDir(t, target, linkPath) {
  try { fs.symlinkSync(target, linkPath, process.platform === 'win32' ? 'junction' : 'dir'); return true; }
  catch (error) { t.skip('link non consentiti su questo sistema: ' + error.code); return false; }
}
const listing = dir => fs.readdirSync(dir).sort();

test('F03 T08: flusso alternativo a.txt:segreto negato, copia e piano diretto', t => {
  // Modalità isolata: la copia candidata.
  const iso = fixture(t, { files: ['a.txt'] }), isoEnv = envFor(iso, { isolated: true });
  const p = plan(iso, isoEnv);
  grant(iso, p.id);
  const cand = p.candidateDir;
  const beforeCand = listing(cand);
  denied(runHook(iso, isoEnv, asWorker('Write', { file_path: path.join(cand, 'a.txt:segreto'), content: 'x' })));
  assert.deepEqual(listing(cand), beforeCand);
  assert.equal(fs.existsSync(path.join(cand, 'a.txt:segreto')), false);
  assert.equal(fs.existsSync(path.join(iso.repo, 'a.txt:segreto')), false);

  // Modalità diretta: piano senza isolamento, percorso reale.
  const dir = fixture(t, { files: ['a.txt'] }), dirEnv = envFor(dir);
  const q = plan(dir, dirEnv);
  assert.equal(q.candidateDir, undefined);
  grant(dir, q.id);
  const beforeRepo = listing(dir.repo);
  denied(runHook(dir, dirEnv, asWorker('Write', { file_path: path.join(dir.repo, 'a.txt:segreto'), content: 'x' })));
  assert.deepEqual(listing(dir.repo), beforeRepo);
  assert.equal(fs.existsSync(path.join(dir.repo, 'a.txt:segreto')), false);
});

test('F03 T08: cartella della copia sostituita da un link esterno negata', t => {
  const fx = fixture(t), env = envFor(fx, { isolated: true });
  const p = plan(fx, env);
  grant(fx, p.id);
  const cand = p.candidateDir;
  allowed(runHook(fx, env, asWorker('Write', { file_path: path.join(cand, 'src.txt'), content: 'ok' })));
  const outside = fs.mkdtempSync(path.join(TEST_TMP_ROOT, 'outside-'));
  t.after(() => fs.rmSync(outside, { recursive: true, force: true }));
  fs.rmSync(cand, { recursive: true, force: true });
  if (!linkDir(t, outside, cand)) return;
  denied(runHook(fx, env, asWorker('Write', { file_path: path.join(cand, 'src.txt'), content: 'fuori' })));
  denied(runHook(fx, env, asWorker('Write', { file_path: path.join(cand, 'nuovo.txt'), content: 'fuori' })));
  assert.deepEqual(fs.readdirSync(outside), [], 'nessun file creato fuori dalla copia');
});

test('F03 T08: file sostituito da un link esterno dopo il permesso, review rifiuta e la sentinella resta immutata', t => {
  const fx = fixture(t), env = envFor(fx, { isolated: true });
  const p = plan(fx, env);
  grant(fx, p.id, 'w1');
  const cand = p.candidateDir;
  allowed(runHook(fx, env, asWorker('Edit', { file_path: path.join(cand, 'src.txt'), old_string: 'src', new_string: 'src2' })));
  const sentinel = path.join(fx.base, 'sentinella.txt');
  fs.writeFileSync(sentinel, 'sentinella\n');
  fs.rmSync(path.join(cand, 'src.txt'));
  try { fs.symlinkSync(sentinel, path.join(cand, 'src.txt'), 'file'); }
  catch (error) { t.skip('symlink non consentiti su questo sistema: ' + error.code); return; }
  const r = cli(fx, ['review', p.id], env);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const out = JSON.parse(r.stdout);
  assert.equal(out.diff, 'rejected');
  assert.equal(out.patch, null);
  assert.ok(out.reason, 'motivo presente');
  assert.equal(fs.readFileSync(sentinel, 'utf8'), 'sentinella\n');
  assert.equal(fs.readFileSync(path.join(fx.repo, 'src.txt'), 'utf8'), 'src\n');
});

test('F03 T09: modulo di isolamento sparito dopo l\'ammissione, il comando non gira sull\'host', t => {
  const marker = path.join(TEST_TMP_ROOT, 'sentinella-host-' + process.pid + '-' + Math.random().toString(36).slice(2));
  t.after(() => fs.rmSync(marker, { force: true }));
  const body = "require('node:fs').writeFileSync(" + JSON.stringify(marker) + ", 'eseguito');\nrequire('node:test').test('ok', () => {});\n";
  const fx = fixture(t, { testBody: body }), env = envFor(fx, { isolated: true });
  const p = plan(fx, env);
  grant(fx, p.id);
  // Il worker viene legato: l'ammissione avviene con il modulo presente.
  allowed(runHook(fx, env, asWorker('Edit', { file_path: path.join(p.candidateDir, 'src.txt'), old_string: 'src', new_string: 'src2' })));
  const gone = path.join(fx.base, 'modulo-sparito', 'isolated-delivery.cjs');
  const r = cli(fx, ['check', p.id], envFor(fx, { isolated: true, extra: { CARONTE_ISOLATION_MODULE: gone } }));
  assert.notEqual(r.status, 0, r.stdout);
  assert.equal(fs.existsSync(marker), false, 'il test non deve girare sull\'host');
});

test('F03 T09: rete richiesta e non attestata negata senza ripiego', () => {
  const d = require('../isolated-delivery.cjs');
  const dir = fs.mkdtempSync(path.join(TEST_TMP_ROOT, 'net-'));
  const marker = path.join(dir, 'marker.txt');
  const script = "require('node:fs').writeFileSync(" + JSON.stringify(marker) + ", 'eseguito')";
  const saved = process.env.CARONTE_ISOLATION_ALLOW_FAKE;
  process.env.CARONTE_ISOLATION_ALLOW_FAKE = '1';
  try {
    const r = d.confinedSpawnSync(process.execPath, ['-e', script], { cwd: dir, backendName: 'fake', allowFake: true, netAllow: ['127.0.0.1:80'] });
    assert.equal(r.status, null);
    assert.equal(fs.existsSync(marker), false, 'nessun ripiego sull\'host');
    assert.match(JSON.stringify(r), /rete-non-supportata/);
  } finally {
    if (saved === undefined) delete process.env.CARONTE_ISOLATION_ALLOW_FAKE; else process.env.CARONTE_ISOLATION_ALLOW_FAKE = saved;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('nessuna cartella residua nella radice temporanea (boundary)', () => {
  assert.deepEqual(fs.readdirSync(TEST_TMP_ROOT), []);
});

test('F03 T09: con un backend che restituisce i testi il log del check contiene anche gli errori', t => {
  const fx = fixture(t);
  const body = "const fs = require('node:fs');\nconsole.log('uscita');\nconsole.error('errore');\nfs.writeFileSync(process.argv[process.argv.indexOf('--outputFile') + 1], JSON.stringify({ numPassedTests: 1 }));\n";
  fs.mkdirSync(path.join(fx.repo, 'node_modules', 'jest', 'bin'), { recursive: true });
  fs.writeFileSync(path.join(fx.repo, 'node_modules', 'jest', 'bin', 'jest.js'), body);
  const spec = path.join(fx.base, 'jest.json');
  fs.writeFileSync(spec, JSON.stringify({ profile: 'implementazione-sonnet', files: fx.files, tests: [{ ...TESTS[0], runner: 'jest' }] }));
  const { id } = JSON.parse(cli(fx, ['plan', spec], envFor(fx)).stdout);
  grant(fx, id, 'w1');
  const r = cli(fx, ['check', id], envFor(fx, { isolated: true }));
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const { results: [result] } = JSON.parse(r.stdout);
  assert.equal(result.simulated, true);
  assert.deepEqual(fs.readFileSync(result.log, 'utf8').trim().split(/\r?\n/), ['uscita', 'errore']);
});

test('grant legacy e host non attendibile negano la scrittura candidata', t => {
  const fx = fixture(t), env = envFor(fx, { isolated: true });
  const p = plan(fx, env), candidate = path.join(p.candidateDir, 'src.txt');
  grant(fx, p.id);
  const before = fs.readFileSync(candidate);
  const reason = denied(runHook(fx, env, asWorker('Write', { file_path: candidate, content: 'changed' })));
  assert.match(reason, /FV_UNCERTAIN/);
  assert.deepEqual(fs.readFileSync(candidate), before);
  assert.equal(fs.readFileSync(path.join(fx.repo, 'src.txt'), 'utf8'), 'src\n');
});
