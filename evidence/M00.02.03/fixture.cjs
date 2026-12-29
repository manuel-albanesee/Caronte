'use strict';
// Baseline osservabile, senza invocare un provider esterno.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, repo, put, delivery } = require('./helpers/light-lab.cjs');
const { stageContext } = require('../.claude/hooks/validate-agent-brief.cjs');
const policyRules = require('../.claude/routing/policy.cjs');

test('due profili distinti passano stage, routing e authorize in fixture indipendenti', () => {
  for (const profile of ['implementazione-sonnet', 'implementazione-haiku']) {
    const r = repo();
    const spec = { profile, files: ['src/a.js'], tests: [{ runner: 'node', file: 'tests/a.test.cjs', because: 'test della modifica' }] };
    const plan = delivery.loadPlan(r.root, delivery.plan(r.root, spec).id);
    put(r.root, 'contract.md', 'contratto\n');
    put(r.root, 'input.md', 'input\n');
    put(r.root, '.icm/baseline/run.json', JSON.stringify({ version: 1, runId: 'baseline', stages: [{
      id: 'a', contract: 'contract.md', inputs: ['input.md'], outputs: ['src/a.js'], dependsOn: [], class: 'sviluppo',
      verify: { command: 'node', args: ['--test', 'tests/a.test.cjs'] },
    }] }));
    const meta = { ICM_RUN: '.icm/baseline/run.json', ICM_STAGE: 'a' };
    const event = { session_id: 'sessione', tool_use_id: 'richiesta', tool_input: { subagent_type: profile, model: profile.endsWith('haiku') ? 'haiku' : 'sonnet', prompt: 'fixture' } };
    const { stage, run } = stageContext(meta, profile, r.root);
    const constraints = { ROUTING: 'sviluppo', CAPABILITY: 'write', REVIEW_ID: plan.id };
    const admission = policyRules.checkRouting(policyRules.load(ROOT, {}), r.root, event, { constraints, meta, stage, run, plan, objective: 'Correggi src/a.js', activeRuns: [], fsrAgents: [] }, { UB_TOOLS_DIR: r.tools });
    assert.equal(typeof admission, 'function');
    delivery.authorize(r.root, plan.id, event, admission);
    const active = JSON.parse(fs.readFileSync(path.join(r.root, '.git/claude-routing-work/active.json'), 'utf8'));
    assert.equal(active.id, plan.id);
  }
});

