'use strict';
// Metriche v3: accuratezza, costo per successo, risparmio, retry, bootstrap a blocchi e tabella delle decisioni.
// Modulo puro: nessun I/O. Un denominatore nullo produce null piu un campo motivo, mai NaN o Infinity.

const { mulberry32 } = require('./scenarios-v3.cjs');

const DECISIONS = Object.freeze({
  BLOCK: 'bloccare rilascio',
  FIX: 'correggere e ripetere',
  ENABLE: 'abilitare in prova la famiglia',
  OPT_IN: 'restare opt-in',
  KEEP_NATIVE: 'mantenere il nativo',
});
const THRESHOLDS = Object.freeze({ savings: 0.15, p95Ratio: 1.10, minRuns: 10, minTail: 100 });

const sum = (xs) => xs.reduce((t, x) => t + x, 0);

function percentile(values, p) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const pos = (p / 100) * (s.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

function ratio(num, den, reason) {
  return den > 0 ? { value: num / den, reason: null } : { value: null, reason };
}

// run: { block, scenario, variant, exact:boolean, costUsd:number|null, retries:number }
function variantStats(runs) {
  const started = runs.length;
  const exact = runs.filter((r) => r.exact).length;
  const missingRate = runs.some((r) => r.costUsd === null || r.costUsd === undefined);
  const cost = missingRate ? null : sum(runs.map((r) => r.costUsd));
  const acc = ratio(exact, started, 'zero-richieste');
  const cps = missingRate ? { value: null, reason: 'tariffa-mancante' } : ratio(cost, exact, 'zero-successi');
  const retry = ratio(runs.filter((r) => r.retries >= 1).length, started, 'zero-richieste');
  const costs = runs.map((r) => r.costUsd).filter((c) => typeof c === 'number');
  return {
    started, exact, cost,
    accuracy: acc.value, accuracyReason: acc.reason,
    costPerSuccess: cps.value, costPerSuccessReason: cps.reason,
    retryRate: retry.value, retryReason: retry.reason,
    p95Cost: missingRate ? null : percentile(costs, 95),
  };
}

function savings(stats, baseline) {
  if (stats.costPerSuccess === null) return { value: null, reason: stats.costPerSuccessReason };
  if (baseline.costPerSuccess === null || baseline.costPerSuccess === 0) return { value: null, reason: 'costo-A-mancante' };
  return { value: 1 - stats.costPerSuccess / baseline.costPerSuccess, reason: null };
}

function group(runs, key) {
  const out = {};
  for (const r of runs) (out[r[key]] = out[r[key]] || []).push(r);
  return out;
}

function bootstrapCI(runs, { iterations = 1000, seed = 20260512, variant, baseline = 'A' } = {}) {
  const blocks = Object.values(group(runs, 'block'));
  if (!blocks.length) return { lower: null, upper: null, reason: 'zero-blocchi' };
  const rng = mulberry32(seed);
  const samples = [];
  for (let i = 0; i < iterations; i++) {
    const picked = blocks.map(() => blocks[Math.floor(rng() * blocks.length)]).flat();
    const stats = group(picked, 'variant');
    if (!stats[variant] || !stats[baseline]) continue;
    const s = savings(variantStats(stats[variant]), variantStats(stats[baseline]));
    if (s.value !== null) samples.push(s.value);
  }
  if (!samples.length) return { lower: null, upper: null, reason: 'campioni-nulli' };
  return { lower: percentile(samples, 2.5), upper: percentile(samples, 97.5), reason: null };
}

function report(runs, { iterations = 1000, seed = 20260512 } = {}) {
  const byVariant = group(runs, 'variant');
  const stats = Object.fromEntries(Object.entries(byVariant).map(([v, rs]) => [v, variantStats(rs)]));
  const base = stats.A || null;
  const out = {};
  for (const [v, s] of Object.entries(stats)) {
    const sv = base ? savings(s, base) : { value: null, reason: 'costo-A-mancante' };
    const ci = v !== 'A' && base ? bootstrapCI(runs, { iterations, seed, variant: v }) : { lower: null, upper: null, reason: 'riferimento' };
    const p95Ratio = base && s.p95Cost !== null && base.p95Cost ? s.p95Cost / base.p95Cost : null;
    out[v] = { ...s, savings: sv.value, savingsReason: sv.reason, ciLower: ci.lower, ciUpper: ci.upper, ciReason: ci.reason, p95Ratio };
  }
  return out;
}

const enoughData = (row, tail = false) => row.started >= (tail ? THRESHOLDS.minTail : THRESHOLDS.minRuns);

// row: riga di report() piu eventuali campi: violation, criticalError, accuracyA
const isWorse = (row, flags) => flags.accuracyA !== undefined && row.accuracy !== null && row.accuracy < flags.accuracyA;
const hasNulls = (row) => row.savings === null || row.ciLower === null || row.p95Ratio === null;
const isIncomplete = (row) => hasNulls(row) || !enoughData(row);
const savesEnough = (row) => row.savings >= THRESHOLDS.savings;
const ciPositive = (row) => row.ciLower > 0;
const p95Ok = (row) => row.p95Ratio <= THRESHOLDS.p95Ratio;
const isEnable = (row) => savesEnough(row) && ciPositive(row) && p95Ok(row);
const isNative = (row) => row.savings <= 0 && row.ciLower <= 0;

// regole ordinate: la prima che scatta decide
const RULES = [
  [(row, flags) => flags.violation, DECISIONS.BLOCK],
  [(row, flags) => flags.criticalError || isWorse(row, flags), DECISIONS.FIX],
  [(row) => isIncomplete(row), DECISIONS.OPT_IN],
  [(row) => isEnable(row), DECISIONS.ENABLE],
  [(row) => isNative(row), DECISIONS.KEEP_NATIVE],
];

function decide(row, flags = {}) {
  const rule = RULES.find(([cond]) => cond(row, flags));
  return rule ? rule[1] : DECISIONS.OPT_IN;
}

function decisionTable(runs, opts = {}) {
  const rows = report(runs, opts);
  const accA = rows.A ? rows.A.accuracy : undefined;
  return Object.fromEntries(Object.entries(rows).filter(([v]) => v !== 'A')
    .map(([v, row]) => [v, decide(row, { accuracyA: accA })]));
}

module.exports = { DECISIONS, THRESHOLDS, percentile, variantStats, savings, bootstrapCI, report, decide, decisionTable, enoughData };
