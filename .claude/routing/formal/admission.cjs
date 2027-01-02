'use strict';
// Il certificato è un valore verificabile, non una fonte di autorizzazione.
const { parseStrictJson, canonicalize, digestOf } = require('./config.cjs');
const id = value => typeof value === 'string' && /^[\w:.-]{1,128}$/.test(value);
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const fields = { schemaVersion: value => value === 1, runId: id, stageId: id, session: id, requestId: id,
  reviewId: id, solutionDigest: hash, baselineDigest: hash, policyDigest: hash, inputDigest: hash, receiptsDigest: hash };
function validateAdmission(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ok: false, field: '' };
  const keys = Object.keys(value);
  const unknown = keys.find(key => !Object.hasOwn(fields, key));
  if (unknown) return { ok: false, field: unknown };
  for (const [name, valid] of Object.entries(fields)) if (!Object.hasOwn(value, name) || !valid(value[name])) return { ok: false, field: name };
  return { ok: true, admission: JSON.parse(canonicalize(value)), digest: digestOf(value) };
}
function parseAdmission(text) {
  const parsed = parseStrictJson(text, { maxBytes: 8192, maxDepth: 2 });
  return parsed.ok ? validateAdmission(parsed.value) : { ok: false, field: parsed.path || '', code: parsed.code };
}
function matchesAdmission(value, expected) {
  const actual = validateAdmission(value), checked = validateAdmission(expected);
  return actual.ok && checked.ok && actual.digest === checked.digest;
}
module.exports = { validateAdmission, parseAdmission, matchesAdmission };

