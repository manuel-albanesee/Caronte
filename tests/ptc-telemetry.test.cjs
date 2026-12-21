'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const { runPlan } = require(path.join(ROOT, 'tools', 'ptc-local', 'ptc-local.cjs'));

const SENTINEL = 'SENTINELLA_SEGRETA_9f3a';
const plan = (steps, extra) => JSON.stringify({ version: 1, steps, output: steps[steps.length - 1].id, ...(extra || {}) });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-telem-'));
const mkRoot = (files) => {
  const dir = tmp();
  for (const [n, c] of Object.entries(files || {})) fs.writeFileSync(path.join(dir, n), c);
  return dir;
};
const events = (logDir) => fs.readFileSync(path.join(logDir, 'attempts.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const grepPlan = (pattern, extra) => plan([{ id: 'g', tool: 'grep', args: { pattern, path: 'a.txt' } }], extra);
const withEnv = async (value, fn) => {
  const old = process.env.CARONTE_PTC_TELEMETRY;
  if (value === undefined) delete process.env.CARONTE_PTC_TELEMETRY; else process.env.CARONTE_PTC_TELEMETRY = value;
  try { return await fn(); } finally { if (old === undefined) delete process.env.CARONTE_PTC_TELEMETRY; else process.env.CARONTE_PTC_TELEMETRY = old; }
};

test('successo: un evento con schema atteso e un solo record in runs/calls', async () => {
  const root = mkRoot({ 'a.txt': 'uno\ndue\n' });
  const logDir = path.join(root, 'log');
  const text = grepPlan('uno');
  const r = await runPlan(text, { root, logDir, source: 'mcp' });
  assert.equal(r.exitCode, 0);
  const [ev, ...rest] = events(logDir);
  assert.equal(rest.length, 0);
  assert.deepEqual(Object.keys(ev).sort(), ['at', 'attempt', 'calls', 'causes', 'complete', 'durationMs', 'inputBytes', 'mode', 'outputBytes', 'planHash', 'recipeId', 'revision', 'route', 'source', 'status', 'v'].sort());
  assert.equal(ev.calls, 1);
  assert.deepStrictEqual(ev.route, { suggested: 'L0', actual: 'L1', reason: 'single_tool', marginBp: 2500, costL0: null, costL1: null, monetary: false, agree: false });
  assert.equal(ev.status, 'ok');
  assert.equal(ev.source, 'mcp');
  assert.equal(ev.revision, 3);
  assert.equal(ev.inputBytes, Buffer.byteLength(text));
  assert.equal(ev.outputBytes, Buffer.byteLength(r.stdout));
  assert.equal(ev.complete, true);
  assert.match(ev.attempt, /^[0-9a-f]{16}$/);
  assert.match(ev.planHash, /^[0-9a-f]{64}$/);
  assert.equal(fs.readFileSync(path.join(logDir, 'runs.jsonl'), 'utf8').trim().split('\n').length, 1);
  assert.equal(fs.readFileSync(path.join(logDir, 'calls.jsonl'), 'utf8').trim().split('\n').length, 1);
  fs.rmSync(root, { recursive: true, force: true });
});

test('errore del tool: evento con lo status dell\'errore', async () => {
  const root = mkRoot({});
  const logDir = path.join(root, 'log');
  const r = await runPlan(plan([{ id: 'r', tool: 'readFile', args: { path: 'assente.txt' } }]), { root, logDir });
  assert.notEqual(r.exitCode, 0);
  const [ev] = events(logDir);
  assert.equal(ev.status, JSON.parse(r.stdout).error.code);
  assert.equal(ev.source, 'cli');
  assert.equal(ev.complete, null);
  fs.rmSync(root, { recursive: true, force: true });
});

test('E_DEADLINE da worker: evento registrato', async () => {
  const root = mkRoot({ 'a.txt': 'a'.repeat(40) + '!' });
  const logDir = path.join(root, 'log');
  const r = await runPlan(grepPlan('(a+)+$', { limits: { deadlineMs: 100 } }), { root, logDir, useWorker: true });
  assert.equal(JSON.parse(r.stdout).error.code, 'E_DEADLINE');
  assert.equal(events(logDir)[0].status, 'E_DEADLINE');
  fs.rmSync(root, { recursive: true, force: true });
});

test('piano non valido: solo attempts.jsonl, planHash null', async () => {
  const root = mkRoot({});
  const logDir = path.join(root, 'log');
  const bad = plan([{ id: 'b', op: 'count', from: 'zzz' }]);
  const r = await runPlan(bad, { root, logDir });
  assert.notEqual(r.exitCode, 0);
  assert.deepEqual(fs.readdirSync(logDir), ['attempts.jsonl']);
  const [ev] = events(logDir);
  assert.ok(['E_SCHEMA', 'E_REF'].includes(ev.status));
  assert.equal(ev.planHash, null);
  const junk = await runPlan('{non json', { root, logDir });
  assert.equal(junk.exitCode, 2);
  assert.equal(events(logDir).length, 2);
  fs.rmSync(root, { recursive: true, force: true });
});

test('piano non valido: campi di attemptOf (v, calls, byte UTF-8, durata, copertura)', async () => {
  const root = mkRoot({});
  const logDir = path.join(root, 'log');
  const bad = plan([{ id: 'è€', op: 'count', from: 'zzz' }]);
  assert.ok(Buffer.byteLength(bad) > bad.length);
  await runPlan(bad, { root, logDir });
  const [ev] = events(logDir);
  assert.equal(ev.v, 1);
  assert.equal(ev.calls, 0);
  assert.equal(ev.outputBytes, 0);
  assert.equal(ev.complete, null);
  assert.equal(ev.planHash, null);
  assert.deepEqual(ev.causes, {});
  assert.equal(ev.inputBytes, Buffer.byteLength(bad, 'utf8'));
  assert.ok(ev.durationMs >= 0 && ev.durationMs < 5000, String(ev.durationMs));
  fs.rmSync(root, { recursive: true, force: true });
});

test('rotazione: confine esatto, 1 MiB non ruota, 1 MiB + 1 byte ruota', async () => {
  const root = mkRoot({ 'a.txt': 'x' });
  const exact = path.join(root, 'exact');
  fs.mkdirSync(exact);
  fs.writeFileSync(path.join(exact, 'attempts.jsonl'), 'A'.repeat(1024 * 1024));
  await runPlan(grepPlan('x'), { root, logDir: exact });
  assert.equal(fs.existsSync(path.join(exact, 'attempts.1.jsonl')), false);
  assert.ok(fs.statSync(path.join(exact, 'attempts.jsonl')).size > 1024 * 1024);
  const over = path.join(root, 'over');
  fs.mkdirSync(over);
  fs.writeFileSync(path.join(over, 'attempts.jsonl'), 'A'.repeat(1024 * 1024 + 1));
  await runPlan(grepPlan('x'), { root, logDir: over });
  assert.equal(fs.statSync(path.join(over, 'attempts.1.jsonl')).size, 1024 * 1024 + 1);
  fs.rmSync(root, { recursive: true, force: true });
});

test('validate-only: nessuna scrittura (snapshot directory)', async () => {
  const root = mkRoot({ 'a.txt': 'x' });
  const logDir = path.join(root, 'log');
  const before = fs.readdirSync(root).sort();
  const r = await runPlan(grepPlan('x'), { root, logDir, validateOnly: true });
  assert.equal(r.stdout, '{"valid":true}\n');
  assert.deepEqual(fs.readdirSync(root).sort(), before);
  assert.equal(fs.existsSync(logDir), false);
  fs.rmSync(root, { recursive: true, force: true });
});

test('rotazione: oltre 1 MiB passa a attempts.1.jsonl, una sola copia', async () => {
  const root = mkRoot({ 'a.txt': 'x' });
  const logDir = path.join(root, 'log');
  fs.mkdirSync(logDir);
  fs.writeFileSync(path.join(logDir, 'attempts.jsonl'), 'A'.repeat(1024 * 1024 + 1));
  fs.writeFileSync(path.join(logDir, 'attempts.1.jsonl'), 'vecchia');
  await runPlan(grepPlan('x'), { root, logDir });
  assert.equal(fs.readFileSync(path.join(logDir, 'attempts.1.jsonl'), 'utf8').length, 1024 * 1024 + 1);
  assert.equal(events(logDir).length, 1);
  await runPlan(grepPlan('x'), { root, logDir });
  assert.equal(events(logDir).length, 2);
  assert.deepEqual(fs.readdirSync(logDir).filter((f) => f.startsWith('attempts')).sort(), ['attempts.1.jsonl', 'attempts.jsonl']);
  fs.rmSync(root, { recursive: true, force: true });
});

test('interruttore: off, 0, false (maiuscole indifferenti) non creano attempts.jsonl e lasciano invariato l\'output', async () => {
  const root = mkRoot({ 'a.txt': 'x' });
  const ref = await withEnv(undefined, () => runPlan(grepPlan('x'), { root, logDir: path.join(root, 'on') }));
  for (const v of ['off', '0', 'false', 'OFF', 'False']) {
    const logDir = path.join(root, 'off-' + v);
    const r = await withEnv(v, () => runPlan(grepPlan('x'), { root, logDir }));
    assert.equal(r.stdout, ref.stdout);
    assert.equal(r.exitCode, ref.exitCode);
    assert.equal(r.outputHash, ref.outputHash);
    assert.equal(fs.existsSync(path.join(logDir, 'attempts.jsonl')), false, v);
  }
  fs.rmSync(root, { recursive: true, force: true });
});

test('T22: telemetria spenta e logDir non scrivibile non cambiano l\'output; nessun dato sensibile nei log', async () => {
  const root = mkRoot({ 'a.txt': 'riga ' + SENTINEL + '\n' });
  const text = grepPlan(SENTINEL);
  const blocked = path.join(root, 'blocked');
  fs.writeFileSync(blocked, 'file al posto della directory');
  const ref = await withEnv('off', () => runPlan(text, { root, logDir: path.join(root, 'ref') }));
  const unwritable = await withEnv(undefined, () => runPlan(text, { root, logDir: blocked }));
  const off = await withEnv('off', () => runPlan(text, { root, logDir: blocked }));
  for (const r of [unwritable, off]) {
    assert.equal(r.stdout, ref.stdout);
    assert.equal(r.exitCode, ref.exitCode);
    assert.equal(r.outputHash, ref.outputHash);
  }
  const logDir = path.join(root, 'on');
  await withEnv(undefined, () => runPlan(text, { root, logDir }));
  await withEnv(undefined, () => runPlan(grepPlan(SENTINEL + '('), { root, logDir }));
  const files = fs.readdirSync(logDir);
  assert.ok(files.includes('attempts.jsonl'));
  for (const f of files) assert.equal(fs.readFileSync(path.join(logDir, f), 'utf8').includes(SENTINEL), false, f);
  fs.rmSync(root, { recursive: true, force: true });
});
