'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { bootstrapPaired, filterPairs, noisePairs, labelFor, decide } = require('../tools/caronte-bench/verdict.cjs');

const protocol = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '.icm', 'bench-kit', '01_protocollo', 'output', 'bench-kit-001', 'protocol.json'), 'utf8'));
const rule = protocol.decisionRule;
const mean = (xs) => xs.reduce((t, r) => t + r.d, 0) / xs.length;
const rec = (t, d) => ({ task: `T${t}`, d });
const eight = Array.from({ length: 8 }, (_, i) => rec(i + 1, i - 3));
const opts = { iterations: 200, seed: 7 };

test('bootstrapPaired: point, determinismo, forma', () => {
  const a = bootstrapPaired(eight, mean, opts);
  assert.equal(a.point, 0.5);
  assert.deepEqual(a, bootstrapPaired(eight, mean, opts));
  assert.ok(a.lo <= a.point && a.point <= a.hi);
  assert.notDeepEqual(a, bootstrapPaired(eight, mean, { iterations: 200, seed: 8 }));
  const big = bootstrapPaired(eight, mean, { iterations: protocol.decisionRule.bootstrap.iterations, seed: protocol.decisionRule.bootstrap.seed });
  assert.deepEqual(big, bootstrapPaired(eight, mean, { iterations: 10000, seed: 20261223 }));
});

test('bootstrapPaired: ricampiona i task con tutti i record e usa ci', () => {
  const recs = eight.flatMap((r) => [r, { ...r }]);
  const lengths = new Set();
  bootstrapPaired(recs, (s) => { lengths.add(s.length); return mean(s); }, opts);
  assert.deepEqual([...lengths], [16]);
});

test('bootstrapPaired: ci personalizzato e valori costanti', () => {
  const same = eight.map((r) => ({ ...r, d: 4 }));
  assert.deepEqual(bootstrapPaired(same, mean, opts), { point: 4, lo: 4, hi: 4 });
  const wide = bootstrapPaired(eight, mean, { ...opts, ci: 0.5 });
  const full = bootstrapPaired(eight, mean, opts);
  assert.ok(wide.lo >= full.lo && wide.hi <= full.hi);
  assert.ok(wide.hi - wide.lo < full.hi - full.lo);
});

test('bootstrapPaired: casi limite e repliche non finite', () => {
  assert.deepEqual(bootstrapPaired([], mean, opts), { point: null, lo: null, hi: null });
  assert.throws(() => bootstrapPaired([{ d: 1 }], mean, opts), TypeError);
  assert.deepEqual(bootstrapPaired(eight, () => NaN, opts), { point: null, lo: null, hi: null });
  let n = 0;
  const flaky = bootstrapPaired(eight, (s) => (n++ % 2 ? Infinity : mean(s)), opts);
  assert.ok(Number.isFinite(flaky.lo) && Number.isFinite(flaky.hi));
  assert.equal(bootstrapPaired([rec(1, 2), rec(2, 4)], (s) => (s.length ? mean(s) : 0), opts).point, 3);
});

test('filterPairs, noisePairs, labelFor', () => {
  assert.equal(filterPairs(eight, 'C-A', rule).length, 8);
  assert.equal(filterPairs(eight, 'B-A', rule).length, 8);
  const bc = filterPairs(eight, 'B-C', rule);
  assert.deepEqual(bc.map((r) => r.task), rule.taskSets['B-C']);
  assert.equal(bootstrapPaired(bc, mean, opts).point, -0.8);
  assert.deepEqual(noisePairs(eight, rule).map((r) => r.task), rule.noiseControl.tasks);
  assert.throws(() => filterPairs(eight, 'X-Y', rule), /sconosciuto/);
  assert.throws(() => filterPairs(eight, 'toString', rule), /sconosciuto/);
  assert.equal(labelFor('B-C', rule), 'indicazione');
  assert.equal(labelFor('C-A', rule), 'verdetto');
  assert.equal(labelFor('B-A', rule), 'verdetto');
  assert.throws(() => labelFor('X-Y', rule), /sconosciuto/);
});

const ci = (point, lo = point, hi = point) => ({ point, lo, hi });
const base = () => ({ correctnessPp: ci(0, -1, 1), regressions: ci(0, 0, 0), reviewPoints: ci(0, -1, 1), mutantsPp: ci(0, -1, 1), costPerSuccessPct: ci(0, -10, 10) });
const run = (patch) => decide({ ...base(), ...patch }, rule);
const v = (patch) => run(patch).verdict;

