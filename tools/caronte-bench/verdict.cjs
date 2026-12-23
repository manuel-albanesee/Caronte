'use strict';
// Verdetto deterministico del bench-kit: bootstrap appaiato per task e regole di decisione.
const { mulberry32 } = require('../ptc-bench/scenarios-v3.cjs');
const { percentile } = require('../ptc-bench/metrics-v3.cjs');

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const finiteOrNull = (x) => (isNum(x) ? x : null);

function groupByTask(records) {
  const groups = new Map();
  for (const r of records) {
    if (r.task === undefined) throw new TypeError('record senza task');
    if (!groups.has(r.task)) groups.set(r.task, []);
    groups.get(r.task).push(r);
  }
  return [...groups.values()];
}

function resample(groups, rng) {
  const k = groups.length;
  const sample = [];
  for (let i = 0; i < k; i += 1) sample.push(...groups[Math.floor(rng() * k)]);
  return sample;
}

function bootstrapPaired(records, statFn, { iterations, seed, ci = 0.95 }) {
  if (!records.length) return { point: null, lo: null, hi: null };
  const groups = groupByTask(records);
  const rng = mulberry32(seed);
  const stats = [];
  for (let i = 0; i < iterations; i += 1) {
    const v = statFn(resample(groups, rng));
    if (isNum(v)) stats.push(v);
  }
  return {
    point: finiteOrNull(statFn(records)),
    lo: percentile(stats, ((1 - ci) / 2) * 100),
    hi: percentile(stats, ((1 + ci) / 2) * 100),
  };
}

function filterBy(records, tasks) {
  const set = new Set(tasks);
  return records.filter((r) => set.has(r.task));
}

function filterPairs(records, comparison, rule) {
  if (!Object.prototype.hasOwnProperty.call(rule.taskSets, comparison)) throw new Error(`confronto sconosciuto: ${comparison}`);
  return filterBy(records, rule.taskSets[comparison]);
}

const noisePairs = (records, rule) => filterBy(records, rule.noiseControl.tasks);

function labelFor(comparison, rule) {
  if (!rule.comparisons.includes(comparison)) throw new Error(`confronto sconosciuto: ${comparison}`);
  return rule.indicative.includes(comparison) ? 'indicazione' : 'verdetto';
}

const validPoint = (p) => Boolean(p) && isNum(p.point) && isNum(p.lo) && isNum(p.hi);

const VETO_CHECKS = [
  ['correctnessPp', (p, v) => p < v.correctnessPp, 'sotto la soglia'],
  ['regressions', (p, v) => p > v.regressionsIncrease, 'sopra la soglia'],
  ['reviewPoints', (p, v) => p <= v.reviewPoints, 'alla soglia o sotto'],
  ['mutantsPp', (p, v) => p <= v.mutantsPp, 'alla soglia o sotto'],
];

function vetoReasons(summary, veto) {
  return VETO_CHECKS.filter(([f, test]) => summary[f] && isNum(summary[f].point) && test(summary[f].point, veto))
    .map(([f, , text]) => `veto: ${f} ${text} (${summary[f].point})`);
}

const REQUIRED = ['correctnessPp', 'regressions', 'reviewPoints', 'mutantsPp'];
const invalidReasons = (summary) => REQUIRED.filter((f) => !validPoint(summary[f])).map((f) => `dato non valido: ${f}`);

const costOk = (c, max) => validPoint(c) && 1 + c.point / 100 <= max;

function moreCostMoreQuality(s, r) {
  const failed = [];
  if (!costOk(s.costPerSuccessPct, r.maxCostPerSuccessRatio)) failed.push('piu-costo-piu-qualita: costo oltre il limite o non valido');
  if (!(s.correctnessPp.point >= 0)) failed.push('piu-costo-piu-qualita: correctnessPp peggiore');
  const review = s.reviewPoints.point >= r.reviewPoints && s.reviewPoints.lo > 0;
  const mutants = s.mutantsPp.point >= r.mutantsPp && s.mutantsPp.lo > 0;
  if (!review && !mutants) failed.push('piu-costo-piu-qualita: nessun guadagno di review o mutanti con IC sopra 0');
  return failed;
}

function sameQualityBetter(s, r) {
  const c = s.costPerSuccessPct;
  const correct = s.correctnessPp.point >= r.correctnessPp && s.correctnessPp.lo > 0;
  const cheaper = validPoint(c) && c.point <= r.costPerSuccessPct && c.hi < 0;
  return correct || cheaper ? [] : ['stessa-qualita-migliore: ne correttezza con IC sopra 0 ne costo con IC sotto 0'];
}

function decide(summary, rule) {
  const veto = vetoReasons(summary, rule.veto);
  if (veto.length) return { verdict: 'veto', reasons: veto };
  const invalid = invalidReasons(summary);
  if (invalid.length) return { verdict: 'non dimostrato', reasons: invalid };
  const more = moreCostMoreQuality(summary, rule.moreCostMoreQuality);
  if (!more.length) return { verdict: 'piu-costo-piu-qualita', reasons: ['costo entro il limite, correttezza non peggiore, guadagno con IC sopra 0'] };
  const same = sameQualityBetter(summary, rule.sameQualityBetter);
  if (!same.length) return { verdict: 'stessa-qualita-migliore', reasons: ['correttezza o costo migliorano con IC che esclude zero'] };
  return { verdict: 'non dimostrato', reasons: [...more, ...same] };
}

module.exports = { bootstrapPaired, filterPairs, noisePairs, labelFor, decide };
