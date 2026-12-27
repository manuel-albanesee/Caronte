'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { spawnSync } = require('node:child_process');
const { main, loadData } = require('../formal/gate.cjs');
const { judgeTlc, tlcArgs } = require('../formal/lib/judge.cjs');
const { queries } = require('../formal/py-quality/queries.cjs');

const ROOT = path.join(__dirname, '..');
const SUITE = 'formal/suites/py-quality.json';
const TLA = path.join(ROOT, 'formal', 'py-quality', 'tla');
const sha = (t) => crypto.createHash('sha256').update(t, 'utf8').digest('hex');

function realTools() {
  try { return require('../tools/formal-tools/formal-tools.cjs').resolve(); } catch { return null; }
}
const tools = realTools();

test('la suite ha 4 casi TLC e 7 query; sha uguali ai testi; T01 e T02 con 3 mutanti', () => {
  const s = loadData(ROOT, SUITE);
  assert.equal(s.cases.length, 4);
  assert.equal(s.queries.length, 7);
  assert.deepEqual(Object.keys(s.props.properties), ['T01', 'T02']);
  assert.equal(s.tlaDir, 'formal/py-quality/tla');
  assert.equal(s.cases.filter((c) => c.tipo === 'mutante').length, 3);
  assert.equal(s.queries.filter((q) => q.kind === 'mutation').length, 3);
  s.queries.forEach((q, i) => assert.equal(s.expected[i].sha256, sha(q.text), q.id));
  const text = fs.readFileSync(path.join(ROOT, 'formal/py-quality/queries.cjs'), 'utf8');
  assert.match(text, /lcov/);
  assert.match(text, /exit/);
});

// Il gate con TLC e Z3 finti: ogni test citato risulta superato, nessuna ricorsione nel gate reale
function fakeChild(out, code) {
  const c = new EventEmitter();
  c.stdout = new EventEmitter();
  c.stderr = new EventEmitter();
  c.stdin = new EventEmitter();
  c.kill = () => {};
  c.stdin.end = (input) => setTimeout(() => { c.stdout.emit('data', typeof out === 'function' ? out(input) : out); c.emit('close', code); }, 10);
  return c;
}

test('main sulla suite: exit 0 con modello e mutanti attesi, exit 1 se manca un test citato', async () => {
  const data = {};
  const run = (omit) => main(['--suite', SUITE], {
    load: (...a) => Object.assign(data, loadData(...a)),
    spawn: (cmd, args) => {
      if (cmd === 'z3-finto') return fakeChild((inp) => `${data.queries.find((x) => x.text === inp).expected}\n`, 0);
      const c = data.cases.find((x) => x.id === args[args.indexOf('-config') + 1].replace('.cfg', ''));
      return fakeChild(c.exit === 0 ? 'Model checking completed. No error has been found.\n1 states generated, 1 distinct states found, 0 states left on queue.' : c.marker, c.exit);
    },
    tools: () => ({ java: 'java-finto', jar: 'tla.jar', z3: 'z3-finto' }),
    tests: async () => Object.values(data.props.properties).flatMap((p) => Object.values(p.casi).flat())
      .filter((e) => !e.test.startsWith(omit || '\0')).map((e) => JSON.stringify({ file: e.file, name: e.test, status: 'pass' })),
    cwd: ROOT, out: () => {}, err: () => {}, write: () => {},
  });
  assert.equal(await run(), 0);
  assert.equal(await run('C02: '), 1);
});

test('C01: TLC regge sul modello e viola ciascuno dei tre mutanti dell installazione', { skip: !tools && 'strumenti formal (tools) non disponibili' }, () => {
  const { cases } = loadData(ROOT, SUITE);
  for (const c of cases) {
    const metadir = fs.mkdtempSync(path.join(os.tmpdir(), 'tlc-'));
    try {
      const args = [`-Djava.io.tmpdir=${metadir}`, ...tlcArgs(tools.jar, c, metadir)];
      const t0 = Date.now();
      const r = spawnSync(tools.java, args, { cwd: TLA, encoding: 'utf8', timeout: 60000 });
      const out = `${r.stdout}${r.stderr}`;
      assert.equal(r.status, c.exit, c.id);
      assert.ok(out.includes(c.marker), c.id);
      assert.ok(judgeTlc(c, { code: r.status, out, ms: Date.now() - t0 }).ok, c.id);
    } finally {
      fs.rmSync(metadir, { recursive: true, force: true });
    }
  }
});

test('C02: z3 vero sulle 7 query, modello e mutanti', { skip: !tools && 'strumenti formal (tools) non disponibili' }, () => {
  const qs = queries();
  assert.equal(qs.length, 7);
  for (const q of qs) {
    const r = spawnSync(tools.z3, ['-smt2', '-in', '-T:30'], { input: q.text, encoding: 'utf8' });
    assert.equal(r.stdout.split('\n')[0].trim(), q.expected, q.id);
  }
});
