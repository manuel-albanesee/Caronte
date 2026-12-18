'use strict';
// caronte isolate status|probe|enable|disable|run: scelta esplicita (opt-in) dell'isolamento (fase ICM 06_cli_opt_in).
// Mai attivo di default; install-project e update non toccano queste variabili.
// Uscite: 0 ok, 1 comando fallito, 64 uso errato, 65 spec non valida, 78 BLOCCATO.
const fs = require('node:fs');
const path = require('node:path');

const EXIT = { OK: 0, FAILED: 1, USAGE: 64, SPEC: 65, BLOCKED: 78 };
const SETTINGS_REL = '.claude/settings.local.json';
const BACKUP_DIR = '.claude-routing-backups';
const KEY_ON = 'CARONTE_ISOLATION';
const KEY_MODULE = 'CARONTE_ISOLATION_MODULE';
const KEY_BACKEND = 'CARONTE_ISOLATION_BACKEND';
const KEY_FAKE = 'CARONTE_ISOLATION_ALLOW_FAKE';
const KEY_SHA = 'CARONTE_ISOLATION_MODULE_SHA256';
const KEY_TOOLS = 'CARONTE_ISOLATION_TOOLS';
// Default minimi e documentati dei comandi eseguibili da `isolate run`; si cambiano solo in settings (CARONTE_ISOLATION_TOOLS, separati da virgola), mai dalla spec.
const DEFAULT_TOOLS = ['node', 'git'];
const KEY_NET = 'CARONTE_ISOLATION_NET_ALLOW';
const KEY_SANDLOCK_BIN = 'CARONTE_ISOLATION_SANDLOCK_BIN';
const KEY_SANDLOCK_SHA = 'CARONTE_ISOLATION_SANDLOCK_SHA256';
const OWNED_KEYS = [KEY_ON, KEY_MODULE, KEY_BACKEND, KEY_FAKE, KEY_SHA, KEY_NET, KEY_SANDLOCK_BIN, KEY_SANDLOCK_SHA];
// Fase install (rete limitata, opt-in): solo questi gestori di pacchetti e sottocomandi.
const PKG_MANAGERS = ['npm', 'pnpm', 'yarn'];
const INSTALL_SUBCOMMANDS = ['install', 'ci', 'i', 'add'];
const FORBIDDEN_ARG_PREFIXES = ['--registry', '--userconfig', '--globalconfig', '--prefix'];
const REAL_BACKENDS = ['sandlock', 'mxc'];
const SIMULATED = 'fake';
const SPEC_KEYS = ['command', 'args', 'cwd', 'timeoutMs'];
const TOOL_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const MAX_SPEC_BYTES = 64 * 1024;

const usage = 'Uso: caronte isolate status\n' +
  '       caronte isolate probe [--backend sandlock|mxc] [--allow-simulated]\n' +
  '       caronte isolate enable --backend sandlock|mxc [--allow-simulated --backend fake] [--net-allow host:porta ...]\n' +
  '       caronte isolate disable\n' +
  '       caronte isolate run <spec.json> [--phase install|run]\n' +
  '       caronte isolate sandbox-profile <input> <output> [--out <cartella>]\n' +
  'L\'isolamento non e mai attivo di default: lo attivi tu con enable e lo ripristini con disable.\n' +
  'Codici: 0 ok, 1 fallito, 64 uso errato, 65 spec non valida, 78 BLOCCATO.';

function defaultBackends(hostEnv = process.env, root = process.cwd()) {
  const iso = require('./isolation.cjs');
  return {
    sandlock: () => {
      const bin = iso.hostTool('sandlock', { env: hostEnv, repoRoot: root });
      if (!bin) return { name: 'sandlock', probe: () => iso.blocked({ category: 'backend-mancante', detail: 'sandlock: non trovato nel PATH assoluto dell\'host', next: 'installare sandlock e rieseguire il probe' }), run: () => Promise.resolve(iso.blocked({ category: 'backend-mancante', detail: 'sandlock non trovato', next: 'installare sandlock' })) };
      let expectedSha256;
      try { expectedSha256 = require('node:crypto').createHash('sha256').update(fs.readFileSync(bin)).digest('hex'); } catch { expectedSha256 = '0'; }
      const adapter = iso.createSandlockAdapter({ bin, expectedSha256 });
      adapter.bin = bin;
      adapter.sha256 = expectedSha256;
      return adapter;
    },
    mxc: () => iso.createMxcAdapter(),
    [SIMULATED]: () => iso.createFakeBackend(),
  };
}

function ctxIo(deps) {
  return {
    out: deps.out || ((s) => process.stdout.write(`${s}\n`)),
    err: deps.err || ((s) => process.stderr.write(`${s}\n`)),
  };
}

