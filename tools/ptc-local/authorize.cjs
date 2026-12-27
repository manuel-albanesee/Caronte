'use strict';
// Autorizzazione dei percorsi della PTC: denylist, risoluzione sicura e impronte forti.
// Nessuna dipendenza da ptc-local.cjs (evita il require circolare); il Worker la richiede con path relativo.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

class PtcError extends Error {
  constructor(code, message, step = null) { super(message); this.code = code; this.step = step; }
}
const fail = (code, message, step = null) => { throw new PtcError(code, message, step); };

// Valore di un percorso non piu autorizzato: non e' un'impronta esadecimale.
const DENIED = '!denied';
const BUDGET = { maxBytes: 64 * 1024 * 1024, maxMs: 2000 };
const IS_WIN = () => process.platform === 'win32';

const DENY_NAMES = new Set(['.git', 'node_modules', '.npmrc', '.netrc', '.pypirc', '.git-credentials', '.docker', '.aws', '.ssh', '.gnupg',
  'caronte-routing', 'caronte-telemetry', 'claude-routing-work']);
const DENY_RES = [/^\.env(\..*)?$/, /\.(pem|key|p12|pfx|kdbx)$/, /^id_(rsa|dsa|ecdsa|ed25519)/, /^credentials/, /^secrets/];
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
function isDeniedName(name) {
  const n = name.toLowerCase();
  return DENY_NAMES.has(n) || DENY_RES.some((re) => re.test(n));
}
const isDenied = (segs) => segs.some(isDeniedName);
const denied = (msg) => fail('E_PATH_DENIED', msg);
const lower = (s) => (IS_WIN() ? s.toLowerCase() : s);
const realpath = (p) => (IS_WIN() ? fs.realpathSync.native(p) : fs.realpathSync(p));

function inside(root, target) {
  const rel = path.relative(lower(root), lower(target));
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel));
}
// Nomi non portabili o riservati, su ogni piattaforma.
function checkNames(segs) {
  for (const s of segs) {
    if (s.includes(':')) denied('nome con ":" non ammesso');
    if (RESERVED.test(s)) denied('nome riservato Windows');
    if (/[. ]$/.test(s)) denied('nome con punto o spazio finale');
  }
}
function normalizeInput(input) {
  if (typeof input !== 'string' || input === '') fail('E_TOOL', 'percorso non valido');
  if (input.includes('\0') || path.isAbsolute(input) || path.win32.isAbsolute(input)) denied('percorso assoluto o con byte nulli');
  const segs = input.split(/[\\/]/).filter((s) => s && s !== '.');
  if (segs.includes('..')) denied('segmento ".." non ammesso');
  if (isDenied(segs)) denied('percorso in denylist: ' + segs.join('/'));
  checkNames(segs);
  return segs;
}
// Radice e file si confrontano nella stessa forma: su Windows native scioglie i nomi corti (RUNNER~1), la radice puo' contenerne.
function secure(ctx, input) {
  const segs = normalizeInput(input), root = realpath(ctx.root);
  const abs = path.join(ctx.root, ...segs);
  let existing = abs;
  while (!fs.existsSync(existing)) existing = path.dirname(existing);
  const full = path.join(realpath(existing), path.relative(existing, abs));
  if (!inside(root, full)) denied('percorso fuori dalla root: ' + segs.join('/'));
  const rel = path.relative(root, full);
  if (isDenied(rel.split(path.sep))) denied('percorso in denylist: ' + segs.join('/'));
  return { rel: segs.join('/'), abs: path.join(ctx.root, rel) };
}
const trySecure = (ctx, rel) => { try { return secure(ctx, rel); } catch (e) { if (e.code === 'E_PATH_DENIED') return null; throw e; } };

// ---------- impronte ----------
const realOrSame = (p) => { try { return fs.realpathSync(p); } catch { return p; } };
// Impronta forte di un file: contenuto e percorso risolto (un link ripuntato invalida).
function strongOne(base, root, p) {
  const real = fs.realpathSync(path.resolve(root, p));
  return crypto.createHash('sha256').update(path.relative(base, real).split(path.sep).join('/') + '\0').update(fs.readFileSync(real)).digest('hex');
}
// Un file illeggibile non compare.
function fingerprintStrongOf(root, paths) {
  const out = {}, base = realOrSame(root);
  for (const p of paths) {
    try { out[p] = strongOne(base, root, p); } catch { /* assente: la voce risultera' non valida */ }
  }
  return out;
}
const sizeOf = (abs) => { try { return fs.statSync(abs).size; } catch { return 0; } };
// Esito per un percorso: DENIED, impronta, OVER (oltre il budget, non letto) oppure null (assente o illeggibile).
// La dimensione si controlla prima di leggere; la lettura usa il percorso gia risolto da secure.
const OVER = { over: true };
function authorizeOne(ctx, base, p, room) {
  let s;
  try { s = secure(ctx, p); } catch (e) { return e.code === 'E_PATH_DENIED' ? { value: DENIED, size: 0 } : null; }
  const size = sizeOf(s.abs);
  if (size > room) return OVER;
  try { return { value: strongOne(base, ctx.root, s.abs), size }; } catch { return null; }
}
// Impronte autorizzate: ogni percorso passa da secure; oltre il budget la voce manca (non verificabile).
function authorizedFingerprint(root, paths, options = {}) {
  const { maxBytes, maxMs, now } = { ...BUDGET, now: Date.now, ...options };
  const out = {}, ctx = { root }, base = realOrSame(root), t0 = now();
  let bytes = 0;
  for (const p of paths) {
    if (now() - t0 > maxMs) break;
    const r = authorizeOne(ctx, base, p, maxBytes - bytes);
    if (r === OVER) break;
    if (!r) continue;
    bytes += r.size;
    out[p] = r.value;
  }
  return out;
}
const filled = (v) => typeof v === 'string' && v !== '';
const bindingComplete = (b) => b !== null && typeof b === 'object' && ['project', 'worktree', 'session', 'perms', 'revision'].every((k) => filled(b[k]));

module.exports = { PtcError, fail, DENIED, isDeniedName, isDenied, denied, inside, normalizeInput, secure, trySecure, fingerprintStrongOf, authorizedFingerprint, bindingComplete };
