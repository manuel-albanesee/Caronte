'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const {locateZ3}=require('../.claude/routing/formal/z3.cjs');
const {parseIntent}=require('../.claude/routing/factory/intent-schema.cjs');
const {compile}=require('../.claude/routing/factory/compile.cjs');
const h=require('../tools/factory/heldout.cjs'), corpus=require('../tools/factory/corpus/heldout-dag.json');
const rootFixture=t=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'m0603-dag-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));for(const c of corpus.cases){fs.writeFileSync(path.join(root,c.file),'fixture');fs.writeFileSync(path.join(root,c.verify),'');}return root;};
test('held-out DAG: oracle confronta intenzione esplicita, ICM e Z3 reale',t=>{
 assert.ok(locateZ3().file,'verified Z3 required');const root=rootFixture(t),r=h.run(root,corpus);
 assert.deepEqual(r.totals.direct,{cases:4,attempts:4,functionalPassed:4});
 assert.deepEqual(r.totals.compiled,{cases:4,attempts:4,functionalPassed:2});
 assert.deepEqual(r.rows.filter(x=>x.arm==='compiled').map(x=>x.outcome),['pass','pass','intent stage mismatch','intent stage mismatch: analysis']);
 const conflict=r.rows.find(x=>x.caseId==='separate-readers'&&x.arm==='direct').witness;
 assert.notEqual(conflict.left.start,conflict.right.start);
 assert.ok(r.rows.every(x=>x.providerTokens===null&&x.providerTimeMs===null&&x.providerCost===null));
});
test('requisiti omessi e output, test, dipendenze o input alterati sono rifiutati',t=>{
 const root=rootFixture(t),c=corpus.cases[1],a=h.direct(c);
 for(const mutate of [x=>{x.plan.tasks[1].dependsOn=[];},x=>{x.manifest.stages[1].outputs=['other.js'];},x=>{x.manifest.stages[1].verify.args=['--test','other.test.cjs'];},x=>{x.manifest.stages[0].inputs=['other.js'];}]) {const m=structuredClone(a);mutate(m);assert.throws(()=>h.verify(root,c,m));}
 const g=corpus.cases[3],intent=parseIntent(JSON.stringify({recipe:g.recipe,version:1,files:[g.file],expected:g.objective,verify:g.verify}));
 assert.ok(compile(root,intent).plan); // legacy compiler does not understand the reservation
 assert.throws(()=>h.compileChecked(root,g),/intent stage mismatch/);
 const unknown=structuredClone(g);unknown.requirements.extra=true;assert.throws(()=>h.compileChecked(root,unknown),/invalid requirements/);
});
test('v2 esplicita: il comparatore indipendente verifica fasi e prenotazioni dichiarate',t=>{
 const root=rootFixture(t),g=corpus.cases[2];
 const explicit={recipe:'analysis',version:2,files:[g.file],expected:g.objective,verify:g.verify,stages:[{id:'left',dependsOn:[],reservation:'scanner'},{id:'right',dependsOn:[],reservation:'scanner'},{id:'summary',dependsOn:['left','right']}]};
 const result=compile(root,parseIntent(JSON.stringify(explicit)));
 assert.equal(h.verify(root,g,result).code,'FV_PLAN_SAT');
 const altered=structuredClone(result);delete altered.plan.tasks[0].reservation;
 assert.throws(()=>h.checkRequirements(g.requirements,altered),/intent stage mismatch/);
});
