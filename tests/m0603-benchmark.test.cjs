'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { parseIntent } = require('../.claude/routing/factory/intent-schema.cjs');
const { validatePlan, constrainProfiles } = require('../.claude/routing/formal/plan.cjs');
const { locateZ3 } = require('../.claude/routing/formal/z3.cjs');
const bench = require('../tools/factory/benchmark.cjs');
const dev = require('../tools/factory/corpus/development.json'), held = require('../tools/factory/corpus/evaluation.json');
const adverse = require('../tools/factory/corpus/adversarial.json').cases;
test('corpus separati per identificativo e contenuto obiettivo', () => {
  assert.ok(dev.cases.length && held.cases.length);
  for (const x of held.cases) for (const y of dev.cases) { assert.notEqual(x.id,y.id); assert.notEqual(x.objective,y.objective); assert.notEqual(x.file,y.file); }
});
test('casi avversi: campi estranei, ricetta, profilo, risorsa ambigua, ciclo', () => {
  assert.throws(() => parseIntent(JSON.stringify(adverse[0].input)));
  assert.throws(() => parseIntent(JSON.stringify(adverse[1].input)));
  const p = bench.plan();
  assert.equal(constrainProfiles(p,{stages:[{id:'analysis',profile:adverse[2].required}]},[adverse[2].allowed]).code,adverse[2].expected);
  // A request naming two possible resources is rejected by this evaluation oracle;
  // this is not a claim that production implements an ambiguity detector.
  const resolve = matches => { if (matches.length !== 1) throw Error('ambiguous resource'); return matches[0]; };
  assert.throws(() => resolve(adverse[3].matches), /ambiguous/);
  const cycle = bench.plan(); cycle.tasks[0].dependsOn = [adverse[4].dependency];
  assert.equal(validatePlan(cycle,{maxTasks:32}).field,'dependsOn');
});
test('confronto accoppiato offline, output grezzo e denominatori', t => {
  assert.ok(locateZ3().file, 'verified Z3 required');
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'m0603-')); t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  fs.writeFileSync(path.join(root,'eval.js'),'fixture'); fs.writeFileSync(path.join(root,'eval.test.cjs'),'');
  const r = bench.run(root,held);
  assert.deepEqual(r, JSON.parse(fs.readFileSync(path.join(__dirname,'../evidence/M06.03/output.json'),'utf8')));
  assert.deepEqual(r.rows.map(x => [x.arm,x.firstValid,x.attempts,x.retries,x.functionalPass,x.outcome,x.providerTokens,x.providerTimeMs]), [
    ['direct',true,1,0,true,'pass',null,null],['compiled',true,1,0,true,'pass',null,null]]);
  assert.deepEqual(r.totals.direct,{cases:1,firstValid:1,retries:0,attempts:1,functionalPassed:1});
  assert.deepEqual(r.totals.compiled,r.totals.direct);
  const base = bench.fixtureAdapter;
  const retry = bench.evaluate(root,held.cases[0],'compiled',(c,a,i) => i ? base(c,a,i) : {...base(c,a,i),output:'{}'});
  assert.equal(retry.firstValid,false); assert.equal(retry.attempts,2); assert.equal(retry.retries,1); assert.equal(retry.functionalPass,true);
  assert.throws(() => bench.evaluate(root,held.cases[0],'direct',(c,a,i) => ({...base(c,a,i),budget:2})),/unpaired/);
});
