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

// ---- Fase 30: check e review isolati (V03 congelamento) ----
const { loadHostKey, validateReceipt } = require('../isolated-delivery.cjs');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const realFiles = (fx, names) => Object.fromEntries(names.map(n => [n, fs.existsSync(path.join(fx.repo, n)) ? fs.readFileSync(path.join(fx.repo, n), 'utf8') : null]));
// Json dell'azione del CLI (check, review e remove stampano un oggetto JSON).
function run(fx, env, action, ...args) {
  const r = cli(fx, [action, ...args], env);
  assert.equal(r.status, 0, action + ': ' + r.stderr + r.stdout);
  return JSON.parse(r.stdout);
}
// Repo con a.txt e b.txt tracciati; c.txt è nel piano ma non esiste in HEAD. Delega aperta con agent.
function v03Ready(t, { tests, files } = {}) {
  const fx = fixture(t, { files: ['a.txt', 'b.txt', 'c.txt'] }), env = envFor(fx, { isolated: true });
  fs.writeFileSync(path.join(fx.repo, 'a.txt'), 'a\n');
  fs.writeFileSync(path.join(fx.repo, 'b.txt'), 'b\n');
  if (tests) for (const [name, body] of Object.entries(tests)) fs.writeFileSync(path.join(fx.repo, name), body(fx));
  git(fx.repo, ['add', 'a.txt', 'b.txt', ...Object.keys(tests || {})]);
  git(fx.repo, ['commit', '-q', '-m', 'v03']);
  const p = plan(fx, env, { ...(files ? { files } : {}),
    ...(tests ? { tests: Object.keys(tests).map(file => ({ runner: 'node', file, because: 'prova' })) } : {}) });
  grant(fx, p.id, 'w1');
  return { fx, env, p, cand: p.candidateDir, dir: path.join(fx.state, p.id) };
}

test('V03 congelamento: review elenca M/D/A, frozen.json e candidate.patch coerenti, albero reale invariato', t => {
  const { fx, env, p, cand, dir } = v03Ready(t);
  const before = realFiles(fx, ['a.txt', 'b.txt', 'c.txt']);
  const porcelain = git(fx.repo, ['status', '--porcelain']);
  fs.writeFileSync(path.join(cand, 'a.txt'), 'a modificato\n');
  fs.writeFileSync(path.join(cand, 'c.txt'), 'c nuovo\n');
  assert.equal(run(fx, env, 'remove', p.id, 'b.txt').removed, true);
  const review = run(fx, env, 'review', p.id);
  assert.deepEqual([...review.changed].sort(), ['a.txt', 'b.txt', 'c.txt']);
  assert.equal(review.isolated, true);
  assert.equal(review.diff, 'present');
  assert.equal(fs.existsSync(path.join(dir, 'candidate.patch')), true);
  assert.equal(path.resolve(review.patch), path.join(dir, 'candidate.patch'));
  const patch = fs.readFileSync(path.join(dir, 'candidate.patch'), 'utf8');
  for (const name of ['a.txt', 'b.txt', 'c.txt']) assert.ok(patch.includes(name), name);
  const frozen = readJson(path.join(dir, 'frozen.json'));
  assert.equal(frozen.baseCommit, git(fx.repo, ['rev-parse', 'HEAD']));
  const by = Object.fromEntries(frozen.files.map(f => [f.path, f]));
  assert.equal(by['a.txt'].status, 'M');
  assert.equal(by['b.txt'].status, 'D');
  assert.equal(by['c.txt'].status, 'A');
  assert.ok(by['a.txt'].preimage && by['a.txt'].postimage && by['a.txt'].preimage !== by['a.txt'].postimage);
  assert.ok(by['b.txt'].preimage && by['b.txt'].postimage === null);
  assert.ok(by['c.txt'].preimage === null && by['c.txt'].postimage);
  assert.equal(frozen.candidateDigest, review.candidateDigest);
  assert.equal(frozen.patchDigest, review.patchDigest);
  // Albero reale invariato.
  assert.deepEqual(realFiles(fx, ['a.txt', 'b.txt', 'c.txt']), before);
  assert.equal(git(fx.repo, ['status', '--porcelain']), porcelain);
  assert.equal(git(fx.repo, ['status', '--porcelain', '--untracked-files=no']), '');
  assert.equal(fs.existsSync(path.join(fx.state, 'active.json')), false, 'la review rilascia la delega');
  assert.deepEqual(fs.readdirSync(dir).filter(n => /^base-/.test(n)), [], 'cartella base rimossa');
});

