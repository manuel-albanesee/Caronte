'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

// Radice temporanea unica del file, rimossa a fine esecuzione.
const TEST_TMP_ROOT = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'caronte-iso-root-'));
for (const k of ['TMPDIR', 'TEMP', 'TMP']) process.env[k] = TEST_TMP_ROOT;
const cleanupTestTmpRoot = () => fs.rmSync(TEST_TMP_ROOT, { recursive: true, force: true });
process.on('exit', cleanupTestTmpRoot);
const iso = require('../isolation.cjs');

const NODE = process.execPath;
const tmpRoots = [];
function tmp(label) {
  const d = fs.mkdtempSync(path.join(TEST_TMP_ROOT, `caronte-iso-${label}-`));
  tmpRoots.push(d);
  return d;
}
test.after(() => { for (const d of tmpRoots) fs.rmSync(d, { recursive: true, force: true }); cleanupTestTmpRoot(); });

function g(cwd, args, input) {
  const r = spawnSync('git', args, { cwd, input, encoding: input ? 'utf8' : 'utf8', windowsHide: true });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return String(r.stdout).trim();
}

function makeRepo() {
  const repo = tmp('repo');
  g(repo, ['init', '-q']);
  g(repo, ['config', 'user.email', 'iso@example.invalid']);
  g(repo, ['config', 'user.name', 'iso']);
  g(repo, ['config', 'core.autocrlf', 'false']);
  fs.writeFileSync(path.join(repo, '.gitignore'), 'ignorato.txt\n');
  fs.mkdirSync(path.join(repo, 'src'));
  fs.writeFileSync(path.join(repo, 'src', 'a.txt'), 'alfa\n');
  fs.writeFileSync(path.join(repo, 'src', 'b.bin'), Buffer.from([0, 1, 2, 255, 254, 13, 10]));
  fs.mkdirSync(path.join(repo, 'cartella con spazi'));
  fs.writeFileSync(path.join(repo, 'cartella con spazi', 'è-ü file.txt'), 'unicode\n');
  fs.writeFileSync(path.join(repo, 'run.sh'), '#!/bin/sh\necho ok\n');
  g(repo, ['add', '-A']);
  g(repo, ['update-index', '--chmod=+x', 'run.sh']);
  g(repo, ['commit', '-q', '-m', 'base']);
  return repo;
}

function addIndexEntry(repo, mode, name, content) {
  const sha = g(repo, ['hash-object', '-w', '--stdin'], content);
  g(repo, ['update-index', '--add', '--cacheinfo', `${mode},${sha},${name}`]);
}

// ------------------------------------------------------------ V01

test('V01 probe: backend assente, probe negativo e positivo', () => {
  const none = iso.probe({}, null);
  assert.equal(none.status, 'BLOCCATO');
  assert.equal(none.category, 'backend-mancante');
  assert.equal(iso.probe({}, iso.createFakeBackend({ available: false })).category, 'backend-mancante');
  assert.equal(iso.probe({}, iso.createFakeBackend({ probeOk: false })).category, 'probe-fallito');
  const ok = iso.probe({}, iso.createFakeBackend());
  assert.equal(ok.ok, true);
  assert.equal(ok.runAttested, false);
});

test('V01 adapter reali: binario assente => BLOCCATO backend-mancante, run non attestato', async () => {
  for (const adapter of [
    iso.createSandlockAdapter({ bin: 'caronte-binario-inesistente' }),
    iso.createMxcAdapter({ bin: 'caronte-binario-inesistente' }),
  ]) {
    const p = iso.probe({}, adapter);
    assert.equal(p.status, 'BLOCCATO');
    assert.equal(p.category, 'backend-mancante');
    assert.equal(p.exitCode, iso.EXIT.BLOCCATO);
    assert.ok(p.role && p.phase && p.next);
    const r = await adapter.run({});
    assert.equal(r.category, 'run-non-attestato');
  }
});

