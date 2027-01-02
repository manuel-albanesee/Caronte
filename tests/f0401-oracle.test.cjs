'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { checkBudget } = require('../formal/synthesis/check.cjs');
const { locateZ3 } = require('../.claude/routing/formal/z3.cjs');
const candidate = op => ({ op, left: ['consumed','quota','reserved'], right: ['limit'] });
const z3 = locateZ3();
test('real Z3: inclusive reference and strict candidate differ at boundary', () => {
  assert.ok(z3.file, JSON.stringify(z3));
  const good = checkBudget(candidate('le'), {z3}); assert.equal(good.status, 'unsat');
  const bad = checkBudget(candidate('lt'), {z3}); assert.equal(bad.status, 'sat');
  assert.equal(bad.input.consumed + bad.input.reserved + bad.input.quota, bad.input.limit);
  assert.equal(bad.expected, true); assert.equal(bad.actual, false);
  assert.match(good.formula, /9007199254740991/); assert.equal(good.limits.sumOfAllMax, Number.MAX_SAFE_INTEGER);
});
test('simulated solver outcomes never become proof', () => {
  const fake = {file:'/simulated/z3', version:'simulated', sha256:'simulated'};
  const run = result => checkBudget(candidate('le'), {z3:fake, spawn:()=>result});
  assert.equal(run({status:0,stdout:'unknown\n'}).status, 'unknown');
  assert.equal(run({status:null,error:{code:'ETIMEDOUT'}}).status, 'timeout');
  assert.equal(run({status:1,stdout:'unsat'}).status, 'process-error');
  assert.equal(run({status:0,stdout:'garbage'}).status, 'malformed');
  assert.equal(run({status:0,stdout:'timeout\n'}).status, 'timeout');
  assert.equal(checkBudget(candidate('le'), {z3:{code:'missing'}}).status, 'unavailable');
});
test('simulated forged model and invalid grammar are rejected', () => {
  const fake = {file:'/simulated/z3',version:'simulated',sha256:'simulated'};
  let i=0;
  const r = checkBudget(candidate('lt'), {z3:fake,spawn:()=>({status:0,stdout:++i===1?'sat':'sat\n((v_consumed 0) (v_limit 0) (v_quota 0) (v_reserved 0) (v_suspended true))'})});
  assert.equal(r.status,'malformed');
  assert.equal(checkBudget({op:'le',left:['evil'],right:['limit']},{z3:fake}).status,'invalid');
});
