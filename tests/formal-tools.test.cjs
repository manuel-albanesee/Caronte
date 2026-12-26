const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Isolamento: nessun test (né mutante) deve toccare la vera ~/.caronte/formal-tools.
const SANDBOX = fs.mkdtempSync(path.join(os.tmpdir(), 'formal-home-'));
const SANDBOX_TOOLS = path.join(SANDBOX, 'formal-tools');
process.env.HOME = SANDBOX;
process.env.USERPROFILE = SANDBOX;
process.env.CARONTE_FORMAL_TOOLS = SANDBOX_TOOLS;
process.on('exit', () => fs.rmSync(SANDBOX, { recursive: true, force: true }));
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const ft = require('../tools/formal-tools/formal-tools.cjs');
const zip = require('../tools/formal-tools/zip.cjs');

const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const tmp = t => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'formal-tools-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
};

// CRC32 per costruire zip validi nei test.
function crc32(buf) {
  let c, crc = 0xffffffff;
  for (const b of buf) { c = (crc ^ b) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; }
  return (crc ^ 0xffffffff) >>> 0;
}
// Zip minimale: files = [{name, data, method}].
function makeZip(files, { comment = '' } = {}) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const f of files) {
    const method = f.method === undefined ? 8 : f.method;
    const name = Buffer.from(f.name);
    const body = method === 8 ? zlib.deflateRawSync(f.data) : f.data;
    const extra = Buffer.alloc(f.extra || 0, 0x45), comment = Buffer.alloc(f.comment || 0, 0x43), lextra = Buffer.alloc(f.localExtra || 0, 0x4c);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(method, 8); l.writeUInt16LE(lextra.length, 28);
    l.writeUInt32LE(crc32(f.data), 14); l.writeUInt32LE(body.length, 18); l.writeUInt32LE(f.data.length, 22); l.writeUInt16LE(name.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(method, 10);
    c.writeUInt32LE(crc32(f.data), 16); c.writeUInt32LE(body.length, 20); c.writeUInt32LE(f.size === undefined ? f.data.length : f.size, 24);
    c.writeUInt16LE(name.length, 28); c.writeUInt16LE(extra.length, 30); c.writeUInt16LE(comment.length, 32); c.writeUInt32LE(offset, 42);
    locals.push(l, name, lextra, body); centrals.push(c, name, extra, comment);
    offset += 30 + name.length + lextra.length + body.length;
  }
  const dir = Buffer.concat(centrals);
  const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10);
  e.writeUInt32LE(dir.length, 12); e.writeUInt32LE(offset, 16); e.writeUInt16LE(Buffer.byteLength(comment), 20);
  return Buffer.concat([...locals, dir, e, Buffer.from(comment)]);
}

