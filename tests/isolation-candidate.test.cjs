'use strict';
// Copia candidata e hook enforce-worker in modalità isolata (fase ICM 29_candidato_enforce).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

// Radice temporanea unica del file: ogni fixture vive qui sotto e a fine file la radice deve essere vuota.
const TEST_TMP_ROOT = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'caronte-candidate-root-'));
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

// Repository temporaneo con un commit, cartella di lavoro dei candidati e config fuori dal repository.
function fixture(t, { files = ['src.txt'] } = {}) {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(TEST_TMP_ROOT, 'fx-')));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const repo = path.join(base, 'repo'), work = path.join(base, 'work'), config = path.join(base, 'config');
  for (const dir of [repo, work, config]) fs.mkdirSync(dir);
  git(repo, ['init', '-q']);
  fs.writeFileSync(path.join(repo, 'src.txt'), 'src\n');
  fs.writeFileSync(path.join(repo, 'other.txt'), 'other\n');
  fs.writeFileSync(path.join(repo, 'CLAUDE.md'), 'regole\n');
  fs.writeFileSync(path.join(repo, '.env'), 'SEGRETO=1\n');
  fs.writeFileSync(path.join(repo, 'cand.test.cjs'), "require('node:test').test('ok', () => {});\n");
  git(repo, ['add', '-A']);
  git(repo, ['commit', '-q', '-m', 'base']);
  // Backend simulato ammesso solo dalle settings del progetto (file non tracciato).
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
// Crea il piano; ritorna il risultato grezzo del processo.
function planRaw(fx, env, over = {}) {
  const spec = { profile: 'implementazione-sonnet', files: fx.files, tests: TESTS, criteria: CRITERIA, ...over };
  const specFile = path.join(fx.base, 'plan-' + Math.random().toString(36).slice(2) + '.json');
  fs.writeFileSync(specFile, JSON.stringify(spec));
  return cli(fx, ['plan', specFile], env);
}
function plan(fx, env, over) {
  const r = planRaw(fx, env, over);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const out = JSON.parse(r.stdout);
  const planJson = JSON.parse(fs.readFileSync(path.join(fx.state, out.id, 'plan.json'), 'utf8'));
  return { ...out, planJson };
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

// Piano isolato pronto, con delega aperta (grant senza agent: il primo evento ammesso lo lega).
function isolatedReady(t, opts) {
  const fx = fixture(t, opts), env = envFor(fx, { isolated: true });
  const p = plan(fx, env);
  grant(fx, p.id);
  return { fx, env, p, cand: p.candidateDir };
}

test('C1 isolated-delivery.cjs riesporta exportCommit e digestTree', () => {
  const mod = require('../isolated-delivery.cjs');
  assert.equal(typeof mod.exportCommit, 'function');
  assert.equal(typeof mod.digestTree, 'function');
  assert.equal(mod.exportCommit, require('../isolation.cjs').exportCommit);
  assert.equal(mod.digestTree, require('../isolation.cjs').digestTree);
});

test('V10a senza isolamento: piano senza chiave isolation, Edit sul file reale ammesso', t => {
  const fx = fixture(t), env = envFor(fx);
  const p = plan(fx, env);
  assert.equal('isolation' in p.planJson, false);
  assert.equal(p.candidateDir, undefined);
  grant(fx, p.id);
  allowed(runHook(fx, env, asWorker('Edit', { file_path: path.join(fx.repo, 'src.txt') })));
});

test('V10b isolamento: Edit sul file reale negato, nella copia candidata ammesso; la copia è fuori dal repo e senza .env', t => {
  const { fx, env, p, cand } = isolatedReady(t);
  assert.ok(p.planJson.isolation, 'il piano deve avere la chiave isolation');
  assert.equal(path.relative(fx.repo, cand).startsWith('..'), true, 'copia fuori dal repo');
  assert.equal(path.relative(fx.work, cand).startsWith('..'), false, 'copia sotto CARONTE_ISOLATION_WORK');
  assert.equal(fs.readFileSync(path.join(cand, 'src.txt'), 'utf8'), 'src\n');
  assert.equal(fs.existsSync(path.join(cand, '.env')), false, 'la copia non contiene .env');
  denied(runHook(fx, env, asWorker('Edit', { file_path: path.join(fx.repo, 'src.txt') })));
  allowed(runHook(fx, env, asWorker('Edit', { file_path: path.join(cand, 'src.txt') })));
});

test('V10c modulo manomesso: piano e Edit negati (fail-closed)', t => {
  const fx = fixture(t);
  const bad = envFor(fx, { isolated: true, extra: { CARONTE_ISOLATION_MODULE_SHA256: 'a'.repeat(64) } });
  const r = planRaw(fx, bad);
  assert.notEqual(r.status, 0, 'il piano deve fallire');
  assert.deepEqual(fs.readdirSync(fx.work), [], 'nessuna copia lasciata');
  // Piano valido creato con modulo integro, poi impronta manomessa al momento dell'Edit.
  const good = envFor(fx, { isolated: true });
  const p = plan(fx, good);
  grant(fx, p.id);
  denied(runHook(fx, bad, asWorker('Edit', { file_path: path.join(p.candidateDir, 'src.txt') })));
});

test('V10d isolamento disattivato a metà consegna: Edit negato', t => {
  const { fx, p, cand } = isolatedReady(t);
  const off = envFor(fx);
  denied(runHook(fx, off, asWorker('Edit', { file_path: path.join(cand, 'src.txt') })));
  denied(runHook(fx, off, asWorker('Edit', { file_path: path.join(fx.repo, 'src.txt') })));
  assert.ok(p.id);
});

test('V02 reviewer in isolamento: Edit e Write sulla copia negati', t => {
  const { fx, env, cand } = isolatedReady(t);
  for (const tool of ['Edit', 'Write']) {
    denied(runHook(fx, env, asWorker(tool, { file_path: path.join(cand, 'src.txt') }, 'ricerca-haiku', 'r1')));
  }
});

test('V02 implementer: file della copia fuori da spec.files e stato .git negati', t => {
  const { fx, env, cand } = isolatedReady(t);
  denied(runHook(fx, env, asWorker('Edit', { file_path: path.join(cand, 'other.txt') })));
  denied(runHook(fx, env, asWorker('Write', { file_path: path.join(fx.gitDir, 'claude-routing-work', 'x.json') })));
  denied(runHook(fx, env, asWorker('Write', { file_path: path.join(fx.gitDir, 'config') })));
});

test('perimetro: percorso con .. negato', t => {
  const { fx, env, cand } = isolatedReady(t);
  denied(runHook(fx, env, asWorker('Edit', { file_path: path.join(cand, '..', 'src.txt') })));
  denied(runHook(fx, env, asWorker('Edit', { file_path: path.join(cand, '..', '..', 'repo', 'src.txt') })));
});

test('perimetro: symlink nella copia negato', t => {
  const { fx, env, cand } = isolatedReady(t);
  const outside = path.join(fx.base, 'fuori.txt');
  fs.writeFileSync(outside, 'fuori\n');
  fs.rmSync(path.join(cand, 'src.txt'));
  try { fs.symlinkSync(outside, path.join(cand, 'src.txt')); }
  catch (error) { t.skip('symlink non consentiti su questo sistema: ' + error.code); return; }
  denied(runHook(fx, env, asWorker('Edit', { file_path: path.join(cand, 'src.txt') })));
  assert.equal(fs.readFileSync(outside, 'utf8'), 'fuori\n');
});

test('perimetro: Edit su .env negato e la copia non lo contiene; Grep e Read su .env e .git negati', t => {
  const { fx, env, cand } = isolatedReady(t);
  denied(runHook(fx, env, asWorker('Edit', { file_path: path.join(cand, '.env') })));
  assert.equal(fs.existsSync(path.join(cand, '.env')), false);
  denied(runHook(fx, env, asWorker('Read', { file_path: path.join(fx.repo, '.env') })));
  denied(runHook(fx, env, asWorker('Grep', { pattern: 'SEGRETO', path: path.join(fx.repo, '.env') })));
  denied(runHook(fx, env, asWorker('Read', { file_path: path.join(fx.gitDir, 'config') })));
  denied(runHook(fx, env, asWorker('Grep', { pattern: 'x', path: fx.gitDir })));
  denied(runHook(fx, env, asWorker('Glob', { pattern: '*', path: path.join(fx.gitDir, 'claude-routing-work') })));
  allowed(runHook(fx, env, asWorker('Read', { file_path: path.join(cand, 'src.txt') })));
});

test('piano isolato: senza test o senza criteri è un errore e non lascia copie', t => {
  const fx = fixture(t), env = envFor(fx, { isolated: true });
  const noTests = planRaw(fx, env, { tests: [], noTestsReason: 'nessun test' });
  assert.notEqual(noTests.status, 0);
  assert.match(noTests.stderr + noTests.stdout, /test mirato/);
  const noCriteria = planRaw(fx, env, { criteria: undefined });
  assert.notEqual(noCriteria.status, 0);
  assert.match(noCriteria.stderr + noCriteria.stdout, /criteri/);
  const emptyCriteria = planRaw(fx, env, { criteria: [] });
  assert.notEqual(emptyCriteria.status, 0);
  assert.deepEqual(fs.readdirSync(fx.work), []);
});

test('piano isolato: file protetto o segreto è un errore', t => {
  const fx = fixture(t), env = envFor(fx, { isolated: true });
  for (const name of ['CLAUDE.md', '.env']) {
    const r = planRaw(fx, env, { files: [name] });
    assert.notEqual(r.status, 0, name);
    assert.match(r.stderr + r.stdout, /protetto o segreto/, name);
  }
  assert.deepEqual(fs.readdirSync(fx.work), []);
});

test('piano isolato: file con modifiche non committate è un errore', t => {
  const fx = fixture(t), env = envFor(fx, { isolated: true });
  fs.writeFileSync(path.join(fx.repo, 'src.txt'), 'modificato\n');
  const r = planRaw(fx, env);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr + r.stdout, /non committate/);
  assert.deepEqual(fs.readdirSync(fx.work), []);
});

