'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const learn = require('../tools/ptc-local/learn.cjs');
const { runPlan, learnCandidates, canonical } = require('../tools/ptc-local/ptc-local.cjs');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-learn-'));
const plan = (file, pat, n) => ({ version: 1, steps: [
  { id: 'r', tool: 'readFile', args: { path: file } },
  { id: 'g', op: 'grep', from: 'r', args: { pattern: pat, max: n } },
], output: 'g' });

test('C0 costanti ed export', () => {
  assert.equal(learn.MIN_RUNS, 20);
  assert.equal(learn.MIN_SESSIONS, 3);
  assert.equal(learn.LEARN_FORMAT, 1);
});

test('C1 firma senza letterali, hash uguale per soli valori diversi', () => {
  const a = learn.signatureOf(plan('SENTINELLA_PERCORSO.txt', 'SENTINELLA_PATTERN', 7731), null);
  const b = learn.signatureOf(plan('altro/x.md', 'zzz', 5), null);
  assert.deepStrictEqual(a, b);
  assert.equal(learn.signatureHash(a), learn.signatureHash(b));
  assert.deepStrictEqual(a, { v: 1, recipe: null, steps: [
    { op: 'readFile', args: { path: 'str' }, deps: [] },
    { op: 'grep', args: { max: 'num', pattern: 'str' }, deps: [1] },
  ] });
  const s = JSON.stringify(a);
  for (const lit of ['SENTINELLA_PERCORSO', 'SENTINELLA_PATTERN', '7731']) assert.ok(!s.includes(lit));
});

test('C1 op, argomenti o dipendenze diversi cambiano hash', () => {
  const base = learn.signatureHash(learn.signatureOf(plan('a', 'b', 1), null));
  const p1 = plan('a', 'b', 1); p1.steps[1].op = 'count';
  const p2 = plan('a', 'b', 1); delete p2.steps[1].args.max;
  const p3 = plan('a', 'b', 1); delete p3.steps[1].from;
  const p4 = plan('a', 'b', 1); p4.steps[1].args.pattern = { ref: 'r' };
  for (const p of [p1, p2, p3, p4]) assert.notEqual(learn.signatureHash(learn.signatureOf(p, null)), base);
  assert.equal(learn.signatureOf(plan('a', 'b', 1), 'grep_rank').recipe, 'grep_rank');
});

const rec = (i, session, extra) => ({ attempt: 'a' + i, at: 1000 + i, status: 'ok', complete: true, session, signatureHash: 'h1', signature: { v: 1, recipe: null, steps: [] }, ...extra });
const many = (n, sessions) => Array.from({ length: n }, (_, i) => rec(i, 's' + (i % sessions)));

test('C2 countable e isRetry', () => {
  assert.equal(learn.countable(rec(1, 's')), true);
  assert.equal(learn.countable(rec(1, 's', { status: 'E_TOOL' })), false);
  assert.equal(learn.countable(rec(1, 's', { complete: false })), false);
  assert.equal(learn.countable(rec(1, 's', { signatureHash: undefined })), false);
  const fail = rec(1, 's', { status: 'E_TOOL' });
  assert.equal(learn.isRetry(fail, rec(2, 's')), true);
  assert.equal(learn.isRetry(fail, rec(2, 't')), false);
  assert.equal(learn.isRetry(rec(1, 's'), rec(2, 's')), false);
  assert.equal(learn.isRetry(fail, rec(2, 's', { signatureHash: 'h2' })), false);
});

test('C3 confini 19/20/21 e 2/3/4', () => {
  assert.deepStrictEqual(learn.candidates(many(19, 3)), []);
  assert.deepStrictEqual(learn.candidates(many(20, 3)), [{ signatureHash: 'h1', signature: { v: 1, recipe: null, steps: [] }, runs: 20, sessions: 3, firstAt: 1000, lastAt: 1019 }]);
  assert.equal(learn.candidates(many(21, 3))[0].runs, 21);
  assert.deepStrictEqual(learn.candidates(many(20, 2)), []);
  assert.equal(learn.candidates(many(20, 4))[0].sessions, 4);
  assert.deepStrictEqual(learn.candidates(many(20, 3), { minRuns: 21 }), []);
});

