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

test('revisione: nomi riservati CONIN$/CONOUT$ e nomi 8.3 rifiutati', () => {
  assert.ok(iso.validateRelPath('CONIN$'));
  assert.ok(iso.validateRelPath('x/CONOUT$'));
  assert.equal(iso.validateRelPath('PROGRA~1/a.txt'), 'nome-8.3');
  assert.equal(iso.validateRelPath('src/GIT~1'), 'nome-8.3');
  assert.equal(iso.validateRelPath('src/a~b.txt'), null);
});

test('revisione: isSecretPath copre credenziali cloud e non rifiuta .env.example', () => {
  for (const p of ['.git-credentials', 'a/.docker/config.json', 'kubeconfig', '.kube/config', 'infra/x.tfvars', 'infra/terraform.tfstate', 'service-account-prod.json', '.yarnrc.yml']) {
    assert.equal(iso.isSecretPath(p), true, p);
  }
  assert.equal(iso.isSecretPath('.env.example'), false);
  assert.equal(iso.isSecretPath('src/index.js'), false);
});

test('revisione: cleanGitEnv rimuove GIT_*', () => {
  assert.deepEqual(iso.cleanGitEnv({ GIT_DIR: 'x', git_work_tree: 'y', PATH: 'p' }), { PATH: 'p' });
});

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
    // sandlock: run richiama il probe e non parte; mxc resta non attestato
    assert.equal(r.category, adapter.name === 'mxc' ? 'run-non-attestato' : 'backend-mancante');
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

test('caratterizzazione validateRelPath: motivo per ogni regola e ordine', () => {
  const cases = [
    ['', 'vuoto'], ['/a', 'assoluto-o-drive'], ['C:x', 'assoluto-o-drive'], ['a\\b', 'backslash'],
    ['a?b', 'carattere-non-ammesso'], ['a//b', 'componente-vuoto'], ['./a', 'componente-vuoto'],
    ['a/../b', 'parent-traversal'], ['a/.GIT/x', 'git-dir'], ['a/b.', 'punto-o-spazio-finale'],
    ['a/b ', 'punto-o-spazio-finale'], ['a/con.txt', 'nome-riservato-windows'], ['PROGRA~1', 'nome-8.3'],
  ];
  for (const [p, why] of cases) assert.equal(iso.validateRelPath(p), why, p);
  assert.equal(iso.validateRelPath(42), 'vuoto');
});

