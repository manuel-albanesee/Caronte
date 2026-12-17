'use strict';
// caronte isolate: opt-in, reversibile, fail-closed. Solo cartelle temporanee e backend iniettati.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const cli = require('../isolate-cli.cjs');

const kit = path.resolve(__dirname, '..');
const OWNED = cli.OWNED_KEYS;

function tmp() { return fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-isolate-'))); }
// Finto binario sandlock privato (mkdtemp 0700, file 0700): su Linux il controllo POSIX rifiuta process.execPath (antenati scrivibili).
let fakeSl = null;
function fakeSandlock() {
  if (fakeSl) return fakeSl;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-fakebin-'));
  const bin = path.join(dir, 'sandlock');
  const content = 'caronte fake sandlock\n';
  fs.writeFileSync(bin, content, { mode: 0o700 });
  fs.chmodSync(bin, 0o700);
  const sha256 = require('node:crypto').createHash('sha256').update(content).digest('hex');
  process.on('exit', () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* best effort */ } });
  fakeSl = { bin, sha256 };
  return fakeSl;
}
function okBackend(name) { return () => ({ name, ...(name === 'sandlock' ? { ...fakeSandlock() } : {}), probe: () => ({ ok: true, backend: name, version: 'v1', tier: 'test', runAttested: false }) }); }
function badBackend(name) {
  return () => ({ name, probe: () => ({ status: 'BLOCCATO', category: 'backend-mancante', detail: `${name} assente`, next: 'installare' }) });
}
function harness(extra = {}) {
  const dir = tmp();
  const log = { out: [], err: [], spawned: [] };
  const deps = {
    cwd: dir,
    out: (s) => log.out.push(s),
    err: (s) => log.err.push(s),
    backends: { sandlock: okBackend('sandlock'), mxc: okBackend('mxc'), fake: okBackend('fake') },
    confinedSpawnSync: (command, args, opts) => { log.spawned.push({ command, args, opts }); return { status: 0, stdout: '', stderr: '', error: undefined }; },
    hostEnv: { PATH: path.dirname(process.execPath), SECRET_TOKEN: 'xyz' }, // PATH host assoluto, fuori dal repo temporaneo (fix 5)
    ...extra,
  };
  const run = (...argv) => cli.main(argv, deps);
  const settingsFile = path.join(dir, '.claude', 'settings.local.json');
  const readSettings = () => JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
  const done = () => fs.rmSync(dir, { recursive: true, force: true });
  return { dir, log, run, settingsFile, readSettings, done };
}

test('default: nessun file scritto, status dice non attivo', () => {
  const h = harness();
  try {
    assert.equal(h.run('status'), 0);
    assert.match(h.log.out.join('\n'), /non attivo \(default\)/);
    assert.equal(fs.existsSync(h.settingsFile), false);
  } finally { h.done(); }
});

test('C2 enable sandlock: una sola istanza adapter, sha dichiarato diverso dal file = 78 e nessun pin', () => {
  let calls = 0;
  const be = () => { calls += 1; return { name: 'sandlock', bin: fakeSandlock().bin, sha256: 'ab'.repeat(32), probe: () => ({ ok: true, backend: 'sandlock', version: 'v1', tier: 't', runAttested: false }) }; };
  const h = harness({ backends: { sandlock: be } });
  try {
    assert.equal(h.run('enable', '--backend', 'sandlock'), 78);
    assert.equal(calls, 1);
    assert.match(h.log.err.join('\n'), /binario-alterato/);
    const env = fs.existsSync(h.settingsFile) ? (h.readSettings().env || {}) : {};
    assert.equal(env.CARONTE_ISOLATION_SANDLOCK_SHA256, undefined);
  } finally { h.done(); }
});

