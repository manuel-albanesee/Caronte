'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const R = require(path.join(ROOT, 'tools', 'ptc-local', 'router.cjs'));
const { runPlan } = require(path.join(ROOT, 'tools', 'ptc-local', 'ptc-local.cjs'));
const { route, cost, observe, summarize, MARGINS_BP, DEFAULT_MARGIN_BP, REASONS } = R;

const tk = (input = 0, output = 0, cacheRead = 0, cacheWrite = 0) => ({ input, output, cacheRead, cacheWrite });
const RATES = { input: 1, output: 1, cacheRead: 1, cacheWrite: 1 };
const base = (over = {}) => ({ recipe: true, estimate: { l0: tk(10000), l1: tk(1) }, rates: RATES, ...over });
const full = (level, reason, marginBp, costL0 = null, costL1 = null) => ({ level, reason, marginBp, costL0, costL1, monetary: costL0 !== null && costL1 !== null });

test('costanti esportate', () => {
  assert.deepStrictEqual(MARGINS_BP, [0, 1000, 2500, 4000]);
  assert.equal(DEFAULT_MARGIN_BP, 2500);
  assert.deepStrictEqual(REASONS, ['excluded', 'explicit', 'explicit_denied', 'single_tool', 'no_recipe', 'uncertain', 'no_estimate', 'unknown_rate', 'cheaper', 'not_cheaper']);
});

test('cost: ogni classe da sola, valori esatti', () => {
  const rates = { input: 3, output: 5, cacheRead: 7, cacheWrite: 11 };
  assert.equal(cost(tk(2), rates), 6);
  assert.equal(cost(tk(0, 2), rates), 10);
  assert.equal(cost(tk(0, 0, 2), rates), 14);
  assert.equal(cost(tk(0, 0, 0, 2), rates), 22);
  assert.equal(cost(tk(1, 1, 1, 1), rates), 26);
  assert.equal(cost(tk(), rates), 0);
});

test('cost: retry 0 e 1 e floor', () => {
  const rates = { input: 100, output: 0, cacheRead: 0, cacheWrite: 0 };
  assert.equal(cost(tk(100), rates, { retryBp: 0, retryCostBp: 10000 }), 10000);
  assert.equal(cost(tk(100), rates, { retryBp: 10000, retryCostBp: 10000 }), 20000);
  assert.equal(cost(tk(100), rates, { retryBp: 1000, retryCostBp: 5000 }), 10500);
  assert.equal(cost(tk(1), { ...rates, input: 3 }, { retryBp: 1, retryCostBp: 1 }), 3);
  assert.equal(cost(tk(100), rates, undefined), 10000);
  assert.equal(cost(tk(100), rates, { retryBp: 1.5, retryCostBp: 10000 }), 10000);
  assert.equal(cost(tk(100), rates, { retryBp: 10000 }), 10000);
});

test('cost: tariffa o conteggio non valido -> null', () => {
  const rates = { input: 1, output: 1, cacheRead: 1, cacheWrite: 1 };
  for (const k of Object.keys(rates)) {
    assert.equal(cost(tk(1, 1, 1, 1), { ...rates, [k]: undefined }), null);
    assert.equal(cost(tk(1, 1, 1, 1), { ...rates, [k]: -1 }), null);
    assert.equal(cost(tk(1, 1, 1, 1), { ...rates, [k]: 1.5 }), null);
    assert.equal(cost({ ...tk(1, 1, 1, 1), [k]: -1 }, rates), null);
  }
  assert.equal(cost(null, rates), null);
  assert.equal(cost(tk(1), null), null);
});

