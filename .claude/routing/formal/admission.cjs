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
function readAuthority(expected, context) {
  const fs = require('node:fs'), path = require('node:path');
  const { trustedHostPath } = require('./effects.cjs');
  const checked = validateAdmission(expected);
  if (!checked.ok || !context || typeof context !== 'object') throw Object.assign(Error('Contesto host assente o non valido.'), { code: 'FV_ADMISSION_UNTRUSTED' });
  let observed;
  try { observed = require('../delivery.cjs').buildHostAdmission(context.root, context.reviewId, context.event, context.manifest, context.stageId); }
  catch { throw Object.assign(Error('Contesto host non verificabile.'), { code: 'FV_ADMISSION_MISMATCH' }); }
  if (!matchesAdmission(checked.admission, observed)) throw Object.assign(Error('Ammissione diversa dal contesto host corrente.'), { code: 'FV_ADMISSION_MISMATCH' });
  if (!trustedHostPath(HOST_REGISTRY)) throw Object.assign(Error('Registro delle ammissioni non affidabile.'), { code: 'FV_ADMISSION_UNTRUSTED' });
  const file = path.join(HOST_REGISTRY, checked.digest + '.json');
  if (!trustedHostPath(file)) throw Object.assign(Error('Ammissione non affidabile.'), { code: 'FV_ADMISSION_UNTRUSTED' });
  let parsed;
  try { parsed = parseAdmission(fs.readFileSync(file, 'utf8')); } catch { throw Object.assign(Error('Ammissione non disponibile.'), { code: 'FV_ADMISSION_UNTRUSTED' }); }
  if (!parsed.ok || parsed.digest !== checked.digest) throw Object.assign(Error('Ammissione non corrispondente.'), { code: 'FV_ADMISSION_MISMATCH' });
  return parsed;
}
module.exports.readAuthority = readAuthority;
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
  const file = path.join(HOST_REGISTRY, checked.digest + '.json');
  const temp = path.join(HOST_REGISTRY, '.' + require('node:crypto').randomUUID() + '.tmp');
  let fd;
  try {
    fd = fs.openSync(temp, 'wx', 0o644);
    fs.fchmodSync(fd, 0o644);
    fs.writeFileSync(fd, canonicalize(checked.admission)); fs.fsyncSync(fd); fs.closeSync(fd); fd = undefined;
    try { fs.linkSync(temp, file); } catch (error) { if (error.code !== 'EEXIST') throw error; }
    if (!trusted(file) || fs.readFileSync(file, 'utf8') !== canonicalize(checked.admission)) throw denied();
    const dir = fs.openSync(HOST_REGISTRY, 'r'); try { fs.fsyncSync(dir); } finally { fs.closeSync(dir); }
    return checked;
  } catch { throw denied(); }
  finally { if (fd !== undefined) fs.closeSync(fd); try { fs.unlinkSync(temp); } catch {} }
}
module.exports.registerAuthority = registerAuthority;