// ---- zip ----
test('zip: stored e deflated con CRC corretto', () => {
  const data = Buffer.from('ciao mondo '.repeat(20));
  const buf = makeZip([{ name: 'a.txt', data, method: 0 }, { name: 'dir/b.txt', data }], { comment: 'commento' });
  const entries = zip.readEntries(buf);
  assert.deepEqual(entries.map(e => [e.name, e.method, e.size]), [['a.txt', 0, data.length], ['dir/b.txt', 8, data.length]]);
  assert.equal(entries[0].crc32, crc32(data));
  assert.deepEqual(zip.extract(buf, entries[0]), data);
  assert.deepEqual(zip.extract(buf, entries[1]), data);
});
test('zip: extra e commento per voce, header locale con extra diverso', () => {
  const d1 = Buffer.from('primo '.repeat(9)), d2 = Buffer.from('secondo');
  const buf = makeZip([
    { name: 'aaaa', data: d1, extra: 5, comment: 7, localExtra: 3 },
    { name: 'bb', data: d2, method: 0, extra: 2, comment: 11, localExtra: 9 },
    { name: 'c', data: d1, comment: 1 },
  ]);
  const entries = zip.readEntries(buf);
  assert.deepEqual(entries.map(e => e.name), ['aaaa', 'bb', 'c']);
  assert.deepEqual(zip.extract(buf, entries[0]), d1);
  assert.deepEqual(zip.extract(buf, entries[1]), d2);
  assert.deepEqual(zip.extract(buf, entries[2]), d1);
  const solo = makeZip([{ name: 'x', data: d2, localExtra: 4 }]);
  assert.deepEqual(zip.extract(solo, zip.readEntries(solo)[0]), d2);
});
test('zip: EOCD minimo di 22 byte e commento massimo', () => {
  const empty = makeZip([]);
  assert.equal(empty.length, 22);
  assert.deepEqual(zip.readEntries(empty), []);
  const max = makeZip([{ name: 'a', data: Buffer.from('x') }], { comment: 'k'.repeat(0xffff) });
  assert.deepEqual(zip.readEntries(max).map(e => e.name), ['a']);
  const tooFar = Buffer.concat([makeZip([], { comment: 'k'.repeat(0xffff) }), Buffer.from('z')]);
  assert.throws(() => zip.readEntries(tooFar), /EOCD assente/);
});
test('zip: errori', () => {
  assert.throws(() => zip.readEntries(Buffer.alloc(40)), /zip non valido: EOCD assente/);
  const buf = makeZip([{ name: 'a', data: Buffer.from('x') }]);
  const z64 = Buffer.from(buf); z64.writeUInt16LE(0xffff, z64.length - 12);
  assert.throws(() => zip.readEntries(z64), /zip64 non supportato/);
  const [entry] = zip.readEntries(buf);
  assert.throws(() => zip.extract(buf, { ...entry, method: 99 }), /metodo zip non supportato: 99/);
  const wrong = makeZip([{ name: 'a', data: Buffer.from('xyz'), size: 7 }]);
  assert.throws(() => zip.extract(wrong, zip.readEntries(wrong)[0]), /dimensione errata per a/);
  assert.throws(() => zip.extract(buf, { ...entry, offset: 1 }), /header locale/);
  const bd = Buffer.from(buf); bd.writeUInt32LE(0, bd.readUInt32LE(bd.length - 6));
  assert.throws(() => zip.readEntries(bd), /directory centrale/);
});