test('check isolato: ricevuta firmata, test eseguiti nella copia di verifica, cartelle temporanee rimosse', t => {
  const cwdTest = fx => "const assert = require('node:assert/strict');\nconst fs = require('node:fs');\nconst path = require('node:path');\n" +
    "require('node:test').test('cwd', () => {\n  const cwd = fs.realpathSync.native(process.cwd());\n" +
    '  assert.notEqual(cwd, ' + JSON.stringify(fx.repo) + ');\n  assert.match(path.basename(cwd), /^verify-/);\n});\n';
  const { fx, env, p, cand, dir } = v03Ready(t, { tests: { 'cwd.test.cjs': cwdTest } });
  fs.writeFileSync(path.join(cand, 'a.txt'), 'a modificato\n');
  const out = run(fx, env, 'check', p.id);
  assert.equal(out.ok, true, JSON.stringify(out.results));
  assert.equal(out.isolated, true);
  const record = readJson(path.join(dir, 'test.json'));
  assert.equal(record.candidateDigest, out.candidateDigest);
  assert.ok(record.patchDigest);
  assert.equal(record.simulated, true);
  const isoDir = path.join(fx.state, 'isolation');
  const receipts = fs.readdirSync(isoDir).filter(n => new RegExp('^receipt-' + p.id + '-chk-.*\\.json$').test(n));
  assert.equal(receipts.length, 1);
  assert.equal(path.resolve(record.receiptFile), path.join(isoDir, receipts[0]));
  const receipt = readJson(path.join(isoDir, receipts[0]));
  const key = loadHostKey(isoDir);
  const good = validateReceipt(receipt, { expectedCandidateDigest: record.candidateDigest, expectedPatchDigest: record.patchDigest, key, allowSimulated: true });
  assert.equal(good.valid, true, JSON.stringify(good));
  const bad = validateReceipt(receipt, { expectedCandidateDigest: 'f'.repeat(64), expectedPatchDigest: record.patchDigest, key, allowSimulated: true });
  assert.equal(bad.valid, false);
  assert.deepEqual(fs.readdirSync(dir).filter(n => /^(verify|base)-/.test(n)), [], 'verify-* e base-* rimosse');
  assert.equal(fs.readFileSync(path.join(fx.repo, 'a.txt'), 'utf8'), 'a\n');
});

test('review: pass con ricevuta valida e prove simulate; stale dopo un cambio', t => {
  const { fx, env, p, cand } = v03Ready(t);
  fs.writeFileSync(path.join(cand, 'a.txt'), 'a modificato\n');
  run(fx, env, 'check', p.id);
  const pass = run(fx, env, 'review', p.id);
  assert.equal(pass.checks, 'pass');
  assert.equal(pass.freshness, 'current');
  assert.equal(pass.testEvidence.length, 1);
  assert.equal(pass.testEvidence[0].outcome, 'pass');
  assert.equal(pass.testEvidence[0].simulated, true);
  // Candidato cambiato dopo il check: la ricevuta non vale più.
  fs.writeFileSync(path.join(cand, 'a.txt'), 'cambiato ancora\n');
  const stale = run(fx, env, 'review', p.id);
  assert.equal(stale.checks, 'stale');
  assert.equal(stale.freshness, 'obsolete');
});

test('review: simulated true con ricevuta del backend simulato', t => {
  const { fx, env, p, cand } = v03Ready(t);
  fs.writeFileSync(path.join(cand, 'a.txt'), 'a modificato\n');
  run(fx, env, 'check', p.id);
  const out = run(fx, env, 'review', p.id);
  assert.equal(out.simulated, true);
  assert.equal(out.checks, 'pass');
});

