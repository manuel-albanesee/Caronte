'use strict';
// Store puro degli handle di sessione (PTC v3, fase 09): memoria del processo, orologio e ID iniettati.
const crypto = require('node:crypto');
const { DENIED } = require('./authorize.cjs');

const MAX_HANDLES = 8;
const MAX_BYTES = 8388608;
const TTL_MS = 300000;
const MESSAGES = {
  notFound: 'handle inesistente o non piu valido',
  stale: 'handle non piu valido: un file letto e cambiato',
};
const DENIED_MESSAGE = 'handle non piu valido: un input non e piu autorizzato';
const BINDING_KEYS = ['project', 'worktree', 'session', 'perms', 'revision'];

const defaultId = () => 'h_' + crypto.randomBytes(16).toString('base64url');
const notFound = () => ({ ok: false, code: 'E_HANDLE', message: MESSAGES.notFound });
const sameBinding = (a, b) => b !== null && typeof b === 'object' && BINDING_KEYS.every((k) => a[k] === b[k]);
const pickBinding = (b) => Object.fromEntries(BINDING_KEYS.map((k) => [k, b[k]]));

// Configurazione: i valori undefined ricadono sui default.
function resolveConfig(options) {
  const defined = Object.fromEntries(Object.entries(options).filter(([, v]) => v !== undefined));
  return { now: Date.now, randomId: defaultId, maxHandles: MAX_HANDLES, maxBytes: MAX_BYTES, ttlMs: TTL_MS, ...defined };
}

// Stato: entries (Map, ordine di inserimento = ordine LRU, il piu vecchio per primo) e byte totali.
function dropEntry(state, id) {
  const e = state.entries.get(id);
  if (e) { state.total -= e.bytes; state.entries.delete(id); }
}
function sweepExpired(state, cfg) {
  const t = cfg.now();
  for (const [id, e] of [...state.entries]) if (t - e.lastAccess >= cfg.ttlMs) dropEntry(state, id);
}
function needsEviction(state, cfg, bytes) {
  return state.entries.size > 0 && (state.entries.size >= cfg.maxHandles || state.total + bytes > cfg.maxBytes);
}
function evictFor(state, cfg, bytes) {
  while (needsEviction(state, cfg, bytes)) dropEntry(state, state.entries.keys().next().value);
}
function ownedEntry(state, id, binding) {
  const e = state.entries.get(id);
  return e && sameBinding(e.binding, binding) ? e : null;
}
// True se almeno un file registrato in saved ({percorso: impronta}) ha un'impronta diversa.
function inputsChanged(saved, fingerprint) {
  const paths = Object.keys(saved);
  if (paths.length === 0) return false;
  const current = fingerprint(paths) || {};
  return paths.some((p) => current[p] !== saved[p]);
}
// Stato di un'entry rispetto alle impronte correnti (mappa gia calcolata, nessuna lettura del disco): ok, stale o denied.
function entryStatus(e, fingerprint) {
  const paths = Object.keys(e.inputs);
  if (paths.length === 0) return 'ok';
  const current = fingerprint(paths) || {};
  if (paths.some((p) => current[p] === DENIED)) return 'denied';
  return paths.some((p) => current[p] !== e.inputs[p]) ? 'stale' : 'ok';
}
const INVALID = { stale: { code: 'E_HANDLE_STALE', message: MESSAGES.stale }, denied: { code: 'E_PATH_DENIED', message: DENIED_MESSAGE } };

function putEntry(state, cfg, binding, text, inputs) {
  sweepExpired(state, cfg);
  const bytes = Buffer.byteLength(text);
  if (bytes > cfg.maxBytes) return { ok: false, code: 'E_LIMIT', reason: 'handle_too_large' };
  evictFor(state, cfg, bytes);
  const id = cfg.randomId();
  state.entries.set(id, { binding: pickBinding(binding), text, bytes, inputs: { ...(inputs || {}) }, lastAccess: cfg.now() });
  state.total += bytes;
  return { ok: true, id, bytes, ttlMs: cfg.ttlMs };
}
function touchEntry(state, cfg, id, e) {
  e.lastAccess = cfg.now();
  state.entries.delete(id);
  state.entries.set(id, e);
  return { ok: true, text: e.text, bytes: e.bytes };
}
function getEntry(state, cfg, id, binding, fingerprint) {
  sweepExpired(state, cfg);
  const e = ownedEntry(state, id, binding);
  if (!e) return notFound();
  const status = typeof fingerprint === 'function' ? entryStatus(e, fingerprint) : 'ok';
  if (status !== 'ok') {
    dropEntry(state, id);
    return { ok: false, ...INVALID[status] };
  }
  return touchEntry(state, cfg, id, e);
}
function releaseEntry(state, cfg, id, binding) {
  sweepExpired(state, cfg);
  if (!ownedEntry(state, id, binding)) return notFound();
  dropEntry(state, id);
  return { ok: true };
}
function statsOf(state, cfg) {
  sweepExpired(state, cfg);
  return { count: state.entries.size, bytes: state.total, ids: [...state.entries.keys()].sort() };
}

function createStore(options = {}) {
  const cfg = resolveConfig(options);
  const state = { entries: new Map(), total: 0 };
  return {
    put: (binding, text, inputs) => putEntry(state, cfg, binding, text, inputs),
    get: (id, binding, fingerprint) => getEntry(state, cfg, id, binding, fingerprint),
    release: (id, binding) => releaseEntry(state, cfg, id, binding),
    clear: () => { state.entries.clear(); state.total = 0; },
    stats: () => statsOf(state, cfg),
  };
}

module.exports = { inputsChanged, createStore, MAX_HANDLES, MAX_BYTES, TTL_MS, MESSAGES };
