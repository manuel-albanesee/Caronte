'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, repo, put, delivery } = require('./helpers/light-lab.cjs');
const { loadRun, filePath } = require('../.claude/routing/icm.cjs');
const { gateCheck } = require('../.claude/routing/formal/planner.cjs');
const { FIELDS } = require('../.claude/routing/formal/config.cjs');
const { protectedHost } = require('./helpers/protected-host.cjs');
const rules = require('../.claude/routing/policy.cjs');
const A = 'implementazione-sonnet', B = 'implementazione-haiku';
const fake = { file: '/finto/z3', version: '0', sha256: 'f'.repeat(64) };
const config = Object.fromEntries(Object.entries(FIELDS).map(([name, field]) => [name, field.fallback]));
function fixture() {
  const r = repo();
  put(r.root, '.claude/routing/policy.json', fs.readFileSync(path.join(ROOT, '.claude/routing/policy.json'), 'utf8'));
  put(r.root, 'contract.md', 'contratto\n'); put(r.root, 'input.md', 'input\n');
  const stage = { id: 'a', contract: 'contract.md', inputs: ['input.md'], outputs: ['src/a.js'], dependsOn: [], class: 'sviluppo', verify: { command: 'node', args: ['--test', 'tests/a.test.cjs'] } };
  put(r.root, '.icm/baseline/run.json', JSON.stringify({ version: 1, runId: 'baseline', formalPlan: 'plan.json', stages: [stage] }));
  put(r.root, 'plan.json', JSON.stringify({ schemaVersion: 1, planId: 'p', tasks: [{ taskId: 'uno', stage: 'a', dependsOn: [], duration: 1, worktreeId: 'main', access: 'write', allowedProfiles: [A, B] }] }));
  return { ...r, stage, run: loadRun(r.root, '.icm/baseline/run.json') };
}
function solver(profileIndex) { return () => ({ status: 0, signal: null, stdout: `sat\n((s0 0) (p0 ${profileIndex}))\n` }); }
function gate(r, profileIndex) { return gateCheck(r.run, 'a', { filePath, passed: () => true, policy: { effective: { ...config, mode: 'enforce' } }, z3: fake, spawn: solver(profileIndex) }); }
function stored(r) { return JSON.parse(fs.readFileSync(path.join(r.run.stateDir, 'plan-result.json'), 'utf8')); }

test('la scelta SAT A non impedisce la richiesta B ammessa dalla policy', t => {
  protectedHost(t);
  const r = fixture();
  const spec = { profile: B, files: ['src/a.js'], tests: [{ runner: 'node', file: 'tests/a.test.cjs', because: 'test della modifica' }] };
  const plan = delivery.loadPlan(r.root, delivery.plan(r.root, spec).id);
  assert.equal(gate(r, 0).code, 'FV_PLAN_SAT');
  assert.equal(stored(r).witness.uno.profile, A);
  const event = { session_id: 's1', tool_use_id: 'u1', tool_input: { subagent_type: B, model: 'haiku', prompt: 'fixture' } };
  const meta = { ICM_RUN: '.icm/baseline/run.json', ICM_STAGE: 'a' }, constraints = { ROUTING: 'sviluppo', CAPABILITY: 'write', REVIEW_ID: plan.id };
  const admission = rules.checkRouting(rules.load(ROOT, {}), r.root, event, { constraints, meta, stage: r.stage, run: r.run, plan, objective: 'Correggi src/a.js', activeRuns: [], fsrAgents: [] }, { UB_TOOLS_DIR: r.tools });
  delivery.authorize(r.root, plan.id, event, admission);
  assert.equal(JSON.parse(fs.readFileSync(path.join(r.root, '.git/claude-routing-work/active.json'), 'utf8')).id, plan.id);
});

test('una fase senza profilo produce orchestratore mentre FSR ammette uno specialista', () => {
  const r = fixture();
  put(r.root, '.icm/baseline/run.json', JSON.stringify({ version: 1, runId: 'baseline2', stages: [r.stage] }));
  r.run = loadRun(r.root, '.icm/baseline/run.json');
  assert.equal(gate(r, 0).code, 'FV_PLAN_SAT');
  assert.equal(stored(r).witness.a.profile, 'orchestratore');
  fs.cpSync(path.join(ROOT, '.claude/agents'), path.join(r.root, '.claude/agents'), { recursive: true });
  const event = { tool_input: { subagent_type: B, model: 'haiku', prompt: 'fixture' } };
  const result = rules.checkRouting(rules.load(ROOT, {}), r.root, event, { constraints: { ROUTING: 'sviluppo' }, meta: {}, stage: r.stage, run: r.run, plan: null, objective: 'Correggi src/a.js', activeRuns: [], fsrAgents: [B] }, {});
  assert.equal(result, undefined);
});

test('gate consecutivi accettano testimoni validi diversi e aggiornano il risultato', () => {
  const r = fixture();
  assert.equal(gate(r, 0).code, 'FV_PLAN_SAT');
  assert.equal(stored(r).witness.uno.profile, A);
  assert.equal(gate(r, 1).code, 'FV_PLAN_SAT');
  assert.equal(stored(r).witness.uno.profile, B);
});