test('route: ordine delle regole', () => {
  const m = DEFAULT_MARGIN_BP;
  assert.deepStrictEqual(route(base({ profileExcluded: true, explicit: 'L1' })), full('unavailable', 'excluded', m));
  assert.deepStrictEqual(route(base({ isolation: 'strict', singleTool: true })), full('unavailable', 'excluded', m));
  assert.deepStrictEqual(route(base({ explicit: 'L1', explicitAuthorized: true, singleTool: true })), full('L1', 'explicit', m));
  assert.deepStrictEqual(route(base({ explicit: 'L2', explicitAuthorized: true })), full('L2', 'explicit', m));
  assert.deepStrictEqual(route(base({ explicit: 'L0' })), full('L0', 'explicit', m));
  assert.deepStrictEqual(route(base({ explicit: 'L1' })), full('L0', 'explicit_denied', m));
  assert.deepStrictEqual(route(base({ explicit: 'L2' })), full('L0', 'explicit_denied', m));
  assert.deepStrictEqual(route(base({ explicit: 'L9', singleTool: true })), full('L0', 'single_tool', m));
  assert.deepStrictEqual(route(base({ singleTool: true, recipe: false })), full('L0', 'single_tool', m));
  assert.deepStrictEqual(route(base({ recipe: false })), full('L0', 'no_recipe', m));
  assert.deepStrictEqual(route(base({ uncertain: true })), full('L0', 'uncertain', m));
  assert.deepStrictEqual(route(base({ estimate: null })), full('L0', 'no_estimate', m));
  assert.deepStrictEqual(route(base({ estimate: { l0: tk(1) } })), full('L0', 'no_estimate', m));
  assert.deepStrictEqual(route(base({ estimate: { l1: tk(1) } })), full('L0', 'no_estimate', m));
  assert.deepStrictEqual(route(base({ rates: undefined })), full('L0', 'unknown_rate', m));
  assert.deepStrictEqual(route(base({ rates: { ...RATES, cacheWrite: undefined } })), full('L0', 'unknown_rate', m));
  assert.deepStrictEqual(route(base()), full('L1', 'cheaper', m, 10000, 1));
  assert.deepStrictEqual(route(undefined), full('L0', 'no_recipe', m));
});

for (const bp of MARGINS_BP) {
  test(`route: confini del margine ${bp} bp`, () => {
    const t = 10000 - bp;
    const at = (n) => route(base({ estimate: { l0: tk(10000), l1: tk(n) } }), { marginBp: bp });
    assert.deepStrictEqual(at(t - 1), full('L1', 'cheaper', bp, 10000, t - 1));
    assert.deepStrictEqual(at(t), full('L0', 'not_cheaper', bp, 10000, t));
    assert.deepStrictEqual(at(t + 1), full('L0', 'not_cheaper', bp, 10000, t + 1));
  });
}

test('route: default 2500 = fattore 0.75, margine non valido, retry nel costo L1', () => {
  assert.deepStrictEqual(route(base({ estimate: { l0: tk(4), l1: tk(2) } })), full('L1', 'cheaper', 2500, 4, 2));
  assert.deepStrictEqual(route(base({ estimate: { l0: tk(4), l1: tk(3) } }), {}), full('L0', 'not_cheaper', 2500, 4, 3));
  for (const bad of [1, 5000, -1, null, '2500']) assert.throws(() => route(base(), { marginBp: bad }), RangeError);
  const retry = { retryBp: 10000, retryCostBp: 10000 };
  assert.deepStrictEqual(route(base({ retry, estimate: { l0: tk(100), l1: tk(40) } }), { marginBp: 0 }), full('L1', 'cheaper', 0, 100, 80));
  assert.deepStrictEqual(route(base({ retry, estimate: { l0: tk(100), l1: tk(50) } }), { marginBp: 0 }), full('L0', 'not_cheaper', 0, 100, 100));
  assert.deepStrictEqual(route(base({ retry, estimate: { l0: tk(100), l1: tk(50), retryIncluded: true } }), { marginBp: 0 }), full('L1', 'cheaper', 0, 100, 50));
});

test('observe: derivazione dall\'attempt, default senza stima', () => {
  const a = { recipeId: 'plan', calls: 3 };
  assert.deepStrictEqual(observe(a), { suggested: 'L0', actual: 'L1', reason: 'no_recipe', marginBp: 2500, costL0: null, costL1: null, monetary: false, agree: false });
  assert.deepStrictEqual(observe({ recipeId: 'grep_rank', calls: 1 }), { suggested: 'L0', actual: 'L1', reason: 'single_tool', marginBp: 2500, costL0: null, costL1: null, monetary: false, agree: false });
  assert.deepStrictEqual(observe({ recipeId: 'grep_rank', calls: 2 }), { suggested: 'L0', actual: 'L1', reason: 'no_estimate', marginBp: 2500, costL0: null, costL1: null, monetary: false, agree: false });
  assert.deepStrictEqual(observe({ recipeId: 'grep_rank', calls: 0 }, {}).reason, 'single_tool');
});