function ctxModule(deps) {
  return {
    moduleFile: deps.moduleFile || path.join(__dirname, 'isolated-delivery.cjs'),
    confinedSpawnSync: deps.confinedSpawnSync || ((...a) => require('./isolated-delivery.cjs').confinedSpawnSync(...a)),
  };
}

function ctxHost(deps) {
  return {
    hostEnv: deps.hostEnv || process.env,
    statSync: deps.statSync || fs.statSync,
    getuid: deps.getuid || (typeof process.getuid === 'function' ? () => process.getuid() : null),
    platform: deps.platform || process.platform,
  };
}

function ctxOf(deps = {}) {
  const { out, err } = ctxIo(deps);
  const root = fs.realpathSync.native(deps.cwd || process.cwd());
  const host = ctxHost(deps);
  return {
    root, out, err,
    backends: deps.backends || defaultBackends(host.hostEnv, root),
    ...ctxModule(deps),
    ...host,
  };
}

// ---------------------------------------------------------------- argomenti

/** Flag con valore (inline o nel token successivo). Ritorna l'indice dell'ultimo token consumato. */
function applyValuedFlag(args, i, name, inline, flags) {
  let next = i;
  const value = inline !== undefined ? inline : args[++next];
  if (value === undefined || value.startsWith('--')) throw usageError(`${name} richiede un valore`);
  if (flags[name] !== undefined) throw usageError(`${name} specificato piu volte`);
  flags[name] = value;
  return next;
}

/** Applica un token `--flag[=valore]`; ritorna l'indice dell'ultimo token consumato. */
function applyFlag(args, i, spec, flags) {
  const a = args[i];
  const [name, inline] = a.split(/=(.*)/s, 2);
  if (spec.valued.includes(name)) return applyValuedFlag(args, i, name, inline, flags);
  if (spec.boolean.includes(name) && inline === undefined) { flags[name] = true; return i; }
  throw usageError(`opzione non riconosciuta: ${a}`);
}

function parseFlags(args, { valued = [], boolean = [], maxPositional = 0 }) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < args.length; i += 1) {
    if (!args[i].startsWith('--')) { positional.push(args[i]); continue; }
    i = applyFlag(args, i, { valued, boolean }, flags);
  }
  if (positional.length > maxPositional) throw usageError(`argomenti non attesi: ${positional.slice(maxPositional).join(' ')}`);
  return { flags, positional };
}
function usageError(message) { const e = new Error(message); e.exitCode = EXIT.USAGE; return e; }

function backendChoice(value, allowSimulated) {
  if (value === undefined) return null;
  if (REAL_BACKENDS.includes(value)) return value;
  if (value === SIMULATED) {
    if (!allowSimulated) throw usageError('il backend simulato "fake" richiede --allow-simulated (non attestato, solo prove)');
    return value;
  }
  throw usageError(`backend non supportato: ${value} (ammessi: ${REAL_BACKENDS.join(', ')})`);
}

// ---------------------------------------------------------------- settings

function settingsPath(root) { return path.join(root, ...SETTINGS_REL.split('/')); }

function isPlainObject(v) { return Boolean(v) && !Array.isArray(v) && typeof v === 'object'; }

function parseSettingsText(raw) {
  try { return JSON.parse(raw.replace(/^﻿/, '')); } catch (e) { throw new Error(`${SETTINGS_REL} non e JSON valido: ${e.message}`); }
}

function checkSettingsShape(settings) {
  if (!isPlainObject(settings)) throw new Error(`${SETTINGS_REL} deve essere un oggetto JSON.`);
  if (settings.env !== undefined && !isPlainObject(settings.env)) throw new Error(`${SETTINGS_REL}: "env" deve essere un oggetto.`);
}

function readSettings(root) {
  const file = settingsPath(root);
  if (!fs.existsSync(file)) return { file, raw: null, settings: {} };
  const raw = fs.readFileSync(file, 'utf8');
  const settings = parseSettingsText(raw);
  checkSettingsShape(settings);
  return { file, raw, settings };
}

