'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const scen = require('../tools/ptc-bench/scenarios-v3.cjs');
const met = require('../tools/ptc-bench/metrics-v3.cjs');
const bench = require('../tools/ptc-bench/ptc-bench.cjs');

const O = (id, spec) => scen.SCENARIOS[id].oracle(spec);

// valore errato: +1 sul primo numero, altrimenti suffisso sulla prima stringa
function tweak(v) {
  const c = JSON.parse(JSON.stringify(v));
  const walk = (node) => {
    for (const k of Object.keys(node)) {
      if (typeof node[k] === 'number') { node[k] += 1; return true; }
      if (typeof node[k] === 'string') { node[k] += 'x'; return true; }
      if (node[k] && typeof node[k] === 'object' && walk(node[k])) return true;
    }
    return false;
  };
  if (Array.isArray(c) && c.length === 0) return ['x'];
  walk(c);
  return c;
}

const MUT = { kind: 'changed', key: 'k1', from: 10, to: 12 };
const KNOWN = {
  B01: [{ files: [{ path: 'a.md', lines: ['T', 'x'] }, { path: 'b.md', lines: ['', 'y'] }] },
    [{ path: 'a.md', first: 'T' }, { path: 'b.md', first: '' }]],
  B02: [{ files: [{ path: 'a', todos: [0, 2, 1] }] }, [{ path: 'a', righe: 2, occorrenze: 3 }]],
  B03: [{ docs: [{ path: 'p', doc: { name: 'n', status: null } }, { path: 'q', doc: { version: '1.0.0', status: 'ok' } }] },
    [{ path: 'p', version: { state: 'assente' }, status: { state: 'null' } },
      { path: 'q', version: { state: 'valore', value: '1.0.0' }, status: { state: 'valore', value: 'ok' } }]],
  B04: [{ files: [
    { path: 'f1', rows: [{ code: 'E100' }, { code: 'E100' }, { code: 'W100' }] },
    { path: 'f2', rows: [{ code: 'E100' }] }, { path: 'f3', rows: [{ code: 'E200' }] }, { path: 'f4', rows: [{ code: 'E200' }] },
    { path: 'f5', rows: [{ code: 'E200' }] }, { path: 'f6', rows: [{ code: 'E200' }] }] },
  { total: 8, totals: { E100: 3, E200: 4, W100: 1 }, top5: [{ path: 'f1', count: 3 }, { path: 'f2', count: 1 }, { path: 'f3', count: 1 }, { path: 'f4', count: 1 }, { path: 'f5', count: 1 }] }],
  B05: [{ modules: [{ name: 'm00', requires: ['m01'], dynamic: true, missing: [] }, { name: 'm01', requires: ['m00'], dynamic: false, missing: ['x'] }], cycle: ['m00', 'm01'] },
    { edges: ['m00>m01', 'm01>m00'], cycle: ['m00', 'm01'], dynamic: ['m00'], unresolved: ['m01>x'] }],
  B06: [{ pairs: [{ left: {}, right: {}, mutation: MUT }] }, [{ pair: 0, diffs: [MUT] }]],
  B07: [{ runs: [{ name: 'a', stages: null }, { name: 'b', stages: [{ id: 's1', status: 'done' }] }, { name: 'c', stages: [{ id: 's1', status: 'pending' }] }] },
    [{ name: 'a', state: 'missing' }, { name: 'b', state: 'valid' }, { name: 'c', state: 'incomplete' }]],
  B08: [{ events: [{ id: 'e1', severity: 4, durationMs: 1001 }, { id: 'e2', severity: 4, durationMs: 1000 }, { id: 'e3', severity: 3, durationMs: 2000 }, { id: 'e0', severity: 5, durationMs: 1500 }] }, ['e0', 'e1']],
  B09: [{ rows: [{ id: 'r1', value: 10 }, { id: 'r2', value: 60 }, { id: 'r3', value: 60 }], threshold: 50 },
    { turnCount: 3, turns: [{ turn: 1, answer: 130 }, { turn: 2, answer: ['r2', 'r3', 'r1'] }, { turn: 3, answer: ['r2', 'r3'] }] }],
  B10: [{ agents: [{ name: 'z', authorized: true }, { name: 'a', authorized: true }, { name: 'x', authorized: false }] },
    { authorized: ['a', 'z'], excluded: ['x'], isolation: { excludedInvocations: 0, authorizedInvocations: 2 } }],
  B11: [{ count: 999, tooMany: false, counts: { md: 333, json: 333, txt: 333 } }, { count: 999, counts: { md: 333, json: 333, txt: 333 } }],
  B12: [{ snapshot: { sha: 's', items: [{ type: 'skill', name: 'a' }, { type: 'skill', name: 'a' }, { type: 'skill', name: 'a' }, { type: 'agent', name: 'b' }] } },
    { sha: 's', byType: { skill: 3, agent: 1 }, duplicates: { skill: ['a'] } }],
};

