'use strict';
// Cache dei risultati PTC v3 (fase 10): solo memoria, modulo puro.
// Nessun accesso a process, fs, rete o orologio globale: l'orologio e' iniettato.

const crypto = require('node:crypto');

const MAX_ENTRIES = 32;
const MAX_BYTES = 8388608;
const TTL_MS = 300000;
const CACHE_FORMAT = 1;

function canonicalOf(v) {
  if (Array.isArray(v)) return '[' + v.map(canonicalOf).join(',') + ']';
  if (v && typeof v === 'object') {
    return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonicalOf(v[k])).join(',') + '}';
  }
  return JSON.stringify(v === undefined ? null : v);
}

function keyOf(parts) {
  return crypto.createHash('sha256').update(canonicalOf({ format: CACHE_FORMAT, ...parts })).digest('hex');
}

const ON_VALUES = ['on', '1', 'true'];

function cacheSwitch(value) {
  return typeof value === 'string' && ON_VALUES.includes(value);
}

function resolveConfig(o) {
  const c = o || {};
  return {
    now: typeof c.now === 'function' ? c.now : () => 0,
    maxEntries: c.maxEntries === undefined ? MAX_ENTRIES : c.maxEntries,
    maxBytes: c.maxBytes === undefined ? MAX_BYTES : c.maxBytes,
    ttlMs: c.ttlMs === undefined ? TTL_MS : c.ttlMs,
  };
}

function normalizeCheck(r) {
  if (r && typeof r === 'object') {
    return { ok: r.ok === true, verifyMs: Number(r.verifyMs) || 0, scanMs: Number(r.scanMs) || 0 };
  }
  return { ok: r === true, verifyMs: 0, scanMs: 0 };
}

// Stato di una cache: s = { cfg, map, st }. map in ordine LRU (il primo e' il meno recente).
function newState(options) {
  return {
    cfg: resolveConfig(options),
    map: new Map(),
    st: { bytes: 0, hits: 0, misses: 0, stale: 0, verifyMs: 0, scanMs: 0 },
  };
}

function dropEntry(s, key) {
  const e = s.map.get(key);
  if (!e) return;
  s.st.bytes -= e.bytes;
  s.map.delete(key);
}

function isExpired(s, e) {
  return s.cfg.now() - e.touched >= s.cfg.ttlMs;
}

function touchEntry(s, key, e) {
  s.map.delete(key);
  e.touched = s.cfg.now();
  s.map.set(key, e);
}

function mustEvict(s, bytes) {
  return s.map.size > 0 && (s.map.size >= s.cfg.maxEntries || s.st.bytes + bytes > s.cfg.maxBytes);
}

function evictFor(s, bytes) {
  while (mustEvict(s, bytes)) dropEntry(s, s.map.keys().next().value);
}

function runCheck(e, check) {
  try {
    return normalizeCheck(check(e.entry));
  } catch (_e) {
    return { ok: false, verifyMs: 0, scanMs: 0 };
  }
}

function verifyEntry(s, e, check) {
  if (typeof check !== 'function') return true;
  const r = runCheck(e, check);
  s.st.verifyMs += r.verifyMs;
  s.st.scanMs += r.scanMs;
  return r.ok;
}

function getEntry(s, key, check) {
  const e = s.map.get(key);
  if (!e) { s.st.misses += 1; return undefined; }
  if (isExpired(s, e)) { dropEntry(s, key); s.st.misses += 1; return undefined; }
  if (!verifyEntry(s, e, check)) { dropEntry(s, key); s.st.misses += 1; s.st.stale += 1; return undefined; }
  touchEntry(s, key, e);
  s.st.hits += 1;
  return e.entry;
}

function bytesOf(entry) {
  return entry && Number.isInteger(entry.bytes) && entry.bytes >= 0 ? entry.bytes : -1;
}

function putEntry(s, key, entry) {
  const bytes = bytesOf(entry);
  if (bytes < 0 || bytes > s.cfg.maxBytes) return false;
  dropEntry(s, key);
  evictFor(s, bytes);
  s.map.set(key, { entry, bytes, touched: s.cfg.now() });
  s.st.bytes += bytes;
  return true;
}

function clearEntries(s) {
  s.map.clear();
  s.st.bytes = 0;
}

function statsOf(s) {
  const { st } = s;
  return {
    count: s.map.size, bytes: st.bytes, keys: [...s.map.keys()].sort(),
    hits: st.hits, misses: st.misses, stale: st.stale, verifyMs: st.verifyMs, scanMs: st.scanMs,
  };
}

function createCache(options) {
  const s = newState(options);
  return {
    get: (key, check) => getEntry(s, key, check),
    put: (key, entry) => putEntry(s, key, entry),
    clear: () => clearEntries(s),
    stats: () => statsOf(s),
  };
}

module.exports = { createCache, keyOf, cacheSwitch, MAX_ENTRIES, MAX_BYTES, TTL_MS, CACHE_FORMAT };
