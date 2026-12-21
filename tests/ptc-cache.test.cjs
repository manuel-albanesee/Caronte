'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TOOLS = path.join(__dirname, '..', 'tools', 'ptc-local');
const { createCache, keyOf, cacheSwitch, MAX_ENTRIES, MAX_BYTES, TTL_MS, CACHE_FORMAT } = require(path.join(TOOLS, 'cache.cjs'));
const { runPlan } = require(path.join(TOOLS, 'ptc-local.cjs'));
const { inputsChanged } = require(path.join(TOOLS, 'handles.cjs'));

const RECIPE = JSON.stringify({ recipe: 'grep_rank', pattern: 'contenuto', glob: '*.txt', limit: 10 });
const mk = (files) => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-cache-')));
  for (const [n, c] of Object.entries(files)) fs.writeFileSync(path.join(dir, n), c);
  return dir;
};
const FILES = { 'a.txt': 'contenuto alfa\n', 'b.txt': 'contenuto beta contenuto\n' };
const run = (dir, cache, extra = {}) => runPlan(RECIPE, { root: dir, cache, useWorker: false, ...extra });
const rm = (dir) => fs.rmSync(dir, { recursive: true, force: true });
const ZERO = { verifyMs: 0, scanMs: 0 };
const entry = (bytes) => ({ bytes });
const clock = (start = 0) => { const c = { t: start, now: () => c.t }; return c; };

// ---------- unitari: limiti e stats completo ----------
test('costanti e interruttore', () => {
  assert.deepEqual([MAX_ENTRIES, MAX_BYTES, TTL_MS, CACHE_FORMAT], [32, 8388608, 300000, 1]);
  for (const v of ['on', '1', 'true']) assert.equal(cacheSwitch(v), true, v);
  for (const v of ['', 'off', '0', 'false', 'ON', 'True', ' on', 'yes', undefined, null, 1, true]) assert.equal(cacheSwitch(v), false, String(v));
});

test('limite voci: 32 entrano, la 33 espelle la meno recente (LRU)', () => {
  const c = createCache({ now: clock().now });
  for (let i = 0; i < 32; i += 1) c.put(`k${String(i).padStart(2, '0')}`, entry(1));
  const keys32 = Array.from({ length: 32 }, (_, i) => `k${String(i).padStart(2, '0')}`).sort();
  assert.deepEqual(c.stats(), { count: 32, bytes: 32, keys: keys32, hits: 0, misses: 0, stale: 0, ...ZERO });
  c.get('k00', () => true); // k00 diventa il piu' recente
  c.put('k32', entry(1));
  const keys = [...keys32.filter((k) => k !== 'k01'), 'k32'].sort();
  assert.deepEqual(c.stats(), { count: 32, bytes: 32, keys, hits: 1, misses: 0, stale: 0, ...ZERO });
});

test('limite byte: 8388608 entra, 8388609 e rifiutato a stato invariato', () => {
  const c = createCache({ now: clock().now });
  assert.equal(c.put('big', entry(8388608)), true);
  assert.deepEqual(c.stats(), { count: 1, bytes: 8388608, keys: ['big'], hits: 0, misses: 0, stale: 0, ...ZERO });
  assert.equal(c.put('over', entry(8388609)), false);
  assert.deepEqual(c.stats(), { count: 1, bytes: 8388608, keys: ['big'], hits: 0, misses: 0, stale: 0, ...ZERO });
  assert.equal(c.put('one', entry(1)), true); // espelle big per fare posto
  assert.deepEqual(c.stats(), { count: 1, bytes: 1, keys: ['one'], hits: 0, misses: 0, stale: 0, ...ZERO });
});

test('TTL di inattivita: 299999 hit, 300000 miss', () => {
  const k = clock();
  const c = createCache({ now: k.now });
  c.put('a', entry(2));
  k.t = 299999;
  assert.ok(c.get('a', () => true));
  assert.deepEqual(c.stats(), { count: 1, bytes: 2, keys: ['a'], hits: 1, misses: 0, stale: 0, ...ZERO });
  k.t = 299999 + 300000; // il tocco ha rinnovato la voce
  assert.equal(c.get('a', () => true), undefined);
  assert.deepEqual(c.stats(), { count: 0, bytes: 0, keys: [], hits: 1, misses: 1, stale: 0, ...ZERO });
});

