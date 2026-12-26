'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const SERVER = path.join(__dirname, '..', 'tools', 'ptc-local', 'ptc-mcp-server.cjs');
const { runPlan } = require(path.join(__dirname, '..', 'tools', 'ptc-local', 'ptc-local.cjs'));
const { handleLine, startServer, TOOLS, MCP_RECIPES } = require(SERVER);
const { RECIPES } = require(path.join(__dirname, '..', 'tools', 'ptc-local', 'recipes.cjs'));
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
const RECIPE = { recipe: 'multi_grep', patterns: ['contenuto'], glob: '*.txt' };
const RECIPE_PLAN = JSON.stringify(RECIPE);
const SCOPE_MSG = 'operazione non ammessa via MCP: solo le ricette icm_summary, file_stats, multi_grep (vantaggio misurato); per il resto usa Read, Grep o Glob';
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

test('ptc_run: ricetta ammessa su fixture, output uguale al runner', async () => {
  const expected = await runPlan(RECIPE_PLAN, { root: FIXTURE, useWorker: true });
  const r = await call(7, 'ptc_run', { plan: RECIPE_PLAN });
  assert.equal(JSON.parse(r.result.content[0].text).data.length, 6);
  assert.equal(r.id, 7);
  assert.equal(r.result.isError, false);
  assert.equal(r.result.content[0].text, expected.stdout);
  assert.equal(r.result.content[0].type, 'text');
});

test('ptc_run: expect corretto passa, errato -> E_EXPECT', async () => {
  const ok = await runPlan(RECIPE_PLAN, { root: FIXTURE, useWorker: true });
  const good = await call(1, 'ptc_run', { plan: RECIPE_PLAN, expect: ok.outputHash });
  assert.equal(good.result.isError, false);
  const bad = await call(2, 'ptc_run', { plan: RECIPE_PLAN, expect: 'sha256:0000' });
  assert.equal(bad.result.isError, true);
  assert.equal(JSON.parse(bad.result.content[0].text).error.code, 'E_EXPECT');
});

