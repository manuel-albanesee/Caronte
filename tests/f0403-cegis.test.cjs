'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {cegis,invalidateEvidence} = require('../.claude/routing/factory/repair.cjs');
const { locateZ3 } = require('../.claude/routing/formal/z3.cjs');
const z3 = process.env.CARONTE_REAL_Z3_TOOLS ? locateZ3({root:process.env.CARONTE_REAL_Z3_TOOLS}) : locateZ3();
const strict = {op:'lt',left:['consumed','quota','reserved'],right:['limit']};
const good = {...strict,op:'le'};
const limits = {candidates:10,solverCalls:10,tokens:10000,timeMs:10000};
const run = (candidates, l = limits, opts = {}) => cegis({candidates,limits:l,mode:'simulated'}, {z3,...opts});
test('real Z3 counterexample is concretized, re-fed and correct candidate proved', () => {
 assert.ok(z3.file, `Real Z3 unavailable: ${JSON.stringify(z3)}`); const r=run([strict,good]);
 assert.equal(r.status,'proved-in-b01-domain'); assert.equal(r.examples.length,1); assert.equal(r.used.solverCalls,3); assert.equal(r.productionAllowed,false);
});
test('repeated response stops with diagnostic only; regression filters other candidates', () => {
 const r=run([strict,strict]); assert.equal(r.status,'repeated'); assert.equal(r.used.solverCalls,2); assert.equal(r.bestDiagnostic.diagnosticOnly,true);
 const other={op:'lt',left:['consumed'],right:['limit']};
 const s=run([strict,other,good]); assert.equal(s.status,'proved-in-b01-domain'); assert.equal(s.examples.length,1); assert.equal(s.used.solverCalls,3);
});
test('independent limits prevent additional calls and do not reserve two solver calls optimistically', () => {
 assert.equal(run([good],{...limits,candidates:0}).status,'candidate-limit');
 assert.equal(run([good],{...limits,solverCalls:0}).status,'solver-limit');
 assert.equal(run([good],{...limits,tokens:0}).status,'token-limit');
 assert.equal(run([good],{...limits,timeMs:0}).status,'time-limit');
 const one=run([good],{...limits,solverCalls:1}); assert.equal(one.status,'proved-in-b01-domain'); assert.equal(one.used.solverCalls,1);
 const sat=run([strict],{...limits,solverCalls:1}); assert.equal(sat.status,'solver-limit'); assert.equal(sat.used.solverCalls,1);
 const zero=cegis({candidates:[good],limits:{...limits,tokens:0},mode:'deterministic'},{z3}); assert.equal(zero.status,'proved-in-b01-domain'); assert.equal(zero.productionAllowed,false);
});
test('missing solver is unavailable, never a proof', () => {
 assert.equal(run([good], limits, {z3:{code:'FV_Z3_MISSING'}}).status,'unavailable');
});
test('invalid response and malformed or spurious model fail closed', () => {
 assert.equal(run([{...good,extra:'evil'}]).status,'invalid-response');
 const malformed=run([strict],limits,{spawn:()=>({status:0,stdout:'garbage'})}); assert.equal(malformed.status,'malformed');
 let calls=0; const spurious=run([strict],limits,{spawn:()=>({status:0,stdout:++calls===1?'sat':'sat\n((v_consumed 0) (v_limit 1) (v_quota 0) (v_reserved 0) (v_suspended false))'})});
 assert.equal(spurious.status,'malformed'); assert.deepEqual(spurious.examples,[]);
});
test('proof and code changes are distinguished and code invalidates every supplied reference', () => {
 const references=['proof','code','runtime','regression','receipt'].map(type=>({id:type,type}));
 assert.deepEqual(invalidateEvidence({kind:'code',references}).invalidated,references.map(r=>r.id));
 assert.deepEqual(invalidateEvidence({kind:'proof',references}).invalidated,references.map(r=>r.id));
 assert.equal(invalidateEvidence({kind:'code',references}).mutationPerformed,false);
});
