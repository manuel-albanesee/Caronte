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
const q = require('../formal/criteria/queries.cjs');
const { computeCriteria } = require('../.claude/routing/criteria-proof.cjs');

const ROOT = path.join(__dirname, '..');
const SUITE = 'formal/suites/criteria.json';
const TLA = path.join(ROOT, 'formal', 'criteria', 'tla');
const sha = (t) => crypto.createHash('sha256').update(t, 'utf8').digest('hex');

function realTools() {
  try { return require('../tools/formal-tools/formal-tools.cjs').resolve(); } catch { return null; }
}
const tools = realTools();

test('la suite ha 4 casi TLC e 6 query; sha uguali ai testi; T01 e T02 con mutanti', () => {
  const s = loadData(ROOT, SUITE);
  assert.equal(s.cases.length, 4);
  assert.equal(s.queries.length, 6);
  assert.deepEqual(Object.keys(s.props.properties), ['T01', 'T02']);
  assert.equal(s.tlaDir, 'formal/criteria/tla');
  assert.equal(s.cases.filter((c) => c.tipo === 'mutante').length, 2);
  assert.equal(s.cases.filter((c) => c.tipo === 'raggiungibilita').length, 1);
  assert.equal(s.queries.filter((x) => x.kind === 'mutation').length, 2);
  assert.equal(s.expected.length, 6);
  s.queries.forEach((x, i) => {
    assert.equal(s.expected[i].id, x.id);
    assert.equal(s.expected[i].sha256, sha(x.text), x.id);
  });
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
  assert.equal(await run('C03: '), 1);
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

test('C03: z3 vero sulle 6 query, modello e mutanti', skipTools, () => {
  const qs = q.queries();
  assert.equal(qs.length, 6);
  for (const x of qs) {
    const r = spawnSync(tools.z3, ['-smt2', '-in', '-T:30'], { input: x.text, encoding: 'utf8' });
    assert.equal(r.stdout.split('\n')[0].trim(), x.expected, x.id);
  }
});

function combos() {
  const out = [];
  for (const expect of q.EXPECTS) for (const check of [true, false]) for (const redf of [true, false]) {
    for (const has of [true, false]) for (const kind of q.KINDS) for (const ran of q.RAN) out.push({ expect, check, redf, has, kind, ran });
  }
  return out;
}

// computeCriteria vera su un criterio con un solo test
function real(v) {
  const spec = { criteria: [{ id: 'C1', description: 'd', tests: ['t'], expect: v.expect }] };
  const red = v.has ? { results: [{ testId: 't', kind: v.kind, ran: v.ran }] } : { results: [] };
  const r = computeCriteria(spec, { passed: true }, red, {}, { check: v.check, red: v.redf });
  return ['soddisfatto', 'soddisfatto-solo-verde'].includes(r.criteria[0].status);
}

test('computeCriteria coincide con la tabella JS del modello per ogni combinazione', () => {
  const all = combos();
  assert.equal(all.length, 3 * 2 * 2 * 2 * 5 * 2);
  for (const v of all) assert.equal(real(v), q.modelSatisfied(v), JSON.stringify(v));
});

test('C04: computeCriteria coincide con la tabella del modello Z3 per ogni combinazione', skipTools, () => {
  const all = combos();
  const val = (v) => ({
    expect: q.EXPECTS.indexOf(v.expect), check: String(v.check), redf: String(v.redf),
    has: String(v.has), kind: q.KINDS.indexOf(v.kind), ran: v.ran,
  });
  const decls = Object.entries(q.DECLS).map(([k, t]) => `(declare-const ${k} ${t})`).join('\n');
  const body = all.map((v) => {
    const eq = Object.entries(val(v)).map(([k, x]) => `(= ${k} ${x})`).join(' ');
    return `(push)\n(assert (and ${eq}))\n(assert ${q.satisfied()})\n(check-sat)\n(pop)`;
  }).join('\n');
  const r = spawnSync(tools.z3, ['-smt2', '-in', '-T:60'], { input: `(set-logic QF_LIA)\n${decls}\n${body}\n`, encoding: 'utf8' });
  const lines = r.stdout.split('\n').map((l) => l.trim()).filter(Boolean);
  assert.equal(lines.length, all.length);
  all.forEach((v, i) => assert.equal(lines[i], real(v) ? 'sat' : 'unsat', JSON.stringify(v)));
});
