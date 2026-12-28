const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');
const { isAutonomousRtkHook } = require('./.claude/hooks/gateguard-rtk.cjs');

const GATE_HOOK = '${CLAUDE_PROJECT_DIR}/.claude/hooks/gateguard-rtk.cjs';
const OLD_MATCHER = '^(Bash|PowerShell)$';
const GATE_MATCHER = '^Bash$';
const BUNDLED_GATE = /\/\.claude\/skills\/ecc\/scripts\/hooks\/gateguard-fact-force\.js$/i;

// Percorso di un eseguibile: tra virgolette può contenere spazi, senza no. Mai `;`, `&`, `|`, `$(` fuori dal percorso.
const bare = name => `(?:[^\\s;&|$()\`"'\\n]*/)?${name}`;
const program = name => `(?:"(?:[^"\\n\`$]|\\$(?!\\())*/${name}"|"${name}"|'[^'\\n]*/${name}'|'${name}'|${bare(name)})`;
const PURE_DIRECT = new RegExp(`^${program('rtk(?:\\.exe)?')}\\s+hook\\s+claude$`, 'i');
const PURE_REWRITE = new RegExp(`^(?:(?:bash|sh)\\s+)?${program('rtk-rewrite\\.sh')}$`, 'i');
// Hook A scritto da Headroom, con il percorso di casa che può cambiare dopo echo.
const PURE_HEADROOM = /^R=\$\(command -v rtk 2>\/dev\/null \|\| echo "[^"\n]*"\); if "\$R" hook --help >\/dev\/null 2>&1; then exec "\$R" hook claude; fi; exit 0$/;

function isPureRtkHook(hook) {
  if (!isAutonomousRtkHook(hook)) return false;
  const command = (hook.command || '').replaceAll('\\', '/').trim();
  if (Array.isArray(hook.args)) return hook.args.length === 2 && /(?:^|\/)rtk(?:\.exe)?$/i.test(command);
  return PURE_DIRECT.test(command) || PURE_REWRITE.test(command) || PURE_HEADROOM.test(command);
}

function coversBash(group) {
  try {
    return !group?.matcher || new RegExp(group.matcher).test('Bash');
  } catch {
    // Un matcher non valido non viene toccato.
    return false;
  }
}

function note(report, key, file) {
  const list = (report[key] ??= []);
  if (!list.includes(file)) list.push(file);
}

// Un gruppo che copre Bash: toglie gli hook RTK puri. Restituisce il gruppo da tenere (null se resta vuoto), gli hook tolti e se restano hook RTK combinati.
function stripGroup(group) {
  if (!coversBash(group) || !Array.isArray(group.hooks)) return { group, removed: 0, manual: false };
  const hooks = group.hooks.filter(hook => !isPureRtkHook(hook));
  const removed = group.hooks.length - hooks.length;
  const manual = hooks.some(isAutonomousRtkHook);
  if (!hooks.length && removed) return { group: null, removed, manual };
  return { group: removed ? { ...group, hooks } : group, removed, manual };
}

// Toglie dai gruppi che coprono Bash gli hook RTK puri; i combinati restano e si segnalano.
function retireRtkHooks(settings, file, report) {
  const groups = settings?.hooks?.PreToolUse;
  if (!Array.isArray(groups)) return 0;
  const results = groups.map(stripGroup);
  const removed = results.reduce((sum, result) => sum + result.removed, 0);
  if (removed) {
    settings.hooks.PreToolUse = results.filter(result => result.group).map(result => result.group);
    note(report, 'removed', file);
  }
  if (results.some(result => result.manual)) note(report, 'manual', file);
  return removed;
}

function toNewGate(hook) {
  const gate = hook.args[1];
  return gate ? { ...hook, args: [hook.args[0], gate] } : null;
}

// Vecchia registrazione: tre argomenti, oppure matcher Bash|PowerShell.
function isOldGate(hook, group) {
  return hook?.args?.[0] === GATE_HOOK && (hook.args.length > 2 || group.matcher === OLD_MATCHER);
}

function migrateGroup(group) {
  const old = group.hooks.filter(hook => isOldGate(hook, group));
  if (!old.length) return { groups: [group], count: 0 };
  const rest = group.hooks.filter(hook => !isOldGate(hook, group));
  const migrated = old.map(toNewGate).filter(Boolean);
  const groups = [];
  if (rest.length) groups.push({ ...group, hooks: rest });
  if (migrated.length) groups.push({ ...group, matcher: GATE_MATCHER, hooks: migrated });
  return { groups, count: old.length };
}

// Solo per settings.local: la registrazione resta nella stessa posizione e passa a Bash con due argomenti.
function migrateGateHook(settings) {
  const groups = settings?.hooks?.PreToolUse;
  if (!Array.isArray(groups)) return 0;
  const parts = groups.map(group => Array.isArray(group?.hooks) ? migrateGroup(group) : { groups: [group], count: 0 });
  const count = parts.reduce((sum, part) => sum + part.count, 0);
  if (count) settings.hooks.PreToolUse = parts.flatMap(part => part.groups);
  return count;
}