// Solo il registro host fisso e verificato può costituire autorità; il JSON
// prodotto dal progetto o dal modello non è sufficiente.
const HOST_REGISTRY = '/etc/caronte/formal/admissions';
const eventDigest = event => digestOf(JSON.parse(JSON.stringify(event)));
const sameKeys = (value, names) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).sort().join(',') === names.split(',').sort().join(',');
function readProtectedRecord(expected) {
  const fs = require('node:fs'), path = require('node:path');
  const { trustedHostPath } = require('./effects.cjs');
  const checked = validateAdmission(expected);
  if (!checked.ok) throw Object.assign(Error('Contesto host assente o non valido.'), { code: 'FV_ADMISSION_UNTRUSTED' });
  if (![HOST_REGISTRY, __filename, require.resolve('../delivery.cjs'), require.resolve('./effects.cjs'), require.resolve('./config.cjs')].every(trustedHostPath)) throw Object.assign(Error('Registro o runtime delle ammissioni non affidabile.'), { code: 'FV_ADMISSION_UNTRUSTED' });
  const file = path.join(HOST_REGISTRY, checked.digest + '.json');
  if (!trustedHostPath(file)) throw Object.assign(Error('Ammissione non affidabile.'), { code: 'FV_ADMISSION_UNTRUSTED' });
  let parsed;
  try { parsed = parseStrictJson(fs.readFileSync(file, 'utf8'), { maxBytes: 16384, maxDepth: 4 }); }
  catch { throw Object.assign(Error('Ammissione non disponibile.'), { code: 'FV_ADMISSION_UNTRUSTED' }); }
  const record = parsed.value, host = record?.host;
  const legacy = record?.schemaVersion === 1 && sameKeys(host, 'root,reviewId,manifest,stageId,eventDigest');
  const current = record?.schemaVersion === 2 && sameKeys(host, 'root,reviewId,manifest,stageId,eventDigest,identity') &&
    sameKeys(host.identity, 'session,requestId,requestDigest,profile') && id(host.identity.session) && id(host.identity.requestId) &&
    id(host.identity.profile) && hash(host.identity.requestDigest) && host.identity.session === checked.admission.session &&
    host.identity.requestId === checked.admission.requestId;
  if (!parsed.ok || !sameKeys(record, 'schemaVersion,admission,host') || !(legacy || current) ||
      !matchesAdmission(record.admission, checked.admission))
    throw Object.assign(Error('Registro di ammissione non valido.'), { code: 'FV_ADMISSION_MISMATCH' });
  if (typeof host.root !== 'string' || !path.isAbsolute(host.root) || host.reviewId !== checked.admission.reviewId ||
      host.stageId !== checked.admission.stageId || typeof host.manifest !== 'string' || !hash(host.eventDigest))
    throw Object.assign(Error('Riferimenti host non validi.'), { code: 'FV_ADMISSION_MISMATCH' });
  return { ...checked, host, schemaVersion: record.schemaVersion };
}
function readAuthority(expected, context) {
  const fs = require('node:fs');
  if (!context || typeof context !== 'object') throw Object.assign(Error('Contesto host assente o non valido.'), { code: 'FV_ADMISSION_UNTRUSTED' });
  const checked = readProtectedRecord(expected), host = checked.host;
  try {
    if (fs.realpathSync(context.root) !== host.root || context.reviewId !== host.reviewId || context.manifest !== host.manifest ||
        context.stageId !== host.stageId || eventDigest(context.event) !== host.eventDigest) throw Error('mismatch');
  } catch { throw Object.assign(Error('Contesto diverso da quello attestato dall’host.'), { code: 'FV_ADMISSION_MISMATCH' }); }
  // La verifica degli input è eseguita dal broker come UID worker. La loro
  // rivalidazione prima dell'uso rimane vincolata al ciclo M03.03.
  return checked;
}
module.exports.readAuthority = readAuthority;
// Non usa l'evento del worker. I valori vengono letti soltanto dal registro
// amministrativo; i record storici senza identità non permettono la ripresa.
function revalidateProtectedReference(expected, { initial = false } = {}) {
  const checked = readProtectedRecord(expected), host = checked.host;
  if (checked.schemaVersion !== 2) throw Object.assign(Error('Identità host non disponibile.'), { code: 'FV_ADMISSION_UNTRUSTED' });
  const rebuilt = require('../delivery.cjs').buildAdmissionFromIdentity(host.root, host.reviewId, host.identity, host.manifest, host.stageId, initial);
  if (!matchesAdmission(expected, rebuilt)) throw Object.assign(Error('Premesse host cambiate.'), { code: 'FV_ADMISSION_STALE' });
  return checked;
}
module.exports.revalidateProtectedReference = revalidateProtectedReference;
// Host-only entry: the builder runs without administrative privileges, so a
// repository-controlled Git filter or config cannot execute as root.
function registerAuthority(root, reviewId, event, manifest, stageId, workerUid, workerGid) {
  const fs = require('node:fs'), path = require('node:path');
  const { spawnSync } = require('node:child_process');
  const denied = () => Object.assign(Error('Registrazione host non disponibile.'), { code: 'FV_ADMISSION_UNTRUSTED' });
  if (process.platform === 'win32' || typeof process.geteuid !== 'function' || process.geteuid() !== 0 ||
      !Number.isSafeInteger(workerUid) || workerUid <= 0 || !Number.isSafeInteger(workerGid) || workerGid <= 0) throw denied();
  const runtime = '/etc/caronte/formal/runtime';
  const helper = path.join(runtime, '.claude/routing/formal/admission-host.cjs');
  const trusted = file => {
    if (!path.isAbsolute(file)) return false;
    let current = path.parse(file).root;
    try {
      for (const part of ['', ...path.resolve(file).slice(1).split(path.sep).filter(Boolean)]) {
        if (part) current = path.join(current, part);
        const st = fs.lstatSync(current);
        if (st.isSymbolicLink() || st.uid !== 0 || (st.mode & 0o022)) return false;
      }
      return true;
    } catch { return false; }
  };
  const tree = dir => {
    if (!trusted(dir)) return false;
    try { return fs.readdirSync(dir, { withFileTypes: true }).every(entry => {
      const file = path.join(dir, entry.name);
      return trusted(file) && (entry.isFile() || (entry.isDirectory() && tree(file)));
    }); } catch { return false; }
  };
  if (!trusted(HOST_REGISTRY) || !tree(runtime) || !trusted(process.execPath) || !trusted('/usr/bin/setpriv') || __filename !== path.join(runtime, '.claude/routing/formal/admission.cjs')) throw denied();
  let input;
  try { input = JSON.stringify({ root, reviewId, event, manifest, stageId }); } catch { throw denied(); }
  const child = spawnSync('/usr/bin/setpriv', ['--reuid', String(workerUid), '--regid', String(workerGid), '--clear-groups', process.execPath, helper], { input,
    env: { PATH: '/usr/bin:/bin', HOME: '/nonexistent' }, encoding: 'utf8', timeout: 30000, maxBuffer: 16384 });
  if (child.status !== 0 || child.signal) throw denied();
  const checked = parseAdmission(child.stdout);
  if (!checked.ok) throw denied();
  let record;
  try {
    const profile = event.tool_input.subagent_type, prompt = event.tool_input.prompt ?? '';
    const identity = { session: event.session_id, requestId: event.tool_use_id,
      requestDigest: digestOf({ id: reviewId, session: event.session_id, profile, prompt: String(prompt) }), profile };
    if (!id(identity.session) || !id(identity.requestId) || !id(profile) || identity.session !== checked.admission.session ||
        identity.requestId !== checked.admission.requestId) throw denied();
    record = canonicalize({ schemaVersion: 2, admission: checked.admission, host: { root: fs.realpathSync(root), reviewId, manifest, stageId, eventDigest: eventDigest(event), identity } });
  }
  catch { throw denied(); }
  const file = path.join(HOST_REGISTRY, checked.digest + '.json');
  const temp = path.join(HOST_REGISTRY, '.' + require('node:crypto').randomUUID() + '.tmp');
  let fd;
  try {
    fd = fs.openSync(temp, 'wx', 0o644);
    fs.fchmodSync(fd, 0o644);
    fs.writeFileSync(fd, record); fs.fsyncSync(fd); fs.closeSync(fd); fd = undefined;
    try { fs.linkSync(temp, file); } catch (error) { if (error.code !== 'EEXIST') throw error; }
    if (!trusted(file) || fs.readFileSync(file, 'utf8') !== record) throw denied();
    const dir = fs.openSync(HOST_REGISTRY, 'r'); try { fs.fsyncSync(dir); } finally { fs.closeSync(dir); }
    return checked;
  } catch { throw denied(); }
  finally { if (fd !== undefined) fs.closeSync(fd); try { fs.unlinkSync(temp); } catch {} }
}
module.exports.registerAuthority = registerAuthority;