test('observe: estimator, tariffe, incertezza, esclusione', () => {
  const att = { recipeId: 'grep_rank', calls: 2 };
  const estimator = () => ({ l0: tk(10000), l1: tk(1) });
  assert.deepStrictEqual(observe(att, { estimator, rates: RATES }), { suggested: 'L1', actual: 'L1', reason: 'cheaper', marginBp: 2500, costL0: 10000, costL1: 1, monetary: true, agree: true });
  assert.deepStrictEqual(observe(att, { estimator }), { suggested: 'L0', actual: 'L1', reason: 'unknown_rate', marginBp: 2500, costL0: null, costL1: null, monetary: false, agree: false });
  assert.deepStrictEqual(observe(att, { estimator: () => ({ ...estimator(), uncertain: true }), rates: RATES }).reason, 'uncertain');
  assert.deepStrictEqual(observe(att, { estimator, rates: RATES, profileExcluded: true }), { suggested: 'unavailable', actual: 'L1', reason: 'excluded', marginBp: 2500, costL0: null, costL1: null, monetary: false, agree: false });
  assert.deepStrictEqual(observe(att, { estimator, rates: RATES, isolation: 'strict' }).reason, 'excluded');
  const spy = []; observe(att, { estimator: (x) => { spy.push(x); return null; } });
  assert.deepStrictEqual(spy, [att]);
  assert.deepStrictEqual(observe(att, { estimator, rates: RATES, retry: { retryBp: 10000, retryCostBp: 10000 }, marginBp: 0 }).costL1, 2);
});

test('summarize: fixture di 5 record', () => {
  const rec = (recipeId, route) => ({ recipeId, route });
  const o = (suggested, reason) => ({ suggested, actual: 'L1', reason, agree: suggested === 'L1' });
  const records = [
    rec('plan', o('L0', 'no_recipe')),
    rec('grep_rank', o('L1', 'cheaper')),
    rec('grep_rank', o('L0', 'not_cheaper')),
    rec('plan', { error: 'router_failed' }),
    { recipeId: 'file_stats' },
  ];
  assert.deepStrictEqual(summarize(records), {
    grep_rank: { n: 2, agree: 1, disagree: 1, byReason: { cheaper: 1, not_cheaper: 1 } },
    plan: { n: 2, agree: 0, disagree: 1, byReason: { no_recipe: 1, router_failed: 1 } },
  });
  assert.deepStrictEqual(summarize([]), {});
  assert.deepStrictEqual(summarize([{ route: o('L0', 'x') }]), { plan: { n: 1, agree: 0, disagree: 1, byReason: { x: 1 } } });
});

test('cmpStr: ordine esatto, prefissi e uguaglianza', () => {
  assert.strictEqual(R.cmpStr('a', 'b'), -1);
  assert.strictEqual(R.cmpStr('b', 'a'), 1);
  assert.strictEqual(R.cmpStr('a', 'a'), 0);
  assert.strictEqual(R.cmpStr('ab', 'abc'), -1);
  assert.strictEqual(R.cmpStr('abc', 'ab'), 1);
});

test('summarize: ordine delle chiavi di famiglia e di motivo', () => {
  const o = (reason) => ({ reason, agree: false });
  const records = ['b', 'abc', 'ab'].map((id) => ({ recipeId: id, route: o('z') }));
  records.push({ recipeId: 'ab', route: o('b') }, { recipeId: 'ab', route: o('abc') }, { recipeId: 'ab', route: o('a') });
  const s = summarize(records);
  assert.deepStrictEqual(Object.keys(s), ['ab', 'abc', 'b']);
  assert.deepStrictEqual(Object.keys(s.ab.byReason), ['a', 'abc', 'b', 'z']);
});

test('out: monetary solo con entrambi i costi', () => {
  assert.deepStrictEqual(R.out('L0', 'x', 0, 5, null), { level: 'L0', reason: 'x', marginBp: 0, costL0: 5, costL1: null, monetary: false });
  assert.deepStrictEqual(R.out('L0', 'x', 0, null, 5), { level: 'L0', reason: 'x', marginBp: 0, costL0: null, costL1: 5, monetary: false });
  assert.deepStrictEqual(R.out('L0', 'x', 0, 0, 0), { level: 'L0', reason: 'x', marginBp: 0, costL0: 0, costL1: 0, monetary: true });
});