for (const id of Object.keys(KNOWN)) {
  test(`${id}: caso noto scritto a mano e sensibilita +1`, () => {
    const [spec, expected] = KNOWN[id];
    assert.deepStrictEqual(O(id, spec), expected);
    assert.notDeepStrictEqual(O(id, spec), tweak(expected));
  });
}

test('B11: oltre il limite atteso errore esplicito', () => {
  assert.deepStrictEqual(O('B11', { count: 20001, tooMany: true }), { error: 'E_TOO_MANY_FILES', limit: 20000, count: 20001 });
});

test('generatori: deterministici per seed, diversi per seed diverso, taglie dichiarate', () => {
  for (const id of scen.SCENARIO_IDS) {
    const sc = scen.SCENARIOS[id];
    const size = sc.sizes[0];
    assert.deepStrictEqual(sc.generate(7, size), sc.generate(7, size));
  }
  const b = scen.SCENARIOS.B01;
  assert.deepStrictEqual(b.sizes, [1, 5, 10, 20, 50]);
  assert.notDeepStrictEqual(b.generate(1, 10).files, b.generate(2, 10).files);
  assert.strictEqual(b.generate(1, 20).files.length, 20);
});

test('generatori: struttura dichiarata dai requisiti', () => {
  const b03 = scen.SCENARIOS.B03.generate(5);
  assert.strictEqual(b03.files.length, 30);
  assert.strictEqual(b03.spec.docs.filter((d) => !('version' in d.doc)).length, 3);
  assert.strictEqual(b03.spec.docs.filter((d) => d.doc.status === null).length, 2);
  const b04 = scen.SCENARIOS.B04.generate(5);
  assert.strictEqual(b04.files.length, 50);
  assert.ok(O('B04', b04.spec).total > 1000);
  const b08 = scen.SCENARIOS.B08.generate(5);
  assert.strictEqual(b08.spec.events.filter((e) => [3, 4, 5].includes(e.severity) && [999, 1000, 1001].includes(e.durationMs)).length >= 9, true);
  const b10 = scen.SCENARIOS.B10.generate(5);
  assert.strictEqual(O('B10', b10.spec).authorized.length, 3);
  const b05 = scen.SCENARIOS.B05.generate(5);
  assert.strictEqual(b05.files.length, 20);
  assert.strictEqual(O('B05', b05.spec).cycle.length, 3);
  assert.strictEqual(scen.SCENARIOS.B06.generate(5).files.length, 20);
  assert.strictEqual(scen.SCENARIOS.B07.generate(5).spec.runs.length, 12);
  assert.strictEqual(scen.SCENARIOS.B12.generate(5).spec.snapshot.sha, scen.SNAPSHOT_SHA);
});

test('B11: 999/1000/1001 in memoria, oltre 20000 pigro e senza materializzare', () => {
  for (const n of [999, 1000, 1001]) {
    const g = scen.SCENARIOS.B11.generate(1, n);
    assert.strictEqual(g.files.length, n);
    assert.strictEqual(g.spec.counts.md + g.spec.counts.json + g.spec.counts.txt, n);
  }
  const over = scen.SCENARIOS.B11.generate(1, scen.B11_OVER);
  assert.strictEqual(Array.isArray(over.files), false);
  const it = over.files[Symbol.iterator]();
  assert.deepStrictEqual(it.next().value, { path: 'f-00000.md', content: 'x' });
  assert.deepStrictEqual(O('B11', over.spec), { error: 'E_TOO_MANY_FILES', limit: 20000, count: 20001 });
});

// ---------- piano ----------
test('varianti A-E congelate', () => {
  assert.deepStrictEqual([...scen.VARIANTS], ['A', 'B', 'C', 'D', 'E']);
  assert.strictEqual(Object.isFrozen(scen.VARIANTS), true);
  assert.deepStrictEqual(Object.keys(scen.VARIANT_CONFIG), ['A', 'B', 'C', 'D', 'E']);
});

test('planRuns: conteggi esatti dei preset', () => {
  assert.strictEqual(scen.presetPlan('pilot', 1).length, 72);
  assert.strictEqual(scen.presetPlan('confirm', 1).length, 1200);
  assert.strictEqual(scen.presetPlan('offline', 1).length, 120);
});

