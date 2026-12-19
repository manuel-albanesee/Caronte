'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const SERVER = path.join(__dirname, '..', 'tools', 'ptc-local', 'ptc-mcp-server.cjs');
const { runPlan } = require(path.join(__dirname, '..', 'tools', 'ptc-local', 'ptc-local.cjs'));
const { handleLine, startServer, TOOLS } = require(SERVER);
const { EventEmitter } = require('node:events');
const MAX = 1024 * 1024;

function mk(files) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-mcp-')));
  for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), content);
  return dir;
}
const FILES = Object.fromEntries(['a', 'b', 'c', 'd', 'e', 'f'].map((n) => [`${n}.txt`, `contenuto ${n}\n`]));
const FIXTURE = mk(FILES);
process.chdir(FIXTURE);
test.after(() => { process.chdir(os.tmpdir()); fs.rmSync(FIXTURE, { recursive: true, force: true }); });

const PLAN = JSON.stringify({
  version: 1,
  steps: [
    ...Object.keys(FILES).map((f) => ({ id: f.slice(0, 1), tool: 'readFile', args: { path: f } })),
    { id: 'g', tool: 'glob', args: { pattern: '*.txt' } },
    { id: 'n', op: 'count', from: 'g' },
  ],
  output: 'n',
});
const call = (id, name, args) => handleLine(JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }));
const req = (id, method, params) => handleLine(JSON.stringify({ jsonrpc: '2.0', id, method, params }));

