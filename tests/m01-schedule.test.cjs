'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeSchedule } = require('../.claude/routing/formal/schedule.cjs');
const plan = { schemaVersion: 1, planId: 'p', tasks: [{ taskId: 'a', dependsOn: [], duration: 1, worktreeId: 'main', access: 'write', allowedProfiles: ['x', 'y'] }] };
const input = () => ({ runId: 'r', revision: 1, declaredPlan: structuredClone(plan), effectivePlan: structuredClone(plan), manifest: { stages: ['a'] }, policy: { mode: 'enforce', v: 1 }, hostConstraints: { costs: { x: 1, y: 2 }, budget: 2 }, witness: { a: { start: 0, profile: 'x' } }, solverId: 'z3-test', checkerVersion: '1', maxTasks: 10 });
test('la soluzione ricontrolla il testimone e si separa dai dati mutabili', () => {
  const i = input(), result = makeSchedule(i); i.witness.a.start = 7; i.effectivePlan.tasks[0].duration = 9;
  assert.equal(result.schedule.witness.a.start, 0);
  assert.throws(() => makeSchedule(i), /Testimone non valido/);
  const missing = input(); missing.witness = {}; assert.throws(() => makeSchedule(missing), /incompleto/);
});
test('identità canonica sensibile a revisione, profilo, costo e durata', () => {
  const i = input(), original = makeSchedule(i).digest;
  assert.equal(makeSchedule({ ...i, policy: { v: 1, mode: 'enforce' } }).digest, original);
  for (const mutate of [x => x.revision++, x => { x.witness.a.profile = 'y'; }, x => { x.hostConstraints.costs.x++; }, x => { x.effectivePlan.tasks[0].duration++; }]) {
    const altered = input(); mutate(altered); assert.notEqual(makeSchedule(altered).digest, original);
  }
});

