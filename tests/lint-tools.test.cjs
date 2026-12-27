const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const lt = require('../tools/static-analysis/lint-tools.cjs');

const LOCK = path.join(__dirname, '..', 'tools', 'static-analysis', 'eslint', 'package-lock.json');
const LOCK_SHA = crypto.createHash('sha256').update(fs.readFileSync(LOCK)).digest('hex');
const HINT = 'esegui node tools/static-analysis/lint-tools.cjs install';

function tmp(t) {
  const d = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'lint-tools-')));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
}

function writePackages(cwd, versions) {
  for (const [name, version] of Object.entries(versions)) {
    const dir = path.join(cwd, 'node_modules', name);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name, version }));
  }
}

function fakeRun(calls, versions = lt.PINNED) {
  return (command, args, options) => {
    calls.push({ command, args, options });
    writePackages(options.cwd, versions);
    return { status: 0 };
  };
}

function setup(t, extra = {}) {
  const root = tmp(t);
  const calls = [];
  const opts = { env: { CARONTE_LINT_TOOLS: root }, home: '/nonexistent', run: fakeRun(calls), ...extra };
  return { root, calls, opts, dir: path.join(root, `eslint-${LOCK_SHA.slice(0, 8)}`) };
}

const leftovers = root => fs.readdirSync(root).filter(n => n.endsWith('.part'));

test('PINNED ha versioni esatte come package.json', () => {
  assert.deepEqual(lt.PINNED, {
    '@typescript-eslint/parser': '8.77.0', eslint: '10.17.0', 'eslint-plugin-sonarjs': '4.2.3', typescript: '6.0.3',
  });
});

test('toolsRoot: variabile o cartella dell\'utente', () => {
  assert.equal(lt.toolsRoot({ CARONTE_LINT_TOOLS: '/x' }, '/h'), '/x');
  assert.equal(lt.toolsRoot({}, '/h'), path.join('/h', '.caronte', 'lint-tools'));
});

test('A1: check senza manifest', t => {
  const s = setup(t);
  const r = lt.check(s.opts);
  assert.equal(r.ok, false);
  assert.equal(r.dir, s.dir);
  assert.deepEqual(r.errors, [`analizzatore mancante: eslint; ${HINT}`]);
});

test('A4: install riuscito, manifest e check ok', t => {
  const s = setup(t);
  const r = lt.install(s.opts);
  assert.deepEqual(r, { dir: s.dir, lockSha256: LOCK_SHA });
  const manifest = JSON.parse(fs.readFileSync(path.join(s.dir, 'manifest.json'), 'utf8'));
  assert.deepEqual(manifest, { version: 1, lockSha256: LOCK_SHA, packages: lt.PINNED });
  assert.deepEqual(lt.check(s.opts), { ok: true, dir: s.dir, errors: [] });
  assert.deepEqual(leftovers(s.root), []);
  assert.deepEqual(fs.readFileSync(path.join(s.dir, 'package-lock.json')), fs.readFileSync(LOCK));
});

test('install: npm con argomenti, cwd .part e shell solo su Windows', t => {
  const linux = setup(t, { platform: 'linux' });
  lt.install(linux.opts);
  const call = linux.calls[0];
  assert.equal(call.command, 'npm');
  assert.deepEqual(call.args, ['ci', '--ignore-scripts', '--no-audit', '--no-fund']);
  assert.equal(call.options.shell, false);
  assert.equal(path.dirname(call.options.cwd), linux.root);
  assert.match(path.basename(call.options.cwd), /^\..+\.part$/);
  const win = setup(t, { platform: 'win32' });
  lt.install(win.opts);
  assert.equal(win.calls[0].options.shell, true);
});

test('install: npm_execpath presente usa node, assente usa npm', t => {
  const withPath = setup(t);
  withPath.opts.env.npm_execpath = '/x/npm-cli.js';
  lt.install(withPath.opts);
  assert.equal(withPath.calls[0].command, process.execPath);
  assert.deepEqual(withPath.calls[0].args.slice(0, 2), ['/x/npm-cli.js', 'ci']);
  assert.equal(withPath.calls[0].options.shell, false);
});