test('decide: casi del verify', () => {
  assert.equal(v({ correctnessPp: ci(-10, -20, 0) }), 'veto');
  assert.equal(v({ regressions: ci(1, 1, 1) }), 'veto');
  assert.equal(v({ reviewPoints: ci(-1, -2, 0) }), 'veto');
  assert.equal(v({ reviewPoints: ci(2, 0.5, 3.5), costPerSuccessPct: ci(50, 20, 80) }), 'piu-costo-piu-qualita');
  assert.equal(v({ reviewPoints: ci(2, 0.5, 3.5), costPerSuccessPct: ci(150, 100, 200) }), 'non dimostrato');
  assert.equal(v({ costPerSuccessPct: ci(-40, -60, -20) }), 'stessa-qualita-migliore');
  assert.equal(v({ correctnessPp: ci(40, 10, 70) }), 'stessa-qualita-migliore');
  assert.equal(v({}), 'non dimostrato');
});

test('decide: confini del veto', () => {
  assert.equal(v({ correctnessPp: ci(-5, -9, 0) }), 'non dimostrato');
  assert.equal(v({ correctnessPp: ci(-5.01, -9, 0) }), 'veto');
  assert.equal(v({ reviewPoints: ci(-0.5, -1, 0) }), 'veto');
  assert.equal(v({ reviewPoints: ci(-0.49, -1, 0) }), 'non dimostrato');
  assert.equal(v({ mutantsPp: ci(-5, -9, 0) }), 'veto');
  assert.equal(v({ mutantsPp: ci(-4.99, -9, 0) }), 'non dimostrato');
  assert.equal(v({ mutantsPp: ci(-6, -9, 0) }), 'veto');
  assert.equal(v({ regressions: ci(0) }), 'non dimostrato');
  assert.equal(v({ regressions: ci(0.5) }), 'veto');
  const nullReview = run({ correctnessPp: ci(-10, -20, 0), reviewPoints: null });
  assert.equal(nullReview.verdict, 'veto');
  assert.equal(nullReview.reasons.length, 1);
  assert.match(nullReview.reasons[0], /correctnessPp/);
  const multi = run({ correctnessPp: ci(-10), regressions: ci(2), reviewPoints: ci(-1), mutantsPp: ci(-9) });
  assert.equal(multi.reasons.length, 4);
  for (const f of ['correctnessPp', 'regressions', 'reviewPoints', 'mutantsPp']) assert.ok(multi.reasons.some((r) => r.includes(f)));
});

test('decide: dati non validi', () => {
  for (const f of ['correctnessPp', 'regressions', 'reviewPoints', 'mutantsPp']) {
    const r = run({ [f]: null });
    assert.equal(r.verdict, 'non dimostrato');
    assert.deepEqual(r.reasons, [`dato non valido: ${f}`]);
  }
  assert.equal(v({ reviewPoints: ci(0, NaN, 1) }), 'non dimostrato');
  assert.deepEqual(run({ mutantsPp: ci(0, -1, Infinity) }).reasons, ['dato non valido: mutantsPp']);
  assert.deepEqual(run({ regressions: { point: 0, lo: 0, hi: 'x' } }).reasons, ['dato non valido: regressions']);
  assert.deepEqual(run({ correctnessPp: { point: 0, lo: 0 } }).reasons, ['dato non valido: correctnessPp']);
  assert.deepEqual(run({ correctnessPp: { point: 0, hi: 0 } }).reasons, ['dato non valido: correctnessPp']);
  assert.deepEqual(run({ correctnessPp: { lo: 0, hi: 0 } }).reasons, ['dato non valido: correctnessPp']);
});