// Broker endpoint and client are fixed and root-controlled; no environment or
// caller-supplied path can enable the administrative channel.
function requestBroker(context) {
  const unavailable = () => Object.assign(Error('Broker host non disponibile.'), { code: 'FV_ADMISSION_BROKER_UNAVAILABLE' });
  if (process.platform === 'win32') throw unavailable();
  const fs = require('node:fs'), path = require('node:path');
  const { spawnSync } = require('node:child_process');
  const { trustedHostPath } = require('./effects.cjs');
  const base = '/etc/caronte/formal', socket = path.join(base, 'admission.sock');
  const client = path.join(base, 'runtime/.claude/routing/formal/admission-broker-client.py');
  try {
    const python = fs.realpathSync('/usr/bin/python3');
    const st = fs.lstatSync(socket);
    if (![base, path.join(base, 'admission-broker.json'), client, python, __filename].every(trustedHostPath) ||
        !st.isSocket() || st.uid !== 0 || st.isSymbolicLink()) throw unavailable();
    const result = spawnSync(python, [client], { input: JSON.stringify(context), encoding: 'utf8', timeout: 45000,
      maxBuffer: 8192, env: { PATH: '/usr/bin:/bin', HOME: '/nonexistent' } });
    if (result.status !== 0 || result.signal) throw unavailable();
    const parsed = parseStrictJson(result.stdout, { maxBytes: 4096, maxDepth: 2 });
    if (!parsed.ok || !sameKeys(parsed.value, 'digest') || !hash(parsed.value.digest)) throw unavailable();
    return parsed.value.digest;
  } catch { throw unavailable(); }
}
function requireGrantReady(context) {
  const fs = require('node:fs'), path = require('node:path');
  const { trustedHostPath } = require('./effects.cjs');
  const digest = requestBroker(context);
  const file = path.join(HOST_REGISTRY, digest + '.json');
  if (!trustedHostPath(file)) throw Object.assign(Error('Ammissione non affidabile.'), { code: 'FV_ADMISSION_UNTRUSTED' });
  let parsed;
  try { parsed = parseStrictJson(fs.readFileSync(file, 'utf8'), { maxBytes: 16384, maxDepth: 4 }); }
  catch { throw Object.assign(Error('Ammissione non disponibile.'), { code: 'FV_ADMISSION_UNTRUSTED' }); }
  const authority = readAuthority(parsed.value?.admission, context);
  if (authority.digest !== digest) throw Object.assign(Error('Riferimento non corrispondente.'), { code: 'FV_ADMISSION_MISMATCH' });
  // No grant may be published until its context survives the grant lifecycle.
  throw Object.assign(Error('Grant certificato non ancora disponibile.'), { code: 'FV_ADMISSION_GRANT_UNAVAILABLE' });
}
module.exports.requestBroker = requestBroker;
module.exports.requireGrantReady = requireGrantReady;
