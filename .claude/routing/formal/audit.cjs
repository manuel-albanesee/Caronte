'use strict';
// Registro di osservazione: solo campi ammessi, sessione pseudonimizzata, mai prompt, percorsi o contenuti.
// Scrivere il registro non deve mai fermare il lavoro: emit e prune non lanciano.
const { createHash, randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const MAX_RECORD_BYTES = 1024;
const SALT_REL = ['.caronte', 'formal', 'audit.salt'];
const FILE_RE = /^audit-(\d{4}-\d{2}-\d{2})\.jsonl$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const DECISION_FIELDS = ['historical', 'formal', 'final', 'divergence', 'ruleId', 'reasonCode'];
const FIELDS = ['v', 'ts', 'kind', 'event', 'mode', ...DECISION_FIELDS, 'policyDigest', 'sessionRef'];

const day = date => date.toISOString().slice(0, 10);
const sessionRef = (salt, session) => createHash('sha256').update(salt + ':' + session).digest('hex').slice(0, 16);

function buildRecord(kind, decision, { now, event, mode, policyDigest, salt, session }) {
  const record = { v: 1, ts: now.toISOString(), kind, event, mode };
  for (const name of DECISION_FIELDS) record[name] = decision[name];
  return { ...record, policyDigest, sessionRef: session ? sessionRef(salt, session) : null };
}
const scalar = value => value === null || value === undefined || ['string', 'number', 'boolean'].includes(typeof value);
function encode(record) {
  if (Object.entries(record).some(([name, value]) => !FIELDS.includes(name) || !scalar(value))) return { ok: false, code: 'FV_AUDIT_FIELD' };
  const line = JSON.stringify(record) + '\n';
  return Buffer.byteLength(line) > MAX_RECORD_BYTES ? { ok: false, code: 'FV_AUDIT_LIMIT' } : { ok: true, line };
}
function emit(dir, record) {
  try {
    const encoded = encode(record);
    if (!encoded.ok) return encoded;
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.appendFileSync(path.join(dir, 'audit-' + day(new Date(record.ts)) + '.jsonl'), encoded.line, { mode: 0o600 });
    return { ok: true, code: null };
  } catch { return { ok: false, code: 'FV_AUDIT_IO' }; }
}
// Elimina solo i file del registro più vecchi del periodo di conservazione.
function prune(dir, days, now) {
  const oldest = day(new Date(now.getTime() - days * DAY_MS));
  const removed = [];
  try {
    for (const name of fs.readdirSync(dir)) {
      const match = FILE_RE.exec(name);
      if (!match || match[1] >= oldest) continue;
      fs.rmSync(path.join(dir, name));
      removed.push(name);
    }
    return { ok: true, removed };
  } catch (error) { return { ok: error.code === 'ENOENT', removed }; }
}
// Sale dell'utente: creato una volta sola, anche con due processi insieme (il secondo rilegge quello del primo).
function readSalt(home) {
  const file = path.join(home, ...SALT_REL);
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  try { fs.writeFileSync(file, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 }); } catch (error) { if (error.code !== 'EEXIST') throw error; }
  return fs.readFileSync(file, 'utf8');
}
module.exports = { MAX_RECORD_BYTES, buildRecord, emit, prune, readSalt, sessionRef };