test('V01 spawn non avviato con backend assente o probe fallito, senza fallback non confinato', async () => {
  const dir = tmp('nospawn');
  const marker = path.join(dir, 'marker.txt');
  const spec = {
    runId: 'r1', attemptId: 'a1', role: 'worker', cwd: dir, command: NODE,
    args: ['-e', `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'x')`],
  };
  for (const backend of [null, iso.createFakeBackend({ available: false }), iso.createFakeBackend({ probeOk: false }),
    iso.createSandlockAdapter({ bin: 'caronte-binario-inesistente' })]) {
    const res = await iso.run(spec, backend);
    assert.equal(res.status, 'BLOCCATO');
    assert.equal(res.role, 'worker');
    assert.ok(res.category && res.next && res.phase);
    assert.equal(fs.existsSync(marker), false, 'il comando non deve essere partito');
  }
});

test('V01 spawn fallito => BLOCCATO spawn-fallito', async () => {
  const dir = tmp('spawnfail');
  const res = await iso.run({ runId: 'r2', attemptId: 'a1', cwd: dir, command: path.join(dir, 'non-esiste.exe') }, iso.createFakeBackend());
  assert.equal(res.status, 'BLOCCATO');
  assert.equal(res.category, 'spawn-fallito');
});

// ------------------------------------------------------------ V06

test('V06 esportazione: solo commit, niente staging, ignorati, .git; byte e bit eseguibile', () => {
  const repo = makeRepo();
  fs.writeFileSync(path.join(repo, 'ignorato.txt'), 'ignorato');
  fs.writeFileSync(path.join(repo, 'staged.txt'), 'staged');
  g(repo, ['add', 'staged.txt']);
  fs.writeFileSync(path.join(repo, 'src', 'a.txt'), 'modificato non committato\n');
  fs.writeFileSync(path.join(repo, 'untracked.txt'), 'u');

  const d1 = path.join(tmp('exp'), 'out');
  const d2 = path.join(tmp('exp'), 'out');
  const r1 = iso.exportCommit(repo, 'HEAD', d1);
  iso.exportCommit(repo, 'HEAD', d2);
  assert.match(r1.commit, /^[0-9a-f]{40,64}$/);
  const names = r1.files.map((f) => f.path).sort();
  assert.deepEqual(names, ['.gitignore', 'cartella con spazi/è-ü file.txt', 'run.sh', 'src/a.txt', 'src/b.bin']);
  for (const n of ['ignorato.txt', 'staged.txt', 'untracked.txt']) assert.equal(fs.existsSync(path.join(d1, n)), false);
  assert.equal(fs.existsSync(path.join(d1, '.git')), false);
  assert.equal(fs.readFileSync(path.join(d1, 'src', 'a.txt'), 'utf8'), 'alfa\n');
  assert.deepEqual([...fs.readFileSync(path.join(d1, 'src', 'b.bin'))], [0, 1, 2, 255, 254, 13, 10]);
  assert.equal(iso.digestTree(d1), iso.digestTree(d2), 'esportazione deterministica');
  assert.equal(r1.files.find((f) => f.path === 'run.sh').mode, '100755');
  if (process.platform !== 'win32') assert.ok(fs.statSync(path.join(d1, 'run.sh')).mode & 0o111);
});

test('V06 allow limita i file esportati; destinazione non vuota rifiutata', () => {
  const repo = makeRepo();
  const d = path.join(tmp('allow'), 'out');
  const r = iso.exportCommit(repo, 'HEAD', d, { allow: ['src'] });
  assert.deepEqual(r.files.map((f) => f.path).sort(), ['src/a.txt', 'src/b.bin']);
  assert.throws(() => iso.exportCommit(repo, 'HEAD', d), /non vuota/);
});

test('V06 stato privato per run/attempt: directory distinte, file 0600, retry = nuovo attemptId', (t) => {
  const base = tmp('state');
  const a1 = iso.newAttemptId();
  const a2 = iso.newAttemptId();
  assert.notEqual(a1, a2);
  const s1 = iso.statePaths(base, 'run-1', a1);
  const s2 = iso.statePaths(base, 'run-1', a2);
  assert.notEqual(s1.dir, s2.dir);
  iso.writeState(s1.state, { attemptId: a1 });
  if (process.platform === 'win32') t.diagnostic('mode 0600 non verificabile su Windows (capacita non attestata)');
  else assert.equal(fs.statSync(s1.state).mode & 0o777, 0o600);
  assert.throws(() => iso.statePaths(base, '../fuori', a1), /non validi/);
  assert.equal(fs.existsSync(path.join(s1.dir, '.git')), false);
});

