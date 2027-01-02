'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, repo, put } = require('./helpers/light-lab.cjs');
const { loadRun, filePath } = require('../.claude/routing/icm.cjs');
const { gateCheck, assertTaskAccess } = require('../.claude/routing/formal/planner.cjs');
const { FIELDS } = require('../.claude/routing/formal/config.cjs');
const rules = require('../.claude/routing/policy.cjs');
const A = 'implementazione-sonnet', B = 'implementazione-haiku';
const config = Object.fromEntries(Object.entries(FIELDS).map(([name, field]) => [name, field.fallback]));
function fixture() {
  const r = repo();
  fs.cpSync(path.join(ROOT, '.claude/agents'), path.join(r.root, '.claude/agents'), { recursive: true });
  put(r.root, '.claude/routing/policy.json', fs.readFileSync(path.join(ROOT, '.claude/routing/policy.json'), 'utf8'));
  put(r.root, 'contract.md', 'contratto\n'); put(r.root, 'input.md', 'input\n');
  const stage = { id: 'a', contract: 'contract.md', inputs: ['input.md'], outputs: ['src/a.js'], dependsOn: [], class: 'sviluppo', verify: { command: 'node', args: ['--test', 'tests/a.test.cjs'] } };
  put(r.root, '.icm/baseline/run.json', JSON.stringify({ version: 1, runId: 'baseline', formalPlan: 'plan.json', stages: [stage] }));
  put(r.root, 'plan.json', JSON.stringify({ schemaVersion: 1, planId: 'p', tasks: [{ taskId: 'uno', stage: 'a', dependsOn: [], duration: 1, worktreeId: 'main', access: 'write', allowedProfiles: [A, B] }] }));
  return { ...r, stage, run: loadRun(r.root, '.icm/baseline/run.json') };
}
function gate(r) { return gateCheck(r.run, 'a', { filePath, passed: () => true, policy: { effective: { ...config, mode: 'enforce' } } }); }
function stored(r) { return JSON.parse(fs.readFileSync(path.join(r.run.stateDir, 'plan-result.json'), 'utf8')); }

test('appartenenza al piano e profilo pianificato sono controlli distinti', () => {
  const r = fixture();
  const profiles = rules.stageProfiles(r.root, rules.load(r.root, {}), r.stage, {});
  for (const profile of [A, B]) assert.ok(profiles.includes(profile));
  assert.equal(gate(r).code, 'FV_PLAN_SAT');
  assert.ok([A, B].includes(stored(r).witness.uno.profile));
  // Questo controllo verifica solo l'appartenenza al piano, non autorizza il dispatch.
  for (const profile of [A, B]) assert.doesNotThrow(() => assertTaskAccess(r.run, 'a', profile, true, filePath));
  const chosen = stored(r).witness.uno.profile;
  const other = chosen === A ? B : A;
  const solution = { schedule: { witness: stored(r).witness } };
  assert.doesNotThrow(() => assertTaskAccess(r.run, 'a', chosen, false, filePath, solution));
  assert.throws(() => assertTaskAccess(r.run, 'a', other, false, filePath, solution), { code: 'FV_PROFILE_DENIED' });
  assert.throws(() => assertTaskAccess(r.run, 'a', 'non-nel-piano', true, filePath), { code: 'FV_PROFILE_DENIED' });
});

test('una fase senza profilo usa il catalogo effettivo e FSR ammette uno specialista', () => {
  const r = fixture();
  put(r.root, '.icm/baseline/run.json', JSON.stringify({ version: 1, runId: 'baseline2', stages: [r.stage] }));
  r.run = loadRun(r.root, '.icm/baseline/run.json');
  const policy = rules.load(r.root, {});
  const profiles = rules.stageProfiles(r.root, policy, r.stage, {});
  assert.ok(profiles.includes(B));
  assert.equal(gate(r).code, 'FV_PLAN_SAT');
  assert.ok(profiles.includes(stored(r).witness.a.profile));
  const event = { tool_input: { subagent_type: B, model: 'haiku', prompt: 'fixture' } };
  const result = rules.checkRouting(policy, r.root, event, { constraints: { ROUTING: 'sviluppo' }, meta: {}, stage: r.stage, run: r.run, plan: null, objective: 'Correggi src/a.js', activeRuns: [], fsrAgents: [B] }, {});
  assert.equal(result, undefined);
});

test('gate consecutivi registrano testimoni validi del catalogo corrente', () => {
  const r = fixture();
  assert.equal(gate(r).code, 'FV_PLAN_SAT');
  const file = path.join(r.run.stateDir, 'plan-result.json');
  fs.writeFileSync(file, JSON.stringify({ ...stored(r), oldMarker: true }));
  assert.equal(gate(r).code, 'FV_PLAN_SAT');
  assert.ok([A, B].includes(stored(r).witness.uno.profile));
  assert.equal(stored(r).oldMarker, undefined);
});
