'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const live = require(path.join(__dirname, '..', 'tools', 'ptc-bench', 'live-v3.cjs'));
const scen = require(path.join(__dirname, '..', 'tools', 'ptc-bench', 'scenarios-v3.cjs'));

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const oracle = (id, seed, size) => scen.SCENARIOS[id].oracle(scen.SCENARIOS[id].generate(seed, size).spec);

const STUB = `
const a = process.argv.slice(2);
if (a.includes('--version')) {
  const vm = process.env.STUB_VERSION_MODE || '';
  if (vm === 'empty') process.exit(0);
  if (vm === 'multi') { console.log('stub 2.0'); console.log('secondo'); process.exit(0); }
  console.log(vm === 'fail' ? 'v9' : 'stub 1.0');
  process.exit(vm === 'fail' ? 3 : 0);
}
const c = a.includes('--mcp-config');
const mode = process.env.STUB_MODE || '';
const out = (o) => console.log(JSON.stringify(o));
let tools = c ? ['Read', 'mcp__ptc__ptc_run', 'mcp__ptc__ptc_validate'] : ['Read', 'Grep'];
if (mode === 'badinit') tools = c ? ['Read'] : ['Read', 'mcp__ptc__ptc_run'];
out({ type: 'system', subtype: 'init', session_id: 's-' + process.pid + '-' + Date.now(), tools });
if (c) {
  out({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'mcp__ptc__ptc_run', input: { plan: JSON.stringify({ recipe: 'r1' }) } }] } });
  out({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'E_BAD_PLAN x' }] } });
  out({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't2', name: 'mcp__ptc__ptc_run', input: { plan: '{"steps":[]}' } }] } });
}
if (mode === 'rmroot') { const d = process.cwd(); process.chdir(require('os').tmpdir()); require('fs').rmSync(d, { recursive: true, force: true }); }
if (mode === 'crash') process.exit(3);
const text = mode === 'garbage' ? 'nessun json' : (process.env.STUB_ANSWER || '[]');
if (mode === 'maxturns') out({ type: 'result', subtype: 'error_max_turns', is_error: true, total_cost_usd: 0.1, num_turns: 12 });
else out({ type: 'result', is_error: false, result: text, total_cost_usd: Number(process.env.STUB_COST || 0.1), num_turns: 2,
  modelUsage: { m: { inputTokens: 10, outputTokens: 5, cacheCreationInputTokens: 100, cacheReadInputTokens: 1000 } }, permission_denials: [1, 2] });
`;

function setup(extraEnv) {
  const dir = tmp('v3live-');
  const stub = path.join(dir, 'claude-stub.cjs');
  fs.writeFileSync(stub, STUB);
  const logs = [];
  const over = {
    env: { ...process.env, PTC_BENCH_V3_LIVE: '1', PTC_BENCH_CLAUDE: stub, ...extraEnv },
    install: async () => {},
    tmpRoot: dir,
    log: (m) => logs.push(m),
  };
  return { dir, over, logs, out: path.join(dir, 'res', 'results.json') };
}
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

test('sessionEnv rimuove CLAUDE_CONFIG_DIR e CARONTE_PTC_MCP senza mutare la base', () => {
  const base = { CLAUDE_CONFIG_DIR: '/x', CARONTE_PTC_MCP: 'off', KEEP: '1' };
  const env = live.sessionEnv(base);
  assert.equal(env.CLAUDE_CONFIG_DIR, undefined);
  assert.equal(env.CARONTE_PTC_MCP, undefined);
  assert.equal(env.KEEP, '1');
  assert.equal(base.CLAUDE_CONFIG_DIR, '/x');
});

test('planLive produce 24 righe A/C freddo con dimensioni e seed di default', () => {
  const rows = live.planLive(20260512);
  assert.equal(rows.length, 24);
  assert.deepEqual([...new Set(rows.map((r) => r.variant))].sort(), ['A', 'C']);
  const size = Object.fromEntries(rows.map((r) => [r.scenario, r.size]));
  assert.deepEqual(size, { B01: 10, B02: 10, B03: 30, B04: 50 });
  assert.deepEqual(live.planLive(20260512), rows);
  assert.equal(new Set(rows.map((r) => `${r.block}|${r.variant}`)).size, 24);
});

test('promptFor: A e C identici salvo il suggerimento ptc_run', () => {
  for (const s of ['B01', 'B02', 'B03', 'B04']) {
    const a = live.promptFor(s, 'A');
    const c = live.promptFor(s, 'C');
    assert.ok(!a.includes('mcp__ptc__ptc_run'));
    assert.ok(c.startsWith(a));
    assert.ok(c.includes('mcp__ptc__ptc_run'));
    assert.ok(c.includes('ricetta'));
    assert.ok(a.includes('un solo JSON'));
  }
  assert.ok(live.promptFor('B01', 'A').includes('"first"'));
  assert.ok(live.promptFor('B02', 'A').includes('"occorrenze"'));
  assert.ok(live.promptFor('B03', 'A').includes('assente|null|valore'));
  assert.ok(live.promptFor('B04', 'A').includes('top5'));
});

test('claudeArgs: A senza mcp-config, C con mcp-config e tool ptc', () => {
  const a = live.claudeArgs('A', 'P');
  const c = live.claudeArgs('C', 'P');
  assert.deepEqual(a.slice(0, 2), ['-p', 'P']);
  for (const x of [a, c]) {
    assert.ok(x.includes('--strict-mcp-config'));
    assert.equal(x[x.indexOf('--model') + 1], 'claude-sonnet-5-5');
    assert.equal(x[x.indexOf('--max-turns') + 1], '12');
    assert.equal(x[x.indexOf('--max-budget-usd') + 1], '1');
    assert.equal(x[x.indexOf('--output-format') + 1], 'stream-json');
    assert.ok(x.includes('--verbose'));
  }
  assert.ok(!a.includes('--mcp-config'));
  assert.equal(a[a.indexOf('--allowedTools') + 1], 'Read,Grep,Glob');
  assert.equal(c[c.indexOf('--mcp-config') + 1], '.mcp.json');
  assert.equal(c[c.indexOf('--allowedTools') + 1], 'Read,Grep,Glob,mcp__ptc__ptc_run,mcp__ptc__ptc_validate');
});