test('ptc_validate: piano valido e non valido', async () => {
  const ok = await call(1, 'ptc_validate', { plan: RECIPE_PLAN });
  assert.equal(ok.result.isError, false);
  assert.deepEqual(JSON.parse(ok.result.content[0].text), { valid: true });
  const bad = await call(2, 'ptc_validate', { plan: JSON.stringify({ recipe: 'multi_grep', patterns: [], glob: '*.txt' }) });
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
  send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'ptc_run', arguments: { plan: RECIPE_PLAN } } });
  await waitFor(lines, 3);
  child.stdin.end();
  await closed;
  assert.equal(lines.length, 3);
  const byId = Object.fromEntries(lines.map((l) => [l.id, l]));
  assert.equal(byId[1].result.protocolVersion, '2025-06-18');
  assert.equal(byId[2].result.tools.length, 2);
  const expected = await runPlan(RECIPE_PLAN, { root: FIXTURE, useWorker: true });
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
  const v = await call(1, 'ptc_validate', { plan: RECIPE_PLAN, expect: 'sha256:0000' });
  assert.equal(v.result.isError, false);
  for (const expect of ['', 5, true, {}]) {
    const r = await call(2, 'ptc_run', { plan: RECIPE_PLAN, expect });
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

const scopeErr = (r) => {
  assert.equal(r.result.isError, true);
  assert.deepEqual(JSON.parse(r.result.content[0].text), { error: { code: 'E_SCOPE', message: SCOPE_MSG, step: null } });
};
const OUT_OF_SCOPE = Object.keys(RECIPES).filter((id) => !MCP_RECIPES.includes(id));

test('MCP_RECIPES: le tre ricette ammesse, congelate, presenti nel catalogo', () => {
  assert.deepEqual([...MCP_RECIPES], ['icm_summary', 'file_stats', 'multi_grep']);
  assert.equal(Object.isFrozen(MCP_RECIPES), true);
  for (const id of MCP_RECIPES) assert.ok(RECIPES[id], id);
  assert.ok(OUT_OF_SCOPE.length > 0);
});

test('E_SCOPE: ogni ricetta fuori da MCP_RECIPES, con run e validate', async () => {
  for (const id of OUT_OF_SCOPE) {
    for (const name of ['ptc_run', 'ptc_validate']) scopeErr(await call(1, name, { plan: JSON.stringify({ recipe: id, glob: '*.txt' }) }));
  }
});

test('E_SCOPE: piani liberi, array, scalari, null, handle in validate, nome ricetta non esatto', async () => {
  const plans = [PLAN, '[1]', '[]', '5', '"multi_grep"', 'true', 'null', '{}', '{"recipe":5}', '{"recipe":["multi_grep"]}',
    '{"recipe":"MULTI_GREP"}', '{"recipe":" multi_grep"}', '{"recipe":"multi_grep "}', '{"recipe":"toString"}', '{"handle":"h_x","op":"get"}'];
  for (const plan of plans) {
    for (const name of ['ptc_run', 'ptc_validate']) {
      if (name === 'ptc_run' && plan.startsWith('{"handle"')) continue;
      scopeErr(await call(1, name, { plan }));
    }
  }
});

test('ambito: JSON rotto e plan vuoto restano E_SCHEMA, ricetta ammessa con campi non validi non e E_SCOPE', async () => {
  for (const name of ['ptc_run', 'ptc_validate']) {
    for (const plan of ['{non json', '', '{"recipe":']) {
      const r = await call(1, name, { plan });
      assert.equal(r.result.isError, true);
      assert.equal(JSON.parse(r.result.content[0].text).error.code, 'E_SCHEMA');
    }
    for (const id of MCP_RECIPES) {
      const r = await call(1, name, { plan: JSON.stringify({ recipe: id, zz: 1 }) });
      assert.equal(r.result.isError, true);
      assert.equal(JSON.parse(r.result.content[0].text).error.code, 'E_SCHEMA');
    }
  }
});

test('ambito: ogni ricetta ammessa da lo stesso risultato di runPlan', async () => {
  const plans = [RECIPE_PLAN, JSON.stringify({ recipe: 'file_stats', glob: '*.txt' }), JSON.stringify({ recipe: 'icm_summary', run: 'zz' })];
  for (const plan of plans) {
    const expected = await runPlan(plan, { root: FIXTURE, useWorker: true });
    const r = await call(1, 'ptc_run', { plan });
    assert.equal(r.result.content[0].text, expected.stdout);
    assert.equal(r.result.isError, expected.exitCode !== 0);
    const v = await call(2, 'ptc_validate', { plan });
    assert.deepEqual(JSON.parse(v.result.content[0].text), { valid: true });
  }
});

// ---- Handle di sessione (PTC v3, fase 09) ----
const { createSession, dispatch } = require(SERVER);
const callIn = (session, name, plan) => handleLine(
  JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: { plan: typeof plan === 'string' ? plan : JSON.stringify(plan) } } }),
  (m) => dispatch(m, session));
const textOf = (r) => r.result.content[0].text;
const mkSession = (extra = {}) => createSession({ enabled: true, root: FIXTURE, ...extra });

test('cache: assente di default, store null con solo cache, null senza opzioni', () => {
  assert.equal(mkSession().cache, null);
  const c = createSession({ enabled: false, cache: true, root: FIXTURE });
  assert.equal(c.store, null);
  assert.equal(c.handles, undefined);
  assert.equal(typeof c.cache.stats, 'function');
  assert.equal(createSession({}), null);
});

test('cache: seconda ptc_run identica e hit con stdout identico; clear svuota', async () => {
  const s = mkSession({ cache: true });
  const a = await callIn(s, 'ptc_run', RECIPE);
  const b = await callIn(s, 'ptc_run', RECIPE);
  assert.equal(textOf(a), textOf(b));
  const st = s.cache.stats();
  assert.equal(st.count, 1);
  assert.equal(st.hits, 1);
  assert.equal(st.misses, 1);
  s.clear();
  assert.equal(s.cache.stats().count, 0);
});

test('cache: store:true e operazioni handle non usano la cache', async () => {
  const s = mkSession({ cache: true });
  const st = await callIn(s, 'ptc_run', { ...RECIPE, store: true });
  assert.equal(st.result.isError, false);
  assert.equal(s.cache.stats().count, 0);
  const id = JSON.parse(textOf(st)).handle;
  await callIn(s, 'ptc_run', { handle: id, op: 'get' });
  await callIn(s, 'ptc_run', { handle: id, op: 'release' });
  const stats = s.cache.stats();
  assert.equal(stats.count, 0);
  assert.equal(stats.hits, 0);
});

test('cache: la sessione usa l orologio iniettato per il TTL', () => {
  const clk = { t: 0 };
  const s = mkSession({ cache: true, now: () => clk.t });
  s.cache.put('k', { bytes: 1 });
  clk.t = 299999;
  assert.deepEqual(s.cache.get('k'), { bytes: 1 });
  clk.t = 299999 + 300000;
  assert.equal(s.cache.get('k'), undefined);
});

