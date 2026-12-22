'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const live = require(path.join(__dirname, '..', 'tools', 'ptc-bench', 'live-v3.cjs'));
const real = require(path.join(__dirname, '..', 'tools', 'ptc-bench', 'real-cases.cjs'));

const STUB = `
const a = process.argv.slice(2);
if (a.includes('--version')) { console.log('stub 1.0'); process.exit(0); }
if (process.env.PTC_PROMPT_LOG) require('fs').appendFileSync(process.env.PTC_PROMPT_LOG, JSON.stringify(a) + '\\n');
const c = a.includes('--mcp-config');
const out = (o) => console.log(JSON.stringify(o));
out({ type: 'system', subtype: 'init', session_id: 's-' + process.pid, tools: c ? ['Read', 'mcp__ptc__ptc_run'] : ['Read'] });
out({ type: 'result', is_error: false, result: '[]', total_cost_usd: c ? 0.01 : 0.02, num_turns: 2, modelUsage: {}, permission_denials: [] });
`;

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v3prof-'));
  const stub = path.join(dir, 'claude-stub.cjs');
  fs.writeFileSync(stub, STUB);
  const logs = [];
  const over = { env: { ...process.env, PTC_BENCH_V3_LIVE: '1', PTC_BENCH_CLAUDE: stub }, install: async () => {}, tmpRoot: dir, log: (m) => logs.push(m) };
  return { dir, over, logs, out: path.join(dir, 'res', 'results.json') };
}
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
// check-results rifiuta giustamente stub=true: si marca il risultato come reale prima del controllo.
const asLive = (r) => ({ ...r, meta: { ...r.meta, live: true, stub: false } });
const markLive = (f) => fs.writeFileSync(f, JSON.stringify(asLive(read(f))));
const run = (s, extra) => live.runLive(['run', '--out', s.out, '--budget-usd', '5', ...extra], s.over);
const arg = (a, k) => a[a.indexOf(k) + 1];

test('planLive: reps parametrico, default 3', () => {
  assert.equal(live.planLive(1).length, 24);
  assert.equal(live.planLive(1, 'sintetici', 4).length, 32);
  assert.deepEqual(live.planLive(1, 'sintetici', 3), live.planLive(1));
});

test('SUITES.reali deriva da CASE_IDS (R1..R8 oggi)', () => {
  assert.equal(live.planLive(1, 'reali').length, real.CASE_IDS.length * 6);
});

test('promptFor con profilo: uguale per A e C, senza PTC_HINT', () => {
  for (const p of ['lettura', 'bash']) {
    assert.equal(live.promptFor('B01', 'C', p), live.promptFor('B01', 'A'));
    assert.ok(!live.promptFor('B01', 'C', p).includes('mcp__ptc__ptc_run'));
  }
  assert.ok(live.promptFor('B01', 'C').includes('mcp__ptc__ptc_run'));
});

test('claudeArgs: storico senza profilo, lettura con --tools, bash senza --tools', () => {
  const hist = live.claudeArgs('A', 'P');
  assert.ok(!hist.includes('--tools'));
  assert.equal(arg(hist, '--allowedTools'), 'Read,Grep,Glob');
  const la = live.claudeArgs('A', 'P', 'lettura');
  assert.equal(arg(la, '--tools'), 'Read,Grep,Glob');
  assert.equal(arg(la, '--allowedTools'), 'Read,Grep,Glob');
  assert.ok(!la.includes('--mcp-config'));
  const lc = live.claudeArgs('C', 'P', 'lettura');
  assert.equal(arg(lc, '--mcp-config'), '.mcp.json');
  assert.equal(arg(lc, '--allowedTools'), 'Read,Grep,Glob,mcp__ptc__ptc_run,mcp__ptc__ptc_validate');
  const ba = live.claudeArgs('A', 'P', 'bash');
  assert.ok(!ba.includes('--tools'));
  assert.equal(arg(ba, '--allowedTools'), 'Read,Grep,Glob,Bash');
  const bc = live.claudeArgs('C', 'P', 'bash');
  assert.equal(arg(bc, '--allowedTools'), 'Read,Grep,Glob,mcp__ptc__ptc_run,mcp__ptc__ptc_validate,Bash');
  assert.equal(arg(bc, '--mcp-config'), '.mcp.json');
});

test('CLI: profilo o reps non validi danno uscita 2', async () => {
  for (const extra of [['--profile', 'x'], ['--reps', '4'], ['--profile', 'bash', '--reps', '2'], ['--profile', 'bash', '--reps', '7'], ['--profile', 'bash', '--reps', '3.5'], ['--profile', 'bash', '--reps', '']]) {
    const s = setup();
    assert.equal(await run(s, extra), 2, extra.join(' '));
    assert.ok(!fs.existsSync(s.out));
  }
});