test('parseLiveStream e classifyPtc: ricette, piani liberi, errori e retry', () => {
  const lines = [
    { type: 'system', subtype: 'init', session_id: 'S', tools: ['Read', 'mcp__ptc__ptc_run'] },
    { type: 'assistant', message: { content: [{ type: 'tool_use', id: '1', name: 'mcp__ptc__ptc_run', input: { plan: '{"recipe":"alfa"}' } }] } },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: '1', content: [{ text: 'E_NOPE e E_ALTRO' }] }] } },
    { type: 'assistant', message: { content: [{ type: 'tool_use', id: '2', name: 'mcp__ptc__ptc_run', input: { plan: { recipe: 'alfa' } } }] } },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: '2', content: 'ok' }] } },
    { type: 'assistant', message: { content: [{ type: 'tool_use', id: '3', name: 'mcp__ptc__ptc_run', input: { plan: 'non json' } }, { type: 'tool_use', id: '4', name: 'Read', input: {} }] } },
    { type: 'result', result: 'x', total_cost_usd: 1 },
  ];
  const info = live.parseLiveStream('rumore\n' + lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
  assert.deepEqual(info.tools, ['Read', 'mcp__ptc__ptc_run']);
  assert.equal(info.sessionId, 'S');
  assert.equal(info.result.total_cost_usd, 1);
  assert.deepEqual(info.toolCounts, { mcp__ptc__ptc_run: 3, Read: 1 });
  const k = live.classifyPtc(info.calls, info.results);
  assert.deepEqual(k.ptcRun, { total: 3, recipe: 2, freePlan: 1, recipes: { alfa: 2 } });
  assert.deepEqual(k.ptcErrors, ['E_NOPE', 'E_ALTRO']);
  assert.equal(k.retries, 1);
  assert.deepEqual(live.classifyPtc([], []), { ptcRun: { total: 0, recipe: 0, freePlan: 0, recipes: {} }, ptcErrors: [], retries: 0 });
});

test('checkInit: guardia A senza ptc, C con ptc_run', () => {
  assert.equal(live.checkInit('A', ['Read']), null);
  assert.match(live.checkInit('A', ['Read', 'mcp__ptc__ptc_run']), /mcp__ptc__/);
  assert.equal(live.checkInit('C', ['mcp__ptc__ptc_run']), null);
  assert.match(live.checkInit('C', ['Read']), /ptc_run/);
});

test('scoreAnswer: testo, blocco di codice, ordine chiavi e ordine array', () => {
  const exp = [{ path: 'a', first: 'x' }, { path: 'b', first: '' }];
  assert.deepEqual(live.scoreAnswer('[{"first":"x","path":"a"},{"path":"b","first":""}]', exp), { answer: exp, valid: true, exact: true });
  assert.equal(live.scoreAnswer('Ecco:\n```json\n[{"path":"a","first":"x"},{"path":"b","first":""}]\n```\nfine', exp).exact, true);
  assert.equal(live.scoreAnswer('[{"path":"b","first":""},{"path":"a","first":"x"}]', exp).exact, false);
  assert.equal(live.scoreAnswer('[{"path":"a","first":"y"},{"path":"b","first":""}]', exp).exact, false);
  const bad = live.scoreAnswer('niente', exp);
  assert.deepEqual(bad, { answer: null, valid: false, exact: false });
  assert.equal(live.scoreAnswer(undefined, exp).valid, false);
  assert.equal(live.scoreAnswer('{"a":1} coda', { a: 1 }).exact, true);
});

test('runLive: guardia di spesa, nessun processo avviato', async () => {
  const { over, logs, out, dir } = setup();
  const marker = path.join(dir, 'marker');
  over.install = async () => fs.writeFileSync(marker, '1');
  const cases = [
    [['run', '--out', out, '--budget-usd', '1'], { PTC_BENCH_V3_LIVE: '0' }],
    [['run', '--out', out], {}],
    [['run', '--out', out, '--budget-usd', 'abc'], {}],
    [['run', '--out', out, '--budget-usd', '0'], {}],
    [['run', '--out', out, '--budget-usd', '10.5'], {}],
    [['run', '--budget-usd', '1'], {}],
    [['run', '--out', out, '--budget-usd', '1', '--seed', 'x'], {}],
    [['boh'], {}],
    [['run', '--out'], {}],
  ];
  for (const [argv, env] of cases) {
    const code = await live.runLive(argv, { ...over, env: { ...over.env, ...env } });
    assert.equal(code, 2, argv.join(' '));
  }
  assert.ok(logs.length >= cases.length);
  assert.equal(fs.existsSync(marker), false);
  assert.equal(fs.existsSync(out), false);
});