// ---- pure ----
test('costanti con gli sha attesi', () => {
  assert.equal(ft.TLA.version, '1.7.4');
  assert.equal(ft.TLA.sha256, '936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88');
  assert.match(ft.TLA.url, /v1\.7\.4\/tla2tools\.jar$/);
  assert.equal(ft.Z3.version, '4.13.3');
  assert.deepEqual(Object.keys(ft.Z3.assets).sort(), ['darwin-arm64', 'darwin-x64', 'linux-arm64', 'linux-x64', 'win32-arm64', 'win32-x64']);
  assert.equal(ft.Z3.assets['linux-x64'].glibc, '2.35');
  assert.equal(ft.Z3.assets['linux-arm64'].glibc, '2.34');
  assert.equal(ft.Z3.assets['win32-x64'].sha256, '014e313f5aa414c48f36620a32eced705002fdc8c840ed8a1b51f186f0da0348');
});
test('assetFor: sei piattaforme, freebsd, glibc vecchia', () => {
  for (const [p, a] of [['linux', 'x64'], ['linux', 'arm64'], ['darwin', 'x64'], ['darwin', 'arm64'], ['win32', 'x64'], ['win32', 'arm64']]) {
    assert.equal(ft.assetFor(p, a, '2.39'), ft.Z3.assets[`${p}-${a}`]);
  }
  assert.throws(() => ft.assetFor('freebsd', 'x64'), /^Error: piattaforma non coperta: freebsd-x64$/);
  assert.throws(() => ft.assetFor('linux', 'x64', '2.31'), /^Error: glibc 2\.31 troppo vecchia: serve >= 2\.35$/);
  assert.throws(() => ft.assetFor('linux', 'x64', '1.40'), /troppo vecchia/);
  assert.equal(ft.assetFor('linux', 'x64', '2.35').file, 'z3-4.13.3-x64-glibc-2.35.zip');
  assert.equal(ft.assetFor('linux', 'x64', null).file, 'z3-4.13.3-x64-glibc-2.35.zip');
  assert.equal(ft.assetFor('darwin', 'x64', '1.0').file, 'z3-4.13.3-x64-osx-13.7.zip');
  assert.equal(ft.compareVersions('2.35', '2.35.0'), 0);
  assert.equal(ft.compareVersions('2.9', '2.10'), -1);
  assert.equal(ft.compareVersions('2.10', '2.9'), 1);
  assert.equal(ft.compareVersions('2.35', '2.35.1'), -1);
  assert.equal(ft.compareVersions('2.35.1', '2.35'), 1);
  assert.equal(ft.compareVersions('3', '2.99.99'), 1);
});
test('parseJavaVersion', () => {
  assert.equal(ft.parseJavaVersion('java version "1.8.0_382"\nJava(TM) SE'), 8);
  assert.equal(ft.parseJavaVersion('openjdk version "21.0.5" 2024-10-15'), 21);
  assert.equal(ft.parseJavaVersion('Picked up JAVA_TOOL_OPTIONS: -Dversion "9"\nopenjdk version "17.0.2"'), 17);
  assert.equal(ft.parseJavaVersion('openjdk version "21"'), 21);
  assert.equal(ft.parseJavaVersion('niente'), null);
  assert.equal(ft.parseJavaVersion('openjdk version "11.0.2"'), 11);
  assert.equal(ft.parseJavaVersion('Picked up JAVA_TOOL_OPTIONS: -Xmx1g'), null);
});
test('toolsRoot e javaCommand', () => {
  assert.equal(ft.toolsRoot({ CARONTE_FORMAL_TOOLS: '/x' }, '/h'), '/x');
  assert.equal(ft.toolsRoot({}, '/h'), path.join('/h', '.caronte', 'formal-tools'));
  assert.equal(ft.javaCommand({ JAVA_HOME: '/jdk' }, f => f === path.join('/jdk', 'bin', 'java'), 'linux'), path.join('/jdk', 'bin', 'java'));
  assert.equal(ft.javaCommand({ JAVA_HOME: '/jdk' }, f => f.endsWith('java.exe'), 'win32'), path.join('/jdk', 'bin', 'java.exe'));
  assert.equal(ft.javaCommand({ JAVA_HOME: '/jdk' }, () => false, 'linux'), 'java');
  assert.equal(ft.javaCommand({}, () => true, 'linux'), 'java');
});
test('pickEntries: z3 su posix, z3.exe e dll su win32', () => {
  const names = ['z/bin/z3', 'z/bin/z3.exe', 'z/bin/libz3.dll', 'z/include/z3.h', 'z/bin/python/x', 'altro/bin/z3'];
  const entries = names.map(name => ({ name }));
  assert.deepEqual(ft.pickEntries(entries, 'z.zip', 'linux').map(p => p.name), ['z3']);
  assert.deepEqual(ft.pickEntries(entries, 'z.zip', 'win32').map(p => p.name), ['z3.exe', 'libz3.dll']);
});
test('renameRetry: ritenta su EPERM e EBUSY, poi cede', () => {
  const flaky = (codes) => { let n = 0; return { n: () => n, renameSync() { const c = codes[n++]; if (c) throw Object.assign(new Error(c), { code: c }); } }; };
  const waits = [];
  const sleep = ms => waits.push(ms);
  const ok = flaky(['EPERM', 'EBUSY', null]);
  ft.renameRetry('a', 'b', ok, 3, sleep);
  assert.equal(ok.n(), 3);
  assert.deepEqual(waits, [200, 200]);
  waits.length = 0;
  const bad = flaky(['EPERM', 'EPERM', 'EPERM']);
  assert.throws(() => ft.renameRetry('a', 'b', bad, 3, sleep), /EPERM/);
  assert.equal(bad.n(), 3);
  assert.deepEqual(waits, [200, 200]);
  waits.length = 0;
  const other = flaky(['ENOENT']);
  assert.throws(() => ft.renameRetry('a', 'b', other, 3, sleep), /ENOENT/);
  assert.equal(other.n(), 1);
  assert.deepEqual(waits, []);
  const five = flaky(['EBUSY', 'EBUSY', 'EBUSY', 'EBUSY', null]);
  ft.renameRetry('a', 'b', five, 5, sleep);
  assert.equal(five.n(), 5);
  assert.throws(() => ft.renameRetry('a', 'b', flaky(['EPERM', 'EPERM', 'EPERM'])), /EPERM/);
});
test('defaultSleep attende davvero e renameRetry lo usa di default', () => {
  const t0 = Date.now();
  ft.defaultSleep(40);
  assert.ok(Date.now() - t0 >= 35);
  let n = 0;
  const fsImpl = { renameSync() { if (n++ === 0) throw Object.assign(new Error('x'), { code: 'EBUSY' }); } };
  const t1 = Date.now();
  ft.renameRetry('a', 'b', fsImpl);
  assert.ok(Date.now() - t1 >= 180);
});

