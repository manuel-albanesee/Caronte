#!/usr/bin/env node
'use strict';
// Router di strategia in osservazione (PTC v3, fase 08). Funzioni pure: nessun I/O, nessun ambiente,
// nessun processo figlio. Tutti i confronti sono fra interi (micro-unita' per milione di token).
const REASONS = ['excluded', 'explicit', 'explicit_denied', 'single_tool', 'no_recipe', 'uncertain', 'no_estimate', 'unknown_rate', 'cheaper', 'not_cheaper'];
const MARGINS_BP = [0, 1000, 2500, 4000];
const DEFAULT_MARGIN_BP = 2500;
const CLASSES = ['input', 'output', 'cacheRead', 'cacheWrite'];
const LEVELS = ['L0', 'L1', 'L2'];

const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const isNat = (v) => Number.isSafeInteger(v) && v >= 0;
const isObj = (v) => v !== null && typeof v === 'object';

// Costo atteso in micro-unita' per milione: somma token x tariffa; con retry {retryBp, retryCostBp} aggiunge
// floor(base x retryBp x retryCostBp / 1e8). null se manca una tariffa o un conteggio non e' intero >= 0.
function cost(tokens, rates, retry) {
  if (!isObj(tokens) || !isObj(rates)) return null;
  if (!CLASSES.every((k) => isNat(tokens[k]) && isNat(rates[k]))) return null;
  const base = CLASSES.reduce((s, k) => s + BigInt(tokens[k]) * BigInt(rates[k]), 0n);
  return Number(base + retryExtra(base, retry));
}
function retryExtra(base, retry) {
  if (!isObj(retry) || !isNat(retry.retryBp) || !isNat(retry.retryCostBp)) return 0n;
  return (base * BigInt(retry.retryBp) * BigInt(retry.retryCostBp)) / 100000000n;
}

const out = (level, reason, marginBp, costL0 = null, costL1 = null) => ({ level, reason, marginBp, costL0, costL1, monetary: costL0 !== null && costL1 !== null });

const ruleExcluded = (i, m) => (i.profileExcluded === true || i.isolation === 'strict' ? out('unavailable', 'excluded', m) : null);
function ruleExplicit(i, m) {
  if (!LEVELS.includes(i.explicit)) return null;
  if (i.explicit === 'L0' || i.explicitAuthorized === true) return out(i.explicit, 'explicit', m);
  return out('L0', 'explicit_denied', m);
}
const ruleSingle = (i, m) => (i.singleTool === true ? out('L0', 'single_tool', m) : null);
function ruleMissing(i, m) {
  if (i.recipe !== true) return out('L0', 'no_recipe', m);
  if (i.uncertain === true) return out('L0', 'uncertain', m);
  if (!isObj(i.estimate) || !isObj(i.estimate.l0) || !isObj(i.estimate.l1)) return out('L0', 'no_estimate', m);
  return null;
}
function costsOf(i) {
  const e = i.estimate;
  const retry = e.retryIncluded === true ? undefined : i.retry;
  return { c0: cost(e.l0, i.rates), c1: cost(e.l1, i.rates, retry) };
}
function ruleCompare(i, m) {
  const { c0, c1 } = costsOf(i);
  if (c0 === null || c1 === null) return out('L0', 'unknown_rate', m);
  const cheaper = BigInt(c1) * 10000n < BigInt(10000 - m) * BigInt(c0);
  return cheaper ? out('L1', 'cheaper', m, c0, c1) : out('L0', 'not_cheaper', m, c0, c1);
}
const RULES = [ruleExcluded, ruleExplicit, ruleSingle, ruleMissing, ruleCompare];

function marginOf(config) {
  const m = isObj(config) && config.marginBp !== undefined ? config.marginBp : DEFAULT_MARGIN_BP;
  if (!MARGINS_BP.includes(m)) throw new RangeError(`marginBp non ammesso: ${String(m)}`);
  return m;
}
function route(input, config) {
  const m = marginOf(config);
  const i = isObj(input) ? input : {};
  for (const rule of RULES) {
    const r = rule(i, m);
    if (r) return r;
  }
  return out('L0', 'no_estimate', m);
}

// Osservazione: l'input del router deriva solo da campi gia' presenti nel tentativo; la stima solo da config.estimator.
function observeInput(attempt, config) {
  const c = isObj(config) ? config : {};
  const estimate = typeof c.estimator === 'function' ? c.estimator(attempt) : null;
  return {
    profileExcluded: c.profileExcluded === true,
    isolation: c.isolation,
    singleTool: attempt.calls <= 1,
    recipe: attempt.recipeId !== 'plan',
    uncertain: isObj(estimate) && estimate.uncertain === true,
    estimate,
    rates: c.rates,
    retry: c.retry,
  };
}
function observe(attempt, config) {
  const r = route(observeInput(attempt, config), config);
  const suggested = r.level;
  return { suggested, actual: 'L1', reason: r.reason, marginBp: r.marginBp, costL0: r.costL0, costL1: r.costL1, monetary: r.monetary, agree: suggested === 'L1' };
}

function tally(fam, route) {
  fam.n += 1;
  if (route.error) { fam.byReason.router_failed = (fam.byReason.router_failed || 0) + 1; return; }
  if (route.agree) fam.agree += 1; else fam.disagree += 1;
  fam.byReason[route.reason] = (fam.byReason[route.reason] || 0) + 1;
}
const sortedObj = (o) => Object.fromEntries(Object.keys(o).sort(cmpStr).map((k) => [k, o[k]]));
function summarize(records) {
  const fams = {};
  for (const rec of records) {
    if (!isObj(rec) || !isObj(rec.route)) continue;
    const key = typeof rec.recipeId === 'string' ? rec.recipeId : 'plan';
    fams[key] = fams[key] || { n: 0, agree: 0, disagree: 0, byReason: {} };
    tally(fams[key], rec.route);
  }
  for (const k of Object.keys(fams)) fams[k].byReason = sortedObj(fams[k].byReason);
  return sortedObj(fams);
}

module.exports = { cmpStr, out, REASONS, MARGINS_BP, DEFAULT_MARGIN_BP, route, cost, observe, summarize };