test('runLive end-to-end con stub: righe, budget, tabella e resume', async () => {
  const { over, out } = setup();
  const code = await live.runLive(['run', '--out', out, '--budget-usd', '0.15'], over);
  assert.equal(code, 0);
  const res = read(out);
  assert.equal(res.meta.runId, 'ptc-bench-v3-live-001');
  assert.equal(res.meta.live, true);
  assert.equal(res.meta.stub, true);
  assert.equal(res.meta.planned, 24);
  assert.equal(res.meta.claudeVersion, 'stub 1.0');
  assert.equal(res.meta.seed, 20260512);
  assert.equal(res.meta.model, 'claude-sonnet-5-5');
  assert.equal(res.rows.length, 2);
  assert.equal(res.meta.stoppedForBudget, true);
  assert.ok(Math.abs(res.meta.spentUsd - 0.2) < 1e-9);
  assert.ok(fs.existsSync(path.join(path.dirname(out), 'tabella.md')));
  assert.deepEqual(fs.readdirSync(path.dirname(out)).filter((f) => f.includes('.tmp-')), []);
  const plan = live.planLive(res.meta.seed);
  assert.deepEqual(res.rows.map((r) => `${r.block}|${r.variant}`), plan.slice(0, 2).map((r) => `${r.block}|${r.variant}`));
  const c = res.rows.find((r) => r.variant === 'C');
  const a = res.rows.find((r) => r.variant === 'A');
  assert.ok(a && c);
  assert.equal(a.discard, null);
  assert.equal(a.exact, false);
  assert.deepEqual(a.answer, []);
  assert.equal(a.costUsd, 0.1);
  assert.equal(a.numTurns, 2);
  assert.equal(a.permissionDenials, 2);
  assert.ok(a.modelEquivalent > 0);
  assert.ok(typeof a.sessionId === 'string');
  assert.deepEqual(c.ptcRun, { total: 2, recipe: 1, freePlan: 1, recipes: { r1: 1 } });
  assert.deepEqual(c.ptcErrors, ['E_BAD_PLAN']);
  assert.equal(c.retries, 1);
  assert.deepEqual(Object.keys(a).sort(), ['answer', 'block', 'costUsd', 'discard', 'exact', 'modelEquivalent', 'numTurns', 'permissionDenials', 'position', 'ptcRun', 'ptcErrors', 'rep', 'retries', 'scenario', 'seed', 'sessionId', 'size', 'tools', 'variant'].sort());

  const prevIds = res.rows.map((r) => r.sessionId);
  const code2 = await live.runLive(['run', '--out', out, '--budget-usd', '0.35', '--resume'], over);
  assert.equal(code2, 0);
  const res2 = read(out);
  assert.equal(res2.rows.length, 4);
  assert.deepEqual(res2.rows.slice(0, 2).map((r) => r.sessionId), prevIds);
  assert.equal(new Set(res2.rows.map((r) => `${r.block}|${r.variant}`)).size, 4);
  assert.equal(res2.meta.stoppedForBudget, true);
  assert.equal(res2.meta.startedAt, res.meta.startedAt);
});

test('runLive: scarti guardia-init e processo', async () => {
  for (const [mode, reason] of [['badinit', 'guardia-init'], ['crash', 'processo']]) {
    const { over, out } = setup({ STUB_MODE: mode });
    assert.equal(await live.runLive(['run', '--out', out, '--budget-usd', '0.05'], over), 0);
    const res = read(out);
    const rows = res.rows;
    assert.equal(rows.length, mode === 'crash' ? 24 : 1, mode);
    assert.ok(rows.every((r) => r.discard === reason && r.exact === false), mode);
    if (mode === 'crash') {
      assert.ok(rows.every((r) => r.costUsd === 0 && r.numTurns === 0 && r.permissionDenials === 0));
      assert.equal(res.meta.stoppedForBudget, false);
    }
  }
});

test('runLive: risposta senza JSON o max-turns non e scartata', async () => {
  for (const mode of ['garbage', 'maxturns']) {
    const { over, out } = setup({ STUB_MODE: mode });
    assert.equal(await live.runLive(['run', '--out', out, '--budget-usd', '0.05'], over), 0);
    const rows = read(out).rows;
    assert.equal(rows.length, 1, mode);
    assert.equal(rows[0].discard, null, mode);
    assert.equal(rows[0].answer, null, mode);
    assert.equal(rows[0].exact, false, mode);
    assert.equal(rows[0].costUsd, 0.1, mode);
    assert.equal(rows[0].numTurns, mode === 'maxturns' ? 12 : 2, mode);
    assert.equal(rows[0].permissionDenials, mode === 'maxturns' ? 0 : 2, mode);
  }
});

test('runLive: binario inesistente, versione sconosciuta e righe scartate', async () => {
  const { over, out, dir } = setup();
  over.env.PTC_BENCH_CLAUDE = path.join(dir, 'non-esiste', 'claude');
  assert.equal(await live.runLive(['run', '--out', out, '--budget-usd', '1'], over), 0);
  const res = read(out);
  assert.equal(res.meta.claudeVersion, 'sconosciuta');
  assert.equal(res.rows.length, 24);
  assert.ok(res.rows.every((r) => r.discard === 'processo' && r.costUsd === 0 && r.sessionId === null));
});

test('runLive: comando sconosciuto con contesto di default', async () => {
  const logs = [];
  const orig = process.stderr.write;
  process.stderr.write = (m) => { logs.push(String(m)); return true; };
  try {
    assert.equal(await live.runLive(['boh']), 2);
  } finally { process.stderr.write = orig; }
  assert.ok(logs.join('').length > 0);
});

test('defaultInstall: installazione reale in una root temporanea, e fallimento', async () => {
  const ok = setup();
  delete ok.over.install;
  assert.equal(await live.runLive(['run', '--out', ok.out, '--budget-usd', '0.05'], ok.over), 0);
  assert.equal(read(ok.out).rows.length, 1);
  const ko = setup({ NODE_OPTIONS: '--require=/non-esiste/x.cjs' });
  delete ko.over.install;
  await assert.rejects(live.runLive(['run', '--out', ko.out, '--budget-usd', '0.05'], ko.over), /installazione fallita/);
});