test('npmCommand: shell solo per npm su win32', () => {
  assert.deepEqual(lt.npmCommand({}, 'linux'), { command: 'npm', prefix: [], shell: false });
  assert.deepEqual(lt.npmCommand({}, 'win32'), { command: 'npm', prefix: [], shell: true });
  assert.deepEqual(lt.npmCommand({ npm_execpath: 'p' }, 'win32'), { command: process.execPath, prefix: ['p'], shell: false });
});

test('check senza argomenti usa process.env e la home reale', t => {
  const root = tmp(t);
  const old = process.env.CARONTE_LINT_TOOLS;
  process.env.CARONTE_LINT_TOOLS = root;
  t.after(() => { if (old === undefined) delete process.env.CARONTE_LINT_TOOLS; else process.env.CARONTE_LINT_TOOLS = old; });
  assert.ok(lt.check().dir.startsWith(root));
  delete process.env.CARONTE_LINT_TOOLS;
  assert.ok(lt.check().dir.startsWith(path.join(os.homedir(), '.caronte', 'lint-tools')));
});

test('defaultSleep attende almeno i ms chiesti', () => {
  const t0 = process.hrtime.bigint();
  lt.defaultSleep(30);
  assert.ok(process.hrtime.bigint() - t0 >= 29_000_000n);
});

test('cli: uscita predefinita con a capo', t => {
  const s = installed(t);
  const o = process.stdout.write;
  const e = process.stderr.write;
  const out = [];
  const err = [];
  process.stdout.write = s => { out.push(s); return true; };
  process.stderr.write = s => { err.push(s); return true; };
  try {
    assert.equal(lt.cli(['x']), 2);
    assert.equal(lt.cli(['check'], {}, { env: { CARONTE_LINT_TOOLS: '/nonexistent/zz' }, home: '/h' }), 1);
    assert.equal(lt.cli(['check'], {}, s.opts), 0);
  } finally {
    process.stdout.write = o;
    process.stderr.write = e;
  }
  assert.deepEqual(out, ['ok\n']);
  assert.equal(err[0], 'uso: lint-tools.cjs install|check [eslint|ruff|spotbugs] [--json]\n');
  assert.equal(err[1], `analizzatore mancante: eslint; ${HINT}\n`);
});

test('check: assente solo nel manifest o solo in node_modules', t => {
  const s = installed(t);
  const file = path.join(s.dir, 'manifest.json');
  const m = JSON.parse(fs.readFileSync(file, 'utf8'));
  delete m.packages.typescript;
  fs.writeFileSync(file, JSON.stringify(m));
  assert.deepEqual(lt.check(s.opts).errors, [`analizzatore mancante: eslint; ${HINT}`]);
  const s2 = installed(t);
  fs.rmSync(path.join(s2.dir, 'node_modules', 'typescript'), { recursive: true });
  assert.deepEqual(lt.check(s2.opts).errors, [`analizzatore mancante: eslint; ${HINT}`]);
});

test('A3: status diverso da 0, nessuna cartella .part', t => {
  const s = setup(t, { run: () => ({ status: 7 }) });
  assert.throws(() => lt.install(s.opts), { message: `npm non disponibile o installazione fallita (7): ${HINT}` });
  assert.deepEqual(leftovers(s.root), []);
  assert.equal(fs.existsSync(s.dir), false);
});

test('install: status 1 e errore di spawn falliscono', t => {
  const one = setup(t, { run: () => ({ status: 1 }) });
  assert.throws(() => lt.install(one.opts), /\(1\)/);
  const spawn = setup(t, { run: () => ({ status: 0, error: Object.assign(new Error('x'), { code: 'ENOENT' }) }) });
  assert.throws(() => lt.install(spawn.opts), /\(ENOENT\)/);
  const noCode = setup(t, { run: () => ({ status: null, error: new Error('boom') }) });
  assert.throws(() => lt.install(noCode.opts), /\(boom\)/);
  assert.deepEqual(leftovers(spawn.root), []);
});

