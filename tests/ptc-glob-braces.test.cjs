'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { runPlan, executePlan, MAX_BRACE_ALTERNATIVES } = require(path.join(__dirname, '..', 'tools', 'ptc-local', 'ptc-local.cjs'));

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-brace-'));
  fs.mkdirSync(path.join(root, 'a'));
  fs.mkdirSync(path.join(root, 'b'));
  for (const f of ['a/x.cjs', 'a/y.cjs', 'a/z.cjs', 'b/w.cjs']) fs.writeFileSync(path.join(root, f), 'k\n');
  for (let i = 0; i < 70; i += 1) fs.writeFileSync(path.join(root, `n${i}.txt`), 'k\n');
  return root;
}
const globPlan = (pattern) => JSON.stringify({ version: 1, steps: [{ id: 'g', tool: 'glob', args: { pattern } }], output: 'g' });
const planOf = (pattern) => JSON.parse(globPlan(pattern));
async function matches(root, pattern) {
  return executePlan(planOf(pattern), { root: fs.realpathSync(root) }).value.matches;
}
async function errorOf(root, pattern) {
  try { executePlan(planOf(pattern), { root: fs.realpathSync(root) }); } catch (e) { return e.code; }
  return assert.fail('nessun errore: ' + pattern);
}

test('espansione semplice e ordine', async () => {
  const root = fixture();
  try {
    assert.deepEqual(await matches(root, 'a/{y,x}.cjs'), ['a/x.cjs', 'a/y.cjs']);
    assert.deepEqual(await matches(root, '{a,b}/*.cjs'), ['a/x.cjs', 'a/y.cjs', 'a/z.cjs', 'b/w.cjs']);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('graffe annidate e alternativa vuota', async () => {
  const root = fixture();
  try {
    assert.deepEqual(await matches(root, 'a/{x,{y,z}}.cjs'), ['a/x.cjs', 'a/y.cjs', 'a/z.cjs']);
    assert.deepEqual(await matches(root, 'a/x{,y}.cjs'), ['a/x.cjs']);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('errori: non chiusa, } orfana, vuota, senza virgola', async () => {
  const root = fixture();
  try {
    for (const p of ['a/{x,y.cjs', 'a/x}.cjs', '}a{x,y}', 'a/{}.cjs', 'a/{x}.cjs', 'a/{x,{y}}.cjs']) {
      assert.equal(await errorOf(root, p), 'E_TOOL', p);
    }
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

function failure(root, pattern) {
  try { executePlan(planOf(pattern), { root: fs.realpathSync(root) }); } catch (e) { return `${e.code}: ${e.message}`; }
  return assert.fail('nessun errore: ' + pattern);
}

test('messaggi specifici per gruppo vuoto e senza virgola', () => {
  const root = fixture();
  try {
    assert.match(failure(root, 'a/{}.cjs'), /^E_TOOL: .*vuoto/);
    assert.match(failure(root, 'a/{x}.cjs'), /^E_TOOL: .*senza virgola/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('pattern vuoto o oltre 200 caratteri: errore; esattamente 200: accettato', async () => {
  const root = fixture();
  try {
    assert.match(failure(root, ''), /^E_TOOL: .*pattern glob non valido/);
    assert.match(failure(root, 'a'.repeat(201)), /^E_TOOL: .*pattern glob non valido/);
    assert.deepEqual(await matches(root, 'a'.repeat(200)), []);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('limite: 64 alternative ammesse, 65 errore', async () => {
  const root = fixture();
  try {
    assert.equal(MAX_BRACE_ALTERNATIVES, 64);
    const group = (items) => '{' + items.join(',') + '}';
    const digits = (n) => Array.from({ length: n }, (_, i) => String(i));
    for (const a of digits(8)) for (const b of digits(8)) fs.writeFileSync(path.join(root, `f${a}${b}.txt`), 'k\n');
    const ok = 'f' + group(digits(8)) + group(digits(8)) + '.txt';
    assert.ok(ok.length < 200);
    assert.equal((await matches(root, ok)).length, 64);
    const messageOf = (pattern) => {
      try { executePlan(planOf(pattern), { root: fs.realpathSync(root) }); } catch (e) { return `${e.code}: ${e.message}`; }
      return assert.fail('nessun errore: ' + pattern);
    };
    const product = group(['a', 'b', 'c', 'd', 'e']) + group(digits(13));
    const single = group([...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-~']);
    assert.equal(single.length < 200 && product.length < 200, true);
    for (const p of [product, single]) assert.match(messageOf(p), /^E_TOOL: .*alternative/, p);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('ricetta grep_count con graffe legge i file', async () => {
  const root = fixture();
  try {
    const res = await runPlan(JSON.stringify({ recipe: 'grep_count', pattern: 'k', glob: 'a/{x,y}.cjs' }), { root });
    assert.equal(res.exitCode, 0);
    assert.doesNotMatch(res.stdout, /"filesScanned":0/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
