'use strict';
// Isolated harness: host authority and policy are simulated; state and budget use real disk locks.
const path = require('node:path');
const delivery = require('../../.claude/routing/delivery.cjs');
const state = require('../../.claude/routing/state.cjs');
const B = require('../../.claude/routing/formal/budget.cjs');
const admissions = require('../../.claude/routing/formal/admission.cjs');
const dispatch = require('../../.claude/routing/formal/dispatch-state.cjs');
const { digestOf } = require('../../.claude/routing/formal/config.cjs');
const root = process.argv[2], mode = process.argv[3], revision = Number(process.argv[4] || 1);
const reviewId = '00000000-0000-0000-0000-000000000001', hash = 'a'.repeat(64);
const event = { session_id: 'session', tool_use_id: 'req', tool_input: { subagent_type: 'x', prompt: 'host' } };
const request = { id: reviewId, session: 'session', requestId: 'req', requestDigest: digestOf({ id: reviewId, session: 'session', profile: 'x', prompt: 'host' }) };
const identity = { session: request.session, requestId: request.requestId, requestDigest: request.requestDigest };
const cert = { schemaVersion: 1, runId: 'run', stageId: 's', session: 'session', requestId: 'req', reviewId,
  solutionDigest: hash, baselineDigest: hash, policyDigest: hash, inputDigest: hash, receiptsDigest: hash };
admissions.readAuthority = () => ({ host: { root, identity } });
admissions.revalidateProtectedReference = () => ({ host: { root, identity } });
B.configOf = () => ({ mode: 'enforce', budgetMode: 'reserve', budgetLimitTokens: 100, budgetSlots: 1, lockWaitMs: 10000 });
if (mode === 'after-grant') dispatch.bind = () => process.exit(72);
try {
  const grant = delivery.publishBudgetedCertifiedGrant(state.stateDir(root), request, { root, event }, cert,
    () => { if (mode === 'after-reservation') process.exit(71); return []; }, () => {},
    { runId: 'run', taskId: 's', revision, solutionDigest: hash });
  console.log(JSON.stringify({ result: 'ok', generation: grant.generation }));
} catch (error) { console.log(JSON.stringify({ result: 'denied', code: error.code || 'ERROR' })); }