// ---- install, check, resolve con dipendenze finte ----
function fixture(t, { platform = 'linux' } = {}) {
  const root = tmp(t);
  const jar = Buffer.from('jar finto');
  const z3 = Buffer.from('binario z3 finto');
  const dll = Buffer.from('dll finta');
  const files = platform === 'win32'
    ? [{ name: 'z/bin/z3.exe', data: z3 }, { name: 'z/bin/libz3.dll', data: dll, method: 0 }, { name: 'z/include/z3.h', data: dll }]
    : [{ name: 'z/bin/z3', data: z3 }, { name: 'z/include/z3.h', data: dll }];
  const zipBuf = makeZip(files);
  const assets = { [`${platform}-x64`]: { file: 'z.zip', sha256: sha(zipBuf) } };
  const tla = { version: '1.7.4', url: 'https://x/tla2tools.jar', sha256: sha(jar) };
  const calls = [];
  const download = (url, dest) => {
    calls.push(url);
    fs.writeFileSync(dest, url.endsWith('.jar') ? jar : zipBuf);
  };
  const run = (cmd, args) => (/java/.test(cmd) ? { status: 0, stderr: 'openjdk version "21.0.5"' } : { status: 0, stdout: 'Z3 version 4.13.3' });
  return { opts: { root, platform, arch: 'x64', glibc: '2.39', download, run, assets, tla, env: { CARONTE_FORMAL_TOOLS: SANDBOX_TOOLS } }, calls, root, zipBuf, jar, z3, dll };
}