test('manifesto: campi, digest di policy canonico', () => {
  const a = iso.buildManifest({ runId: 'r', attemptId: 'a', baseCommit: 'c', baseTree: 't', read: ['src'], write: ['out'], profile: 'sviluppo', policy: { b: 1, a: [2, 3] }, backend: { name: 'fake', version: '1' } });
  const b = iso.buildManifest({ runId: 'r', attemptId: 'a', baseCommit: 'c', baseTree: 't', read: ['src'], write: ['out'], profile: 'sviluppo', policy: { a: [2, 3], b: 1 }, backend: { name: 'fake', version: '1' } });
  assert.equal(a.schemaVersion, 1);
  assert.equal(a.policyDigest, b.policyDigest);
  assert.match(a.policyDigest, /^[0-9a-f]{64}$/);
  assert.equal(a.base.tree, 't');
  assert.throws(() => iso.buildManifest({ runId: 'r' }), /mancante/);
  assert.throws(() => iso.buildManifest({ runId: 'r', attemptId: 'a', baseCommit: 'c', baseTree: 't', profile: 'p', write: ['../x'] }), /rifiutato/);
});

test('verifyScope: aggiunti/modificati/cancellati e blocco fuori perimetro', () => {
  const repo = makeRepo();
  const base = path.join(tmp('scope'), 'base');
  const cand = path.join(tmp('scope'), 'cand');
  iso.exportCommit(repo, 'HEAD', base);
  iso.exportCommit(repo, 'HEAD', cand);
  assert.equal(iso.digestTree(base), iso.digestTree(cand));
  assert.equal(iso.verifyScope(base, cand, ['src']).ok, true);

  fs.writeFileSync(path.join(cand, 'src', 'a.txt'), 'cambiato');
  fs.writeFileSync(path.join(cand, 'src', 'nuovo.txt'), 'n');
  fs.rmSync(path.join(cand, 'src', 'b.bin'));
  const inScope = iso.verifyScope(base, cand, ['src']);
  assert.equal(inScope.ok, true);
  assert.deepEqual(inScope.added, ['src/nuovo.txt']);
  assert.deepEqual(inScope.modified, ['src/a.txt']);
  assert.deepEqual(inScope.deleted, ['src/b.bin']);
  assert.notEqual(iso.digestTree(base), iso.digestTree(cand));

  fs.writeFileSync(path.join(cand, 'run.sh'), 'evil');
  const out = iso.verifyScope(base, cand, ['src']);
  assert.equal(out.ok, false);
  assert.deepEqual(out.violations, ['run.sh']);
});

// ------------------------------------------------------------ V07

test('V07 percorsi: spazi e Unicode validi; traversal, assoluti, drive, riservati rifiutati', () => {
  assert.equal(iso.validateRelPath('cartella con spazi/è-ü file.txt'), null);
  for (const bad of ['../x', 'a/../b', '/etc/passwd', 'C:/x', 'C:x', 'a\\b', 'con.txt', 'a/NUL', 'aux.log', '.git/config', 'a/.GIT/x', 'x.', 'a:b', '', 'a//b']) {
    assert.notEqual(iso.validateRelPath(bad), null, `deve rifiutare ${JSON.stringify(bad)}`);
  }
});

test('V07 symlink e submodule nel commit rifiutati', () => {
  const repo = makeRepo();
  addIndexEntry(repo, '120000', 'link', '../fuori');
  g(repo, ['commit', '-q', '-m', 'link']);
  assert.throws(() => iso.exportCommit(repo, 'HEAD', path.join(tmp('lnk'), 'o')), /symlink/);
  g(repo, ['update-index', '--force-remove', 'link']);
  g(repo, ['update-index', '--add', '--cacheinfo', `160000,${g(repo, ['rev-parse', 'HEAD'])},sub`]);
  g(repo, ['commit', '-q', '-m', 'sub']);
  assert.throws(() => iso.exportCommit(repo, 'HEAD', path.join(tmp('sub'), 'o')), /submodule/);
});

