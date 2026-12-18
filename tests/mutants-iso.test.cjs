'use strict';
// Test mirati ai mutanti sopravvissuti di isolation.cjs (.icm/qualita/mutanti/iso.txt).
// Helper copiati dai test esistenti (non importati). Fixture in mkdtemp, nessun symlink.
// Solo cio' che richiede POSIX (script sh, HOME) e' saltato con motivo esplicito.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const iso = require('../isolation.cjs');

const POSIX = process.platform !== 'win32';
const SKIP_EXEC = POSIX ? false : 'esegue un finto binario shell: solo POSIX';

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const mk = (p) => fs.mkdtempSync(path.join(os.tmpdir(), `caronte-mutiso-${p}-`));
const privDirs = () => fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('caronte-sandlock-')).sort();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function fakeScript(marker, runTail = '') {
  return `#!/bin/sh\ncase "$1" in\n  --version) echo "sandlock 1.0";;\n  check) echo "Status: supported";;\n  *) ${runTail || `echo ${marker}`};;\nesac\n`;
}
function fakeBin(content) {
  const d = mk('bin');
  const bin = path.join(d, 'sandlock');
  fs.writeFileSync(bin, content, { mode: 0o700 });
  if (POSIX) fs.chmodSync(bin, 0o700);
  return { d, bin };
}
function spec(over) {
  return { runId: 'rt', attemptId: 'a1', cwd: mk('cwd'), command: process.execPath, args: ['-e', '1'], timeoutMs: 1500, ...over };
}
function adapterFor(runTail) {
  const { bin } = fakeBin(fakeScript('', runTail));
  return iso.createSandlockAdapter({ bin, hostPlatform: 'linux' });
}
async function argvOf(over, ctx, scriptTail) {
  const log = path.join(mk('log'), 'argv.txt');
  const a = adapterFor(scriptTail || `printf '%s\\n' "$@" > '${log}'`);
  const r = await a.run(spec(over), ctx || {});
  const argv = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').slice(0, -1) : [];
  return { r, argv };
}
const after = (argv, flag) => argv[argv.indexOf(flag) + 1];