function isUnder(value, base) {
  if (typeof value !== 'string' || !value) return false;
  const relative = path.relative(base, path.resolve(base, value));
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

const RTK_DIRECTORY_VARIABLES = ['RTK_CONFIG_DIR', 'RTK_DB_PATH', 'RTK_RECALL_DB', 'RTK_TEE_DIR', 'RTK_AUDIT_DIR'];

function retireEnv(root, settings) {
  const env = settings.env;
  if (!env || typeof env !== 'object') return;
  const base = path.join(root, '.caronte', '.rtk');
  delete env.CARONTE_RTK_PATH;
  delete env.CARONTE_RTK_EXECUTABLE;
  // I valori scelti dall'utente fuori dalla cartella di Caronte restano.
  for (const key of RTK_DIRECTORY_VARIABLES) if (isUnder(env[key], base)) delete env[key];
  if (!Object.keys(env).length) delete settings.env;
}

function retireRtk(root, settings, report) {
  retireRtkHooks(settings, '.claude/settings.local.json', report);
  migrateGateHook(settings);
  retireEnv(root, settings);
  return settings;
}

function userSettingsFile(env, home) {
  return path.join(env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'), 'settings.json');
}

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function parseSettings(text) {
  try {
    const value = JSON.parse(text.replace(/^\uFEFF/, ''));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

const headroomReady = headroom => ['present', 'installed'].includes(headroom?.runtime) && !headroom.error;

function backupName(file) {
  return file + '.caronte-' + new Date().toISOString().replace(/[:.]/g, '-') + '.bak';
}

function writeSettings(file, text, settings, write) {
  const real = fs.realpathSync(file);
  const backup = backupName(file);
  fs.copyFileSync(file, backup, fs.constants.COPYFILE_EXCL);
  const bom = text.startsWith('\uFEFF') ? '\uFEFF' : '';
  write(real, bom + JSON.stringify(settings, null, 2) + '\n', fs.statSync(real).mode & 0o777);
  return backup;
}

function withManual(result, manual) {
  return manual ? { ...result, manual: true, note: result.note ?? 'Hook RTK combinati con altri comandi: toglili a mano.' } : result;
}

// Settings utente: l'hook RTK autonomo si toglie solo se Headroom è già disponibile al suo posto.
function retireUserRtkHooks({ dry, headroom, env = process.env, home = os.homedir(), write }) {
  const file = userSettingsFile(env, home);
  const text = readText(file);
  if (text === null) return { file, status: 'nessun hook' };
  const settings = parseSettings(text);
  if (!settings) {
    return { file, status: 'illeggibile', note: 'Settings utente illeggibili: non modificati. Togli a mano gli hook RTK autonomi.' };
  }
  const report = {};
  const hooks = retireRtkHooks(settings, file, report);
  const manual = Boolean(report.manual);
  if (!hooks) return withManual({ file, status: 'nessun hook' }, manual);
  if (dry) return withManual({ file, status: 'da rimuovere', hooks }, manual);
  if (!headroomReady(headroom)) {
    return withManual({ file, status: 'mantenuto', hooks, note: 'Headroom non disponibile: l’hook RTK autonomo resta finché Headroom non è installato.' }, manual);
  }
  return withManual({ file, status: 'rimosso', hooks, backup: writeSettings(file, text, settings, write) }, manual);
}

function removeGateRegistration(settings) {
  const groups = settings.hooks?.PreToolUse;
  if (!Array.isArray(groups)) return;
  settings.hooks.PreToolUse = groups
    .map(group => ({ ...group, hooks: (group.hooks || []).filter(hook => hook?.args?.[0] !== GATE_HOOK) }))
    .filter((group, index) => group.hooks.length || !(groups[index].hooks || []).length);
}

function savedGateGuard(settings) {
  const hooks = (settings.hooks?.PreToolUse || []).flatMap(group => group.hooks || []);
  return hooks.find(hook => hook?.args?.[0] === GATE_HOOK)?.args[1];
}

function resolveGateGuard({ settings, gateGuard, bundledGateGuard, env }) {
  const saved = savedGateGuard(settings);
  const wasBundled = BUNDLED_GATE.test(saved?.replaceAll('\\', '/') ?? '');
  return gateGuard ?? (env.CARONTE_ECC_GATEGUARD || (wasBundled ? bundledGateGuard : saved) || bundledGateGuard);
}

function checkGateGuard(gateGuard, bundledGateGuard) {
  const stat = fs.statSync(gateGuard, { throwIfNoEntry: false });
  if (path.basename(gateGuard) !== 'gateguard-fact-force.js' || (stat ? !stat.isFile() : gateGuard !== bundledGateGuard)) {
    throw Error('Indica il file ECC scripts/hooks/gateguard-fact-force.js.');
  }
  return stat ? fs.realpathSync(gateGuard) : gateGuard;
}

function hasEntry(settings, entry) {
  return (settings.hooks?.PreToolUse || []).some(group => isDeepStrictEqual(group, entry));
}

// GateGuard resta sul solo Bash; senza un GateGuard configurabile la registrazione si toglie.
function prepareGateGuard({ dry, settings, gateGuard, bundledGateGuard, env = process.env }) {
  const chosen = resolveGateGuard({ settings, gateGuard, bundledGateGuard, env });
  if (!chosen) {
    removeGateRegistration(settings);
    return { hook: 'non configurato' };
  }
  const resolved = checkGateGuard(chosen, bundledGateGuard);
  const entry = { matcher: GATE_MATCHER, hooks: [{ type: 'command', command: 'node', args: [GATE_HOOK, resolved], timeout: 20, onFailure: 'block' }] };
  if (hasEntry(settings, entry)) return { hook: 'reused', path: resolved };
  removeGateRegistration(settings);
  return { hook: dry ? 'planned' : 'configured', path: resolved, entry };
}

module.exports = { isPureRtkHook, retireRtkHooks, migrateGateHook, retireRtk, retireUserRtkHooks, prepareGateGuard };
