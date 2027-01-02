'use strict';
// Configurazione formale: parser rigoroso, schema v1, unione host e progetto (vince il valore più restrittivo), digest.
// Le funzioni sono pure; loadPolicy è l'unico punto di lettura dal disco.
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const CONTROLS_VERSION = '1';
const MAX_BYTES = 64 * 1024;
const MAX_DEPTH = 4;
const LOCAL_REL = '.claude/formal.local.json';
const HOST_REL = '.caronte/formal/policy.json';
const integer = (min, max, fallback) => ({ type: 'integer', min, max, fallback });
// Enumerazioni in ordine dal valore più largo al più restrittivo; per i numeri è più restrittivo il minore.
const FIELDS = {
  mode: { type: 'enum', values: ['off', 'observe', 'enforce'], fallback: 'observe' },
  requireIsolation: { type: 'boolean', fallback: false },
  planner: { type: 'enum', values: ['required'], fallback: 'required' },
  solverTimeoutMs: integer(100, 60000, 1500),
  maxTasks: integer(1, 256, 32),
  maxReplans: integer(0, 10, 2),
  lockWaitMs: integer(0, 30000, 1000),
  drainTimeoutMs: integer(1000, 600000, 30000),
  budgetMode: { type: 'enum', values: ['report', 'reserve'], fallback: 'report' },
  budgetLimitTokens: integer(10000, 50000000, 2000000),
  budgetSlots: integer(1, 256, 16),
  auditRetentionDays: integer(1, 90, 14),
};
const SCHEMA_VERSION = 1;
// V2 è un contratto host esplicito: nessun valore di sicurezza mancante
// viene completato a partire da dati controllabili dal progetto.
const PROTECTED_VERSION = 2;
const PROTECTED_FIELDS = Object.freeze({
  requireFormalForWrites: true,
  onPolicyMissing: 'read-only',
  onVerifierUnavailable: 'read-only',
  onPolicyInvalid: 'read-only',
  onVerificationFailure: 'deny',
  allowAgentOverride: false,
});
const installPolicy = () => ({ schemaVersion: PROTECTED_VERSION, mode: 'enforce', ...PROTECTED_FIELDS });

const failure = (code, where = '') => ({ ok: false, code, path: where });
const TOKEN = /"(?:[^"\\]|\\.)*"|[{}[\],:]|[^\s{}[\],:"]+/g;

// Visita i token di un JSON già valido: segnala chiavi doppie (anche scritte con escape) e profondità eccessiva.
function scanStructure(text, maxDepth) {
  const stack = [];
  const tokens = text.match(TOKEN);
  for (const [index, token] of tokens.entries()) {
    if (token === '{' || token === '[') {
      if (stack.length === maxDepth) return failure('FV_CONFIG_LIMIT', stack.map(level => level.key).join('.'));
      stack.push({ keys: new Set(), key: '' });
    } else if (token === '}' || token === ']') stack.pop();
    else if (tokens[index + 1] === ':') {
      const level = stack.at(-1);
      level.key = JSON.parse(token);
      if (level.keys.has(level.key)) return failure('FV_CONFIG_DUPLICATE', stack.map(item => item.key).join('.'));
      level.keys.add(level.key);
    }
  }
  return null;
}
function parseStrictJson(text, { maxBytes = MAX_BYTES, maxDepth = MAX_DEPTH } = {}) {
  if (typeof text !== 'string') return failure('FV_CONFIG_PARSE');
  if (Buffer.byteLength(text) > maxBytes) return failure('FV_CONFIG_LIMIT');
  let value;
  try { value = JSON.parse(text); } catch { return failure('FV_CONFIG_PARSE'); }
  return scanStructure(text, maxDepth) || { ok: true, value };
}

const plainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const CHECKS = {
  boolean: (field, value) => (typeof value === 'boolean' ? null : 'FV_CONFIG_TYPE'),
  enum: (field, value) => {
    if (typeof value !== 'string') return 'FV_CONFIG_TYPE';
    return field.values.includes(value) ? null : 'FV_CONFIG_RANGE';
  },
  integer: (field, value) => {
    if (!Number.isSafeInteger(value)) return 'FV_CONFIG_TYPE';
    return value >= field.min && value <= field.max ? null : 'FV_CONFIG_RANGE';
  },
};
// Tiene i soli campi validi; ogni scarto ha una diagnosi con codice stabile.
function validateConfig(value) {
  if (!plainObject(value)) return { config: {}, diagnostics: [{ code: 'FV_CONFIG_TYPE', field: '' }] };
  if (![SCHEMA_VERSION, PROTECTED_VERSION].includes(value.schemaVersion)) return { config: {}, diagnostics: [{ code: 'FV_CONFIG_VERSION', field: 'schemaVersion' }] };
  const config = {}, diagnostics = [];
  if (value.schemaVersion === PROTECTED_VERSION) {
    for (const [name, required] of Object.entries(PROTECTED_FIELDS)) {
      if (!Object.hasOwn(value, name)) diagnostics.push({ code: 'FV_CONFIG_REQUIRED', field: name });
      else if (value[name] !== required) diagnostics.push({ code: 'FV_CONFIG_RANGE', field: name });
      else config[name] = value[name];
    }
    if (!Object.hasOwn(value, 'mode')) diagnostics.push({ code: 'FV_CONFIG_REQUIRED', field: 'mode' });
  }
  for (const [name, item] of Object.entries(value)) {
    if (name === 'schemaVersion') continue;
    if (value.schemaVersion === PROTECTED_VERSION && Object.hasOwn(PROTECTED_FIELDS, name)) continue;
    const field = Object.hasOwn(FIELDS, name) ? FIELDS[name] : null;
    const code = field ? CHECKS[field.type](field, item) : 'FV_CONFIG_UNKNOWN_KEY';
    if (code) diagnostics.push({ code, field: name });
    else config[name] = item;
  }
  return { config, diagnostics };
}

