'use strict';
// Tutti gli UID e le assegnazioni di questo test sono simulati: il risultato
// è soltanto una classificazione, non un'autorizzazione di hook o filesystem.
const test = require('node:test'), assert = require('node:assert/strict');
const { inspectIntent } = require('../.claude/routing/formal/worker-mediation-contract.cjs');
const { digestOf } = require('../.claude/routing/formal/config.cjs');
const hash = 'a'.repeat(64), grantId = '11111111-1111-4111-8111-111111111111';
const admission = { schemaVersion: 1, runId: 'run', stageId: 's', session: 'session', requestId: 'request', reviewId: grantId,
  solutionDigest: hash, baselineDigest: hash, policyDigest: hash, inputDigest: hash, receiptsDigest: hash };
const grant = { schemaVersion: 3, id: grantId, session: 'session', generation: '7', revision: 3, phase: 'BOUND', agent: 'worker', requestId: 'request', requestDigest: hash, admission };
const assignment = { workerUid: 1002, orchestratorUid: 1001, grantId, generation: '7', agent: 'worker', admissionDigest: digestOf(admission), files: ['src/a.js'] };
const begin = { action: 'begin', grantId, generation: '7', revision: 3, operationId: 'op', tool: 'Edit', path: 'src/a.js' };
const check = (uid = 1002, assignments = [assignment], current = grant, request = begin) => inspectIntent(uid, assignments, current, request);
test('la classificazione ammette solo un candidato delimitato, senza concedere un hook', () => {
  assert.deepEqual(check(), { ok: true, code: 'FV_MEDIATION_CANDIDATE' });
  const active = { ...grant, inFlight: { op: { tool: 'Edit', kind: 'edit', at: '2026-01-01T00:00:00Z' } } };
  assert.deepEqual(check(1002, [assignment], active, { action: 'complete', grantId, generation: '7', revision: 3, operationId: 'op' }), { ok: true, code: 'FV_MEDIATION_CANDIDATE' });
  assert.equal(check(1002, [assignment], active, begin).code, 'FV_MEDIATION_REPLAY');
});
test('identità del peer e mapping univoco sono precondizioni', () => {
  for (const uid of [0, -1, 1001, 1003, '1002']) assert.equal(check(uid).ok, false);
  assert.equal(check(1002, [assignment, { ...assignment, grantId: '22222222-2222-4222-8222-222222222222' }]).code, 'FV_MEDIATION_AMBIGUOUS');
  assert.equal(check(1002, [assignment, { ...assignment, workerUid: 1003 }]).code, 'FV_MEDIATION_AMBIGUOUS');
  assert.equal(check(1002, [{ ...assignment, workerUid: 1001 }]).code, 'FV_MEDIATION_PRINCIPAL');
  assert.equal(check(1002, [{ ...assignment, trusted: true }]).code, 'FV_MEDIATION_PRINCIPAL');
});
test('grant, generazione, revisione, ambito e operazione devono coincidere', () => {
  for (const changed of [{ ...grant, generation: '8' }, { ...grant, revision: 4 }, { ...grant, phase: 'DRAINING' }, { ...grant, agent: 'other' }, { ...grant, schemaVersion: 2 }]) assert.equal(check(1002, [assignment], changed).ok, false);
  for (const changed of [{ ...begin, generation: '8' }, { ...begin, revision: 4 }, { ...begin, grantId: 'other' }, { ...begin, agent_id: 'worker' }, { ...begin, tool: 'Bash' }, { ...begin, path: '../src/a.js' }, { ...begin, path: 'src/b.js' }, { ...begin, path: '.git/config' }]) assert.equal(check(1002, [assignment], grant, changed).ok, false);
  assert.equal(check(1002, [assignment], grant, { action: 'complete', grantId, generation: '7', revision: 3, operationId: 'unknown' }).code, 'FV_MEDIATION_OPERATION');
});
