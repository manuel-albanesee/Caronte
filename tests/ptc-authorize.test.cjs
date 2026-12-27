'use strict';
// Autorizzazione PTC: F04 T10, T11, T12, T30 e unit diretti di authorize.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { SRC, tempDir, gitRepo, put, trySymlink } = require('./helpers/formal-lab.cjs');

const A = require(path.join(SRC, 'tools', 'ptc-local', 'authorize.cjs'));
const { dispatch, createSession } = require(path.join(SRC, 'tools', 'ptc-local', 'ptc-mcp-server.cjs'));
const { fingerprintStrongOf } = require(path.join(SRC, 'tools', 'ptc-local', 'ptc-local.cjs'));
const CLI = path.join(SRC, 'tools', 'ptc-local', 'ptc-local.cjs');
const SECRET = 'SEGRETO-XYZ-123';

let seq = 0;
const callIn = async (session, plan) => (await dispatch({
  id: ++seq, method: 'tools/call', params: { name: 'ptc_run', arguments: { plan: typeof plan === 'string' ? plan : JSON.stringify(plan) } },
}, session)).result;
const textOf = (r) => r.content[0].text;
const withCwd = async (root, fn) => {
  const cwd = process.cwd();
  process.chdir(root);
  try { return await fn(); } finally { process.chdir(cwd); }
};
const cli = (root, plan) => {
  const f = path.join(tempDir({ after() {} }), 'piano.json');
  fs.writeFileSync(f, JSON.stringify(plan));
  try { return spawnSync(process.execPath, [CLI, f], { cwd: root, encoding: 'utf8' }); } finally { fs.rmSync(path.dirname(f), { recursive: true, force: true }); }
};
const denies = (input, re) => assert.throws(() => A.normalizeInput(input), (e) => e.code === 'E_PATH_DENIED' && (!re || re.test(e.message)));
function linkedRepo(t) {
  const root = gitRepo(t, { 'a.txt': 'ciao\n', 'b.txt': 'ciao\nciao\n' });
  const outside = put(tempDir(t), 'out.txt', 'ciao\n' + SECRET + '\n');
  if (!trySymlink(t, outside, path.join(tempDir(t), 'probe'))) return null;
  return { root, outside };
}

test('F04 T10: link fuori root non cambia il conteggio e non espone segreti', async (t) => {
  const lab = linkedRepo(t);
  if (!lab) return;
  const { root, outside } = lab;
  const plan = { recipe: 'grep_count', pattern: 'ciao', glob: '*.txt' };
  const base = cli(root, plan);
  assert.equal(base.status, 0, base.stderr);
  fs.symlinkSync(outside, path.join(root, 'c.txt'));
  const withLink = cli(root, plan);
  assert.equal(withLink.stdout, base.stdout);
  assert.ok(!withLink.stdout.includes(SECRET));
});

test('F04 T10: read_file con riferimento dinamico a file .env e negato', async (t) => {
  const lab = linkedRepo(t);
  if (!lab) return;
  const { root } = lab;
  fs.writeFileSync(path.join(root, '.env'), SECRET + '\n');
  fs.writeFileSync(path.join(root, 'list.txt'), '.env\n');
  const plan = {
    version: 1,
    steps: [
      { id: 'l', tool: 'readFile', args: { path: 'list.txt' } },
      { id: 'r', tool: 'readFile', args: { path: { ref: 'l.text' } } },
    ],
    output: 'r',
  };
  const r = cli(root, plan);
  assert.ok(!(r.stdout + r.stderr).includes(SECRET));
  assert.match(r.stdout + r.stderr, /E_PATH_DENIED/);
});

test('F04 T10: secure nega a.txt:s, CON.txt, docs/.env. e .ENV', (t) => {
  const root = tempDir(t);
  for (const p of ['a.txt:s', 'CON.txt', 'docs/.env.', '.ENV']) {
    assert.throws(() => A.secure({ root }, p), (e) => e.code === 'E_PATH_DENIED', p);
  }
});