test('planRuns: determinismo, seed diverso, ogni variante una volta per blocco, B09 tre turni', () => {
  const p1 = scen.presetPlan('confirm', 20260512);
  assert.deepStrictEqual(p1, scen.presetPlan('confirm', 20260512));
  assert.notDeepStrictEqual(p1, scen.presetPlan('confirm', 99));
  const blocks = {};
  for (const r of p1) (blocks[r.block] = blocks[r.block] || []).push(r.variant);
  assert.strictEqual(Object.keys(blocks).length, 240);
  for (const vs of Object.values(blocks)) assert.deepStrictEqual([...vs].sort(), ['A', 'B', 'C', 'D', 'E']);
  const b09 = p1.filter((r) => r.scenario === 'B09');
  assert.strictEqual(b09.length > 0 && b09.every((r) => r.turns === 3), true);
  assert.strictEqual(p1.filter((r) => r.scenario !== 'B09').every((r) => r.turns === 1), true);
  assert.throws(() => scen.planRuns({ scenarios: ['B01'], variants: ['Z'], reps: 1, seed: 1 }), /varianti sconosciute: Z/);
});

// ---------- metriche ----------
const run = (block, variant, exact, costUsd, retries = 0) => ({ block, scenario: 'B01', variant, exact, costUsd, retries });

test('variantStats: accuratezza, costo per successo, retry', () => {
  const s = met.variantStats([run('a', 'A', true, 1), run('b', 'A', true, 1), run('c', 'A', true, 1), run('d', 'A', false, 1, 2)]);
  assert.strictEqual(s.accuracy, 0.75);
  assert.strictEqual(s.cost, 4);
  assert.strictEqual(s.costPerSuccess, 4 / 3);
  assert.strictEqual(s.retryRate, 0.25);
  assert.strictEqual(s.started, 4);
  assert.strictEqual(s.exact, 3);
});

test('denominatori nulli: null con motivo, mai NaN o Infinity', () => {
  const z = met.variantStats([run('a', 'A', false, 1)]);
  assert.strictEqual(z.costPerSuccess, null);
  assert.strictEqual(z.costPerSuccessReason, 'zero-successi');
  const e = met.variantStats([]);
  assert.strictEqual(e.accuracy, null);
  assert.strictEqual(e.accuracyReason, 'zero-richieste');
  assert.strictEqual(e.retryReason, 'zero-richieste');
  const t = met.variantStats([run('a', 'A', true, null)]);
  assert.strictEqual(t.costPerSuccess, null);
  assert.strictEqual(t.costPerSuccessReason, 'tariffa-mancante');
  assert.deepStrictEqual(met.savings(met.variantStats([run('a', 'C', true, 1)]), z), { value: null, reason: 'costo-A-mancante' });
  assert.deepStrictEqual(met.savings(z, met.variantStats([run('a', 'A', true, 1)])), { value: null, reason: 'zero-successi' });
  assert.deepStrictEqual(met.savings({ costPerSuccess: 0.85 }, { costPerSuccess: 1 }), { value: 1 - 0.85, reason: null });
});

function sample(n, costA, costC) {
  const runs = [];
  for (let i = 0; i < n; i++) {
    runs.push(run(`b${i}`, 'A', true, costA + (i % 3) * 0.1), run(`b${i}`, 'C', true, costC + (i % 3) * 0.05));
  }
  return runs;
}

test('report: JSON valido senza NaN o Infinity, null sempre motivato', () => {
  const rep = met.report([...sample(12, 1, 0.5), run('x', 'D', false, 1)], { iterations: 200, seed: 3 });
  const text = JSON.stringify(rep);
  assert.strictEqual(/NaN|Infinity/.test(text), false);
  assert.deepStrictEqual(JSON.parse(text), rep);
  assert.strictEqual(rep.D.costPerSuccess, null);
  assert.strictEqual(rep.D.costPerSuccessReason, 'zero-successi');
  assert.strictEqual(rep.D.savingsReason, 'zero-successi');
  assert.strictEqual(rep.A.ciReason, 'riferimento');
  assert.strictEqual(rep.C.ciReason, null);
  assert.strictEqual(rep.C.savings > 0.3, true);
  assert.deepStrictEqual(met.report([]), {});
});