test('caratterizzazione validateNetAllow: ogni rifiuto e ordine', () => {
  const v = iso.validateNetAllow;
  assert.deepEqual(v(undefined), { list: [] });
  assert.deepEqual(v(null), { list: [] });
  assert.deepEqual(v('x'), { problem: 'deve essere un array' });
  assert.deepEqual(v(Array(9).fill('a.it:80')), { problem: 'massimo 8 voci' });
  assert.deepEqual(v([1]), { problem: 'voce non stringa o vuota' });
  assert.deepEqual(v(['']), { problem: 'voce non stringa o vuota' });
  assert.deepEqual(v(['-a:80']), { problem: 'voce -a:80: inizia per trattino' });
  assert.deepEqual(v(['a.it']), { problem: 'voce a.it: formato atteso host:porta' });
  assert.deepEqual(v(['a.it:0']), { problem: 'voce a.it:0: porta fuori 1..65535' });
  assert.deepEqual(v(['a.it:65536']), { problem: 'voce a.it:65536: porta fuori 1..65535' });
  assert.deepEqual(v(['1.2.3.256:80']), { problem: 'voce 1.2.3.256:80: IPv4 non valido' });
  assert.deepEqual(v(['0.0.0.0:80']), { problem: 'voce 0.0.0.0:80: 0.0.0.0 vietato' });
  assert.deepEqual(v(['1.2:80']), { problem: 'voce 1.2:80: host non valido' });
  assert.deepEqual(v(['A.it:80', 'a.IT:80']), { problem: 'voce a.IT:80: duplicata' });
  assert.deepEqual(v(['1.2.3.4:80']), { list: ['1.2.3.4:80'] });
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

// ---- run sandlock (fase 17): binario finto che registra l'argv ricevuto
function fakeRunSandlock(mode, extraArgs = {}) {
  const d = tmp('fake-sl-run');
  const rec = path.join(d, 'argv.json');
  const f = path.join(d, 'fake.cjs');
  fs.writeFileSync(f, `const fs = require('node:fs');
const a = process.argv.slice(2);
if (a[0] === '--version') { console.log('sandlock 0.9.2'); process.exit(0); }
if (a[0] === 'check') { process.stdout.write('Status:         OK\\n'); process.exit(0); }
fs.writeFileSync(${JSON.stringify(rec)}, JSON.stringify(a));
const mode = ${JSON.stringify(mode)};
if (mode === 'ok') { process.stdout.write('ciao'); process.exit(0); }
if (mode === 'fail') { process.stdout.write('x'); process.exit(3); }
if (mode === 'confine') { process.stderr.write('sandlock child: confinement failed: required protection FsRefer is not available\\n'); process.exit(1); }
if (mode === 'sleep') { setInterval(() => {}, 1000); }
`);
  const adapter = iso.createSandlockAdapter({ bin: NODE, prefixArgs: [f], hostPlatform: 'linux', ...extraArgs });
  return { adapter, argv: () => JSON.parse(fs.readFileSync(rec, 'utf8')) };
}

function slSpec(over = {}) {
  return { runId: 'rsl', attemptId: 'a1', cwd: tmp('slcwd'), command: NODE, args: ['-e', '1'], timeoutMs: 20000, ...over };
}

test('sandlock run: argv a array con flag attesi, senza --net-allow ne --allow-degraded', async () => {
  const { adapter, argv } = fakeRunSandlock('ok');
  const spec = slSpec({ args: ['-e', 'a b; rm -rf /'] });
  const r = await adapter.run(spec, {});
  assert.equal(r.status, 'OK');
  assert.equal(r.attested, true);
  assert.equal(r.simulated, false);
  assert.equal(r.backend, 'sandlock');
  assert.match(r.sandlockVersion, /0\.9\.2/);
  assert.equal(r.stdout, 'ciao');
  const a = argv();
  assert.equal(a[0], 'run');
  assert.equal(a[1], '--clean-env');
  assert.ok(!a.includes('--net-allow'));
  assert.ok(!a.includes('--allow-degraded'));
  const sep = a.indexOf('--');
  assert.ok(sep > 0);
  assert.deepEqual(a.slice(sep + 1), [NODE, '-e', 'a b; rm -rf /']);
  assert.ok(a.indexOf('--env') < sep);
  const wi = a.reduce((acc, v, i) => (v === '-w' ? [...acc, a[i + 1]] : acc), []);
  assert.ok(wi.includes(spec.cwd));
  assert.equal(wi.length, 2);
  assert.ok(!a.some((v) => /(^|[\\/])\.git([\\/]|$)/.test(v)));
  for (const f of ['-m', '-P', '-t']) assert.ok(a.includes(f), f);
});

test('sandlock run: memoria default 4096M, spec.memoryMb valido sovrascrive, fuori limite e spec-non-valida', async () => {
  const val = (a) => a[a.indexOf('-m') + 1];
  const d1 = fakeRunSandlock('ok');
  assert.equal((await d1.adapter.run(slSpec(), {})).status, 'OK');
  assert.equal(val(d1.argv()), '4096M');
  const d2 = fakeRunSandlock('ok');
  assert.equal((await d2.adapter.run(slSpec({ memoryMb: 2048 }), {})).status, 'OK');
  assert.equal(val(d2.argv()), '2048M');
  for (const memoryMb of [99999, 16385, -1, 1.5, '4096']) {
    const d3 = fakeRunSandlock('ok');
    const r = await d3.adapter.run(slSpec({ memoryMb }), {});
    assert.equal(r.category, 'spec-non-valida', String(memoryMb));
    assert.throws(() => d3.argv(), /ENOENT/);
  }
});

test('sandlock run: argv ammette process.execPath --test <file>', async () => {
  const { adapter, argv } = fakeRunSandlock('ok');
  const cwd = tmp('slcwd');
  const f = path.join(cwd, 'a.test.cjs');
  fs.writeFileSync(f, '');
  const r = await adapter.run(slSpec({ cwd, args: ['--test', f] }), {});
  assert.equal(r.status, 'OK');
  const a = argv();
  assert.deepEqual(a.slice(a.indexOf('--') + 1), [NODE, '--test', f]);
});

test('sandlock run: concede in lettura /etc/ssl (se esiste) e mai /etc', async () => {
  const { adapter, argv } = fakeRunSandlock('ok');
  const r = await adapter.run(slSpec(), {});
  assert.equal(r.status, 'OK');
  const a = argv();
  const ro = a.reduce((acc, v, i) => (v === '-r' ? [...acc, a[i + 1]] : acc), []);
  assert.ok(!ro.includes('/etc'));
  assert.ok(!ro.some((p) => p.startsWith('/etc/') && !/^\/etc\/ssl(\/|$)/.test(p)), ro.join(','));
  let real = null;
  try { real = fs.realpathSync('/etc/ssl'); } catch { /* assente */ }
  const okReal = real && [/^\/etc\/ssl(\/|$)/, /^\/usr\/share\/ca-certificates(\/|$)/].some((re) => re.test(real));
  if (okReal) assert.ok(ro.includes(real), `atteso -r ${real}`);
  else assert.ok(!ro.some((p) => p.startsWith('/etc')));
  const bad = await adapter.run(slSpec({ attemptId: 'a3', visibleRoots: ['/etc'] }), {});
  assert.equal(bad.status, 'BLOCCATO');
  assert.equal(bad.category, 'spec-non-valida');
});

test('sandlock run: la cartella TEMP privata del run viene rimossa; quella fornita resta', async () => {
  const { adapter, argv } = fakeRunSandlock('ok');
  const r = await adapter.run(slSpec(), {});
  assert.equal(r.status, 'OK');
  const a = argv();
  const envs = a.filter((v, i) => a[i - 1] === '--env');
  const tmpEntry = envs.find((e) => e.startsWith('TEMP='));
  assert.ok(tmpEntry);
  assert.equal(fs.existsSync(tmpEntry.slice(5)), false);
  const given = tmp('slgiven');
  const r2 = await adapter.run(slSpec({ attemptId: 'a2' }), { tmpDir: given });
  assert.equal(r2.status, 'OK');
  assert.equal(fs.existsSync(given), true);
});

test('sandlock run: cwd relativo, inesistente o che inizia per - e\' spec-non-valida senza spawn', async () => {
  const { adapter, argv } = fakeRunSandlock('ok');
  for (const cwd of ['relativo/dir', '-x', path.join(tmp('slmiss'), 'non-esiste')]) {
    const r = await adapter.run(slSpec({ cwd }), {});
    assert.equal(r.status, 'BLOCCATO', cwd);
    assert.equal(r.category, 'spec-non-valida', cwd);
  }
  const r =await adapter.run(slSpec({ visibleRoots: ['-r'] }), {});
  assert.equal(r.category, 'spec-non-valida');
  assert.throws(() => argv(), /ENOENT/, 'sandlock run non deve essere partito');
});

test('sandlock run: variabili vietate in env => spec-non-valida', async () => {
  const { adapter } = fakeRunSandlock('ok');
  const r = await adapter.run(slSpec({ env: { LD_PRELOAD: 'x' } }), {});
  assert.equal(r.category, 'spec-non-valida');
});

test('sandlock run: exit non zero => FALLITO attestato', async () => {
  const { adapter } = fakeRunSandlock('fail');
  const r = await adapter.run(slSpec(), {});
  assert.equal(r.status, 'FALLITO');
  assert.equal(r.childExit, 3);
  assert.equal(r.attested, true);
});

test('sandlock run: "confinement failed" senza output => BLOCCATO confinamento-fallito', async () => {
  const { adapter } = fakeRunSandlock('confine');
  const r = await adapter.run(slSpec(), {});
  assert.equal(r.status, 'BLOCCATO');
  assert.equal(r.category, 'confinamento-fallito');
  assert.equal(r.phase, 'spawn');
  assert.notEqual(r.status, 'FALLITO');
});

test('sandlock run: probe bloccato => nessuno spawn', async () => {
  const d = tmp('slprobe');
  const f = path.join(d, 'fake.cjs');
  const marker = path.join(d, 'ran.txt');
  fs.writeFileSync(f, `const a = process.argv[2];
if (a === '--version') { console.log('sandlock 0.9.2'); process.exit(0); }
if (a === 'check') { process.stdout.write('Status: UNSUPPORTED\\n'); process.exit(0); }
require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'x');
`);
  const adapter = iso.createSandlockAdapter({ bin: NODE, prefixArgs: [f], hostPlatform: 'linux' });
  const r = await adapter.run(slSpec(), {});
  assert.equal(r.status, 'BLOCCATO');
  assert.equal(r.category, 'probe-fallito');
  assert.equal(fs.existsSync(marker), false);
});

test('sandlock run: timeout e cancel', async () => {
  const { adapter } = fakeRunSandlock('sleep');
  const t = await adapter.run(slSpec({ timeoutMs: 1000 }), {});
  assert.equal(t.status, 'TIMEOUT');
  assert.equal(t.exitCode, iso.EXIT.TIMEOUT);
  const p = adapter.run(slSpec({ attemptId: 'a9', timeoutMs: 20000 }), {});
  await new Promise((res) => setTimeout(res, 1500));
  assert.equal(adapter.cancel('rsl', 'a9'), true);
  const c = await p;
  assert.equal(c.status, 'ANNULLATO');
  assert.equal(adapter.cancel('rsl', 'a9'), false);
});

// ---- integrazione reale con il vero sandlock (solo Linux con kernel idoneo)
function realSandlockSkipReason() {
  if (process.platform !== 'linux') return `piattaforma ${process.platform}`;
  const r = spawnSync('sandlock', ['check'], { encoding: 'utf8', timeout: 15000 });
  if (r.error) return r.error.code || r.error.message;
  const m = /^\s*Status:\s*(.*?)\s*$/im.exec(String(r.stdout || ''));
  if (!m || !/^(supported|ok|ready)\b/i.test(m[1])) return `Status: ${m ? m[1] : 'assente'}`;
  return null;
}

test('sandlock reale: confinamento di filesystem, rete e figli', async (t) => {
  const why = realSandlockSkipReason();
  if (why) { t.skip(`sandlock non utilizzabile su questo host: ${why}`); return; }
  const adapter = iso.createSandlockAdapter();
  const work = tmp('slreal-work');
  const outside = tmp('slreal-out');
  const secret = path.join(outside, 'segreto.txt');
  fs.writeFileSync(secret, 'SEGRETO-FUORI');
  const sh = (script, n) => adapter.run({ runId: 'real', attemptId: `a${n}`, cwd: work, command: '/bin/sh', args: ['-c', script], timeoutMs: 20000 }, {});

  // Node deve partire (prima era exit 13 per /etc/ssl/openssl.cnf) e /etc resta chiuso
  const nodeRun = (code, n) => adapter.run({ runId: 'real', attemptId: `n${n}`, cwd: work, command: process.execPath, args: ['-e', code], timeoutMs: 20000 }, {});
  const nk = await nodeRun("console.log('NODE-OK')", 1);
  assert.equal(nk.status, 'OK', nk.stderr);
  assert.match(nk.stdout, /NODE-OK/);
  const pw = await nodeRun("try{require('node:fs').readFileSync('/etc/passwd');console.log('LETTO')}catch(e){console.log('NEGATO '+e.code)}", 2);
  assert.match(pw.stdout, /NEGATO (EACCES|EPERM)/, `${pw.status} ${pw.stderr}`);
  assert.ok(!pw.stdout.includes('LETTO'));
  for (const [f, n] of [['/etc/shadow', 3], ['/etc/resolv.conf', 6]]) {
    const dn = await nodeRun(`try{require('node:fs').readFileSync('${f}');console.log('LETTO')}catch(e){console.log('NEGATO '+e.code)}`, n);
    assert.match(dn.stdout, /NEGATO (EACCES|EPERM)/, `${f} ${dn.status} ${dn.stderr}`);
  }
  // Sandlock VIRTUALIZZA /etc/hostname e /etc/hosts (es. "sandbox-NNNN-1"): la lettura puo' riuscire
  // senza essere una falla, ma non deve mai esporre il nome reale dell'host.
  const hn = await nodeRun("try{console.log('H:'+require('node:fs').readFileSync('/etc/hostname','utf8').trim())}catch(e){console.log('NEGATO '+e.code)}", 7);
  assert.ok(!String(hn.stdout).trim().endsWith(`H:${os.hostname()}`), `hostname reale esposto: ${hn.stdout}`);

  const w = await sh('echo dentro > "$PWD/ok.txt" && cat "$PWD/ok.txt"', 1);
  assert.equal(w.status, 'OK', w.stderr);
  assert.match(w.stdout, /dentro/);

  const rd = await sh(`cat ${JSON.stringify(secret)}`, 2);
  assert.notEqual(rd.status, 'OK');
  assert.ok(!rd.stdout.includes('SEGRETO-FUORI'));

  const target = path.join(outside, 'scritto.txt');
  const wr = await sh(`echo x > ${JSON.stringify(target)}`, 3);
  assert.notEqual(wr.status, 'OK');
  assert.equal(fs.existsSync(target), false);

  const net = require('node:net');
  const server = net.createServer((s) => s.end('aperta'));
  await new Promise((res) => server.listen(0, '127.0.0.1', res));
  try {
    const port = server.address().port;
    const code = `const s=require('node:net').connect(${port},'127.0.0.1');s.on('connect',()=>{console.log('CONNESSO');process.exit(0)});s.on('error',(e)=>{console.log('NEGATO '+e.code);process.exit(1)})`;
    const nr = await adapter.run({ runId: 'real', attemptId: 'a4', cwd: work, command: process.execPath, args: ['-e', code], timeoutMs: 20000 }, {});
    assert.match(String(nr.stdout), /NEGATO (EACCES|EPERM)/, `${nr.status} ${nr.stderr}`);
    assert.ok(!String(nr.stdout).includes('CONNESSO'));
    // controllo positivo: fuori dalla sandbox la stessa connessione riesce
    const out = spawnSync(process.execPath, ['-e', code], { encoding: 'utf8', timeout: 15000 });
    assert.match(String(out.stdout), /CONNESSO/);
  } finally { server.close(); }

  const ch = await sh(`sh -c ${JSON.stringify(`cat ${secret}`)}`, 5);
  assert.notEqual(ch.status, 'OK');
  assert.ok(!ch.stdout.includes('SEGRETO-FUORI'));
});

// ---- fase 24: rete con destinazioni esplicite (spec.netAllow)
test('netAllow: --net-allow solo se richiesto, mai --allow-degraded', async () => {
  const none = fakeRunSandlock('ok');
  await none.adapter.run(slSpec(), {});
  assert.ok(!none.argv().includes('--net-allow'));
  const empty = fakeRunSandlock('ok');
  await empty.adapter.run(slSpec({ netAllow: [] }), {});
  assert.ok(!empty.argv().includes('--net-allow'));
  const yes = fakeRunSandlock('ok');
  const r = await yes.adapter.run(slSpec({ netAllow: ['127.0.0.1:8080', 'registry.npmjs.org:443'] }), {});
  assert.equal(r.status, 'OK');
  const a = yes.argv();
  const vals = a.reduce((acc, v, i) => (v === '--net-allow' ? [...acc, a[i + 1]] : acc), []);
  assert.deepEqual(vals, ['127.0.0.1:8080', 'registry.npmjs.org:443']);
  assert.ok(a.indexOf('--net-allow') < a.indexOf('--'));
  assert.ok(!a.includes('--allow-degraded'));
});

test('netAllow: voci non valide danno spec-non-valida', async () => {
  const bads = ['*:80', 'a b:80', 'http://x:80', 'x:0', 'x:65536', 'x:80/path', '-x:80', '--x:80', '0.0.0.0:80', '', 'x', 'x:', ':80', '999.1.1.1:80', 5];
  for (const b of bads) {
    const { adapter } = fakeRunSandlock('ok');
    const r = await adapter.run(slSpec({ netAllow: [b] }), {});
    assert.equal(r.status, 'BLOCCATO', JSON.stringify(b));
    assert.equal(r.category, 'spec-non-valida', JSON.stringify(b));
  }
  for (const v of [['x.org:80', 'x.org:80'], Array.from({ length: 9 }, (_, i) => `h${i}.org:80`), 'x:80']) {
    const { adapter } = fakeRunSandlock('ok');
    const r = await adapter.run(slSpec({ netAllow: v }), {});
    assert.equal(r.category, 'spec-non-valida');
  }
  const { adapter } = fakeRunSandlock('ok');
  const ok8 = await adapter.run(slSpec({ netAllow: Array.from({ length: 8 }, (_, i) => `h${i}.org:80`) }), {});
  assert.equal(ok8.status, 'OK');
});

test('netAllow: fake e mxc falliscono chiusi con rete-non-supportata', async () => {
  for (const be of [iso.createFakeBackend(), iso.createMxcAdapter({ bin: 'caronte-binario-inesistente' })]) {
    const r = await be.run(slSpec({ netAllow: ['127.0.0.1:80'] }), {});
    assert.equal(r.status, 'BLOCCATO');
    assert.equal(r.category, 'rete-non-supportata');
  }
});

test('sandlock reale: --net-allow apre solo la porta indicata', async (t) => {
  const why = realSandlockSkipReason();
  if (why) { t.skip(`sandlock non utilizzabile su questo host: ${why}`); return; }
  const adapter = iso.createSandlockAdapter();
  const work = tmp('slnet-work');
  const net = require('node:net');
  const socks = new Set();
  const mk = () => net.createServer((s) => { socks.add(s); s.on('error', () => {}); s.end('aperta'); }).on('error', () => {});
  const s1 = mk(); const s2 = mk();
  await new Promise((res) => s1.listen(0, '127.0.0.1', res));
  await new Promise((res) => s2.listen(0, '127.0.0.1', res));
  try {
    const p1 = s1.address().port; const p2 = s2.address().port;
    const code = (p) => `const s=require('node:net').connect(${p},'127.0.0.1');s.on('connect',()=>{console.log('CONNESSO');process.exit(0)});s.on('error',(e)=>{console.log('NEGATO '+e.code);process.exit(1)})`;
    const go = (p, n, netAllow) => adapter.run({ runId: 'net', attemptId: `n${n}`, cwd: work, command: process.execPath, args: ['-e', code(p)], timeoutMs: 20000, ...(netAllow ? { netAllow } : {}) }, {});
    const pos = spawnSync(process.execPath, ['-e', code(p1)], { encoding: 'utf8', timeout: 15000 });
    assert.match(String(pos.stdout), /CONNESSO/);
    const d = await go(p1, 1);
    assert.match(String(d.stdout), /NEGATO (EACCES|EPERM)/, `${d.status} ${d.stderr}`);
    const a = await go(p1, 2, [`127.0.0.1:${p1}`]);
    assert.equal(a.status, 'OK', `${a.status} ${a.stderr}`);
    assert.match(String(a.stdout), /CONNESSO/);
    const o = await go(p2, 3, [`127.0.0.1:${p1}`]);
    assert.match(String(o.stdout), /NEGATO (EACCES|EPERM|ECONNREFUSED)/, `${o.status} ${o.stderr}`);
    assert.ok(!String(o.stdout).includes('CONNESSO'));
  } finally {
    for (const k of socks) k.destroy();
    await Promise.all([s1, s2].map((s) => new Promise((r) => s.close(r))));
  }
});

test('hostTool: esclude relativi, cwd, repo e .cmd; taskkill assoluto su win32', () => {
  const iso = require('../isolation.cjs');
  const fsx = require('node:fs'); const osx = require('node:os'); const pathx = require('node:path');
  const repo = fsx.realpathSync.native(fsx.mkdtempSync(pathx.join(osx.tmpdir(), 'caronte-ht-')));
  const ext = process.platform === 'win32' ? '.exe' : '';
  try {
    fsx.writeFileSync(pathx.join(repo, 'fakebin' + ext), 'x');
    fsx.chmodSync(pathx.join(repo, 'fakebin' + ext), 0o755);
    assert.equal(iso.hostTool('fakebin', { env: { PATH: repo }, repoRoot: repo }), null);
    assert.equal(iso.hostTool('fakebin', { env: { PATH: '.' + pathx.delimiter + 'rel' }, repoRoot: repo }), null);
    assert.equal(iso.hostTool('fakebin', { env: { PATH: repo } }), pathx.join(repo, 'fakebin' + ext));
    assert.equal(iso.hostTool('../x', { env: { PATH: repo } }), null);
    if (process.platform === 'win32') {
      fsx.writeFileSync(pathx.join(repo, 'onlycmd.cmd'), 'x');
      assert.equal(iso.hostTool('onlycmd', { env: { PATH: repo } }), null);
      assert.equal(iso.hostTool('taskkill', { env: { PATH: repo, SystemRoot: 'C:\\Windows' } }), 'C:\\Windows\\System32\\taskkill.exe');
    }
  } finally { fsx.rmSync(repo, { recursive: true, force: true }); }
});

test('adapter sandlock con expectedSha256 errato: binario-alterato in probe e run', async () => {
  const iso = require('../isolation.cjs');
  const fsx = require('node:fs'); const osx = require('node:os'); const pathx = require('node:path');
  const d = fsx.mkdtempSync(pathx.join(osx.tmpdir(), 'caronte-sl-'));
  const bin = pathx.join(d, 'sandlock');
  fsx.writeFileSync(bin, 'finto');
  try {
    const a = iso.createSandlockAdapter({ bin, expectedSha256: 'f'.repeat(64) });
    const p = await a.probe();
    assert.equal(p.status, 'BLOCCATO');
    assert.equal(p.category, 'binario-alterato');
    assert.match(p.next, /caronte isolate enable/);
    const gone = iso.createSandlockAdapter({ bin: pathx.join(d, 'assente'), expectedSha256: 'a'.repeat(64) });
    assert.equal((await gone.probe()).category, 'binario-alterato');
  } finally { fsx.rmSync(d, { recursive: true, force: true }); }
});

test('C4 hostTool taskkill ignora SystemRoot dell\'ambiente (win32)', (t) => {
  if (process.platform !== 'win32') return t.skip('solo win32');
  const r = iso.hostTool('taskkill', { PATH: '', SystemRoot: 'C:\\evil' });
  assert.ok(!/evil/i.test(String(r)));
  assert.match(String(r), /system32[\\/]taskkill\.exe$/i);
});

test('C5 sandlock run: sha ricalcolato, binario con sha errato non viene eseguito', async () => {
  const f = path.join(tmp('c5'), 'sl.js');
  const rec = f + '.ran';
  fs.writeFileSync(f, `require('node:fs').writeFileSync(${JSON.stringify(rec)}, 'x');`);
  const a = iso.createSandlockAdapter({ bin: NODE, prefixArgs: [f], hostPlatform: 'linux', expectedSha256: '1'.repeat(64) });
  const r = await a.run(slSpec(), {});
  assert.match(JSON.stringify(r), /binario-alterato/);
  assert.equal(fs.existsSync(rec), false);
});
