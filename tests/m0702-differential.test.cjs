'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { enumerate } = require('./helpers/plan-enumerate.cjs');
const { compilePlan, validateWitness } = require('../.claude/routing/formal/plan.cjs');
const { resolveZ3 } = require('../tools/formal-tools/formal-tools.cjs');
const Z3 = resolveZ3();
const task = (id, extra = {}) => ({ taskId: id, duration: 1, dependsOn: [], worktreeId: 'w', access: 'write', allowedProfiles: ['a','b'], ...extra });
const plan = tasks => ({ schemaVersion: 1, planId: 'm0702', horizon: 3, tasks });
const host = { costs: { a: 1, b: 2 } };
// Constraints are added to the compiled query, not passed to its witness checker.
function solve(p, h, { fixedProfiles = {}, orders = [], witness } = {}) {
  assert.ok(Z3.file, `Z3 unavailable: ${JSON.stringify(Z3)}`);
  const index = Object.fromEntries(p.tasks.map((t,i) => [t.taskId,i]));
  const extra = [];
  for (const [id, profile] of Object.entries(fixedProfiles)) extra.push(`(assert (= p${index[id]} ${p.tasks[index[id]].allowedProfiles.indexOf(profile)}))`);
  for (const [a,b] of orders) extra.push(`(assert (<= (+ s${index[a]} ${p.tasks[index[a]].duration}) s${index[b]}))`);
  if (witness) for (const [id, slot] of Object.entries(witness)) {
    extra.push(`(assert (= s${index[id]} ${slot.start}))`);
    extra.push(`(assert (= p${index[id]} ${p.tasks[index[id]].allowedProfiles.indexOf(slot.profile)}))`);
  }
  const smt = compilePlan(p,h).text.replace('(check-sat)', extra.join('\n') + '\n(check-sat)');
  const run = spawnSync(Z3.file, ['-smt2','-in','-T:10'], { input: smt, encoding: 'utf8', timeout: 11000, maxBuffer: 1024*1024 });
  if (run.error) throw run.error;
  const status = run.stdout.split(/\r?\n/)[0];
  assert.ok(['sat','unsat'].includes(status), `inconclusive ${status}: ${run.stderr}`);
  return status;
}
const seed = 702;
function corpus() {
  let state = seed; const next = n => { state = (Math.imul(state,1664525)+1013904223) >>> 0; return state % n; };
  return Array.from({length: 80}, (_,i) => {
    const p = plan([task('x', {duration: 1+next(2), access: next(2) ? 'read' : 'write'}), task('y', { duration: 1+next(2), dependsOn: next(3) ? [] : ['x'], reservation: next(2) ? 'r' : undefined })]);
    if (p.tasks[1].reservation === undefined) delete p.tasks[1].reservation;
    p.horizon = 2+next(3); if (next(2)) p.maxCost = 2+next(3);
    const options = { fixedProfiles: { x: next(2) ? 'a' : 'b' }, orders: next(2) ? [['x','y']] : [['y','x']] };
    return {i,p,options};
  });
}
test('M07.02: corpus deterministico esaustivo contro Z3 reale', () => {
  const counts = {sat: 0, unsat: 0};
  for (const {i,p,options} of corpus()) {
    const expected = enumerate(p,{...host,...options}).valid.length ? 'sat' : 'unsat';
    const actual = solve(p,host,options); assert.equal(actual,expected,JSON.stringify({seed,i,p,options})); counts[actual]++;
  }
  assert.ok(counts.sat && counts.unsat, JSON.stringify(counts));
  console.log('seed',seed,'cases',JSON.stringify(counts));
});
test('M07.02: mutazioni di testimoni validi respinte indipendentemente e da Z3', () => {
  const p = plan([task('x'),task('y',{dependsOn:['x']})]); p.maxCost = 2;
  const good = {x:{start:0,profile:'a'},y:{start:1,profile:'a'}};
  const cases = [
    ['profile',{...good,x:{...good.x,profile:'missing'}}],
    ['dependency',{...good,y:{...good.y,start:0}}],
    ['cost',{...good,x:{...good.x,profile:'b'}}],
    ['interval',{...good,y:{...good.y,start:3}}],
  ];
  assert.equal(validateWitness(p,good,host).ok,true); assert.equal(solve(p,host,{witness:good}),'sat');
  for (const [name,witness] of cases) {
    assert.equal(validateWitness(p,witness,host).ok,false,name);
    assert.equal(enumerate(p,host).valid.some(v => JSON.stringify(v) === JSON.stringify(witness)),false,name);
    assert.equal(solve(p,host,{witness}),'unsat',name);
  }
});
test('M07.02: profilo fissato e ordini opposti hanno effetto osservabile', () => {
  const p = plan([task('x'), task('y')]); p.horizon = 2; p.maxCost = 2;
  for (const options of [
    {fixedProfiles:{x:'a'},orders:[['x','y']]},
    {fixedProfiles:{x:'a'},orders:[['y','x']]},
    {fixedProfiles:{x:'b'},orders:[['x','y']]},
    {fixedProfiles:{x:'a'},orders:[['x','y'],['y','x']]},
  ]) {
    const witnesses = enumerate(p,{...host,...options}).valid;
    assert.equal(solve(p,host,options), witnesses.length ? 'sat' : 'unsat');
    if (witnesses.length) {
      assert.equal(witnesses[0].x.profile,'a');
      const [a,b] = options.orders[0]; assert.ok(witnesses[0][a].start + 1 <= witnesses[0][b].start);
    }
  }
  assert.equal(enumerate(p,{...host,fixedProfiles:{x:'b'}}).valid.length,0);
});