test('bootstrapCI: stesso seed stesso intervallo, blocchi appaiati, limiti ordinati', () => {
  const runs = sample(20, 1, 0.5);
  const a = met.bootstrapCI(runs, { iterations: 300, seed: 5, variant: 'C' });
  assert.deepStrictEqual(a, met.bootstrapCI(runs, { iterations: 300, seed: 5, variant: 'C' }));
  assert.strictEqual(a.lower <= a.upper, true);
  assert.strictEqual(a.lower > 0, true);
  assert.deepStrictEqual(met.bootstrapCI([], { iterations: 10, seed: 1, variant: 'C' }), { lower: null, upper: null, reason: 'zero-blocchi' });
  assert.deepStrictEqual(met.bootstrapCI(runs, { iterations: 10, seed: 1, variant: 'Q' }), { lower: null, upper: null, reason: 'campioni-nulli' });
});

test('percentile', () => {
  assert.strictEqual(met.percentile([5, 1, 3, 2, 4], 50), 3);
  assert.strictEqual(met.percentile([1, 2, 3, 4, 5], 0), 1);
  assert.strictEqual(met.percentile([1, 2], 50), 1.5);
  assert.strictEqual(met.percentile([], 95), null);
});

const ROW = { started: 20, accuracy: 1, savings: 0.15, ciLower: 0.01, p95Ratio: 1.10 };
test('decide: confini esatti e tabella delle decisioni', () => {
  const D = met.DECISIONS;
  assert.deepStrictEqual(Object.values(D), ['bloccare rilascio', 'correggere e ripetere', 'abilitare in prova la famiglia', 'restare opt-in', 'mantenere il nativo']);
  assert.strictEqual(met.decide(ROW), D.ENABLE);
  assert.strictEqual(met.decide({ ...ROW, savings: 0.1499 }), D.OPT_IN);
  assert.strictEqual(met.decide({ ...ROW, ciLower: 0 }), D.OPT_IN);
  assert.strictEqual(met.decide({ ...ROW, p95Ratio: 1.1001 }), D.OPT_IN);
  assert.strictEqual(met.decide({ ...ROW, started: 9 }), D.OPT_IN);
  assert.strictEqual(met.decide({ ...ROW, started: 10 }), D.ENABLE);
  assert.strictEqual(met.decide({ ...ROW, savings: null }), D.OPT_IN);
  assert.strictEqual(met.decide({ ...ROW, savings: null, savingsReason: 'tariffa-mancante' }), D.OPT_IN);
  assert.strictEqual(met.decide(ROW, { violation: true }), D.BLOCK);
  assert.strictEqual(met.decide({ ...ROW, accuracy: 0.9 }, { accuracyA: 1 }), D.FIX);
  assert.strictEqual(met.decide(ROW, { criticalError: true }), D.FIX);
  assert.strictEqual(met.decide({ ...ROW, savings: -0.1, ciLower: -0.2 }), D.KEEP_NATIVE);
  assert.strictEqual(met.enoughData({ started: 100 }, true), true);
  assert.strictEqual(met.enoughData({ started: 99 }, true), false);
});

test('decisionTable: una decisione per variante diversa da A', () => {
  const t = met.decisionTable(sample(12, 1, 0.5), { iterations: 200, seed: 1 });
  assert.deepStrictEqual(t, { C: met.DECISIONS.ENABLE });
});

// ---------- CLI ----------
function spyRunner(result) {
  const calls = [];
  return { calls, fn: async (row) => { calls.push(row.block); return result; } };
}
const logs = () => { const l = []; return { l, log: (m) => l.push(m) }; };

test('v3 --dry-run: scrive piano e metriche senza modello', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-v3-'));
  try {
    const out = path.join(dir, 'sub', 'dry.json');
    const spy = spyRunner({ exact: true, costUsd: 1, retries: 0 });
    const code = await bench.main(['v3', '--dry-run', '--preset', 'pilot', '--out', out], { env: {}, runRow: spy.fn, log: () => {} });
    assert.strictEqual(code, 0);
    assert.strictEqual(spy.calls.length, 0);
    const j = JSON.parse(fs.readFileSync(out, 'utf8'));
    assert.strictEqual(j.schema, 3);
    assert.strictEqual(j.mode, 'dry-run');
    assert.strictEqual(j.plan, 72);
    assert.strictEqual(j.executions, 72);
    assert.strictEqual(j.seed, 20260512);
    assert.deepStrictEqual(Object.keys(j.metrics).sort(), ['A', 'B', 'C']);
    assert.strictEqual(/NaN|Infinity/.test(JSON.stringify(j)), false);
    const again = path.join(dir, 'again.json');
    await bench.main(['v3', '--dry-run', '--preset', 'pilot', '--out', again], { env: {}, log: () => {} });
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(again, 'utf8')), j);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('v3 --live: rifiutato senza abilitazione o budget, 0 chiamate, exit 2', async () => {
  const cases = [
    { argv: ['v3', '--live'], env: {} },
    { argv: ['v3', '--live'], env: { PTC_BENCH_V3_LIVE: '1' } },
    { argv: ['v3', '--live', '--budget-usd', '5'], env: {} },
    { argv: ['v3', '--live', '--budget-usd', '0'], env: { PTC_BENCH_V3_LIVE: '1' } },
  ];
  for (const c of cases) {
    const spy = spyRunner({ exact: true, costUsd: 1, retries: 0 });
    const lg = logs();
    assert.strictEqual(await bench.main(c.argv, { env: c.env, runRow: spy.fn, log: lg.log }), 2);
    assert.strictEqual(spy.calls.length, 0);
    assert.strictEqual(lg.l.length, 1);
  }
  const lg = logs();
  assert.strictEqual(await bench.main(['v3', '--live', '--budget-usd', '5'], { env: { PTC_BENCH_V3_LIVE: '1' }, log: lg.log }), 2);
  assert.deepStrictEqual(lg.l, ['ptc-bench: runner live non configurato']);
});