const BUDGET_MATCHER = '^(Read|Grep|Bash|Edit|Write|MultiEdit|NotebookEdit|Skill|mcp__ptc__ptc_run)$';
const budgetHook = (extra) => ({ type: 'command', command: 'node', args: ['/x/.claude/hooks/coordinator-budget.cjs'], ...extra });
const settingsOf = (pre) => JSON.stringify({ hooks: { PreToolUse: pre } }, null, 2) + '\n';
const withSettings = (text) => {
  const root = tmp('ptc-set-');
  if (text !== null) { fs.mkdirSync(path.join(root, '.claude')); fs.writeFileSync(path.join(root, '.claude', 'settings.local.json'), text); }
  return { root, file: path.join(root, '.claude', 'settings.local.json') };
};
const fakeInstall = (text) => async (root) => {
  fs.mkdirSync(path.join(root, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(root, '.claude', 'settings.local.json'), text);
};
const rowOf = (variant) => ({ variant, scenario: 'B01', seed: 1, size: 2 });
const ctxOf = (install) => ({ tmpRoot: os.tmpdir(), suite: 'sintetici', env: {}, install });
const baseFile = (root) => execFileSync('git', ['show', 'HEAD:.claude/settings.local.json'], { cwd: root, encoding: 'utf8' });

test('openPtcForBudget: tocca solo le voci coordinator-budget, in args o command', () => {
  const other = { matcher: '^(mcp__ptc__ptc_run)$', hooks: [{ type: 'command', command: 'altro.cjs' }] };
  const pre = [
    { matcher: BUDGET_MATCHER, hooks: [budgetHook()] },
    { matcher: '(mcp__ptc__ptc_run|Read)', hooks: [{ type: 'command', command: 'node /x/coordinator-budget.cjs' }] },
    { matcher: '(A|mcp__ptc__ptc_run|B)', hooks: [budgetHook()] },
    { hooks: [budgetHook()] },
    { matcher: '^Read$', hooks: [{ type: 'command' }, budgetHook({ args: undefined, command: 5 })] },
    other,
  ];
  const w = withSettings(settingsOf(pre));
  assert.equal(live.openPtcForBudget(w.root), true);
  const got = JSON.parse(fs.readFileSync(w.file, 'utf8')).hooks.PreToolUse;
  assert.equal(got[0].matcher, '^(Read|Grep|Bash|Edit|Write|MultiEdit|NotebookEdit|Skill)$');
  assert.equal(got[1].matcher, '(Read)');
  assert.equal(got[2].matcher, '(A|B)');
  assert.deepEqual(got.slice(3), pre.slice(3).map((e) => JSON.parse(JSON.stringify(e))));
  assert.ok(fs.readFileSync(w.file, 'utf8').endsWith('}\n'));
  const once = fs.readFileSync(w.file, 'utf8');
  assert.equal(live.openPtcForBudget(w.root), false);
  assert.equal(fs.readFileSync(w.file, 'utf8'), once);
});

test('openPtcForBudget: file assente, hooks assenti, JSON non valido', () => {
  const none = withSettings(null);
  assert.equal(live.openPtcForBudget(none.root), false);
  assert.equal(fs.existsSync(path.join(none.root, '.claude')), false);
  const bare = withSettings('{}\n');
  assert.equal(live.openPtcForBudget(bare.root), false);
  assert.equal(fs.readFileSync(bare.file, 'utf8'), '{}\n');
  const bad = withSettings('{non json');
  assert.throws(() => live.openPtcForBudget(bad.root), SyntaxError);
  assert.equal(fs.readFileSync(bad.file, 'utf8'), '{non json');
});

test('setupProject: C apre ptc_run nel commit di base, A lascia il file identico', async () => {
  const text = settingsOf([{ matcher: BUDGET_MATCHER, hooks: [budgetHook()] }]);
  const c = await live.setupProject(rowOf('C'), ctxOf(fakeInstall(text)));
  const a = await live.setupProject(rowOf('A'), ctxOf(fakeInstall(text)));
  try {
    assert.equal(baseFile(c.root), fs.readFileSync(path.join(c.root, '.claude', 'settings.local.json'), 'utf8'));
    assert.ok(!baseFile(c.root).includes('mcp__ptc__ptc_run'));
    assert.equal(baseFile(a.root), text);
    assert.equal(execFileSync('git', ['status', '--porcelain'], { cwd: c.root, encoding: 'utf8' }), '');
  } finally { live.cleanup(c); live.cleanup(a); }
});

test('setupProject: installazione reale, il matcher di coordinator-budget non colpisce ptc_run', async () => {
  const c = await live.setupProject(rowOf('C'), ctxOf(live.defaultInstall));
  try {
    const pre = JSON.parse(baseFile(c.root)).hooks.PreToolUse;
    const entries = pre.filter((e) => JSON.stringify(e).includes('coordinator-budget'));
    assert.ok(entries.length > 0);
    for (const e of entries) {
      const re = new RegExp(e.matcher);
      assert.equal(re.test('mcp__ptc__ptc_run'), false);
      assert.ok(re.test('Read') && re.test('Bash'));
    }
  } finally { live.cleanup(c); }
});

test('parseLiveStream: contenuti irregolari e messaggi sconosciuti', () => {
  const lines = [
    { type: 'assistant' },
    { type: 'assistant', message: { content: 'testo' } },
    { type: 'user', message: { content: [null, { type: 'tool_result', tool_use_id: 'x' }, { type: 'tool_result', tool_use_id: 'y', content: 7 }, { type: 'tool_result', tool_use_id: 'z', content: [{ text: 'E_Z' }, {}] }] } },
    { type: 'system', subtype: 'altro' },
    { type: 'system', subtype: 'init' },
    { type: 'boh', session_id: 'primo' },
    { type: 'boh', session_id: 'secondo' },
    42,
  ];
  const info = live.parseLiveStream(lines.map((l) => JSON.stringify(l)).join('\n'));
  assert.deepEqual(info.tools, []);
  assert.equal(info.sessionId, 'primo');
  assert.equal(info.result, null);
  assert.deepEqual(info.results.map((r) => r.text), ['', '', 'E_Z\n']);
  assert.equal(live.parseLiveStream('').tools, null);
});

test('sessionEnv: indice FSR solo se la directory esiste', () => {
  const fsr = path.join(__dirname, '..', '.caronte', '.fsr');
  const env = live.sessionEnv({});
  if (fs.existsSync(fsr)) {
    assert.equal(env.CARONTE_SKILL_INDEX, fsr);
    assert.equal(env.FSR_HOME, fsr);
  } else {
    assert.deepEqual(env, {});
  }
});

test('runLive: installazione con env per variante e pulizia delle directory', async () => {
  const { over, out, dir } = setup();
  const seen = [];
  over.install = async (root, o) => {
    seen.push({ root, variant: o.variant, ptc: o.env.CARONTE_PTC_MCP, cfg: o.env.CLAUDE_CONFIG_DIR });
    assert.ok(fs.existsSync(path.join(root, 'dati')));
  };
  await live.runLive(['run', '--out', out, '--budget-usd', '0.25'], over);
  assert.equal(seen.length, 3);
  for (const s of seen) {
    assert.equal(s.ptc, s.variant === 'A' ? 'off' : undefined);
    assert.ok(s.cfg && s.cfg !== process.env.CLAUDE_CONFIG_DIR);
    assert.equal(fs.existsSync(s.root), false);
    assert.equal(fs.existsSync(s.cfg), false);
  }
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.startsWith('ptc-live')), []);
});