test('intersezione dei profili non inventa scelte e segnala la fase', () => {
  const { constrainProfiles } = require('../.claude/routing/formal/plan.cjs');
  const p = structuredClone(plan); p.tasks[0].stage = 'build';
  assert.deepEqual(constrainProfiles(p, { stages: [{ id: 'build', profile: 'x' }] }, ['x', 'y']).plan.tasks[0].allowedProfiles, ['x']);
  assert.deepEqual(constrainProfiles(p, { stages: [{ id: 'build', profile: 'x' }] }, ['y']), { ok: false, code: 'FV_PROFILE_EMPTY', stageId: 'build', taskId: 'a' });
});
test('pubblicazione verifica il vincitore e conserva la revisione sotto lock', () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const { publishSchedule } = require('../.claude/routing/formal/schedule.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'schedule-'));
  try {
    const first = input(); first.revision = 0;
    const winner = publishSchedule(dir, first, -1);
    const stale = input(); stale.revision = 42;
    assert.throws(() => publishSchedule(dir, stale, 0), { code: 'FV_SCHEDULE_REVISION' });
    const second = input(); second.revision = 1; second.witness.a.profile = 'y';
    assert.deepEqual(publishSchedule(dir, second, 0), winner);
    require('../.claude/routing/formal/schedule.cjs').markStarted(dir, winner.digest, 'a');
    second.effectivePlan.tasks[0].duration = 2;
    assert.throws(() => publishSchedule(dir, second, 0), { code: 'FV_SCHEDULE_STARTED' });
    fs.writeFileSync(path.join(dir, 'schedule-active.json'), '{}');
    assert.throws(() => publishSchedule(dir, first, 0), /non valida/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('processi concorrenti convergono sul primo testimone pubblicato', async () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const { spawn } = require('node:child_process');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'schedule-race-'));
  const script = `const {publishSchedule}=require(process.argv[1]); const i=JSON.parse(process.argv[3]); process.stdout.write('ready\\n'); process.stdin.once('data',()=>console.log(JSON.stringify(publishSchedule(process.argv[2],i,-1,{timeoutMs:5000}))))`;
  const modulePath = require.resolve('../.claude/routing/formal/schedule.cjs');
  const run = value => {
    const child = spawn(process.execPath, ['-e', script, modulePath, dir, JSON.stringify(value)]);
    let out = '', err = '', readyResolve;
    const ready = new Promise(resolve => { readyResolve = resolve; });
    const result = new Promise((resolve, reject) => {
      child.stdout.on('data', x => { out += x; if (out.includes('ready\n')) readyResolve(); });
      child.stderr.on('data', x => err += x);
      child.on('error', reject); child.on('close', code => code ? reject(Error(err)) : resolve(JSON.parse(out.slice(out.indexOf('\n') + 1))));
    });
    return { child, ready, result };
  };
  try {
    const a = input(), b = input(); a.revision = b.revision = 0; b.witness.a.profile = 'y';
    const one = run(a), two = run(b);
    await Promise.all([one.ready, two.ready]);
    one.child.stdin.end('go'); two.child.stdin.end('go');
    const [left, right] = await Promise.all([one.result, two.result]);
    assert.deepEqual(left, right);
    assert.ok(['x', 'y'].includes(left.schedule.witness.a.profile));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('la ripianificazione congela accesso, worktree, fase e risorsa', () => {
  const { replan } = require('../.claude/routing/formal/planner.cjs');
  const old = replan(null, plan, 2).record;
  for (const [field, value] of [['access', 'read'], ['worktreeId', 'altro'], ['stage', 's'], ['reservation', 'risorsa']]) {
    const next = structuredClone(plan); next.tasks[0][field] = value;
    assert.deepEqual(replan(old, next, 2).problem, { code: 'FV_PLAN_FROZEN', field });
  }
});

test('una richiesta di scrittura non modifica il permesso read del task', () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const { assertWriteAccess } = require('../.claude/routing/formal/planner.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'schedule-access-'));
  try {
    const p = structuredClone(plan); p.tasks[0].stage = 'build'; p.tasks[0].access = 'read';
    const run = { root: dir, data: { formalPlan: 'plan.json', stages: [{ id: 'build', dependsOn: [] }] } };
    fs.writeFileSync(path.join(dir, 'plan.json'), JSON.stringify(p));
    const filePath = (root, name) => path.join(root, name);
    assert.throws(() => assertWriteAccess(run, 'build', filePath), { code: 'FV_PLAN_READ_ONLY' });
    p.tasks[0].access = 'write'; fs.writeFileSync(path.join(dir, 'plan.json'), JSON.stringify(p));
    assert.doesNotThrow(() => assertWriteAccess(run, 'build', filePath));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('rifiuta piano dichiarato e vincoli host invalidi', () => {
  for (const mutate of [x => x.declaredPlan.tasks[0].duration = 0, x => x.hostConstraints.costs.x = -1, x => x.hostConstraints.budget = -1, x => x.maxTasks = undefined, x => x.witness.a.extra = true]) {
    const value = input(); mutate(value); assert.throws(() => makeSchedule(value));
  }
});
test('copie indipendenti e digest separati', () => {
  const value = input(), result = makeSchedule(value), original = result.digest;
  value.witness.a.profile = 'y'; assert.equal(result.schedule.witness.a.profile, 'x');
  for (const mutate of [x => x.declaredPlan.planId = 'q', x => x.manifest.stages = ['b'], x => x.policy.mode = 'off']) {
    const changed = input(); mutate(changed); assert.notEqual(makeSchedule(changed).digest, original);
  }
});

test('una soluzione di un altro run non viene riutilizzata', () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const { publishSchedule } = require('../.claude/routing/formal/schedule.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'schedule-run-'));
  try {
    const first = input(); first.revision = 0;
    publishSchedule(dir, first, -1);
    const other = input(); other.revision = 1; other.runId = 'other';
    assert.throws(() => publishSchedule(dir, other, 0), { code: 'FV_SCHEDULE_RUN' });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
