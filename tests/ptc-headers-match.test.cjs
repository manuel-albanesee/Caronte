'use strict';
// file_headers con match e --cases del benchmark live (fase 01_filtro).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const TOOLS = path.join(__dirname, '..', 'tools', 'ptc-local');
const { runPlan, EXIT } = require(path.join(TOOLS, 'ptc-local.cjs'));
const live = require(path.join(__dirname, '..', 'tools', 'ptc-bench', 'live-v3.cjs'));

function mk(files) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-hm-')));
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}
const run = (root, r) => runPlan(JSON.stringify(r), { root, useWorker: false });
const val = async (root, r) => JSON.parse((await run(root, r)).stdout);
const hdr = (extra) => ({ recipe: 'file_headers', glob: 'a/*.txt', ...extra });

test('match: filtra tra le prime lines righe, confine a lines e lines+1', async () => {
  const root = mk({ 'a/1.txt': 'x\nK2\nK3\nK4\n' });
  const two = await val(root, hdr({ lines: 2, match: '^K' }));
  assert.deepStrictEqual(two.data, [['a/1.txt', ['K2']]]);
  const three = await val(root, hdr({ lines: 3, match: '^K' }));
  assert.deepStrictEqual(three.data, [['a/1.txt', ['K2', 'K3']]]);
});

test('match: BOM e CRLF normalizzati, [] senza corrispondenze', async () => {
  const root = mk({ 'a/1.txt': '\uFEFFname: a\r\nmodel: b\r\n', 'a/2.txt': 'niente\n' });
  const v = await val(root, hdr({ lines: 2, match: '^(name|model):$|^name: a$' }));
  assert.deepStrictEqual(v.data, [['a/1.txt', ['name: a']], ['a/2.txt', []]]);
});

test('match: E_SCHEMA per 5, "" e null; regex non valida come multi_grep', async () => {
  const root = mk({ 'a/1.txt': 'x\n' });
  for (const m of [5, '', null]) assert.equal((await run(root, hdr({ match: m }))).exitCode, EXIT.E_SCHEMA, String(m));
  const bad = await run(root, hdr({ match: '(' }));
  const ref = await run(root, { recipe: 'multi_grep', patterns: ['('], glob: 'a/*.txt' });
  assert.notEqual(bad.exitCode, 0);
  assert.equal(bad.exitCode, ref.exitCode);
});

test('senza match: uscita identica e args del piano senza la chiave', async () => {
  const root = mk({ 'a/1.txt': 'x\ny\n' });
  const a = await run(root, hdr({ lines: 2 }));
  const b = await run(root, hdr({ lines: 2, match: '.' }));
  assert.deepStrictEqual(JSON.parse(a.stdout).data, [['a/1.txt', ['x', 'y']]]);
  assert.deepStrictEqual(JSON.parse(b.stdout).data, [['a/1.txt', ['x', 'y']]]);
  const { RECIPES } = require(path.join(TOOLS, 'recipes.cjs'));
  assert.ok(RECIPES.file_headers.args.includes('match'));
  const { compileRecipe } = require(path.join(TOOLS, 'compile-recipe.cjs'));
  const withM = compileRecipe(hdr({ match: 'x' }));
  const without = compileRecipe(hdr({}));
  assert.equal(withM.ok, true);
  assert.equal(without.ok, true);
  assert.equal(withM.args.match, 'x');
  assert.ok(!Object.hasOwn(without.args, 'match'));
});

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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v3cases-'));
  const stub = path.join(dir, 'claude-stub.cjs');
  fs.writeFileSync(stub, STUB);
  const logs = [];
  const calls = { install: 0 };
  const over = {
    env: { ...process.env, PTC_BENCH_V3_LIVE: '1', PTC_BENCH_CLAUDE: stub, PTC_PROMPT_LOG: path.join(dir, 'prompts.log') },
    install: async () => { calls.install += 1; }, tmpRoot: dir, log: (m) => logs.push(m),
  };
  return { dir, over, logs, calls, out: path.join(dir, 'res', 'results.json') };
}
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const go = (s, extra) => live.runLive(['run', '--out', s.out, '--budget-usd', '5', ...extra], s.over);

test('--cases: rifiuti con exit 2 senza avviare claude', async () => {
  const bads = [
    ['--cases', 'B01'], // senza profilo
    ['--profile', 'lettura', '--cases', 'B09'],
    ['--profile', 'lettura', '--cases', ''],
    ['--profile', 'lettura', '--cases', 'B01,B01'],
    ['--profile', 'lettura', '--cases', 'B02,B01'],
    ['--profile', 'lettura', '--suite', 'reali', '--cases', 'B01'],
  ];
  for (const extra of bads) {
    const s = setup();
    assert.equal(await go(s, extra), 2, extra.join(' '));
    assert.equal(s.calls.install, 0);
    assert.ok(!fs.existsSync(s.out));
  }
});