test('install ok, manifest e seconda esecuzione senza download', t => {
  const f = fixture(t);
  const r = ft.install(f.opts);
  assert.equal(f.calls.length, 2);
  const manifest = JSON.parse(fs.readFileSync(path.join(f.root, 'manifest.json'), 'utf8'));
  assert.ok(r.z3);
  assert.deepEqual(manifest, {
    version: 1,
    tla2tools: { path: 'tla2tools-1.7.4.jar', sha256: sha(f.jar) },
    z3: { version: '4.13.3', asset: 'z.zip', zipSha256: sha(f.zipBuf), path: 'z3-4.13.3/bin/z3', sha256: sha(f.z3) },
  });
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(f.root, 'z3-4.13.3/bin/z3')).mode & 0o111, 0o111);
  assert.equal(fs.existsSync(path.join(f.root, 'z3-4.13.3/include/z3.h')), false);
  assert.deepEqual(fs.readdirSync(f.root).filter(n => /\.(part|tmp)$/.test(n)), []);
  ft.install(f.opts);
  assert.equal(f.calls.length, 2);
  const c = ft.check(f.opts);
  assert.equal(c.ok, true);
  assert.deepEqual(ft.resolve(f.opts), { java: 'java', jar: path.join(f.root, 'tla2tools-1.7.4.jar'), z3: path.join(f.root, 'z3-4.13.3/bin/z3') });
});
test('install su win32 estrae z3.exe e dll', t => {
  const f = fixture(t, { platform: 'win32' });
  ft.install(f.opts);
  assert.equal(fs.readFileSync(path.join(f.root, 'z3-4.13.3/bin/libz3.dll')).toString(), 'dll finta');
  assert.equal(fs.existsSync(path.join(f.root, 'z3-4.13.3/bin/z3.exe')), true);
});
test('install: sha errato, parziale rimosso', t => {
  const f = fixture(t);
  f.opts.tla = { ...f.opts.tla, sha256: 'a'.repeat(64) };
  assert.throws(() => ft.install(f.opts), /sha256 errato per https:\/\/x\/tla2tools\.jar: atteso a{64}, ottenuto [0-9a-f]{64}/);
  assert.deepEqual(fs.readdirSync(f.root), []);
});
test('install: download fallito e zip senza z3', t => {
  const f = fixture(t);
  assert.throws(() => ft.install({ ...f.opts, download() { throw new Error('curl non disponibile o download fallito (22): u'); } }), /download fallito \(22\)/);
  const empty = makeZip([{ name: 'z/bin/altro', data: Buffer.from('x') }]);
  const assets = { 'linux-x64': { file: 'z.zip', sha256: sha(empty) } };
  const download = (url, dest) => fs.writeFileSync(dest, url.endsWith('.jar') ? f.jar : empty);
  assert.throws(() => ft.install({ ...f.opts, assets, download }), /z3 non trovato nello zip: z\.zip/);
  assert.throws(() => ft.install({ ...f.opts, platform: 'freebsd' }), /piattaforma non coperta/);
});
test('install: z3 -version fallito', t => {
  const f = fixture(t);
  assert.throws(() => ft.install({ ...f.opts, run: () => ({ status: 1 }) }), /z3 -version non riuscito/);
  assert.throws(() => ft.install({ ...f.opts, run: () => ({ error: new Error('x') }) }), /z3 -version non riuscito/);
});
test('check: binario alterato, ripristinato da install', t => {
  const f = fixture(t);
  ft.install(f.opts);
  fs.appendFileSync(path.join(f.root, 'z3-4.13.3/bin/z3'), 'x');
  const c = ft.check(f.opts);
  assert.equal(c.ok, false);
  assert.deepEqual(c.errors, ['strumento alterato: z3; esegui node tools/formal-tools/formal-tools.cjs install']);
  assert.throws(() => ft.resolve(f.opts), /strumento alterato: z3/);
  ft.install(f.opts);
  assert.equal(f.calls.length, 3);
  assert.equal(ft.check(f.opts).ok, true);
});
test('check: manifest assente, file mancante, jar alterato', t => {
  const f = fixture(t);
  assert.deepEqual(ft.check(f.opts).errors, [
    'strumento mancante: tla2tools; esegui node tools/formal-tools/formal-tools.cjs install',
    'strumento mancante: z3; esegui node tools/formal-tools/formal-tools.cjs install',
  ]);
  ft.install(f.opts);
  fs.rmSync(path.join(f.root, 'z3-4.13.3/bin/z3'));
  fs.writeFileSync(path.join(f.root, 'tla2tools-1.7.4.jar'), 'altro');
  assert.deepEqual(ft.check(f.opts).errors.map(e => e.split(';')[0]), ['strumento alterato: tla2tools', 'strumento mancante: z3']);
});
test('check: Java assente, vecchio, non riconosciuto', t => {
  const f = fixture(t);
  ft.install(f.opts);
  const withJava = r => ft.check({ ...f.opts, run: cmd => (/java/.test(cmd) ? r : { status: 0 }) });
  assert.deepEqual(withJava({ error: new Error('ENOENT') }).errors, ['Java non trovato: installa un JDK >= 11 (es. Temurin 21) o imposta JAVA_HOME']);
  assert.deepEqual(withJava({ status: 0, stderr: 'java version "1.8.0_382"' }).errors, ['Java 11 o superiore richiesto: trovato 8']);
  assert.match(withJava({ status: 0, stderr: 'boh' }).errors[0], /Java non trovato/);
  assert.match(withJava({ status: 1, stderr: 'openjdk version "21"' }).errors[0], /Java non trovato/);
  assert.equal(withJava({ status: 0, stderr: 'Picked up JAVA_TOOL_OPTIONS: -Xmx1g\nopenjdk version "21.0.5"' }).ok, true);
  assert.equal(withJava({ status: 0, stdout: 'openjdk version "17"' }).ok, true);
});
test('check usa JAVA_HOME con .exe su win32', t => {
  const f = fixture(t, { platform: 'win32' });
  ft.install(f.opts);
  const jdk = tmp(t);
  fs.mkdirSync(path.join(jdk, 'bin'));
  fs.writeFileSync(path.join(jdk, 'bin', 'java.exe'), '');
  const c = ft.check({ ...f.opts, env: { JAVA_HOME: jdk } });
  assert.equal(c.tools.java, path.join(jdk, 'bin', 'java.exe'));
});