test('review: simulated false senza ricevuta dei test', t => {
  const { fx, env, p, cand } = v03Ready(t);
  fs.writeFileSync(path.join(cand, 'a.txt'), 'a modificato\n');
  assert.equal(run(fx, env, 'review', p.id).simulated, false);
});

test('review: senza check il risultato è not-run', t => {
  const { fx, env, p, cand } = v03Ready(t);
  fs.writeFileSync(path.join(cand, 'a.txt'), 'a modificato\n');
  const out = run(fx, env, 'review', p.id);
  assert.equal(out.checks, 'not-run');
  assert.equal(out.freshness, 'unverified');
  assert.deepEqual(out.testEvidence, []);
});

test('review: file fuori da spec.files nella copia è rifiutato e rilascia active.json', t => {
  const { fx, env, p, cand } = v03Ready(t);
  fs.writeFileSync(path.join(cand, 'other.txt'), 'fuori perimetro\n');
  assert.equal(fs.existsSync(path.join(fx.state, 'active.json')), true);
  const out = run(fx, env, 'review', p.id);
  assert.equal(out.diff, 'rejected');
  assert.equal(out.patch, null);
  assert.ok(out.reason, 'motivo presente');
  assert.equal(fs.existsSync(path.join(fx.state, 'active.json')), false);
  assert.equal(fs.readFileSync(path.join(fx.repo, 'other.txt'), 'utf8'), 'other\n');
});

test('nessuna cartella residua nella radice temporanea (fase 30)', () => {
  assert.deepEqual(fs.readdirSync(TEST_TMP_ROOT), []);
});

// ---- Fase 31: apply e discard della consegna isolata (V02 report, V03 apply, V10 enforcing) ----
const indexState = fx => git(fx.repo, ['ls-files', '-s']) + '\n' + git(fx.repo, ['diff', '--cached', '--stat']);
// Piano isolato con M (a), A (c), D (b), check e review eseguiti: pronto per apply.
function applyReady(t) {
  const ctx = v03Ready(t);
  const { fx, env, p, cand } = ctx;
  fs.writeFileSync(path.join(cand, 'a.txt'), 'a modificato\n');
  fs.writeFileSync(path.join(cand, 'c.txt'), 'c nuovo\n');
  assert.equal(run(fx, env, 'remove', p.id, 'b.txt').removed, true);
  assert.equal(run(fx, env, 'check', p.id).ok, true);
  const review = run(fx, env, 'review', p.id);
  assert.equal(review.checks, 'pass');
  return { ...ctx, review, report: { patchDigest: review.patchDigest, candidateDigest: review.candidateDigest,
    verdict: 'APPROVATO', criteria: CRITERIA.map(c => ({ id: c.id, outcome: 'APPROVATO' })) } };
}
function applyCli(ctx, report, { confirm = true, allowSimulated = true } = {}) {
  const file = path.join(ctx.fx.base, 'report-' + Math.random().toString(36).slice(2) + '.json');
  fs.writeFileSync(file, JSON.stringify(report));
  const r = cli(ctx.fx, ['apply', ctx.p.id, file, ...(confirm ? ['--confirm'] : []), ...(allowSimulated ? ['--allow-simulated'] : [])], ctx.env);
  let out = null;
  try { out = JSON.parse(r.stdout); } catch { /* uscita non JSON */ }
  return { status: r.status, out, stderr: r.stderr };
}
const untouched = ctx => {
  assert.deepEqual(realFiles(ctx.fx, ['a.txt', 'b.txt', 'c.txt']), { 'a.txt': 'a\n', 'b.txt': 'b\n', 'c.txt': null });
};

