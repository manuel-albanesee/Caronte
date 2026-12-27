'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { inputsChanged, createStore, MAX_HANDLES, MAX_BYTES, TTL_MS, MESSAGES } = require('../tools/ptc-local/handles.cjs');

const B = { project: 'p', worktree: 'w', session: 's', perms: 'x', revision: 'r' };
const NOT_FOUND = { ok: false, code: 'E_HANDLE', message: MESSAGES.notFound };

function mk(opts = {}) {
  let t = 1000;
  let n = 0;
  const clock = { advance: (ms) => { t += ms; } };
  const store = createStore({ now: () => t, randomId: () => 'h' + (n += 1), ...opts });
  return { store, clock };
}

test('inputsChanged: confini (uguale, valore diverso, chiave mancante, chiave in piu, saved vuoto)', () => {
  assert.equal(inputsChanged({ a: 'x', b: 'y' }, () => ({ a: 'x', b: 'y' })), false);
  assert.equal(inputsChanged({ a: 'x', b: 'y' }, () => ({ a: 'x', b: 'z' })), true);
  assert.equal(inputsChanged({ a: 'x', b: 'y' }, () => ({ a: 'x' })), true);
  assert.equal(inputsChanged({ a: 'x' }, () => ({ a: 'x', extra: 'q' })), false);
  assert.equal(inputsChanged({ a: 'x' }, () => null), true);
  let called = false;
  assert.equal(inputsChanged({}, () => { called = true; return {}; }), false);
  assert.equal(called, false);
});

test('costanti esatte e source senza env, fs, rete, eval', () => {
  assert.deepStrictEqual([MAX_HANDLES, MAX_BYTES, TTL_MS], [8, 8388608, 300000]);
  assert.deepStrictEqual(Object.keys(MESSAGES).sort(), ['notFound', 'stale']);
  const src = fs.readFileSync(path.join(__dirname, '..', 'tools', 'ptc-local', 'handles.cjs'), 'utf8');
  for (const bad of ['process.env', "require('node:fs')", "require('fs')", 'child_process', 'node:net', 'node:http', 'eval(', 'new Function']) {
    assert.equal(src.includes(bad), false, bad);
  }
});

test('put/get: esiti esatti e stats ordinate', () => {
  const { store } = mk();
  assert.deepStrictEqual(store.put(B, 'ciao', {}), { ok: true, id: 'h1', bytes: 4, ttlMs: 300000 });
  assert.deepStrictEqual(store.put(B, 'èè', {}), { ok: true, id: 'h2', bytes: 4, ttlMs: 300000 });
  assert.deepStrictEqual(store.get('h1', B), { ok: true, text: 'ciao', bytes: 4 });
  assert.deepStrictEqual(store.stats(), { count: 2, bytes: 8, ids: ['h1', 'h2'] });
});

test('limite 8 handle: il 9 espelle il meno recente, get aggiorna l uso', () => {
  const { store } = mk();
  for (let i = 0; i < 8; i += 1) store.put(B, 'x', {});
  assert.deepStrictEqual(store.stats().ids, ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'h7', 'h8']);
  store.get('h1', B);
  assert.deepStrictEqual(store.put(B, 'x', {}), { ok: true, id: 'h9', bytes: 1, ttlMs: 300000 });
  assert.deepStrictEqual(store.stats(), { count: 8, bytes: 8, ids: ['h1', 'h3', 'h4', 'h5', 'h6', 'h7', 'h8', 'h9'] });
  assert.deepStrictEqual(store.get('h2', B), NOT_FOUND);
});