test('--cases: un solo caso, meta.cases, planned ridotto, warm-up sul primo scelto', async () => {
  const s = setup();
  assert.equal(await go(s, ['--profile', 'lettura', '--cases', 'B03']), 0, s.logs.join('\n'));
  const res = read(s.out);
  assert.deepStrictEqual(res.meta.cases, ['B03']);
  assert.equal(res.meta.planned, 6);
  assert.equal(res.rows.length, 6);
  assert.ok(res.rows.every((r) => r.scenario === 'B03'));
  assert.equal(res.meta.warmup.length, 2);
  const lines = fs.readFileSync(path.join(s.dir, 'prompts.log'), 'utf8').trim().split('\n');
  assert.equal(lines.length, 8);
  const sum = live.summaryLines(res).join('\n');
  assert.ok(sum.includes('B03'));
  assert.ok(!sum.includes('B01'));
});

test('--cases: primo caso scelto diverso dal primo della suite, due casi', async () => {
  const s = setup();
  assert.equal(await go(s, ['--profile', 'bash', '--cases', 'B02,B04']), 0, s.logs.join('\n'));
  const res = read(s.out);
  assert.deepStrictEqual(res.meta.cases, ['B02', 'B04']);
  assert.equal(res.meta.planned, 12);
  assert.deepStrictEqual([...new Set(res.rows.map((r) => r.scenario))].sort(), ['B02', 'B04']);
  const sum = live.summaryLines(res).join('\n');
  assert.ok(sum.includes('B02') && sum.includes('B04'));
  assert.ok(!sum.includes('B01') && !sum.includes('B03'));
});

test('--cases: senza il flag meta.cases e assente', async () => {
  const s = setup();
  assert.equal(await go(s, ['--profile', 'lettura', '--reps', '3']), 0, s.logs.join('\n'));
  assert.equal(read(s.out).meta.cases, undefined);
});

test('--cases: --resume conserva i casi e completa il piano', async () => {
  const s = setup();
  assert.equal(await live.runLive(['run', '--out', s.out, '--budget-usd', '0.05', '--profile', 'lettura', '--cases', 'B04'], s.over), 0);
  const first = read(s.out);
  assert.ok(first.rows.length < 6);
  assert.equal(await live.runLive(['run', '--out', s.out, '--budget-usd', '5', '--resume'], s.over), 0, s.logs.join('\n'));
  const res = read(s.out);
  assert.deepStrictEqual(res.meta.cases, ['B04']);
  assert.equal(res.rows.length, 6);
  assert.ok(res.rows.every((r) => r.scenario === 'B04'));
});

test('checkResults: cases validi per la suite reali non producono motivi su cases', () => {
  const meta = {
    runId: 'x', model: 'm', seed: 1, planned: 6, budgetUsd: 1, spentUsd: 0, startedAt: '2026-01-01T00:00:00Z', claudeVersion: '1',
    live: true, stub: false, stoppedForBudget: false,
    suite: 'reali', profile: 'lettura', reps: 3, cases: ['R4'],
    warmup: [{ variant: 'A', costUsd: 0 }, { variant: 'C', costUsd: 0 }],
  };
  const v = live.checkResults({ meta, rows: [] });
  assert.ok(!v.reasons.some((r) => /^schema:/.test(r)), JSON.stringify(v.reasons));
  assert.ok(!v.reasons.some((r) => /cases/.test(r)), JSON.stringify(v.reasons));
});

test('checkResults: casi estranei, duplicati o fuori ordine sono rifiutati', async () => {
  const s = setup();
  assert.equal(await go(s, ['--profile', 'lettura', '--cases', 'B02,B03']), 0, s.logs.join('\n'));
  const base = read(s.out);
  const mark = (cases) => ({ ...base, meta: { ...base.meta, live: true, stub: false, cases } });
  assert.equal(live.checkResults(mark(['B02', 'B03'])).ok, true, JSON.stringify(live.checkResults(mark(['B02', 'B03'])).reasons));
  for (const cases of [['B09'], ['B03', 'B02'], ['B02', 'B02'], [], 'B02', ['B02'], ['B01', 'B02', 'B03']]) {
    assert.equal(live.checkResults(mark(cases)).ok, false, JSON.stringify(cases));
  }
});
