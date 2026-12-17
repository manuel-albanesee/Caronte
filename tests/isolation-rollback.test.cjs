'use strict';
// Rollback end-to-end dell'isolamento opt-in. Solo cartelle temporanee, backend iniettato, mai il settings reale.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const cli = require('../isolate-cli.cjs');

const kit = path.resolve(__dirname, '..');
const OWNED = cli.OWNED_KEYS;

function tmp() { return fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-rollback-'))); }
// Finto binario sandlock privato (mkdtemp 0700, file 0700): su Linux il controllo POSIX rifiuta process.execPath (antenati scrivibili).
let fakeSl = null;
function fakeSandlock() {
  if (fakeSl) return fakeSl;
  const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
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
function harness(dir) {
  const log = { out: [], err: [] };
  const deps = { cwd: dir, out: (s) => log.out.push(s), err: (s) => log.err.push(s), backends: { fake: okBackend('fake'), mxc: okBackend('mxc'), sandlock: okBackend('sandlock') } };
  return { log, run: (...argv) => cli.main(argv, deps) };
}
function cleanEnv() {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (k.startsWith('CARONTE_ISOLATION')) delete env[k];
  return env;
}

// Stati iniziali di forme diverse: byte esatti da ritrovare dopo disable.
const INITIALS = {
  'altre chiavi ed env propria': `${JSON.stringify({ model: 'x', permissions: { allow: ['Bash(ls)'] }, env: { MIA_VAR: 'a', CARONTE_ALTRA: '1' } }, null, 2)}\n`,
  'altre chiavi senza env': `${JSON.stringify({ model: 'x', permissions: { deny: [] } }, null, 2)}\n`,
};

for (const [label, initial] of Object.entries(INITIALS)) {
  test(`rollback byte a byte (${label}), ripetibile su due cicli`, () => {
    const dir = tmp();
    try {
      const file = path.join(dir, '.claude', 'settings.local.json');
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, initial);
      const before = fs.readFileSync(file);
      const h = harness(dir);
      for (let cycle = 0; cycle < 2; cycle += 1) {
        assert.equal(h.run('status'), 0);
        assert.match(h.log.out.join('\n'), /non attivo \(default\)/);
        assert.equal(h.run('enable', '--backend', 'fake', '--allow-simulated'), 0, h.log.err.join('\n'));
        const env = JSON.parse(fs.readFileSync(file, 'utf8')).env;
        for (const k of OWNED) { if (k !== 'CARONTE_ISOLATION_NET_ALLOW' && !k.startsWith('CARONTE_ISOLATION_SANDLOCK_')) assert.ok(k in env, `manca ${k}`); }
        assert.equal('CARONTE_ISOLATION_NET_ALLOW' in env, false);
        assert.equal(env.CARONTE_ISOLATION, '1');
        assert.equal(env.CARONTE_ISOLATION_BACKEND, 'fake');
        assert.equal(h.run('disable'), 0);
        // Il serializzatore del CLI usa JSON a 2 spazi + newline: lo stato iniziale e scritto nella stessa forma.
        assert.deepEqual(fs.readFileSync(file), before);
      }
      assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).model, 'x');
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
}

test('rollback byte a byte con --net-allow, ripetibile su due cicli', () => {
  const dir = tmp();
  try {
    const file = path.join(dir, '.claude', 'settings.local.json');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, INITIALS['altre chiavi ed env propria']);
    const before = fs.readFileSync(file);
    const h = harness(dir);
    for (let cycle = 0; cycle < 2; cycle += 1) {
      assert.equal(h.run('enable', '--backend', 'sandlock', '--net-allow', 'registry.npmjs.org:443'), 0, h.log.err.join('\n'));
      const env = JSON.parse(fs.readFileSync(file, 'utf8')).env;
      for (const k of OWNED) { if (k !== 'CARONTE_ISOLATION_ALLOW_FAKE') assert.ok(k in env, `manca ${k}`); }
      assert.equal(env.CARONTE_ISOLATION_NET_ALLOW, 'registry.npmjs.org:443');
      assert.equal(h.run('disable'), 0);
      assert.deepEqual(fs.readFileSync(file), before);
      assert.equal('CARONTE_ISOLATION_NET_ALLOW' in JSON.parse(fs.readFileSync(file, 'utf8')).env, false);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('rollback senza settings iniziale: dopo disable resta solo un oggetto vuoto, nessuna variabile di isolamento', () => {
  const dir = tmp();
  try {
    const h = harness(dir);
    assert.equal(h.run('enable', '--backend', 'fake', '--allow-simulated'), 0);
    assert.equal(h.run('disable'), 0);
    const parsed = JSON.parse(fs.readFileSync(path.join(dir, '.claude', 'settings.local.json'), 'utf8'));
    assert.deepEqual(parsed, {});
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('install-project --dry-run non crea settings ne attiva l\'isolamento', () => {
  const dir = tmp();
  try {
    assert.equal(spawnSync('git', ['init', '-q', dir]).status, 0);
    const env = { ...cleanEnv(), CLAUDE_CONFIG_DIR: path.join(dir, 'claude-user') };
    const r = spawnSync(process.execPath, [path.join(kit, 'caronte.cjs'), 'install-project', '--dry-run'], { cwd: dir, env, encoding: 'utf8', windowsHide: true });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(/CARONTE_ISOLATION/.test(r.stdout), false);
    assert.equal(fs.existsSync(path.join(dir, '.claude', 'settings.local.json')), false);
    const s = spawnSync(process.execPath, [path.join(kit, 'caronte.cjs'), 'isolate', 'status'], { cwd: dir, env, encoding: 'utf8', windowsHide: true });
    assert.equal(s.status, 0, s.stderr);
    assert.match(s.stdout, /non attivo/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('update e installer: nessun riferimento alle variabili di isolamento nel codice (analisi statica, update non eseguito)', () => {
  for (const f of ['caronte.cjs', 'install.cjs']) {
    assert.equal(/CARONTE_ISOLATION/.test(fs.readFileSync(path.join(kit, f), 'utf8')), false, f);
  }
});
