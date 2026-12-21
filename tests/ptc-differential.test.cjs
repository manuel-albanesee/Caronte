'use strict';
// Fase 12: test differenziale grep_rank (ricetta) contro piano v1 equivalente e oracolo JS puro.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { runPlan } = require('../tools/ptc-local/ptc-local.cjs');
const { compileRecipe } = require('../tools/ptc-local/compile-recipe.cjs');

const BASE_SEED = 20260512;
const CASES = 100;
const TERM = 'hit';
const WORDS = ['alpha', 'beta', 'gamma', 'delta', 'omega'];
const DIRS = ['src', 'src/sub', 'src/deep/er'];

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (rnd, list) => list[Math.floor(rnd() * list.length)];
const between = (rnd, lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));

function genLine(rnd) {
  const w = pick(rnd, WORDS);
  const kind = between(rnd, 0, 3);
  if (kind === 0) return w + ' ' + pick(rnd, WORDS);
  if (kind === 1) return TERM;
  if (kind === 2) return w + ' ' + TERM + ' ' + TERM;
  return TERM + ' ' + w;
}
function genFile(rnd, index) {
  const n = between(rnd, 0, 30);
  const lines = [];
  for (let i = 0; i < n; i += 1) lines.push(genLine(rnd));
  const dir = pick(rnd, DIRS);
  return { name: `${dir}/f${String(index).padStart(2, '0')}.txt`, lines };
}
function genCorpus(seed) {
  const rnd = mulberry32(seed);
  const files = [];
  const count = between(rnd, 2, 8);
  for (let i = 0; i < count; i += 1) files.push(genFile(rnd, i));
  return { limit: pick(rnd, [1, 3, 100]), files };
}

// Oracolo puro sugli array di righe: righe corrispondenti per file, ordine per conteggio desc e percorso asc.
function oracle(corpus) {
  const rows = [];
  for (const f of corpus.files) {
    const n = f.lines.filter((l) => l.includes(TERM)).length;
    if (n > 0) rows.push([f.name, n]);
  }
  rows.sort((x, y) => (y[1] - x[1]) || (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
  return rows.slice(0, corpus.limit);
}

function materialize(files, extra) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-diff-')));
  for (const f of files.concat(extra || [])) {
    const full = path.join(dir, f.name);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, f.lines.length ? f.lines.join('\n') + '\n' : '');
  }
  return dir;
}
const request = (limit) => ({ recipe: 'grep_rank', pattern: TERM, glob: 'src/**/*.txt', limit });

async function observe(corpus, opts) {
  const o = opts || {};
  const files = o.reverse ? corpus.files.slice().reverse() : corpus.files;
  const root = materialize(files, o.extra);
  try {
    const rec = await runPlan(JSON.stringify(request(corpus.limit)), { root });
    const v1 = await runPlan(JSON.stringify(compileRecipe(request(100)).plan), { root });
    return { rec, v1 };
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}
const recipeData = (r) => JSON.parse(r.stdout).data;
const v1Data = (r) => JSON.parse(r.stdout).map((e) => [e.key, e.n]);

// Comparatore: ritorna true se i dati coincidono esattamente con l'oracolo.
function matches(actual, expected) {
  return JSON.stringify(actual) === JSON.stringify(expected);
}

function withDuplicate(corpus) {
  const idx = corpus.files.findIndex((f) => f.lines.some((l) => l.includes(TERM)));
  if (idx < 0) return null;
  const files = corpus.files.map((f, i) => {
    if (i !== idx) return f;
    const line = f.lines.find((l) => l.includes(TERM));
    return { name: f.name, lines: f.lines.concat([line]) };
  });
  return { limit: corpus.limit, files, dupIndex: idx };
}

for (let i = 0; i < CASES; i += 1) {
  const seed = BASE_SEED + i;
  test(`differenziale seed=${seed}: ricetta, piano v1 e oracolo coincidono; invarianti`, async () => {
    const corpus = genCorpus(seed);
    const exp = oracle(corpus);
    const base = await observe(corpus);
    assert.strictEqual(base.rec.exitCode, 0, `seed=${seed} ricetta exit`);
    assert.strictEqual(JSON.parse(base.rec.stdout).meta.complete, true, `seed=${seed} meta.complete`);
    assert.deepStrictEqual(recipeData(base.rec), exp, `seed=${seed} ricetta vs oracolo`);
    const full = oracle({ ...corpus, limit: 100 });
    assert.deepStrictEqual(v1Data(base.v1), full, `seed=${seed} piano v1 vs oracolo`);

    const rev = await observe(corpus, { reverse: true });
    assert.strictEqual(rev.rec.stdout, base.rec.stdout, `seed=${seed} ordine inverso`);

    const extra = [{ name: 'docs/note.md', lines: [TERM, TERM] }, { name: 'src/skip.md', lines: [TERM] }, { name: 'other/z.txt', lines: [TERM] }];
    const noisy = await observe(corpus, { extra });
    assert.deepStrictEqual(recipeData(noisy.rec), exp, `seed=${seed} file irrilevanti`);

    await checkDuplicate(corpus, base, seed);
  });
}

const countOf = (res, name) => (v1Data(res).find((e) => e[0] === name) || [name, 0])[1];
async function checkDuplicate(corpus, base, seed) {
  const dup = withDuplicate(corpus);
  if (!dup) return;
  const after = await observe(dup);
  assert.deepStrictEqual(recipeData(after.rec), oracle(dup), `seed=${seed} riga duplicata vs oracolo`);
  const name = dup.files[dup.dupIndex].name;
  assert.strictEqual(countOf(after.v1, name), countOf(base.v1, name) + 1, `seed=${seed} conteggio +1`);
}

test(`sensibilita: il comparatore rileva un oracolo alterato (seed base=${BASE_SEED})`, async () => {
  let checked = 0;
  for (let i = 0; i < CASES && checked < 5; i += 1) {
    const seed = BASE_SEED + i;
    const corpus = genCorpus(seed);
    const exp = oracle({ ...corpus, limit: 100 });
    if (exp.length < 2) continue;
    const { rec } = await observe({ ...corpus, limit: 100 });
    const actual = recipeData(rec);
    assert.strictEqual(matches(actual, exp), true, `seed=${seed} controllo di base`);
    const bumped = exp.map((e, k) => (k === 0 ? [e[0], e[1] + 1] : e));
    assert.strictEqual(matches(actual, bumped), false, `seed=${seed} conteggio +1 non rilevato`);
    const swapped = exp.slice();
    const k = swapped.findIndex((e, j) => j > 0 && e[1] === swapped[j - 1][1]);
    if (k > 0) {
      [swapped[k - 1], swapped[k]] = [swapped[k], swapped[k - 1]];
      assert.strictEqual(matches(actual, swapped), false, `seed=${seed} scambio a pari conteggio non rilevato`);
    }
    checked += 1;
  }
  assert.strictEqual(checked, 5, `seed base=${BASE_SEED}: corpus sufficienti`);
});

test(`sensibilita: due file con pari conteggio scambiati (seed fisso=${BASE_SEED})`, () => {
  const corpus = { limit: 100, files: [{ name: 'src/a.txt', lines: [TERM] }, { name: 'src/b.txt', lines: [TERM] }] };
  const exp = oracle(corpus);
  assert.deepStrictEqual(exp, [['src/a.txt', 1], ['src/b.txt', 1]]);
  assert.strictEqual(matches(exp, [['src/b.txt', 1], ['src/a.txt', 1]]), false);
});