test('initialize: negozia la versione e dichiara tools', async () => {
  const r = await req(1, 'initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 't', version: '1' } });
  assert.equal(r.result.protocolVersion, '2024-11-05');
  assert.deepEqual(r.result.capabilities, { tools: {} });
  assert.equal(r.result.serverInfo.name, 'ptc-local');
  const other = await req(2, 'initialize', { protocolVersion: '1999-01-01' });
  assert.equal(other.result.protocolVersion, '2025-06-18');
  const none = await req(3, 'initialize');
  assert.equal(none.result.protocolVersion, '2025-06-18');
});

test('tools/list: due tool in sola lettura con schema', async () => {
  const r = await req(1, 'tools/list');
  assert.deepEqual(r.result.tools.map((t) => t.name), ['ptc_run', 'ptc_validate']);
  for (const t of r.result.tools) {
    assert.equal(t.annotations.readOnlyHint, true);
    assert.deepEqual(t.inputSchema.required, ['plan']);
    assert.ok(t.description.length < 1500);
  }
  assert.ok(TOOLS[0].inputSchema.properties.expect);
});

test('ptc_run: 6 letture su fixture, output uguale al runner', async () => {
  const expected = await runPlan(PLAN, { root: FIXTURE, useWorker: true });
  const r = await call(7, 'ptc_run', { plan: PLAN });
  assert.equal(r.id, 7);
  assert.equal(r.result.isError, false);
  assert.equal(r.result.content[0].text, expected.stdout);
  assert.equal(r.result.content[0].type, 'text');
});

test('ptc_run: expect corretto passa, errato -> E_EXPECT', async () => {
  const ok = await runPlan(PLAN, { root: FIXTURE, useWorker: true });
  const good = await call(1, 'ptc_run', { plan: PLAN, expect: ok.outputHash });
  assert.equal(good.result.isError, false);
  const bad = await call(2, 'ptc_run', { plan: PLAN, expect: 'sha256:0000' });
  assert.equal(bad.result.isError, true);
  assert.equal(JSON.parse(bad.result.content[0].text).error.code, 'E_EXPECT');
});

test('ptc_validate: piano valido e non valido', async () => {
  const ok = await call(1, 'ptc_validate', { plan: PLAN });
  assert.equal(ok.result.isError, false);
  assert.deepEqual(JSON.parse(ok.result.content[0].text), { valid: true });
  const bad = await call(2, 'ptc_validate', { plan: JSON.stringify({ version: 1, steps: [{ id: 'a', tool: 'rm', args: {} }], output: 'a' }) });
  assert.equal(bad.result.isError, true);
  assert.equal(JSON.parse(bad.result.content[0].text).error.code, 'E_SCHEMA');
  const broken = await call(3, 'ptc_run', { plan: '{non json' });
  assert.equal(broken.result.isError, true);
  assert.equal(JSON.parse(broken.result.content[0].text).error.code, 'E_SCHEMA');
});

test('tools/call: argomenti mancanti o di tipo errato -> isError E_SCHEMA', async () => {
  for (const args of [undefined, {}, { plan: 5 }, { plan: '' }, null, 'x']) {
    const r = await call(1, 'ptc_run', args);
    assert.equal(r.result.isError, true);
    assert.equal(JSON.parse(r.result.content[0].text).error.code, 'E_SCHEMA');
  }
});

test('tool ignoto -> -32602; metodo ignoto -> -32601', async () => {
  assert.equal((await call(1, 'rm_rf', {})).error.code, -32602);
  assert.equal((await handleLine(JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/call' }))).error.code, -32602);
  const m = await req(5, 'resources/list');
  assert.equal(m.error.code, -32601);
  assert.equal(m.id, 5);
});

test('JSON rotto -> -32700 con id null; non oggetto -> -32600', async () => {
  const r = await handleLine('{rotto');
  assert.equal(r.error.code, -32700);
  assert.equal(r.id, null);
  assert.equal((await handleLine('[1]')).error.code, -32600);
  assert.equal((await handleLine('42')).error.code, -32600);
  assert.equal((await handleLine('null')).error.code, -32600);
  assert.equal((await handleLine('{"jsonrpc":"2.0","id":1}')).error.code, -32600);
});

test('ping risponde {}; notifiche e risposte del client senza risposta', async () => {
  assert.deepEqual((await req(9, 'ping')).result, {});
  assert.equal(await handleLine('{"jsonrpc":"2.0","method":"notifications/initialized"}'), null);
  assert.equal(await handleLine('{"jsonrpc":"2.0","method":"ping"}'), null);
  assert.equal(await handleLine('{"jsonrpc":"2.0","id":1,"result":{}}'), null);
  assert.equal(await handleLine('{"jsonrpc":"2.0","id":1,"error":{"code":1,"message":"x"}}'), null);
});

function session(cwd) {
  const child = spawn(process.execPath, [SERVER], { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
  const lines = [];
  let buf = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d) => {
    buf += d;
    let i = buf.indexOf('\n');
    while (i >= 0) { lines.push(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1); i = buf.indexOf('\n'); }
  });
  const closed = new Promise((resolve) => child.on('close', resolve));
  return { child, lines, closed };
}
const waitFor = async (lines, n) => { for (let i = 0; i < 200 && lines.length < n; i += 1) await new Promise((r) => setTimeout(r, 50)); };

test('end to end: processo figlio con initialize, initialized, tools/list, tools/call', async () => {
  const { child, lines, closed } = session(FIXTURE);
  const send = (m) => child.stdin.write(JSON.stringify(m) + '\n');
  send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
  send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'ptc_run', arguments: { plan: PLAN } } });
  await waitFor(lines, 3);
  child.stdin.end();
  await closed;
  assert.equal(lines.length, 3);
  const byId = Object.fromEntries(lines.map((l) => [l.id, l]));
  assert.equal(byId[1].result.protocolVersion, '2025-06-18');
  assert.equal(byId[2].result.tools.length, 2);
  const expected = await runPlan(PLAN, { root: FIXTURE, useWorker: true });
  assert.equal(byId[3].result.content[0].text, expected.stdout);
  assert.equal(child.exitCode, 0);
});

test('end to end: riga oltre 1 MiB scartata con -32600, il server continua', async () => {
  const { child, lines, closed } = session(FIXTURE);
  child.stdin.write('x'.repeat(1024 * 1024 + 10) + '\n');
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }) + '\n');
  await waitFor(lines, 2);
  child.stdin.end();
  await closed;
  assert.equal(lines[0].error.code, -32600);
  assert.deepEqual(lines[1], { jsonrpc: '2.0', id: 1, result: {} });
});