function writeSettings(root, before, next, mutate) {
  const file = settingsPath(root);
  let backup = null;
  if (before !== null) {
    backup = `${BACKUP_DIR}/${new Date().toISOString().replace(/[:.]/g, '-')}-${process.pid}-${require('node:crypto').randomBytes(4).toString('hex')}-isolate`;
    const dir = path.join(root, ...backup.split('/'));
    fs.mkdirSync(path.join(dir, '.claude'), { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify([{ path: SETTINGS_REL, existed: true }], null, 2), { mode: 0o600 });
    fs.writeFileSync(path.join(dir, ...SETTINGS_REL.split('/')), before, { mode: 0o600 });
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // Rilettura subito prima della scrittura: chiavi altrui aggiunte nel frattempo non si perdono (mutate riapplica solo le nostre).
  let final = next;
  if (typeof mutate === 'function') final = mutate(readSettings(root).settings);
  const tmp = `${file}.${process.pid}.${require('node:crypto').randomBytes(8).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(final, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  try { fs.renameSync(tmp, file); } catch (e) { try { fs.rmSync(tmp, { force: true }); } catch { /* best effort */ } throw e; }
  return backup;
}

/** Lista host:porta dai settings; valore non valido = nessuna rete (fail-closed). Riusa la validazione di isolation.cjs. */
function parseNetAllowSetting(value) {
  if (typeof value !== 'string' || value.trim() === '') return [];
  const list = value.split(',').map((t) => t.trim());
  const r = require('./isolation.cjs').validateNetAllow(list);
  return r.problem ? [] : r.list;
}

function isolationState(settings) {
  const env = settings.env || {};
  return {
    active: env[KEY_ON] === '1',
    backend: typeof env[KEY_BACKEND] === 'string' ? env[KEY_BACKEND] : null,
    module: typeof env[KEY_MODULE] === 'string' ? env[KEY_MODULE] : null,
    simulated: env[KEY_FAKE] === '1' || env[KEY_BACKEND] === SIMULATED,
    allowFake: env[KEY_FAKE] === '1',
    sha: typeof env[KEY_SHA] === 'string' ? env[KEY_SHA] : null,
    sandlockBin: typeof env[KEY_SANDLOCK_BIN] === 'string' ? env[KEY_SANDLOCK_BIN] : null,
    sandlockSha: typeof env[KEY_SANDLOCK_SHA] === 'string' ? env[KEY_SANDLOCK_SHA] : null,
    netAllow: parseNetAllowSetting(env[KEY_NET]),
    tools: typeof env[KEY_TOOLS] === 'string' ? env[KEY_TOOLS].split(',').map((t) => t.trim()).filter((t) => TOOL_RE.test(t)) : DEFAULT_TOOLS,
  };
}

function fold(p) { return process.platform === 'win32' ? p.toLowerCase() : p; }
function sameOrInside(child, parent) {
  const c = fold(path.resolve(child)); const p = fold(path.resolve(parent));
  return c === p || c.startsWith(p.endsWith(path.sep) ? p : p + path.sep);
}
function realOr(p) { try { return fs.realpathSync.native(p); } catch { return path.resolve(p); } }
function moduleInRepo(ctx) { return sameOrInside(realOr(ctx.moduleFile), ctx.root); }
function moduleDigestOf(ctx) { return require('./.claude/routing/isolation-guard.cjs').moduleDigest(path.dirname(realOr(ctx.moduleFile))); }

/** Risolve command in un percorso ASSOLUTO fuori dal repository cercando solo nel PATH dell'host (mai cwd, mai cartelle relative o dentro il repo). */
function resolveCommand(command, hostEnv, root) {
  return require('./isolation.cjs').hostTool(command, { env: hostEnv, repoRoot: root });
}

/** Su POSIX il binario e la sua cartella non devono essere scrivibili da gruppo/altri. Ritorna il motivo o null. */
function insecureBinaryReason(bin, env = {}) {
  const platform = env.platform || process.platform;
  if (platform === 'win32') return null;
  const stat = env.statSync || fs.statSync;
  const uid = env.getuid ? env.getuid() : (typeof process.getuid === 'function' ? process.getuid() : null);
  const chain = binaryChain(bin);
  for (let i = 0; i < chain.length; i++) {
    const reason = entryReason(chain[i], i, stat, uid);
    if (reason) return reason;
  }
  return null;
}

/** Il binario seguito dai suoi antenati fino alla radice. */
function binaryChain(bin) {
  const chain = [bin];
  for (let d = path.dirname(bin); ; d = path.dirname(d)) { chain.push(d); if (path.dirname(d) === d) break; }
  return chain;
}

function untrustedOwner(p, st, uid) {
  return uid !== null && st.uid !== 0 && st.uid !== uid ? `${p} ha un proprietario non fidato (uid ${st.uid})` : null;
}

function writableByOthers(p, st, index) {
  // Cartella sticky di root (come /tmp): gli altri non possono sostituire file altrui. Mai per il binario (indice 0).
  const stickyRoot = index > 0 && (st.mode & 0o1000) !== 0 && st.uid === 0;
  return (st.mode & 0o022) && !stickyRoot ? `${p} e scrivibile da altri utenti` : null;
}

/** Motivo di rifiuto di un elemento della catena: stat, poi proprietario, poi permessi. */
function entryReason(p, index, stat, uid) {
  let st;
  try { st = stat(p); } catch (e) { return `${p}: ${e.code || e.message}`; }
  return untrustedOwner(p, st, uid) || writableByOthers(p, st, index);
}

// ---------------------------------------------------------------- probe

function probeSuccess(name, res) {
  return { ok: true, backend: name, version: res.version || null, tier: res.tier || null, runAttested: res.runAttested === true, raw: res };
}

function probeFailure(res) {
  const r = res || {};
  return { ok: false, category: r.category || 'probe-fallito', detail: r.detail || '', next: r.next || '' };
}

function runProbe(ctx, name, given = null) {
  const factory = ctx.backends[name];
  if (typeof factory !== 'function') return { ok: false, category: 'backend-sconosciuto', detail: String(name) };
  try {
    const adapter = given || factory();
    const res = require('./isolation.cjs').probe({}, adapter);
    return res && res.ok ? probeSuccess(name, res) : probeFailure(res);
  } catch (e) {
    return { ok: false, category: 'probe-fallito', detail: e.message, next: '' };
  }
}

function describeProbe(p) {
  if (p.ok) {
    return `probe riuscito: backend=${p.backend}${p.version ? ` versione=${p.version}` : ''}${p.tier ? ` tier=${p.tier}` : ''} esecuzione-attestata=${p.runAttested ? 'si' : 'no'}`;
  }
  return `BLOCCATO (${p.category}): ${p.detail}${p.next ? ` -> ${p.next}` : ''}. Nessuna esecuzione alternativa non confinata.`;
}

// ---------------------------------------------------------------- sottocomandi

function statusDigestWarning(ctx, st) {
  if (st.sha === null && !st.active) return;
  let cur = null; try { cur = moduleDigestOf(ctx); } catch { /* modulo illeggibile */ }
  if (st.sha !== cur) ctx.out('Attenzione: impronta del modulo diversa da quella salvata (CARONTE_ISOLATION_MODULE_SHA256): rilancia enable; i comandi si fermano.');
}

function statusBackendLines(ctx, st) {
  if (st.module && sameOrInside(realOr(st.module), ctx.root)) ctx.out('Attenzione: il modulo di isolamento e dentro il repository: il guard lo rifiuta.');
  ctx.out(`Backend: ${st.backend || 'nessuno'}${st.simulated ? ' (simulato, NON attestato)' : ''}`);
  ctx.out(`Modulo: ${st.module || 'nessuno'}`);
  if (st.backend === 'sandlock') ctx.out(`Binario sandlock fissato: ${st.sandlockBin || 'nessuno'} sha256=${st.sandlockSha || 'nessuno'}`);
}

function statusNetLines(ctx, st) {
  ctx.out(`Rete (solo fase install): ${st.netAllow.length ? st.netAllow.join(', ') : 'nessuna'}`);
  if (st.module && path.resolve(st.module) !== path.resolve(ctx.moduleFile)) ctx.out(`Attenzione: il modulo non coincide con quello di questo kit (${ctx.moduleFile}).`);
}

function statusProbeLines(ctx, st) {
  if (!st.backend) { ctx.out('Probe: non eseguito (nessun backend scelto).'); return EXIT.OK; }
  const p = runProbe(ctx, st.backend);
  ctx.out(`Probe: ${describeProbe(p)}`);
  if (st.active && !p.ok) { ctx.out('Con questo stato delivery.cjs e icm.cjs si fermano (fail-closed) finche il backend non e disponibile o non esegui disable.'); return EXIT.BLOCKED; }
  return EXIT.OK;
}

function cmdStatus(ctx, args) {
  parseFlags(args, {});
  const { settings } = readSettings(ctx.root);
  const st = isolationState(settings);
  ctx.out(`Isolamento: ${st.active ? 'ATTIVO' : 'non attivo (default)'}`);
  statusDigestWarning(ctx, st);
  statusBackendLines(ctx, st);
  statusNetLines(ctx, st);
  return statusProbeLines(ctx, st);
}

function cmdProbe(ctx, args) {
  const { flags } = parseFlags(args, { valued: ['--backend'], boolean: ['--allow-simulated'] });
  let name = backendChoice(flags['--backend'], flags['--allow-simulated'] === true);
  if (!name) name = isolationState(readSettings(ctx.root).settings).backend;
  if (!name) throw usageError('indica --backend sandlock|mxc (nessun backend configurato)');
  if (name === SIMULATED && flags['--allow-simulated'] !== true) throw usageError('il backend simulato richiede --allow-simulated');
  const p = runProbe(ctx, name);
  (p.ok ? ctx.out : ctx.err)(describeProbe(p));
  return p.ok ? EXIT.OK : EXIT.BLOCKED;
}

/** Estrae i --net-allow (ripetibili) prima di parseFlags, che rifiuta i flag duplicati. */
function extractNetAllow(args) {
  const rest = []; const list = [];
  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (a === '--net-allow') {
      const v = args[++i];
      if (v === undefined || v.startsWith('--')) throw usageError('--net-allow richiede un valore host:porta');
      list.push(v);
    } else if (a.startsWith('--net-allow=')) {
      list.push(a.slice('--net-allow='.length));
    } else rest.push(a);
  }
  return { rest, list };
}

/** Argomenti di enable: backend scelto e --net-allow validati. */
function parseEnableArgs(rawArgs) {
  const { rest: args, list: netList } = extractNetAllow(rawArgs);
  if (netList.length) {
    const r = require('./isolation.cjs').validateNetAllow(netList);
    if (r.problem) throw usageError(`--net-allow non valido: ${r.problem}`);
  }
  const { flags } = parseFlags(args, { valued: ['--backend'], boolean: ['--allow-simulated'] });
  if (flags['--backend'] === undefined) throw usageError('enable richiede --backend sandlock|mxc');
  const name = backendChoice(flags['--backend'], flags['--allow-simulated'] === true);
  if (flags['--allow-simulated'] === true && name !== SIMULATED) throw usageError('--allow-simulated vale solo con --backend fake');
  return { name, netList };
}

function makeAdapter(ctx, name) {
  try { return typeof ctx.backends[name] === 'function' ? ctx.backends[name]() : null; } catch { return null; }
}

/** Controlli prima di scrivere: modulo, probe. Ritorna { blocked } oppure { adapter, p }. */
function enablePreflight(ctx, name) {
  if (!fs.existsSync(ctx.moduleFile)) { ctx.err(`BLOCCATO (modulo-isolamento-mancante): ${ctx.moduleFile}`); return { blocked: EXIT.BLOCKED }; }
  if (moduleInRepo(ctx)) { ctx.err(`BLOCCATO (modulo-isolamento-nel-repository): ${ctx.moduleFile} e dentro il repository; usa una copia installata fuori dal progetto.`); return { blocked: EXIT.BLOCKED }; }
  const adapter = makeAdapter(ctx, name);
  const p = adapter ? runProbe(ctx, name, adapter) : runProbe(ctx, name);
  if (!p.ok) { ctx.err(`${describeProbe(p)} Nessuna modifica scritta.`); return { blocked: EXIT.BLOCKED }; }
  return { adapter, p };
}

function sandlockFields(adapter) {
  const bin = adapter && typeof adapter.bin === 'string' ? adapter.bin : null;
  const sha = adapter && typeof adapter.sha256 === 'string' ? adapter.sha256 : null;
  return { bin, sha };
}

/** Messaggio di blocco se il binario sandlock non e fissabile in modo sicuro, altrimenti null. */
function sandlockPinProblem(ctx, bin, sha) {
  if (!bin || !path.isAbsolute(bin)) return 'BLOCCATO (backend-mancante): sandlock non trovato nel PATH assoluto dell\'host. Nessuna modifica scritta.';
  if (!sha || !/^[0-9a-f]{64}$/.test(sha)) return 'BLOCCATO (binario-non-sicuro): impronta del binario non disponibile. Nessuna modifica scritta.';
  const bad = insecureBinaryReason(bin, ctx);
  return bad ? `BLOCCATO (binario-non-sicuro): ${bad}. Nessuna modifica scritta.` : null;
}

function addOptionalWanted(wanted, name, netList) {
  if (name === SIMULATED) wanted[KEY_FAKE] = '1';
  if (netList.length) wanted[KEY_NET] = netList.join(',');
}

function applyOwnedEnv(cur, wanted) {
  const e = { ...(cur.env || {}) };
  for (const k of OWNED_KEYS) delete e[k];
  Object.assign(e, wanted);
  return { ...cur, env: e };
}

function stripOwnedEnv(cur) {
  const e = { ...(cur.env || {}) };
  for (const k of OWNED_KEYS) delete e[k];
  const n = { ...cur };
  if (Object.keys(e).length) n.env = e; else delete n.env;
  return n;
}

function sandlockBinaryUnchanged(wanted) {
  let after = null;
  try { after = require('node:crypto').createHash('sha256').update(fs.readFileSync(wanted[KEY_SANDLOCK_BIN])).digest('hex'); } catch { after = null; }
  return after === wanted[KEY_SANDLOCK_SHA];
}

function abortAlteredBinary(ctx, settings) {
  ctx.err('BLOCCATO (binario-alterato): il binario sandlock e cambiato durante enable. Ripristino delle impostazioni precedenti.');
  try { writeSettings(ctx.root, readSettings(ctx.root).raw, settings, stripOwnedEnv); } catch { /* best effort */ }
  return EXIT.BLOCKED;
}

function reportEnabled(ctx, name, p, backup) {
  ctx.out(`Isolamento attivato con backend ${name}${name === SIMULATED ? ' (simulato, NON attestato)' : ''}. ${describeProbe(p)}`);
  if (!p.runAttested) ctx.out('Nota: il probe non attesta l\'esecuzione reale confinata; i comandi eseguiti in isolamento possono ancora risultare BLOCCATI.');
  if (backup) ctx.out(`Backup: ${backup}`);
}

function cmdEnable(ctx, rawArgs) {
  const { name, netList } = parseEnableArgs(rawArgs);
  const pre = enablePreflight(ctx, name);
  if (pre.blocked !== undefined) return pre.blocked;
  const { raw, settings } = readSettings(ctx.root);
  const wanted = { [KEY_ON]: '1', [KEY_MODULE]: path.resolve(ctx.moduleFile), [KEY_BACKEND]: name, [KEY_SHA]: moduleDigestOf(ctx) };
  const isSandlock = name === 'sandlock';
  if (isSandlock) {
    const { bin, sha } = sandlockFields(pre.adapter);
    const problem = sandlockPinProblem(ctx, bin, sha);
    if (problem) { ctx.err(problem); return EXIT.BLOCKED; }
    wanted[KEY_SANDLOCK_SHA] = sha;
    wanted[KEY_SANDLOCK_BIN] = bin;
  }
  addOptionalWanted(wanted, name, netList);
  if (OWNED_KEYS.every((k) => (settings.env || {})[k] === wanted[k])) { ctx.out(`Isolamento gia attivo con backend ${name}: nessuna modifica.`); return EXIT.OK; }
  const backup = writeSettings(ctx.root, raw, applyOwnedEnv(settings, wanted), (cur) => applyOwnedEnv(cur, wanted));
  if (isSandlock && !sandlockBinaryUnchanged(wanted)) return abortAlteredBinary(ctx, settings);
  reportEnabled(ctx, name, pre.p, backup);
  return EXIT.OK;
}

function cmdDisable(ctx, args) {
  parseFlags(args, {});
  const { raw, settings } = readSettings(ctx.root);
  const env = settings.env;
  if (!env || !OWNED_KEYS.some((k) => k in env)) { ctx.out('Isolamento gia non attivo: nessuna modifica.'); return EXIT.OK; }
  const rest = { ...env };
  for (const k of OWNED_KEYS) delete rest[k];
  const next = { ...settings };
  if (Object.keys(rest).length) next.env = rest; else delete next.env;
  const strip = (cur) => { const e = { ...(cur.env || {}) }; for (const k of OWNED_KEYS) delete e[k]; const n = { ...cur }; if (Object.keys(e).length) n.env = e; else delete n.env; return n; };
  const backup = writeSettings(ctx.root, raw, next, strip);
  ctx.out(`Isolamento disattivato: rimosse le chiavi ${OWNED_KEYS.join(', ')}. ${KEY_TOOLS} resta nel file (non rimossa).`);
  ctx.out('Riavvia la sessione di Claude Code: l\'ambiente del processo in corso può mantenere l\'isolamento attivo.');
  if (backup) ctx.out(`Backup: ${backup}`);
  return EXIT.OK;
}

// ---------------------------------------------------------------- run

function specError(message) { const e = new Error(message); e.exitCode = EXIT.SPEC; return e; }

function loadSpec(file) {
  let st;
  try { st = fs.statSync(file); } catch (e) { throw specError(`spec illeggibile: ${e.code || e.message}`); }
  if (!st.isFile()) throw specError('la spec deve essere un file regolare');
  if (st.size > MAX_SPEC_BYTES) throw specError('spec troppo grande');
  let spec;
  try { spec = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); } catch (e) { throw specError(`spec non e JSON valido: ${e.message}`); }
  return spec;
}

function checkSpecShape(spec) {
  if (!spec || Array.isArray(spec) || typeof spec !== 'object') throw specError('la spec deve essere un oggetto');
  for (const k of Object.keys(spec)) {
    if (!SPEC_KEYS.includes(k)) throw specError(`chiave non ammessa nella spec: ${k} (policy, backend, env e percorsi non sono sovrascrivibili)`);
  }
}

function isBadArg(a) { return typeof a !== 'string' || a.includes('\0') || a.length > 4096; }

function checkCommand(command) {
  if (typeof command !== 'string' || !TOOL_RE.test(command)) throw specError('command: nome di tool semplice (niente percorsi o separatori)');
}

function checkArgs(args) {
  if (!Array.isArray(args) || args.length > 256 || args.some(isBadArg)) throw specError('args: array di stringhe (max 256)');
}

function checkTimeout(timeoutMs) {
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 300000) throw specError('timeoutMs: intero tra 1 e 300000');
}

function foldCase(p) { return process.platform === 'win32' ? p.toLowerCase() : p; }

/** Risolve il cwd relativo della spec dentro root, rifiutando link e percorsi non canonici. */
function resolveSpecCwd(cwd, root) {
  if (cwd === '.') return root;
  const why = require('./isolation.cjs').validateRelPath(cwd);
  if (why) throw specError(`cwd rifiutato (${why})`);
  const cwdAbs = path.join(root, ...cwd.split('/'));
  let real;
  try { real = fs.realpathSync.native(cwdAbs); } catch { throw specError('cwd inesistente'); }
  if (foldCase(real) !== foldCase(path.resolve(cwdAbs))) throw specError('cwd contiene link o percorsi non canonici');
  if (!fs.statSync(real).isDirectory()) throw specError('cwd non e una cartella');
  return cwdAbs;
}

function specFields(spec) {
  const { command, args = [], cwd = '.', timeoutMs = 30000 } = spec;
  return { command, args, cwd, timeoutMs };
}

function validateSpec(spec, root) {
  checkSpecShape(spec);
  const { command, args, cwd, timeoutMs } = specFields(spec);
  checkCommand(command);
  checkArgs(args);
  checkTimeout(timeoutMs);
  const cwdAbs = resolveSpecCwd(cwd, root);
  return { command, args, cwdAbs, timeoutMs };
}

/** Motivo del blocco se la fase install non e ammessa, altrimenti null. La rete non viene mai concessa dalla spec. */
function installBlockReason(st, v) {
  if (st.backend !== 'sandlock') return `il backend e "${st.backend}": la fase install richiede sandlock (simulato e mxc non ammessi)`;
  if (!PKG_MANAGERS.includes(v.command)) return `command "${v.command}" non e tra ${PKG_MANAGERS.join(', ')}`;
  if (!st.tools.includes(v.command)) return `"${v.command}" non e in CARONTE_ISOLATION_TOOLS`;
  if (!INSTALL_SUBCOMMANDS.includes(v.args[0])) return `il primo argomento deve essere uno tra ${INSTALL_SUBCOMMANDS.join(', ')}`;
  if (!v.args.includes('--ignore-scripts')) return 'manca --ignore-scripts';
  const bad = v.args.find((a) => FORBIDDEN_ARG_PREFIXES.some((p) => a.startsWith(p)) || a.includes('://'));
  if (bad !== undefined) return `argomento non ammesso (${bad}): niente URL ne configurazioni alternative`;
  if (!st.netAllow.length) return 'nessuna voce in CARONTE_ISOLATION_NET_ALLOW (usa enable --net-allow host:porta)';
  return null;
}

function parseRunArgs(args) {
  const { flags, positional } = parseFlags(args, { valued: ['--phase'], maxPositional: 1 });
  if (positional.length !== 1) throw usageError('run richiede <spec.json>');
  const phase = flags['--phase'] === undefined ? 'run' : flags['--phase'];
  if (phase !== 'install' && phase !== 'run') throw usageError('--phase ammette install|run');
  return { file: positional[0], phase };
}

/** Messaggio di blocco se l'esecuzione non e ammessa (isolamento, tool, fase install), altrimenti null. */
function runBlockMessage(st, v, phase) {
  if (!st.active || !st.backend) return 'BLOCCATO (isolamento-non-attivo): esegui prima caronte isolate enable. Nessuna esecuzione non confinata.';
  if (!st.tools.includes(v.command)) return `BLOCCATO (tool-non-elencato): "${v.command}" non e tra i tool consentiti da settings/host [${st.tools.join(', ')}].`;
  if (phase !== 'install') return null;
  const why = installBlockReason(st, v);
  return why ? `BLOCCATO (fase-install-non-ammessa): ${why}. Nessuna rete concessa.` : null;
}

/** Backend e policy vengono solo dal settings del progetto, mai dalla spec. Env host minimo. */
function buildRunEnv(ctx, st) {
  const env = { [KEY_BACKEND]: st.backend };
  if (st.backend === SIMULATED) env[KEY_FAKE] = '1';
  for (const k of ['PATH', 'Path', 'SystemRoot', 'SYSTEMROOT', 'TEMP', 'TMP', 'TMPDIR']) if (ctx.hostEnv[k] !== undefined) env[k] = ctx.hostEnv[k];
  return env;
}

function writeStream(stream, text) {
  if (text) stream.write(text.endsWith('\n') ? text : `${text}\n`);
}

/** Traduce l'esito del processo confinato in output e codice di uscita. */
function finishRun(ctx, r) {
  if (r.blocked) { ctx.err(r.stderr || 'BLOCCATO'); return EXIT.BLOCKED; }
  writeStream(process.stdout, r.stdout);
  writeStream(process.stderr, r.stderr);
  if (r.error) { ctx.err(`Esecuzione interrotta: ${r.error.code || r.error.message}`); return EXIT.FAILED; }
  return r.status === 0 ? EXIT.OK : (r.status || EXIT.FAILED);
}

function cmdRun(ctx, args) {
  const { file, phase } = parseRunArgs(args);
  const v = validateSpec(loadSpec(file), ctx.root);
  const { settings } = readSettings(ctx.root);
  const st = isolationState(settings);
  const blockMsg = runBlockMessage(st, v, phase);
  if (blockMsg) { ctx.err(blockMsg); return EXIT.BLOCKED; }
  const netAllow = phase === 'install' ? st.netAllow : [];
  const abs = resolveCommand(v.command, ctx.hostEnv, ctx.root);
  if (!abs) { ctx.err(`BLOCCATO (comando-non-risolto): "${v.command}" non trovato nel PATH dell'host fuori dal repository.`); return EXIT.BLOCKED; }
  const env = buildRunEnv(ctx, st);
  const r = ctx.confinedSpawnSync(abs, v.args, { allowFake: st.allowFake, env, cwd: v.cwdAbs, timeoutMs: v.timeoutMs, role: 'worker', runId: 'isolate-cli', envAllow: [], extraEnv: {}, visibleRoots: [], netAllow });
  return finishRun(ctx, r);
}

// ---------------------------------------------------------------- sandbox-profile

function cmdSandboxProfile(ctx, args) {
  const { flags, positional } = parseFlags(args, { valued: ['--out'], maxPositional: 2 });
  if (positional.length !== 2) throw usageError('sandbox-profile richiede <input> <output> [--out <cartella>]');
  const sb = require('./isolation-sandbox.cjs');
  let outDir = flags['--out'];
  let created = false;
  try {
    if (outDir === undefined) { outDir = fs.realpathSync.native(fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'caronte-wsb-'))); created = true; }
    const r = sb.generateProfile({ input: positional[0], output: positional[1], outDir, repoRoot: ctx.root, env: ctx.hostEnv });
    ctx.out(`Profilo generato: ${r.file}`);
    ctx.out(`Stato: ${r.status} (${r.reason})`);
    ctx.out('Il profilo NON viene avviato da Caronte: aprilo tu a mano. Rete, appunti, GPU, stampa, audio e video disattivati; input in sola lettura.');
    ctx.out('V16 non eseguita: nessuna attestazione dell\'isolamento reale. Guida: docs/Caronte_Guida_Windows_Sandbox.md');
    return EXIT.OK;
  } catch (e) {
    if (created) { try { fs.rmSync(outDir, { recursive: true, force: true }); } catch { /* best effort */ } }
    if (e && e.category) { ctx.err(`BLOCCATO (${e.category}): ${e.message}`); return EXIT.BLOCKED; }
    throw e;
  }
}