test('run con profilo lettura: 24 righe, 2 warm-up, spesa 0.39, summary e check-results', async () => {
  const s = setup();
  assert.equal(await run(s, ['--profile', 'lettura']), 0);
  const res = read(s.out);
  assert.equal(res.rows.length, 24);
  assert.equal(res.meta.profile, 'lettura');
  assert.equal(res.meta.reps, 3);
  assert.equal(res.meta.planned, 24);
  assert.deepEqual(res.meta.warmup.map((w) => [w.variant, w.costUsd]), [['A', 0.02], ['C', 0.01]]);
  assert.ok(Math.abs(res.meta.spentUsd - 0.39) < 1e-9);
  const lines = live.summaryLines(res);
  assert.ok(lines.includes('- B01 mediana costUsd: A 0.0200, C 0.0100'));
  assert.ok(lines.some((l) => l.startsWith('- profilo: lettura, ')));
  markLive(s.out);
  assert.equal(await live.runLive(['check-results', '--in', s.out], s.over), 0, s.logs.join('\n'));
});

test('check-results con profilo: rifiuta warmup, spesa, reps e profilo incoerenti', async () => {
  const s = setup();
  await run(s, ['--profile', 'bash']);
  const base = asLive(read(s.out));
  const bad = (mut) => { const r = JSON.parse(JSON.stringify(base)); mut(r.meta); return live.checkResults(r); };
  assert.equal(live.checkResults(base).ok, true);
  assert.equal(bad((m) => { m.warmup[0].costUsd = 'x'; }).ok, false);
  assert.equal(bad((m) => { m.warmup[0].costUsd = -0.01; m.spentUsd -= 0.03; }).ok, false);
  assert.equal(bad((m) => { m.planned += 1; }).ok, false);
  assert.equal(bad((m) => { m.planned -= 1; }).ok, false);
  assert.equal(bad((m) => { delete m.warmup; }).ok, false);
  assert.equal(bad((m) => { m.warmup = [m.warmup[0], m.warmup[0]]; }).ok, false);
  assert.equal(bad((m) => { m.warmup[1].costUsd = -1; }).ok, false);
  assert.equal(bad((m) => { m.spentUsd += 1; }).ok, false);
  assert.equal(bad((m) => { m.reps = 7; }).ok, false);
  assert.equal(bad((m) => { m.reps = 4; }).ok, false);
  assert.equal(bad((m) => { m.profile = 'zzz'; }).ok, false);
});

test('budget 0.1: si ferma e check-results passa; resume non ripete il warm-up', async () => {
  const s = setup();
  assert.equal(await live.runLive(['run', '--out', s.out, '--budget-usd', '0.1', '--profile', 'lettura'], s.over), 0);
  const res = read(s.out);
  assert.equal(res.meta.stoppedForBudget, true);
  assert.ok(res.rows.length < 24);
  markLive(s.out);
  assert.equal(await live.runLive(['check-results', '--in', s.out], s.over), 0, s.logs.join('\n'));
  const w = JSON.stringify(res.meta.warmup);
  assert.equal(await live.runLive(['run', '--out', s.out, '--budget-usd', '5', '--resume'], s.over), 0);
  const fin = read(s.out);
  assert.equal(JSON.stringify(fin.meta.warmup), w);
  assert.equal(fin.rows.length, 24);
  assert.equal(fin.meta.profile, 'lettura');
  assert.ok(Math.abs(fin.meta.spentUsd - 0.39) < 1e-9);
});

test('reps 4 con profilo bash: 32 righe pianificate', async () => {
  const s = setup();
  assert.equal(await live.runLive(['run', '--out', s.out, '--budget-usd', '0.05', '--profile', 'bash', '--reps', '4'], s.over), 0);
  assert.equal(read(s.out).meta.planned, 32);
  assert.equal(read(s.out).meta.reps, 4);
});

function costRow(scenario, variant, costUsd, block) {
  return { block, scenario, size: 1, variant, rep: 0, position: 0, seed: 1, exact: true, answer: [], discard: null, costUsd, numTurns: 1, modelEquivalent: 1, retries: 0, ptcRun: { recipe: 0, freePlan: 0 } };
}

function costResults(withWarmup) {
  const rows = [
    ['B01', 'A', 0.01], ['B01', 'A', 0.05], ['B01', 'A', 0.03], ['B01', 'A', null], ['B01', 'C', 0.2], ['B01', 'C', 0.4],
    ['B02', 'A', 0.1], ['B02', 'A', 0.2], ['B02', 'C', 0.6], ['B02', 'C', 0.5], ['B02', 'C', 0.9], ['B04', 'A', 0.02],
  ].map(([s, v, c], i) => costRow(s, v, c, i));
  const meta = { seed: 1, planned: rows.length, spentUsd: 1, suite: 'sintetici', profile: 'bash', reps: 3 };
  if (withWarmup) meta.warmup = [{ variant: 'A' }, { variant: 'C' }];
  return { meta, rows };
}