test('F04 T11: cache calda, input sostituito da link verso .env, uscita come a freddo', async (t) => {
  const root = gitRepo(t, { 'p.txt': 'x\n' });
  fs.writeFileSync(path.join(root, '.env'), 'x\n');
  const query = { recipe: 'file_stats', glob: 'p.txt' };
  await withCwd(root, async () => {
    const warm = createSession({ enabled: true, cache: true, root });
    await callIn(warm, query);
    assert.equal(warm.cache.stats().count, 1);
    fs.unlinkSync(path.join(root, 'p.txt'));
    if (!trySymlink(t, path.join(root, '.env'), path.join(root, 'p.txt'))) return;
    const hot = await callIn(warm, query);
    const fresh = await callIn(createSession({ enabled: true, cache: true, root }), query);
    assert.equal(textOf(hot), textOf(fresh));
    assert.equal(warm.cache.stats().hits, 0);
  });
});

test('F04 T11: handle di un\'altra sessione, release altrui, binding incompleto', async (t) => {
  const root = gitRepo(t, { 'p.txt': 'x\n' });
  await withCwd(root, async () => {
    const a = createSession({ enabled: true, root });
    const b = createSession({ enabled: true, root });
    const meta = JSON.parse(textOf(await callIn(a, { recipe: 'file_stats', glob: 'p.txt', store: true })));
    for (const op of ['get', 'slice']) {
      const r = await callIn(b, { handle: meta.handle, op });
      assert.match(textOf(r), /E_HANDLE/);
    }
    assert.match(textOf(await callIn(b, { handle: meta.handle, op: 'release' })), /E_HANDLE/);
    const own = await callIn(a, { handle: meta.handle, op: 'get' });
    assert.ok(!own.isError);

    const bad = createSession({ enabled: true, cache: true, root, randomId: () => '' });
    assert.equal(bad.store, null);
    assert.equal(bad.cache, null);
    assert.match(textOf(await callIn(bad, { recipe: 'file_stats', glob: 'p.txt', store: true })), /E_|rifiutat|non/);
    assert.match(textOf(await callIn(bad, { handle: meta.handle, op: 'get' })), /E_HANDLE/);
  });
});

test('F04 T11: perms diverso, nessun hit', async (t) => {
  const root = gitRepo(t, { 'p.txt': 'x\n' });
  await withCwd(root, async () => {
    const s = createSession({ enabled: true, cache: true, root });
    const query = { recipe: 'file_stats', glob: 'p.txt' };
    await callIn(s, query);
    s.binding.perms = 'altri-permessi';
    await callIn(s, query);
    assert.equal(s.cache.stats().hits, 0);
  });
});

test('F04 T12: stesso piano da CLI e da MCP, stesso testo', async (t) => {
  const root = gitRepo(t, { 'a.txt': 'ciao\n', 'b.txt': 'ciao\nciao\n' });
  const plan = { recipe: 'file_stats', glob: '*.txt' };
  const c = cli(root, plan);
  assert.equal(c.status, 0, c.stderr);
  const m = await withCwd(root, () => callIn(createSession({ enabled: true, root }), plan));
  assert.equal(textOf(m).trim(), c.stdout.trim());
});

test('F04 T30: file sostituito da link con contenuto identico, get e slice negati poi E_HANDLE', async (t) => {
  const root = gitRepo(t, { 'p.txt': 'x\n' });
  const outside = put(tempDir(t), 'out.txt', 'x\n');
  await withCwd(root, async () => {
    const s = createSession({ enabled: true, cache: true, root });
    const meta = JSON.parse(textOf(await callIn(s, { recipe: 'file_stats', glob: 'p.txt', store: true })));
    fs.unlinkSync(path.join(root, 'p.txt'));
    if (!trySymlink(t, outside, path.join(root, 'p.txt'))) return;
    for (const op of ['get', 'slice']) {
      const r = await callIn(s, { handle: meta.handle, op });
      assert.ok(r.isError);
      assert.match(textOf(r), /E_PATH_DENIED/);
      assert.match(textOf(r), /handle non piu valido: un input non e piu autorizzato/);
      assert.match(textOf(await callIn(s, { handle: meta.handle, op })), /E_HANDLE/);
      fs.unlinkSync(path.join(root, 'p.txt'));
      fs.writeFileSync(path.join(root, 'p.txt'), 'x\n');
      break;
    }
    assert.equal(s.cache.stats().hits, 0);
  });
});