test('limite 8 MiB: 8388608 accettato, 8388609 rifiutato senza toccare lo store', () => {
  const { store } = mk();
  assert.deepStrictEqual(store.put(B, 'a', {}), { ok: true, id: 'h1', bytes: 1, ttlMs: 300000 });
  assert.deepStrictEqual(store.put(B, 'x'.repeat(8388609), {}), { ok: false, code: 'E_LIMIT', reason: 'handle_too_large' });
  assert.deepStrictEqual(store.stats(), { count: 1, bytes: 1, ids: ['h1'] });
  assert.deepStrictEqual(store.put(B, 'x'.repeat(8388608), {}), { ok: true, id: 'h2', bytes: 8388608, ttlMs: 300000 });
  assert.deepStrictEqual(store.stats(), { count: 1, bytes: 8388608, ids: ['h2'] });
});

test('somma dei byte oltre 8 MiB: espulsione LRU finche il nuovo entra', () => {
  const { store } = mk({ maxBytes: 10 });
  store.put(B, 'aaaa', {});
  store.put(B, 'bbbb', {});
  assert.deepStrictEqual(store.put(B, 'cccc', {}), { ok: true, id: 'h3', bytes: 4, ttlMs: 300000 });
  assert.deepStrictEqual(store.stats(), { count: 2, bytes: 8, ids: ['h2', 'h3'] });
  assert.deepStrictEqual(store.put(B, 'dddddddddd', {}), { ok: true, id: 'h4', bytes: 10, ttlMs: 300000 });
  assert.deepStrictEqual(store.stats(), { count: 1, bytes: 10, ids: ['h4'] });
});

test('TTL: 299999 ms valido, 300000 ms scaduto; la get rinnova', () => {
  const { store, clock } = mk();
  store.put(B, 'a', {});
  clock.advance(299999);
  assert.deepStrictEqual(store.get('h1', B), { ok: true, text: 'a', bytes: 1 });
  clock.advance(299999);
  assert.deepStrictEqual(store.get('h1', B), { ok: true, text: 'a', bytes: 1 });
  clock.advance(300000);
  assert.deepStrictEqual(store.get('h1', B), NOT_FOUND);
  assert.deepStrictEqual(store.stats(), { count: 0, bytes: 0, ids: [] });
});

test('binding: ogni campo diverso, inesistente, rilasciato e scaduto danno lo stesso esito', () => {
  const { store } = mk();
  store.put(B, 'a', {});
  for (const k of Object.keys(B)) assert.deepStrictEqual(store.get('h1', { ...B, [k]: 'altro' }), NOT_FOUND, k);
  assert.deepStrictEqual(store.get('h1', null), NOT_FOUND);
  assert.deepStrictEqual(store.get('nope', B), NOT_FOUND);
  assert.deepStrictEqual(store.release('h1', { ...B, session: 'z' }), NOT_FOUND);
  assert.deepStrictEqual(store.stats().count, 1);
  assert.deepStrictEqual(store.release('h1', B), { ok: true });
  assert.deepStrictEqual(store.get('h1', B), NOT_FOUND);
  assert.deepStrictEqual(store.release('h1', B), NOT_FOUND);
});

test('fingerprint: cambio a parita di dimensione -> E_HANDLE_STALE una sola volta, poi E_HANDLE', () => {
  const { store } = mk();
  store.put(B, 'a', { 'f.txt': 'sha1' });
  const same = (paths) => { assert.deepStrictEqual(paths, ['f.txt']); return { 'f.txt': 'sha1' }; };
  assert.deepStrictEqual(store.get('h1', B, same), { ok: true, text: 'a', bytes: 1 });
  const changed = () => ({ 'f.txt': 'sha2' });
  assert.deepStrictEqual(store.get('h1', { ...B, session: 'z' }, changed), NOT_FOUND);
  assert.deepStrictEqual(store.stats().count, 1);
  assert.deepStrictEqual(store.get('h1', B, changed), { ok: false, code: 'E_HANDLE_STALE', message: MESSAGES.stale });
  assert.deepStrictEqual(store.get('h1', B, changed), NOT_FOUND);
  assert.deepStrictEqual(store.stats(), { count: 0, bytes: 0, ids: [] });
});

