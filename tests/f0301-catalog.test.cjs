'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { catalog, validateStrategy, evaluateStrategy: evaluate, selectWithReceipt: select } = require('../.claude/routing/factory/catalog.cjs');
const { locateZ3, runZ3 } = require('../.claude/routing/formal/z3.cjs');
test('StrategyV1 strict fields, operators, versions, limits and verifier', () => {
  for (const strategy of catalog) assert.equal(validateStrategy(strategy), true);
  for (const change of [{extra:1},{version:2},{language:'js'},{operators:['eval']},{verifier:'agent'},{limits:{depth:99,maxNodes:1}},{preconditions:[]}]) assert.throws(() => validateStrategy({...catalog[0],...change}));
});
test('reservation and interval boundaries and invalid domains', () => {
  const r={consumed:2,reserved:3,quota:5,limit:10,active:true};
  assert.equal(evaluate('reservation-v1',r),true); assert.equal(evaluate('reservation-v1',{...r,quota:6}),false); assert.equal(evaluate('reservation-v1',{...r,active:false}),false); assert.equal(evaluate('reservation-v1',{...r,consumed:11,reserved:0,quota:0}),false);
  assert.throws(() => evaluate('reservation-v1',{...r,consumed:Number.MAX_SAFE_INTEGER})); assert.throws(() => evaluate('reservation-v1',{...r,quota:-1}));
  for (const [value,result] of [[-1,false],[0,true],[10,true],[11,false]]) assert.equal(evaluate('interval-v1',{lower:0,upper:10,value}),result);
  assert.equal(evaluate('interval-v1',{lower:2,upper:2,value:2}),true); assert.throws(() => evaluate('interval-v1',{lower:3,upper:2,value:2}));
});
test('untrusted FSR IDs are narrowed locally, duplicate and shuffle stable; absent FSR scans locally', () => {
  const base={domain:'reservation',allowedIds:['reservation-v1','reservation-z-v1','reservation-alt-v1']};
  const a=select({...base,proposedIds:['fake','interval-v1','reservation-alt-v1','reservation-z-v1','reservation-v1','reservation-v1']});
  const b=select({...base,proposedIds:['reservation-v1','reservation-z-v1','reservation-alt-v1','interval-v1','fake']});
  assert.deepEqual(a,b); assert.deepEqual(a.effectiveIds,['reservation-v1','reservation-z-v1','reservation-alt-v1']); assert.deepEqual(select(base).effectiveIds,a.effectiveIds); assert.equal(select(base).source,'local-scan');
  assert.deepEqual(select({...base,allowedIds:[],proposedIds:['reservation-v1']}).effectiveIds,[]); assert.deepEqual(select({...base,proposedIds:['fake']}).effectiveIds,[]);
  assert.throws(() => select({...base,proposedIds:[{id:'reservation-v1'}]})); assert.throws(() => select({...base,domain:'unknown'}));
});
test('real Z3 checks boundary mutations have counterexamples', () => {
  const z3=locateZ3(); assert.ok(z3.file, `Z3 unavailable: ${z3.code}`);
  for (const formula of ['(assert (and (= (+ c r q) l) (xor (<= (+ c r q) l) (< (+ c r q) l))))','(assert (and (= x lo) (<= lo hi) (xor (and (<= lo x) (<= x hi)) (and (< lo x) (<= x hi)))))']) {
    const result=runZ3(z3.file, `(declare-const c Int)(declare-const r Int)(declare-const q Int)(declare-const l Int)(declare-const x Int)(declare-const lo Int)(declare-const hi Int)${formula}(check-sat)`,3000);
    assert.equal(result.status,0); assert.equal(result.stdout.trim(),'sat');
  }
});
