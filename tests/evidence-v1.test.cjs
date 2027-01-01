'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const E = require('../formal/synthesis/evidence.cjs');
test('EvidenceV1: contenuti correnti e artefatto devono restare identici', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'evidence-v1-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const files = Object.fromEntries(E.FIELDS.map(k => [k, `${k}.txt`]));
  for (const [k, f] of Object.entries(files)) fs.writeFileSync(path.join(root, f), k);
  fs.writeFileSync(path.join(root, 'proof'), 'prova dimostrativa non attestata');
  const args = { root, files, artifactRoot: root }, report = E.create({ ...args, artifact: 'proof', state: 'test', property: 'p', verifier: 'fixture' });
  assert.equal(E.compare(report, args), true);
  for (const key of E.FIELDS) {
    const file = path.join(root, files[key]); fs.writeFileSync(file, key + '!');
    assert.equal(E.compare(report, args), false, key); fs.writeFileSync(file, key);
  }
  fs.writeFileSync(path.join(root, 'proof'), 'diversa'); assert.equal(E.compare(report, args), false);
  assert.throws(() => E.create({ ...args, artifact: '../outside', state: 'test', property: 'p', verifier: 'fixture' }));
  assert.deepEqual(E.authoritativeCheck(), { allowed: false, code: 'FV_EVIDENCE_HOST_UNAVAILABLE' });
});
test('EvidenceV1: stati distinti e non validi respinti', () => {
  assert.equal(new Set(E.STATES).size, 6);
  assert.equal(E.compare({ schemaVersion: 1, state: 'inventato' }, {}), false);
});

test('EvidenceV1: senza contratto host protetto il controllo nega', () => {
  assert.deepEqual(E.inspectHostEvidence(), { allowed: false, code: 'FV_EVIDENCE_HOST_UNAVAILABLE' });
});
test('EvidenceV1: reale divieto di scrittura nel confine amministrativo', { skip: process.platform === 'win32' || !process.geteuid || process.geteuid() === 0 }, () => {
  const name = path.join('/etc', `caronte-evidence-permission-${process.pid}`);
  assert.throws(() => fs.writeFileSync(name, 'denied', { flag: 'wx' }), error => ['EACCES', 'EPERM', 'EROFS'].includes(error.code));
});
test('EvidenceV1: collegamento simbolico non è percorso host attendibile', t => {
  const { trustedHostPath } = require('../.claude/routing/formal/effects.cjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'evidence-link-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const link = path.join(root, 'link'); fs.symlinkSync('/etc/passwd', link);
  assert.equal(trustedHostPath(link), false);
});