test('install: versione installata diversa fallisce e toglie .part', t => {
  const s = setup(t);
  s.opts.run = fakeRun(s.calls, { ...lt.PINNED, eslint: '9.0.0' });
  assert.throws(() => lt.install(s.opts), { message: `analizzatore alterato: eslint (atteso eslint@10.17.0, trovato 9.0.0); ${HINT}` });
  assert.deepEqual(leftovers(s.root), []);
});

test('install: cartella valida già presente, nessun npm', t => {
  const s = setup(t);
  lt.install(s.opts);
  s.calls.length = 0;
  assert.deepEqual(lt.install(s.opts), { dir: s.dir, lockSha256: LOCK_SHA });
  assert.equal(s.calls.length, 0);
});

test('install: cartella alterata viene sostituita', t => {
  const s = setup(t);
  lt.install(s.opts);
  fs.writeFileSync(path.join(s.dir, 'stray.txt'), 'x');
  writePackages(s.dir, { eslint: '1.0.0' });
  s.calls.length = 0;
  lt.install(s.opts);
  assert.equal(s.calls.length, 1);
  assert.equal(fs.existsSync(path.join(s.dir, 'stray.txt')), false);
  assert.equal(lt.check(s.opts).ok, true);
});

function installed(t) {
  const s = setup(t);
  lt.install(s.opts);
  return s;
}

test('A2: versione diversa nel manifest', t => {
  const s = installed(t);
  const file = path.join(s.dir, 'manifest.json');
  const m = JSON.parse(fs.readFileSync(file, 'utf8'));
  m.packages.typescript = '5.0.0';
  fs.writeFileSync(file, JSON.stringify(m));
  assert.deepEqual(lt.check(s.opts).errors, [`analizzatore alterato: eslint (atteso typescript@6.0.3, trovato 5.0.0); ${HINT}`]);
});

test('A2: versione diversa in node_modules', t => {
  const s = installed(t);
  writePackages(s.dir, { 'eslint-plugin-sonarjs': '1.2.3' });
  const r = lt.check(s.opts);
  assert.equal(r.ok, false);
  assert.deepEqual(r.errors, [`analizzatore alterato: eslint (atteso eslint-plugin-sonarjs@4.2.3, trovato 1.2.3); ${HINT}`]);
});

test('check: manifest con sha diverso, versione o pacchetti assenti', t => {
  const s = installed(t);
  const file = path.join(s.dir, 'manifest.json');
  const original = fs.readFileSync(file, 'utf8');
  const missing = [`analizzatore mancante: eslint; ${HINT}`];
  for (const patch of [{ lockSha256: 'x' }, { version: 2 }, { packages: undefined }]) {
    fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(original), ...patch }));
    assert.deepEqual(lt.check(s.opts).errors, missing);
  }
  fs.writeFileSync(file, '{non json');
  assert.deepEqual(lt.check(s.opts).errors, missing);
});

test('check: pacchetto mancante o package.json senza versione', t => {
  const s = installed(t);
  const pkg = path.join(s.dir, 'node_modules', 'eslint', 'package.json');
  fs.writeFileSync(pkg, JSON.stringify({ name: 'eslint' }));
  assert.equal(lt.check(s.opts).errors[0], `analizzatore mancante: eslint; ${HINT}`);
  fs.rmSync(path.join(s.dir, 'node_modules', 'eslint'), { recursive: true });
  assert.equal(lt.check(s.opts).errors[0], `analizzatore mancante: eslint; ${HINT}`);
});