test('V07 collisioni case-insensitive e nomi riservati nel commit rifiutati', () => {
  const repo = makeRepo();
  addIndexEntry(repo, '100644', 'Dup.txt', 'a');
  addIndexEntry(repo, '100644', 'dup.TXT', 'b');
  g(repo, ['commit', '-q', '-m', 'dup']);
  assert.throws(() => iso.exportCommit(repo, 'HEAD', path.join(tmp('dup'), 'o')), /collisione/);

  // i nomi riservati Windows sono coperti da validateRelPath (git su Windows li rifiuta gia nell'indice)
  const repo3 = makeRepo();
  addIndexEntry(repo3, '100644', 'Src/z.txt', 'x');
  g(repo3, ['commit', '-q', '-m', 'dir']);
  assert.throws(() => iso.exportCommit(repo3, 'HEAD', path.join(tmp('dir'), 'o')), /collisione/);
});

test('V07 symlink nel candidato segnalato come violazione', (t) => {
  const base = tmp('lb');
  const cand = tmp('lc');
  fs.writeFileSync(path.join(base, 'f.txt'), 'x');
  fs.writeFileSync(path.join(cand, 'f.txt'), 'x');
  try { fs.symlinkSync('f.txt', path.join(cand, 'ln'), 'file'); } catch (e) {
    t.skip(`symlink non creabile (${e.code}): capacita non attestata`);
    return;
  }
  const r = iso.verifyScope(base, cand, ['ln']);
  assert.equal(r.ok, false);
  assert.deepEqual(r.violations, ['ln']);
});

// ------------------------------------------------------------ env

test('minimalEnv: allowlist, nessuna variabile del genitore, TEMP/TMP privati', () => {
  const parent = { PATH: '/bin', SEGRETO_FITTIZIO: 'x', LANG: 'C', SystemRoot: 'C:\\Windows' };
  const tmpDir = tmp('envtmp');
  const env = iso.minimalEnv(['LANG'], { EXTRA: '1' }, { parentEnv: parent, tmpDir });
  assert.equal(env.LANG, 'C');
  assert.equal(env.EXTRA, '1');
  assert.equal(env.SEGRETO_FITTIZIO, undefined);
  assert.notEqual(env.PATH, '/bin'); // E: PATH costruito dall'host, mai copiato dal genitore
  assert.ok(env.PATH && env.PATH.length > 0);
  assert.equal(env.TEMP, tmpDir);
  assert.equal(env.TMP, tmpDir);
  if (process.platform === 'win32') assert.equal(env.SystemRoot, 'C:\\Windows');
});

// ------------------------------------------------------------ V08

function alive(pid) { try { process.kill(pid, 0); return true; } catch { return false; } }
async function waitDead(pid, ms = 5000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (!alive(pid)) return true; await new Promise((r) => setTimeout(r, 50)); }
  return !alive(pid);
}
async function waitFile(f, ms = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (fs.existsSync(f) && fs.readFileSync(f, 'utf8')) return true; await new Promise((r) => setTimeout(r, 50)); }
  return false;
}

const TREE_SCRIPT = `
const { spawn } = require('node:child_process'); const fs = require('node:fs');
const c = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' });
fs.writeFileSync(process.argv[1], String(c.pid));
setInterval(()=>{},1000);
`;

test('V08 timeout: albero processi terminato, esito TIMEOUT', async () => {
  const dir = tmp('to');
  const pidFile = path.join(dir, 'grandchild.pid');
  const res = await iso.run({ runId: 'rt', attemptId: 'a1', cwd: dir, command: NODE, args: ['-e', TREE_SCRIPT, pidFile], timeoutMs: 2500 }, iso.createFakeBackend());
  assert.equal(res.status, 'TIMEOUT');
  assert.equal(res.exitCode, iso.EXIT.TIMEOUT);
  assert.ok(fs.existsSync(pidFile), 'il nipote doveva partire');
  assert.equal(await waitDead(Number(fs.readFileSync(pidFile, 'utf8'))), true, 'nipote terminato');
});

test('V08 cancel: ANNULLATO, albero terminato; cancel su run inesistente = false', async () => {
  const dir = tmp('cx');
  const pidFile = path.join(dir, 'grandchild.pid');
  const backend = iso.createFakeBackend();
  const p = iso.run({ runId: 'rc', attemptId: 'a1', cwd: dir, command: NODE, args: ['-e', TREE_SCRIPT, pidFile], timeoutMs: 60000 }, backend);
  assert.equal(await waitFile(pidFile), true);
  assert.deepEqual(iso.cancel('rc', 'a1'), { cancelled: true });
  const res = await p;
  assert.equal(res.status, 'ANNULLATO');
  assert.equal(res.exitCode, iso.EXIT.CANCELLED);
  assert.equal(await waitDead(Number(fs.readFileSync(pidFile, 'utf8'))), true);
  assert.deepEqual(iso.cancel('rc', 'a1'), { cancelled: false });
});

