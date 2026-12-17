'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const REPO = path.join(__dirname, '..');
const MODULE = path.join(REPO, 'tools', 'ptc-local', 'ptc-local.cjs');
const { validatePlan, executePlan, runPlan, hashOf, canonical } = require(MODULE);

function mk(files) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-grammar-')));
  for (const [name, content] of Object.entries(files || {})) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}
const plan = (steps, extra) => ({ version: 1, steps, output: steps[steps.length - 1].id, ...extra });
const code = (fn) => { try { fn(); } catch (e) { return e.code; } return null; };
const V = (id, values) => ({ id, values });
const O = (id, op, from, more) => ({ id, op, from, ...more });

test('values + each + icmStatus su 2 manifest in root temporanea: 2 chiamate, nessuna per values', () => {
  const man = JSON.stringify({ version: 1, runId: 'r', stages: [{ id: 's1', contract: 'c.md', inputs: [], outputs: ['o.txt'], dependsOn: [], verify: { command: 'node', args: ['-v'] } }] });
  const root = mk({ 'c.md': 'c', 'a/run.json': man, 'b/run.json': man });
  const p = plan([
    V('runs', ['a/run.json', 'b/run.json']),
    { id: 'st', tool: 'icmStatus', each: 'runs', as: 'r', args: { run: { ref: 'r' } } },
    O('slim', 'pick', 'st', { fields: ['next'] }),
  ]);
  const r = executePlan(p, { root });
  assert.equal(r.value.length, 2);
  assert.equal(r.count, 2);
  assert.equal(r.calls.length, 2);
  assert.deepEqual(r.calls.map((c) => c.step), ['st', 'st']);
  assert.ok(r.calls.every((c) => c.tool === 'icmStatus'));
});

test('values non consuma maxCalls', () => {
  const r = executePlan(plan([V('a', [1, 2, 3])], { limits: { maxCalls: 1 } }), { root: REPO });
  assert.deepEqual(r.value, [1, 2, 3]);
  assert.equal(r.count, 0);
  assert.deepEqual(r.calls, []);
});

test('values accetta elementi JSON arbitrari e id per op', () => {
  const r = executePlan(plan([V('a', [{ k: 1 }, 'x', null, [1]]), O('n', 'count', 'a')]), { root: REPO });
  assert.equal(r.value, 4);
});

test('concat: due liste, lista + scalare, ordine e duplicati', () => {
  const r1 = executePlan(plan([V('a', [1, 2]), V('b', [3, 1]), O('c', 'concat', ['a', 'b'])]), { root: REPO });
  assert.deepEqual(r1.value, [1, 2, 3, 1]);
  const r2 = executePlan(plan([V('a', [1, 2]), V('b', ['x']), O('n', 'count', 'b'), O('c', 'concat', ['n', 'a', 'n'])]), { root: REPO });
  assert.deepEqual(r2.value, [1, 1, 2, 1]);
  const r3 = executePlan(plan([V('a', [{ items: [7, 8] }]), O('f', 'take', 'a', { n: 1 }), O('c', 'concat', ['a', 'a.0.items'])]), { root: REPO });
  assert.deepEqual(r3.value, [{ items: [7, 8] }, 7, 8]);
});

test('concat con un solo riferimento', () => {
  assert.deepEqual(executePlan(plan([V('a', [1]), O('c', 'concat', ['a'])]), { root: REPO }).value, [1]);
});

test('errori di grammatica e codici', () => {
  const bad = (p, c) => assert.equal(code(() => validatePlan(p)), c);
  bad(plan([V('a', [])]), 'E_SCHEMA');
  bad(plan([V('a', 'x')]), 'E_SCHEMA');
  bad(plan([V('a', Array.from({ length: 201 }, (_, i) => i))]), 'E_SCHEMA');
  assert.ok(validatePlan(plan([V('a', Array.from({ length: 200 }, (_, i) => i))])));
  bad(plan([{ id: 'a', values: [1], tool: 'stat', args: { path: 'x' } }]), 'E_SCHEMA');
  bad(plan([{ id: 'a', values: [1], op: 'count', from: 'a' }]), 'E_SCHEMA');
  bad(plan([{ id: 'a', values: [1], extra: 1 }]), 'E_SCHEMA');
  bad(plan([V('a', [1]), O('b', 'count', ['a'])]), 'E_SCHEMA');
  bad(plan([V('a', [1]), O('b', 'concat', 'a')]), 'E_SCHEMA');
  bad(plan([V('a', [1]), O('b', 'concat', [])]), 'E_SCHEMA');
  bad(plan([V('a', [1]), O('b', 'concat', [1])]), 'E_SCHEMA');
  bad(plan([V('a', [1]), O('b', 'concat', ['a', 'zzz'])]), 'E_REF');
  bad(plan([O('b', 'concat', ['b'])]), 'E_REF');
  bad(plan([V('a', [1]), { id: 'b', op: 'concat', from: ['a'], n: 1 }]), 'E_SCHEMA');
});

