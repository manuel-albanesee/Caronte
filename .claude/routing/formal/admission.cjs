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
function readAuthority(expected) {
  const fs = require('node:fs'), path = require('node:path');
  const { trustedHostPath } = require('./effects.cjs');
  const checked = validateAdmission(expected);
  if (!checked.ok || !trustedHostPath(HOST_REGISTRY)) throw Object.assign(Error('Registro delle ammissioni non affidabile.'), { code: 'FV_ADMISSION_UNTRUSTED' });
  const file = path.join(HOST_REGISTRY, checked.digest + '.json');
  if (!trustedHostPath(file)) throw Object.assign(Error('Ammissione non affidabile.'), { code: 'FV_ADMISSION_UNTRUSTED' });
  let parsed;
  try { parsed = parseAdmission(fs.readFileSync(file, 'utf8')); } catch { throw Object.assign(Error('Ammissione non disponibile.'), { code: 'FV_ADMISSION_UNTRUSTED' }); }
  if (!parsed.ok || parsed.digest !== checked.digest) throw Object.assign(Error('Ammissione non corrispondente.'), { code: 'FV_ADMISSION_MISMATCH' });
  return parsed;
}
module.exports.readAuthority = readAuthority;
function registerAuthority(value) {
  const fs = require('node:fs'), path = require('node:path');
  const { trustedHostPath } = require('./effects.cjs');
  const checked = validateAdmission(value);
  if (!checked.ok || !trustedHostPath(HOST_REGISTRY)) throw Object.assign(Error('Registro delle ammissioni non affidabile.'), { code: 'FV_ADMISSION_UNTRUSTED' });
  const file = path.join(HOST_REGISTRY, checked.digest + '.json');
  let fd;
  try {
    fd = fs.openSync(file, 'wx', 0o600);
    fs.writeFileSync(fd, canonicalize(checked.admission)); fs.fsyncSync(fd); fs.closeSync(fd); fd = undefined;
    return readAuthority(checked.admission);
  } catch (error) {
    if (fd !== undefined) fs.closeSync(fd);
    if (error.code === 'EEXIST') return readAuthority(checked.admission);
    if (error.code === 'FV_ADMISSION_UNTRUSTED' || error.code === 'FV_ADMISSION_MISMATCH') throw error;
    throw Object.assign(Error('Registrazione host non disponibile.'), { code: 'FV_ADMISSION_UNTRUSTED' });
  }
}
module.exports.registerAuthority = registerAuthority;