test('route: unknown_rate se un solo costo e null', () => {
  const m = DEFAULT_MARGIN_BP;
  assert.deepStrictEqual(route(base({ estimate: { l0: tk(-1), l1: tk(1) } })), full('L0', 'unknown_rate', m));
  assert.deepStrictEqual(route(base({ estimate: { l0: tk(1), l1: tk(-1) } })), full('L0', 'unknown_rate', m));
});

// ---------- aggancio a recordAttempt ----------
const PLAN = JSON.stringify({ steps: [{ id: 'a', op: 'stat', args: { path: 'f.txt' } }], output: { from: 'a' } });
function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-router-'));
  fs.writeFileSync(path.join(root, 'f.txt'), 'x');
  return { root, logDir: path.join(root, 'logs') };
}
const readAttempts = (logDir) => fs.readFileSync(path.join(logDir, 'attempts.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
async function withTelemetry(value, fn) {
  const prev = process.env.CARONTE_PTC_TELEMETRY;
  if (value === undefined) delete process.env.CARONTE_PTC_TELEMETRY; else process.env.CARONTE_PTC_TELEMETRY = value;
  try { return await fn(); } finally { if (prev === undefined) delete process.env.CARONTE_PTC_TELEMETRY; else process.env.CARONTE_PTC_TELEMETRY = prev; }
}

test('aggancio: route in attempts.jsonl, output identico con router che lancia', async () => {
  await withTelemetry(undefined, async () => {
    const f = fixture();
    const opts = (extra) => ({ root: f.root, logDir: f.logDir, source: 'cli', ...extra });
    const plain = await runPlan(PLAN, opts({ router: (a) => ({ seen: a.recipeId }) }));
    const thrown = await runPlan(PLAN, opts({ router: () => { throw new Error('boom'); } }));
    const real = await runPlan(PLAN, opts());
    assert.deepStrictEqual(thrown, plain);
    assert.deepStrictEqual(real, plain);
    const recs = readAttempts(f.logDir);
    assert.equal(recs.length, 3);
    assert.deepStrictEqual(recs[0].route, { seen: 'plan' });
    assert.deepStrictEqual(recs[1].route, { error: 'router_failed' });
    assert.equal(recs[2].route.actual, 'L1');
    assert.equal(recs[2].route.suggested, 'L0');
    assert.equal(recs[2].route.agree, false);
  });
});

test('aggancio: routerConfig iniettato e telemetria off senza chiamate', async () => {
  const f = fixture();
  await withTelemetry(undefined, async () => {
    await runPlan(PLAN, { root: f.root, logDir: f.logDir, routerConfig: { marginBp: 0 } });
    assert.equal(readAttempts(f.logDir)[0].route.marginBp, 0);
  });
  for (const v of ['off', '0', 'false']) {
    const g = fixture();
    let calls = 0;
    await withTelemetry(v, async () => { await runPlan(PLAN, { root: g.root, logDir: g.logDir, router: () => { calls += 1; return {}; } }); });
    assert.equal(calls, 0);
    assert.equal(fs.existsSync(path.join(g.logDir, 'attempts.jsonl')), false);
  }
});

// ---------- guard ----------
test('sorgente: router.cjs senza ambiente, rete, processi', () => {
  const src = fs.readFileSync(path.join(ROOT, 'tools', 'ptc-local', 'router.cjs'), 'utf8');
  const rest = src.replace(/process\.env\.CARONTE_PTC_TELEMETRY\b/g, '');
  const rules = [/process\s*\.\s*env/, /process\s*\[\s*['"`]env['"`]\s*\]/, /=\s*process\s*[;,)]/];
  assert.deepStrictEqual(rules.filter((re) => re.test(rest)).map(String), []);
  assert.ok(!/process\.env/.test(src));
  assert.ok(!/child_process|\beval\s*\(|new\s+Function|require\(['"]node:(fs|net|http|https)['"]\)/.test(src));
  const lc = fs.readFileSync(path.join(ROOT, 'tools', 'ptc-local', 'ptc-local.cjs'), 'utf8');
  assert.deepStrictEqual((lc.match(/process\.env\.[A-Z_]+/g) || []), ['process.env.CARONTE_PTC_TELEMETRY']);
});

test('MCP: TOOLS invariati', () => {
  const { TOOLS } = require(path.join(ROOT, 'tools', 'ptc-local', 'ptc-mcp-server.cjs'));
  assert.deepStrictEqual(TOOLS.map((t) => t.name), ['ptc_run', 'ptc_validate']);
});
