'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { spawnSync } = require('node:child_process');
const d = require('../.claude/routing/factory/domain.cjs');
const intent = { recipe:'analysis', version:1, files:['a'], expected:'result', verify:'x.test.cjs' };
const plan = { schemaVersion:1, planId:'p', tasks:[{taskId:'a',dependsOn:[],duration:1,worktreeId:'main',access:'read',allowedProfiles:['x']}] };
const input = () => ({runId:'r',revision:0,declaredPlan:plan,effectivePlan:plan,manifest:{stages:['a']},policy:{},hostConstraints:{},witness:{a:{start:0,profile:'x'}},solverId:'fixture',checkerVersion:'1',maxTasks:10});
test('intenzioni distinte, campi chiusi e brand non copiabile', () => {
  const a = d.makeIntent(intent), b = d.makeIntent({...intent, recipe:'change', outputs:['out']});
  assert.equal(d.requireIntent(a), a); assert.equal(d.requireIntent(b), b);
  assert.throws(() => d.makeIntent({...intent, outputs:['out']})); assert.throws(() => d.makeIntent({...intent, verified:true}));
  assert.throws(() => d.requireIntent({...a})); assert.throws(() => d.requireIntent(JSON.parse(JSON.stringify(a))));
  assert.ok(Object.isFrozen(a.files));
});
test('piano verifica testimone, rifiuta flag e ricostruisce da input correnti', () => {
  const i = input(), p = d.makeVerifiedPlan(i); assert.equal(d.requireVerifiedPlan(p), p);
  assert.throws(() => d.requireVerifiedPlan({...p, verified:true}));
  assert.throws(() => d.makeVerifiedPlan({...i, witness:{a:{start:0,profile:'alien'}}}));
  assert.deepEqual(d.loadVerifiedPlan(JSON.stringify(p), i), p);
  const tampered = structuredClone(p); tampered.schedule.witness.a.profile = 'alien';
  assert.throws(() => d.loadVerifiedPlan(JSON.stringify(tampered), i));
  assert.throws(() => d.loadVerifiedPlan(JSON.stringify(p), {...i, revision:1}));
});
test('disco e processo richiedono parsing rigoroso e nuova validazione', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'domain-'));
  try {
    const file = path.join(dir,'intent.json'); fs.writeFileSync(file, JSON.stringify(d.makeIntent(intent)));
    assert.deepEqual(d.loadIntent(fs.readFileSync(file,'utf8')), intent);
    assert.throws(() => d.loadIntent('{"recipe":"analysis","recipe":"change"}'));
    const code = `const d=require(process.argv[1]),fs=require('fs');const raw=JSON.parse(fs.readFileSync(process.argv[2]));try{d.requireIntent(raw);process.exit(2)}catch{};d.requireIntent(d.loadIntent(fs.readFileSync(process.argv[2],'utf8')));`;
    const child = spawnSync(process.execPath,['-e',code,require.resolve('../.claude/routing/factory/domain.cjs'),file]); assert.equal(child.status,0,child.stderr.toString());
    fs.writeFileSync(file, JSON.stringify({...intent, verified:true})); assert.throws(() => d.loadIntent(fs.readFileSync(file,'utf8')));
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});
test('certificato o flag non costituiscono autorità host', () => {
  assert.throws(() => d.requireAdmittedDecision({verified:true}));
  assert.throws(() => d.makeAdmittedDecision({verified:true}));
  assert.throws(() => d.loadAdmittedDecision('{"verified":true}'));
});