// ---------- diretti ----------
test('normalizeInput: tipi, separatori, punti e messaggi esatti', () => {
  for (const bad of [undefined, null, 5, '']) assert.throws(() => A.normalizeInput(bad), (e) => e.code === 'E_TOOL' && e.message === 'percorso non valido');
  assert.deepEqual(A.normalizeInput('./a//b\\c/./d'), ['a', 'b', 'c', 'd']);
  denies('/etc/x', /^percorso assoluto o con byte nulli$/);
  denies('C:\\x', /^percorso assoluto o con byte nulli$/);
  denies('a\0b', /^percorso assoluto o con byte nulli$/);
  denies('a/../b', /^segmento "\.\." non ammesso$/);
  denies('a/.env', /^percorso in denylist: a\/\.env$/);
  denies('a:b', /^nome con ":" non ammesso$/);
  denies('con', /^nome riservato Windows$/);
  denies('a./b', /^nome con punto o spazio finale$/);
});

test('nomi riservati negati e quasi uguali ammessi', () => {
  for (const n of ['con', 'PRN', 'AUX', 'NUL', 'COM1', 'com9', 'LPT1', 'LPT9', 'con.txt', 'nul.tar.gz', 'COM1.x']) denies(n, /riservato/);
  for (const n of ['COM0', 'COM10', 'CONSOLE.txt', 'LPT', 'NULL.md', 'a.CON']) assert.deepEqual(A.normalizeInput(n), [n]);
});

test('due punti, punto o spazio finale in ogni segmento', () => {
  for (const p of ['a:b/c/d', 'a/b:c/d', 'a/b/c:d', 'a:']) denies(p, /":"/);
  for (const p of ['a./b/c', 'a/b./c', 'a/b/c.', 'a /b/c', 'a/b /c', 'a/b/c ']) denies(p, /finale/);
});

test('denylist: ogni nome negato, quasi uguali ammessi', () => {
  const names = ['.git', 'node_modules', '.npmrc', '.netrc', '.pypirc', '.git-credentials', '.docker', '.aws', '.ssh', '.gnupg',
    'caronte-routing', 'caronte-telemetry', 'claude-routing-work', '.env', '.env.local', 'a.pem', 'a.key', 'a.p12', 'a.pfx', 'a.kdbx',
    'id_rsa', 'id_dsa', 'id_ecdsa', 'id_ed25519.pub', 'credentials', 'credentials.json', 'secrets', 'secrets.yml', '.GIT', 'Node_Modules'];
  for (const n of names) {
    assert.equal(A.isDeniedName(n), true, n);
    denies('x/' + n + '/y', /^percorso in denylist: /);
  }
  for (const n of ['.envrc', 'x.pemx', 'id_foo', 'git', 'node_module', 'a.keys', 'xcredentials', 'asecrets', '.gitx']) assert.equal(A.isDeniedName(n), false, n);
  assert.equal(A.isDenied(['a', '.git']), true);
  assert.equal(A.isDenied(['a', 'b']), false);
  assert.equal(A.isDenied([]), false);
});

test('inside', () => {
  const r = path.resolve('/tmp/rootx');
  assert.equal(A.inside(r, r), true);
  assert.equal(A.inside(r, path.join(r, 'a', 'b')), true);
  assert.equal(A.inside(r, path.join(r, '..', 'altro')), false);
  assert.equal(A.inside(r, path.resolve('/tmp')), false);
  assert.equal(A.inside(r, path.join(r, '..foo')), true);
  assert.equal(A.inside(r, path.resolve('/etc')), false);
});

