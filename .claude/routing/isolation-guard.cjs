'use strict';
// Caricamento sicuro del modulo di isolamento (opt-in). Fail-closed: se l'isolamento è richiesto
// (nell'ambiente del processo o in .claude/settings.local.json) e qualcosa non torna, si blocca; mai fallback non confinato.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const DIGEST_FILES = ['isolation.cjs', 'isolated-delivery.cjs'];

// Impronta dei file del modulo (ordine fisso, nome incluso): l'abilitazione la salva, il caricamento la verifica.
function moduleDigest(dir) {
  const hash = crypto.createHash('sha256');
  for (const name of DIGEST_FILES) {
    hash.update(name + '\0');
    try { hash.update(fs.readFileSync(path.join(dir, name))); } catch { hash.update('MANCANTE'); }
    hash.update('\0');
  }
  return hash.digest('hex');
}

const inside = (child, parent) => {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
};

function localEnv(root) {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(root, '.claude', 'settings.local.json'), 'utf8').replace(/^﻿/, ''));
    return parsed && typeof parsed.env === 'object' && parsed.env ? parsed.env : {};
  } catch { return {}; }
}

// Restituisce { active:false } (isolamento non richiesto), { active:true, error } (blocco) o { active:true, module }.
function loadIsolation(root, env = process.env) {
  const local = localEnv(root);
  if (env.CARONTE_ISOLATION !== '1' && local.CARONTE_ISOLATION !== '1') return { active: false };
  const blocked = (code, text) => ({ active: true, error: new Error('BLOCCATO (' + code + '): ' + text) });
  if (env.CARONTE_ISOLATION !== '1') {
    return blocked('isolamento-non-propagato', 'i settings locali richiedono l\'isolamento ma l\'ambiente del processo no');
  }
  const mod = env.CARONTE_ISOLATION_MODULE;
  if (!mod || !path.isAbsolute(mod)) return blocked('modulo-isolamento-mancante', 'CARONTE_ISOLATION_MODULE deve essere un percorso assoluto');
  let real, rootReal;
  try { real = fs.realpathSync.native(mod); } catch (e) { return blocked('modulo-isolamento-non-caricabile', e.message); }
  try { rootReal = fs.realpathSync.native(root); } catch { rootReal = path.resolve(root); }
  if (inside(real, rootReal)) return blocked('modulo-isolamento-nel-repository', 'il modulo non può stare nel repository che il worker può modificare');
  const expected = env.CARONTE_ISOLATION_MODULE_SHA256;
  if (!/^[0-9a-f]{64}$/.test(expected || '')) return blocked('modulo-isolamento-digest-mancante', 'CARONTE_ISOLATION_MODULE_SHA256 assente o non valido');
  if (moduleDigest(path.dirname(real)) !== expected) return blocked('modulo-isolamento-alterato', 'l\'impronta del modulo non corrisponde a quella salvata da caronte isolate enable');
  try { return { active: true, module: require(real), path: real }; } catch (e) { return blocked('modulo-isolamento-non-caricabile', e.message); }
}

// Funzione di spawn per i verificatori: spawnSync se l'isolamento non è richiesto, altrimenti il runner confinato o un blocco.
function confinedOrPlain(root, plain, env = process.env) {
  const loaded = loadIsolation(root, env);
  if (!loaded.active) return plain;
  if (loaded.error) return () => ({ status: null, signal: null, error: loaded.error, stdout: '', stderr: loaded.error.message });
  return (command, args, options) => loaded.module.confinedSpawnSync(command, args, { ...options, projectDir: root, timeoutMs: options.timeout });
}

module.exports = { DIGEST_FILES, moduleDigest, loadIsolation, confinedOrPlain };