test('handle: operazione senza sessione, con store null o handle non stringa -> E_HANDLE', async () => {
  const expected = { code: 'E_HANDLE', message: 'handle inesistente o non piu valido', step: null };
  const noSession = await callIn(null, 'ptc_run', { handle: 'x', op: 'get' });
  assert.deepEqual(JSON.parse(textOf(noSession)).error, expected);
  const cacheOnly = createSession({ enabled: false, cache: true, root: FIXTURE });
  const r1 = await callIn(cacheOnly, 'ptc_run', { handle: 'x', op: 'get' });
  assert.deepEqual(JSON.parse(textOf(r1)).error, expected);
  const s = mkSession();
  for (const bad of [5, null, ['x']]) {
    const r = await callIn(s, 'ptc_run', { handle: bad, op: 'get' });
    assert.deepEqual(JSON.parse(textOf(r)).error, expected);
  }
});

test('handle: createSession usa root esplicito o process.cwd()', () => {
  assert.equal(mkSession().root, FIXTURE);
  assert.equal(createSession({ enabled: true }).root, process.cwd());
  assert.equal(createSession({ enabled: false, root: FIXTURE }), null);
});

test('handle: slice, limiti esatti, default offset 0 e isError false', async () => {
  const s = mkSession();
  const put = (text) => s.store.put(s.binding, text, {}).id;
  const arr = JSON.stringify({ data: Array.from({ length: 1005 }, (_, i) => i) });
  const id = put(arr);
  const slice = (extra) => callIn(s, 'ptc_run', { handle: id, op: 'slice', ...extra });
  const def = await slice({});
  assert.equal(def.result.isError, false);
  const d = JSON.parse(textOf(def));
  assert.equal(d.offset, 0);
  assert.equal(d.limit, 1000);
  assert.equal(d.data[0], 0);
  assert.equal(d.data.length, 1000);
  assert.equal(d.total, 1005);
  assert.equal(JSON.parse(textOf(await slice({ offset: 0, limit: 1 }))).data.length, 1);
  assert.equal(JSON.parse(textOf(await slice({ limit: 1000 }))).limit, 1000);
  for (const bad of [{ offset: -1 }, { limit: 0 }, { limit: 1001 }, { offset: 1.5 }, { limit: '5' }]) {
    const r = await slice(bad);
    assert.equal(r.result.isError, true);
    assert.equal(JSON.parse(textOf(r)).error.code, 'E_SCHEMA');
  }
  const get = await callIn(s, 'ptc_run', { handle: id, op: 'get' });
  assert.equal(get.result.isError, false);
  const rel = await callIn(s, 'ptc_run', { handle: id, op: 'release' });
  assert.equal(rel.result.isError, false);
});

test('handle: slice su risultato senza data array o non JSON -> E_SCHEMA', async () => {
  const s = mkSession();
  for (const text of ['{"x":1}', '{"data":5}', 'non json', 'null']) {
    const id = s.store.put(s.binding, text, {}).id;
    const r = await callIn(s, 'ptc_run', { handle: id, op: 'slice' });
    assert.equal(r.result.isError, true);
    assert.deepEqual(JSON.parse(textOf(r)).error, { code: 'E_SCHEMA', message: 'slice richiede un risultato con data array', step: null });
  }
});

test('handle: store:true salva, get/slice/release', async () => {
  const s = mkSession();
  const st = await callIn(s, 'ptc_run', { ...RECIPE, store: true });
  assert.equal(st.result.isError, false);
  const meta = JSON.parse(textOf(st));
  assert.deepEqual(Object.keys(meta).sort(), ['bytes', 'handle', 'outputHash', 'ttlMs']);
  assert.equal(meta.ttlMs, 300000);
  assert.equal(s.store.stats().count, 1);
  const plain = await callIn(s, 'ptc_run', RECIPE);
  const get = await callIn(s, 'ptc_run', { handle: meta.handle, op: 'get' });
  assert.equal(get.result.isError, false);
  assert.equal(textOf(get), textOf(plain));
  assert.equal(meta.bytes, Buffer.byteLength(textOf(plain)));
  const full = JSON.parse(textOf(plain)).data;
  const sl = await callIn(s, 'ptc_run', { handle: meta.handle, op: 'slice', offset: 1, limit: 2 });
  assert.deepEqual(JSON.parse(textOf(sl)), { data: full.slice(1, 3), offset: 1, limit: 2, total: full.length });
  for (const bad of [{ limit: 0 }, { limit: 1001 }, { offset: -1 }, { offset: 1.5 }]) {
    const b = await callIn(s, 'ptc_run', { handle: meta.handle, op: 'slice', ...bad });
    assert.equal(JSON.parse(textOf(b)).error.code, 'E_SCHEMA');
  }
  const rel = await callIn(s, 'ptc_run', { handle: meta.handle, op: 'release' });
  assert.deepEqual(JSON.parse(textOf(rel)), { released: true });
  const again = await callIn(s, 'ptc_run', { handle: meta.handle, op: 'get' });
  assert.deepEqual(JSON.parse(textOf(again)).error, { code: 'E_HANDLE', message: 'handle inesistente o non piu valido', step: null });
  assert.equal(again.result.isError, true);
});