// ---------------------------------------------------------------- ingresso

const commands = { status: cmdStatus, probe: cmdProbe, enable: cmdEnable, disable: cmdDisable, run: cmdRun, 'sandbox-profile': cmdSandboxProfile };

/** Ritorna il codice di uscita. deps serve ai test (cwd, backends iniettati, out/err, moduleFile). */
function showHelp(sub, deps) {
  (deps.out || ((s) => process.stdout.write(`${s}\n`)))(usage);
  return sub ? EXIT.OK : EXIT.USAGE;
}

function runCommand(sub, rest, deps, err) {
  try {
    return commands[sub](ctxOf(deps), rest);
  } catch (e) {
    err(e.message);
    return e.exitCode || EXIT.FAILED;
  }
}

function main(argv, deps = {}) {
  const [sub, ...rest] = argv;
  const err = deps.err || ((s) => process.stderr.write(`${s}\n`));
  if (!sub || sub === '--help' || sub === '-h') return showHelp(sub, deps);
  if (!Object.prototype.hasOwnProperty.call(commands, sub)) { err(`sottocomando sconosciuto: ${sub}\n${usage}`); return EXIT.USAGE; }
  return runCommand(sub, rest, deps, err);
}

module.exports = { main, EXIT, OWNED_KEYS, validateSpec, usage };