test('V08 retry: nuovo attemptId distinto dal precedente; duplicato attivo bloccato', async () => {
  const base = tmp('retry');
  const a1 = iso.newAttemptId();
  const s1 = iso.statePaths(base, 'rr', a1);
  const backend = iso.createFakeBackend();
  const slow = iso.run({ runId: 'rr', attemptId: a1, cwd: s1.dir, command: NODE, args: ['-e', 'setTimeout(()=>{},60000)'], timeoutMs: 60000 }, backend);
  await new Promise((r) => setTimeout(r, 300));
  const dup = await iso.run({ runId: 'rr', attemptId: a1, cwd: s1.dir, command: NODE, args: ['-e', ''] }, backend);
  assert.equal(dup.category, 'tentativo-duplicato');
  iso.cancel('rr', a1);
  const first = await slow;
  assert.equal(first.status, 'ANNULLATO');

  const a2 = iso.newAttemptId();
  const s2 = iso.statePaths(base, 'rr', a2);
  const second = await iso.run({ runId: 'rr', attemptId: a2, cwd: s2.dir, command: NODE, args: ['-e', 'process.stdout.write("ok")'] }, backend);
  assert.equal(second.status, 'OK');
  assert.equal(second.stdout, 'ok');
  assert.notEqual(second.attemptId, first.attemptId);
  assert.notEqual(s1.dir, s2.dir);
});

test('V08 limite output 2 MiB e codice di uscita del figlio', async () => {
  const dir = tmp('lim');
  const backend = iso.createFakeBackend();
  const big = await iso.run({ runId: 'rl', attemptId: 'a1', cwd: dir, command: NODE, args: ['-e', 'const b="x".repeat(65536); for(let i=0;i<200;i++) process.stdout.write(b); setInterval(()=>{},1000)'], timeoutMs: 30000 }, backend);
  assert.equal(big.status, 'OUTPUT_LIMIT');
  assert.equal(big.exitCode, iso.EXIT.OUTPUT_LIMIT);
  assert.ok(big.stdout.length <= iso.OUTPUT_LIMIT);
  const bad = await iso.run({ runId: 'rl', attemptId: 'a2', cwd: dir, command: NODE, args: ['-e', 'process.exit(3)'] }, backend);
  assert.equal(bad.status, 'FALLITO');
  assert.equal(bad.childExit, 3);
  assert.equal(bad.exitCode, iso.EXIT.FAILED);
});

// ------------------------------------------------------------ RNF-01

test('RNF-01 (P0): file esterno e variabile del genitore visibili al controllo non confinato, non al figlio nel backend fake', async () => {
  const outside = tmp('outside');
  const secretFile = path.join(outside, 'esterno.txt');
  fs.writeFileSync(secretFile, 'dato-sintetico');
  const work = tmp('work');
  const VAR = 'CARONTE_ISO_FITTIZIA';
  const probeScript = `
const fs = require('node:fs');
let file = null; try { file = fs.readFileSync(process.argv[1], 'utf8'); } catch (e) { file = 'ERR:' + e.code; }
process.stdout.write(JSON.stringify({ file, v: process.env.${VAR} || null }));
`;
  process.env[VAR] = 'valore-fittizio';
  try {
    const control = spawnSync(NODE, ['-e', probeScript, secretFile], { encoding: 'utf8', env: process.env });
    assert.deepEqual(JSON.parse(control.stdout), { file: 'dato-sintetico', v: 'valore-fittizio' }, 'il controllo non confinato deve vedere i dati');

    const res = await iso.run({ runId: 'rn', attemptId: 'a1', cwd: work, command: NODE, args: ['-e', probeScript, secretFile], envAllow: [] }, iso.createFakeBackend());
    assert.equal(res.status, 'OK', res.stderr);
    const seen = JSON.parse(res.stdout);
    assert.equal(seen.v, null, 'variabile del genitore non visibile');
    assert.equal(seen.file, 'ERR:EACCES', 'file esterno non visibile');

    // anche un processo nipote eredita env minimo
    const nested = `
const r = require('node:child_process').spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.env.${VAR}))'], { encoding: 'utf8' });
process.stdout.write(r.stdout);
`;
    const res2 = await iso.run({ runId: 'rn', attemptId: 'a2', cwd: work, command: NODE, args: ['-e', nested] }, iso.createFakeBackend());
    assert.equal(res2.stdout, 'undefined');
  } finally {
    delete process.env[VAR];
  }
});