test('V03 apply: file reali uguali ai postimage (M/A/D), indice invariato, apply.json APPLIED, copia rimossa', t => {
  const ctx = applyReady(t);
  const { fx, cand, dir } = ctx;
  const index = indexState(fx);
  assert.equal(fs.existsSync(cand), true);
  const r = applyCli(ctx, ctx.report);
  assert.equal(r.status, 0, r.stderr + JSON.stringify(r.out));
  assert.equal(r.out.status, 'APPLIED');
  assert.deepEqual(realFiles(fx, ['a.txt', 'b.txt', 'c.txt']), { 'a.txt': 'a modificato\n', 'b.txt': null, 'c.txt': 'c nuovo\n' });
  assert.equal(indexState(fx), index, 'indice git invariato');
  assert.equal(readJson(path.join(dir, 'apply.json')).status, 'APPLIED');
  assert.equal(fs.existsSync(cand), false, 'copia candidata rimossa');
});

test('V03 apply senza --allow-simulated: ricevuta simulata rifiutata, repo invariato; con il flag APPLIED', t => {
  const ctx = applyReady(t);
  const denied = applyCli(ctx, ctx.report, { allowSimulated: false });
  assert.notEqual(denied.status, 0, JSON.stringify(denied.out));
  assert.notEqual(denied.out?.status, 'APPLIED');
  if (fs.existsSync(path.join(ctx.dir, 'apply.json'))) {
    assert.notEqual(readJson(path.join(ctx.dir, 'apply.json')).status, 'APPLIED');
  }
  untouched(ctx);
  assert.equal(applyCli(ctx, ctx.report).out.status, 'APPLIED');
});

test('V03 apply ripetuto: NOOP e file reali invariati', t => {
  const ctx = applyReady(t);
  assert.equal(applyCli(ctx, ctx.report).out.status, 'APPLIED');
  const after = realFiles(ctx.fx, ['a.txt', 'b.txt', 'c.txt']);
  const again = applyCli(ctx, ctx.report);
  assert.equal(again.status, 0, again.stderr + JSON.stringify(again.out));
  assert.equal(again.out.status, 'NOOP');
  assert.deepEqual(realFiles(ctx.fx, ['a.txt', 'b.txt', 'c.txt']), after);
});

test('V02 report non approvato: digest alterato, criterio mancante, verdict diverso -> BLOCCATO e repo invariato', t => {
  const ctx = applyReady(t);
  const index = indexState(ctx.fx);
  const variants = {
    'patchDigest alterato': { ...ctx.report, patchDigest: 'f'.repeat(64) },
    'candidateDigest alterato': { ...ctx.report, candidateDigest: 'e'.repeat(64) },
    'criterio mancante': { ...ctx.report, criteria: [] },
    'criterio sconosciuto': { ...ctx.report, criteria: [{ id: 'C9', outcome: 'APPROVATO' }] },
    'verdict diverso': { ...ctx.report, verdict: 'RESPINTO' },
  };
  for (const [name, report] of Object.entries(variants)) {
    const r = applyCli(ctx, report);
    assert.equal(r.status, 1, name);
    assert.equal(r.out.status, 'BLOCCATO', name);
    assert.equal(r.out.category, 'report-non-approvato', name + ': ' + JSON.stringify(r.out));
    untouched(ctx);
    assert.equal(indexState(ctx.fx), index, name);
  }
  assert.equal(fs.existsSync(ctx.cand), true, 'la copia resta dopo un blocco');
});

test('V02 apply senza --confirm: BLOCCATO conferma-mancante, repo invariato', t => {
  const ctx = applyReady(t);
  const r = applyCli(ctx, ctx.report, { confirm: false });
  assert.equal(r.status, 1);
  assert.equal(r.out.status, 'BLOCCATO');
  assert.equal(r.out.category, 'conferma-mancante');
  untouched(ctx);
  assert.equal(fs.existsSync(ctx.cand), true);
});

test('V03 apply con HEAD cambiato dopo il piano: BLOCCATO head-cambiato, repo invariato', t => {
  const ctx = applyReady(t);
  fs.writeFileSync(path.join(ctx.fx.repo, 'other.txt'), 'other cambiato\n');
  git(ctx.fx.repo, ['add', 'other.txt']);
  git(ctx.fx.repo, ['commit', '-q', '-m', 'head nuovo']);
  const r = applyCli(ctx, ctx.report);
  assert.equal(r.status, 1, JSON.stringify(r.out));
  assert.equal(r.out.status, 'BLOCCATO');
  assert.equal(r.out.category, 'head-cambiato');
  untouched(ctx);
});

