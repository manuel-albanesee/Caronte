'use strict';
// Baseline osservabile, senza invocare un provider esterno.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, repo, put, delivery } = require('./helpers/light-lab.cjs');
const { protectedHost } = require('./helpers/protected-host.cjs');
const { stageContext } = require('../.claude/hooks/validate-agent-brief.cjs');
const policyRules = require('../.claude/routing/policy.cjs');

test('due profili distinti passano stage, routing e authorize in fixture indipendenti', t => {
  protectedHost(t);
  for (const profile of ['implementazione-sonnet', 'implementazione-haiku']) {
    const r = repo();
    fs.cpSync(path.join(ROOT, '.claude/agents'), path.join(r.root, '.claude/agents'), { recursive: true });
    fs.mkdirSync(path.join(r.root, '.claude/routing'), { recursive: true });
    fs.copyFileSync(path.join(ROOT, '.claude/routing/policy.json'), path.join(r.root, '.claude/routing/policy.json'));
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

test('validate percorre fase, routing e autorizzazione senza sessione esterna', t => {
  protectedHost(t);
  const { validate } = require('../.claude/hooks/validate-agent-brief.cjs');
  const state = require('../.claude/routing/state.cjs');
  const { makeIndex } = require('./helpers/fsr-index.cjs');
  const os = require('node:os');
  const r = repo();
  fs.cpSync(path.join(ROOT, '.claude/agents'), path.join(r.root, '.claude/agents'), { recursive: true });
  fs.mkdirSync(path.join(r.root, '.claude/routing'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, '.claude/routing/policy.json'), path.join(r.root, '.claude/routing/policy.json'));
  const index = makeIndex(), config = fs.mkdtempSync(path.join(os.tmpdir(), 'baseline-config-'));
  const oldIndex = process.env.CARONTE_SKILL_INDEX, oldConfig = process.env.CLAUDE_CONFIG_DIR;
  process.env.CARONTE_SKILL_INDEX = index; process.env.CLAUDE_CONFIG_DIR = config;
  t.after(() => { fs.rmSync(index, { recursive: true, force: true }); fs.rmSync(config, { recursive: true, force: true });
    if (oldIndex === undefined) delete process.env.CARONTE_SKILL_INDEX; else process.env.CARONTE_SKILL_INDEX = oldIndex;
    if (oldConfig === undefined) delete process.env.CLAUDE_CONFIG_DIR; else process.env.CLAUDE_CONFIG_DIR = oldConfig; });
  const plan = delivery.plan(r.root, { profile: 'implementazione-sonnet', files: ['src/a.js'], tests: [{ runner: 'node', file: 'tests/a.test.cjs', because: 'test della modifica' }] });
  put(r.root, 'contract.md', 'contratto\n'); put(r.root, 'input.md', 'input\n');
  put(r.root, '.icm/baseline/run.json', JSON.stringify({ version: 1, runId: 'baseline', stages: [{ id: 'a', contract: 'contract.md', inputs: ['input.md'], outputs: ['src/a.js'], dependsOn: [], class: 'sviluppo', verify: { command: 'node', args: ['--test', 'tests/a.test.cjs'] } }] }));
  const order = [], route = policyRules.checkRouting, authorize = state.authorize;
  let changeOnce = true;
  const manifestPath = path.join(r.root, '.icm/baseline/run.json'), originalManifest = fs.readFileSync(manifestPath, 'utf8');
  t.mock.method(policyRules, 'checkRouting', (...args) => { assert.equal(args[3].stage.id, 'a'); assert.ok(args[3].run); order.push('stageContext', 'checkRouting'); const result = route(...args); if (changeOnce) { changeOnce = false; const changed = JSON.parse(originalManifest); changed.objective = 'premessa cambiata'; fs.writeFileSync(manifestPath, JSON.stringify(changed)); } return result; });
  let failOnce = true;
  t.mock.method(state, 'authorize', (...args) => { order.push('authorize'); if (failOnce) { failOnce = false; throw Error('errore dopo congelamento'); } return authorize(...args); });
  const prompt = `OBIETTIVO: Correggi src/a.js\nINPUT: file del progetto\nICM_RUN: .icm/baseline/run.json\nICM_STAGE: a\nECC_QUERY: zzqq wwvv\nECC_TOOLS: []\nRIUSO: nessuno: nessuna funzione esistente pertinente\nFATTI: difetto riproducibile\nVINCOLI: modifica ammessa\nCAPABILITY: write\nREVIEW_ID: ${plan.id}\nROUTING: sviluppo\nUSCITA: modifica richiesta\nVERIFICA: esegui il test indicato`;
  const event = { tool_name: 'Agent', session_id: 's1', tool_use_id: 'u1', tool_input: { subagent_type: 'implementazione-sonnet', model: 'sonnet', prompt } };
  assert.throws(() => validate(event, r.root, { UB_TOOLS_DIR: r.tools }), { code: 'FV_SCHEDULE_STALE' });
  fs.writeFileSync(manifestPath, originalManifest);
  assert.throws(() => validate(event, r.root, { UB_TOOLS_DIR: r.tools }), /errore dopo congelamento/);
  const activeFile = path.join(r.root, '.icm/baseline/.state-baseline/schedule-active.json');
  const frozen = JSON.parse(fs.readFileSync(activeFile, 'utf8'));
  assert.deepEqual(frozen.started, ['a']);
  assert.equal(fs.existsSync(path.join(r.root, '.git/claude-routing-work/active.json')), false);
  const changed = structuredClone(frozen.input); changed.revision++; changed.effectivePlan.tasks[0].duration++; changed.declaredPlan.tasks[0].duration++;
  assert.throws(() => require('../.claude/routing/formal/schedule.cjs').publishSchedule(path.dirname(activeFile), changed, frozen.solution.schedule.revision), { code: 'FV_SCHEDULE_STARTED' });
  validate(event, r.root, { UB_TOOLS_DIR: r.tools });
  assert.deepEqual(order, ['stageContext', 'checkRouting', 'stageContext', 'checkRouting', 'authorize', 'stageContext', 'checkRouting', 'authorize']);
  assert.ok(fs.existsSync(path.join(r.root, '.git/claude-routing-work/active.json')));
});