test('decide: piu-costo-piu-qualita, confini', () => {
  const rv = (p, lo = 0.01) => ({ reviewPoints: ci(p, lo, 3), costPerSuccessPct: ci(50, 20, 80) });
  assert.equal(v(rv(1.5)), 'piu-costo-piu-qualita');
  assert.equal(v(rv(1.49)), 'non dimostrato');
  assert.equal(v(rv(2, 0)), 'non dimostrato');
  const cost = (p) => ({ reviewPoints: ci(2, 1, 3), costPerSuccessPct: ci(p, 0, 200) });
  assert.equal(v(cost(100)), 'piu-costo-piu-qualita');
  assert.equal(v(cost(100.01)), 'non dimostrato');
  assert.equal(v({ reviewPoints: ci(2, 1, 3), costPerSuccessPct: ci(NaN, 0, 1) }), 'non dimostrato');
  assert.equal(v({ reviewPoints: ci(2, 1, 3), costPerSuccessPct: null }), 'non dimostrato');
  assert.equal(v({ mutantsPp: ci(25, 5, 45), costPerSuccessPct: ci(50, 20, 80) }), 'piu-costo-piu-qualita');
  assert.equal(v({ mutantsPp: ci(19.9, 5, 45), costPerSuccessPct: ci(50, 20, 80) }), 'non dimostrato');
  assert.equal(v({ mutantsPp: ci(25, 0, 45), costPerSuccessPct: ci(50, 20, 80) }), 'non dimostrato');
  assert.equal(v({ ...rv(2), correctnessPp: ci(-3, -6, 0) }), 'non dimostrato');
  assert.equal(v({ ...rv(2), correctnessPp: ci(0, -6, 0) }), 'piu-costo-piu-qualita');
});

test('decide: stessa-qualita-migliore, confini', () => {
  assert.equal(v({ correctnessPp: ci(30, 0.01, 60) }), 'stessa-qualita-migliore');
  assert.equal(v({ correctnessPp: ci(30, 0, 60) }), 'non dimostrato');
  assert.equal(v({ correctnessPp: ci(29.99, 5, 60) }), 'non dimostrato');
  assert.equal(v({ correctnessPp: ci(40, -5, 70) }), 'non dimostrato');
  assert.equal(v({ costPerSuccessPct: ci(-35, -60, -0.01) }), 'stessa-qualita-migliore');
  assert.equal(v({ costPerSuccessPct: ci(-34.99, -60, -0.01) }), 'non dimostrato');
  assert.equal(v({ costPerSuccessPct: ci(-40, -60, 5) }), 'non dimostrato');
  assert.equal(v({ costPerSuccessPct: ci(-40, -60, 0) }), 'non dimostrato');
  assert.equal(v({ costPerSuccessPct: ci(Infinity, 0, 1), correctnessPp: ci(40, 10, 70) }), 'stessa-qualita-migliore');
  assert.equal(v({ costPerSuccessPct: ci(NaN, 0, 1), correctnessPp: ci(40, 10, 70) }), 'stessa-qualita-migliore');
});

test('decide: reasons non vuote e ordine delle regole', () => {
  const cases = [{}, { correctnessPp: ci(-10) }, { reviewPoints: null }, { correctnessPp: ci(40, 10, 70) }, { reviewPoints: ci(2, 1, 3), costPerSuccessPct: ci(50, 20, 80) }];
  for (const c of cases) {
    const r = run(c);
    assert.ok(Array.isArray(r.reasons) && r.reasons.length > 0);
    for (const s of r.reasons) assert.equal(typeof s, 'string');
  }
  const open = run({});
  assert.equal(open.reasons.length, 2);
  assert.equal(run({ correctnessPp: ci(-3, -6, 0), costPerSuccessPct: ci(150, 100, 200) }).reasons.length, 4);
  assert.ok(open.reasons.some((s) => s.includes('piu-costo-piu-qualita')) && open.reasons.some((s) => s.includes('stessa-qualita-migliore')));
  // il piu-costo ha priorita sullo stessa-qualita
  assert.equal(v({ reviewPoints: ci(2, 1, 3), correctnessPp: ci(40, 10, 70), costPerSuccessPct: ci(50, 20, 80) }), 'piu-costo-piu-qualita');
});