test('fingerprint: file sparito (hash assente) invalida; senza input non si calcola nulla', () => {
  const { store } = mk();
  store.put(B, 'a', { 'f.txt': 'sha1' });
  assert.deepStrictEqual(store.get('h1', B, () => ({})), { ok: false, code: 'E_HANDLE_STALE', message: MESSAGES.stale });
  store.put(B, 'b', {});
  assert.deepStrictEqual(store.get('h2', B, () => { throw new Error('non chiamare'); }), { ok: true, text: 'b', bytes: 1 });
});

const { compileRecipe } = require('../tools/ptc-local/compile-recipe.cjs');
const { runPlan, canonical } = require('../tools/ptc-local/ptc-local.cjs');
const REQ = { recipe: 'grep_rank', pattern: 'contenuto', glob: '*.txt', limit: 10 };

test('store:true non altera piano, argomenti e quindi planHash', () => {
  const plain = compileRecipe(REQ);
  const stored = compileRecipe({ ...REQ, store: true });
  assert.equal(plain.ok, true);
  assert.equal(stored.ok, true);
  assert.equal(canonical(stored.plan), canonical(plain.plan));
  assert.deepStrictEqual(stored.args, plain.args);
  assert.equal(stored.store, true);
  assert.equal(plain.store, undefined);
});

test('store diverso da true: rifiutato con messaggio esatto', () => {
  for (const bad of [false, 'true', 1, null]) {
    assert.deepStrictEqual(compileRecipe({ ...REQ, store: bad }), { ok: false, message: 'store non valido: solo true' });
  }
});

test('piano v1 con chiave store: rifiutato E_SCHEMA, senza store valido', async () => {
  const v1 = { version: 1, steps: [{ id: 'a', tool: 'stat', args: { path: 'x' } }], output: 'a' };
  const ok = await runPlan(JSON.stringify(v1), { root: process.cwd(), validateOnly: true });
  assert.deepStrictEqual(ok, { stdout: '{"valid":true}\n', exitCode: 0, outputHash: null });
  const bad = await runPlan(JSON.stringify({ ...v1, store: true }), { root: process.cwd(), validateOnly: true });
  assert.equal(bad.exitCode, 2);
  assert.equal(JSON.parse(bad.stdout).error.code, 'E_SCHEMA');
});

test('soglie esatte: 7 handle + put senza espulsione, 8 + put espelle uno', () => {
  const { store } = mk({ maxHandles: 8 });
  for (let i = 0; i < 7; i += 1) store.put(B, 'a', {});
  store.put(B, 'a', {});
  assert.deepStrictEqual(store.stats().ids, ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'h7', 'h8']);
  store.put(B, 'a', {});
  assert.deepStrictEqual(store.stats().ids, ['h2', 'h3', 'h4', 'h5', 'h6', 'h7', 'h8', 'h9']);
});

test('soglie esatte: somma byte = maxBytes senza espulsione, +1 espelle il piu vecchio', () => {
  const { store } = mk({ maxBytes: 10 });
  store.put(B, 'aaaaa', {});
  store.put(B, 'bbbbb', {});
  assert.deepStrictEqual(store.stats(), { count: 2, bytes: 10, ids: ['h1', 'h2'] });
  store.put(B, 'c', {});
  assert.deepStrictEqual(store.stats(), { count: 2, bytes: 6, ids: ['h2', 'h3'] });
});

test('clear svuota; ID di default casuali con prefisso h_', () => {
  const s = createStore();
  const a = s.put(B, 'a', {});
  const b = s.put(B, 'a', {});
  assert.match(a.id, /^h_[A-Za-z0-9_-]{22}$/);
  assert.notEqual(a.id, b.id);
  s.clear();
  assert.deepStrictEqual(s.stats(), { count: 0, bytes: 0, ids: [] });
});

test('somma dei byte pari al limite: nessuna espulsione', () => {
  const { store } = mk({ maxBytes: 10 });
  store.put(B, 'aaaaaa', {});
  store.put(B, 'bbbb', {});
  assert.deepStrictEqual(store.stats(), { count: 2, bytes: 10, ids: ['h1', 'h2'] });
});