test('C3 enable rifiuta proprietario non fidato o antenato scrivibile (stat simulato)', () => {
  const sha = require('node:crypto').createHash('sha256').update(fs.readFileSync(process.execPath)).digest('hex');
  const be = () => ({ name: 'sandlock', bin: '/usr/local/bin/sandlock', sha256: sha, probe: () => ({ ok: true, backend: 'sandlock', version: 'v1', tier: 't', runAttested: false }) });
  const mk = (statSync) => harness({ backends: { sandlock: be }, platform: 'linux', getuid: () => 1000, statSync });
  const ends = (p, s) => p.replace(/\\/g, '/').endsWith(s);
  let h = mk((p) => ({ uid: ends(p, '/usr/local') ? 4242 : 0, mode: 0o755 }));
  try { assert.equal(h.run('enable', '--backend', 'sandlock'), 78); assert.match(h.log.err.join('\n'), /proprietario/); assert.equal(fs.existsSync(h.settingsFile), false); } finally { h.done(); }
  h = mk((p) => ({ uid: 0, mode: ends(p, '/usr') ? 0o777 : 0o755 }));
  try { assert.equal(h.run('enable', '--backend', 'sandlock'), 78); assert.match(h.log.err.join('\n'), /scrivibile/); } finally { h.done(); }
});

test('C3b antenato sticky di root accettato; senza sticky, non root o sul binario rifiutato', () => {
  const sha = require('node:crypto').createHash('sha256').update(fs.readFileSync(process.execPath)).digest('hex');
  const be = () => ({ name: 'sandlock', bin: '/usr/local/bin/sandlock', sha256: sha, probe: () => ({ ok: true, backend: 'sandlock', version: 'v1', tier: 't', runAttested: false }) });
  const mk = (statSync) => harness({ backends: { sandlock: be }, platform: 'linux', getuid: () => 1000, statSync });
  const ends = (p, s) => p.replace(/\\/g, '/').endsWith(s);
  const attempt = (statSync) => { const h = mk(statSync); try { const code = h.run('enable', '--backend', 'sandlock'); return { code, err: h.log.err.join('\n') }; } finally { h.done(); } };
  // (a) cartella 1777 root: nessun rifiuto di sicurezza
  let r = attempt((p) => ({ uid: 0, mode: ends(p, '/usr') ? 0o41777 : 0o40755 }));
  assert.doesNotMatch(r.err, /binario-non-sicuro/);
  // (b) 0777 senza sticky: rifiutato
  r = attempt((p) => ({ uid: 0, mode: ends(p, '/usr') ? 0o40777 : 0o40755 }));
  assert.equal(r.code, 78); assert.match(r.err, /scrivibile/);
  // (c) sticky ma proprietario non fidato: rifiutato per proprietario
  r = attempt((p) => ({ uid: ends(p, '/usr') ? 4242 : 0, mode: ends(p, '/usr') ? 0o41777 : 0o40755 }));
  assert.equal(r.code, 78); assert.match(r.err, /proprietario/);
  // (d) il binario stesso 0777 e rifiutato anche con cartella sticky
  r = attempt((p) => ({ uid: 0, mode: ends(p, '/sandlock') ? 0o100777 : (ends(p, '/usr') ? 0o41777 : 0o40755) }));
  assert.equal(r.code, 78); assert.match(r.err, /scrivibile/);
});

test('install.cjs e caronte.cjs non impostano mai le variabili di isolamento', () => {
  assert.equal(/CARONTE_ISOLATION/.test(fs.readFileSync(path.join(kit, 'install.cjs'), 'utf8')), false);
  const src = fs.readFileSync(path.join(kit, 'caronte.cjs'), 'utf8');
  assert.equal(/CARONTE_ISOLATION/.test(src), false);
});