test('renameRetry: ritenta su EPERM, EBUSY, EACCES', () => {
  for (const code of ['EPERM', 'EBUSY', 'EACCES']) {
    let n = 0;
    const waits = [];
    const fsImpl = {
      renameSync() {
        if (++n < 3) { throw Object.assign(new Error(code), { code }); }
        return 'ok';
      },
    };
    assert.equal(lt.renameRetry('a', 'b', { fsImpl, sleep: ms => waits.push(ms) }), 'ok');
    assert.equal(n, 3);
    assert.deepEqual(waits, [200, 200]);
  }
});

test('renameRetry: altro errore o tentativi finiti rilanciano', () => {
  let n = 0;
  const other = { renameSync() { n++; throw Object.assign(new Error('x'), { code: 'ENOENT' }); } };
  assert.throws(() => lt.renameRetry('a', 'b', { fsImpl: other, sleep() {} }), { code: 'ENOENT' });
  assert.equal(n, 1);
  n = 0;
  const busy = { renameSync() { n++; throw Object.assign(new Error('x'), { code: 'EBUSY' }); } };
  assert.throws(() => lt.renameRetry('a', 'b', { fsImpl: busy, sleep() {} }), { code: 'EBUSY' });
  assert.equal(n, 3);
  n = 0;
  assert.throws(() => lt.renameRetry('a', 'b', { fsImpl: busy, attempts: 2, sleep() {} }), { code: 'EBUSY' });
  assert.equal(n, 2);
});

function runCli(argv, opts) {
  const out = [];
  const err = [];
  const code = lt.cli(argv, { out: s => out.push(s), err: s => err.push(s) }, opts);
  return { code, out, err };
}

test('CLI: uso errato esce con 2', t => {
  const s = setup(t);
  for (const argv of [[], ['ignoto'], ['check', 'ignoto'], ['install', 'eslint', 'ruff']]) {
    const r = runCli(argv, s.opts);
    assert.equal(r.code, 2);
    assert.deepEqual(r.err, ['uso: lint-tools.cjs install|check [eslint|ruff|spotbugs] [--json]']);
    assert.deepEqual(r.out, []);
  }
});

test('CLI: check su cartella vuota esce con 1 e scrive su stderr', t => {
  const s = setup(t);
  const r = runCli(['check'], s.opts);
  assert.equal(r.code, 1);
  assert.deepEqual(r.err, [`analizzatore mancante: eslint; ${HINT}`]);
  assert.deepEqual(r.out, []);
});

test('CLI: install e check escono con 0, con e senza --json', t => {
  const s = setup(t);
  const inst = runCli(['install'], s.opts);
  assert.equal(inst.code, 0);
  assert.deepEqual(inst.out, [`installato in ${s.dir}`]);
  assert.deepEqual(runCli(['check'], s.opts).out, ['ok']);
  const json = runCli(['check', '--json'], s.opts);
  assert.deepEqual(JSON.parse(json.out[0]), { ok: true, dir: s.dir, errors: [] });
  const ij = runCli(['install', '--json'], s.opts);
  assert.deepEqual(JSON.parse(ij.out[0]), { dir: s.dir, lockSha256: LOCK_SHA });
});

test('CLI: install fallito esce con 1', t => {
  const s = setup(t, { run: () => ({ status: 7 }) });
  const r = runCli(['install'], s.opts);
  assert.equal(r.code, 1);
  assert.match(r.err[0], /\(7\)/);
});

test('lockfile: versione 3 e integrity su ogni voce', () => {
  const lock = JSON.parse(fs.readFileSync(LOCK, 'utf8'));
  assert.equal(lock.lockfileVersion, 3);
  const entries = Object.entries(lock.packages).filter(([k, v]) => k && !v.inBundle && !v.link);
  assert.ok(entries.length > 0);
  for (const [key, v] of entries) assert.ok(v.integrity, key);
  for (const [name, version] of Object.entries(lt.PINNED)) assert.equal(lock.packages[`node_modules/${name}`].version, version);
});

