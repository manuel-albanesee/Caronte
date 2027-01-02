'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const {locateZ3}=require('../.claude/routing/formal/z3.cjs');
const {verifyCandidate}=require('../formal/synthesis/budget-enumerate.cjs');
const B=require('../tools/caronte-bench/synthesis/paired.cjs');
const dev=require('../tools/caronte-bench/synthesis/corpus/development.json').cases;
const evaluation=require('../tools/caronte-bench/synthesis/corpus/evaluation.json').cases;
const correct={op:'le',left:['consumed','quota','reserved'],right:['limit']};
function fixture(t) {
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'f0701-')); t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'private-oracle.json'); fs.writeFileSync(file,JSON.stringify(Object.fromEntries(evaluation.map(c=>[c.id,{specification:correct}])))); return file;
}
test('development and evaluation reject overlap in family or template, not just case names',()=>{
 B.validateSplit(dev,evaluation);
 assert.throws(()=>B.validateSplit(dev,[{...evaluation[0],family:dev[0].family}]),/Sovrapposizione/);
 assert.throws(()=>B.validateSplit(dev,[{...evaluation[0],template:dev[0].template}]),/Sovrapposizione/);
});
test('same requirements and budgets for all arms; unsupported contract fails closed',t=>{
 const z3=locateZ3(); assert.ok(z3.file,JSON.stringify(z3));
 const r=B.run({development:dev,evaluation,oracleFile:fixture(t),z3}); assert.equal(r.rows.length,6);
 for (const c of evaluation) {
  const rows=r.rows.filter(x=>x.caseId===c.id); assert.deepEqual(rows.map(x=>x.arm),['direct','hybrid','local']);
  assert.ok(rows.every(x=>x.requirement===c.requirement)); assert.ok(rows.every(x=>JSON.stringify(x.budget)===JSON.stringify(B.budget)));
  for (const row of rows.slice(0,2)) { assert.equal(row.outcome,null); assert.equal(row.elapsedMs,null); assert.equal(row.reviewMs,null); }
  assert.equal(rows[2].outcome,'unsupported-contract'); assert.equal(rows[2].proofStatus,'not-run'); assert.equal(rows[2].solverCalls,0); assert.equal(rows[2].reviewMs,null);
 }
});
test('candidate proving its altered specification is rejected by evaluator oracle',t=>{
 const z3=locateZ3(); assert.ok(z3.file); const strict={...correct,op:'lt'};
 assert.equal(verifyCandidate(strict,strict,['lt'],{z3}).status,'proved');
 const c=evaluation.find(x=>x.mode==='auto');
 const r=B.run({development:dev,evaluation,oracleFile:fixture(t),z3,proposals:{[c.id]:{specification:strict,candidate:strict}}});
 const row=r.rows.find(x=>x.caseId===c.id && x.arm==='local'); assert.equal(row.outcome,'specification-mismatch'); assert.equal(row.solverCalls,0); assert.equal(row.proofStatus,'not-run');
});
test('unsupported contract prevents solver use; arithmetic verifier detects counterexample',t=>{
 const f=fixture(t), z3=locateZ3(); assert.ok(z3.file); const strict={...correct,op:'lt'}, c=evaluation[0];
 const missing=B.run({development:dev,evaluation,oracleFile:f,z3:{code:'FV_Z3_MISSING'}}).rows.find(x=>x.arm==='local');
 assert.equal(missing.outcome,'unsupported-contract'); assert.equal(missing.solverCalls,0);
 const bad=B.run({development:dev,evaluation,oracleFile:f,z3,proposals:{[c.id]:{specification:correct,candidate:strict}}}).rows.find(x=>x.caseId===c.id && x.arm==='local');
 assert.equal(bad.outcome,'unsupported-contract'); assert.equal(bad.proofStatus,'not-run'); assert.equal(bad.solverCalls,0); assert.equal(verifyCandidate(strict,correct,['lt'],{z3}).status,'rejected');
});

test('unsupported contract is rejected before solver invocation',()=>{
 const row=B.local(evaluation[0],{specification:correct,candidate:correct},{specification:correct},{file:'/simulated/z3'},()=>({status:null,error:{code:'ETIMEDOUT'},stdout:''}));
 assert.equal(row.outcome,'unsupported-contract'); assert.equal(row.proofStatus,'not-run'); assert.equal(row.attempts,1); assert.equal(row.solverCalls,0); assert.equal(row.reviewMs,null);
});
test('missing evaluator oracle fails closed and remains recorded',()=>{
 const result=B.run({development:dev,evaluation,oracleFile:'/unavailable/oracle.json',z3:{code:'FV_Z3_MISSING'}});
 assert.ok(result.rows.filter(x=>x.arm==='local').every(x=>x.outcome==='oracle-unavailable'));
});
