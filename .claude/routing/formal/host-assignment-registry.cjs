'use strict';
// Host-only durable reservations. This is not an event broker or a launcher.
// A reservation is never released by this module: safe UID reuse requires a
// separately verified process-lifetime mechanism, which does not yet exist.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const id = value => typeof value === 'string' && /^[\w:.-]{1,128}$/.test(value);
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
function checkDirectory(dir) {
  if (process.platform !== 'linux' || typeof process.geteuid !== 'function' || !path.isAbsolute(dir) || path.normalize(dir) !== dir) throw new Error('untrusted registry');
  let current = '/';
  for (const component of ['', ...dir.split('/').filter(Boolean)]) {
    if (component) current = path.join(current, component);
    const st = fs.lstatSync(current);
    if (!st.isDirectory() || st.isSymbolicLink() || ![0, process.geteuid()].includes(st.uid) || (st.mode & 0o022)) throw new Error('untrusted registry');
  }
  const st = fs.statSync(dir);
  if (st.uid !== process.geteuid() || (st.mode & 0o077)) throw new Error('untrusted registry');
}
function syncDir(dir) {
  const fd = fs.openSync(dir, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW);
  try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}
function reserve(dir, assignment) {
  checkDirectory(dir);
  const expected = ['admissionDigest', 'agent', 'generation', 'grantId', 'orchestratorUid', 'workerUid'];
  if (!assignment || typeof assignment !== 'object' || Array.isArray(assignment) || Object.keys(assignment).sort().join(',') !== expected.join(',') ||
      !Number.isSafeInteger(assignment.workerUid) || assignment.workerUid <= 0 || assignment.orchestratorUid !== process.geteuid() || assignment.workerUid === assignment.orchestratorUid ||
      !id(assignment.agent) || !id(assignment.grantId) || !/^[1-9][0-9]*$/.test(assignment.generation) || typeof assignment.generation !== 'string' || !hash(assignment.admissionDigest)) throw new Error('invalid assignment');
  const grantKey = crypto.createHash('sha256').update(JSON.stringify([assignment.grantId, assignment.generation])).digest('hex');
  // Both markers are permanent even if a subsequent write fails. A crash can
  // consume a UID but cannot silently make it available to another delegation.
  const grantMarker = path.join(dir, 'grant-' + grantKey);
  fs.mkdirSync(grantMarker, { mode: 0o700 }); syncDir(dir);
  const uidMarker = path.join(dir, 'uid-' + assignment.workerUid);
  fs.mkdirSync(uidMarker, { mode: 0o700 }); syncDir(dir);
  const fd = fs.openSync(path.join(uidMarker, 'assignment.json'), fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600);
  try { fs.writeFileSync(fd, JSON.stringify(assignment) + '\n'); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  syncDir(uidMarker);
  return Object.freeze({ ...assignment });
}
module.exports = { reserve };