test('trySecure: null su diniego, rilancia E_TOOL', (t) => {
  const root = tempDir(t);
  assert.equal(A.trySecure({ root }, '.env'), null);
  assert.deepEqual(A.trySecure({ root }, 'a/b.txt'), { rel: 'a/b.txt', abs: path.join(root, 'a', 'b.txt') });
  assert.throws(() => A.trySecure({ root }, ''), (e) => e.code === 'E_TOOL');
});

test('authorizedFingerprint: uguale a fingerprintStrongOf, DENIED, assente', (t) => {
  const root = tempDir(t);
  put(root, 'a.txt', 'aaa');
  put(root, 'd/b.txt', 'bbb');
  const paths = ['a.txt', 'd/b.txt'];
  assert.deepEqual(A.authorizedFingerprint(root, paths), fingerprintStrongOf(root, paths));
  assert.match(A.authorizedFingerprint(root, ['a.txt'])['a.txt'], /^[0-9a-f]{64}$/);
  const r = A.authorizedFingerprint(root, ['a.txt', '.env', 'manca.txt', '../x']);
  assert.equal(r['.env'], A.DENIED);
  assert.equal(r['../x'], A.DENIED);
  assert.ok(!('manca.txt' in r));
  assert.ok('a.txt' in r);
  assert.deepEqual(A.authorizedFingerprint(root, []), {});
});

test('authorizedFingerprint: budget dei byte, uguale ammesso e +1 no, senza leggere oltre', (t) => {
  const root = tempDir(t);
  put(root, 'a.txt', '12345');
  put(root, 'b.txt', '123');
  assert.deepEqual(Object.keys(A.authorizedFingerprint(root, ['a.txt', 'b.txt'], { maxBytes: 8 })), ['a.txt', 'b.txt']);
  assert.deepEqual(Object.keys(A.authorizedFingerprint(root, ['a.txt', 'b.txt'], { maxBytes: 7 })), ['a.txt']);
  assert.deepEqual(Object.keys(A.authorizedFingerprint(root, ['a.txt'], { maxBytes: 4 })), []);
  // un file oltre il budget non viene letto
  const real = fs.readFileSync;
  const read = [];
  fs.readFileSync = (p, ...r) => { read.push(String(p)); return real(p, ...r); };
  try { A.authorizedFingerprint(root, ['a.txt'], { maxBytes: 4 }); } finally { fs.readFileSync = real; }
  assert.deepEqual(read.filter((p) => p.endsWith('a.txt')), []);
});

test('authorizedFingerprint: budget di tempo con now iniettato', (t) => {
  const root = tempDir(t);
  put(root, 'a.txt', 'a');
  put(root, 'b.txt', 'b');
  const clock = (...ticks) => { let i = 0; return () => ticks[Math.min(i++, ticks.length - 1)]; };
  // t0=0; primo controllo a 100 (== maxMs, ammesso), secondo a 101 (oltre)
  assert.deepEqual(Object.keys(A.authorizedFingerprint(root, ['a.txt', 'b.txt'], { maxMs: 100, now: clock(0, 100, 101) })), ['a.txt']);
  assert.deepEqual(Object.keys(A.authorizedFingerprint(root, ['a.txt', 'b.txt'], { maxMs: 100, now: clock(0, 100, 100) })), ['a.txt', 'b.txt']);
  assert.deepEqual(Object.keys(A.authorizedFingerprint(root, ['a.txt'], { maxMs: 100, now: clock(0, 101) })), []);
});

test('bindingComplete: ogni campo assente, vuoto, non stringa; null e stringa', () => {
  const ok = { project: 'p', worktree: 'w', session: 's', perms: 'x', revision: 'r' };
  assert.equal(A.bindingComplete(ok), true);
  for (const k of Object.keys(ok)) {
    const miss = { ...ok }; delete miss[k];
    assert.equal(A.bindingComplete(miss), false, 'assente ' + k);
    assert.equal(A.bindingComplete({ ...ok, [k]: '' }), false, 'vuoto ' + k);
    assert.equal(A.bindingComplete({ ...ok, [k]: 5 }), false, 'numero ' + k);
    assert.equal(A.bindingComplete({ ...ok, [k]: null }), false, 'null ' + k);
  }
  assert.equal(A.bindingComplete(null), false);
  assert.equal(A.bindingComplete('stringa'), false);
});