const strictness = (field, value) => (field.type === 'enum' ? field.values.indexOf(value) : field.type === 'boolean' ? Number(value) : -value);
// Sorgente di configurazione: null se assente, altrimenti l'esito di parseStrictJson.
function readSource(source, name) {
  if (source === null) return { state: 'assente', config: {}, diagnostics: [] };
  const checked = source.ok ? validateConfig(source.value) : { config: {}, diagnostics: [{ code: source.code, field: source.path }] };
  return { state: checked.diagnostics.length ? 'non valida' : 'valida', config: checked.config, diagnostics: checked.diagnostics.map(item => ({ ...item, source: name })) };
}
function resolvePolicy(hostSource, localSource, controlsVersion = CONTROLS_VERSION) {
  const host = readSource(hostSource, 'host'), local = readSource(localSource, 'locale');
  let hostStatus = 'missing';
  if (host.state !== 'assente') {
    hostStatus = 'invalid';
    if (host.state === 'valida') hostStatus = hostSource.value.schemaVersion === PROTECTED_VERSION ? 'v2' : 'v1';
  }
  const diagnostics = [...host.diagnostics, ...local.diagnostics];
  if (localSource?.ok && plainObject(localSource.value)) {
    for (const name of Object.keys(PROTECTED_FIELDS)) {
      if (Object.hasOwn(localSource.value, name)) diagnostics.push({ code: 'FV_CONFIG_HOST_ONLY', field: name, source: 'locale' });
    }
  }
  if (host.state === 'assente') diagnostics.push({ code: 'FV_POLICY_MISSING', field: '', source: 'host' });
  const effective = { schemaVersion: SCHEMA_VERSION };
  for (const [name, field] of Object.entries(FIELDS)) {
    const base = host.config[name] ?? field.fallback, wanted = local.config[name] ?? base;
    const looser = strictness(field, wanted) < strictness(field, base);
    if (looser) diagnostics.push({ code: 'FV_CONFIG_LOOSER', field: name, source: 'locale', used: base });
    effective[name] = looser ? base : wanted;
  }
  if (hostStatus === 'v2') Object.assign(effective, { schemaVersion: PROTECTED_VERSION, ...PROTECTED_FIELDS });
  const canWrite = hostStatus === 'v2' && effective.mode === 'enforce' &&
    diagnostics.every(item => item.code === 'FV_CONFIG_LOOSER');
  return { effective, digest: policyDigest(effective, controlsVersion), diagnostics, source: { host: host.state, local: local.state }, hostStatus, canWrite };
}

// Forma canonica: chiavi ordinate per unità di codice, array nell'ordine dato.
function canonicalize(value) {
  if (Array.isArray(value)) return '[' + value.map(canonicalize).join(',') + ']';
  if (plainObject(value)) return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonicalize(value[key])).join(',') + '}';
  const text = JSON.stringify(value);
  if (text === undefined) throw TypeError('Valore non rappresentabile in JSON.');
  return text;
}
const digestOf = value => createHash('sha256').update(canonicalize(value), 'utf8').digest('hex');
const policyDigest = (effective, controlsVersion) => digestOf({ controlsVersion, effective });

function readJsonFile(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (error) { return error.code === 'ENOENT' ? null : failure('FV_CONFIG_PARSE'); }
  return parseStrictJson(text);
}
function hostFile({ hostPath, home }) {
  return hostPath || path.join(home, ...HOST_REL.split('/'));
}
const realOr = file => { try { return fs.realpathSync.native(file); } catch { return path.resolve(file); } };
function insideRoot(root, file) {
  const rel = path.relative(realOr(root), realOr(file));
  return rel.split(path.sep)[0] !== '..' && !path.isAbsolute(rel);
}
// La policy host deve avere un percorso assoluto fuori dal repository: un worker non deve poterla scrivere.
function loadPolicy({ hostPath, root, home = os.userInfo().homedir }) {
  const file = hostFile({ hostPath, home });
  const trusted = path.isAbsolute(file) && !insideRoot(root, file);
  const host = trusted ? readJsonFile(file) : failure('FV_IDENTITY', 'policy host');
  return { ...resolvePolicy(host, readJsonFile(path.join(root, ...LOCAL_REL.split('/')))), hostFile: file };
}
module.exports = { FIELDS, SCHEMA_VERSION, PROTECTED_VERSION, PROTECTED_FIELDS, installPolicy, CONTROLS_VERSION, MAX_BYTES, parseStrictJson, validateConfig, resolvePolicy, canonicalize, digestOf, policyDigest, loadPolicy };