// ---- default degli effetti ----
test('detectGlibc: linux legge il report, altre piattaforme null', () => {
  assert.equal(ft.detectGlibc('linux', () => ({ header: { glibcVersionRuntime: '2.35' } })), '2.35');
  assert.equal(ft.detectGlibc('linux', () => ({ header: {} })), null);
  assert.equal(ft.detectGlibc('darwin', () => ({ header: { glibcVersionRuntime: '2.35' } })), null);
  assert.equal(ft.detectGlibc('win32', () => { throw new Error('non va chiamato'); }), null);
  const real = ft.detectGlibc('linux');
  assert.ok(real === null || /^\d+\.\d+/.test(real));
});
test('defaultDownload: comando, opzioni ed errori', () => {
  const seen = [];
  const spawn = result => (cmd, args, o) => { seen.push([cmd, args, o]); return result; };
  ft.defaultDownload('u1', 'd1', 'linux', spawn({ status: 0 }));
  ft.defaultDownload('u2', 'd2', 'win32', spawn({ status: 0 }));
  assert.deepEqual(seen, [
    ['curl', ['-fsSL', '--output', 'd1', 'u1'], { windowsHide: true }],
    ['curl.exe', ['-fsSL', '--output', 'd2', 'u2'], { windowsHide: true }],
  ]);
  assert.throws(() => ft.defaultDownload('u', 'd', 'linux', spawn({ status: 22 })), /^Error: curl non disponibile o download fallito \(22\): u$/);
  assert.throws(() => ft.defaultDownload('u', 'd', 'linux', spawn({ status: 0, error: { code: 'ENOENT' } })), /\(ENOENT\): u$/);
  assert.throws(() => ft.defaultDownload('u', 'd', 'linux', spawn({ status: null, error: { code: 'EACCES' } })), /\(EACCES\)/);
  assert.throws(() => ft.defaultDownload('u', 'd', 'linux', spawn({ status: null })), /\(null\)/);
});
test('defaultDownload: curl reale su file://, destinazione scritta; curl assente', t => {
  const d = tmp(t);
  const src = path.join(d, 'src.bin');
  fs.writeFileSync(src, 'contenuto');
  const dest = path.join(d, 'dest.bin');
  ft.defaultDownload(require('node:url').pathToFileURL(src).href, dest);
  assert.equal(fs.readFileSync(dest, 'utf8'), 'contenuto');
  assert.throws(() => ft.defaultDownload(require('node:url').pathToFileURL(path.join(d, 'no')).href, path.join(d, 'x')), /download fallito/);
  const noCurl = spawnSync(process.execPath, ['-e', "const f=require(process.argv[1]);try{f.defaultDownload('file:///x','/tmp/x')}catch(e){console.log(e.message)}", path.join(__dirname, '../tools/formal-tools/formal-tools.cjs')], { encoding: 'utf8', env: { ...process.env, PATH: d } });
  assert.match(noCurl.stdout, /curl non disponibile o download fallito \(ENOENT\)/);
});
test('defaultRun: spawn con encoding utf8 e windowsHide', () => {
  const seen = [];
  const r = ft.defaultRun('cmd', ['a'], (...a) => { seen.push(a); return 'esito'; });
  assert.equal(r, 'esito');
  assert.deepEqual(seen, [['cmd', ['a'], { encoding: 'utf8', windowsHide: true }]]);
  const real = ft.defaultRun(process.execPath, ['-p', '1+1']);
  assert.deepEqual([real.status, real.stdout], [0, '2\n']);
});
test('context: default isolati nella sandbox e override espliciti', () => {
  const c = ft.context();
  assert.equal(c.env, process.env);
  assert.equal(c.platform, process.platform);
  assert.equal(c.arch, process.arch);
  assert.equal(c.root, SANDBOX_TOOLS);
  assert.equal(c.run, ft.defaultRun);
  assert.equal(c.assets, ft.Z3.assets);
  assert.equal(c.tla, ft.TLA);
  assert.equal(c.fs, fs);
  assert.equal(c.glibc, ft.detectGlibc(process.platform));
  assert.equal(typeof c.download, 'function');
  // senza variabile: root sotto la home (isolata)
  const home = ft.context({ env: {} });
  assert.equal(home.root, path.join(SANDBOX, '.caronte', 'formal-tools'));
  // undefined non sovrascrive
  const u = ft.context({ root: undefined, platform: undefined, glibc: undefined });
  assert.equal(u.root, SANDBOX_TOOLS);
  assert.equal(u.platform, process.platform);
  const custom = {
    env: { A: '1' }, platform: 'win32', arch: 'arm64', glibc: null, root: '/r', download: () => 'd', run: () => 'r',
    assets: {}, tla: { v: 1 }, fs: { x: 1 },
  };
  assert.deepEqual(ft.context(custom), custom);
  assert.equal(ft.context({ glibc: '2.1' }).glibc, '2.1');
  assert.equal(ft.context({ platform: 'darwin' }).glibc, null);
  // il download di default usa curl.exe su win32
  const w = ft.context({ platform: 'win32' });
  assert.throws(() => w.download('file:///inesistente', path.join(SANDBOX, 'x')), /curl non disponibile o download fallito/);
});
test('install: permessi indipendenti dalla umask, nessun bit di esecuzione su win32', t => {
  const old = process.umask(0o077);
  try {
    const f = fixture(t);
    ft.install(f.opts);
    // I bit di esecuzione POSIX esistono solo fuori da win32 (NTFS non li ha).
    if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(f.root, 'z3-4.13.3/bin/z3')).mode & 0o777, 0o755);
    const w = fixture(t, { platform: 'win32' });
    ft.install(w.opts);
    for (const n of ['z3.exe', 'libz3.dll']) assert.equal(fs.statSync(path.join(w.root, 'z3-4.13.3/bin', n)).mode & 0o111, 0);
  } finally { process.umask(old); }
});
test('check: Java 11 esatto ammesso, 10 rifiutato', t => {
  const f = fixture(t);
  ft.install(f.opts);
  const withJava = stderr => ft.check({ ...f.opts, run: cmd => (/java/.test(cmd) ? { status: 0, stderr } : { status: 0 }) });
  assert.equal(withJava('openjdk version "11.0.2"').ok, true);
  assert.deepEqual(withJava('openjdk version "10.0.2"').errors, ['Java 11 o superiore richiesto: trovato 10']);
});