test('get: voce non valida o check che lancia vale stale e viene scartata; tempi accumulati', () => {
  const c = createCache({ now: clock().now });
  c.put('a', entry(3));
  assert.equal(c.get('a', () => ({ ok: false, verifyMs: 2, scanMs: 5 })), undefined);
  assert.deepEqual(c.stats(), { count: 0, bytes: 0, keys: [], hits: 0, misses: 1, stale: 1, verifyMs: 2, scanMs: 5 });
  c.put('b', entry(3));
  assert.equal(c.get('b', () => { throw new Error('x'); }), undefined);
  assert.equal(c.stats().stale, 2);
  c.put('c', entry(3));
  assert.ok(c.get('c', () => ({ ok: true, verifyMs: 1, scanMs: 4 })));
  assert.deepEqual([c.stats().verifyMs, c.stats().scanMs], [3, 9]);
  c.clear();
  assert.equal(c.stats().count, 0);
  assert.equal(c.get('zz'), undefined);
  assert.equal(c.put('bad', {}), false);
});

test('chiave: dipende da ogni componente e dal formato', () => {
  const base = { project: 'p', worktree: 'w', perms: 'x', runnerRevision: 3, recipeId: 'r', recipeRevision: 1, planHash: 'h' };
  const k = keyOf(base);
  assert.match(k, /^[0-9a-f]{64}$/);
  assert.equal(keyOf({ ...base }), k);
  for (const f of Object.keys(base)) assert.notEqual(keyOf({ ...base, [f]: 'altro' }), k, f);
  assert.notEqual(keyOf({ ...base, format: CACHE_FORMAT + 1 }), k);
});

test('inputsChanged: confronto di impronte', () => {
  assert.equal(inputsChanged({}, () => { throw new Error('non chiamare'); }), false);
  assert.equal(inputsChanged({ a: '1' }, () => ({ a: '1' })), false);
  assert.equal(inputsChanged({ a: '1' }, () => ({ a: '2' })), true);
  assert.equal(inputsChanged({ a: '1' }, () => null), true);
});

// ---------- integrazione con runPlan ----------
test('hit: stdout identico byte per byte, nessuna esecuzione, validazione a ogni lettura', async () => {
  const dir = mk(FILES);
  try {
    const cache = createCache({ now: Date.now });
    const off = await run(dir, undefined);
    const miss = await run(dir, cache);
    assert.equal(cache.stats().count, 1);
    const hit = await run(dir, cache);
    assert.equal(hit.stdout, off.stdout);
    assert.equal(miss.stdout, off.stdout);
    assert.equal(hit.exitCode, 0);
    assert.equal(hit.outputHash, off.outputHash);
    const s = cache.stats();
    assert.deepEqual([s.hits, s.misses, s.stale, s.count], [1, 1, 0, 1]);
    assert.equal(Object.keys(hit).includes('hit'), false);
    assert.equal((await run(dir, cache, { expect: 'sbagliato' })).exitCode !== 0, true);
    assert.equal((await run(dir, cache, { expect: off.outputHash })).stdout, off.stdout);
  } finally { rm(dir); }
});

test('T24: modifica a parita di lunghezza e mtime ripristinato invalida', async () => {
  const dir = mk(FILES);
  try {
    const cache = createCache({ now: Date.now });
    const before = await run(dir, cache);
    const f = path.join(dir, 'b.txt');
    const st = fs.statSync(f);
    fs.writeFileSync(f, 'contenuta beta contenuta\n');
    assert.equal(fs.statSync(f).size, st.size);
    fs.utimesSync(f, st.atime, st.mtime);
    const after = await run(dir, cache);
    assert.notEqual(after.stdout, before.stdout);
    assert.equal(after.stdout, (await run(dir, undefined)).stdout);
    assert.equal(cache.stats().stale, 1);
  } finally { rm(dir); }
});