test('values: ordine e riferimenti di each', () => {
  bad2(plan([{ id: 's', tool: 'stat', each: 'runs', as: 'r', args: { path: { ref: 'r' } } }, V('runs', ['a'])]), 'E_REF');
  function bad2(p, c) { assert.equal(code(() => validatePlan(p)), c); }
});

test('exit code v1 per gli errori nuovi (runPlan)', async () => {
  const root = mk({});
  const ex = async (p) => (await runPlan(JSON.stringify(p), { root, logDir: path.join(root, 'log') })).exitCode;
  assert.equal(await ex(plan([V('a', [])])), 2);
  assert.equal(await ex(plan([V('a', [1]), O('b', 'concat', ['a', 'zzz'])])), 2);
});

test('determinismo: stesso hash e --expect', async () => {
  const root = mk({});
  const p = plan([V('a', [1, 2]), V('b', [{ k: 'v' }]), O('c', 'concat', ['a', 'b'])]);
  const opts = { root, logDir: path.join(root, 'log') };
  const r1 = await runPlan(JSON.stringify(p), opts), r2 = await runPlan(JSON.stringify(p), opts);
  assert.equal(r1.exitCode, 0);
  assert.equal(r1.outputHash, r2.outputHash);
  assert.equal((await runPlan(JSON.stringify(p), { ...opts, expect: r1.outputHash })).exitCode, 0);
  assert.equal((await runPlan(JSON.stringify(p), { ...opts, expect: '0'.repeat(64) })).exitCode, 6);
});

// Hash calcolati sul runner v1 PRIMA della modifica, su una fixture fissa.
const FIXTURE = {
  'docs/A.md': '# A\nx', 'docs/B.md': '# B\ny', 'src/p.cjs': 'maxReads 1\nmaxReads 2\n', 'src/q.cjs': 'maxReads 3\n',
  'c.md': 'c',
  'run.json': JSON.stringify({ version: 1, runId: 'r1', stages: [{ id: 's1', contract: 'c.md', inputs: [], outputs: ['o.txt'], dependsOn: [], verify: { command: 'node', args: ['-v'] } }] }),
};
const V1 = {
  A: {
    hash: '9c6a23e060250545abca71d50a8df88d044fe1ac9f1877bc24879bf777c99d9d',
    plan: { version: 1, steps: [{ id: 'files', tool: 'glob', args: { pattern: 'docs/*.md' } }, { id: 'heads', tool: 'readFile', each: 'files', as: 'f', args: { path: { ref: 'f' }, startLine: 1, endLine: 1 } }, { id: 'titles', op: 'pick', from: 'heads', fields: ['path', 'text'] }, { id: 'sorted', op: 'sort', from: 'titles', by: [{ field: 'path' }] }], output: 'sorted' },
  },
  B: {
    hash: '0ad49a7795541db99168d87f64eaf063ae3a813bbc307bf2ef47b4f2dad22989',
    plan: { version: 1, steps: [{ id: 'hits', tool: 'grep', args: { pattern: 'maxReads', glob: 'src/**/*.cjs' } }, { id: 'perFile', op: 'group', from: 'hits', by: 'path', aggregates: { n: { fn: 'count' } } }, { id: 'ranked', op: 'sort', from: 'perFile', by: [{ field: 'n', order: 'desc' }, { field: 'key' }] }, { id: 'top', op: 'take', from: 'ranked', n: 10 }], output: 'top' },
  },
  C: {
    hash: '7883ca4a7c376cb64b1817decfe6336a3024d0f34295bf323707ef4aea8f5c24',
    plan: { version: 1, steps: [{ id: 'st', tool: 'icmStatus', args: { run: 'run.json' } }, { id: 'stages', op: 'pick', from: 'st', fields: ['next', 'stages'] }], output: 'stages' },
  },
};
test('retrocompatibilita: i piani v1 mantengono l hash di output', async () => {
  const root = mk(FIXTURE);
  for (const [name, { hash, plan: p }] of Object.entries(V1)) {
    assert.equal(executePlan(p, { root }).outputHash, hash, `piano ${name}`);
    assert.equal((await runPlan(JSON.stringify(p), { root, logDir: path.join(root, 'log'), expect: hash })).exitCode, 0, `cli ${name}`);
  }
  assert.equal(hashOf(canonical(V1.A.plan)).length, 64);
});

test('concat: riferimento senza valore e tetto MAX_LIST', () => {
  assert.equal(code(() => executePlan(plan([V('a', [1]), O('c', 'concat', ['a.5'])]), { root: REPO })), 'E_TOOL');
  const big = Array.from({ length: 200 }, (_, i) => i);
  const r = executePlan(plan([V('a', big), O('c', 'concat', ['a', 'a', 'a', 'a', 'a', 'a'])], { limits: { maxOutputBytes: 65536 } }), { root: REPO });
  assert.equal(r.value.length, 1000);
});