function fullResults(mutate) {
  const seed = 20260512;
  const rows = live.planLive(seed).map((p) => {
    const answer = oracle(p.scenario, p.seed, p.size);
    return {
      block: p.block, scenario: p.scenario, size: p.size, variant: p.variant, rep: p.rep, position: p.position, seed: p.seed,
      exact: true, answer, discard: null, costUsd: 0.1, numTurns: 3, modelEquivalent: 1000, tools: {},
      ptcRun: { total: 1, recipe: p.variant === 'C' ? 1 : 0, freePlan: 0, recipes: {} }, ptcErrors: [], retries: 0, permissionDenials: 0, sessionId: 's',
    };
  });
  const res = {
    meta: { runId: 'ptc-bench-v3-live-001', live: true, stub: false, model: 'claude-sonnet-5-5', seed, planned: 24, budgetUsd: 5, spentUsd: 2.4, stoppedForBudget: false, startedAt: 'x', claudeVersion: '2' },
    rows,
  };
  if (mutate) mutate(res);
  return res;
}

test('checkResults: accetta risultati coerenti', () => {
  assert.deepEqual(live.checkResults(fullResults()), { ok: true, reasons: [] });
});

test('checkResults: ogni violazione produce un motivo', () => {
  const bad = (mutate, re) => {
    const r = live.checkResults(fullResults(mutate));
    assert.equal(r.ok, false);
    assert.ok(r.reasons.some((x) => re.test(x)), `${re}: ${r.reasons.join(' | ')}`);
  };
  assert.equal(live.checkResults(null).ok, false);
  assert.equal(live.checkResults({ meta: {} }).ok, false);
  bad((r) => { r.meta.live = false; }, /live/);
  bad((r) => { r.meta.stub = true; }, /stub/);
  bad((r) => { r.meta.runId = 5; }, /runId/);
  bad((r) => { r.rows[0].variant = 'Z'; }, /variante/);
  bad((r) => { r.rows[1] = { ...r.rows[0] }; r.meta.spentUsd = 2.4; }, /duplicata/);
  bad((r) => { r.rows[0].exact = false; }, /oracolo/);
  bad((r) => { r.rows[0].costUsd = -1; }, /costUsd/);
  bad((r) => { r.rows.pop(); r.meta.spentUsd = 2.3; }, /mancanti/);
  bad((r) => { r.meta.spentUsd = 3; }, /spentUsd/);
  bad((r) => { for (const x of r.rows) if (x.variant === 'C') x.discard = 'processo'; }, /variante C/);
  bad((r) => { r.rows[0].block = 'B01|freddo|99'; }, /piano/);
  const stopped = live.checkResults(fullResults((r) => { r.rows.length = 4; r.meta.stoppedForBudget = true; r.meta.budgetUsd = 0.4; r.meta.spentUsd = 0.4; }));
  assert.equal(stopped.reasons.some((x) => /mancanti/.test(x)), false);
});

test('checkResults: discard ammesso solo null, guardia-init, processo', () => {
  const bad = (mutate, re) => {
    const r = live.checkResults(fullResults(mutate));
    assert.equal(r.ok, false);
    assert.ok(r.reasons.some((x) => re.test(x)), r.reasons.join(' | '));
  };
  bad((r) => { r.rows[0].discard = 'json-non-valido'; }, /discard non ammesso/);
  bad((r) => { r.rows[0].answer = null; r.rows[0].exact = true; }, /answer null/);
  bad((r) => { r.rows[0].answer = null; r.rows[0].exact = true; r.rows[0].discard = 'processo'; }, /answer null/);
  for (const d of [null, 'guardia-init', 'processo']) {
    const r = live.checkResults(fullResults((x) => { x.rows[0].answer = null; x.rows[0].exact = false; x.rows[0].discard = d; }));
    assert.equal(r.reasons.some((m) => /discard non ammesso|answer null/.test(m)), false, String(d));
  }
});