test('T30: creazione, rimozione, rinomina di file che soddisfano il glob invalidano', async () => {
  const dir = mk(FILES);
  try {
    const cache = createCache({ now: Date.now });
    await run(dir, cache);
    fs.writeFileSync(path.join(dir, 'c.txt'), 'contenuto gamma\n');
    const created = await run(dir, cache);
    assert.equal(created.stdout, (await run(dir, undefined)).stdout);
    assert.equal(cache.stats().stale, 1);
    fs.unlinkSync(path.join(dir, 'c.txt'));
    const removed = await run(dir, cache);
    assert.equal(removed.stdout, (await run(dir, undefined)).stdout);
    assert.equal(cache.stats().stale, 2);
    fs.renameSync(path.join(dir, 'a.txt'), path.join(dir, 'z.txt'));
    const renamed = await run(dir, cache);
    assert.equal(renamed.stdout, (await run(dir, undefined)).stdout);
    assert.equal(cache.stats().stale, 3);
    fs.unlinkSync(path.join(dir, 'b.txt'));
    await run(dir, cache);
    assert.equal(cache.stats().stale, 4);
  } finally { rm(dir); }
});

test('T30: retarget di un link invalida', async (t) => {
  const dir = mk({ 'real1.dat': 'contenuto uno\n', 'real2.dat': 'contenuto due\n' });
  try {
    try { fs.symlinkSync(path.join(dir, 'real1.dat'), path.join(dir, 'l.txt')); } catch { t.skip('symlink non disponibili su questa piattaforma'); return; }
    const cache = createCache({ now: Date.now });
    await run(dir, cache);
    fs.unlinkSync(path.join(dir, 'l.txt'));
    fs.symlinkSync(path.join(dir, 'real2.dat'), path.join(dir, 'l.txt'));
    const after = await run(dir, cache);
    assert.equal(after.stdout, (await run(dir, undefined)).stdout);
    assert.ok(cache.stats().stale <= 1);
  } finally { rm(dir); }
});

test('T30: dominio diverso (perms, worktree, radice) non condivide voci', async () => {
  const dir = mk(FILES);
  const other = mk(FILES);
  try {
    const cache = createCache({ now: Date.now });
    await run(dir, cache, { cacheDomain: { worktree: 'w', perms: 'p1' } });
    await run(dir, cache, { cacheDomain: { worktree: 'w', perms: 'p2' } });
    await run(dir, cache, { cacheDomain: { worktree: 'w2', perms: 'p1' } });
    await run(other, cache, { cacheDomain: { worktree: 'w', perms: 'p1' } });
    assert.deepEqual([cache.stats().count, cache.stats().hits], [4, 0]);
    await run(dir, cache, { cacheDomain: { worktree: 'w', perms: 'p1' } });
    assert.equal(cache.stats().hits, 1);
  } finally { rm(dir); rm(other); }
});

test('T28: revisione del runner diversa e ignorata; piano v1 non ricetta identico con cache on/off', async () => {
  const dir = mk(FILES);
  try {
    const cache = createCache({ now: Date.now });
    await run(dir, cache);
    const [key] = cache.stats().keys;
    cache.get(key).runnerRevision = 999;
    const r = await run(dir, cache);
    assert.equal(r.stdout, (await run(dir, undefined)).stdout);
    assert.equal(cache.stats().stale, 1);
    const plan = JSON.stringify({ version: 1, steps: [{ id: 'g', tool: 'glob', args: { pattern: '*.txt' } }, { id: 'n', op: 'count', from: 'g' }], output: 'n' });
    const on = await runPlan(plan, { root: dir, cache, useWorker: false });
    const off = await runPlan(plan, { root: dir, useWorker: false });
    assert.equal(on.stdout, off.stdout);
    assert.equal(on.exitCode, off.exitCode);
  } finally { rm(dir); }
});