test('v3 --live: serie ferma al budget con blocchi completi', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-v3-'));
  try {
    const out = path.join(dir, 'live.json');
    const spy = spyRunner({ exact: true, costUsd: 1, retries: 0 });
    const code = await bench.main(['v3', '--live', '--preset', 'pilot', '--budget-usd', '2', '--out', out],
      { env: { PTC_BENCH_V3_LIVE: '1' }, runRow: spy.fn, log: () => {} });
    assert.strictEqual(code, 0);
    assert.strictEqual(spy.calls.length, 3);
    assert.strictEqual(new Set(spy.calls).size, 1);
    const j = JSON.parse(fs.readFileSync(out, 'utf8'));
    assert.strictEqual(j.mode, 'live');
    assert.strictEqual(j.executions, 3);
    assert.strictEqual(j.spent, 3);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('v3: argomenti non validi sono UsageError (exit 2)', async () => {
  for (const argv of [['v3'], ['v3', '--dry-run', '--live'], ['v3', '--dry-run', '--preset', 'x'], ['v3', '--dry-run', '--zz'], ['v3', '--dry-run', '--seed']]) {
    assert.strictEqual(await bench.main(argv, { env: {}, log: () => {} }), 2);
  }
  assert.deepStrictEqual(bench.parseV3Args(['--dry-run']), { dryRun: true, live: false, preset: 'offline', seed: 20260512, out: null, budget: 0 });
});

test('v3 non altera la cella storica e il sottocomando report', () => {
  assert.strictEqual(typeof bench.parseBenchArgs, 'function');
  assert.strictEqual(typeof bench.buildReport, 'function');
  assert.throws(() => bench.parseBenchArgs(['--dry-run']));
});

// ---------- mutanti: valori esatti congelati ----------
const digest = (x) => scen.hashStr(JSON.stringify(x));

test('PRNG e hash: valori noti', () => {
  assert.strictEqual(scen.hashStr(''), 2166136261);
  assert.strictEqual(scen.hashStr('a'), 3826002220);
  assert.strictEqual(scen.mix(0, 0), 0);
  assert.strictEqual(scen.mix(1, 1), 2654463878);
  assert.strictEqual(scen.mix(2, 0), 1013904226);
  const first = (seed) => { const r = scen.mulberry32(seed); return [r(), r(), r()]; };
  assert.deepStrictEqual(first(1), [0.6270739405881613, 0.002735721180215478, 0.5274470399599522]);
  assert.deepStrictEqual(first(42), [0.6011037519201636, 0.44829055899754167, 0.8524657934904099]);
});

test('PRNG e hash: riferimento indipendente in BigInt', () => {
  const M = 0xFFFFFFFFn;
  const mul = (x, y) => (x * y) & M;
  const refMulberry = (seed) => {
    let a = BigInt(seed) & M;
    return () => {
      a = (a + 0x6D2B79F5n) & M;
      let t = mul(a ^ (a >> 15n), 1n | a);
      t = ((t + mul(t ^ (t >> 7n), 61n | t)) & M) ^ t;
      return Number((t ^ (t >> 14n)) & M) / 4294967296;
    };
  };
  const refFnv = (s) => {
    let h = 2166136261n;
    for (const c of Buffer.from(s, 'latin1')) h = mul(h ^ BigInt(c), 16777619n);
    return Number(h);
  };
  for (const seed of [1, 42, 20260512]) {
    const got = scen.mulberry32(seed);
    const ref = refMulberry(seed);
    const a = []; const b = [];
    for (let i = 0; i < 5; i++) { a.push(got()); b.push(ref()); }
    assert.deepStrictEqual(a, b);
  }
  for (const s of ['', 'a', 'B01/3', 'ptc']) assert.strictEqual(scen.hashStr(s), refFnv(s));
  const mixRef = (x, y) => Number((mul(BigInt(x), 2654435761n) ^ mul(BigInt(y), 40503n)) & M);
  for (const [x, y] of [[0, 0], [1, 1], [2, 0], [7, 9]]) assert.strictEqual(scen.mix(x, y), mixRef(x, y));
});

test('shuffle: confini', () => {
  assert.deepStrictEqual(scen.shuffle(() => 0, []), []);
  assert.deepStrictEqual(scen.shuffle(() => 0, [7]), [7]);
  assert.deepStrictEqual(scen.shuffle(() => 0, [1, 2]), [2, 1]);
  assert.deepStrictEqual(scen.shuffle(() => 0, [1, 2, 3]), [2, 3, 1]);
  assert.deepStrictEqual(scen.shuffle(() => 0.99, [1, 2, 3]), [1, 2, 3]);
});

test('generatori: impronta esatta di file, richiesta, spec e oracolo', () => {
  const cases = [['B01', 3], ['B02', 2], ['B03', 30], ['B04', 50], ['B05', 20], ['B06', 10], ['B07', 12],
    ['B08', 20], ['B09', 8], ['B10', 4], ['B11', 999], ['B11', 1001], ['B11', 20001], ['B12', 10]];
  const got = {};
  for (const [id, size] of cases) {
    const g = scen.SCENARIOS[id].generate(7, size);
    got[`${id}/${size}`] = digest({ f: Array.from(g.files), r: g.request, s: g.spec, o: O(id, g.spec) });
  }
  assert.deepStrictEqual(got, {
    'B01/3': 479884971, 'B02/2': 426081572, 'B03/30': 591067270, 'B04/50': 2251855765, 'B05/20': 3643205113,
    'B06/10': 3452998884, 'B07/12': 70718169, 'B08/20': 2962388796, 'B09/8': 2887029126, 'B10/4': 1666029488,
    'B11/1001': 1413854505, 'B11/20001': 3270755017, 'B11/999': 2495959958, 'B12/10': 3483245320,
  });
});

test('planRuns: impronta pilot e taglia zero', () => {
  assert.strictEqual(digest(scen.presetPlan('pilot', 5)), 1485384819);
  const r = scen.planRuns({ scenarios: ['B01'], variants: ['A'], reps: 1, seed: 1, sizes: { B01: 0 }, states: ['freddo'] });
  assert.deepStrictEqual(r.map((x) => [x.size, x.position, x.turns]), [[0, 0, 1]]);
  const b9 = scen.planRuns({ scenarios: ['B09'], variants: ['A'], reps: 1, seed: 1, states: ['caldo'] });
  assert.deepStrictEqual(b9.map((x) => [x.size, x.position, x.turns]), [[8, 0, 3]]);
});

test('percentile: posizione non intera con base non nulla', () => {
  assert.strictEqual(met.percentile([1, 2, 3, 4], 50), 2.5);
  assert.strictEqual(met.percentile([1, 2, 3, 4], 25), 1.75);
  assert.strictEqual(met.percentile([4, 3, 2, 1], 75), 3.25);
});

test('B04 e B09: pareggi ordinati per path e id ascendente con input inverso', () => {
  const entries = ['f7', 'f6', 'f5', 'f4', 'f3', 'f2', 'f1'].map((p) => ({ path: p, rows: [{ code: 'E100', severity: 'warn' }, { code: 'E200', severity: 'info' }] }));
  assert.deepStrictEqual(O('B04', { files: entries }), {
    total: 14,
    totals: { E100: 7, E200: 7 },
    top5: ['f1', 'f2', 'f3', 'f4', 'f5'].map((p) => ({ path: p, count: 2 })),
  });
  const rows = [{ id: 'r3', value: 50 }, { id: 'r2', value: 51 }, { id: 'r1', value: 51 }, { id: 'r4', value: 50 }];
  assert.deepStrictEqual(O('B09', { rows, threshold: 50 }), {
    turnCount: 3,
    turns: [
      { turn: 1, answer: 202 },
      { turn: 2, answer: ['r1', 'r2', 'r3', 'r4'] },
      { turn: 3, answer: ['r1', 'r2'] },
    ],
  });
});

test('B11: il limite esatto non da errore, limite + 1 si', () => {
  const at = scen.SCENARIOS.B11.generate(7, scen.B11_LIMIT);
  assert.deepStrictEqual(O('B11', at.spec), { count: 20000, counts: { md: 6667, json: 6667, txt: 6666 } });
  const over = scen.SCENARIOS.B11.generate(7, scen.B11_LIMIT + 1);
  assert.deepStrictEqual(O('B11', over.spec), { error: 'E_TOO_MANY_FILES', limit: 20000, count: 20001 });
});

test('SNAPSHOT congelato in profondita e taglia di default', () => {
  assert.strictEqual(Object.isFrozen(scen.SNAPSHOT), true);
  assert.strictEqual(Object.isFrozen(scen.SNAPSHOT.items), true);
  assert.strictEqual(Object.isFrozen(scen.SNAPSHOT.items[0]), true);
  assert.throws(() => { 'use strict'; scen.SNAPSHOT.items[0].name = 'x'; }, TypeError);
  const B = scen.SCENARIOS.B01;
  assert.deepStrictEqual(B.generate(7), B.generate(7, B.sizes[0]));
  assert.notDeepStrictEqual(B.generate(7), B.generate(7, B.sizes[1]));
});

test('B05: su 120 seed solo il ciclo noto, nessun arco interno extra, nessun target inesistente', () => {
  const idx = (n) => Number(n.slice(1));
  for (let seed = 1; seed <= 120; seed++) {
    const { spec } = scen.SCENARIOS.B05.generate(seed);
    const n = spec.modules.length;
    const reach = Array.from({ length: n }, () => Array(n).fill(false));
    for (const m of spec.modules) for (const r of m.requires) {
      assert.strictEqual(idx(r) < n, true);
      reach[idx(m.name)][idx(r)] = true;
    }
    for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (reach[i][k] && reach[k][j]) reach[i][j] = true;
    const onCycle = spec.modules.filter((m) => reach[idx(m.name)][idx(m.name)]).map((m) => m.name);
    assert.deepStrictEqual(onCycle, [...spec.cycle].sort());
    const inside = spec.modules.filter((m) => idx(m.name) >= idx(spec.cycle[0]) && idx(m.name) <= idx(spec.cycle[2]));
    const names = new Set(inside.map((m) => m.name));
    const internal = inside.flatMap((m) => m.requires.filter((r) => names.has(r)).map((r) => `${m.name}>${r}`));
    const [a, b, c] = spec.cycle;
    assert.deepStrictEqual(internal.sort(), [`${a}>${b}`, `${b}>${c}`, `${c}>${a}`].filter((e) => {
      const [x, y] = e.split('>');
      return inside.find((m) => m.name === x).requires.includes(y);
    }).sort());
  }
});

test('B05 seed 1..300: ogni destinazione e un modulo esistente, l\'oracolo non ha archi verso moduli inesistenti', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const { spec } = scen.SCENARIOS.B05.generate(seed);
    const names = new Set(spec.modules.map((m) => m.name));
    assert.strictEqual(names.size, 20);
    for (const m of spec.modules) for (const r of m.requires) assert.strictEqual(names.has(r), true);
    const orc = O('B05', spec);
    for (const e of orc.edges) {
      const [from, to] = e.split('>');
      assert.strictEqual(names.has(from) && names.has(to), true);
    }
    assert.strictEqual(orc.edges.some((e) => e.includes('m20') || e.includes('m21')), false);
  }
});