function g(cwd, args) {
  const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args[0]}: ${r.stderr}`);
  return r.stdout.trim();
}

// ------------------------------------------------------------ git() / exportCommit (192, 228)
test('exportCommit su una cartella non repo: errore "git rev-parse fallito: <stderr>"', () => {
  const d = mk('norepo');
  assert.throws(() => iso.exportCommit(d, 'HEAD', path.join(mk('dest'), 'x')), (e) => {
    assert.match(e.message, /^git rev-parse fallito: .*not a git repository/i);
    return true;
  });
});

test('exportCommit rifiuta un gitlink con "submodule rifiutato: <path>"', () => {
  const repo = mk('repo');
  g(repo, ['init', '-q']);
  g(repo, ['update-index', '--add', '--cacheinfo', '160000,1111111111111111111111111111111111111111,sub']);
  g(repo, ['commit', '-q', '-m', 'x']);
  assert.throws(() => iso.exportCommit(repo, 'HEAD', path.join(mk('dest'), 'x')), (e) => {
    assert.equal(e.message, 'submodule rifiutato: sub');
    return true;
  });
});

// ------------------------------------------------------------ digestTree (300)
test('digestTree ordina per percorso completo (a-b < a.txt < a/z)', () => {
  const d = mk('dig');
  fs.mkdirSync(path.join(d, 'a'));
  fs.writeFileSync(path.join(d, 'a', 'z'), 'Z');
  fs.writeFileSync(path.join(d, 'a.txt'), 'T');
  fs.writeFileSync(path.join(d, 'a-b'), 'B');
  const h = crypto.createHash('sha256');
  for (const [p, data] of [['a-b', 'B'], ['a.txt', 'T'], ['a/z', 'Z']]) {
    h.update(`file\0${p}\0${data.length}\0`);
    h.update(Buffer.from(data));
    h.update('\0');
  }
  assert.equal(iso.digestTree(d), h.digest('hex'));
});

// ------------------------------------------------------------ verifyScope (341)
test('verifyScope: allowedWrite deve essere un array non vuoto (fail-safe)', () => {
  const base = mk('vb');
  const cand = mk('vc');
  fs.writeFileSync(path.join(base, 'a.txt'), '1');
  fs.writeFileSync(path.join(cand, 'a.txt'), '2');
  const ok = iso.verifyScope(base, cand, ['a.txt']);
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.modified, ['a.txt']);
  assert.deepEqual(ok.violations, []);
  for (const bad of [[], 'a.txt', null, undefined]) {
    const r = iso.verifyScope(base, cand, bad);
    assert.equal(r.ok, false, `allowedWrite=${JSON.stringify(bad)}`);
    assert.deepEqual(r.violations, ['a.txt']);
  }
  assert.equal(iso.verifyScope(base, cand).ok, false);
});

// ------------------------------------------------------------ probe sandlock (450, 455, 470)
test('probe sandlock: binario inesistente -> backend-mancante con codice errore', () => {
  const r = iso.createSandlockAdapter({ bin: path.join(mk('none'), 'sandlock'), hostPlatform: 'linux' }).probe();
  assert.equal(r.status, 'BLOCCATO');
  assert.equal(r.category, 'backend-mancante');
  assert.equal(r.detail, 'sandlock: ENOENT');
});

test('probe sandlock: esito ok non attestato con versione', { skip: SKIP_EXEC }, () => {
  const r = adapterFor('').probe();
  assert.equal(r.ok, true);
  assert.equal(r.backend, 'sandlock');
  assert.equal(r.version, 'sandlock 1.0');
  assert.equal(r.runAttested, false);
});

test('probe sandlock: errore di spawn su "check" riporta il codice', { skip: SKIP_EXEC }, () => {
  const { bin } = fakeBin('#!/bin/sh\ncase "$1" in\n  --version) echo "sandlock 1.0"; rm -f "$0";;\nesac\n');
  const r = iso.createSandlockAdapter({ bin, hostPlatform: 'linux' }).probe();
  assert.equal(r.status, 'BLOCCATO');
  assert.equal(r.category, 'probe-fallito');
  assert.equal(r.detail, 'sandlock check: ENOENT');
});

// ------------------------------------------------------------ percorsi cwd (488, 489, 503, 513, 515)
function blockedWith(r, detail) {
  assert.equal(r.status, 'BLOCCATO');
  assert.equal(r.exitCode, 78);
  assert.equal(r.phase, 'spec');
  assert.equal(r.category, 'spec-non-valida');
  assert.equal(r.detail, detail);
  assert.equal(r.next, 'correggere la specifica');
}

test('cwd: motivi di rifiuto con testo esatto', { skip: SKIP_EXEC }, async () => {
  const a = adapterFor('');
  blockedWith(await a.run(spec({ cwd: '' }), {}), 'cwd: vuoto');
  blockedWith(await a.run(spec({ cwd: 5 }), {}), 'cwd: vuoto');
  blockedWith(await a.run(spec({ cwd: undefined }), {}), 'cwd: vuoto');
  blockedWith(await a.run(spec({ cwd: '-x' }), {}), 'cwd: inizia-per-trattino');
  blockedWith(await a.run(spec({ cwd: 'rel/dir' }), {}), 'cwd: relativo');
  blockedWith(await a.run(spec({ cwd: `${mk('nul')}\0x` }), {}), 'cwd: nul');
  blockedWith(await a.run(spec({ cwd: path.join(mk('gd'), '.GIT') }), {}), 'cwd: git-dir');
  blockedWith(await a.run(spec({ cwd: '/etc' }), {}), 'cwd: etc');
  blockedWith(await a.run(spec({ cwd: '/etc/ssl' }), {}), 'cwd: etc');
  blockedWith(await a.run(spec({ cwd: '/etc-caronte-inesistente-zz' }), {}), 'cwd: inesistente');
  const f = path.join(mk('f'), 'file.txt');
  fs.writeFileSync(f, 'x');
  blockedWith(await a.run(spec({ cwd: f }), {}), 'cwd: non-directory');
});

test('cwd: home e ~/.claude rifiutati, ~/.claudeX e maiuscole diverse no', { skip: SKIP_EXEC }, async () => {
  const oldHome = process.env.HOME;
  const home = mk('Home');
  process.env.HOME = home;
  try {
    const a = adapterFor('');
    blockedWith(await a.run(spec({ cwd: home }), {}), 'cwd: home');
    fs.mkdirSync(path.join(home, '.claude', 'x'), { recursive: true });
    blockedWith(await a.run(spec({ cwd: path.join(home, '.claude') }), {}), 'cwd: home');
    blockedWith(await a.run(spec({ cwd: path.join(home, '.claude', 'x') }), {}), 'cwd: home');
    fs.mkdirSync(path.join(home, '.claudeX'));
    assert.equal((await a.run(spec({ cwd: path.join(home, '.claudeX') }), {})).status, 'OK');
    const lower = path.join(path.dirname(home), path.basename(home).toLowerCase());
    if (lower !== home && !fs.existsSync(lower)) {
      fs.mkdirSync(path.join(lower, '.claude'), { recursive: true });
      assert.equal((await a.run(spec({ cwd: path.join(lower, '.claude') }), {})).status, 'OK');
    }
  } finally {
    if (oldHome === undefined) delete process.env.HOME; else process.env.HOME = oldHome;
  }
});

// ------------------------------------------------------------ argv sandlock (589, 612, 622, 694, 699)
test('argv: directory del comando aggiunta solo per comandi assoluti fuori /usr', { skip: SKIP_EXEC }, async () => {
  const rel = await argvOf({ command: 'node' });
  assert.ok(!rel.argv.includes('.'));
  const usr = await argvOf({ command: '/usr/bin/true' });
  assert.ok(!usr.argv.includes('/usr/bin'));
  assert.deepEqual(usr.argv.slice(usr.argv.indexOf('--') + 1), ['/usr/bin/true', '-e', '1']);
  if (!process.execPath.startsWith('/usr/')) {
    const abs = await argvOf({});
    const i = abs.argv.indexOf(path.dirname(process.execPath));
    assert.ok(i > 0);
    assert.equal(abs.argv[i - 1], '-r');
  }
});

test('argv: cwd scrivibile, limiti e comando dopo "--"', { skip: SKIP_EXEC }, async () => {
  const s = spec({ memoryMb: 16384, maxProcs: 5, timeoutMs: 1500 });
  const { r, argv } = await argvOf(s);
  assert.equal(r.status, 'OK');
  assert.deepEqual(argv.slice(0, 2), ['run', '--clean-env']);
  assert.equal(argv[argv.indexOf(s.cwd) - 1], '-w');
  assert.equal(after(argv, '-m'), '16384M');
  assert.equal(after(argv, '-P'), '5');
  assert.equal(after(argv, '-t'), '2');
  assert.deepEqual(argv.slice(argv.indexOf('--') + 1), [process.execPath, '-e', '1']);
});

test('argv: valori di default dei limiti', { skip: SKIP_EXEC }, async () => {
  const d = await argvOf({ timeoutMs: undefined });
  assert.equal(after(d.argv, '-m'), '4096M');
  assert.equal(after(d.argv, '-P'), '64');
  assert.equal(after(d.argv, '-t'), '30');
  for (const mp of [0, -1, 1.5, '3']) assert.equal(after((await argvOf({ maxProcs: mp })).argv, '-P'), '64');
  assert.equal(after((await argvOf({ maxProcs: 1 })).argv, '-P'), '1');
  assert.equal(after((await argvOf({ memoryMb: 1 })).argv, '-m'), '1M');
  assert.equal(after((await argvOf({ timeoutMs: 1000 })).argv, '-t'), '1');
  assert.equal(after((await argvOf({ timeoutMs: 1001 })).argv, '-t'), '2');
  assert.equal(after((await argvOf({ timeoutMs: 0 })).argv, '-t'), '30');
});

test('memoryMb: 16385, 0, negativo, frazione e stringa rifiutati', { skip: SKIP_EXEC }, async () => {
  const a = adapterFor('');
  for (const m of [16385, 0, -1, 1.5, '8']) {
    const r = await a.run(spec({ memoryMb: m }), {});
    blockedWith(r, 'memoryMb: deve essere un intero tra 1 e 16384');
  }
  assert.equal((await a.run(spec({ memoryMb: 16384 }), {})).status, 'OK');
  assert.equal((await a.run(spec({ memoryMb: null }), {})).status, 'OK');
});

test('argv: env, envAllow e tmpDir', { skip: SKIP_EXEC }, async () => {
  process.env.MUTISO_ALLOWED = 'val';
  try {
    const { argv } = await argvOf({ env: { FOO: 'bar' }, envAllow: ['MUTISO_ALLOWED'] });
    assert.ok(argv.includes('FOO=bar'));
    assert.ok(argv.includes('MUTISO_ALLOWED=val'));
    const own = argv.find((x) => x.startsWith('TMPDIR='));
    assert.ok(own);
    assert.equal(fs.existsSync(own.slice('TMPDIR='.length)), false, 'tmp privato rimosso');
    const keep = mk('keep');
    const k = await argvOf({}, { tmpDir: keep });
    assert.ok(k.argv.some((x) => x.startsWith('TMPDIR=') && x.endsWith(path.basename(keep))));
    assert.equal(fs.existsSync(keep), true, 'tmp del chiamante conservato');
  } finally {
    delete process.env.MUTISO_ALLOWED;
  }
  const bad = await adapterFor('').run(spec({ env: { PATH: '/x' } }), {});
  assert.equal(bad.status, 'BLOCCATO');
  assert.equal(bad.phase, 'spec');
  assert.equal(bad.category, 'spec-non-valida');
  assert.equal(bad.next, 'correggere la specifica');
  assert.match(bad.detail, /PATH/);
});

// ------------------------------------------------------------ esecuzione sandlock (710, 719, 729, 751, 774, 784)
test('sandlock: PATH host, stdin chiuso, stdout/stderr esatti, esito attestato', { skip: SKIP_EXEC }, async () => {
  const log = path.join(mk('p'), 'path.txt');
  await adapterFor(`printf '%s' "$PATH" > '${log}'`).run(spec(), {});
  assert.equal(fs.readFileSync(log, 'utf8'), process.env.PATH || '');
  const eof = await adapterFor('if read x; then echo more; else echo eof; fi').run(spec(), {});
  assert.equal(eof.stdout, 'eof\n');
  const r = await adapterFor('echo ciao; echo err >&2').run(spec(), {});
  assert.equal(r.status, 'OK');
  assert.equal(r.exitCode, 0);
  assert.equal(r.childExit, 0);
  assert.equal(r.stdout, 'ciao\n');
  assert.equal(r.stderr, 'err\n');
  assert.equal(r.attested, true);
  assert.equal(r.simulated, false);
  assert.equal(r.backend, 'sandlock');
  assert.equal(r.sandlockVersion, 'sandlock 1.0');
  const f = await adapterFor('exit 3').run(spec(), {});
  assert.equal(f.status, 'FALLITO');
  assert.equal(f.exitCode, 1);
  assert.equal(f.childExit, 3);
  assert.equal(f.attested, true);
  assert.equal(f.stdout, '');
  assert.equal(f.stderr, '');
});

test('sandlock: confinement failed senza stdout -> BLOCCATO, con stdout -> FALLITO', { skip: SKIP_EXEC }, async () => {
  const b = await adapterFor("echo 'confinement failed: boom' >&2; echo second >&2; exit 1").run(spec(), {});
  assert.equal(b.status, 'BLOCCATO');
  assert.equal(b.exitCode, 78);
  assert.equal(b.phase, 'spawn');
  assert.equal(b.category, 'confinamento-fallito');
  assert.equal(b.detail, 'confinement failed: boom');
  assert.equal(b.next, 'usare un kernel Linux con Landlock ABI >= 6 (>= 6.12)');
  const long = await adapterFor(`echo 'sandlock child: ${'a'.repeat(400)}' >&2; exit 1`).run(spec(), {});
  assert.equal(long.category, 'confinamento-fallito');
  assert.equal(long.detail.length, 300);
  const withOut = await adapterFor("echo x; echo 'confinement failed' >&2; exit 1").run(spec(), {});
  assert.equal(withOut.status, 'FALLITO');
  assert.equal(withOut.stdout, 'x\n');
});

test('sandlock: timeout host e annullamento', { skip: SKIP_EXEC }, async () => {
  const t0 = Date.now();
  const t = await adapterFor('sleep 30').run(spec({ timeoutMs: 300 }), {});
  assert.equal(t.status, 'TIMEOUT');
  assert.equal(t.exitCode, 124);
  assert.ok(Date.now() - t0 >= 700, 'timer host = timeoutMs + 500');
  const a = adapterFor('sleep 30');
  assert.equal(a.cancel('rt', 'a1'), false);
  const p = a.run(spec({ timeoutMs: 20000 }), {});
  await sleep(200);
  assert.equal(a.cancel('rt', 'a1'), true);
  const c = await p;
  assert.equal(c.status, 'ANNULLATO');
  assert.equal(c.exitCode, 130);
  assert.equal(a.cancel('rt', 'a1'), false);
});

// ------------------------------------------------------------ snapshotVerifiedBinary (668, 671, 680)
test('snapshotVerifiedBinary: blocchi con testo esatto', () => {
  const next = 'rilanciare caronte isolate enable';
  const miss = iso.snapshotVerifiedBinary(path.join(mk('s'), 'nope'), sha('x'));
  assert.equal(miss.status, 'BLOCCATO');
  assert.equal(miss.category, 'binario-alterato');
  assert.equal(miss.detail, 'sandlock: binario illeggibile (ENOENT)');
  assert.equal(miss.next, next);
  const f = path.join(mk('s'), 'bin');
  fs.writeFileSync(f, 'x');
  const diff = iso.snapshotVerifiedBinary(f, sha('y'));
  assert.equal(diff.category, 'binario-alterato');
  assert.equal(diff.detail, 'sandlock: impronta del binario diversa da quella fissata');
  assert.equal(diff.next, next);
  const before = privDirs();
  const coded = iso.snapshotVerifiedBinary(f, sha('x'), { write: () => { throw Object.assign(new Error('m'), { code: 'EACCES' }); } });
  assert.equal(coded.category, 'binario-alterato');
  assert.equal(coded.detail, 'sandlock: copia privata non creata (EACCES)');
  const plain = iso.snapshotVerifiedBinary(f, sha('x'), { write: () => { throw new Error('senza codice'); } });
  assert.equal(plain.detail, 'sandlock: copia privata non creata (senza codice)');
  assert.deepEqual(privDirs(), before);
});

test('snapshotVerifiedBinary: copia privata e cleanup ricorsivo idempotente', () => {
  const f = path.join(mk('s'), 'bin');
  fs.writeFileSync(f, 'contenuto');
  const snap = iso.snapshotVerifiedBinary(f, sha('contenuto'));
  assert.equal(fs.readFileSync(snap.path, 'utf8'), 'contenuto');
  const dir = path.dirname(snap.path);
  assert.ok(path.basename(dir).startsWith('caronte-sandlock-'));
  fs.mkdirSync(path.join(dir, 'extra'));
  fs.writeFileSync(path.join(dir, 'extra', 'f'), '1');
  snap.cleanup();
  assert.equal(fs.existsSync(dir), false);
  snap.cleanup();
});

// ------------------------------------------------------------ backend fake (884, 899, 919, 922, 961)
const nodeSpec = (code, over) => spec({ args: ['-e', code], ...over });

test('fake: esiti OK/FALLITO simulati, env, stdin e tmp', async () => {
  const b = iso.createFakeBackend({ simulateFs: false });
  const ok = await b.run(nodeSpec('process.stdout.write("hi")'), {});
  assert.equal(ok.status, 'OK');
  assert.equal(ok.exitCode, 0);
  assert.equal(ok.stdout, 'hi');
  assert.equal(ok.attested, false);
  assert.equal(ok.simulated, true);
  const ko = await b.run(nodeSpec('process.exit(3)'), {});
  assert.equal(ko.status, 'FALLITO');
  assert.equal(ko.exitCode, 1);
  assert.equal(ko.childExit, 3);
  assert.equal(ko.attested, false);
  assert.equal(ko.simulated, true);
  process.env.MUTISO_ALLOWED = 'val';
  try {
    const e = await b.run(nodeSpec('process.stdout.write(`${process.env.FOO}|${process.env.MUTISO_ALLOWED}`)', { env: { FOO: 'bar' }, envAllow: ['MUTISO_ALLOWED'] }), {});
    assert.equal(e.stdout, 'bar|val');
  } finally {
    delete process.env.MUTISO_ALLOWED;
  }
  const eof = await b.run(nodeSpec('process.stdin.on("end",()=>process.stdout.write("eof")).resume()'), {});
  assert.equal(eof.stdout, 'eof');
  const own = await b.run(nodeSpec('process.stdout.write(process.env.TEMP)'), {});
  assert.equal(fs.existsSync(own.stdout), false, 'tmp privato rimosso');
  const keep = mk('keep');
  const k = await b.run(nodeSpec('process.stdout.write(process.env.TEMP)'), { tmpDir: keep });
  assert.equal(k.stdout, keep);
  assert.equal(fs.existsSync(keep), true);
  await assert.rejects(b.run(nodeSpec('1', { env: { PATH: 'x' } }), {}), (err) => /PATH/.test(err.message));
});

test('fake: timeout, annullamento e cancel su chiave ignota', async () => {
  const b = iso.createFakeBackend({ simulateFs: false });
  assert.equal(b.cancel('rt', 'a1'), false);
  const t = await b.run(nodeSpec('setTimeout(()=>{},30000)', { timeoutMs: 300 }), {});
  assert.equal(t.status, 'TIMEOUT');
  assert.equal(t.exitCode, 124);
  const p = b.run(nodeSpec('setTimeout(()=>{},30000)', { timeoutMs: 20000 }), {});
  await sleep(300);
  assert.equal(b.cancel('rt', 'a1'), true);
  const c = await p;
  assert.equal(c.status, 'ANNULLATO');
  assert.equal(c.exitCode, 130);
  assert.equal(b.cancel('rt', 'a1'), false);
});

test('fake: probe e rete', async () => {
  assert.deepEqual(iso.createFakeBackend().probe(), { ok: true, backend: 'fake', version: 'fake-1', tier: 'simulato', runAttested: false });
  const na = iso.createFakeBackend({ available: false }).probe();
  assert.equal(na.category, 'backend-mancante');
  assert.equal(na.detail, 'fake non disponibile');
  assert.equal(na.next, 'configurare un backend');
  const neg = iso.createFakeBackend({ probeOk: false }).probe();
  assert.equal(neg.category, 'probe-fallito');
  assert.equal(neg.detail, 'fake probe negativo');
  assert.equal(neg.next, 'verificare postura');
  const b = iso.createFakeBackend({ simulateFs: false });
  const net = await b.run(nodeSpec('1', { netAllow: ['example.com:443'] }), {});
  assert.equal(net.phase, 'spec');
  assert.equal(net.category, 'rete-non-supportata');
  assert.equal(net.detail, 'netAllow non supportato dal backend fake');
  assert.equal(net.next, 'usare sandlock');
  assert.equal((await b.run(nodeSpec('1', { netAllow: [] }), {})).status, 'OK');
  assert.equal((await b.run(nodeSpec('1', { netAllow: null }), {})).status, 'OK');
});

// ------------------------------------------------------------ launcher probe/run/cancel (979, 980, 987, 1005)
test('launcher probe: casi di backend assente, negativo, bloccato, eccezione', () => {
  const none = 'nessun backend configurato';
  for (const be of [undefined, null, {}, { probe: 'x' }]) {
    const r = iso.probe({}, be);
    assert.equal(r.status, 'BLOCCATO');
    assert.equal(r.category, 'backend-mancante');
    assert.equal(r.detail, none);
    assert.equal(r.next, 'configurare sandlock (Linux) o mxc (Windows)');
  }
  const okRes = { ok: true, x: 1 };
  assert.equal(iso.probe({}, { probe: () => okRes }), okRes);
  for (const res of [{ ok: false }, undefined, null, 0]) {
    const r = iso.probe({}, { probe: () => res });
    assert.equal(r.category, 'probe-fallito');
    assert.equal(r.detail, 'probe negativo');
    assert.equal(r.next, 'verificare backend');
  }
  const blk = iso.blocked({ category: 'altra', detail: 'd', next: 'n' });
  assert.equal(iso.probe({}, { probe: () => blk }), blk);
  const thr = iso.probe({}, { probe: () => { throw new Error('esplode'); } });
  assert.equal(thr.category, 'probe-fallito');
  assert.equal(thr.detail, 'esplode');
  assert.equal(thr.next, 'verificare backend');
});

test('launcher run: spec incompleta, ruolo, probe negativo, duplicato, eccezione', async () => {
  const be = iso.createFakeBackend({ simulateFs: false });
  const full = nodeSpec('1');
  for (const miss of ['runId', 'attemptId', 'command']) {
    const s = { ...full, [miss]: '' };
    const r = await iso.run(s, be);
    assert.equal(r.status, 'BLOCCATO');
    assert.equal(r.role, 'worker');
    assert.equal(r.phase, 'spec');
    assert.equal(r.category, 'spec-non-valida');
    assert.equal(r.detail, 'servono runId, attemptId, command');
    assert.equal(r.next, 'correggere la specifica');
  }
  for (const s of [undefined, null]) assert.equal((await iso.run(s, be)).detail, 'servono runId, attemptId, command');
  assert.equal((await iso.run({ ...full, command: '', role: 'reviewer' }, be)).role, 'reviewer');
  const ok = await iso.run({ ...full, role: 'reviewer' }, be);
  assert.equal(ok.role, 'reviewer');
  assert.equal(ok.runId, 'rt');
  assert.equal(ok.attemptId, 'a1');
  assert.equal(ok.status, 'OK');
  assert.equal((await iso.run(full, be)).role, 'worker');
  const neg = await iso.run(full, { probe: () => ({ ok: false }), run: async () => ({}) });
  assert.equal(neg.role, 'worker');
  assert.equal(neg.phase, 'probe');
  assert.equal(neg.category, 'probe-fallito');
  const thr = await iso.run(full, { probe: () => ({ ok: true }), run: async () => { throw new Error('boom'); } });
  assert.equal(thr.role, 'worker');
  assert.equal(thr.phase, 'spawn');
  assert.equal(thr.category, 'spawn-fallito');
  assert.equal(thr.detail, 'boom');
  assert.equal(thr.next, 'verificare backend');
});

test('launcher: tentativo duplicato e cancel', async () => {
  const be = iso.createFakeBackend({ simulateFs: false });
  assert.deepEqual(iso.cancel('rt', 'a1'), { cancelled: false });
  const first = iso.run(nodeSpec('setTimeout(()=>{},30000)', { timeoutMs: 20000 }), be);
  await sleep(300);
  const dup = await iso.run(nodeSpec('1', { role: 'reviewer' }), be);
  assert.equal(dup.status, 'BLOCCATO');
  assert.equal(dup.role, 'reviewer');
  assert.equal(dup.phase, 'run');
  assert.equal(dup.category, 'tentativo-duplicato');
  assert.equal(dup.detail, 'rt/a1');
  assert.equal(dup.next, 'usare un nuovo attemptId');
  assert.deepEqual(iso.cancel('rt', 'a1'), { cancelled: true });
  assert.equal((await first).status, 'ANNULLATO');
  assert.deepEqual(iso.cancel('rt', 'a1'), { cancelled: false });
});