test('V10 discard: rimuove la copia, libera active.json, albero reale invariato', t => {
  const { fx, env, p, cand } = v03Ready(t);
  fs.writeFileSync(path.join(cand, 'a.txt'), 'a modificato\n');
  assert.equal(fs.existsSync(path.join(fx.state, 'active.json')), true);
  const out = run(fx, env, 'discard', p.id);
  assert.equal(out.discarded, true);
  assert.equal(fs.existsSync(cand), false);
  assert.equal(fs.existsSync(path.join(fx.state, 'active.json')), false);
  assert.deepEqual(realFiles(fx, ['a.txt', 'b.txt', 'c.txt']), { 'a.txt': 'a\n', 'b.txt': 'b\n', 'c.txt': null });
  assert.equal(git(fx.repo, ['status', '--porcelain', '--untracked-files=no']), '');
});

test('V10 discard e apply su piano non isolato: errore e nulla di rimosso', t => {
  const fx = fixture(t), env = envFor(fx);
  const p = plan(fx, env);
  const d = cli(fx, ['discard', p.id], env);
  assert.equal(d.status, 1);
  assert.match(d.stderr, /non è isolato/);
  const reportFile = path.join(fx.base, 'r.json');
  fs.writeFileSync(reportFile, '{}');
  const a = cli(fx, ['apply', p.id, reportFile, '--confirm'], env);
  assert.equal(a.status, 1);
  assert.match(a.stderr, /non è isolato/);
  assert.equal(fs.readFileSync(path.join(fx.repo, 'src.txt'), 'utf8'), 'src\n');
});

test('V10 enforce-worker: il worker non può lanciare apply né discard', t => {
  const ctx = v03Ready(t);
  const { fx, env, p } = ctx;
  const cmd = 'node .claude/routing/delivery.cjs';
  denied(runHook(fx, env, asWorker('Bash', { command: `${cmd} apply ${p.id} report.json --confirm` }, 'implementazione-sonnet', 'w1')));
  denied(runHook(fx, env, asWorker('Bash', { command: `${cmd} discard ${p.id}` }, 'implementazione-sonnet', 'w1')));
  denied(runHook(fx, env, asWorker('PowerShell', { command: `${cmd} apply ${p.id} report.json --confirm` }, 'implementazione-sonnet', 'w1')));
  assert.equal(fs.existsSync(ctx.cand), true);
});

// ---- Revisione avversariale: applyIsolated ----
test('REV apply: report dentro la radice dei candidati rifiutato, repo invariato', t => {
  const ctx = applyReady(t);
  const file = path.join(ctx.cand, 'report.json');
  fs.writeFileSync(file, JSON.stringify(ctx.report));
  const r = cli(ctx.fx, ['apply', ctx.p.id, file, '--confirm'], ctx.env);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /Il report non può stare nelle copie candidate/);
  untouched(ctx);
  assert.equal(fs.existsSync(path.join(ctx.dir, 'apply.json')), false);
});

test('REV apply: receipt.runId alterato -> nessuna applicazione, repo invariato', t => {
  const ctx = applyReady(t);
  const record = readJson(path.join(ctx.dir, 'test.json'));
  const receipt = readJson(record.receiptFile);
  receipt.runId = 'altro-piano';
  fs.writeFileSync(record.receiptFile, JSON.stringify(receipt));
  const r = applyCli(ctx, ctx.report);
  assert.notEqual(r.status, 0, JSON.stringify(r.out));
  assert.ok(!(r.out && ['APPLIED', 'NOOP', 'RECOVERED'].includes(r.out.status)), JSON.stringify(r.out));
  untouched(ctx);
  assert.equal(fs.existsSync(ctx.cand), true);
});