test('C3 sessioni null contano come esecuzioni, non come sessioni; ordine; loop di errore', () => {
  const nulls = [...many(18, 2), rec(90, null), rec(91, null)];
  assert.deepStrictEqual(learn.candidates(nulls), []);
  const loop = Array.from({ length: 20 }, (_, i) => rec(i, 's' + (i % 3), { status: i % 2 ? 'ok' : 'E_TOOL' }));
  assert.deepStrictEqual(learn.candidates(loop), []);
  const two = [...many(20, 3), ...many(22, 3).map((r, i) => ({ ...r, attempt: 'b' + i, signatureHash: 'h0' }))];
  assert.deepStrictEqual(learn.candidates(two).map((c) => [c.signatureHash, c.runs]), [['h0', 22], ['h1', 20]]);
});

test('C3 retry riusciti dopo fallimento non contano', () => {
  const rs = [];
  for (let i = 0; i < 20; i += 1) { rs.push(rec('f' + i, 's' + (i % 3), { status: 'E_TOOL' })); rs.push(rec('o' + i, 's' + (i % 3))); }
  assert.deepStrictEqual(learn.candidates(rs), []);
});

test('C6 buildTemplate solo con op ammessi', () => {
  const cand = { signatureHash: 'h', signature: { v: 1, recipe: null, steps: [{ op: 'grep', args: {}, deps: [] }] } };
  assert.deepStrictEqual(learn.buildTemplate(cand, { allowedOps: ['grep'] }), { ok: true, template: { v: 1, signatureHash: 'h', recipe: null, steps: [{ op: 'grep', args: {}, deps: [] }] } });
  assert.deepStrictEqual(learn.buildTemplate(cand, { allowedOps: ['sort'] }), { ok: false, reason: 'op_not_allowed', op: 'grep' });
});

test('C6/C7 T27 review fallita lascia registro e indice invariati; rollback', () => {
  const dir = path.join(__dirname, '..', 'tools', 'ptc-local');
  const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, f))).digest('hex');
  const { RECIPES } = require('../tools/ptc-local/recipes.cjs');
  const idx = require('../tools/ptc-local/recipe-index.cjs');
  const snap = () => ({ reg: canonical(RECIPES), idx: Object.keys(idx).sort().join(), r: sha('recipes.cjs'), i: sha('recipe-index.cjs') });
  const before = snap();
  const registry = { n: 1 }; const index = { m: [1] };
  const copy = structuredClone({ registry, index });
  const out = learn.review({ t: 1 }, { registry, index, knownCases: [1, 2], evaluate: (t, c) => c === 1 });
  assert.deepStrictEqual(out, { ok: false, failures: [{ index: 1 }], registry, index });
  assert.strictEqual(out.registry, registry);
  assert.strictEqual(out.index, index);
  assert.deepStrictEqual({ registry, index }, copy);
  assert.deepStrictEqual(snap(), before);
  const ok = learn.review({ t: 1 }, { registry, index, knownCases: [1], evaluate: () => true, revision: 4 });
  assert.deepStrictEqual(ok, { ok: true, proposal: { revision: 5, previous: copy, template: { t: 1 } } });
  assert.deepStrictEqual(learn.rollback(ok.proposal), copy);
  assert.deepStrictEqual(snap(), before);
});

