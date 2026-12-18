'use strict';
// Test mirati ai mutanti sopravvissuti di isolate-cli.cjs (.icm/qualita/mutanti/cli.txt).
// File autonomo: gli helper sono copiati da isolate-cli.test.cjs, non importati.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const cli = require('../isolate-cli.cjs');

const POSIX = process.platform !== 'win32';

function tmp() { return fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-mutcli-'))); }
let fakeSl = null;
function fakeSandlock() {
  if (fakeSl) return fakeSl;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-mutfakebin-'));
  const bin = path.join(dir, 'sandlock');
  const content = 'caronte fake sandlock\n';
  fs.writeFileSync(bin, content, { mode: 0o700 }); fs.chmodSync(bin, 0o700);
  const sha256 = require('node:crypto').createHash('sha256').update(content).digest('hex');
  process.on('exit', () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* best effort */ } });
  fakeSl = { bin, sha256 };
  return fakeSl;
}
const okProbe = (name, extra = {}) => () => ({ ok: true, backend: name, version: 'v1', tier: 'test', runAttested: false, ...extra });
function okBackend(name, extra = {}) { return () => ({ name, ...(name === 'sandlock' ? { ...fakeSandlock() } : {}), probe: okProbe(name, extra) }); }
function harness(extra = {}) {
  const dir = tmp();
  const log = { out: [], err: [], spawned: [] };
  const deps = {
    cwd: dir, out: (s) => log.out.push(s), err: (s) => log.err.push(s),
    backends: { sandlock: okBackend('sandlock'), mxc: okBackend('mxc'), fake: okBackend('fake') },
    confinedSpawnSync: (command, args, opts) => { log.spawned.push({ command, args, opts }); return { status: 0, stdout: '', stderr: '', error: undefined }; },
    hostEnv: { PATH: path.dirname(process.execPath), SECRET_TOKEN: 'xyz' },
    ...extra,
  };
  const run = (...argv) => cli.main(argv, deps);
  const settingsFile = path.join(dir, '.claude', 'settings.local.json');
  const readSettings = () => JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
  const writeRaw = (obj) => { fs.mkdirSync(path.dirname(settingsFile), { recursive: true }); fs.writeFileSync(settingsFile, typeof obj === 'string' ? obj : JSON.stringify(obj)); };
  const outText = () => log.out.join('\n'); const errText = () => log.err.join('\n');
  const done = () => fs.rmSync(dir, { recursive: true, force: true });
  return { dir, log, run, settingsFile, readSettings, writeRaw, outText, errText, done };
}
function withH(extra, fn) { const h = harness(extra); try { return fn(h); } finally { h.done(); } }
function specFile(h, spec, name = 'spec.json') { const f = path.join(h.dir, name); fs.writeFileSync(f, typeof spec === 'string' ? spec : JSON.stringify(spec)); return f; }
const goodSpec = { command: 'node', args: ['-v'] };
const ends = (p, s) => p.replace(/\\/g, '/').endsWith(s);

