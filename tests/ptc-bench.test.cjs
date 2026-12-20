'use strict';
// Test di tools/ptc-bench/ptc-bench.cjs (schema 2). Non invoca mai il vero `claude`: PTC_BENCH_CLAUDE
// punta a un finto script Node scritto in una cartella temporanea. Nessun residuo in os.tmpdir().
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const bench = require('../tools/ptc-bench/ptc-bench.cjs');

const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-bench-test-'));
const TMP_ROOT = path.join(BASE, 'work');
fs.mkdirSync(TMP_ROOT);
const FAKE = path.join(BASE, 'fake-claude.cjs');
const BENCH_PATH = path.resolve(__dirname, '..', 'tools', 'ptc-bench', 'ptc-bench.cjs');
let counter = 0;
test.after(() => fs.rmSync(BASE, { recursive: true, force: true }));

fs.writeFileSync(FAKE, `'use strict';
const fs = require('fs');
if (process.argv.includes('--version')) { console.log('fake-claude 0.0.1'); process.exit(0); }
if (process.env.CARONTE_PTC_MCP || process.env.CLAUDE_CONFIG_DIR) { console.error('env sporca'); process.exit(3); }
const bench = require(${JSON.stringify(BENCH_PATH)});
const scen = JSON.parse(process.env.PTC_BENCH_SCEN || '{}');
const mcp = JSON.parse(fs.readFileSync('.mcp.json', 'utf8'));
const arm = mcp.mcpServers && mcp.mcpServers.ptc ? 'on' : 'off';
fs.appendFileSync(process.env.PTC_BENCH_LOG, arm + '\\n');
const initTools = ['Read', 'Grep'].concat(arm === 'on' && !scen.noPtcInit ? ['mcp__ptc__ptc_run'] : []);
const servers = arm === 'on' && !scen.noPtcInit ? [{ name: 'ptc' }] : [];
const tools = (scen.tools && scen.tools[arm]) || (arm === 'on' ? ['mcp__ptc__ptc_run'] : ['Grep']);
const sub = (scen.sub && scen.sub[arm]) || [];
const answer = scen.wrong ? 'sbagliato' : (scen.cell === 'overhead' ? 'OK' : bench.expectedAnswer(scen.k));
const usage = (scen.usage && scen.usage[arm]) || { inputTokens: 100, cacheCreationInputTokens: 0, cacheReadInputTokens: 0, outputTokens: 10 };
const out = (o) => console.log(JSON.stringify(o));
let seq = 0;
const use = (name, parent) => out({ type: 'assistant', parent_tool_use_id: parent || null, message: { content: [{ type: 'tool_use', id: 'tu' + (++seq), name }] } });
out({ type: 'system', subtype: 'init', tools: initTools, mcp_servers: servers });
if (scen.fail) process.exit(5);
tools.forEach((t) => use(t));
if (scen.ptcErr) out({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'tu1', is_error: true, content: 'E_TIMEOUT boom' }] } });
sub.forEach((t) => use(t, 'toolu_p'));
out({ type: 'result', is_error: false, result: answer, total_cost_usd: 0.01, num_turns: 3, modelUsage: { m: usage } });
`);

function env(scen, logFile) {
  return { ...process.env, PTC_BENCH_CLAUDE: FAKE, PTC_BENCH_FAKE_INSTALL: '1', PTC_BENCH_SCEN: JSON.stringify(scen || {}), PTC_BENCH_LOG: logFile };
}

async function run(argv, { scen, now, logFile } = {}) {
  const log = logFile || path.join(BASE, `log-${++counter}.txt`);
  const msgs = [];
  const code = await bench.main(argv, { env: env(scen, log), tmpRoot: TMP_ROOT, now: now || Date.now, log: (m) => msgs.push(m) });
  return { code, msgs, log };
}

const outDir = (name) => path.join(BASE, name);
const readResults = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'results.json'), 'utf8'));
const readLog = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean) : []);