test('runLive check-results: exit 0 o 1 e file da risultati', async () => {
  const { over, dir, logs } = setup();
  const good = path.join(dir, 'good.json');
  const badf = path.join(dir, 'bad.json');
  fs.writeFileSync(good, JSON.stringify(fullResults()));
  fs.writeFileSync(badf, JSON.stringify(fullResults((r) => { r.meta.live = false; })));
  assert.equal(await live.runLive(['check-results', '--in', good], over), 0);
  assert.equal(await live.runLive(['check-results', '--in', badf], over), 1);
  assert.ok(logs.some((l) => /live/.test(l)));
  assert.equal(await live.runLive(['check-results', '--in', path.join(dir, 'manca.json')], over), 1);
  assert.equal(await live.runLive(['check-results'], over), 1);
});

test('summaryLines: formato, scenari e valori nulli', () => {
  const res = fullResults((r) => {
    for (const x of r.rows) if (x.variant === 'C') x.costUsd = 0.05;
    r.meta.spentUsd = 1.8;
  });
  const lines = live.summaryLines(res);
  assert.equal(lines.length, 13);
  assert.ok(lines.every((l) => typeof l === 'string' && l.startsWith('- ')));
  assert.equal(lines[0], '- righe pianificate: 24');
  assert.equal(lines[1], '- righe eseguite: 24');
  assert.equal(lines[2], '- righe valide: 24');
  assert.equal(lines[3], '- spesa costUsd: 1.8000 USD');
  assert.match(lines[4], /^- variante A: accuratezza 100\.0%/);
  assert.match(lines[5], /^- variante C: accuratezza 100\.0%/);
  assert.match(lines[6], /^- risparmio C su costUsd \(metrics-v3\): 50\.0%/);
  assert.equal(lines[7], '- risparmio C su modelEquivalent (mediane): 0.0%');
  assert.match(lines[8], /^- decisione C \(metrics-v3\): \S/);
  assert.equal(lines[9], '- B01: A 3/3, C 3/3, ricette 3, piani liberi 0');
  assert.match(lines[12], /^- B04: A 3\/3, C 3\/3/);

  const empty = live.summaryLines({ meta: { seed: 1, planned: 24, spentUsd: 0 }, rows: [] });
  assert.equal(empty[2], '- righe valide: 0');
  assert.equal(empty[3], '- spesa costUsd: 0.0000 USD');
  assert.match(empty[4], /n\/d/);
  assert.match(empty[6], /n\/d/);
  assert.match(empty[7], /n\/d/);
  assert.equal(empty[9], '- B01: A 0/0, C 0/0, ricette 0, piani liberi 0');
});

// ---------- test aggiunti per i mutanti sopravvissuti ----------
const { spawnSync } = require('node:child_process');
const FIRST = live.planLive(20260512)[0];

test('scoreAnswer: JSON dopo testo, code spurie e valore falsy', () => {
  assert.deepEqual(live.scoreAnswer('x [1,2] tail ]', [1, 2]), { answer: [1, 2], valid: true, exact: true });
  assert.deepEqual(live.scoreAnswer('pre {"a":1} post }', { a: 1 }), { answer: { a: 1 }, valid: true, exact: true });
  assert.equal(live.scoreAnswer('nota [x] poi {"a":1}', { a: 1 }).exact, true);
  assert.deepEqual(live.scoreAnswer(0, 0), { answer: 0, valid: true, exact: true });
});

test('parseLiveStream: righe non oggetto e contenuti con elementi nulli', () => {
  const tool = { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'a', content: [null, { text: 'x' }, { text: 5 }, {}] }] } };
  const info = live.parseLiveStream(['null', '0', '"s"', 'true', JSON.stringify(tool)].join('\n'));
  assert.equal(info.sessionId, null);
  assert.deepEqual(info.results, [{ id: 'a', text: '\nx\n\n' }]);
});

test('exact: risposta corretta e esatta, con guardia-init resta falsa', async () => {
  const expected = oracle(FIRST.scenario, FIRST.seed, FIRST.size);
  for (const [mode, discard, exact] of [['', null, true], ['badinit', 'guardia-init', false]]) {
    const { over, out } = setup({ STUB_ANSWER: JSON.stringify(expected), STUB_MODE: mode });
    assert.equal(await live.runLive(['run', '--out', out, '--budget-usd', '0.05'], over), 0);
    const row = read(out).rows[0];
    assert.equal(row.discard, discard, mode);
    assert.equal(row.exact, exact, mode);
    assert.deepEqual(row.answer, expected, mode);
  }
});

test('claudeVersion: codice, output vuoto e righe multiple', async () => {
  const expected = { fail: 'sconosciuta', empty: 'sconosciuta', multi: 'stub 2.0' };
  for (const [mode, version] of Object.entries(expected)) {
    const { over, out } = setup({ STUB_VERSION_MODE: mode });
    assert.equal(await live.runLive(['run', '--out', out, '--budget-usd', '0.05'], over), 0);
    assert.equal(read(out).meta.claudeVersion, version, mode);
  }
});

test('cleanup: root e cfg gia rimossi non fanno fallire, nessun residuo', async () => {
  const a = setup({ STUB_MODE: 'rmroot' });
  a.over.install = async (root, { env }) => fs.rmSync(env.CLAUDE_CONFIG_DIR, { recursive: true, force: true });
  assert.equal(await live.runLive(['run', '--out', a.out, '--budget-usd', '0.05'], a.over), 0);
  assert.equal(read(a.out).rows.length, 1);
  assert.deepEqual(fs.readdirSync(a.dir).filter((f) => f.startsWith('ptc-live')), []);
  const b = setup();
  assert.equal(await live.runLive(['run', '--out', b.out, '--budget-usd', '0.05'], b.over), 0);
  assert.deepEqual(fs.readdirSync(b.dir).filter((f) => f.startsWith('ptc-live')), []);
});