test('remove cancella solo i file di spec.files nella copia', t => {
  const { fx, env, p, cand } = isolatedReady(t, { files: ['src.txt'] });
  grant(fx, p.id, 'w1');
  const out = cli(fx, ['remove', p.id, 'other.txt'], env);
  assert.notEqual(out.status, 0, 'other.txt non è nel piano');
  assert.equal(fs.existsSync(path.join(cand, 'other.txt')), true);
  const ok = cli(fx, ['remove', p.id, 'src.txt'], env);
  assert.equal(ok.status, 0, ok.stderr + ok.stdout);
  assert.equal(JSON.parse(ok.stdout).removed, true);
  assert.equal(fs.existsSync(path.join(cand, 'src.txt')), false);
  assert.equal(fs.existsSync(path.join(cand, 'other.txt')), true);
  assert.equal(fs.readFileSync(path.join(fx.repo, 'src.txt'), 'utf8'), 'src\n', 'il file reale resta intatto');
  // Il comando di cancellazione ammesso al worker è solo quello del piano, dalla root.
  allowed(runHook(fx, env, asWorker('Bash', { command: 'node .claude/routing/delivery.cjs remove ' + p.id + ' src.txt' })));
  denied(runHook(fx, env, asWorker('Bash', { command: 'node .claude/routing/delivery.cjs remove ' + p.id + ' other.txt' })));
});

test('nessuna cartella residua nella radice temporanea', () => {
  // Le fixture si rimuovono in t.after: a questo punto la radice del file deve essere vuota.
  assert.deepEqual(fs.readdirSync(TEST_TMP_ROOT), []);
});