test('C4/C5/C8 end-to-end: 20 esecuzioni in 3 sessioni', async () => {
  const root = tmp();
  fs.writeFileSync(path.join(root, 'f.txt'), 'uno\ndue\n');
  const logDir = path.join(root, 'log');
  const p = (n) => JSON.stringify({ version: 1, steps: [{ id: 'r', tool: 'readFile', args: { path: 'f.txt' } }], output: 'r', limits: { maxCalls: 10 + n } });
  for (let i = 0; i < 19; i += 1) await runPlan(p(i), { root, logDir, source: 'cli', session: 's' + (i % 3) });
  assert.deepStrictEqual(learnCandidates({ root, logDir }), []);
  await runPlan(p(19), { root, logDir, source: 'cli', session: 's2' });
  const c = learnCandidates({ root, logDir });
  assert.equal(c.length, 1);
  assert.equal(c[0].runs, 20);
  assert.equal(c[0].sessions, 3);
  const att = fs.readFileSync(path.join(logDir, 'attempts.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const sigs = fs.readFileSync(path.join(logDir, 'signatures.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(sigs.length, 20);
  assert.deepStrictEqual(sigs.map((s) => s.attempt), att.map((a) => a.attempt));
  assert.deepStrictEqual(Object.keys(sigs[0]), ['v', 'attempt', 'session', 'signatureHash', 'signature']);
  assert.ok(!JSON.stringify(sigs).includes('f.txt'));
  fs.appendFileSync(path.join(logDir, 'signatures.jsonl'), 'non json\n');
  assert.equal(learnCandidates({ root, logDir }).length, 1);
  fs.rmSync(root, { recursive: true, force: true });
});

test('C4 sessione CLI null e mcp = id di processo; telemetria off non scrive', async () => {
  const root = tmp();
  fs.writeFileSync(path.join(root, 'f.txt'), 'x');
  const logDir = path.join(root, 'log');
  const text = JSON.stringify({ version: 1, steps: [{ id: 'r', tool: 'readFile', args: { path: 'f.txt' } }], output: 'r' });
  await runPlan(text, { root, logDir, source: 'cli' });
  await runPlan(text, { root, logDir, source: 'mcp', session: 'ignorata' });
  await runPlan(text, { root, logDir, source: 'mcp' });
  const s = fs.readFileSync(path.join(logDir, 'signatures.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(s[0].session, null);
  assert.match(s[1].session, /^[0-9a-f]{16}$/);
  assert.equal(s[1].session, s[2].session);
  const old = process.env.CARONTE_PTC_TELEMETRY;
  process.env.CARONTE_PTC_TELEMETRY = 'off';
  try {
    const l2 = path.join(root, 'log2');
    await runPlan(text, { root, logDir: l2, source: 'cli' });
    assert.equal(fs.existsSync(path.join(l2, 'signatures.jsonl')), false);
  } finally { if (old === undefined) delete process.env.CARONTE_PTC_TELEMETRY; else process.env.CARONTE_PTC_TELEMETRY = old; }
  fs.rmSync(root, { recursive: true, force: true });
});

const sigSteps = (steps) => learn.signatureOf({ steps }, null).steps;
const O = (extra) => ({ op: 'o', ...extra });

test('M tipi degli argomenti', () => {
  const [s] = sigSteps([{ id: 'a', op: 'o', args: { a: { ref: 'z' }, b: { ref: 'z', x: 1 }, c: { x: 1 }, d: {}, e: 's', f: 3, g: null, h: true, i: [1] } }]);
  assert.deepStrictEqual(s, { op: 'o', args: { a: 'ref', b: 'obj', c: 'obj', d: 'obj', e: 'str', f: 'num', g: 'null', h: 'bool', i: 'arr' }, deps: [] });
});

test('M op e argomenti di passo', () => {
  assert.deepStrictEqual(sigSteps([{ id: 'a', tool: 't', args: { a: 1 }, values: [1], path: 'x', as: 'q', each: 'zz' }]),
    [{ op: 't', args: { a: 'num', path: 'str', values: 'arr' }, deps: [] }]);
  assert.deepStrictEqual(sigSteps([{ op: 5, tool: 't' }, { op: 'p', tool: 't' }, { id: 'v', args: 's' }]),
    [{ op: 't', args: {}, deps: [] }, { op: 'p', args: {}, deps: [] }, { op: 'values', args: {}, deps: [] }]);
});

test('M dipendenze', () => {
  const d = (steps) => sigSteps(steps).map((s) => s.deps);
  assert.deepStrictEqual(d([{ id: 'a', op: 'o' }, O({ id: 'b', from: 'a' }), O({ id: 'c', each: 'a' }), O({ id: 'd', each: 5, args: { x: { ref: 'a.zz' } } })]), [[], [1], [2], [3]]);
  assert.deepStrictEqual(d([{ id: '5', op: 'o' }, O({ id: 'e', each: 5 })]), [[], []]);
  assert.deepStrictEqual(d([O({ id: 'p', from: 'q' }), O({ id: 'q', from: 'q' })]), [[], []]);
  assert.deepStrictEqual(d([O({ id: 'a' }), O({ id: 'b' }), O({ id: 'c' }), O({ id: 'd', from: ['a', 'c'] })]), [[], [], [], [1, 3]]);
  assert.deepStrictEqual(d([O({ id: 'a' }), O({ id: 'b', from: ['a', 'a.x'], args: { r: { ref: 'a' } } })]), [[], [1]]);
  assert.deepStrictEqual(d([O({ id: 'a' }), O({ id: 'b' }), O({ id: 'c' }), O({ id: 'd', args: { x: { ref: 'a.b' }, y: { ref: 'c' }, z: [{ ref: 'b' }], w: { q: { ref: 'b.k' } }, p: 'lit', n: 5, nl: null, r5: { ref: 5 } } })]), [[], [], [], [1, 2, 3]]);
  assert.deepStrictEqual(d([O({ id: 'a' }), O({ id: 'b', args: { r5: { ref: 5 } } })]), [[], []]);
});

test('M mappa id e piano degenerato', () => {
  assert.deepStrictEqual(sigSteps([{ op: 'o' }, O({ id: 5 }), O({ id: 'x', from: '5' }), O({ id: 'y', from: 'undefined' })]).map((s) => s.deps), [[], [], [], []]);
  const empty = { v: 1, recipe: null, steps: [] };
  for (const p of [null, 5, 'x', { steps: 'x' }, {}]) assert.deepStrictEqual(learn.signatureOf(p, null), empty);
  assert.deepStrictEqual(learn.signatureOf({ steps: [] }, 5), empty);
});

const R = (hash, session, at, extra) => ({ status: 'ok', complete: true, signatureHash: hash, signature: { v: 1 }, session, at, ...extra });
const one = { minRuns: 1, minSessions: 1 };

test('M conteggio e retry', () => {
  assert.deepStrictEqual(learn.candidates([null, 5, 'x', { status: 'ok', complete: true, signature: {} }, R('h', 's', 1)], one).map((c) => c.runs), [1]);
  assert.deepStrictEqual(learn.candidates([R('h', 's', 1, { status: 'E' }), R('h', 's', 2)], one), []);
  assert.deepStrictEqual(learn.candidates([R('h', 'A', 1, { status: 'E' }), R('h', 'B', 2)], one), [{ signatureHash: 'h', signature: { v: 1 }, runs: 1, sessions: 1, firstAt: 2, lastAt: 2 }]);
  assert.deepStrictEqual(learn.candidates([R('h', 's', 1, { status: 'E' }), R('g', 's', 2), R('h', 's', 3)], one).map((c) => c.signatureHash), ['g']);
  assert.deepStrictEqual(learn.candidates([R('h', null, 1, { status: 'E' }), R('h', null, 2)], one), []);
  assert.deepStrictEqual(learn.candidates([R('h', null, 1), R('h', null, 2)], { minRuns: 2, minSessions: 0 }).map((c) => [c.runs, c.sessions]), [[2, 0]]);
  assert.equal(learn.candidates([R('h', null, 1, { status: 'E' }), R('h', 'null', 2)], one)[0].runs, 1);
  assert.deepStrictEqual(learn.candidates([R('h', 's', 1), R('h', 's', 2, { status: 'E' }), R('h', 's', 3)], one).map((c) => c.runs), [1]);
});

test('M chiave retry e ordine per runs', () => {
  assert.deepStrictEqual(learn.candidates([R('X', 'A', 1, { status: 'E' }), R('X', 'B', 2), R('Y', 'B', 3)], one).map((c) => c.signatureHash), ['X', 'Y']);
  assert.deepStrictEqual(learn.candidates([R('X', 'A', 1, { status: 'E' }), R('Y', 'A', 2)], one).map((c) => c.signatureHash), ['Y']);
  assert.deepStrictEqual(learn.candidates([R('p', 's', 1), R('q', 's', 2), R('q', 's', 3), R('r', 's', 4), R('r', 's', 5), R('r', 's', 6)], one).map((c) => c.signatureHash), ['r', 'q', 'p']);
  assert.deepStrictEqual(learn.candidates([R('r', 's', 4), R('r', 's', 5), R('r', 's', 6), R('q', 's', 2), R('q', 's', 3), R('p', 's', 1)], one).map((c) => c.signatureHash), ['r', 'q', 'p']);
  assert.deepStrictEqual(learn.candidates([R('b', 's', 1), R('b', 's', 2), R('a', 's', 3), R('a', 's', 4)], one).map((c) => c.signatureHash), ['a', 'b']);
});

test('M retry con record intercalati', () => {
  const c = learn.candidates([R('X', 'A', 1, { status: 'E' }), R('Y', 'B', 2), R('X', 'A', 3)], one);
  assert.deepStrictEqual(c.map((x) => [x.signatureHash, x.runs]), [['Y', 1]]);
  const e = learn.candidates([R('X', 'A', 1, { status: 'E' }), R('X', 'B', 2), R('X', 'A', 3)], one);
  assert.deepStrictEqual(e.map((x) => [x.signatureHash, x.runs, x.sessions]), [['X', 1, 1]]);
  const d = learn.candidates([R('X', 'A', 1, { status: 'E' }), R('Y', 'A', 2), R('X', 'A', 3)], one);
  assert.deepStrictEqual(d.map((x) => [x.signatureHash, x.runs]), [['Y', 1]]);
});

test('M first/last e ordinamento', () => {
  const c = learn.candidates([R('h', 's', 50), R('h', 's', 10), R('h', 's', 30), R('h', 's', 'x'), R('h', 's', undefined)], one);
  assert.deepStrictEqual(c, [{ signatureHash: 'h', signature: { v: 1 }, runs: 5, sessions: 1, firstAt: 10, lastAt: 50 }]);
  assert.deepStrictEqual(learn.candidates([R('h', 's', 'x')], one)[0].firstAt, null);
  assert.deepStrictEqual(learn.candidates([R('h', 's', 0), R('h', 's', 0)], one)[0].lastAt, 0);
  const recs = [R('b', 's', 1), R('a', 's', 1), R('c', 's', 1)];
  assert.deepStrictEqual(learn.candidates(recs, one).map((x) => x.signatureHash), ['a', 'b', 'c']);
  assert.deepStrictEqual(learn.candidates([...recs].reverse(), one).map((x) => x.signatureHash), ['a', 'b', 'c']);
  assert.deepStrictEqual(learn.candidates([R('a', 's', 1), R('z', 's', 1), R('z', 's', 1)], one).map((x) => x.signatureHash), ['z', 'a']);
  assert.deepStrictEqual(learn.candidates([R('a', 's', 1), R('z', 's', 1), R('z', 's', 1)].reverse(), one).map((x) => x.signatureHash), ['z', 'a']);
});

test('M soglie esplicite e predefinite', () => {
  const five = Array.from({ length: 5 }, (_, i) => R('h', 's' + (i % 2), i));
  assert.equal(learn.candidates(five, { minRuns: 5, minSessions: 2 }).length, 1);
  assert.equal(learn.candidates(five, { minRuns: 6, minSessions: 2 }).length, 0);
  assert.equal(learn.candidates(five, { minRuns: 5, minSessions: 3 }).length, 0);
  assert.equal(learn.candidates(many(20, 3), null).length, 1);
  assert.equal(learn.candidates(many(20, 3), {}).length, 1);
  assert.equal(learn.candidates(many(19, 3), undefined).length, 0);
  assert.deepStrictEqual(learn.candidates(undefined), []);
  assert.deepStrictEqual(learn.candidates('x'), []);
});

test('M buildTemplate', () => {
  const nos = { ok: false, reason: 'no_signature' };
  for (const c of [undefined, null, {}, { signature: null }, { signature: { steps: 'x' } }, { signature: [] }]) assert.deepStrictEqual(learn.buildTemplate(c, { allowedOps: ['x'] }), nos);
  const sig = { v: 1, recipe: 'r', steps: [{ op: 'g', args: {}, deps: [] }] };
  const t = learn.buildTemplate({ signature: sig }, { allowedOps: ['g'] });
  assert.deepStrictEqual(t, { ok: true, template: { v: 1, signatureHash: learn.signatureHash(sig), recipe: 'r', steps: sig.steps } });
  assert.notStrictEqual(t.template.steps, sig.steps);
  assert.deepStrictEqual(learn.buildTemplate({ signature: { v: 1, recipe: null, steps: [] }, signatureHash: 'H' }), { ok: true, template: { v: 1, signatureHash: 'H', recipe: null, steps: [] } });
  assert.deepStrictEqual(learn.buildTemplate({ signature: sig }), { ok: false, reason: 'op_not_allowed', op: 'g' });
});

test('M review: fallimenti e revisione', () => {
  const registry = { a: 1 }; const index = { b: 2 };
  const ev = (t, c) => { if (c === 'throw') throw new Error('x'); return c; };
  const bad = learn.review({ t: 1 }, { registry, index, knownCases: [true, 'throw', 1, 'x', false], evaluate: ev });
  assert.deepStrictEqual(bad, { ok: false, failures: [{ index: 1 }, { index: 2 }, { index: 3 }, { index: 4 }], registry, index });
  const rev = (revision) => learn.review({ t: 1 }, { registry, index, revision }).proposal;
  assert.deepStrictEqual(rev(0), { revision: 1, previous: { registry, index }, template: { t: 1 } });
  assert.equal(rev(undefined).revision, 1);
  assert.equal(rev(5).revision, 6);
  assert.equal(rev(2.5).revision, 1);
  assert.equal(rev('3').revision, 1);
  assert.equal(rev(null).revision, 1);
  assert.deepStrictEqual(learn.review({ t: 1 }, { registry, index, knownCases: 'x', evaluate: () => false }).ok, true);
  const tpl = { t: { u: 1 } };
  const p = learn.review(tpl, { registry, index }).proposal;
  assert.notStrictEqual(p.template, tpl);
  assert.notStrictEqual(p.previous.registry, registry);
  assert.deepStrictEqual(learn.review({ t: 1 }).proposal, { revision: 1, previous: { registry: undefined, index: undefined }, template: { t: 1 } });
});

test('C8 guard di sorgente', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'tools', 'ptc-local', 'learn.cjs'), 'utf8').replace(/\/\/.*$/gm, '');
  assert.ok(!/\bprocess\b|require\(['"]node:fs|require\(['"]fs|child_process|\beval\b|\bFunction\b|import\(/.test(src));
  const main = fs.readFileSync(path.join(__dirname, '..', 'tools', 'ptc-local', 'ptc-local.cjs'), 'utf8');
  assert.deepStrictEqual(main.match(/process\.env\.[A-Z_]+/g), ['process.env.CARONTE_PTC_TELEMETRY']);
});