// ---------- fixture e risposta attesa ----------
test('fixture: struttura, determinismo e distrattori', () => {
  const f = bench.fixtureFor(5);
  assert.deepEqual(f, bench.fixtureFor(5));
  const docs = Object.keys(f).filter((n) => n.startsWith('docs/')).sort();
  assert.deepEqual(docs, ['docs/doc-01.md', 'docs/doc-02.md', 'docs/doc-03.md', 'docs/doc-04.md', 'docs/doc-05.md']);
  assert.equal(Object.keys(f).filter((n) => n.startsWith('notes/')).length, 5);
  for (const n of Object.keys(f).filter((x) => x.startsWith('notes/'))) assert.ok(f[n].includes('TODO'));
  for (const d of docs) {
    const lines = f[d].split('\n').filter(Boolean);
    assert.match(lines[0], /^# Documento \d\d: \w+$/);
    assert.ok(lines.length - 1 >= 6 && lines.length - 1 <= 15);
    assert.ok(!/TODOS|XTODO/.test(f[d]));
  }
  const all = docs.map((d) => f[d]).join('\n');
  assert.ok(all.includes('todo') && all.includes('Todo'));
});

test('fixture: con k>=3 esiste una riga con due TODO; si contano le righe', () => {
  for (const k of [3, 5, 10, 20, 50]) {
    const f = bench.fixtureFor(k);
    const lines = Object.keys(f).filter((n) => n.startsWith('docs/')).flatMap((n) => f[n].split('\n'));
    assert.ok(lines.some((l) => l.split('TODO').length - 1 >= 2), `k${k}`);
  }
});

test('expectedAnswer coincide con il conteggio sui file e ordina correttamente', () => {
  for (const k of [1, 3, 5, 20]) {
    const f = bench.fixtureFor(k);
    const rows = Object.keys(f).filter((n) => n.startsWith('docs/')).map((n) => {
      const ls = f[n].split('\n').filter(Boolean);
      return { name: path.basename(n), title: ls[0].replace(/^# /, ''), n: ls.filter((l) => l.includes('TODO')).length };
    }).sort((a, b) => b.n - a.n || (a.name < b.name ? -1 : 1));
    const want = [...rows.map((r) => `${r.name} | ${r.title} | ${r.n}`), `TOTALE: ${rows.reduce((s, r) => s + r.n, 0)}`].join('\n');
    assert.equal(bench.expectedAnswer(k), want);
  }
});

test('k50: formato ridotto e limiti ptc-local (1000 elementi, 16384 byte)', () => {
  const lines = bench.expectedAnswer(50).split('\n');
  assert.equal(lines.length, 51);
  assert.match(lines[0], /^doc-\d\d\.md \| \d+$/);
  assert.ok(lines.length <= 1000 && Buffer.byteLength(bench.expectedAnswer(50)) <= 16384);
  assert.ok(!bench.promptFor('k50', 'on').includes('titolo'));
});

// ---------- prompt ----------
test('promptFor: testo comune, frasi per braccio, overhead e delega', () => {
  const on = bench.promptFor('k5', 'on'), off = bench.promptFor('k5', 'off'), free = bench.promptFor('k5', 'on-free');
  assert.ok(on.startsWith('Per ciascun file docs/*.md riporta: nome file, titolo (riga che inizia con "# ") e numero di righe che contengono la stringa esatta "TODO" (maiuscolo).'));
  assert.ok(on.includes('Non delegare. Non modificare file.'));
  assert.ok(on.endsWith('Per fan-out o aggregazioni su piu letture usa mcp__ptc__ptc_run.'));
  assert.ok(off.endsWith('Usa Read/Grep/Glob/Bash; non usare strumenti mcp__ptc__.'));
  assert.ok(free.endsWith('Non modificare file.'));
  assert.equal(bench.promptFor('overhead', 'on'), 'Rispondi solo OK');
  assert.equal(bench.promptFor('overhead', 'off'), 'Rispondi solo OK');
  const d = bench.promptFor('overhead-delega', 'on');
  for (const s of ['ricerca-haiku', 'OBIETTIVO:', 'INPUT:', 'FATTI:', 'VINCOLI:', 'USCITA:', 'VERIFICA:', 'ROUTING: ricerca', 'ECC_QUERY:', 'ECC_TOOLS: []', 'FSR_SKIP: benchmark', 'mcp__ptc__ptc_run']) assert.ok(d.includes(s), s);
  assert.ok(bench.promptFor('overhead-delega', 'off').includes('non usare strumenti mcp__ptc__'));
});

// ---------- stream, conteggio, metriche ----------
test('parseStream separa coordinatore e subagent', () => {
  const lines = [
    { type: 'system', subtype: 'init', tools: ['Read'], mcp_servers: [] },
    { type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'tool_use', name: 'Agent' }] } },
    { type: 'assistant', parent_tool_use_id: 'x', message: { content: [{ type: 'tool_use', name: 'Grep' }, { type: 'tool_use', name: 'Grep' }] } },
    { type: 'result', result: 'r' },
  ].map((o) => JSON.stringify(o));
  const info = bench.parseStream(['non json', ...lines].join('\n'));
  assert.deepEqual(info.toolUses, { Agent: 1 });
  assert.deepEqual(info.subToolUses, { Grep: 2 });
  assert.equal(info.result.result, 'r');
  assert.deepEqual(bench.countTools({ Read: 1, Grep: 1, mcp__ptc__ptc_run: 2, Agent: 1, Write: 1 }), { ptc: 2, mcp: 2, base: 2, agent: 1, write: 1, total: 6 });
});

test('modelEquivalent con due modelli include l output; inputEquivalent no', () => {
  const mu = {
    a: { inputTokens: 100, cacheCreationInputTokens: 100, cacheReadInputTokens: 1000, outputTokens: 50 },
    b: { inputTokens: 10, outputTokens: 5 },
  };
  assert.equal(bench.modelEquivalent(mu), 390);
  assert.equal(bench.inputEquivalent(mu), 335);
  assert.equal(bench.modelEquivalent(null), 0);
});

