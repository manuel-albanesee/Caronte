'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { validateAdmission, parseAdmission, matchesAdmission } = require('../.claude/routing/formal/admission.cjs');
const h = 'a'.repeat(64);
const certificate = { schemaVersion: 1, runId: 'run', stageId: 's', session: 'session', requestId: 'req', reviewId: 'review', solutionDigest: h, baselineDigest: h, policyDigest: h, inputDigest: h, receiptsDigest: h };
test('certificato canonico esige campi esatti e identifica ogni input', () => {
  assert.equal(validateAdmission(certificate).ok, true);
  for (const key of Object.keys(certificate)) {
    const altered = { ...certificate, [key]: key === 'schemaVersion' ? 2 : key.endsWith('Digest') ? 'b'.repeat(64) : 'other' };
    assert.equal(matchesAdmission(altered, certificate), false, key);
  }
  assert.equal(validateAdmission({ ...certificate, extra: true }).ok, false);
  assert.equal(parseAdmission('{"schemaVersion":1,"schemaVersion":1}').code, 'FV_CONFIG_DUPLICATE');
});
test('una copia locale non è autorità e un host non protetto nega', () => {
  const { readAuthority } = require('../.claude/routing/formal/admission.cjs');
  assert.throws(() => readAuthority(certificate), { code: 'FV_ADMISSION_UNTRUSTED' });
});
test('la registrazione e il grant certificato negano su host non affidabile', () => {
  const { registerAuthority } = require('../.claude/routing/formal/admission.cjs');
  assert.throws(() => registerAuthority(certificate), { code: 'FV_ADMISSION_UNTRUSTED' });
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const state = require('../.claude/routing/state.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'admission-state-'));
  try {
    const id = '00000000-0000-0000-0000-000000000001';
    const admission = { ...certificate, reviewId: id };
    assert.throws(() => state.authorize(dir, { id, session: admission.session, requestId: admission.requestId, requestDigest: h, admission }, () => []), { code: 'FV_ADMISSION_UNTRUSTED' });
    assert.equal(state.readGrant(dir), null);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