test('percentile: interpolazione e ordinamento numerico', () => {
  assert.strictEqual(met.percentile([0, 10], 25), 2.5);
  assert.strictEqual(met.percentile([0, 10], 75), 7.5);
  assert.strictEqual(met.percentile([10, 9, 100], 50), 10);
  assert.strictEqual(met.percentile([30, 10, 20], 100), 30);
  assert.strictEqual(met.percentile([7], 95), 7);
});

test('variantStats: valori noti con retry a soglia 1', () => {
  const s = met.variantStats([run('a', 'A', true, 4), run('b', 'A', true, 6), run('c', 'A', false, 0, 1)]);
  assert.strictEqual(s.cost, 10);
  assert.strictEqual(s.costPerSuccess, 5);
  assert.strictEqual(s.accuracy, 2 / 3);
  assert.strictEqual(s.retryRate, 1 / 3);
  const t = met.variantStats([run('a', 'A', true, 1, 0), run('b', 'A', true, 1, 1)]);
  assert.strictEqual(t.retryRate, 0.5);
  assert.strictEqual(met.variantStats([run('a', 'A', true, 1), run('b', 'A', true, 1)]).retryRate, 0);
});

test('savings: valori noti e baseline assente', () => {
  assert.deepStrictEqual(met.savings({ costPerSuccess: 4 }, { costPerSuccess: 5 }), { value: 1 - 4 / 5, reason: null });
  assert.deepStrictEqual(met.savings({ costPerSuccess: 4 }, { costPerSuccess: 0 }), { value: null, reason: 'costo-A-mancante' });
  assert.deepStrictEqual(met.savings({ costPerSuccess: 4 }, { costPerSuccess: null }), { value: null, reason: 'costo-A-mancante' });
});