test('install: un secondo installatore completa la cartella durante npm, viene riusata', t => {
  const s = setup(t);
  const inner = fakeRun([]);
  s.opts.run = (command, args, options) => {
    inner(command, args, options);
    lt.install({ ...s.opts, run: fakeRun([]) });
    fs.writeFileSync(path.join(s.dir, 'sentinel.txt'), 'x');
    return { status: 0 };
  };
  assert.deepEqual(lt.install(s.opts), { dir: s.dir, lockSha256: LOCK_SHA });
  assert.equal(fs.readFileSync(path.join(s.dir, 'sentinel.txt'), 'utf8'), 'x');
  assert.equal(lt.check(s.opts).ok, true);
  assert.deepEqual(fs.readdirSync(s.root).filter(n => n.startsWith('.')), []);
});

test('install: rename fallito con cartella già valida la riusa, altrimenti rilancia', t => {
  const s = setup(t);
  const real = fs.renameSync;
  let busy = false;
  t.mock.method(fs, 'renameSync', (from, to) => {
    if (!path.basename(from).endsWith('.part') || busy) return real(from, to);
    busy = true;
    lt.install({ ...s.opts, run: fakeRun([]) });
    busy = false;
    throw Object.assign(new Error('x'), { code: 'ENOENT' });
  });
  assert.equal(lt.install(s.opts).dir, s.dir);
  const bad = setup(t);
  assert.throws(() => lt.install(bad.opts), { code: 'ENOENT' });
});

test('install: una cartella valida non viene mai rinominata, nemmeno se il rename diretto fallisce', t => {
  const s = setup(t);
  const real = fs.renameSync;
  const fromDir = [];
  let busy = false;
  t.mock.method(fs, 'renameSync', (from, to) => {
    if (from === s.dir) fromDir.push(to);
    if (!path.basename(from).endsWith('.part') || busy) return real(from, to);
    busy = true;
    lt.install({ ...s.opts, run: fakeRun([]) });
    busy = false;
    throw Object.assign(new Error('x'), { code: process.platform === 'win32' ? 'EPERM' : 'ENOTEMPTY' });
  });
  assert.equal(lt.install(s.opts).dir, s.dir);
  assert.deepEqual(fromDir, []);
  assert.equal(lt.check(s.opts).ok, true);
});

test('install: cartella finale non valida, il rename diretto fallisce, viene spostata di lato e sostituita', t => {
  const s = setup(t);
  fs.mkdirSync(s.dir, { recursive: true });
  fs.writeFileSync(path.join(s.dir, 'rotto.txt'), 'x');
  const real = fs.renameSync;
  const calls = [];
  t.mock.method(fs, 'renameSync', (from, to) => {
    calls.push([path.basename(from), path.basename(to)]);
    if (from.endsWith('.part') && to === s.dir && fs.existsSync(s.dir)) {
      throw Object.assign(new Error('x'), { code: process.platform === 'win32' ? 'EPERM' : 'ENOTEMPTY' });
    }
    return real(from, to);
  });
  assert.equal(lt.install(s.opts).dir, s.dir);
  assert.equal(lt.check(s.opts).ok, true);
  assert.ok(!fs.existsSync(path.join(s.dir, 'rotto.txt')));
  assert.ok(calls.some(([from]) => from === path.basename(s.dir)));
  assert.deepEqual(fs.readdirSync(s.root).filter(n => n.startsWith('.')), []);
});

test('CLI: install e check senza nome non toccano Ruff, install eslint equivale a senza nome', t => {
  const calls = [];
  const s = setup(t);
  const inner = s.opts.run;
  s.opts.run = (command, args, options) => {
    calls.push(args[0]);
    return inner(command, args, options);
  };
  const bare = runCli(['install'], s.opts);
  assert.equal(bare.code, 0);
  assert.deepEqual(bare.out, [`installato in ${s.dir}`]);
  assert.deepEqual(runCli(['check'], s.opts).out, ['ok']);
  assert.deepEqual(runCli(['install', 'eslint'], s.opts), bare);
  assert.deepEqual(runCli(['check', 'eslint', '--json'], s.opts).out, runCli(['check', '--json'], s.opts).out);
  assert.ok(!calls.includes('-m'));
});
