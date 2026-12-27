'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { spawnSync } = require('node:child_process');
const { main, loadData } = require('../formal/gate.cjs');
const { judgeTlc, tlcArgs } = require('../formal/lib/judge.cjs');

const ROOT = path.join(__dirname, '..');
const SUITE = 'formal/suites/requirements.json';
const TLA = path.join(ROOT, 'formal', 'requirements', 'tla');

function realTools() {
  try { return require('../tools/formal-tools/formal-tools.cjs').resolve(); } catch { return null; }
}
const tools = realTools();

test('la suite ha 4 casi TLC, nessuna query Z3; la proprieta T01 ha 2 mutanti e una raggiungibilita', () => {
  const s = loadData(ROOT, SUITE);
  assert.equal(s.cases.length, 4);
  assert.equal(s.queries.length, 0);
  assert.equal(s.expected.length, 0);
  assert.deepEqual(Object.keys(s.props.properties), ['T01']);
  assert.equal(s.props.properties.T01.z3, false);
  assert.equal(s.tlaDir, 'formal/requirements/tla');
  assert.equal(s.cases.filter((c) => c.tipo === 'mutante').length, 2);
  assert.equal(s.cases.filter((c) => c.tipo === 'raggiungibilita').length, 1);
  for (const c of s.cases) assert.ok(fs.existsSync(path.join(TLA, `${c.id}.cfg`)), c.id);
});

test('i test collegati in properties.json esistono davvero', () => {
  const { props } = loadData(ROOT, SUITE);
  for (const e of Object.values(props.properties).flatMap((p) => Object.values(p.casi).flat())) {
    const text = fs.readFileSync(path.join(ROOT, e.file), 'utf8');
    assert.ok(text.includes(e.test), `${e.file} :: ${e.test}`);
  }
});

function fakeChild(out, code) {
  const c = new EventEmitter();
  c.stdout = new EventEmitter();
  c.stderr = new EventEmitter();
  c.stdin = new EventEmitter();
  c.kill = () => {};
  c.stdin.end = () => setTimeout(() => { c.stdout.emit('data', out); c.emit('close', code); }, 10);
  return c;
}

test('main sulla suite: exit 0 con modello e mutanti attesi, exit 1 se manca un test citato', async () => {
  const data = {};
  const run = (omit) => main(['--suite', SUITE], {
    load: (...a) => Object.assign(data, loadData(...a)),
    spawn: (cmd, args) => {
      const c = data.cases.find((x) => x.id === args[args.indexOf('-config') + 1].replace('.cfg', ''));
      return fakeChild(c.exit === 0 ? 'Model checking completed. No error has been found.\n1 states generated, 1 distinct states found, 0 states left on queue.' : c.marker, c.exit);
    },
    tools: () => ({ java: 'java-finto', jar: 'tla.jar', z3: 'z3-finto' }),
    tests: async () => Object.values(data.props.properties).flatMap((p) => Object.values(p.casi).flat())
      .filter((e) => !e.test.startsWith(omit || '\0')).map((e) => JSON.stringify({ file: e.file, name: e.test, status: 'pass' })),
    cwd: ROOT, out: () => {}, err: () => {}, write: () => {},
  });
  assert.equal(await run(), 0);
  assert.equal(await run('C01: '), 1);
});

const skipTools = { skip: !tools && 'strumenti formal (tools) non disponibili' };

test('C01: TLC regge sul modello, viola i due mutanti e raggiunge Accepted', skipTools, () => {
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