test('decide: le soglie vengono dalla regola', () => {
  const alt = (patch) => JSON.parse(JSON.stringify({ ...rule, ...Object.fromEntries(Object.entries(patch).map(([k, o]) => [k, { ...rule[k], ...o }])) }));
  const d = (summary, r) => decide({ ...base(), ...summary }, r).verdict;
  assert.equal(d({ correctnessPp: ci(-8, -9, 0) }, rule), 'veto');
  assert.equal(d({ correctnessPp: ci(-8, -9, 0) }, alt({ veto: { correctnessPp: -9 } })), 'non dimostrato');
  assert.equal(d({ regressions: ci(1) }, alt({ veto: { regressionsIncrease: 1 } })), 'non dimostrato');
  assert.equal(d({ reviewPoints: ci(-1, -2, 0) }, alt({ veto: { reviewPoints: -2 } })), 'non dimostrato');
  assert.equal(d({ mutantsPp: ci(-8, -9, 0) }, alt({ veto: { mutantsPp: -9 } })), 'non dimostrato');
  const more = { reviewPoints: ci(2, 1, 3), costPerSuccessPct: ci(150, 100, 200) };
  assert.equal(d(more, rule), 'non dimostrato');
  assert.equal(d(more, alt({ moreCostMoreQuality: { maxCostPerSuccessRatio: 3 } })), 'piu-costo-piu-qualita');
  const rev = { reviewPoints: ci(1, 0.5, 2), costPerSuccessPct: ci(50, 20, 80) };
  assert.equal(d(rev, rule), 'non dimostrato');
  assert.equal(d(rev, alt({ moreCostMoreQuality: { reviewPoints: 1 } })), 'piu-costo-piu-qualita');
  const mut = { mutantsPp: ci(10, 5, 15), costPerSuccessPct: ci(50, 20, 80) };
  assert.equal(d(mut, rule), 'non dimostrato');
  assert.equal(d(mut, alt({ moreCostMoreQuality: { mutantsPp: 10 } })), 'piu-costo-piu-qualita');
  const cor = { correctnessPp: ci(20, 5, 40) };
  assert.equal(d(cor, rule), 'non dimostrato');
  assert.equal(d(cor, alt({ sameQualityBetter: { correctnessPp: 20 } })), 'stessa-qualita-migliore');
  const cheap = { costPerSuccessPct: ci(-20, -30, -10) };
  assert.equal(d(cheap, rule), 'non dimostrato');
  assert.equal(d(cheap, alt({ sameQualityBetter: { costPerSuccessPct: -20 } })), 'stessa-qualita-migliore');
});

test('decide: le reasons non citano soglie fisse', () => {
  const all = [run({}), run({ correctnessPp: ci(-10), regressions: ci(2), reviewPoints: ci(-1), mutantsPp: ci(-9) })];
  for (const r of all) for (const s of r.reasons) assert.ok(!/(^|[^\d.])(-5|-0\.5|-35|30|20|1\.5|2x)([^\d.]|$)/.test(s.replace(/\(.*?\)/g, '')), s);
});

test('i moduli non nominano live-v3', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'tools', 'caronte-bench', 'verdict.cjs'), 'utf8');
  assert.ok(!src.includes('live-v3'));
});

test('bootstrapPaired: estremi esatti e numero di repliche', () => {
  const { mulberry32 } = require('../tools/ptc-bench/scenarios-v3.cjs');
  const { percentile } = require('../tools/ptc-bench/metrics-v3.cjs');
  const recs = [1, 2, 4, 8].map((d, i) => ({ task: `T${i + 1}`, d }));
  const mean = (a) => a.reduce((t, x) => t + x.d, 0) / a.length;
  const rng = mulberry32(7);
  const stats = [];
  for (let i = 0; i < 5; i += 1) {
    const sample = [];
    for (let k = 0; k < 4; k += 1) sample.push(recs[Math.floor(rng() * 4)]);
    stats.push(mean(sample));
  }
  for (const ci of [0.5, 0.8]) {
    const got = bootstrapPaired(recs, mean, { iterations: 5, seed: 7, ci });
    assert.equal(got.lo, percentile(stats, ((1 - ci) / 2) * 100));
    assert.equal(got.hi, percentile(stats, ((1 + ci) / 2) * 100));
    assert.equal(got.point, 3.75);
  }
  const wide = bootstrapPaired(recs, mean, { iterations: 5, seed: 7, ci: 0.8 });
  const narrow = bootstrapPaired(recs, mean, { iterations: 5, seed: 7, ci: 0.5 });
  assert.ok(wide.lo <= narrow.lo && wide.hi >= narrow.hi && (wide.lo < narrow.lo || wide.hi > narrow.hi));
  let calls = 0;
  bootstrapPaired(recs, (a) => { calls += 1; return mean(a); }, { iterations: 5, seed: 7 });
  assert.equal(calls, 6);
});

test('decide: IC dei mutanti sopra 0 richiesto', () => {
  const s = { ...base(), mutantsPp: ci(25, 0.5, 30), costPerSuccessPct: ci(50) };
  assert.equal(decide(s, rule).verdict, 'piu-costo-piu-qualita');
});