// ---------------------------------------------------------------- 47 backend sandlock di default non trovato
test('47: senza backend iniettati, sandlock non trovato nel PATH = 78 backend-mancante', () => {
  const dir = tmp(); const emptyBin = tmp(); const out = []; const err = [];
  try {
    const code = cli.main(['probe', '--backend', 'sandlock'], { cwd: dir, out: (s) => out.push(s), err: (s) => err.push(s), hostEnv: { PATH: emptyBin } });
    assert.equal(code, 78);
    assert.match(err.join('\n'), /backend-mancante/);
    assert.match(err.join('\n'), /non trovato nel PATH assoluto/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(emptyBin, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------- 78/79/222/225 insecureBinaryReason, ctxHost
function sandlockHarness(host, statSync) {
  return harness({ backends: { sandlock: okBackend('sandlock') }, ...host, ...(statSync ? { statSync } : {}) });
}
test('222: platform win32 iniettata salta i controlli POSIX anche su host POSIX', () => {
  withH({ backends: { sandlock: okBackend('sandlock') }, platform: 'win32', getuid: () => 1000, statSync: () => ({ uid: 4242, mode: 0o777 }) }, (h) => {
    assert.equal(h.run('enable', '--backend', 'sandlock'), 0, h.errText());
  });
});
test('78/79: getuid e platform iniettati hanno la precedenza su quelli del processo', () => {
  withH({ backends: { sandlock: okBackend('sandlock') }, platform: 'linux', getuid: () => 31337, statSync: () => ({ uid: 31337, mode: 0o755 }) }, (h) => {
    assert.equal(h.run('enable', '--backend', 'sandlock'), 0, h.errText());
  });
});
test('225: getuid iniettato diverso dal proprietario = rifiuto per proprietario', () => {
  withH({ backends: { sandlock: okBackend('sandlock') }, platform: 'linux', getuid: () => 1000, statSync: () => ({ uid: 4242, mode: 0o755 }) }, (h) => {
    assert.equal(h.run('enable', '--backend', 'sandlock'), 78);
    assert.match(h.errText(), /proprietario non fidato \(uid 4242\)/);
  });
});
test('247: sticky di root accettato sulla cartella del binario (indice 1), mai sul binario (indice 0)', () => {
  const bin = fakeSandlock().bin; const dirOfBin = path.dirname(bin);
  const base = (p) => ({ uid: 0, mode: p === bin ? 0o100755 : 0o40755 });
  withH({ backends: { sandlock: okBackend('sandlock') }, platform: 'linux', getuid: () => 1000, statSync: (p) => (p === dirOfBin ? { uid: 0, mode: 0o41777 } : base(p)) }, (h) => {
    assert.equal(h.run('enable', '--backend', 'sandlock'), 0, h.errText());
  });
  withH({ backends: { sandlock: okBackend('sandlock') }, platform: 'linux', getuid: () => 1000, statSync: (p) => (p === bin ? { uid: 0, mode: 0o101777 } : base(p)) }, (h) => {
    assert.equal(h.run('enable', '--backend', 'sandlock'), 78);
    assert.match(h.errText(), /scrivibile da altri utenti/);
  });
});
test('254: stat che fallisce, con e senza code, riporta il motivo', () => {
  withH({ backends: { sandlock: okBackend('sandlock') }, platform: 'linux', getuid: () => 1000, statSync: () => { const e = new Error('msg-x'); e.code = 'EACCES'; throw e; } }, (h) => {
    assert.equal(h.run('enable', '--backend', 'sandlock'), 78);
    assert.match(h.errText(), /sandlock: EACCES/);
  });
  withH({ backends: { sandlock: okBackend('sandlock') }, platform: 'linux', getuid: () => 1000, statSync: () => { throw new Error('boomX'); } }, (h) => {
    assert.equal(h.run('enable', '--backend', 'sandlock'), 78);
    assert.match(h.errText(), /sandlock: boomX/);
  });
});

// ---------------------------------------------------------------- 101/112/116 parseFlags
test('101: flag con valore mancante o seguito da un altro flag = 64', () => {
  withH({}, (h) => {
    assert.equal(h.run('probe', '--backend'), 64);
    assert.match(h.errText(), /--backend richiede un valore/);
  });
  withH({}, (h) => {
    assert.equal(h.run('probe', '--backend', '--allow-simulated'), 64);
    assert.match(h.errText(), /richiede un valore/);
  });
  withH({}, (h) => {
    assert.equal(h.run('probe', '--backend', 'fake', '--backend', 'fake', '--allow-simulated'), 64);
    assert.match(h.errText(), /specificato piu volte/);
  });
});
test('112: flag booleano con =valore non e riconosciuto; senza valore e accettato', () => {
  withH({}, (h) => {
    assert.equal(h.run('probe', '--backend', 'fake', '--allow-simulated=1'), 64);
    assert.match(h.errText(), /opzione non riconosciuta: --allow-simulated=1/);
  });
  withH({}, (h) => { assert.equal(h.run('probe', '--backend', 'fake', '--allow-simulated'), 0, h.errText()); });
  withH({}, (h) => { assert.equal(h.run('probe', '--backend=fake', '--allow-simulated'), 0, h.errText()); });
  withH({}, (h) => { assert.equal(h.run('probe', '--boh'), 64); assert.match(h.errText(), /opzione non riconosciuta/); });
});
test('116: argomenti posizionali non attesi = 64', () => {
  withH({}, (h) => {
    assert.equal(h.run('status', 'extra'), 64);
    assert.match(h.errText(), /argomenti non attesi: extra/);
  });
});

// ---------------------------------------------------------------- 142/150 forma dei settings
test('142/150: settings non oggetto o con env non oggetto = errore (exit 1)', () => {
  for (const bad of ['[]', 'null', '"x"', '5', '0', 'false']) {
    withH({}, (h) => {
      h.writeRaw(bad);
      assert.equal(h.run('status'), 1, bad);
      assert.match(h.errText(), /deve essere un oggetto JSON/, bad);
    });
  }
  for (const bad of ['[]', 'null', '"x"', '5', '0', 'false']) {
    withH({}, (h) => {
      h.writeRaw(`{"env": ${bad}}`);
      assert.equal(h.run('status'), 1, bad);
      assert.match(h.errText(), /"env" deve essere un oggetto/, bad);
    });
  }
  withH({}, (h) => { h.writeRaw('{}'); assert.equal(h.run('status'), 0, h.errText()); });
  withH({}, (h) => { h.writeRaw('{"env":{}}'); assert.equal(h.run('status'), 0, h.errText()); });
  withH({}, (h) => { h.writeRaw('{"env":{"X":"1"},"altro":[1]}'); assert.equal(h.run('status'), 0, h.errText()); });
});

// ---------------------------------------------------------------- 169/175/178 writeSettings
test('175: enable conserva le chiavi altrui dei settings e crea il backup', () => {
  withH({}, (h) => {
    h.writeRaw({ altro: { a: 1 }, env: { FOO: 'bar' } });
    assert.equal(h.run('enable', '--backend', 'fake', '--allow-simulated'), 0, h.errText());
    const s = h.readSettings();
    assert.deepEqual(s.altro, { a: 1 });
    assert.equal(s.env.FOO, 'bar');
    assert.equal(s.env.CARONTE_ISOLATION, '1');
    assert.equal(s.env.CARONTE_ISOLATION_BACKEND, 'fake');
    assert.equal(s.env.CARONTE_ISOLATION_ALLOW_FAKE, '1');
    const backups = fs.readdirSync(path.join(h.dir, '.claude-routing-backups'));
    assert.equal(backups.length, 1);
    const manifest = JSON.parse(fs.readFileSync(path.join(h.dir, '.claude-routing-backups', backups[0], 'manifest.json'), 'utf8'));
    assert.deepEqual(manifest, [{ path: '.claude/settings.local.json', existed: true }]);
    assert.match(h.outText(), /Backup: /);
  });
});
test('169: il manifest di backup su POSIX non e leggibile da altri', { skip: POSIX ? false : 'permessi POSIX non applicabili su Windows' }, () => {
  withH({}, (h) => {
    h.writeRaw({ env: {} });
    assert.equal(h.run('enable', '--backend', 'fake', '--allow-simulated'), 0, h.errText());
    const root = path.join(h.dir, '.claude-routing-backups');
    const b = fs.readdirSync(root)[0];
    assert.equal(fs.statSync(path.join(root, b, 'manifest.json')).mode & 0o077, 0);
  });
});

// ---------------------------------------------------------------- 195-200, 291-309 status
test('195/196/197: stato attivo solo con "1"; simulato per backend fake o ALLOW_FAKE=1', () => {
  withH({}, (h) => {
    h.writeRaw({ env: { CARONTE_ISOLATION: '1', CARONTE_ISOLATION_BACKEND: 'sandlock' } });
    h.run('status');
    assert.match(h.outText(), /Backend: sandlock\b(?! \(simulato)/);
    assert.doesNotMatch(h.outText(), /simulato/);
  });
  withH({}, (h) => {
    h.writeRaw({ env: { CARONTE_ISOLATION: '1', CARONTE_ISOLATION_BACKEND: 'sandlock', CARONTE_ISOLATION_ALLOW_FAKE: '1' } });
    h.run('status');
    assert.match(h.outText(), /Backend: sandlock \(simulato, NON attestato\)/);
  });
  withH({}, (h) => {
    h.writeRaw({ env: { CARONTE_ISOLATION: '1', CARONTE_ISOLATION_BACKEND: 'fake', CARONTE_ISOLATION_ALLOW_FAKE: '0' } });
    h.run('status');
    assert.match(h.outText(), /Backend: fake \(simulato, NON attestato\)/);
  });
  withH({}, (h) => {
    h.writeRaw({ env: { CARONTE_ISOLATION: '1', CARONTE_ISOLATION_BACKEND: 'sandlock', CARONTE_ISOLATION_ALLOW_FAKE: 'true' } });
    h.run('status');
    assert.doesNotMatch(h.outText(), /simulato/);
  });
  // ON diverso da "1" (anche truthy) = non attivo
  withH({}, (h) => {
    h.writeRaw({ env: { CARONTE_ISOLATION: 'true', CARONTE_ISOLATION_BACKEND: 'sandlock' } });
    assert.equal(h.run('status'), 0, h.errText());
    assert.doesNotMatch(h.outText(), /Con questo stato/);
  });
});
test('198/199/300: binario e impronta sandlock fissati mostrati, altrimenti "nessuno"', () => {
  withH({}, (h) => {
    h.writeRaw({ env: { CARONTE_ISOLATION: '1', CARONTE_ISOLATION_BACKEND: 'sandlock' } });
    h.run('status');
    assert.match(h.outText(), /Binario sandlock fissato: nessuno sha256=nessuno/);
  });
  withH({}, (h) => {
    const sha = 'ab'.repeat(32);
    h.writeRaw({ env: { CARONTE_ISOLATION: '1', CARONTE_ISOLATION_BACKEND: 'sandlock', CARONTE_ISOLATION_SANDLOCK_BIN: '/opt/x/sandlock', CARONTE_ISOLATION_SANDLOCK_SHA256: sha } });
    h.run('status');
    assert.ok(h.outText().includes(`Binario sandlock fissato: /opt/x/sandlock sha256=${sha}`), h.outText());
  });
});
test('298/299: senza backend e senza modulo si legge "nessuno"; probe non eseguito', () => {
  withH({}, (h) => {
    h.writeRaw({ env: {} });
    assert.equal(h.run('status'), 0, h.errText());
    assert.match(h.outText(), /Backend: nessuno/);
    assert.match(h.outText(), /Modulo: nessuno/);
    assert.match(h.outText(), /Probe: non eseguito \(nessun backend scelto\)\./);
  });
  withH({}, (h) => {
    h.writeRaw({ env: { CARONTE_ISOLATION_BACKEND: 'mxc', CARONTE_ISOLATION_MODULE: '/x/modulo.cjs' } });
    h.run('status');
    assert.match(h.outText(), /Backend: mxc/);
    assert.match(h.outText(), /Modulo: \/x\/modulo\.cjs|Modulo: .*modulo\.cjs/);
    assert.doesNotMatch(h.outText(), /Probe: non eseguito/);
  });
});
test('291: avviso impronta solo se attivo o con impronta salvata', () => {
  withH({}, (h) => { h.writeRaw({ env: {} }); h.run('status'); assert.doesNotMatch(h.outText(), /impronta del modulo diversa/); });
  withH({}, (h) => { h.writeRaw({ env: { CARONTE_ISOLATION_MODULE_SHA256: 'zz' } }); h.run('status'); assert.match(h.outText(), /impronta del modulo diversa/); });
  withH({}, (h) => { h.writeRaw({ env: { CARONTE_ISOLATION: '1', CARONTE_ISOLATION_BACKEND: 'fake', CARONTE_ISOLATION_ALLOW_FAKE: '1' } }); h.run('status'); assert.match(h.outText(), /impronta del modulo diversa/); });
});
test('305: avviso modulo diverso dal kit solo quando differisce', () => {
  const other = tmp(); const modFile = path.join(other, 'isolated-delivery.cjs'); fs.writeFileSync(modFile, '// m\n');
  try {
    withH({ moduleFile: modFile }, (h) => {
      h.writeRaw({ env: { CARONTE_ISOLATION_MODULE: modFile } });
      h.run('status');
      assert.doesNotMatch(h.outText(), /non coincide con quello di questo kit/);
    });
    withH({ moduleFile: modFile }, (h) => {
      h.writeRaw({ env: { CARONTE_ISOLATION_MODULE: path.join(other, 'altro.cjs') } });
      h.run('status');
      assert.match(h.outText(), /non coincide con quello di questo kit/);
    });
  } finally { fs.rmSync(other, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------- 329/332 probe
test('329/332: probe fake richiede --allow-simulated, anche con backend dai settings', () => {
  withH({}, (h) => {
    assert.equal(h.run('probe', '--backend', 'fake'), 64);
    assert.match(h.errText(), /richiede --allow-simulated/);
  });
  withH({}, (h) => {
    assert.equal(h.run('probe', '--backend', 'fake', '--allow-simulated'), 0, h.errText());
    assert.match(h.outText(), /probe riuscito: backend=fake versione=v1 tier=test esecuzione-attestata=no/);
  });
  withH({}, (h) => {
    h.writeRaw({ env: { CARONTE_ISOLATION_BACKEND: 'fake', CARONTE_ISOLATION_ALLOW_FAKE: '1' } });
    assert.equal(h.run('probe'), 64);
    assert.match(h.errText(), /richiede --allow-simulated/);
    assert.equal(h.run('probe', '--allow-simulated'), 0, h.errText());
  });
  withH({}, (h) => {
    assert.equal(h.run('probe'), 64);
    assert.match(h.errText(), /indica --backend/);
  });
  withH({}, (h) => {
    h.writeRaw({ env: { CARONTE_ISOLATION_BACKEND: 'mxc' } });
    assert.equal(h.run('probe'), 0, h.errText());
    assert.match(h.outText(), /backend=mxc/);
  });
});
test('261/266/271/277: esiti di probe falliti e attestazione', () => {
  withH({ backends: { mxc: okBackend('mxc', { runAttested: true }) } }, (h) => {
    assert.equal(h.run('probe', '--backend', 'mxc'), 0);
    assert.match(h.outText(), /esecuzione-attestata=si/);
  });
  withH({ backends: { mxc: okBackend('mxc', { runAttested: 'si' }) } }, (h) => {
    assert.equal(h.run('probe', '--backend', 'mxc'), 0);
    assert.match(h.outText(), /esecuzione-attestata=no/);
  });
  withH({ backends: { mxc: () => ({ name: 'mxc', probe: () => ({ ok: true, backend: 'mxc' }) }) } }, (h) => {
    assert.equal(h.run('probe', '--backend', 'mxc'), 0);
    assert.doesNotMatch(h.outText(), /versione=|tier=/);
  });
  withH({ backends: { mxc: () => ({ name: 'mxc', probe: () => ({ status: 'BLOCCATO' }) }) } }, (h) => {
    assert.equal(h.run('probe', '--backend', 'mxc'), 78);
    assert.ok(h.errText().includes('BLOCCATO (probe-fallito): . Nessuna esecuzione alternativa non confinata.'), h.errText());
  });
  withH({ backends: { mxc: () => ({ name: 'mxc', probe: () => ({ status: 'BLOCCATO', category: 'cat-x', detail: 'det-x', next: 'nxt-x' }) }) } }, (h) => {
    assert.equal(h.run('probe', '--backend', 'mxc'), 78);
    assert.ok(h.errText().includes('BLOCCATO (cat-x): det-x -> nxt-x. Nessuna'), h.errText());
  });
  withH({ backends: { mxc: () => ({ name: 'mxc', probe: () => ({ ok: false }) }) } }, (h) => {
    assert.equal(h.run('probe', '--backend', 'mxc'), 78);
    assert.match(h.errText(), /BLOCCATO \(probe-fallito\)/);
  });
  withH({ backends: { mxc: () => { throw new Error('esplosa-x'); } } }, (h) => {
    assert.equal(h.run('probe', '--backend', 'mxc'), 78);
    assert.ok(h.errText().includes('BLOCCATO (probe-fallito): esplosa-x. Nessuna'), h.errText());
  });
  withH({}, (h) => {
    h.writeRaw({ env: { CARONTE_ISOLATION_BACKEND: 'zzz' } });
    assert.equal(h.run('probe'), 78);
    assert.match(h.errText(), /BLOCCATO \(backend-sconosciuto\): zzz\./);
  });
});

// ---------------------------------------------------------------- 383/384/391 pin sandlock
test('383/384/391: adapter sandlock senza bin o con impronta non valida = 78 senza scritture', () => {
  const mk = (fields) => ({ sandlock: () => ({ name: 'sandlock', ...fields, probe: okProbe('sandlock') }) });
  const goodBin = fakeSandlock().bin; const goodSha = fakeSandlock().sha256;
  const cases = [
    [{}, /backend-mancante/],
    [{ bin: 42, sha256: goodSha }, /backend-mancante/],
    [{ bin: 'sandlock', sha256: goodSha }, /backend-mancante/],
    [{ bin: goodBin }, /binario-non-sicuro/],
    [{ bin: goodBin, sha256: 42 }, /binario-non-sicuro/],
    [{ bin: goodBin, sha256: 'abc' }, /binario-non-sicuro/],
    [{ bin: goodBin, sha256: goodSha.toUpperCase() }, /binario-non-sicuro/],
  ];
  for (const [fields, re] of cases) {
    withH({ backends: mk(fields), platform: 'win32' }, (h) => {
      assert.equal(h.run('enable', '--backend', 'sandlock'), 78, JSON.stringify(fields));
      assert.match(h.errText(), re, JSON.stringify(fields));
      assert.match(h.errText(), /Nessuna modifica scritta/);
      assert.equal(fs.existsSync(h.settingsFile), false);
    });
  }
  withH({ backends: mk({ bin: goodBin, sha256: goodSha }), platform: 'win32' }, (h) => {
    assert.equal(h.run('enable', '--backend', 'sandlock'), 0, h.errText());
    const env = h.readSettings().env;
    assert.equal(env.CARONTE_ISOLATION_SANDLOCK_BIN, goodBin);
    assert.equal(env.CARONTE_ISOLATION_SANDLOCK_SHA256, goodSha);
  });
});
test('409: binario alterato dopo il probe: ripristino senza perdere le chiavi altrui dell\'env', () => {
  const bad = { sandlock: () => ({ name: 'sandlock', bin: fakeSandlock().bin, sha256: 'cd'.repeat(32), probe: okProbe('sandlock') }) };
  withH({ backends: bad, platform: 'win32' }, (h) => {
    h.writeRaw({ env: { FOO: 'bar' }, altro: 1 });
    assert.equal(h.run('enable', '--backend', 'sandlock'), 78);
    assert.match(h.errText(), /binario-alterato/);
    const s = h.readSettings();
    assert.equal(s.env.FOO, 'bar'); assert.equal(s.altro, 1);
    assert.equal(s.env.CARONTE_ISOLATION, undefined);
    assert.equal(s.env.CARONTE_ISOLATION_SANDLOCK_BIN, undefined);
  });
  withH({ backends: bad, platform: 'win32' }, (h) => {
    h.writeRaw({ altro: 1 });
    assert.equal(h.run('enable', '--backend', 'sandlock'), 78);
    const s = h.readSettings();
    assert.equal(s.altro, 1);
    assert.equal((s.env || {}).CARONTE_ISOLATION, undefined);
  });
});

// ---------------------------------------------------------------- 429/430 report enable, idempotenza
test('429/430: report enable con nota di attestazione e indicazione di simulato', () => {
  withH({}, (h) => {
    assert.equal(h.run('enable', '--backend', 'fake', '--allow-simulated'), 0, h.errText());
    assert.match(h.outText(), /Isolamento attivato con backend fake \(simulato, NON attestato\)\./);
    assert.match(h.outText(), /Nota: il probe non attesta l'esecuzione reale confinata/);
    assert.equal(h.run('enable', '--backend', 'fake', '--allow-simulated'), 0);
    assert.match(h.outText(), /Isolamento gia attivo con backend fake: nessuna modifica\./);
  });
  withH({ backends: { mxc: okBackend('mxc', { runAttested: true }) } }, (h) => {
    assert.equal(h.run('enable', '--backend', 'mxc'), 0, h.errText());
    assert.match(h.outText(), /Isolamento attivato con backend mxc\. probe riuscito/);
    assert.doesNotMatch(h.outText(), /simulato/);
    assert.doesNotMatch(h.outText(), /Nota: il probe non attesta/);
  });
  withH({}, (h) => {
    assert.equal(h.run('enable', '--backend', 'mxc'), 0, h.errText());
    assert.doesNotMatch(h.outText(), /simulato/);
    assert.match(h.outText(), /Nota: il probe non attesta/);
  });
});

// ---------------------------------------------------------------- 460 disable
test('460: disable senza chiavi proprie non scrive; con chiavi le rimuove e conserva le altre', () => {
  withH({}, (h) => {
    h.writeRaw({ env: { FOO: 'bar' } });
    assert.equal(h.run('disable'), 0, h.errText());
    assert.match(h.outText(), /Isolamento gia non attivo: nessuna modifica\./);
    assert.equal(fs.existsSync(path.join(h.dir, '.claude-routing-backups')), false);
    assert.deepEqual(h.readSettings(), { env: { FOO: 'bar' } });
  });
  withH({}, (h) => {
    h.writeRaw({ altro: 1 });
    assert.equal(h.run('disable'), 0, h.errText());
    assert.match(h.outText(), /Isolamento gia non attivo: nessuna modifica\./);
    assert.equal(fs.existsSync(path.join(h.dir, '.claude-routing-backups')), false);
  });
  withH({}, (h) => {
    assert.equal(h.run('disable'), 0, h.errText());
    assert.match(h.outText(), /Isolamento gia non attivo/);
    assert.equal(fs.existsSync(h.settingsFile), false);
  });
  withH({}, (h) => {
    assert.equal(h.run('enable', '--backend', 'fake', '--allow-simulated'), 0, h.errText());
    const s = h.readSettings(); s.env.FOO = 'bar'; h.writeRaw(s);
    assert.equal(h.run('disable'), 0, h.errText());
    assert.match(h.outText(), /Isolamento disattivato: rimosse le chiavi/);
    assert.deepEqual(h.readSettings().env, { FOO: 'bar' });
  });
});

// ---------------------------------------------------------------- 479-508 validazione spec
function activeHarness(extra = {}) {
  const h = harness(extra);
  assert.equal(h.run('enable', '--backend', 'fake', '--allow-simulated'), 0, h.errText());
  return h;
}
function specCode(spec, name) {
  const h = activeHarness();
  try {
    const file = typeof spec === 'function' ? spec(h) : specFile(h, spec, name);
    const code = h.run('run', file);
    return { code, err: h.errText(), spawned: h.log.spawned.length, h };
  } finally { h.done(); }
}
test('479-488: spec illeggibile, non regolare, troppo grande, non JSON, non oggetto', () => {
  let r = specCode((h) => path.join(h.dir, 'non-esiste.json'));
  assert.equal(r.code, 65); assert.match(r.err, /spec illeggibile: ENOENT\s*$/m);
  assert.doesNotMatch(r.err, /ENOENT:/);
  r = specCode((h) => h.dir);
  assert.equal(r.code, 65); assert.match(r.err, /spec illeggibile|la spec deve essere un file regolare/);
  r = specCode('{nope');
  assert.equal(r.code, 65); assert.match(r.err, /spec non e JSON valido/);
  const base = JSON.stringify(goodSpec);
  r = specCode(base + ' '.repeat(65536 - base.length));
  assert.equal(r.code, 0, r.err); assert.equal(r.spawned, 1);
  r = specCode(base + ' '.repeat(65537 - base.length));
  assert.equal(r.code, 65); assert.match(r.err, /spec troppo grande/);
  for (const bad of ['null', '[]', '"x"', '5', '0', 'true']) {
    r = specCode(bad);
    assert.equal(r.code, 65, bad); assert.match(r.err, /la spec deve essere un oggetto/, bad);
  }
  r = specCode({ command: 'node', extra: 1 });
  assert.equal(r.code, 65); assert.match(r.err, /extra/);
});
test('494/501: limiti di args', () => {
  let r = specCode({ command: 'node', args: Array.from({ length: 256 }, () => 'a') });
  assert.equal(r.code, 0, r.err);
  r = specCode({ command: 'node', args: Array.from({ length: 257 }, () => 'a') });
  assert.equal(r.code, 65); assert.match(r.err, /args: array di stringhe \(max 256\)/);
  r = specCode({ command: 'node', args: ['a'.repeat(4096)] });
  assert.equal(r.code, 0, r.err);
  r = specCode({ command: 'node', args: ['a'.repeat(4097)] });
  assert.equal(r.code, 65); assert.match(r.err, /args: array di stringhe/);
  r = specCode({ command: 'node', args: ['a\0b'] });
  assert.equal(r.code, 65); assert.match(r.err, /args: array di stringhe/);
  r = specCode({ command: 'node', args: [1] });
  assert.equal(r.code, 65); assert.match(r.err, /args: array di stringhe/);
  r = specCode({ command: 'node', args: 'x' });
  assert.equal(r.code, 65); assert.match(r.err, /args: array di stringhe/);
  r = specCode({ command: 'node', args: [] });
  assert.equal(r.code, 0, r.err);
});
test('505: limiti di timeoutMs', () => {
  for (const ok of [1, 2, 300000]) {
    const r = specCode({ command: 'node', timeoutMs: ok });
    assert.equal(r.code, 0, `${ok}: ${r.err}`);
  }
  for (const bad of [0, -1, 300001, 1.5, '5', null]) {
    const r = specCode({ command: 'node', timeoutMs: bad });
    assert.equal(r.code, 65, String(bad)); assert.match(r.err, /timeoutMs: intero tra 1 e 300000/, String(bad));
  }
});

// ---------------------------------------------------------------- 561/571/572 run: blocco ed env
test('561: run senza isolamento attivo e backend = 78 senza esecuzione', () => {
  withH({}, (h) => {
    assert.equal(h.run('run', specFile(h, goodSpec)), 78);
    assert.match(h.errText(), /BLOCCATO \(isolamento-non-attivo\)/);
    assert.equal(h.log.spawned.length, 0);
  });
  withH({}, (h) => {
    h.writeRaw({ env: { CARONTE_ISOLATION: '1' } });
    assert.equal(h.run('run', specFile(h, goodSpec)), 78);
    assert.match(h.errText(), /isolamento-non-attivo/);
    assert.equal(h.log.spawned.length, 0);
  });
  withH({}, (h) => {
    h.writeRaw({ env: { CARONTE_ISOLATION_BACKEND: 'mxc' } });
    assert.equal(h.run('run', specFile(h, goodSpec)), 78);
    assert.match(h.errText(), /isolamento-non-attivo/);
    assert.equal(h.log.spawned.length, 0);
  });
});
test('571/572: env di esecuzione minimale, flag simulato solo per fake', () => {
  const h = activeHarness({ hostEnv: { PATH: path.dirname(process.execPath), SECRET_TOKEN: 'xyz', TMPDIR: '/tmp/x' } });
  try {
    assert.equal(h.run('run', specFile(h, goodSpec)), 0, h.errText());
    const env = h.log.spawned[0].opts.env;
    assert.equal(env.CARONTE_ISOLATION_BACKEND, 'fake');
    assert.equal(env.CARONTE_ISOLATION_ALLOW_FAKE, '1');
    assert.equal(env.PATH, path.dirname(process.execPath));
    assert.equal(env.TMPDIR, '/tmp/x');
    assert.equal(env.SECRET_TOKEN, undefined);
    for (const k of ['Path', 'SystemRoot', 'SYSTEMROOT', 'TEMP', 'TMP']) assert.equal(k in env, false, k);
  } finally { h.done(); }
  const h2 = harness({ platform: 'win32' });
  try {
    assert.equal(h2.run('enable', '--backend', 'sandlock'), 0, h2.errText());
    assert.equal(h2.run('run', specFile(h2, goodSpec)), 0, h2.errText());
    const env = h2.log.spawned[0].opts.env;
    assert.equal(env.CARONTE_ISOLATION_BACKEND, 'sandlock');
    assert.equal('CARONTE_ISOLATION_ALLOW_FAKE' in env, false);
  } finally { h2.done(); }
});

// ---------------------------------------------------------------- 582/585/586 finishRun
test('582/585/586: esito di run da blocco, errore e stato', () => {
  const runWith = (result) => {
    const h = activeHarness({ confinedSpawnSync: () => result });
    try { return { code: h.run('run', specFile(h, goodSpec)), err: h.errText() }; } finally { h.done(); }
  };
  let r = runWith({ blocked: true, stderr: 'motivo-x' });
  assert.equal(r.code, 78); assert.ok(r.err.includes('motivo-x')); assert.equal(r.err.includes('BLOCCATO'), false);
  r = runWith({ blocked: true });
  assert.equal(r.code, 78); assert.ok(r.err.includes('BLOCCATO'));
  r = runWith({ error: { code: 'ECODE', message: 'm-x' } });
  assert.equal(r.code, 1); assert.match(r.err, /Esecuzione interrotta: ECODE/);
  r = runWith({ error: new Error('boom-y') });
  assert.equal(r.code, 1); assert.match(r.err, /Esecuzione interrotta: boom-y/);
  assert.equal(runWith({ status: 3 }).code, 3);
  assert.equal(runWith({ status: 0 }).code, 0);
  assert.equal(runWith({ status: null }).code, 1);
  assert.equal(runWith({}).code, 1);
});

// ---------------------------------------------------------------- 608-622 sandbox-profile
function wsbDirs() { return fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('caronte-wsb-')).sort(); }
test('608: sandbox-profile richiede esattamente due percorsi', () => {
  withH({}, (h) => { assert.equal(h.run('sandbox-profile'), 64); });
  withH({}, (h) => { assert.equal(h.run('sandbox-profile', '/solo-uno'), 64); });
  withH({}, (h) => { assert.equal(h.run('sandbox-profile', 'a', 'b', 'c'), 64); });
  withH({}, (h) => {
    const code = h.run('sandbox-profile', path.join(h.dir, 'in-x'), path.join(h.dir, 'out-x'));
    assert.notEqual(code, 64, h.errText());
  });
});
test('614/621/622: indici input/output, cartella temporanea rimossa su errore, --out esplicito conservato', () => {
  const inDir = tmp(); const sub = path.join(inDir, 'sub'); fs.mkdirSync(sub);
  const before = wsbDirs();
  try {
    withH({}, (h) => {
      assert.equal(h.run('sandbox-profile', inDir, sub), 78);
      assert.match(h.errText(), /BLOCCATO \(output-dentro-input\)/);
    });
    assert.deepEqual(wsbDirs(), before);
    const outD = tmp(); fs.writeFileSync(path.join(outD, 'marker'), 'x');
    try {
      withH({}, (h) => {
        assert.equal(h.run('sandbox-profile', inDir, sub, '--out', outD), 78);
        assert.match(h.errText(), /BLOCCATO \(output-dentro-input\)/);
      });
      assert.equal(fs.existsSync(path.join(outD, 'marker')), true);
    } finally { fs.rmSync(outD, { recursive: true, force: true }); }
    withH({}, (h) => {
      assert.equal(h.run('sandbox-profile', sub, inDir), 78);
      assert.match(h.errText(), /BLOCCATO \(input-dentro-output\)/);
    });
  } finally { fs.rmSync(inDir, { recursive: true, force: true }); }
});
test('614: profilo generato su cartelle valide con --out esplicito', () => {
  const inDir = tmp(); const outIn = tmp(); const outD = tmp();
  try {
    withH({}, (h) => {
      assert.equal(h.run('sandbox-profile', inDir, outIn, '--out', outD), 0, h.errText());
      assert.match(h.outText(), /Profilo generato: /);
      assert.match(h.outText(), /Stato: NON_VERIFICATO \(/);
      assert.equal(fs.existsSync(path.join(outD, 'caronte-sandbox.wsb')), true);
    });
  } finally { for (const d of [inDir, outIn, outD]) fs.rmSync(d, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------- 633/649 help e dispatch
test('633/649: help, nessun argomento e sottocomando sconosciuto', () => {
  withH({}, (h) => { assert.equal(h.run('--help'), 0); assert.ok(h.outText().length > 0); });
  withH({}, (h) => { assert.equal(h.run('-h'), 0); assert.ok(h.outText().length > 0); });
  withH({}, (h) => { assert.equal(h.run(), 64); assert.ok(h.outText().length > 0); });
  withH({}, (h) => {
    assert.equal(h.run('boh'), 64);
    assert.match(h.errText(), /sottocomando sconosciuto: boh/);
  });
});

// ---------------------------------------------------------------- 206/208 fold su POSIX (maiuscole distinte)
test('206: su POSIX le cartelle che differiscono solo per maiuscole sono distinte (modulo non nel repo)', { skip: process.platform === 'win32' || process.platform === 'darwin' ? 'file system case-insensitive' : false }, () => {
  const base = tmp();
  const root = path.join(base, 'RepoCase'); const mod = path.join(base, 'repocase');
  fs.mkdirSync(root); fs.mkdirSync(mod);
  const modFile = path.join(mod, 'isolated-delivery.cjs'); fs.writeFileSync(modFile, '// m\n');
  try {
    const h = harness({ cwd: root, moduleFile: modFile });
    try {
      assert.equal(h.run('enable', '--backend', 'fake', '--allow-simulated'), 0, h.errText());
      assert.doesNotMatch(h.errText(), /nel-repository/);
    } finally { h.done(); }
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});