test('answerOk: titolo senza o con prefisso "# ", ordine e totale esatti, k50 senza titolo', () => {
  const exp = bench.expectedAnswer(5);
  const rows = exp.split('\n');
  assert.ok(!/\| # /.test(exp));
  assert.ok(bench.answerOk('k5', exp));
  const withHash = rows.map((l, i) => (i < rows.length - 1 ? l.replace(' | ', ' | # ') : l)).join('\n');
  assert.ok(withHash.includes('| # '));
  assert.ok(bench.answerOk('k5', withHash));
  const swapped = [rows[1], rows[0], ...rows.slice(2)].join('\n');
  assert.ok(!bench.answerOk('k5', swapped));
  assert.ok(!bench.answerOk('k5', exp.replace(/TOTALE: \d+/, 'TOTALE: 999')));
  const e50 = bench.expectedAnswer(50);
  assert.ok(bench.answerOk('k50', e50));
  assert.ok(!bench.answerOk('k50', e50.replace(/^(doc-\d+\.md) \| /, '$1 | Titolo | ')));
});

test('answerOk ignora la prosa ma rifiuta righe mancanti, in piu, ordine o totale doppio', () => {
  const exp = bench.expectedAnswer(1);
  const prose = 'Nella cartella `docs` c\'e un solo file. Riga | con pipe e TOTALE in prosa.\n\n';
  assert.ok(bench.answerOk('k1', prose + exp));
  assert.ok(bench.answerOk('k1', prose + exp + '\nFine.'));
  assert.ok(!bench.answerOk('k1', prose + exp + '\nTOTALE: 1'));
  assert.ok(!bench.answerOk('k1', prose + exp + '\ndoc-02.md | Documento 02: x | 1'));
  assert.ok(!bench.answerOk('k1', prose + exp.split('\n')[1]));
  assert.ok(!bench.answerOk('k1', prose));
  const rows = bench.expectedAnswer(3).split('\n');
  assert.ok(!bench.answerOk('k3', prose + [rows[1], rows[0], ...rows.slice(2)].join('\n')));
  assert.ok(!bench.answerOk('k3', prose + rows.filter((_, i) => i !== 1).join('\n')));
});

test('answerOk normalizza spazi, righe vuote e recinti di codice', () => {
  const exp = bench.expectedAnswer(3);
  assert.ok(bench.answerOk('k3', exp));
  assert.ok(bench.answerOk('k3', '```\n' + exp.split('\n').map((l) => `  ${l}  `).join('\n\n') + '\n```'));
  assert.ok(!bench.answerOk('k3', exp.split('\n').reverse().join('\n')));
  assert.ok(!bench.answerOk('k3', ''));
  assert.ok(bench.answerOk('overhead', ' OK \n'));
  assert.ok(!bench.answerOk('overhead', 'OK grazie'));
});

// ---------- conformita ----------
test('conformance: on, off, on-free, overhead', () => {
  const c = (cell, arm, toolUses, subToolUses) => bench.conformance(cell, arm, { toolUses, subToolUses: subToolUses || {} });
  assert.equal(c('k3', 'on', { mcp__ptc__ptc_run: 1, Read: 1 }).conforme, true);
  assert.equal(c('k3', 'on', { mcp__ptc__ptc_run: 1, Read: 1, Grep: 1, Bash: 2, ToolSearch: 1 }).conforme, true);
  assert.equal(c('k3', 'on', { Read: 1 }).conforme, false);
  assert.equal(c('k3', 'on', { mcp__ptc__ptc_run: 1, Agent: 1 }).conforme, false);
  assert.equal(c('k3', 'off', { Grep: 3, Read: 2 }).conforme, true);
  assert.equal(c('k3', 'off', { mcp__ptc__ptc_run: 1 }).conforme, false);
  assert.deepEqual(c('k3', 'on-free', { Read: 4 }), { conforme: true, conformanceVerifiable: true, ptcAdopted: false });
  assert.equal(c('k3', 'on-free', { mcp__ptc__ptc_run: 1 }).ptcAdopted, true);
  assert.equal(c('overhead', 'on', {}).conforme, true);
  assert.equal(c('overhead', 'on', { Read: 1 }).conforme, false);
});

test('conformance overhead-delega: regola sui subToolUses e caso non verificabile', () => {
  const c = (arm, top, sub) => bench.conformance('overhead-delega', arm, { toolUses: top, subToolUses: sub });
  assert.equal(c('on', { Agent: 1 }, { mcp__ptc__ptc_run: 1 }).conforme, true);
  assert.equal(c('on', { Agent: 1 }, { Grep: 1 }).conforme, false);
  assert.equal(c('off', { Task: 1 }, { Grep: 2 }).conforme, true);
  assert.equal(c('off', { Agent: 1 }, { mcp__ptc__ptc_run: 1 }).conforme, false);
  assert.deepEqual(c('on', { Agent: 1 }, {}), { conforme: null, conformanceVerifiable: false, ptcAdopted: false });
  assert.equal(c('on', {}, { mcp__ptc__ptc_run: 1 }).conforme, false);
});

test('invalidReason: delega, scrittura, non-conforme, risposta, usage', () => {
  const ok = { timedOut: false, code: 0 };
  const info = (toolUses, over) => ({ toolUses, subToolUses: {}, result: { result: bench.expectedAnswer(3), modelUsage: { m: { inputTokens: 10 } }, ...over } });
  assert.equal(bench.invalidReason('k3', 'on', ok, info({ mcp__ptc__ptc_run: 1 })), null);
  assert.equal(bench.invalidReason('k3', 'on', ok, info({ mcp__ptc__ptc_run: 1, Agent: 1 })), 'delega');
  assert.equal(bench.invalidReason('k3', 'on', ok, info({ mcp__ptc__ptc_run: 1, Edit: 1 })), 'scrittura');
  assert.equal(bench.invalidReason('k3', 'on', ok, info({ Grep: 1 })), 'non-conforme');
  assert.equal(bench.invalidReason('k3', 'off', ok, info({ Grep: 1 }, { result: 'x' })), 'risposta');
  assert.equal(bench.invalidReason('k3', 'off', ok, info({ Grep: 1 }, { modelUsage: {} })), 'usage');
  assert.equal(bench.invalidReason('k3', 'off', { timedOut: true, code: 0 }, info({})), 'timeout');
});

// ---------- pianificazione e ripresa ----------
test('planSchedule: warm-up per braccio, poi ABAB alternato', () => {
  const s = bench.planSchedule(['on', 'off'], 1, 3).map((x) => `${x.arm}${x.warmup ? 'w' : ''}`);
  assert.deepEqual(s, ['onw', 'offw', 'on', 'off', 'off', 'on', 'on', 'off']);
  assert.deepEqual(bench.planSchedule(['on', 'off'], 0, 1).map((x) => x.arm), ['on', 'off']);
  assert.deepEqual(bench.planSchedule(['on-free'], 2, 1).map((x) => x.warmup), [true, true, false]);
});

test('mergeResume: regola dei 300 s con orologio iniettato e ripresa', () => {
  const opts = { cell: 'k3', model: null, arms: ['on', 'off'] };
  const T = Date.parse('2026-01-01T00:00:00Z');
  const existing = { schema: 2, cell: 'k3', model: null, arms: ['on', 'off'], startedAt: 's', finishedAt: new Date(T).toISOString(), runs: [{ segment: 1 }] };
  const near = bench.mergeResume({ existing, inherited: null, opts, nowMs: T + 100000 });
  assert.deepEqual([near.segment, near.warmupNeeded], [1, false]);
  const far = bench.mergeResume({ existing, inherited: null, opts, nowMs: T + 400000 });
  assert.deepEqual([far.segment, far.warmupNeeded], [2, true]);
  const inh = bench.mergeResume({ existing: null, inherited: existing, opts, nowMs: T });
  assert.deepEqual([inh.segment, inh.warmupNeeded, inh.runs.length], [2, true, 1]);
  assert.deepEqual(bench.mergeResume({ existing: null, inherited: null, opts, nowMs: T }).segment, 1);
  assert.throws(() => bench.mergeResume({ existing: { ...existing, cell: 'k5' }, inherited: null, opts, nowMs: T }), /diversi/);
  assert.throws(() => bench.mergeResume({ existing: null, inherited: { ...existing, schema: 1 }, opts, nowMs: T }), /diversi/);
});

// ---------- argomenti ----------
test('parseBenchArgs: default, warmup 0 e controlli', () => {
  const a = bench.parseBenchArgs(['--cell', 'k3', '--reps', '2', '--out', 'x']);
  assert.deepEqual([a.arms, a.warmup, a.maxAttempts, a.model], [['on', 'off'], 1, 5, null]);
  assert.equal(bench.parseBenchArgs(['--cell', 'k3', '--reps', '2', '--out', 'x', '--warmup', '0']).warmup, 0);
  assert.equal(bench.parseBenchArgs(['--cell', 'k3', '--reps', '2', '--out', 'x', '--arms', 'on-free']).arms[0], 'on-free');
  assert.throws(() => bench.parseBenchArgs(['--cell', 'k3', '--reps', '2', '--out', 'x', '--warmup', '-1']), /warmup/);
  assert.throws(() => bench.parseBenchArgs(['--cell', 'zz', '--reps', '2', '--out', 'x']), /sconosciuta/);
  assert.throws(() => bench.parseBenchArgs(['--cell', 'k3', '--reps', '0', '--out', 'x']), /reps/);
  assert.throws(() => bench.parseBenchArgs(['--cell', 'k3', '--reps', '1']), /out/);
  assert.throws(() => bench.parseBenchArgs(['--cell', 'k3', '--bogus', '1']), /non valido/);
  assert.throws(() => bench.parseBenchArgs(['--cell', 'k3', '--reps']), /valore/);
  assert.throws(() => bench.parseReportArgs(['--in', 'a']), /uso/);
});

test('main: --arms non valido e on-free con overhead escono 2', async () => {
  const r1 = await run(['--cell', 'k3', '--reps', '1', '--out', outDir('x1'), '--arms', 'on']);
  assert.equal(r1.code, 2);
  const r2 = await run(['--cell', 'overhead', '--reps', '1', '--out', outDir('x2'), '--arms', 'on-free']);
  assert.equal(r2.code, 2);
  assert.deepEqual(readLog(r2.log), []);
});

// ---------- statistica ----------
test('mannWhitneyP: separazione completa 2/252, pareggi, vuoti', () => {
  assert.ok(Math.abs(bench.mannWhitneyP([1, 2, 3, 4, 5], [6, 7, 8, 9, 10]) - 2 / 252) < 1e-12);
  assert.ok(Math.abs(bench.mannWhitneyP([6, 7, 8, 9, 10], [1, 2, 3, 4, 5]) - 2 / 252) < 1e-12);
  assert.equal(bench.mannWhitneyP([5, 5, 5], [5, 5, 5]), 1);
  const p = bench.mannWhitneyP([1, 2, 2, 3], [2, 3, 4, 4]);
  assert.ok(p > 0 && p <= 1);
  assert.equal(bench.mannWhitneyP([], [1]), null);
});

const arm = (nValid, median, nCorrect, nConformi, cpc) => ({ nValid, median, nCorrect, nConformi, costPerCorrect: cpc });

test('verdict: insufficiente, accuratezza-inferiore, risparmio, nessun-risparmio', () => {
  assert.equal(bench.verdict(arm(2, 1, 2, 2, 1), arm(3, 10, 3, 3, 10)), 'insufficiente');
  assert.equal(bench.verdict(arm(3, 80, 3, 3, 80), arm(3, 100, 3, 3, 100)), 'risparmio');
  assert.equal(bench.verdict(arm(3, 95, 3, 3, 95), arm(3, 100, 3, 3, 100)), 'nessun-risparmio');
  assert.equal(bench.verdict(arm(3, 90, 3, 3, 120), arm(3, 100, 3, 3, 100)), 'nessun-risparmio');
  assert.equal(bench.verdict(arm(3, 50, 3, 5, 50), arm(5, 100, 5, 5, 100)), 'accuratezza-inferiore');
  assert.equal(bench.verdict(arm(4, 50, 4, 5, 50), arm(5, 100, 5, 5, 100)), 'risparmio');
});

test('accuracyInferior e costPerCorrect', () => {
  assert.equal(bench.accuracyInferior(3, 5, 5, 5), true);
  assert.equal(bench.accuracyInferior(4, 5, 5, 5), false);
  const r = (answerOk, modelEquivalent, conforme) => ({ answerOk, modelEquivalent, conforme });
  assert.equal(bench.costPerCorrect([r(true, 100, true), r(false, 50, true), r(true, 999, false)]), 150);
  assert.equal(bench.costPerCorrect([r(false, 5, true)]), null);
});

test('ptcStats: chiamate, errori, ToolSearch, base tools, soloPtc', () => {
  const info = { toolUses: { mcp__ptc__ptc_run: 2, ToolSearch: 1, Read: 1 }, ptcIds: { a: 1, b: 1 },
    ptcResults: [{ id: 'a', isError: true, text: 'x' }, { id: 'b', isError: false, text: 'E_SANDBOX falla' }, { id: 'b', isError: false, text: 'ok' }] };
  const s = bench.ptcStats(info);
  assert.deepEqual([s.ptcCalls, s.toolSearch, s.baseTools, s.soloPtc], [2, 1, 1, false]);
  assert.equal(s.ptcErrors, 2);
  assert.equal(bench.ptcStats({ toolUses: { mcp__ptc__ptc_run: 1 }, ptcIds: {}, ptcResults: [] }).soloPtc, true);
});

test('validCost e acceptanceOutcome', () => {
  const ok = { reason: null, conforme: true, answerOk: true, modelEquivalent: 5 };
  assert.equal(bench.validCost(ok), true);
  assert.equal(bench.validCost({ ...ok, conforme: false }), false);
  assert.equal(bench.validCost({ ...ok, answerOk: false }), false);
  assert.equal(bench.validCost({ ...ok, conforme: null }), true);
  const on = { arm: 'on', warmup: false, ptcCalls: 1 };
  const off = { arm: 'off', warmup: false, answerOk: true, toolUses: { Grep: 1 } };
  assert.deepEqual(bench.acceptanceOutcome([on, off]), { ok: true, reasons: [] });
  assert.deepEqual(bench.acceptanceOutcome([{ ...on, ptcCalls: 0 }, off]).reasons, ['on-senza-ptc']);
  assert.deepEqual(bench.acceptanceOutcome([on, { ...off, toolUses: { mcp__ptc__ptc_run: 1 } }]).reasons, ['off-non-valido']);
});

test('breakEven: positivo, nullo, salta le insufficienti, nessun k maggiore inferiore', () => {
  const c = (k, verdict) => ({ k, summary: { verdict } });
  assert.equal(bench.breakEven([c(10, 'risparmio'), c(3, 'insufficiente'), c(5, 'risparmio'), c(1, 'nessun-risparmio')]), 5);
  assert.equal(bench.breakEven([c(1, 'nessun-risparmio'), c(3, 'insufficiente')]), null);
  assert.equal(bench.breakEven([c(5, 'risparmio'), c(10, 'accuratezza-inferiore'), c(20, 'risparmio')]), 20);
  assert.equal(bench.breakEven([c(5, 'risparmio'), c(10, 'accuratezza-inferiore')]), null);
  assert.equal(bench.breakEven([]), null);
});

test('summarize: mediane, nonConformi, delta e p', () => {
  const r = (arm, v, extra) => ({ arm, warmup: false, reason: null, conforme: true, answerOk: true, validCost: true, modelEquivalent: v, ptcErrors: 0, soloPtc: true, ...extra });
  const runs = [r('on', 80), r('on', 80), r('on', 80), r('off', 100), r('off', 100), r('off', 100),
    r('on', 1, { warmup: true }), r('on', 5, { reason: 'non-conforme', conforme: false, answerOk: false, validCost: false }),
    r('on', 0, { reason: 'timeout', conforme: null, answerOk: false, validCost: false })];
  const s = bench.summarize(runs, ['on', 'off']);
  assert.deepEqual([s.on.nAttempts, s.on.nConformi, s.on.nonConformi, s.on.nCorrect, s.on.nValid], [5, 3, 1, 3, 3]);
  assert.deepEqual([s.on.median, s.off.median, s.on.accuracy, s.on.adoption, s.on.costPerCorrect], [80, 100, 1, 0.6, 80]);
  assert.deepEqual([s.on.medianSoloPtc, s.on.nSoloPtc, s.on.ptcErrorsMean], [80, 3, 0]);
  assert.deepEqual([s.delta.abs, s.delta.pct, s.verdict], [-20, -20, 'risparmio']);
  const free = bench.summarize([r('on-free', 7, { ptcAdopted: true }), r('on-free', 9, { ptcAdopted: false })], ['on-free']);
  assert.deepEqual([free['on-free'].adopted, free['on-free'].nAttempts, free['on-free'].adoption, free.verdict], [1, 2, 0.5, undefined]);
  assert.equal(bench.median([3, 1, 2, 4]), 2.5);
});

// ---------- report ----------
function cellResult(cell, k, onVals, offVals) {
  const mk = (arm, vals) => vals.map((v) => ({ arm, warmup: false, reason: null, conforme: true, answerOk: true, validCost: true, modelEquivalent: v }));
  const runs = [...mk('on', onVals), ...mk('off', offVals)];
  return { schema: 2, cell, k, arms: ['on', 'off'], runs, summary: bench.summarize(runs, ['on', 'off']) };
}

function writeInputs(list) {
  return list.map((r, i) => {
    const f = path.join(BASE, `in-${++counter}-${i}.json`);
    fs.writeFileSync(f, JSON.stringify(r));
    return f;
  });
}

const reportArgs = (files, out) => ['report', ...files.flatMap((f) => ['--in', f]), '--out', out];

test('report: deterministico, idempotente, sostituisce solo il blocco, nota e breakEven', async () => {
  const files = writeInputs([
    cellResult('overhead', null, [1000, 1000, 1000], [900, 900, 900]),
    cellResult('k1', 1, [120, 120, 120], [100, 100, 100]),
    cellResult('k10', 10, [60, 60, 60], [100, 100, 100]),
    cellResult('k3', 3, [95, 95], [100, 100]),
  ]);
  const out = path.join(BASE, 'rep', 'r.md');
  assert.equal((await run(reportArgs(files, out))).code, 0);
  const first = fs.readFileSync(out, 'utf8');
  assert.ok(first.startsWith('<!-- ptc-bench:start -->') && first.includes('<!-- ptc-bench:end -->'));
  assert.ok(first.includes('breakEven: k=10'));
  assert.ok(first.includes('insufficiente') && first.includes('nessun-risparmio') && first.includes('risparmio'));
  assert.ok(first.includes('costUsd con abbonamento = equivalente a listino, non addebito'));
  assert.ok(!first.includes(BASE));
  fs.writeFileSync(out, 'prima\n\n' + first + '\n\ndopo\n');
  assert.equal((await run(reportArgs([...files].reverse(), out))).code, 0);
  const second = fs.readFileSync(out, 'utf8');
  assert.equal(second, 'prima\n\n' + first + '\n\ndopo\n');
  assert.equal((await run(reportArgs(files, out))).code, 0);
  assert.equal(fs.readFileSync(out, 'utf8'), second);
});

test('report: breakEven nessuno e celle duplicate escono 2', async () => {
  const files = writeInputs([cellResult('k1', 1, [100, 100, 100], [100, 100, 100])]);
  const out = path.join(BASE, 'rep2.md');
  assert.equal((await run(reportArgs(files, out))).code, 0);
  assert.ok(fs.readFileSync(out, 'utf8').includes('breakEven: nessuno'));
  const dup = writeInputs([cellResult('k1', 1, [1, 1, 1], [2, 2, 2]), cellResult('k1', 1, [1, 1, 1], [2, 2, 2])]);
  const r = await run(reportArgs(dup, path.join(BASE, 'rep3.md')));
  assert.equal(r.code, 2);
  assert.equal(fs.existsSync(path.join(BASE, 'rep3.md')), false);
});

test('tableMd: deterministico', () => {
  const r = { ...cellResult('k1', 1, [80, 80, 80], [100, 100, 100]), model: null, runs: [] };
  assert.equal(bench.tableMd(r), bench.tableMd(JSON.parse(JSON.stringify(r))));
  assert.ok(bench.tableMd(r).startsWith('# ptc-bench: k1'));
});

// ---------- esecuzione con il finto claude ----------
test('esecuzione completa: warm-up, ABAB, schema 2, tabella e pulizia', async () => {
  const out = outDir('full');
  const r = await run(['--cell', 'k3', '--reps', '2', '--out', out], { scen: { k: 3 } });
  assert.equal(r.code, 0, r.msgs.join('\n'));
  assert.deepEqual(readLog(r.log), ['on', 'off', 'on', 'off', 'off', 'on']);
  const res = readResults(out);
  assert.equal(res.schema, 2);
  assert.equal(res.claudeSource, 'env');
  assert.equal(res.claudeVersion, 'fake-claude 0.0.1');
  assert.deepEqual(res.arms, ['on', 'off']);
  assert.equal(res.runs.filter((x) => x.warmup).length, 2);
  assert.equal(res.runs.filter((x) => !x.warmup && x.validCost).length, 4);
  assert.equal(res.summary.on.nValid, 2);
  assert.equal(res.summary.on.median, 110);
  assert.equal(res.prompts.on, bench.promptFor('k3', 'on'));
  assert.ok(res.runs.every((x) => x.segment === 1 && x.endedAt));
  assert.ok(fs.readFileSync(path.join(out, 'table.md'), 'utf8').includes('# ptc-bench: k3'));
  assert.deepEqual(fs.readdirSync(TMP_ROOT), []);
});

test('risposta errata: sessione conclusa, uscita 0, validCost false', async () => {
  const out = outDir('attempts');
  const r = await run(['--cell', 'k3', '--reps', '2', '--max-attempts', '2', '--warmup', '0', '--out', out], { scen: { k: 3, wrong: true } });
  assert.equal(r.code, 0, r.msgs.join('\n'));
  const res = readResults(out);
  assert.equal(res.runs.length, 4);
  assert.ok(res.runs.every((x) => x.validCost === false && x.reason === 'risposta'));
  assert.equal(res.summary.on.nValid, 0);
  assert.equal(res.summary.verdict, 'insufficiente');
  assert.deepEqual(fs.readdirSync(TMP_ROOT), []);
});

test('fallimenti di esecuzione esauriscono i tentativi: exit 1 INCOMPLETO', async () => {
  const out = outDir('execfail');
  const r = await run(['--cell', 'k3', '--reps', '1', '--max-attempts', '2', '--warmup', '0', '--out', out], { scen: { k: 3, fail: true } });
  assert.equal(r.code, 1);
  assert.ok(r.msgs.some((m) => m.includes('INCOMPLETO')));
  assert.ok(readResults(out).runs.every((x) => /^exit-/.test(x.reason)));
  assert.deepEqual(fs.readdirSync(TMP_ROOT), []);
});

test('--acceptance: argomenti, esito ok e fallito', async () => {
  assert.equal((await run(['--cell', 'k3', '--acceptance', '--out', outDir('acc0')])).code, 2);
  const okOut = outDir('acc1');
  const a = ['--cell', 'k3', '--acceptance', '--reps', '1', '--warmup', '0', '--arms', 'on,off', '--out'];
  const ok = await run([...a, okOut], { scen: { k: 3 } });
  assert.equal(ok.code, 0, ok.msgs.join('\n'));
  assert.deepEqual(readResults(okOut).acceptance, { ok: true, reasons: [] });
  assert.ok(fs.readFileSync(path.join(okOut, 'table.md'), 'utf8').includes('acceptance: ok'));
  const badOut = outDir('acc2');
  const bad = await run([...a, badOut], { scen: { k: 3, tools: { on: ['Read'] } } });
  assert.equal(bad.code, 1);
  assert.ok(bad.msgs.some((m) => m.includes('ACCETTAZIONE FALLITA') && m.includes('on-senza-ptc')));
  assert.equal(readResults(badOut).acceptance.ok, false);
});

test('init guard: fail-fast senza ulteriori tentativi', async () => {
  const out = outDir('guard');
  const r = await run(['--cell', 'k3', '--reps', '3', '--out', out], { scen: { k: 3, noPtcInit: true } });
  assert.equal(r.code, 1);
  assert.equal(readLog(r.log).length, 1);
  assert.ok(r.msgs.some((m) => m.includes('INCOMPLETO') && m.includes('ptc')));
  assert.deepEqual(readResults(out).runs, []);
  assert.deepEqual(fs.readdirSync(TMP_ROOT), []);
});

test('braccio non conforme: ON senza ptc_run non e valido, ON con ptc_run e base tools si', async () => {
  const out = outDir('nonconf');
  const r = await run(['--cell', 'k3', '--reps', '1', '--max-attempts', '1', '--warmup', '0', '--out', out], { scen: { k: 3, tools: { on: ['Read', 'Grep'] } } });
  assert.equal(r.code, 0, r.msgs.join('\n'));
  const res = readResults(out);
  assert.equal(res.runs.find((x) => x.arm === 'on').reason, 'non-conforme');
  assert.equal(res.summary.on.nonConformi, 1);
  assert.equal(res.runs.find((x) => x.arm === 'off').validCost, true);
  const out2 = outDir('nonconf2');
  const r2 = await run(['--cell', 'k3', '--reps', '1', '--max-attempts', '1', '--warmup', '0', '--out', out2], { scen: { k: 3, tools: { on: ['mcp__ptc__ptc_run', 'Read', 'Grep'] } } });
  assert.equal(r2.code, 0, r2.msgs.join('\n'));
  const on2 = readResults(out2).runs.find((x) => x.arm === 'on');
  assert.deepEqual([on2.reason, on2.validCost, on2.ptcCalls, on2.baseTools, on2.soloPtc], [null, true, 1, 2, false]);
});

test('overhead-delega: subToolUses e non verificabile restano validi', async () => {
  const sub = await run(['--cell', 'overhead-delega', '--reps', '1', '--warmup', '0', '--out', outDir('del')], { scen: { k: 5, tools: { on: ['Agent'], off: ['Agent'] }, sub: { on: ['mcp__ptc__ptc_run'], off: ['Grep'] } } });
  assert.equal(sub.code, 0, sub.msgs.join('\n'));
  assert.ok(readResults(outDir('del')).runs.every((x) => x.validCost && x.conforme === true));
  const none = await run(['--cell', 'overhead-delega', '--reps', '1', '--warmup', '0', '--out', outDir('del2')], { scen: { k: 5, tools: { on: ['Agent'], off: ['Agent'] } } });
  assert.equal(none.code, 0);
  assert.ok(readResults(outDir('del2')).runs.every((x) => x.validCost && x.conforme === null && x.conformanceVerifiable === false));
});

test('overhead e on-free: celle e bracci dedicati', async () => {
  const ov = await run(['--cell', 'overhead', '--reps', '1', '--warmup', '0', '--out', outDir('ov')], { scen: { cell: 'overhead', tools: { on: [], off: [] } } });
  assert.equal(ov.code, 0, ov.msgs.join('\n'));
  const fr = await run(['--cell', 'k3', '--reps', '2', '--warmup', '0', '--arms', 'on-free', '--out', outDir('free')], { scen: { k: 3, tools: { on: ['Read'] } } });
  assert.equal(fr.code, 0, fr.msgs.join('\n'));
  const res = readResults(outDir('free'));
  assert.deepEqual(res.arms, ['on-free']);
  assert.equal(res.summary['on-free'].adopted, 0);
  assert.equal(res.summary.verdict, undefined);
  assert.equal(res.prompts['on-free'], bench.promptFor('k3', 'on-free'));
});

test('ripresa: --resume-from, results.json esistente e regola dei 300 s', async () => {
  const T = Date.parse('2026-03-01T10:00:00Z');
  const a = outDir('resA');
  const scen = { k: 3 };
  assert.equal((await run(['--cell', 'k3', '--reps', '1', '--out', a], { scen, now: () => T })).code, 0);

  const b = outDir('resB');
  const rb = await run(['--cell', 'k3', '--reps', '2', '--out', b, '--resume-from', path.join(a, 'results.json')], { scen, now: () => T + 1000 });
  assert.equal(rb.code, 0, rb.msgs.join('\n'));
  const resB = readResults(b);
  assert.equal(Math.max(...resB.runs.map((x) => x.segment)), 2);
  assert.equal(resB.runs.filter((x) => x.warmup).length, 4);
  assert.equal(resB.summary.on.nValid, 2);
  assert.equal(readResults(a).runs.length, 4);

  const near = outDir('resNear');
  fs.cpSync(a, near, { recursive: true, dereference: true });
  const rn = await run(['--cell', 'k3', '--reps', '2', '--out', near], { scen, now: () => T + 100000 });
  assert.equal(rn.code, 0);
  assert.equal(Math.max(...readResults(near).runs.map((x) => x.segment)), 1);
  assert.equal(readLog(rn.log).length, 2);

  const far = outDir('resFar');
  fs.cpSync(a, far, { recursive: true, dereference: true });
  const rf = await run(['--cell', 'k3', '--reps', '2', '--out', far], { scen, now: () => T + 400000 });
  assert.equal(rf.code, 0);
  assert.equal(Math.max(...readResults(far).runs.map((x) => x.segment)), 2);
  assert.equal(readLog(rf.log).length, 4);
  assert.deepEqual(fs.readdirSync(TMP_ROOT), []);
});

test('ripresa: celle, bracci o cartelle incompatibili escono 2', async () => {
  const a = outDir('resC');
  assert.equal((await run(['--cell', 'k3', '--reps', '1', '--warmup', '0', '--out', a], { scen: { k: 3 } })).code, 0);
  const src = path.join(a, 'results.json');
  assert.equal((await run(['--cell', 'k5', '--reps', '1', '--out', outDir('resD'), '--resume-from', src])).code, 2);
  assert.equal((await run(['--cell', 'k3', '--reps', '1', '--arms', 'on-free', '--out', outDir('resE'), '--resume-from', src])).code, 2);
  assert.equal((await run(['--cell', 'k3', '--reps', '1', '--out', a, '--resume-from', src])).code, 2);
  assert.equal((await run(['--cell', 'k5', '--reps', '1', '--out', a])).code, 2);
  assert.equal((await run(['--cell', 'k3', '--reps', '1', '--out', outDir('resF'), '--resume-from', path.join(BASE, 'nonesiste.json')])).code, 2);
  assert.deepEqual(fs.readdirSync(TMP_ROOT), []);
});