test('end to end: riga lunga senza newline in piu chunk, poi ripresa', async () => {
  const { child, lines, closed } = session(FIXTURE);
  child.stdin.write('y'.repeat(1024 * 1024 + 10));
  child.stdin.write('y'.repeat(100) + '\n');
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'ping' }) + '\n');
  await waitFor(lines, 2);
  child.stdin.end(JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'ping' }));
  await closed;
  assert.equal(lines[0].error.code, -32600);
  assert.deepEqual(lines.slice(1).map((l) => l.id), [2, 3]);
});

function fake() {
  const input = new EventEmitter();
  input.setEncoding = () => {};
  const out = [];
  startServer(input, { write: (s) => out.push(JSON.parse(s)) });
  const settle = () => new Promise((r) => setTimeout(r, 60));
  return { input, out, settle };
}
const ping = (id) => JSON.stringify({ jsonrpc: '2.0', id, method: 'ping' });
// L'errore di scarto e sincrono, le risposte sono asincrone: confronto senza ordine.
const codes = (out) => out.map((o) => (o.error ? o.error.code : o.id)).sort((a, b) => a - b);

test('limite 1 MiB: riga di MAX caratteri accettata, MAX+1 scartata (stesso chunk)', async () => {
  const f = fake();
  f.input.emit('data', 'x'.repeat(MAX) + '\n' + 'x'.repeat(MAX + 1) + '\n' + ping(1) + '\n');
  await f.settle();
  assert.deepEqual(codes(f.out), [-32700, -32600, 1]);
});

test('limite 1 MiB: riga spezzata in chunk, MAX accettata e MAX+1 scartata una volta', async () => {
  const f = fake();
  f.input.emit('data', 'x'.repeat(MAX));
  f.input.emit('data', '\n');
  f.input.emit('data', 'x'.repeat(MAX + 1));
  f.input.emit('data', '\n' + ping(2) + '\n');
  await f.settle();
  assert.deepEqual(codes(f.out), [-32700, -32600, 2]);
});

test('righe vuote o di soli spazi ignorate, anche in prima posizione dopo uno scarto', async () => {
  const f = fake();
  f.input.emit('data', '\n  \n' + ping(1) + '\n');
  f.input.emit('data', 'y'.repeat(MAX + 5));
  f.input.emit('data', '\n');
  f.input.emit('data', ping(2) + '\n');
  await f.settle();
  assert.deepEqual(codes(f.out), [-32600, 1, 2]);
});

test('end senza newline: elabora l ultima riga; dopo uno scarto non risponde', async () => {
  const a = fake();
  a.input.emit('data', ping(1));
  a.input.emit('end');
  await a.settle();
  assert.deepEqual(codes(a.out), [1]);
  const b = fake();
  b.input.emit('data', 'z'.repeat(MAX + 1));
  b.input.emit('data', ping(2));
  b.input.emit('end');
  await b.settle();
  assert.deepEqual(codes(b.out), [-32600]);
  const c = fake();
  c.input.emit('data', '   ');
  c.input.emit('end');
  await c.settle();
  assert.deepEqual(c.out, []);
});

test('expect: ignorato da ptc_validate, non stringa o vuoto ignorato da ptc_run', async () => {
  const v = await call(1, 'ptc_validate', { plan: PLAN, expect: 'sha256:0000' });
  assert.equal(v.result.isError, false);
  for (const expect of ['', 5, true, {}]) {
    const r = await call(2, 'ptc_run', { plan: PLAN, expect });
    assert.equal(r.result.isError, false);
  }
});

test('arguments non oggetto o null -> E_SCHEMA; eccezione interna -> -32603', async () => {
  for (const args of [null, 'x', 7, true]) {
    const r = await call(1, 'ptc_validate', args);
    assert.equal(JSON.parse(r.result.content[0].text).error.code, 'E_SCHEMA');
  }
  const e = await handleLine(ping(8), async () => { throw new Error('boom'); });
  assert.deepEqual(e, { jsonrpc: '2.0', id: 8, error: { code: -32603, message: 'errore interno' } });
});
