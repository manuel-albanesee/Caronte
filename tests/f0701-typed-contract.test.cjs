'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const T=require('../tools/caronte-bench/synthesis/typed-contract.cjs');
const {locateZ3}=require('../.claude/routing/formal/z3.cjs');
const cases=require('../tools/caronte-bench/synthesis/corpus/evaluation.json').cases;
test('contratto tipizzato: Z3 reale prova equivalenza e trova mutante SAT',()=>{
 const z3=locateZ3();assert.ok(z3.file,JSON.stringify(z3));
 for(const c of cases){
  const candidate=T.scriptedCandidate();
  assert.deepEqual(T.verify({requirement:c.requirement,contract:T.CONTRACT,candidate,z3}),{status:'equivalent',solver:'unsat'});
  candidate.items[1].op='lt';
  assert.deepEqual(T.verify({requirement:c.requirement,contract:T.CONTRACT,candidate,z3}),{status:'counterexample',solver:'sat'});
 }
});
test('contratto mancante, non supportato, hash errato e AST incompleti falliscono chiusi',()=>{
 const z3=locateZ3(),candidate=T.scriptedCandidate(),base={requirement:T.REQUIREMENT,contract:T.CONTRACT,candidate,z3};
 for(const contract of [undefined,{}, {...T.CONTRACT,id:'other'}, {...T.CONTRACT,requirementSha256:'0'.repeat(64)}, {...T.CONTRACT,extra:true}])assert.equal(T.verify({...base,contract}).status,'unsupported-contract');
 for(const requirement of [undefined,T.REQUIREMENT+' ',T.REQUIREMENT.replace('active','inactive')])assert.equal(T.verify({...base,requirement}).status,'requirement-mismatch');
 for(const bad of [null,{}, {kind:'compare',op:'le',left:['consumed'],right:['limit']}, {kind:'and',items:[{kind:'active'}]}, {kind:'and',items:[{kind:'active'}, {kind:'compare',op:'le',left:['consumed'],right:['limit'],extra:true}]}])assert.equal(T.verify({...base,candidate:bad}).status,'invalid-candidate');
 assert.equal(T.verify({...base,z3:{code:'FV_Z3_MISSING'}}).status,'inconclusive');
});
test('benchmark separato misura entrambe le modalità scriptate',()=>{
 const z3=locateZ3();assert.ok(z3.file,JSON.stringify(z3));
 const rows=require('../tools/caronte-bench/synthesis/typed-benchmark.cjs').run(z3);
 assert.deepEqual(rows.map(r=>r.mode),['provided','auto']);
 assert.ok(rows.every(r=>r.status==='equivalent'&&r.solver==='unsat'&&Number.isFinite(r.elapsedMs)));
 assert.equal(T.verify({requirement:T.REQUIREMENT,contract:T.CONTRACT,candidate:T.scriptedCandidate(),z3:{file:'/nonexistent/z3'}}).status,'inconclusive');
});
