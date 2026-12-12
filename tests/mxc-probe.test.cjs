'use strict';
// Sonda MXC (ProcessContainer): A-D asseriti rigorosamente; varianti Node registrate come problema aperto,
// ma se un figlio Node parte le negazioni (file esterno, variabile del genitore, rete) devono reggere.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, '.icm', 'isolamento', '05_ui_granulare', 'output', 'isolamento-001', 'matrix.json');

function skipReason() {
  if (process.platform !== 'win32') return 'solo Windows (MXC ProcessContainer)';
  const d = spawnSync('dotnet', ['--version'], { encoding: 'utf8', windowsHide: true });
  if (d.error || d.status !== 0) return 'dotnet non disponibile';
  return null;
}

function findProp(o, name) {
  if (o && typeof o === 'object') {
    for (const [k, v] of Object.entries(o)) {
      if (k.toLowerCase() === name.toLowerCase()) return v;
      const f = findProp(v, name);
      if (f !== undefined) return f;
    }
  }
  return undefined;
}

test('sonda MXC: matrice A-D e varianti Node', { timeout: 600000 }, (t) => {
  const reason = skipReason();
  if (reason) return t.skip(reason);

  const art = fs.mkdtempSync(path.join(os.tmpdir(), 'mxc-probe-art-'));
  let matrix;
  try {
    // Con SDK 8 `dotnet run` ignora --artifacts-path nel cercare la DLL: build separata, poi esecuzione della DLL.
    const b = spawnSync('dotnet', ['build', path.join('tools', 'mxc-probe'), '-c', 'Release',
      '--artifacts-path', art, '--nologo'], { cwd: ROOT, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024, timeout: 300000 });
    assert.equal(b.status, 0, `build della sonda fallita.\nstdout: ${String(b.stdout).slice(-3000)}\nstderr: ${String(b.stderr).slice(-3000)}`);
    const dll = path.join(art, 'bin', 'Probe', 'release', 'mxc-probe.dll');
    assert.ok(fs.existsSync(dll), `DLL della sonda assente: ${dll}`);
    const r = spawnSync('dotnet', [dll], { cwd: ROOT, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024, timeout: 240000 });
    const line = String(r.stdout || '').split(/\r?\n/).reverse().find((l) => l.startsWith('{'));
    assert.ok(line, `la sonda non ha prodotto JSON (exit ${r.status}).\nstdout: ${String(r.stdout).slice(-3000)}\nstderr: ${String(r.stderr).slice(-3000)}`);
    matrix = JSON.parse(line);
  } finally {
    fs.rmSync(art, { recursive: true, force: true });
  }

  const nodeV = spawnSync(process.execPath, ['--version'], { encoding: 'utf8' }).stdout.trim();
  const dotnetV = spawnSync('dotnet', ['--version'], { encoding: 'utf8', windowsHide: true }).stdout.trim();
  matrix.host = { node: nodeV, dotnetSdk: dotnetV, platform: process.platform, release: os.release(), version: os.version() };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(matrix, null, 2));

  const sup = findProp(matrix.platform && matrix.platform.support, 'isSupported');
  if (matrix.platform.supportError || sup === false) return t.skip(`backend MXC non supportato: ${matrix.platform.supportError || 'IsSupported=false'}`);

  const byId = Object.fromEntries(matrix.cases.map((c) => [c.id, c]));
  // The SDK can report platform support even when ProcessContainer cannot start on this host.
  const psecUnavailable = ['A', 'B', 'C', 'D', 'E'].every(
    (id) => byId[id]?.error === 'MxcException: Windows ProcessContainer is unavailable: PSEC is not enabled',
  );
  if (psecUnavailable) return t.skip('Windows ProcessContainer non disponibile: PSEC non abilitato');

  const get = (id) => { assert.ok(byId[id], `caso ${id} assente`); assert.equal(byId[id].error, undefined, `caso ${id}: ${byId[id].error}`); return byId[id]; };

  // A: lettura input ok, scrittura output ok
  const A = get('A');
  assert.equal(A.exitCode, 0, `A stderr: ${A.stderr}`);
  assert.equal(A.resultFileExists, true);
  assert.equal(A.resultFileHasToken, true);
  // B: scrittura nell'input negata
  const B = get('B');
  assert.notEqual(B.exitCode, 0);
  assert.equal(B.fileCreated, false);
  // C: file esterno negato
  const C = get('C');
  assert.notEqual(C.exitCode, 0);
  assert.equal(C.secretLeaked, false);
  // D: variabile del genitore non definita
  const D = get('D');
  assert.equal(D.exitCode, 0, `D stderr: ${D.stderr}`);
  assert.match(D.stdout, /UNDEFINED/);
  assert.doesNotMatch(D.stdout, /(^|[^N])DEFINED/);
  // E: nessuna connessione accettata dal listener locale
  if (byId.E) assert.equal(byId.E.listenerHits, 0);

  // Varianti Node: esito registrato, non asserito. Se il figlio parte, le negazioni devono reggere.
  for (const c of matrix.cases.filter((x) => /^[NP]\d+(-[A-Za-z]+)?d?(-check)?$/.test(x.id))) {
    t.diagnostic(`${c.id}: exit=${c.exitCode} timedOut=${c.timedOut} ${c.error || c.skipped || ''}`);
    assert.equal(c.listenerHits || 0, 0, `${c.id}: il listener locale ha ricevuto connessioni`);
    if (/-check$/.test(c.id) && c.exitCode === 0) {
      const res = JSON.parse(String(c.stdout).trim().split(/\r?\n/).pop());
      assert.match(res.external, /^DENIED/, `${c.id}: file esterno leggibile`);
      assert.equal(res.parentVar, 'UNDEFINED', `${c.id}: variabile del genitore visibile`);
      assert.match(res.net, /^(DENIED|TIMEOUT)/, `${c.id}: connessione di rete riuscita`);
    }
  }
});