test('REV apply: frozen.json con file fuori da spec.files -> blocco, repo invariato', t => {
  const ctx = applyReady(t);
  const file = path.join(ctx.dir, 'frozen.json');
  const frozen = readJson(file);
  frozen.files.push({ path: 'other.txt', status: 'M', preimage: null, postimage: null });
  fs.writeFileSync(file, JSON.stringify(frozen));
  const r = applyCli(ctx, ctx.report);
  assert.notEqual(r.status, 0, JSON.stringify(r.out));
  assert.match(r.stderr, /fuori dal piano/);
  untouched(ctx);
  assert.equal(fs.readFileSync(path.join(ctx.fx.repo, 'other.txt'), 'utf8'), 'other\n');
});

test('REV check: il digest della copia di verifica cambia se il candidato cambia (percorso integrale di check non provato)', t => {
  const ctx = applyReady(t);
  const { deriveVerifyCopy } = require('../isolated-delivery.cjs');
  const frozen = readJson(path.join(ctx.dir, 'frozen.json'));
  const same = deriveVerifyCopy(ctx.cand, path.join(ctx.fx.base, 'verify-1'));
  assert.equal(same.candidateDigest, frozen.candidateDigest);
  fs.writeFileSync(path.join(ctx.cand, 'a.txt'), 'cambiato dopo il congelamento\n');
  const changed = deriveVerifyCopy(ctx.cand, path.join(ctx.fx.base, 'verify-2'));
  assert.notEqual(changed.candidateDigest, frozen.candidateDigest);
});

test('check integrale: candidato alterato durante il check, la review non da pass ne current', t => {
  const placeholder = () => "require('node:test').test('mut', () => {});\n";
  const { fx, env, p, cand } = v03Ready(t, { tests: { 'mut.test.cjs': placeholder },
    files: ['a.txt', 'b.txt', 'c.txt', 'mut.test.cjs'] });
  fs.writeFileSync(path.join(cand, 'mut.test.cjs'), "const fs = require('node:fs');\nconst path = require('node:path');\n" +
    "require('node:test').test('mut', () => {\n  fs.writeFileSync(path.join(" + JSON.stringify(cand) +
    ", 'a.txt'), 'alterato a meta check\\n');\n});\n");
  fs.writeFileSync(path.join(cand, 'a.txt'), 'a modificato\n');
  const r = cli(fx, ['check', p.id], env);
  assert.equal(fs.readFileSync(path.join(cand, 'a.txt'), 'utf8'), 'alterato a meta check\n',
    'il test ha alterato il candidato: ' + JSON.stringify({ status: r.status, stdout: r.stdout, stderr: r.stderr }));
  const out = JSON.parse(cli(fx, ['review', p.id], env).stdout);
  assert.notEqual(out.checks, 'pass');
  assert.notEqual(out.freshness, 'current');
});

test('nessuna cartella residua nella radice temporanea (fase 31)', () => {
  assert.deepEqual(fs.readdirSync(TEST_TMP_ROOT), []);
});

test('D4 enforce-worker: remove con nome file a;b.txt negato (caratteri non ammessi)', t => {
  const fx = fixture(t), env = envFor(fx, { isolated: true });
  const p = plan(fx, env, { files: ['src.txt', 'a;b.txt'] });
  grant(fx, p.id, 'w1');
  const reason = denied(runHook(fx, env, asWorker('Bash', { command: 'node .claude/routing/delivery.cjs remove ' + p.id + ' a;b.txt' })));
  assert.match(String(reason), /caratteri non ammessi/);
});

test('nessuna cartella residua nella radice temporanea (D4)', () => {
  assert.deepEqual(fs.readdirSync(TEST_TMP_ROOT), []);
});

test('grant legacy e host non attendibile negano Edit e lasciano invariati i file', t => {
  const { fx, env, cand } = isolatedReady(t);
  const candidate = path.join(cand, 'src.txt'), original = fs.readFileSync(candidate);
  const reason = denied(runHook(fx, env, asWorker('Edit', { file_path: candidate, old_string: 'src', new_string: 'changed' })));
  assert.match(reason, /FV_UNCERTAIN/);
  assert.deepEqual(fs.readFileSync(candidate), original);
  assert.equal(fs.readFileSync(path.join(fx.repo, 'src.txt'), 'utf8'), 'src\n');
});
