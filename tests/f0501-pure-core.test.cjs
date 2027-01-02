'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {evaluate, validate} = require('../formal/synthesis/core.cjs');
const v = name => ({op:'var', name});
const add = (left,right) => ({op:'add',left,right});
const cmp = (op,left,right) => ({op,left,right});
const correct = cmp('le',add(add(v('consumed'),v('reserved')),v('quota')), v('limit'));
const strict = {...correct, op:'lt'};
const dropped = cmp('le',add(v('consumed'),v('reserved')),v('limit'));
const reference = x => x.consumed + x.reserved + x.quota <= x.limit;
test('Node agrees with the independent arithmetic reference at boundaries and detects mutants', () => {
  const cases = [
    {consumed:0,reserved:0,quota:0,limit:0},
    {consumed:2,reserved:3,quota:5,limit:10},
    {consumed:1000000,reserved:1000000,quota:1000000,limit:1000000},
    {consumed:0,reserved:0,quota:1,limit:0},
  ];
  for (const x of cases) assert.equal(evaluate(correct,x),reference(x));
  assert.notEqual(evaluate(strict,cases[1]),reference(cases[1]));
  assert.notEqual(evaluate(dropped,cases[3]),reference(cases[3]));
  for (let consumed=0;consumed<=4;consumed++) for (let reserved=0;reserved<=4;reserved++)
    for (let quota=0;quota<=4;quota++) for (let limit=0;limit<=4;limit++) {
      const x={consumed,reserved,quota,limit}; assert.equal(evaluate(correct,x),reference(x));
    }
});
test('out of domain, invalid types, excessive depth and accessors are rejected', () => {
  const x={consumed:0,reserved:0,quota:0,limit:0};
  for (const value of [-1,1000001,NaN,Infinity,'0',1.5]) assert.throws(()=>evaluate(correct,{...x,quota:value}),/Input/);
  assert.throws(()=>evaluate(cmp('le',cmp('lt',v('quota'),v('limit')),v('limit')),x),/Tipo/);
  assert.throws(()=>evaluate({op:'call',name:'process.exit'},x),/AST/);
  let deep=v('quota'); for (let i=0;i<9;i++) deep=add(deep,v('quota'));
  assert.throws(()=>evaluate(cmp('le',deep,v('limit')),x),/AST/);
  let invoked=false; const accessor={...x}; Object.defineProperty(accessor,'quota',{enumerable:true,get(){invoked=true; return 0;}});
  assert.throws(()=>evaluate(correct,accessor),/Input/); assert.equal(invoked,false);
  const bad={...x}; Object.defineProperty(bad,Symbol('extra'),{value:1}); assert.throws(()=>evaluate(correct,bad),/Input/);
  const node=cmp('le',v('quota'),v('limit')); Object.defineProperty(node,'left',{enumerable:true,get(){invoked=true; return v('quota');}});
  assert.throws(()=>evaluate(node,x),/AST/); assert.equal(invoked,false);
});
test('validation produces a deeply frozen copy before execution', () => {
  const original=cmp('le',v('quota'),v('limit')), tree=validate(original);
  assert.notEqual(tree,original); assert.ok(Object.isFrozen(tree)); assert.ok(Object.isFrozen(tree.left));
  original.left.name='consumed'; assert.equal(tree.left.name,'quota');
  assert.throws(()=>{tree.left.name='consumed';},TypeError);
});