test('defaultInstall: il messaggio di errore conserva l inizio di stderr', async () => {
  const env = { NODE_OPTIONS: '--require=/non-esiste/x.cjs' };
  const expected = spawnSync(process.execPath, ['-e', '1'], { env: { ...process.env, ...env }, encoding: 'utf8' }).stderr.trim().slice(0, 40);
  assert.ok(expected.length > 10);
  const ko = setup(env);
  delete ko.over.install;
  await assert.rejects(live.runLive(['run', '--out', ko.out, '--budget-usd', '0.05'], ko.over), (e) => e.message.startsWith(`installazione fallita: ${expected}`));
});

test('runLive: argomenti non validi producono solo il messaggio di uso', async () => {
  const { over, logs, out } = setup();
  const cases = [
    ['run', '--budget-usd', '1', '--out'],
    ['run', '--out', out, '--budget-usd'],
    ['run', '--budget-usd', '1', 'xxout', out],
    ['run', '--resume', '--bogus'],
  ];
  for (const argv of cases) {
    logs.length = 0;
    assert.equal(await live.runLive(argv, over), 2, argv.join(' '));
    assert.deepEqual(logs, ['argomenti non validi'], argv.join(' '));
  }
  assert.equal(fs.existsSync(out), false);
});

test('runLive: seed non valido o valido, anche zero', async () => {
  for (const seed of ['', 'Infinity']) {
    const { over, logs, out } = setup();
    assert.equal(await live.runLive(['run', '--out', out, '--budget-usd', '1', '--seed', seed], over), 2, seed);
    assert.deepEqual(logs, ['live-v3: --seed non valido'], seed);
  }
  for (const seed of ['7', '0']) {
    const { over, out } = setup();
    assert.equal(await live.runLive(['run', '--out', out, '--budget-usd', '0.05', '--seed', seed], over), 0, seed);
    const res = read(out);
    assert.equal(res.meta.seed, Number(seed));
    assert.equal(res.rows[0].seed, Number(seed));
  }
});

test('runLive: budget 10 valido e spesa uguale al budget ferma', async () => {
  const { over, out } = setup({ STUB_COST: '10' });
  assert.equal(await live.runLive(['run', '--out', out, '--budget-usd', '10'], over), 0);
  const res = read(out);
  assert.equal(res.rows.length, 1);
  assert.equal(res.meta.budgetUsd, 10);
  assert.equal(res.meta.spentUsd, 10);
  assert.equal(res.meta.stoppedForBudget, true);
});

test('runLive: senza --resume riparte, con --resume corregge live e stub', async () => {
  const { over, out } = setup();
  let tick = 0;
  over.now = () => `t${++tick}`;
  const argv = ['run', '--out', out, '--budget-usd', '0.15'];
  assert.equal(await live.runLive(argv, over), 0);
  const first = read(out);
  assert.equal(first.meta.startedAt, 't1');
  assert.equal(await live.runLive(argv, over), 0);
  const second = read(out);
  assert.equal(second.meta.startedAt, 't2');
  assert.equal(second.rows.length, 2);
  assert.notDeepEqual(second.rows.map((r) => r.sessionId), first.rows.map((r) => r.sessionId));
  const tampered = { ...second, meta: { ...second.meta, live: false, stub: false } };
  fs.writeFileSync(out, JSON.stringify(tampered));
  assert.equal(await live.runLive([...argv, '--resume'], over), 0);
  const third = read(out);
  assert.equal(third.meta.live, true);
  assert.equal(third.meta.stub, true);
  assert.equal(third.meta.startedAt, 't2');
  assert.deepEqual(third.rows.map((r) => r.sessionId), second.rows.map((r) => r.sessionId));
});

test('runLive: --resume di un results completo azzera stoppedForBudget', async () => {
  const { over, out } = setup();
  const full = fullResults((r) => { r.meta.stoppedForBudget = true; r.meta.live = false; r.meta.stub = false; });
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(full));
  assert.equal(await live.runLive(['run', '--out', out, '--budget-usd', '5', '--resume'], over), 0);
  const res = read(out);
  assert.equal(res.rows.length, 24);
  assert.equal(res.meta.stoppedForBudget, false);
  assert.equal(res.meta.live, true);
  assert.equal(res.meta.stub, true);
});

test('runLive: --resume con file assente, illeggibile o incompleto riparte da zero', async () => {
  const bodies = [null, 'non json', '{"meta":{"x":1}}', '{"rows":[]}', '{"meta":{"x":1},"rows":5}'];
  for (const body of bodies) {
    const { over, out } = setup();
    fs.mkdirSync(path.dirname(out), { recursive: true });
    if (body !== null) fs.writeFileSync(out, body);
    assert.equal(await live.runLive(['run', '--out', out, '--budget-usd', '0.05', '--resume'], over), 0, String(body));
    const res = read(out);
    assert.equal(res.meta.runId, 'ptc-bench-v3-live-001', String(body));
    assert.equal(res.meta.planned, 24, String(body));
    assert.equal(res.rows.length, 1, String(body));
  }
});

test('checkResults: schema non valido non lancia mai', () => {
  const expected = { ok: false, reasons: ['schema: meta o rows mancanti'] };
  for (const res of [null, 'abc', 5, {}, { rows: [] }, { meta: {} }, { meta: {}, rows: 5 }, { meta: null, rows: [] }]) {
    assert.deepEqual(live.checkResults(res), expected, JSON.stringify(res));
  }
});