test('E minimalEnv: la allow list non fa passare variabili vietate e PATH e costruito dall\'host', () => {
  const names = ['NODE_OPTIONS', 'NODE_PATH', 'PATH', 'PATHEXT', 'ComSpec', 'BASH_ENV', 'ENV', 'PYTHONPATH', 'PYTHONSTARTUP', 'JAVA_TOOL_OPTIONS', '_JAVA_OPTIONS', 'GIT_DIR', 'LD_PRELOAD', 'DYLD_INSERT_LIBRARIES', 'npm_config_registry', 'NPM_CONFIG_PREFIX'];
  const parent = {};
  for (const n of names) parent[n] = 'pwn';
  const env = iso.minimalEnv(names, {}, { parentEnv: parent, tmpDir: tmp('envE') });
  for (const n of names) if (n !== 'PATH') assert.equal(env[n], undefined, n);
  assert.notEqual(env.PATH, 'pwn');
  assert.ok(env.PATH && !/pwn/.test(env.PATH));
  for (const n of ['NODE_PATH', 'BASH_ENV', 'PYTHONPATH', 'npm_config_x', 'JAVA_TOOL_OPTIONS']) {
    assert.throws(() => iso.minimalEnv([], { [n]: 'x' }, { parentEnv: {}, tmpDir: tmp('envE2') }), undefined, n);
  }
});

test('fake: la cartella TEMP privata creata dal run viene rimossa; quella fornita dal chiamante resta', async () => {
  const dir = tmp('fakeown');
  const script = 'process.stdout.write(process.env.TEMP)';
  const base = { runId: 'rown', attemptId: 'a1', cwd: dir, command: NODE, args: ['-e', script], timeoutMs: 20000 };
  const own = await iso.createFakeBackend().run(base, {});
  assert.equal(own.status, 'OK');
  assert.ok(own.stdout.length > 0);
  assert.equal(fs.existsSync(own.stdout), false);
  const given = tmp('fakegiven');
  const res = await iso.createFakeBackend().run({ ...base, attemptId: 'a2' }, { tmpDir: given });
  assert.equal(res.status, 'OK');
  assert.equal(path.resolve(res.stdout), path.resolve(given));
  assert.equal(fs.existsSync(given), true);
});

// ---- probe sandlock: capacita' del kernel (fase 15)
function fakeSandlock(checkOut, checkExit = 0) {
  const d = tmp('fake-sandlock');
  const f = path.join(d, 'fake.cjs');
  fs.writeFileSync(f, `const a = process.argv[2];
if (a === '--version') { console.log('sandlock 0.9.2'); process.exit(0); }
if (a === 'check') { process.stdout.write(${JSON.stringify(checkOut)}); process.exit(${checkExit}); }
process.exit(2);
`);
  return iso.createSandlockAdapter({ bin: NODE, prefixArgs: [f], hostPlatform: 'linux' });
}

test('probe sandlock: Status UNSUPPORTED con exit 0 e' + " BLOCCATO probe-fallito", () => {
  const r = fakeSandlock('Landlock:       ABI v1\nMinimum required: ABI v6\nStatus:         UNSUPPORTED (upgrade kernel)\n').probe();
  assert.equal(r.ok, undefined);
  assert.equal(r.category, 'probe-fallito');
  assert.match(r.detail, /UNSUPPORTED/);
});

test('probe sandlock: riga Status assente e\' BLOCCATO', () => {
  const r = fakeSandlock('Landlock: ABI v6\n').probe();
  assert.equal(r.category, 'probe-fallito');
});

test('probe sandlock: Status SUPPORTED passa', () => {
  const r = fakeSandlock('Landlock:       ABI v6\nStatus:         SUPPORTED\n').probe();
  assert.equal(r.ok, true);
  assert.equal(r.backend, 'sandlock');
});
