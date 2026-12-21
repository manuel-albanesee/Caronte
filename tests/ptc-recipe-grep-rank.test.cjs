'use strict';
// Ricetta grep_rank (P1.1, fase 04): validazione, parita con il piano v1 equivalente, conteggio esatto o E_INCOMPLETE.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { runPlan, canonical, EXIT } = require('../tools/ptc-local/ptc-local.cjs');
const { compileRecipe } = require('../tools/ptc-local/compile-recipe.cjs');

function mk(files) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-recipe-')));
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}
const req = (extra) => ({ recipe: 'grep_rank', pattern: 'hit', glob: 'src/**/*.txt', ...(extra || {}) });
const run = (root, r, opts) => runPlan(JSON.stringify(r), { root, ...(opts || {}) });
const data = (r) => JSON.parse(r.stdout).data;
const lines = (n) => 'hit\n'.repeat(n);
const errCode = (r) => JSON.parse(r.stdout).error.code;

test('T04 involucro: data e meta canonici, newline finale, nessun dato volatile', async () => {
  const root = mk({ 'src/a.txt': lines(2), 'src/b.txt': lines(1), 'src/c.txt': 'niente\n' });
  const r = await run(root, req());
  assert.equal(r.exitCode, 0);
  const v = JSON.parse(r.stdout);
  assert.deepEqual(v, { data: [['src/a.txt', 2], ['src/b.txt', 1]], meta: { unit: 'matchingLines', complete: true, filesScanned: 3, excluded: 0, truncated: false } });
  assert.equal(r.stdout, canonical(v) + '\n');
  assert.ok(r.stdout.endsWith('\n') && !r.stdout.endsWith('\n\n'));
  assert.equal((await run(root, req())).outputHash, r.outputHash, 'stabile tra esecuzioni');
});

test('T05 E_SCHEMA: ricetta ignota, chiavi extra, recipe con steps, argomenti mancanti o non validi', async () => {
  const root = mk({ 'src/a.txt': lines(1) });
  const bad = [
    { recipe: 'altra', pattern: 'x', glob: '*' }, req({ path: 'src' }), req({ steps: [] }), req({ extra: 1 }),
    { recipe: 'grep_rank', glob: '*' }, { recipe: 'grep_rank', pattern: 'x' }, req({ pattern: '' }), req({ glob: '' }),
    req({ pattern: 5 }), req({ pattern: 'x'.repeat(201) }), req({ glob: 'x'.repeat(201) }),
    req({ limit: 0 }), req({ limit: 101 }), req({ limit: '10' }), req({ limit: 1.5 }), req({ limit: null }),
  ];
  for (const b of bad) {
    const r = await run(root, b);
    assert.equal(r.exitCode, EXIT.E_SCHEMA, JSON.stringify(b));
    assert.equal(errCode(r), 'E_SCHEMA');
  }
  assert.equal(compileRecipe(null).ok, false);
});

test('T05 limit 1 e 100 ammessi, default 10', async () => {
  const files = {};
  for (let i = 0; i < 12; i += 1) files[`src/f${String(i).padStart(2, '0')}.txt`] = lines(1);
  const root = mk(files);
  assert.equal(data(await run(root, req({ limit: 1 }))).length, 1);
  assert.equal(data(await run(root, req({ limit: 100 }))).length, 12);
  assert.equal(data(await run(root, req())).length, 10);
});

test('T05 pattern e glob di un carattere ammessi; lunghezza 200 ammessa, 201 rifiutata; richieste non oggetto', async () => {
  assert.equal(compileRecipe({ recipe: 'grep_rank', pattern: 'a', glob: '*' }).ok, true);
  assert.equal(compileRecipe({ recipe: 'grep_rank', pattern: '', glob: '*' }).ok, false);
  assert.equal(compileRecipe({ recipe: 'grep_rank', pattern: 'a', glob: '' }).ok, false);
  assert.equal(compileRecipe({ recipe: 'grep_rank', pattern: 'a'.repeat(200), glob: 'b'.repeat(200) }).ok, true);
  assert.equal(compileRecipe({ recipe: 'grep_rank', pattern: 'a'.repeat(201), glob: '*' }).ok, false);
  assert.equal(compileRecipe({ recipe: 'grep_rank', pattern: 'a', glob: 'b'.repeat(201) }).ok, false);
  for (const v of [null, [], 7, 'x']) {
    assert.deepEqual(compileRecipe(v), { ok: false, message: 'richiesta ricetta non valida' });
  }
  const root = mk({ 'src/a.txt': lines(1) });
  for (const v of ['null', '[]', '7']) assert.equal((await runPlan(v, { root })).exitCode, EXIT.E_SCHEMA);
});

test('T10 binario insieme a file validi: E_INCOMPLETE e nessun data', async () => {
  const root = mk({ 'src/a.txt': lines(3), 'src/b.txt': 'hit\0\n' });
  const r = await run(root, req());
  assert.equal(r.exitCode, EXIT.E_INCOMPLETE);
  assert.equal(JSON.parse(r.stdout).data, undefined);
});

test('T06 nessun I/O prima della validazione: root inesistente con ricetta invalida da E_SCHEMA', async () => {
  const ghost = path.join(os.tmpdir(), 'ptc-recipe-inesistente-' + process.pid);
  const r = await run(ghost, req({ limit: 0 }));
  assert.equal(r.exitCode, EXIT.E_SCHEMA);
  assert.equal(fs.existsSync(ghost), false);
});

