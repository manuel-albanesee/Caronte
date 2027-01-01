'use strict';
// Proiezione limitata delle transizioni OPEN, BOUND e DRAINING di Lifecycle.tla.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const state = require('../.claude/routing/state.cjs');
// Pseudonimi locali alla traccia: nessuna identità reale viene registrata.
function normalizer() {
  const ids = new Map();
  return ({ phase, generation, revision }) => {
    if (!ids.has(generation)) ids.set(generation, `g${ids.size + 1}`);
    return { phase, generation: ids.get(generation), revision };
  };
}
function checkTrace(events) {
  let phase = 'IDLE', generation = null, revision = 0;
  for (const [index, e] of events.entries()) {
    const expected = { IDLE: 'OPEN', OPEN: 'BOUND', BOUND: 'DRAINING' }[phase] ?? null;
    if (e.phase !== expected || (generation !== null && e.generation !== generation) || e.revision !== revision + 1)
      return { ok: false, index };
    phase = e.phase; generation = e.generation; revision = e.revision;
  }
  return { ok: true };
}
test('traccia runtime sotto lock rispetta ogni prefisso e rileva una mutazione', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm07-trace-'));
  try {
    const request = { id: '11111111-1111-4111-8111-111111111111', session: 's', requestId: 'r', requestDigest: 'a'.repeat(64) };
    const trace = [], normalize = normalizer(), capture = () => { trace.push(normalize(state.readGrant(dir))); assert.deepEqual(checkTrace(trace), { ok: true }); };
    const grant = state.authorize(dir, request, () => []); capture();
    const bound = state.bind(dir, grant, 'worker'); capture();
    state.revoke(dir); capture();
    assert.throws(() => state.bind(dir, bound, 'worker'), { code: 'FV_STALE' });
    const mutant = structuredClone(trace); mutant[1].revision++;
    assert.deepEqual(checkTrace(mutant), { ok: false, index: 1 });
    const afterRevoke = [...trace, { phase: 'BOUND', generation: 'g1', revision: 4 }];
    assert.deepEqual(checkTrace(afterRevoke), { ok: false, index: 3 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('pseudonimi stabili e distinti nel singolo test', () => {
  const normalize = normalizer();
  const event = generation => normalize({ phase: 'OPEN', generation, revision: 1 }).generation;
  assert.deepEqual([event('private-a'), event('private-b'), event('private-a')], ['g1', 'g2', 'g1']);
});

test('ScheduleLifecycle: prefissi e controesempio SafeRevision del mutante', () => {
  const { check } = require('./helpers/schedule-trace.cjs');
  const domain = { requests: ['q1'], revisions: [1, 2], profiles: ['p1', 'p2'] };
  const events = [{ action: 'Publish', revision: 1, profile: 'p1' }, { action: 'Publish', revision: 2, profile: 'p2' },
    { action: 'Admit', request: 'q1', revision: 2, profile: 'p2' }, { action: 'Begin', request: 'q1' },
    { action: 'Revoke' }, { action: 'Stop' }, { action: 'Release' }];
  for (let n = 0; n <= events.length; n++) assert.equal(check(events.slice(0, n), domain).ok, true);
  const mutated = structuredClone(events); mutated[2].revision = 1;
  assert.deepEqual(check(mutated, domain), { ok: false, index: 2 });
  const after = structuredClone(events); after.splice(5, 0, { action: 'Begin', request: 'q1' });
  assert.deepEqual(check(after, domain), { ok: false, index: 5 });
});

test('F02: due revisioni reali, avvio con digest superato negato', () => {
  const { publishSchedule, markStarted } = require('../.claude/routing/formal/schedule.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'schedule-prefix-'));
  const plan = { schemaVersion: 1, planId: 'p', tasks: [{ taskId: 'a', dependsOn: [], duration: 1, worktreeId: 'main', access: 'write', allowedProfiles: ['x'] }] };
  const input = revision => ({ runId: 'r', revision, declaredPlan: structuredClone(plan), effectivePlan: structuredClone(plan), manifest: { revision }, policy: {}, hostConstraints: { costs: { x: 1 } }, witness: { a: { start: 0, profile: 'x' } }, solverId: 'fixture', checkerVersion: '1', maxTasks: 10 });
  try {
    const first = publishSchedule(dir, input(0), -1, { maxReplans: 2 });
    const second = publishSchedule(dir, input(1), 0, { maxReplans: 2 });
    assert.notEqual(first.digest, second.digest);
    assert.throws(() => markStarted(dir, first.digest, 'a'), { code: 'FV_SCHEDULE_INVALID' });
    const active = JSON.parse(fs.readFileSync(path.join(dir, 'schedule-active.json'), 'utf8'));
    assert.deepEqual(active.started, []);
    assert.equal(active.solution.digest, second.digest);
    const { check } = require('./helpers/schedule-trace.cjs');
    const events = [first, second].map(solution => ({ action: 'Publish', revision: solution.schedule.revision + 1, profile: 'p1' }));
    assert.equal(check(events, { requests: ['q1'], revisions: [1, 2], profiles: ['p1'] }).ok, true);
    assert.deepEqual(check([...events, { action: 'Admit', request: 'q1', revision: 1, profile: 'p1' }], { requests: ['q1'], revisions: [1, 2], profiles: ['p1'] }), { ok: false, index: 2 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('F02: replay integrato con broker host e revisione superata', { skip: 'broker host integrato non disponibile; nessuna attestazione di ammissione runtime' }, () => {});

test('Lifecycle: policy reale, revoca e stato persistente dopo riavvio del processo', t => {
  const { spawnSync } = require('node:child_process');
  const { loadPolicy, installPolicy } = require('../.claude/routing/formal/config.cjs');
  const { locateZ3 } = require('../.claude/routing/formal/z3.cjs');
  const { assertEffect } = require('../.claude/routing/formal/effects.cjs');
  const { check } = require('./helpers/lifecycle-trace.cjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'm0704-policy-'));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const project=path.join(root,'project'), dir=path.join(root,'state'), host=path.join(root,'policy.json');
  fs.mkdirSync(project); fs.writeFileSync(host,JSON.stringify(installPolicy()));
  const z3=locateZ3(); assert.ok(z3.file,JSON.stringify(z3));
  const policy=()=>loadPolicy({root:project,hostPath:host});
  const verify=()=>assertEffect(policy(),z3,'Write');
  const req={id:'11111111-1111-4111-8111-111111111111',session:'s',requestId:'r',requestDigest:'a'.repeat(64)};
  const trace=[], aliases=new Map();
  const observation = grant => {
    if (!aliases.has(grant.generation)) aliases.set(grant.generation,'g'+(aliases.size+1));
    return {phase:grant.phase,generation:aliases.get(grant.generation),owner:grant.agent ? 'a1' : null,pending:state.pendingOf(grant).length>0};
  };
  const append = (action,extra={}) => {
    trace.push({action,...extra,observed:observation(state.readGrant(dir))});
    assert.equal(check(trace).ok,true,JSON.stringify(trace));
  };
  const first=state.authorize(dir,req,()=>[],verify); append('Start',{generation:'g1'});
  state.begin(dir,first,'worker',{id:'op',tool:'Write',kind:'edit'},verify); append('Admit',{generation:'g1',owner:'a1'});
  fs.writeFileSync(host,'{invalid'); assert.equal(policy().canWrite,false); append('PolicyChange');
  const bound=state.readGrant(dir);
  assert.throws(()=>state.begin(dir,bound,'worker',{id:'second',tool:'Write',kind:'edit'},verify),{code:'FV_WRITE_POLICY'});
  append('Revoke'); assert.deepEqual(state.pendingOf(state.readGrant(dir)),['op']);
  const script="const s=require(process.argv[1]); console.log(JSON.stringify(s.readGrant(process.argv[2])));";
  const child=spawnSync(process.execPath,['-e',script,require.resolve('../.claude/routing/state.cjs'),dir],{encoding:'utf8'});
  assert.equal(child.status,0,child.stderr); const restarted=JSON.parse(child.stdout);
  assert.deepEqual(observation(restarted),observation(state.readGrant(dir))); append('Restart');
  assert.throws(()=>state.bind(dir,restarted,'worker'),{code:'FV_STALE'});
  assert.equal(state.complete(dir,{agent:'worker',toolUseId:'op'}),true); append('Complete',{owner:'a1'});
  const altered=structuredClone(trace); altered[3].observed.phase='BOUND';
  assert.deepEqual(check(altered),{ok:false,index:3});
  assert.deepEqual(check([...trace,{action:'Admit',generation:'g1',owner:'a1'}]),{ok:false,index:trace.length});
});