test('handles con mappa DENIED, assente, vuota', () => {
  const { createStore } = require(path.join(SRC, 'tools', 'ptc-local', 'handles.cjs'));
  const b = { project: 'p', worktree: 'w', session: 's', perms: 'x', revision: 'r' };
  const mk = (inputs) => { const st = createStore(); return [st, st.put(b, 'testo', inputs)]; };
  let [st, p] = mk({ 'a.txt': A.DENIED });
  let g = st.get(p.id, b, () => ({ 'a.txt': A.DENIED }));
  assert.equal(g.code, 'E_PATH_DENIED');
  [st, p] = mk({ 'a.txt': 'h1' });
  g = st.get(p.id, b, () => ({}));
  assert.equal(g.ok, false);
  [st, p] = mk({});
  g = st.get(p.id, b, () => ({}));
  assert.equal(g.ok, true);
});

test('inside: maiuscole diverse contano ovunque tranne che su Windows', () => {
  const r = path.resolve('/tmp/rootx');
  assert.equal(A.inside(r, path.join(r.toUpperCase(), 'a')), process.platform === 'win32');
});

test('authorizedFingerprint: percorsi negati o assenti non consumano il budget dei byte', (t) => {
  const root = tempDir(t);
  put(root, 'a.txt', '12345');
  put(root, 'vuoto.txt', '');
  assert.deepEqual(Object.keys(A.authorizedFingerprint(root, ['.env', 'a.txt'], { maxBytes: 5 })), ['.env', 'a.txt']);
  assert.deepEqual(Object.keys(A.authorizedFingerprint(root, ['manca.txt', 'vuoto.txt'], { maxBytes: 0 })), ['vuoto.txt']);
});

// ---------- store, cache e Worker ----------
const PTC = path.join(SRC, 'tools', 'ptc-local', 'ptc-local.cjs');
const { runPlan } = require(PTC);
const COUNT = { recipe: 'grep_count', pattern: 'aaa', glob: 'd/*.txt' };
const errorOf = (r) => JSON.parse(r.stdout).error;

test('store: input sparito prima del salvataggio o deposito pieno, nessun handle', async (t) => {
  const root = tempDir(t);
  put(root, 'd/a.txt', 'aaa\n');
  const puts = [];
  const opts = { root, handles: { put: (text, inputs) => { puts.push(inputs); return { ok: false, code: 'E_LIMIT', reason: 'handle_too_large' }; } } };
  const full = await runPlan(JSON.stringify({ ...COUNT, store: true }), opts);
  assert.deepEqual([errorOf(full).code, errorOf(full).message, full.exitCode !== 0], ['E_LIMIT', 'handle_too_large', true]);
  assert.deepEqual(Object.keys(puts[0]), ['d/a.txt']);
  // Il file sparisce dopo la lettura e prima dell'impronta.
  let reads = 0;
  const late = await runPlan(JSON.stringify({ ...COUNT, store: true }), { ...opts, get expect() { reads += 1; if (reads === 2) fs.rmSync(path.join(root, 'd', 'a.txt')); return undefined; } });
  assert.deepEqual([errorOf(late).code, errorOf(late).message], ['E_INCOMPLETE', 'store rifiutato: input non verificabili']);
  assert.equal(puts.length, 1);
});

// Carica i moduli con un Worker sostituito; ripristina tutto alla fine.
function withWorker(t, Fake) {
  const threads = require('node:worker_threads'), real = threads.Worker;
  const names = [PTC, path.join(SRC, 'tools', 'ptc-local', 'ptc-mcp-server.cjs')].map((p) => require.resolve(p));
  const saved = names.map((name) => require.cache[name]);
  names.forEach((name) => delete require.cache[name]);
  threads.Worker = Fake(real);
  t.after(() => { threads.Worker = real; names.forEach((name, i) => { require.cache[name] = saved[i]; }); });
  return names.map((name) => require(name));
}

