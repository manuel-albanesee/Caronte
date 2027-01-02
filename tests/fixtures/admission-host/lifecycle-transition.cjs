'use strict';
// Executed only by the fixture endpoint as the unprivileged orchestrator.
const fs = require('node:fs');
const runtime = '/etc/caronte/formal/runtime';
const state = require(runtime + '/.claude/routing/state.cjs');
try {
  if (process.geteuid() !== 1001) throw Error('incorrect principal');
  const event = JSON.parse(fs.readFileSync(0, 'utf8'));
  const assignment = JSON.parse(fs.readFileSync('/work/host/assignments/uid-1000/assignment.json', 'utf8'));
  const reference = JSON.parse(fs.readFileSync('/work/host/lifecycle-reference.json', 'utf8'));
  const matches = event.registration === 'uid-1000' && assignment.workerUid === 1000 &&
    assignment.orchestratorUid === 1001 && event.grant === assignment.grantId &&
    event.generation === assignment.generation && event.revision === String(reference.revision) &&
    event.operation === reference.operation && event.tool === reference.tool && event.path === reference.path;
  if (!matches) throw Error('event differs from protected assignment');
  const expected = { grantId: assignment.grantId, generation: assignment.generation, revision: reference.revision,
    requestId: reference.requestId, decisionDigest: assignment.admissionDigest, agent: assignment.agent };
  const operation = event.phase === 'begin' ? { id: event.operation, tool: event.tool, kind: 'edit', path: event.path } : { id: event.operation };
  state.hostOperation(state.stateDir('/work/project'), expected, event.phase, operation);
  process.stdout.write(JSON.stringify({ ok: true }));
} catch (error) {
  process.stdout.write(JSON.stringify({ ok: false, code: error.code || 'DENIED' }));
}