test('bootstrapCI: blocchi noti e conteggio iterazioni', () => {
  const runs = [run('b1', 'A', true, 1), run('b1', 'C', true, 0.5), run('b2', 'A', true, 1), run('b2', 'C', true, 1)];
  assert.deepStrictEqual(met.bootstrapCI(runs, { iterations: 1000, seed: 9, variant: 'C' }), { lower: 0, upper: 0.5, reason: null });
  const same = [run('b1', 'A', true, 1), run('b1', 'C', true, 0.5), run('b2', 'A', true, 1), run('b2', 'C', true, 0.5)];
  assert.deepStrictEqual(met.bootstrapCI(same, { iterations: 1, seed: 9, variant: 'C' }), { lower: 0.5, upper: 0.5, reason: null });
  assert.deepStrictEqual(met.bootstrapCI(same, { iterations: 0, seed: 9, variant: 'C' }), { lower: null, upper: null, reason: 'campioni-nulli' });
});

test('report: p95Ratio, campi e motivi null esatti', () => {
  const r = met.report([run('a', 'A', true, 2), run('b', 'A', true, 2), run('a', 'C', true, 3), run('b', 'C', true, 3)], { iterations: 50, seed: 2 });
  assert.strictEqual(r.C.p95Ratio, 1.5);
  assert.strictEqual(r.A.p95Ratio, 1);
  assert.strictEqual(r.A.ciReason, 'riferimento');
  assert.strictEqual(r.C.savings, 1 - 3 / 2);
  const z = met.report([run('a', 'A', true, 0), run('a', 'C', true, 1)], { iterations: 5, seed: 2 });
  assert.strictEqual(z.C.p95Ratio, null);
  assert.strictEqual(z.C.savingsReason, 'costo-A-mancante');
  const n = met.report([run('a', 'A', true, 2), run('a', 'C', true, null)], { iterations: 5, seed: 2 });
  assert.strictEqual(n.C.p95Ratio, null);
  const noA = met.report([run('a', 'C', true, 1)], { iterations: 5, seed: 2 });
  assert.strictEqual(noA.C.ciReason, 'riferimento');
  assert.strictEqual(noA.C.savingsReason, 'costo-A-mancante');
  assert.strictEqual(noA.C.p95Ratio, null);
});