// ---- CLI ----
function runCli(argv, opts) {
  const out = [], err = [];
  const code = ft.cli(argv, { out: s => out.push(s), err: s => err.push(s) }, opts);
  return { code, out, err };
}
test('cli: comando ignoto exit 2, processo reale', () => {
  assert.equal(runCli(['ignoto']).code, 2);
  assert.equal(runCli([]).code, 2);
  const r = spawnSync(process.execPath, [path.join(__dirname, '../tools/formal-tools/formal-tools.cjs'), 'ignoto'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.equal(r.stderr, 'uso: formal-tools.cjs install|check|path [--json]\n');
});
test('cli: scrittura di default su stdout e stderr con a capo', t => {
  const f = fixture(t);
  ft.install(f.opts);
  const out = [], err = [];
  const ow = process.stdout.write, ew = process.stderr.write;
  process.stdout.write = s => { out.push(s); return true; };
  process.stderr.write = s => { err.push(s); return true; };
  try {
    assert.equal(ft.cli(['check'], undefined, f.opts), 0);
    assert.equal(ft.cli(['ignoto'], undefined, f.opts), 2);
  } finally { process.stdout.write = ow; process.stderr.write = ew; }
  assert.deepEqual(out, ['ok\n']);
  assert.deepEqual(err, ['uso: formal-tools.cjs install|check|path [--json]\n']);
});
test('cli: processo reale con root isolata riporta lo strumento mancante', t => {
  const root = tmp(t);
  const r = spawnSync(process.execPath, [path.join(__dirname, '../tools/formal-tools/formal-tools.cjs'), 'path'], { encoding: 'utf8', env: { ...process.env, CARONTE_FORMAL_TOOLS: root } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /strumento mancante: tla2tools; esegui node tools\/formal-tools\/formal-tools\.cjs install\n/);
  assert.equal(r.stdout, '');
});
test('cli: install, check, path con e senza --json', t => {
  const f = fixture(t);
  assert.equal(runCli(['check'], f.opts).code, 1);
  assert.match(runCli(['path'], f.opts).err[0], /strumento mancante/);
  const i = runCli(['install'], f.opts);
  assert.deepEqual([i.code, i.out[0]], [0, `installato in ${f.root}`]);
  assert.equal(JSON.parse(runCli(['install', '--json'], f.opts).out[0]).root, f.root);
  assert.deepEqual(runCli(['check'], f.opts).out, ['ok']);
  assert.equal(JSON.parse(runCli(['check', '--json'], f.opts).out[0]).ok, true);
  assert.deepEqual(runCli(['path'], f.opts).out[0].split('\n'), ['java', path.join(f.root, 'tla2tools-1.7.4.jar'), path.join(f.root, 'z3-4.13.3/bin/z3')]);
  assert.equal(JSON.parse(runCli(['path', '--json'], f.opts).out[0]).java, 'java');
  const noJava = { ...f.opts, run: cmd => (/java/.test(cmd) ? { error: new Error('x') } : { status: 0 }) };
  assert.equal(runCli(['install'], noJava).code, 1);
});
