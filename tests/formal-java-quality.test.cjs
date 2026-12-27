'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { loadData } = require('../formal/gate.cjs');
const { judgeTlc, tlcArgs } = require('../formal/lib/judge.cjs');
const { queries } = require('../formal/java-quality/queries.cjs');

const ROOT = path.join(__dirname, '..');
const SUITE = 'formal/suites/java-quality.json';
const TLA = path.join(ROOT, 'formal', 'java-quality', 'tla');
const sha = (t) => crypto.createHash('sha256').update(t, 'utf8').digest('hex');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function realTools() {
  try { return require('../tools/formal-tools/formal-tools.cjs').resolve(); } catch { return null; }
}
const tools = realTools();
const haveTlc = Boolean(tools && tools.java && tools.jar);
const haveZ3 = Boolean(tools && tools.z3);

test('la suite ha 3 casi TLC e 5 query; sha uguali ai testi; T01 e T02 con 2 mutanti', () => {
  const s = loadData(ROOT, SUITE);
  assert.equal(s.cases.length, 3);
  assert.equal(s.queries.length, 5);
  assert.deepEqual(Object.keys(s.props.properties), ['T01', 'T02']);
  assert.equal(s.tlaDir, 'formal/java-quality/tla');
  assert.equal(s.cases.filter((c) => c.tipo === 'mutante').length, 2);
  assert.equal(s.queries.filter((q) => q.kind === 'mutation').length, 2);
  assert.equal(s.queries.filter((q) => q.kind !== 'mutation').length, 3);
  s.queries.forEach((q, i) => assert.equal(s.expected[i].sha256, sha(q.text), q.id));
});

test('i testi dei modelli nominano surefire, jacoco, clean, riga e metodo', () => {
  const tla = read('formal/java-quality/tla/CoverageFreshness.tla');
  assert.match(tla, /surefire/);
  assert.match(tla, /jacoco/);
  assert.match(tla, /clean/i);
  const q = read('formal/java-quality/queries.cjs');
  assert.match(q, /riga/);
  assert.match(q, /metodo/);
  assert.match(q, /path\|ruleId\|classe\|metodo/);
});

test('C01: TLC regge su CoverageFreshness e viola i mutanti senza clean e con report surefire vecchio', { skip: !haveTlc && 'tlc assente' }, () => {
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

test('C02: z3 vero sulle 5 query, modello e mutanti della baseline', { skip: !haveZ3 && 'z3 assente' }, () => {
  const qs = queries();
  assert.equal(qs.length, 5);
  for (const q of qs) {
    const r = spawnSync(tools.z3, ['-smt2', '-in', '-T:30'], { input: q.text, encoding: 'utf8' });
    assert.equal(r.stdout.split('\n')[0].trim(), q.expected, q.id);
  }
});