test('T26: 8 richieste concorrenti, stdout identici e una sola voce', async () => {
  const dir = mk(FILES);
  try {
    const cache = createCache({ now: Date.now });
    const all = await Promise.all(Array.from({ length: 8 }, () => run(dir, cache)));
    assert.equal(new Set(all.map((r) => r.stdout)).size, 1);
    assert.equal(all[0].stdout, (await run(dir, undefined)).stdout);
    assert.equal(cache.stats().count, 1);
  } finally { rm(dir); }
});

test('T26: errore durante la memorizzazione lascia la cache invariata e il risultato corretto', async () => {
  const dir = mk(FILES);
  try {
    const real = createCache({ now: Date.now });
    const failing = { get: real.get, clear: real.clear, stats: real.stats, put: () => { throw new Error('boom'); } };
    const r = await run(dir, failing);
    assert.equal(r.stdout, (await run(dir, undefined)).stdout);
    assert.deepEqual(real.stats(), { count: 0, bytes: 0, keys: [], hits: 0, misses: 1, stale: 0, ...ZERO });
  } finally { rm(dir); }
});

test('risultati non cacheabili: errore e incompleto non entrano', async () => {
  const dir = mk(FILES);
  try {
    const cache = createCache({ now: Date.now });
    const bad = await runPlan(JSON.stringify({ recipe: 'grep_rank', pattern: '(', glob: '*.txt' }), { root: dir, cache, useWorker: false });
    assert.notEqual(bad.exitCode, 0);
    assert.equal(cache.stats().count, 0);
  } finally { rm(dir); }
});

test('misura: costo di verifica e scansione con N=200 file (orologio reale)', async (t) => {
  const files = {};
  for (let i = 0; i < 200; i += 1) files[`f${String(i).padStart(3, '0')}.txt`] = `contenuto numero ${i}\n`;
  const dir = mk(files);
  try {
    const cache = createCache({ now: Date.now });
    const t0 = Date.now();
    const cold = await run(dir, cache);
    const coldMs = Date.now() - t0;
    const t1 = Date.now();
    const warm = await run(dir, cache);
    const warmMs = Date.now() - t1;
    const s = cache.stats();
    assert.equal(warm.stdout, cold.stdout);
    assert.equal(s.hits, 1);
    assert.ok(s.verifyMs >= 0 && s.scanMs >= 0);
    t.diagnostic(`N=200 freddo=${coldMs}ms caldo=${warmMs}ms verifyMs=${s.verifyMs.toFixed(2)} scanMs=${s.scanMs.toFixed(2)}`);
  } finally { rm(dir); }
});

// ---------- guard di sorgente ----------
test('chiave: sha256 del literal canonico (array annidati, ordine chiavi, undefined)', () => {
  const crypto = require('node:crypto');
  const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
  const k1 = keyOf({ b: [1, { y: 2, x: 1 }, [null]], a: 's', u: undefined });
  const k2 = keyOf({ u: null, a: 's', b: [1, { x: 1, y: 2 }, [null]] });
  assert.equal(k1, k2);
  assert.equal(k1, sha('{"a":"s","b":[1,{"x":1,"y":2},[null]],"format":1,"u":null}'));
  assert.equal(keyOf({}), sha('{"format":1}'));
  assert.equal(keyOf({ n: null, o: {} , e: [] }), sha('{"e":[],"format":1,"n":null,"o":{}}'));
});

test('check: tempi non numerici contano 0, numerici sommati esatti', () => {
  const c = createCache({ now: () => 0 });
  c.put('k', entry(1));
  assert.ok(c.get('k', () => ({ ok: true })));
  assert.ok(c.get('k', () => ({ ok: true, verifyMs: NaN, scanMs: 'x' })));
  let s = c.stats();
  assert.equal(s.verifyMs, 0);
  assert.equal(s.scanMs, 0);
  assert.ok(c.get('k', () => ({ ok: true, verifyMs: 2, scanMs: 3 })));
  assert.ok(c.get('k', () => ({ ok: true, verifyMs: 5, scanMs: 7 })));
  s = c.stats();
  assert.equal(s.verifyMs, 7);
  assert.equal(s.scanMs, 10);
  assert.equal(c.get('k', () => ({ ok: 1 })), undefined);
});