test('summaryLines con profilo: mediane costUsd per caso e variante, n/d senza dati', () => {
  const lines = live.summaryLines(costResults(false));
  assert.ok(lines.includes('- B01 mediana costUsd: A 0.0300, C 0.3000'), lines.join('\n'));
  assert.ok(lines.includes('- B02 mediana costUsd: A 0.1500, C 0.6000'), lines.join('\n'));
  assert.ok(lines.includes('- B03 mediana costUsd: A n/d, C n/d'));
  assert.ok(lines.includes('- B04 mediana costUsd: A 0.0200, C n/d'));
});

test('summaryLines con profilo: warm-up scartati 0 senza meta.warmup, 2 con', () => {
  assert.ok(live.summaryLines(costResults(false)).includes('- profilo: bash, reps 3, warm-up scartati 0'));
  assert.ok(live.summaryLines(costResults(true)).includes('- profilo: bash, reps 3, warm-up scartati 2'));
});

test('checkResults: warmup a costo 0 accettato, suite reali con piano corretto', () => {
  const meta = {
    runId: 'x', model: 'm', seed: 1, planned: 48, budgetUsd: 5, spentUsd: 0, startedAt: 't', claudeVersion: 'v', live: true, stub: false,
    stoppedForBudget: false, suite: 'reali', profile: 'bash', reps: 3, warmup: [{ variant: 'A', costUsd: 0 }, { variant: 'C', costUsd: 0 }],
  };
  const reasons = live.checkResults({ meta, rows: [] }).reasons;
  assert.ok(!reasons.some((r) => /planned diverso|warmup/.test(r)), reasons.join('\n'));
});

test('reps 6 e reps 4: CLI e checkResults accettano, il piano usa le reps del profilo', async () => {
  const s6 = setup();
  assert.equal(await run(s6, ['--profile', 'bash', '--reps', '6']), 0);
  assert.equal(read(s6.out).rows.length, 48);
  const r6 = live.checkResults(asLive(read(s6.out)));
  assert.equal(r6.ok, true, r6.reasons.join('\n'));
  const s4 = setup();
  assert.equal(await run(s4, ['--profile', 'lettura', '--reps', '4']), 0);
  const r4 = asLive(read(s4.out));
  const ok4 = live.checkResults(r4);
  assert.equal(ok4.ok, true, ok4.reasons.join('\n'));
  const noProfile = JSON.parse(JSON.stringify(r4));
  delete noProfile.meta.profile;
  assert.ok(live.checkResults(noProfile).reasons.some((m) => /estranea al piano/.test(m)));
  const bad = JSON.parse(JSON.stringify(r4));
  bad.meta.reps = 7;
  const res7 = live.checkResults(bad);
  assert.ok(res7.reasons.includes('meta.reps non valido'));
  assert.ok(res7.reasons.some((m) => /estranea al piano/.test(m)));
});

test('senza profilo con meta.reps 4: il piano resta a 3 ripetizioni', async () => {
  const s = setup();
  assert.equal(await run(s, []), 0);
  const res = asLive(read(s.out));
  res.meta.reps = 4;
  assert.equal(live.checkResults(res).ok, true);
});

test('warm-up: le prime due sessioni usano il primo caso della suite', async () => {
  const s = setup();
  const log = path.join(s.dir, 'prompts.log');
  s.over.env.PTC_PROMPT_LOG = log;
  assert.equal(await run(s, ['--profile', 'lettura']), 0);
  const calls = fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(calls.length, 26);
  assert.ok(calls[0].includes(live.promptFor('B01', 'A', 'lettura')));
  assert.ok(calls[1].includes(live.promptFor('B01', 'C', 'lettura')));
  assert.ok(!calls[0].includes('--mcp-config'));
  assert.ok(calls[1].includes('--mcp-config'));
});

test('senza profilo: nessun warm-up, meta storico e summary senza righe di profilo', async () => {
  const s = setup();
  assert.equal(await run(s, []), 0);
  const res = read(s.out);
  assert.equal(res.meta.warmup, undefined);
  assert.equal(res.meta.profile, undefined);
  assert.ok(Math.abs(res.meta.spentUsd - 0.36) < 1e-9);
  assert.ok(!live.summaryLines(res).some((l) => l.includes('profilo') || l.includes('mediana costUsd')));
  assert.equal(live.checkResults(asLive(res)).ok, true);
});