test('checkResults: etichette e costUsd con valori limite', () => {
  const plan = live.planLive(20260512);
  const label = (i, variant) => `${plan[i].block}|${variant || plan[i].variant}`;
  const reasons = (mutate) => live.checkResults(fullResults(mutate)).reasons;
  assert.ok(reasons((r) => { r.rows[0].variant = 'Z'; }).includes(`riga ${label(0, 'Z')}: variante non valida`));
  assert.ok(reasons((r) => { r.rows[1].costUsd = '5'; }).includes(`riga ${label(1)}: costUsd non valido`));
  assert.ok(reasons((r) => { r.rows[2].costUsd = Infinity; }).includes(`riga ${label(2)}: costUsd non valido`));
  assert.ok(reasons((r) => { r.rows[3].costUsd = NaN; }).includes(`riga ${label(3)}: costUsd non valido`));
  assert.ok(reasons((r) => { r.rows[4].costUsd = -0.5; }).includes(`riga ${label(4)}: costUsd non valido`));
  assert.ok(reasons((r) => { r.rows[5].discard = 'json-non-valido'; }).includes(`riga ${label(5)}: discard non ammesso`));
  assert.ok(reasons((r) => { r.rows[6].exact = 'si'; }).includes(`riga ${label(6)}: exact non valido`));
  const zero = live.checkResults(fullResults((r) => { r.rows[0].costUsd = 0; r.meta.spentUsd = 2.3; }));
  assert.deepEqual(zero, { ok: true, reasons: [] });
});

test('checkResults: arresto per budget e tolleranza su spentUsd', () => {
  const missing = 'righe mancanti senza arresto per budget';
  const open = live.checkResults(fullResults((r) => { r.rows.pop(); r.meta.spentUsd = 2.3; r.meta.budgetUsd = 2; }));
  assert.ok(open.reasons.includes(missing));
  const closed = live.checkResults(fullResults((r) => { r.rows.pop(); r.meta.spentUsd = 2.3; r.meta.budgetUsd = 2; r.meta.stoppedForBudget = true; }));
  assert.equal(closed.reasons.includes(missing), false);
  const under = live.checkResults(fullResults((r) => { r.rows.pop(); r.meta.spentUsd = 2.3; r.meta.budgetUsd = 3; r.meta.stoppedForBudget = true; }));
  assert.ok(under.reasons.includes(missing));
  const zeroed = (spent) => live.checkResults(fullResults((r) => { for (const x of r.rows) x.costUsd = 0; r.meta.spentUsd = spent; })).reasons;
  const msg = 'spentUsd diverso dalla somma dei costUsd';
  assert.equal(zeroed(1e-9).includes(msg), false);
  assert.ok(zeroed(2e-9).includes(msg));
});

test('summaryLines: variante C senza successi e valori nulli espliciti', () => {
  const res = fullResults((r) => { for (const x of r.rows) if (x.variant === 'C') x.exact = false; });
  const lines = live.summaryLines(res);
  assert.equal(lines[5], '- variante C: accuratezza 0.0%, costo per successo n/d (zero-successi) USD, p95 costo 0.1000');
  assert.equal(lines[6], '- risparmio C su costUsd (metrics-v3): n/d (zero-successi), IC95 [n/d, n/d], p95 ratio 1.00');
});

test('summaryLines: mediane di modelEquivalent su valori non ordinati', () => {
  const medianLine = (a, c) => {
    const res = fullResults();
    const take = (v, vals) => res.rows.filter((r) => r.variant === v).slice(0, vals.length).map((r, i) => ({ ...r, modelEquivalent: vals[i] }));
    const rows = [...take('A', a), ...take('C', c)];
    return live.summaryLines({ meta: { ...res.meta, spentUsd: 0 }, rows })[7];
  };
  const head = '- risparmio C su modelEquivalent (mediane): ';
  assert.equal(medianLine([100, 9, 40, 20], [100, 9, 20]), `${head}33.3%`);
  assert.equal(medianLine([5, 1, 3], [1, 2]), `${head}50.0%`);
  assert.equal(medianLine([1], [1]), `${head}0.0%`);
  assert.equal(medianLine([0, 0, 0], [5]), `${head}n/d (mediana-A-nulla)`);
  assert.equal(medianLine([1, 2], [null, null]), `${head}n/d (dati-mancanti)`);
  assert.equal(medianLine([null], [1]), `${head}n/d (dati-mancanti)`);
  assert.equal(medianLine([], [1]), `${head}n/d (dati-mancanti)`);
});

test('openPtcForBudget: una sola voce da cambiare restituisce true', () => {
  const w = withSettings(settingsOf([{ matcher: BUDGET_MATCHER, hooks: [budgetHook()] }]));
  assert.equal(live.openPtcForBudget(w.root), true);
  const got = JSON.parse(fs.readFileSync(w.file, 'utf8')).hooks.PreToolUse;
  assert.equal(got.length, 1);
  assert.ok(!got[0].matcher.includes('mcp__ptc__ptc_run'));
});

test('setupProject: suite reali usa la copia del contesto e ne calcola expected', async () => {
  const copied = [];
  const copy = (root) => {
    copied.push(root);
    fs.writeFileSync(path.join(root, 'install.cjs'), 'kitAsset\nkitAsset snapshotAt\nx\n');
    fs.writeFileSync(path.join(root, 'auto-update.cjs'), 'previous-files\n');
  };
  const ctx = { ...ctxOf(async () => {}), suite: 'reali', copy };
  const p = await live.setupProject({ variant: 'A', scenario: 'R3', seed: 1, size: 1 }, ctx);
  try {
    assert.deepEqual(copied, [p.root]);
    assert.deepEqual(p.expected, {
      'install.cjs': { kitAsset: 2, snapshotAt: 1, 'previous-files': 0 },
      'auto-update.cjs': { kitAsset: 0, snapshotAt: 0, 'previous-files': 1 },
    });
    assert.equal(fs.existsSync(path.join(p.root, 'dati')), false);
  } finally { live.cleanup(p); }
});