test('CLI reale: status in cartella vuota non attivo, sottocomando sconosciuto = 64', () => {
  const dir = tmp();
  try {
    const env = { ...process.env };
    for (const k of Object.keys(env)) if (k.startsWith('CARONTE_ISOLATION')) delete env[k];
    const s = spawnSync(process.execPath, [path.join(kit, 'caronte.cjs'), 'isolate', 'status'], { cwd: dir, env, encoding: 'utf8', windowsHide: true });
    assert.equal(s.status, 0, s.stderr);
    assert.match(s.stdout, /non attivo/);
    const u = spawnSync(process.execPath, [path.join(kit, 'caronte.cjs'), 'isolate', 'boh'], { cwd: dir, env, encoding: 'utf8', windowsHide: true });
    assert.equal(u.status, 64);
    assert.equal(fs.existsSync(path.join(dir, '.claude')), false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('probe: backend assente = BLOCCATO 78, senza --backend = errore uso', () => {
  const h = harness({ backends: { sandlock: badBackend('sandlock'), mxc: okBackend('mxc') } });
  try {
    assert.equal(h.run('probe', '--backend', 'sandlock'), 78);
    assert.match(h.log.err.join('\n'), /BLOCCATO \(backend-mancante\)/);
    assert.equal(h.run('probe', '--backend', 'mxc'), 0);
    assert.equal(h.run('probe'), 64);
  } finally { h.done(); }
});

test('enable: richiede --backend e backend supportato, nessuna scrittura', () => {
  const h = harness();
  try {
    assert.equal(h.run('enable'), 64);
    assert.equal(h.run('enable', '--backend', 'docker'), 64);
    assert.equal(h.run('enable', '--backend', 'fake'), 64);
    assert.equal(fs.existsSync(h.settingsFile), false);
  } finally { h.done(); }
});

test('enable: probe fallito = 78 e nessuna scrittura', () => {
  const h = harness({ backends: { sandlock: badBackend('sandlock') } });
  try {
    assert.equal(h.run('enable', '--backend', 'sandlock'), 78);
    assert.equal(fs.existsSync(h.settingsFile), false);
  } finally { h.done(); }
});

test('enable: scrive le tre chiavi, preserva il resto, backup, idempotente; disable ripristina', () => {
  const h = harness();
  try {
    fs.mkdirSync(path.dirname(h.settingsFile), { recursive: true });
    const original = { permissions: { allow: ['Bash(ls)'] }, env: { ALTRA: 'x' } };
    fs.writeFileSync(h.settingsFile, JSON.stringify(original, null, 2));
    assert.equal(h.run('enable', '--backend', 'mxc'), 0);
    const s = h.readSettings();
    assert.equal(s.env.CARONTE_ISOLATION, '1');
    assert.equal(s.env.CARONTE_ISOLATION_BACKEND, 'mxc');
    assert.equal(s.env.CARONTE_ISOLATION_MODULE, path.join(kit, 'isolated-delivery.cjs'));
    assert.equal(s.env.CARONTE_ISOLATION_ALLOW_FAKE, undefined);
    assert.equal(s.env.ALTRA, 'x');
    assert.deepEqual(s.permissions, original.permissions);
    const backups = fs.readdirSync(path.join(h.dir, '.claude-routing-backups'));
    assert.equal(backups.length, 1);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(h.dir, '.claude-routing-backups', backups[0], '.claude', 'settings.local.json'), 'utf8')), original);
    // idempotente: seconda esecuzione senza nuove scritture
    const before = fs.readFileSync(h.settingsFile, 'utf8');
    assert.equal(h.run('enable', '--backend', 'mxc'), 0);
    assert.equal(fs.readFileSync(h.settingsFile, 'utf8'), before);
    assert.equal(fs.readdirSync(path.join(h.dir, '.claude-routing-backups')).length, 1);
    assert.equal(h.run('status'), 0);
    assert.match(h.log.out.join('\n'), /ATTIVO/);
    // rollback
    assert.equal(h.run('disable'), 0);
    assert.deepEqual(h.readSettings(), original);
    const afterDisable = fs.readFileSync(h.settingsFile, 'utf8');
    assert.equal(h.run('disable'), 0);
    assert.equal(fs.readFileSync(h.settingsFile, 'utf8'), afterDisable);
  } finally { h.done(); }
});

test('disable: il messaggio elenca le chiavi rimosse, dice cosa resta e avvisa del riavvio', () => {
  const h = harness();
  try {
    assert.equal(h.run('enable', '--backend', 'sandlock'), 0);
    h.log.out.length = 0;
    assert.equal(h.run('disable'), 0);
    const out = h.log.out.join('\n');
    assert.match(out, /CARONTE_ISOLATION_BACKEND/);
    assert.match(out, /CARONTE_ISOLATION_TOOLS resta nel file/);
    assert.match(out, /Riavvia la sessione di Claude Code/);
  } finally { h.done(); }
});

test('disable: rimuove env se resta vuoto e non tocca altre chiavi CARONTE_', () => {
  const h = harness();
  try {
    assert.equal(h.run('enable', '--backend', 'sandlock'), 0);
    assert.equal(h.run('disable'), 0);
    const s = h.readSettings();
    assert.equal('env' in s, false);
    fs.writeFileSync(h.settingsFile, JSON.stringify({ env: { CARONTE_RTK_EXECUTABLE: '/x', CARONTE_ISOLATION: '1' } }));
    assert.equal(h.run('disable'), 0);
    assert.deepEqual(h.readSettings(), { env: { CARONTE_RTK_EXECUTABLE: '/x' } });
  } finally { h.done(); }
});

test('simulato: richiede --allow-simulated, segnato non attestato', () => {
  const h = harness();
  try {
    assert.equal(h.run('enable', '--backend', 'fake'), 64);
    assert.equal(h.run('enable', '--backend', 'fake', '--allow-simulated'), 0);
    assert.equal(h.readSettings().env.CARONTE_ISOLATION_ALLOW_FAKE, '1');
    assert.equal(h.run('status'), 0);
    assert.match(h.log.out.join('\n'), /NON attestato/);
    assert.equal(h.run('enable', '--backend', 'sandlock', '--allow-simulated'), 64);
  } finally { h.done(); }
});

test('settings corrotto: errore, file intatto', () => {
  const h = harness();
  try {
    fs.mkdirSync(path.dirname(h.settingsFile), { recursive: true });
    fs.writeFileSync(h.settingsFile, '{ rotto');
    assert.equal(h.run('enable', '--backend', 'mxc'), 1);
    assert.equal(fs.readFileSync(h.settingsFile, 'utf8'), '{ rotto');
  } finally { h.done(); }
});

// ---------------------------------------------------------------- run

function specFile(h, spec) {
  const f = path.join(h.dir, 'spec.json');
  fs.writeFileSync(f, typeof spec === 'string' ? spec : JSON.stringify(spec));
  return f;
}
const goodSpec = { command: 'node', args: ['-v'] }; // tools non viene piu dalla spec (fix 5)

test('run: isolamento non attivo = BLOCCATO, nessuno spawn', () => {
  const h = harness();
  try {
    assert.equal(h.run('run', specFile(h, goodSpec)), 78);
    assert.equal(h.log.spawned.length, 0);
  } finally { h.done(); }
});

test('run: esegue via runner confinato con backend da settings ed env minimo', () => {
  const h = harness();
  try {
    assert.equal(h.run('enable', '--backend', 'sandlock'), 0);
    assert.equal(h.run('run', specFile(h, goodSpec)), 0);
    assert.equal(h.log.spawned.length, 1);
    const { command, args, opts } = h.log.spawned[0];
    assert.ok(path.isAbsolute(command), command);
    assert.equal(path.basename(command).toLowerCase().replace(/\.exe$/, ''), 'node');
    assert.deepEqual(args, ['-v']);
    assert.equal(opts.env.CARONTE_ISOLATION_BACKEND, 'sandlock');
    assert.equal(opts.env.SECRET_TOKEN, undefined);
    assert.equal(opts.cwd, h.dir);
  } finally { h.done(); }
});

test('run: tool inatteso = BLOCCATO 78, nessuno spawn', () => {
  const h = harness();
  try {
    h.run('enable', '--backend', 'sandlock');
    assert.equal(h.run('run', specFile(h, { command: 'curl', args: [] })), 78);
    assert.match(h.log.err.join('\n'), /tool-non-elencato/);
    assert.equal(h.log.spawned.length, 0);
  } finally { h.done(); }
});

test('run: rifiuta override e spec non valide (65), nessuno spawn', () => {
  const h = harness();
  try {
    h.run('enable', '--backend', 'sandlock');
    const bad = [
      { ...goodSpec, backend: 'fake' },
      { ...goodSpec, env: { A: '1' } },
      { ...goodSpec, policy: {} },
      { ...goodSpec, shell: true },
      { ...goodSpec, visibleRoots: ['/'] },
      { ...goodSpec, cwd: '..' },
      { ...goodSpec, cwd: '/etc' },
      { ...goodSpec, cwd: 'C:/Windows' },
      { ...goodSpec, cwd: 'inesistente' },
      { ...goodSpec, command: '/bin/sh' },
      { ...goodSpec, command: 'node; rm' },
      { ...goodSpec, tools: ['node'] },
      { ...goodSpec, args: [1] },
      { ...goodSpec, timeoutMs: -1 },
      { args: [] },
      [],
      'non json',
    ];
    for (const spec of bad) assert.equal(h.run('run', specFile(h, spec)), 65, JSON.stringify(spec));
    assert.equal(h.run('run', path.join(h.dir, 'manca.json')), 65);
    assert.equal(h.log.spawned.length, 0);
  } finally { h.done(); }
});

test('run: cwd relativo valido accettato, link rifiutato', () => {
  const h = harness();
  try {
    h.run('enable', '--backend', 'sandlock');
    fs.mkdirSync(path.join(h.dir, 'sub'));
    assert.equal(h.run('run', specFile(h, { ...goodSpec, cwd: 'sub' })), 0);
    assert.equal(h.log.spawned[0].opts.cwd, path.join(h.dir, 'sub'));
    let linked = true;
    try { fs.symlinkSync(os.tmpdir(), path.join(h.dir, 'lnk'), 'junction'); } catch { linked = false; }
    if (linked) assert.equal(h.run('run', specFile(h, { ...goodSpec, cwd: 'lnk' })), 65);
  } finally { h.done(); }
});

test('run: backend bloccato dal runner = 78', () => {
  const h = harness({ confinedSpawnSync: () => ({ blocked: true, stderr: 'BLOCCATO (backend-mancante): x', status: null }) });
  try {
    h.run('enable', '--backend', 'sandlock');
    assert.equal(h.run('run', specFile(h, goodSpec)), 78);
  } finally { h.done(); }
});

test('fix5: node.exe piantato nella cwd/repo non viene eseguito, comando assoluto fuori dal repo', () => {
  const h = harness();
  try {
    h.run('enable', '--backend', 'sandlock');
    const planted = path.join(h.dir, process.platform === 'win32' ? 'node.exe' : 'node');
    fs.writeFileSync(planted, 'x');
    // PATH che contiene solo il repo e la cwd: nessun comando risolvibile
    h.log.spawned.length = 0;
    const hostEnv2 = { PATH: `${h.dir}${path.delimiter}.${path.delimiter}` };
    const h2 = harness({ hostEnv: hostEnv2 });
    hostEnv2.PATH = `${h2.dir}${path.delimiter}.${path.delimiter}`;
    try {
      h2.run('enable', '--backend', 'sandlock');
      fs.writeFileSync(path.join(h2.dir, process.platform === 'win32' ? 'node.exe' : 'node'), 'x');
      assert.equal(h2.run('run', specFile(h2, goodSpec)), 78);
      assert.match(h2.log.err.join('\n'), /comando-non-risolto/);
      assert.equal(h2.log.spawned.length, 0);
    } finally { h2.done(); }
    assert.equal(h.run('run', specFile(h, goodSpec)), 0);
    assert.notEqual(path.resolve(h.log.spawned[0].command), path.resolve(planted));
    assert.equal(h.log.spawned[0].command.toLowerCase().startsWith(h.dir.toLowerCase()), false);
  } finally { h.done(); }
});

test('fix5: tools vengono dai settings, non dalla spec', () => {
  const h = harness();
  try {
    h.run('enable', '--backend', 'sandlock');
    const s = h.readSettings();
    s.env.CARONTE_ISOLATION_TOOLS = 'git';
    fs.writeFileSync(h.settingsFile, JSON.stringify(s));
    assert.equal(h.run('run', specFile(h, goodSpec)), 78);
    assert.match(h.log.err.join('\n'), /tool-non-elencato/);
  } finally { h.done(); }
});

test('fix1: enable salva SHA256 del modulo, status segnala divergenza, disable la rimuove', () => {
  const h = harness();
  try {
    assert.equal(h.run('enable', '--backend', 'sandlock'), 0);
    const guard = require('../.claude/routing/isolation-guard.cjs');
    assert.equal(h.readSettings().env.CARONTE_ISOLATION_MODULE_SHA256, guard.moduleDigest(kit));
    const s = h.readSettings(); s.env.CARONTE_ISOLATION_MODULE_SHA256 = 'a'.repeat(64);
    fs.writeFileSync(h.settingsFile, JSON.stringify(s));
    h.log.out.length = 0; h.run('status');
    assert.match(h.log.out.join('\n'), /impronta del modulo diversa/);
    h.run('enable', '--backend', 'sandlock');
    assert.equal(h.run('disable'), 0);
    assert.equal(h.readSettings().env, undefined);
  } finally { h.done(); }
});

test('fix1: enable rifiuta un modulo dentro il repository', () => {
  const dir0 = tmp();
  const h = harness();
  try {
    const mod = path.join(h.dir, 'isolated-delivery.cjs');
    fs.writeFileSync(mod, '');
    const h2 = harness({ moduleFile: mod, cwd: h.dir });
    assert.equal(cli.main(['enable', '--backend', 'sandlock'], { cwd: h.dir, out: () => {}, err: (m) => h.log.err.push(m), backends: { sandlock: okBackend('sandlock') }, moduleFile: mod, hostEnv: {} }), 78);
    assert.match(h.log.err.join('\n'), /modulo-isolamento-nel-repository/);
    assert.equal(fs.existsSync(h.settingsFile), false);
    h2.done();
  } finally { h.done(); fs.rmSync(dir0, { recursive: true, force: true }); }
});

test('fix3: run con fake passa allowFake da settings; status dice NON attestato', () => {
  const h = harness();
  try {
    assert.equal(h.run('enable', '--backend', 'fake', '--allow-simulated'), 0);
    assert.equal(h.run('run', specFile(h, goodSpec)), 0);
    assert.equal(h.log.spawned[0].opts.allowFake, true);
    h.log.out.length = 0; h.run('status');
    assert.match(h.log.out.join('\n'), /NON attestato/i);
  } finally { h.done(); }
});

test('fix7: settings preservati, nessun .tmp residuo, backup creato', () => {
  const h = harness();
  try {
    fs.mkdirSync(path.dirname(h.settingsFile), { recursive: true });
    fs.writeFileSync(h.settingsFile, JSON.stringify({ permissions: { allow: ['x'] }, env: { ALTRA: '1' } }));
    assert.equal(h.run('enable', '--backend', 'sandlock'), 0);
    const s = h.readSettings();
    assert.deepEqual(s.permissions, { allow: ['x'] });
    assert.equal(s.env.ALTRA, '1');
    assert.deepEqual(fs.readdirSync(path.dirname(h.settingsFile)).filter((n) => n.endsWith('.tmp')), []);
    assert.ok(fs.existsSync(path.join(h.dir, '.claude-routing-backups')));
  } finally { h.done(); }
});

// ---------------------------------------------------------------- fase 25: rete opt-in (install/run)

const npmSpec = (args) => ({ command: 'npm', args });
function netHarness(netFlags = ['--net-allow', 'registry.npmjs.org:443'], backend = 'sandlock') {
  const dir = path.join(tmp(), 'bin');
  fs.mkdirSync(dir);
  for (const n of ['npm.exe', 'npm.com', 'npm']) fs.writeFileSync(path.join(dir, n), '');
  const h = harness({ hostEnv: { PATH: dir } });
  h.binDir = dir;
  const origDone = h.done;
  h.done = () => { origDone(); fs.rmSync(path.dirname(dir), { recursive: true, force: true }); };
  const extra = backend === 'fake' ? ['--allow-simulated'] : [];
  assert.equal(h.run('enable', '--backend', backend, ...extra, ...netFlags), 0);
  // npm deve essere nei tool consentiti (solo da settings)
  const s = h.readSettings(); s.env.CARONTE_ISOLATION_TOOLS = 'node,git,npm';
  fs.writeFileSync(h.settingsFile, JSON.stringify(s));
  return h;
}

test('fase25: enable senza --net-allow non scrive CARONTE_ISOLATION_NET_ALLOW', () => {
  const h = harness();
  try {
    assert.equal(h.run('enable', '--backend', 'sandlock'), 0);
    assert.equal(h.readSettings().env.CARONTE_ISOLATION_NET_ALLOW, undefined);
  } finally { h.done(); }
});

test('fase25: enable --net-allow ripetibile, validato; disable rimuove; status mostra', () => {
  const h = harness();
  try {
    assert.equal(h.run('enable', '--backend', 'sandlock', '--net-allow', 'registry.npmjs.org:443', '--net-allow=example.org:80'), 0);
    assert.equal(h.readSettings().env.CARONTE_ISOLATION_NET_ALLOW, 'registry.npmjs.org:443,example.org:80');
    assert.equal(h.run('status'), 0);
    assert.match(h.log.out.join('\n'), /Rete \(solo fase install\): registry\.npmjs\.org:443, example\.org:80/);
    assert.equal(h.run('disable'), 0);
    assert.equal(fs.existsSync(h.settingsFile) ? h.readSettings().env : undefined, undefined);
  } finally { h.done(); }
});

test('fase25: enable --net-allow non valido = 64 e nessuna scrittura; piu di 8 voci = 64', () => {
  const h = harness();
  try {
    assert.equal(h.run('enable', '--backend', 'sandlock', '--net-allow', 'http://x:80'), 64);
    assert.equal(h.run('enable', '--backend', 'sandlock', '--net-allow', '-x:80'), 64);
    assert.equal(h.run('enable', '--backend', 'sandlock', '--net-allow'), 64);
    const many = []; for (let i = 0; i < 9; i += 1) many.push('--net-allow', `h${i}.org:443`);
    assert.equal(h.run('enable', '--backend', 'sandlock', ...many), 64);
    assert.equal(fs.existsSync(h.settingsFile), false);
  } finally { h.done(); }
});

test('fase25: run di default e fase run non concedono mai rete; spec non puo portare chiavi di rete', () => {
  const h = netHarness();
  try {
    assert.equal(h.run('run', specFile(h, npmSpec(['install', '--ignore-scripts']))), 0);
    assert.deepEqual(h.log.spawned[0].opts.netAllow, []);
    assert.equal(h.run('run', specFile(h, npmSpec(['install', '--ignore-scripts'])), '--phase', 'run'), 0);
    assert.deepEqual(h.log.spawned[1].opts.netAllow, []);
    assert.equal(h.run('run', specFile(h, { command: 'npm', args: ['install', '--ignore-scripts'], netAllow: ['a.org:1'] }), '--phase', 'install'), 65);
    assert.equal(h.run('run', specFile(h, npmSpec(['i'])), '--phase', 'altra'), 64);
    assert.equal(h.log.spawned.length, 2);
  } finally { h.done(); }
});

test('fase25: install ammessa passa netAllow dai settings al runner', () => {
  const h = netHarness();
  try {
    assert.equal(h.run('run', specFile(h, npmSpec(['ci', '--ignore-scripts'])), '--phase', 'install'), 0);
    assert.equal(h.log.spawned.length, 1);
    assert.deepEqual(h.log.spawned[0].opts.netAllow, ['registry.npmjs.org:443']);
  } finally { h.done(); }
});

test('fase25: install BLOCCATA (78) senza spawn per ogni condizione violata', () => {
  const cases = [
    ['senza --ignore-scripts', npmSpec(['install'])],
    ['--ignore-scripts non esatto', npmSpec(['install', '--ignore-scripts=false'])],
    ['sottocomando non ammesso', npmSpec(['run', '--ignore-scripts'])],
    ['--registry=http://x', npmSpec(['install', '--ignore-scripts', '--registry=http://x'])],
    ['--registry separato', npmSpec(['install', '--ignore-scripts', '--registry', 'x'])],
    ['--userconfig', npmSpec(['install', '--ignore-scripts', '--userconfig=/x'])],
    ['--globalconfig', npmSpec(['install', '--ignore-scripts', '--globalconfig', '/x'])],
    ['--prefix', npmSpec(['install', '--ignore-scripts', '--prefix=/x'])],
    ['URL negli args', npmSpec(['install', '--ignore-scripts', 'git+https://x/y.git'])],
    ['comando non gestore di pacchetti', { command: 'node', args: ['install', '--ignore-scripts'] }],
  ];
  const h = netHarness();
  try {
    for (const [label, spec] of cases) {
      assert.equal(h.run('run', specFile(h, spec), '--phase', 'install'), 78, label);
    }
    assert.equal(h.log.spawned.length, 0);
    assert.match(h.log.err.join('\n'), /fase-install-non-ammessa/);
  } finally { h.done(); }
});

test('fase25: install BLOCCATA se npm non e in CARONTE_ISOLATION_TOOLS, senza NET_ALLOW, con fake o mxc', () => {
  const h1 = netHarness();
  try {
    const s = h1.readSettings(); s.env.CARONTE_ISOLATION_TOOLS = 'node,git'; fs.writeFileSync(h1.settingsFile, JSON.stringify(s));
    assert.equal(h1.run('run', specFile(h1, npmSpec(['install', '--ignore-scripts'])), '--phase', 'install'), 78);
    assert.equal(h1.log.spawned.length, 0);
  } finally { h1.done(); }
  const h2 = netHarness([]);
  try {
    assert.equal(h2.run('run', specFile(h2, npmSpec(['install', '--ignore-scripts'])), '--phase', 'install'), 78);
    assert.match(h2.log.err.join('\n'), /NET_ALLOW/);
    assert.equal(h2.log.spawned.length, 0);
  } finally { h2.done(); }
  for (const backend of ['fake', 'mxc']) {
    const h = netHarness(['--net-allow', 'registry.npmjs.org:443'], backend);
    try {
      assert.equal(h.run('run', specFile(h, npmSpec(['install', '--ignore-scripts'])), '--phase', 'install'), 78, backend);
      assert.equal(h.log.spawned.length, 0, backend);
    } finally { h.done(); }
  }
});

test('fase25: NET_ALLOW nei settings corrotto = nessuna rete (install bloccata)', () => {
  const h = netHarness();
  try {
    const s = h.readSettings(); s.env.CARONTE_ISOLATION_NET_ALLOW = 'http://x:80'; fs.writeFileSync(h.settingsFile, JSON.stringify(s));
    assert.equal(h.run('run', specFile(h, npmSpec(['install', '--ignore-scripts'])), '--phase', 'install'), 78);
    assert.equal(h.log.spawned.length, 0);
  } finally { h.done(); }
});

test('enable sandlock fissa percorso e sha256 del binario; status li mostra; disable li rimuove', () => {
  const h = harness();
  try {
    assert.equal(h.run('enable', '--backend', 'sandlock'), 0, h.log.err.join('\n'));
    const env = h.readSettings().env;
    assert.equal(env.CARONTE_ISOLATION_SANDLOCK_BIN, fakeSandlock().bin);
    const sha = fakeSandlock().sha256;
    assert.equal(env.CARONTE_ISOLATION_SANDLOCK_SHA256, sha);
    h.log.out.length = 0;
    h.run('status');
    assert.match(h.log.out.join('\n'), new RegExp(sha));
    assert.equal(h.run('disable'), 0);
    const after = fs.existsSync(h.settingsFile) ? (h.readSettings().env || {}) : {};
    assert.equal(after.CARONTE_ISOLATION_SANDLOCK_BIN, undefined);
    assert.equal(after.CARONTE_ISOLATION_SANDLOCK_SHA256, undefined);
  } finally { h.done(); }
});

test('enable sandlock senza binario assoluto e BLOCCATO 78', () => {
  const h = harness({ backends: { sandlock: () => ({ name: 'sandlock', probe: () => ({ ok: true, backend: 'sandlock', version: 'v1', tier: 'test', runAttested: false }) }) } });
  try {
    assert.equal(h.run('enable', '--backend', 'sandlock'), 78);
    assert.equal(fs.existsSync(h.settingsFile), false);
  } finally { h.done(); }
});

test('enable sandlock rifiuta un binario scrivibile da altri (POSIX)', (t) => {
  if (process.platform === 'win32') return t.skip('POSIX only');
  const d = tmp();
  const bin = path.join(d, 'sandlock');
  fs.writeFileSync(bin, '#!/bin/sh\n'); fs.chmodSync(bin, 0o777);
  const h = harness({ backends: { sandlock: () => ({ name: 'sandlock', bin, probe: () => ({ ok: true, backend: 'sandlock', version: 'v1', tier: 'test', runAttested: false }) }) } });
  try {
    assert.equal(h.run('enable', '--backend', 'sandlock'), 78);
    assert.match(h.log.err.join('\n'), /binario-non-sicuro/);
    assert.equal(fs.existsSync(h.settingsFile), false);
  } finally { h.done(); fs.rmSync(d, { recursive: true, force: true }); }
});
