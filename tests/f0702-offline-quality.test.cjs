'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const B=require('../tools/caronte-bench/synthesis/paired.cjs');const {locateZ3}=require('../.claude/routing/formal/z3.cjs');
const cases=require('../tools/caronte-bench/synthesis/corpus/evaluation.json').cases;
const target={op:'le',left:['consumed','quota','reserved'],right:['limit']};
test('la formula incompleta è rifiutata e il testimone distingue il requisito completo',()=>{
 const z3=locateZ3();assert.ok(z3.file,JSON.stringify(z3));
 for(const c of cases){const proposal=B.localProposal(c),r=B.local(c,proposal,{specification:target},z3);assert.equal(r.outcome,'unsupported-contract');const input={active:false,consumed:0,quota:0,reserved:0,limit:0};const computed=input.consumed+input.quota+input.reserved<=input.limit;const required=input.active&&computed;assert.equal(computed,true);assert.equal(required,false);}
});
test('Z3 reale: guardia active preservata e omissione produce controesempio',()=>{
 const {runZ3}=require('../.claude/routing/formal/z3.cjs'),z3=locateZ3();assert.ok(z3.file,JSON.stringify(z3));
 const prefix='(set-logic QF_LIA)(declare-const active Bool)(declare-const c Int)(declare-const r Int)(declare-const q Int)(declare-const l Int)(assert (and (>= c 0) (>= r 0) (>= q 0) (>= l 0)))';
 const run=body=>{const x=runZ3(z3.file,prefix+body,5000);assert.equal(x.status,0,x.stderr);return x.stdout.trim();};
 assert.equal(run('(assert (xor (and active (<= (+ c r q) l)) (and (<= (+ q r c) l) active)))(check-sat)'),'unsat');
 assert.equal(run('(assert (not active))(assert (= c 0))(assert (= r 0))(assert (= q 0))(assert (= l 0))(assert (xor (and active (<= (+ c r q) l)) (<= (+ c r q) l)))(check-sat)'),'sat');
});
test('nessuna variante di caso o proposta può autorizzare la grammatica incompleta',()=>{
 const z3=locateZ3();for(const c of cases){for(const modification of [{},{requirement:'testo cambiato'},{mode:c.mode==='auto'?'provided':'auto'},{id:'arbitrary'}]){const caseValue={...c,...modification};const r=B.local(caseValue,B.localProposal(c),{specification:target},z3);assert.notEqual(r.outcome,'solver-equivalent');assert.equal(r.outcome,'unsupported-contract');}}
});