test('espulsione: confini esatti di voci e byte', () => {
  const c = createCache({ now: () => 0, maxEntries: 3, maxBytes: 10 });
  assert.equal(c.put('a', entry(10)), true);
  assert.deepEqual(c.stats().keys, ['a']);
  c.clear();
  c.put('a', entry(1)); c.put('b', entry(1));
  c.put('c', entry(1));
  assert.deepEqual(c.stats().keys, ['a', 'b', 'c']);
  c.put('d', entry(1));
  assert.deepEqual(c.stats().keys, ['b', 'c', 'd']);
  const d = createCache({ now: () => 0, maxEntries: 3, maxBytes: 10 });
  d.put('a', entry(1)); d.put('b', entry(1));
  assert.equal(d.stats().count, 2);
  d.put('c', entry(8));
  assert.deepEqual(d.stats().keys, ['a', 'b', 'c']);
  assert.equal(d.stats().bytes, 10);
  d.put('d', entry(1));
  assert.deepEqual(d.stats().keys, ['b', 'c', 'd']);
  assert.equal(d.stats().bytes, 10);
});

test('put: validita dei byte (null, mancante, non intero, negativo, 0, massimo)', () => {
  const c = createCache({ now: () => 0, maxBytes: 10 });
  for (const bad of [null, undefined, {}, { bytes: 1.5 }, { bytes: '1' }, { bytes: -1 }, { bytes: 11 }]) {
    assert.equal(c.put('k', bad), false);
    const s = c.stats();
    assert.equal(s.count, 0);
    assert.equal(s.bytes, 0);
  }
  assert.equal(c.put('z', entry(0)), true);
  assert.equal(c.stats().count, 1);
  assert.equal(c.stats().bytes, 0);
  assert.equal(c.put('m', entry(10)), true);
  assert.deepEqual(c.stats().keys, ['m', 'z']);
  assert.equal(c.stats().bytes, 10);
  assert.equal(c.put('n', entry(1)), true);
  assert.deepEqual(c.stats().keys, ['n']);
  assert.equal(c.stats().bytes, 1);
});

test('clear: azzera i byte e il limite resta rispettato', () => {
  const c = createCache({ now: () => 0, maxBytes: 10 });
  c.put('a', entry(7));
  c.clear();
  assert.equal(c.stats().bytes, 0);
  assert.equal(c.stats().count, 0);
  assert.equal(c.put('b', entry(10)), true);
  assert.deepEqual(c.stats().keys, ['b']);
  assert.equal(c.stats().bytes, 10);
});

test('maxEntries 0: put su cache vuota entra, la successiva espelle la precedente', () => {
  const c = createCache({ now: () => 0, maxEntries: 0 });
  assert.equal(c.put('a', entry(1)), true);
  assert.deepEqual(c.stats().keys, ['a']);
  assert.equal(c.put('b', entry(1)), true);
  assert.deepEqual(c.stats().keys, ['b']);
  assert.equal(c.stats().bytes, 1);
});

test('sorgente: cache.cjs e puro (niente process, fs, rete, eval)', () => {
  const src = fs.readFileSync(path.join(TOOLS, 'cache.cjs'), 'utf8').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
  assert.equal(/\bprocess\b/.test(src), false);
  assert.equal(/require\(\s*['"](node:)?(fs|net|http|https|child_process|vm|worker_threads|os)['"]/.test(src), false);
  assert.equal(/\beval\s*\(|new Function|Date\.now|performance\./.test(src), false);
});

test('sorgente: ptc-local.cjs non legge CARONTE_PTC_CACHE; il server lo legge solo nel ramo main', () => {
  const local = fs.readFileSync(path.join(TOOLS, 'ptc-local.cjs'), 'utf8');
  assert.equal(local.includes('CARONTE_PTC_CACHE'), false);
  const server = fs.readFileSync(path.join(TOOLS, 'ptc-mcp-server.cjs'), 'utf8');
  const hits = [...server.matchAll(/process\.env\.CARONTE_PTC_CACHE/g)];
  assert.equal(hits.length, 1);
  assert.ok(hits[0].index > server.indexOf('require.main === module'));
});
