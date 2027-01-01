'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { validateAdmission, parseAdmission, matchesAdmission } = require('../.claude/routing/formal/admission.cjs');
const h = 'a'.repeat(64);
const certificate = { schemaVersion: 1, runId: 'run', stageId: 's', session: 'session', requestId: 'req', reviewId: 'review', solutionDigest: h, baselineDigest: h, policyDigest: h, inputDigest: h, receiptsDigest: h };
test('certificato canonico esige campi esatti e identifica ogni input', () => {
  assert.equal(validateAdmission(certificate).ok, true);
  for (const key of Object.keys(certificate)) {
    let value = 'other';
    if (key === 'schemaVersion') value = 2;
    else if (key.endsWith('Digest')) value = 'b'.repeat(64);
    const altered = { ...certificate, [key]: value };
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

test('parser nega campi mancanti, identificatori invalidi e limiti', () => {
  for (const key of Object.keys(certificate)) {
    const missing = { ...certificate }; delete missing[key];
    assert.equal(parseAdmission(JSON.stringify(missing)).ok, false, key);
  }
  for (const key of ['runId', 'stageId', 'session', 'requestId', 'reviewId']) {
    for (const value of ['', 'a'.repeat(129), 'a/b', 'a b', 'é']) {
      assert.equal(parseAdmission(JSON.stringify({ ...certificate, [key]: value })).ok, false, `${key}: ${value}`);
    }
    assert.equal(parseAdmission(JSON.stringify({ ...certificate, [key]: 'a'.repeat(128) })).ok, true, key);
  }
  for (const key of ['solutionDigest', 'baselineDigest', 'policyDigest', 'inputDigest', 'receiptsDigest']) {
    for (const value of ['A'.repeat(64), 'a'.repeat(63), 'g'.repeat(64)]) {
      assert.equal(parseAdmission(JSON.stringify({ ...certificate, [key]: value })).ok, false, key);
    }
  }
  assert.equal(parseAdmission(' '.repeat(8193)).code, 'FV_CONFIG_LIMIT');
  assert.equal(parseAdmission('{"schemaVersion":1,"schema\\u0056ersion":1}').code, 'FV_CONFIG_DUPLICATE');
});

test('una copia invariata non apre un grant su un altro run o per richiesta diversa', t => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const state = require('../.claude/routing/state.cjs');
  const admissions = require('../.claude/routing/formal/admission.cjs');
  const { digestOf } = require('../.claude/routing/formal/config.cjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'admission-copy-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const init = require('node:child_process').spawnSync('git', ['init', '-q'], { cwd: root });
  assert.equal(init.status, 0);
  const dir = state.stateDir(root);
  t.mock.method(admissions, 'readAuthority', () => ({ host: { root } }));
  const id = '00000000-0000-0000-0000-000000000001';
  const event = { session_id: 'session', tool_use_id: 'req', tool_input: { subagent_type: 'x', prompt: 'host' } };
  const request = { id, session: 'session', requestId: 'req', requestDigest: digestOf({ id, session: 'session', profile: 'x', prompt: 'host' }), admission: { ...certificate, reviewId: id }, admissionContext: { event } };
  assert.throws(() => state.authorize(dir, request, () => [], () => {}, { runId: 'another-run', taskId: 'a', revision: 0, solutionDigest: h }), { code: 'FV_ADMISSION_MISMATCH' });
  assert.throws(() => state.authorize(dir, { ...request, requestDigest: 'b'.repeat(64) }, () => [], () => {}, { runId: 'run', taskId: 'a', revision: 0, solutionDigest: h }), { code: 'FV_ADMISSION_MISMATCH' });
  assert.equal(state.readGrant(dir), null);
});

test('pubblicazione v3 e binding con autorità host simulata', t => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const state = require('../.claude/routing/state.cjs'), delivery = require('../.claude/routing/delivery.cjs');
  const admissions = require('../.claude/routing/formal/admission.cjs');
  const { digestOf } = require('../.claude/routing/formal/config.cjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'admission-publish-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  assert.equal(require('node:child_process').spawnSync('git', ['init', '-q'], { cwd: root }).status, 0);
  const dir = state.stateDir(root), id = '00000000-0000-0000-0000-000000000001';
  const event = { session_id: 'session', tool_use_id: 'req', tool_input: { subagent_type: 'x', prompt: 'host' } };
  const request = { id, session: event.session_id, requestId: event.tool_use_id, requestDigest: digestOf({ id, session: 'session', profile: 'x', prompt: 'host' }) };
  const cert = { ...certificate, reviewId: id }, context = { root, event }, binding = { runId: 'run', taskId: 's', revision: 1, solutionDigest: h };
  const publish = () => delivery.publishCertifiedGrant(dir, request, context, cert, () => [], () => {}, binding);
  assert.throws(publish, { code: 'FV_ADMISSION_UNTRUSTED' });
  assert.equal(state.readGrant(dir), null);
  t.mock.method(admissions, 'readAuthority', () => ({ host: { root } }));
  t.mock.method(admissions, 'revalidateProtectedReference', () => ({ host: { root, identity: { requestDigest: request.requestDigest } } }));
  assert.throws(() => delivery.publishCertifiedGrant(dir, request, context, cert, () => { throw Error('premessa mutata'); }, () => {}, binding), /premessa mutata/);
  assert.equal(state.readGrant(dir), null);
  const grant = publish();
  assert.equal(grant.schemaVersion, 3);
  assert.deepEqual(grant.admission, cert);
  assert.deepEqual(state.readGrant(dir).admission, cert);
  const dispatch = require('../.claude/routing/formal/dispatch-state.cjs').read(dir, grant.generation);
  assert.equal(dispatch.runId, cert.runId);
  assert.equal(dispatch.solutionDigest, cert.solutionDigest);
  assert.throws(() => delivery.publishCertifiedGrant(dir, { ...request, requestDigest: 'b'.repeat(64) }, context, cert, () => [], () => {}, binding), { code: 'FV_CONFLICT' });
  assert.deepEqual(state.readGrant(dir).admission, cert);
  state.release(dir, id);
});

test('il controllo host fallisce chiuso senza registro protetto', t => {
  const delivery = require('../.claude/routing/delivery.cjs');
  const admissions = require('../.claude/routing/formal/admission.cjs');
  t.mock.method(delivery, 'buildHostAdmission', () => certificate);
  // Il controllo di registrazione reale è coperto dalla prova a UID separati.
  // La funzione chiusa non espone un'opzione per aggirare la rilettura.
  assert.throws(() => admissions.requireGrantReady({ root: '/nonexistent' }), { code: 'FV_ADMISSION_BROKER_UNAVAILABLE' });
});