test('Worker: errore o uscita senza risposta danno E_INTERNAL una volta sola', async (t) => {
  const { EventEmitter } = require('node:events');
  let events, stopped = 0;
  const [ptc] = withWorker(t, () => class extends EventEmitter {
    constructor() { super(); setImmediate(() => events.forEach((event) => this.emit(...event))); }
    terminate() { stopped += 1; }
  });
  const root = tempDir(t);
  put(root, 'd/a.txt', 'aaa\n');
  for (const [list, message] of [[[['error', new Error('memoria')], ['exit', 1]], 'memoria'], [[['exit', 0]], 'worker terminato']]) {
    events = list; stopped = 0;
    const r = await ptc.runPlan(JSON.stringify(COUNT), { root, useWorker: true });
    await new Promise(setImmediate);
    assert.deepEqual([errorOf(r).code, errorOf(r).message, r.exitCode !== 0, stopped], ['E_INTERNAL', message, true, 1]);
  }
});

test('Worker: il server MCP esegue ogni piano fuori dal processo principale', async (t) => {
  let started = 0;
  const [, server] = withWorker(t, (Real) => class extends Real { constructor(...args) { super(...args); started += 1; } });
  const root = tempDir(t);
  put(root, 'd/a.txt', 'aaa\n');
  await withCwd(root, async () => {
    const r = await server.dispatch({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'ptc_run', arguments: { plan: JSON.stringify({ recipe: 'file_stats', glob: 'd/*.txt' }) } } }, null);
    assert.equal(r.result.isError, false);
  });
  assert.equal(started, 1);
});

test('cache: tempi di verifica in millisecondi e radice sparita mai servita dalla cache', async (t) => {
  const { createCache } = require(path.join(SRC, 'tools', 'ptc-local', 'cache.cjs'));
  const root = tempDir(t), cache = createCache({ now: Date.now });
  put(root, 'd/altro.md', 'x');
  const empty = await runPlan(JSON.stringify(COUNT), { root, cache });
  await runPlan(JSON.stringify(COUNT), { root, cache });
  const { hits, verifyMs, scanMs } = cache.stats();
  assert.equal(hits, 1);
  assert.ok(verifyMs >= 0 && scanMs > 0 && verifyMs + scanMs < 60000, `${verifyMs} ${scanMs}`);
  fs.rmSync(root, { recursive: true });
  const after = await runPlan(JSON.stringify(COUNT), { root, cache });
  const fresh = await runPlan(JSON.stringify(COUNT), { root });
  assert.equal(after.stdout, fresh.stdout);
  assert.notEqual(after.stdout, empty.stdout);
});

test('F04 T30: una radice scritta in altra forma (nome corto o collegamento) legge i suoi file e nega quelli fuori', (t) => {
  const lab = linkedRepo(t);
  if (!lab) return;
  const alias = path.join(tempDir(t), 'alias');
  fs.symlinkSync(lab.root, alias, 'junction');
  assert.deepEqual(A.secure({ root: alias }, 'a.txt'), { rel: 'a.txt', abs: path.join(alias, 'a.txt') });
  assert.deepEqual(A.secure({ root: alias }, 'nuovo/file.txt').abs, path.join(alias, 'nuovo', 'file.txt'));
  fs.symlinkSync(lab.outside, path.join(lab.root, 'c.txt'));
  assert.throws(() => A.secure({ root: alias }, 'c.txt'), { code: 'E_PATH_DENIED', message: 'percorso fuori dalla root: c.txt' });
  fs.mkdirSync(path.join(lab.root, '.aws'));
  fs.writeFileSync(path.join(lab.root, '.aws', 'x'), SECRET);
  fs.symlinkSync(path.join(lab.root, '.aws'), path.join(lab.root, 'd'), 'junction');
  assert.throws(() => A.secure({ root: alias }, 'd/x'), { code: 'E_PATH_DENIED', message: 'percorso in denylist: d/x' });
  assert.match(A.authorizedFingerprint(alias, ['a.txt'])['a.txt'], /^[0-9a-f]{64}$/);
});