test('T07 zero match, un match, termine ripetuto sulla stessa riga conta una riga', async () => {
  const root = mk({ 'src/a.txt': 'hit hit hit\nhit\n', 'src/b.txt': 'nulla\n' });
  assert.deepEqual(data(await run(root, req())), [['src/a.txt', 2]]);
  assert.deepEqual(data(await run(root, req({ pattern: 'zzz' }))), []);
});

test('T08 ordine: conteggio decrescente poi percorso crescente, top-K su tutto l\'insieme', async () => {
  const root = mk({ 'src/c.txt': lines(1), 'src/b.txt': lines(1), 'src/a.txt': lines(1), 'src/z.txt': lines(3) });
  assert.deepEqual(data(await run(root, req({ limit: 2 }))), [['src/z.txt', 3], ['src/a.txt', 1]]);
  assert.deepEqual(data(await run(root, req({ limit: 4 }))).map((e) => e[0]), ['src/z.txt', 'src/a.txt', 'src/b.txt', 'src/c.txt']);
});

test('T09 parita con il piano v1 a 999 e 1000 match; 1001 e 1843 esatti dove v1 da E_INCOMPLETE (miglioramento voluto)', async () => {
  for (const n of [999, 1000]) {
    const root = mk({ 'src/a.txt': lines(n) });
    const ref = await runPlan(JSON.stringify(compileRecipe(req()).plan), { root });
    assert.equal(ref.exitCode, 0, `v1 completo a ${n}`);
    assert.deepEqual(data(await run(root, req())), JSON.parse(ref.stdout).map((e) => [e.key, e.n]));
  }
  for (const n of [1001, 1843]) {
    const root = mk({ 'src/a.txt': lines(n), 'src/b.txt': lines(1) });
    const ref = await runPlan(JSON.stringify(compileRecipe(req()).plan), { root });
    assert.equal(ref.exitCode, EXIT.E_INCOMPLETE);
    assert.deepEqual(data(await run(root, req())), [['src/a.txt', n], ['src/b.txt', 1]]);
  }
});

test('T09 ultimo file oltre il taglio con piu match', async () => {
  const files = {};
  for (let i = 0; i < 9; i += 1) files[`src/a${i}.txt`] = lines(100);
  files['src/zz.txt'] = lines(150);
  const root = mk(files);
  assert.deepEqual(data(await run(root, req({ limit: 1 }))), [['src/zz.txt', 150]]);
});

test('T10 dimensioni: 262144 contato, 262145 E_INCOMPLETE; NUL E_INCOMPLETE; file vuoto escluso dal conteggio', async () => {
  const ok = mk({ 'src/a.txt': lines(65536) });
  assert.deepEqual(data(await run(ok, req())), [['src/a.txt', 65536]]);
  const big = mk({ 'src/a.txt': lines(65536) + 'x', 'src/b.txt': lines(1) });
  const rb = await run(big, req());
  assert.equal(rb.exitCode, EXIT.E_INCOMPLETE);
  assert.match(JSON.parse(rb.stdout).error.message, /file_too_large=1/);
  const nul = mk({ 'src/a.txt': 'hit\0\n' });
  const rn = await run(nul, req());
  assert.equal(rn.exitCode, EXIT.E_INCOMPLETE);
  assert.match(JSON.parse(rn.stdout).error.message, /binary=1/);
  assert.ok(!rn.stdout.includes(nul) && !rn.stdout.includes('src/a.txt'));
  const empty = mk({ 'src/a.txt': '', 'src/b.txt': lines(1) });
  const re = JSON.parse((await run(empty, req())).stdout);
  assert.deepEqual(re.data, [['src/b.txt', 1]]);
  assert.equal(re.meta.filesScanned, 2);
});

test('T11 termine oltre il carattere 500 della riga: contato', async () => {
  const root = mk({ 'src/a.txt': 'x'.repeat(600) + 'needle\n' });
  const r = await run(root, req({ pattern: 'needle' }));
  assert.equal(r.exitCode, 0);
  assert.deepEqual(data(r), [['src/a.txt', 1]]);
});

test('expect: hash giusto passa, sbagliato da E_EXPECT', async () => {
  const root = mk({ 'src/a.txt': lines(2) });
  const first = await run(root, req());
  assert.equal((await run(root, req(), { expect: first.outputHash })).exitCode, 0);
  const bad = await run(root, req(), { expect: 'sha256:00' });
  assert.equal(bad.exitCode, EXIT.E_EXPECT);
  assert.equal(errCode(bad), 'E_EXPECT');
});

test('validate-only: ricetta valida senza esecuzione; esecuzione con worker uguale a inline', async () => {
  const root = mk({ 'src/a.txt': lines(2) });
  const v = await run(root, req(), { validateOnly: true });
  assert.equal(v.stdout, '{"valid":true}\n');
  const inline = await run(root, req());
  const worker = await run(root, req(), { useWorker: true });
  assert.equal(worker.stdout, inline.stdout);
});

test('telemetria: recipeId grep_rank per la ricetta, plan per il piano v1', async () => {
  const root = mk({ 'src/a.txt': lines(1) });
  const logDir = path.join(root, 'log');
  await run(root, req(), { logDir });
  await runPlan(JSON.stringify(compileRecipe(req()).plan), { root, logDir });
  const ev = fs.readFileSync(path.join(logDir, 'attempts.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(ev[0].recipeId, 'grep_rank');
  assert.equal(ev[0].revision, 1);
  assert.equal(ev[0].status, 'ok');
  assert.equal(ev[1].recipeId, 'plan');
});