test('decide: confini di KEEP_NATIVE, campi null e accuratezza', () => {
  const D = met.DECISIONS;
  assert.strictEqual(met.decide({ ...ROW, savings: 0, ciLower: 0 }), D.KEEP_NATIVE);
  assert.strictEqual(met.decide({ ...ROW, savings: -0.0001, ciLower: 0 }), D.KEEP_NATIVE);
  assert.strictEqual(met.decide({ ...ROW, savings: 0.0001, ciLower: 0 }), D.OPT_IN);
  assert.strictEqual(met.decide({ ...ROW, savings: 0, ciLower: 0.0001 }), D.OPT_IN);
  assert.strictEqual(met.decide({ ...ROW, savings: -0.1, ciLower: null }), D.OPT_IN);
  assert.strictEqual(met.decide({ ...ROW, savings: null, ciLower: -0.1 }), D.OPT_IN);
  assert.strictEqual(met.decide({ ...ROW, p95Ratio: null }), D.OPT_IN);
  assert.strictEqual(met.decide({ ...ROW, accuracy: 1 }, { accuracyA: 1 }), D.ENABLE);
  assert.strictEqual(met.decide({ ...ROW, accuracy: 0.9999 }, { accuracyA: 1 }), D.FIX);
  assert.strictEqual(met.decide({ ...ROW, accuracy: null }, { accuracyA: 1 }), D.ENABLE);
  assert.strictEqual(met.decide({ ...ROW, accuracy: 0 }, { accuracyA: 0 }), D.ENABLE);
  assert.strictEqual(met.enoughData({ started: 10 }), true);
  assert.strictEqual(met.enoughData({ started: 9 }), false);
});