test('handle: interruttore spento, store:true rifiutato e handle non trovato', async () => {
  const st = await call(1, 'ptc_run', { plan: JSON.stringify({ ...RECIPE, store: true }) });
  assert.equal(st.result.isError, true);
  const e = JSON.parse(textOf(st)).error;
  assert.equal(e.code, 'E_SCHEMA');
  assert.equal(e.message, 'store:true richiede una sessione persistente (server MCP con handle attivi)');
  const g = await call(2, 'ptc_run', { plan: JSON.stringify({ handle: 'h_x', op: 'get' }) });
  assert.equal(JSON.parse(textOf(g)).error.code, 'E_HANDLE');
  assert.equal(createSession({ enabled: false, root: FIXTURE }), null);
});

test('handle: sessione estranea non vede gli handle', async () => {
  const a = mkSession();
  const b = mkSession();
  const meta = JSON.parse(textOf(await callIn(a, 'ptc_run', { ...RECIPE, store: true })));
  assert.notEqual(a.binding.session, b.binding.session);
  const r = await callIn(b, 'ptc_run', { handle: meta.handle, op: 'get' });
  assert.equal(JSON.parse(textOf(r)).error.code, 'E_HANDLE');
  assert.equal(a.store.stats().count, 1);
  a.clear();
  assert.equal(a.store.stats().count, 0);
});

test('handle: file cambiato rende lo handle E_HANDLE_STALE una volta sola', async () => {
  const dir = mk({ 'x.txt': 'contenuto x\n' });
  const prev = process.cwd();
  process.chdir(dir);
  try {
    const s = createSession({ enabled: true, root: dir });
    const meta = JSON.parse(textOf(await callIn(s, 'ptc_run', { ...RECIPE, store: true })));
    fs.writeFileSync(path.join(dir, 'x.txt'), 'contenuto x cambiato\n');
    const r1 = await callIn(s, 'ptc_run', { handle: meta.handle, op: 'get' });
    assert.equal(JSON.parse(textOf(r1)).error.code, 'E_HANDLE_STALE');
    const r2 = await callIn(s, 'ptc_run', { handle: meta.handle, op: 'get' });
    assert.equal(JSON.parse(textOf(r2)).error.code, 'E_HANDLE');
  } finally {
    process.chdir(prev);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('handle: store non cambia hash; clear alla chiusura dell input', async () => {
  const s = mkSession();
  const meta = JSON.parse(textOf(await callIn(s, 'ptc_run', { ...RECIPE, store: true })));
  const plain = await callIn(s, 'ptc_run', RECIPE);
  const { hashOf } = require(path.join(__dirname, '..', 'tools', 'ptc-local', 'ptc-local.cjs'));
  assert.equal(meta.outputHash, hashOf(textOf(plain)));
  assert.equal(plain.result.isError, false);
  const input = new EventEmitter();
  input.setEncoding = () => {};
  const b = { input };
  const s2 = mkSession();
  startServer(input, { write: () => {} }, s2);
  s2.store.put(s2.binding, 'x', {});
  assert.equal(s2.store.stats().count, 1);
  b.input.emit('end');
  assert.equal(s2.store.stats().count, 0);
});

test('handle e cache: CARONTE_PTC_HANDLES e CARONTE_PTC_CACHE sono le uniche variabili env lette dal server, solo nel ramo main', () => {
  const src = fs.readFileSync(SERVER, 'utf8');
  const keys = [...src.matchAll(/process\.env\.([A-Z0-9_]+)/g)].map((m) => m[1]);
  assert.deepEqual(keys, ['CARONTE_PTC_HANDLES', 'CARONTE_PTC_CACHE']);
  assert.ok(src.indexOf('process.env') > src.indexOf('require.main === module'));
});
