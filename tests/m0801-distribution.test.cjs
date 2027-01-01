'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const {spawnSync}=require('node:child_process');
const {install,extraAssets}=require('../install.cjs');
const {updateProject}=require('../auto-update.cjs');
const {installPolicy,loadPolicy}=require('../.claude/routing/formal/config.cjs');
const kit=path.resolve(__dirname,'..');
const files=['formal/synthesis/reservation.cjs','formal/synthesis/translation.cjs','formal/synthesis/core.cjs','formal/synthesis/check.cjs','formal/synthesis/reservation-check.cjs','formal/synthesis/budget-enumerate.cjs','formal/synthesis/replay.cjs','formal/synthesis/b01.cjs','formal/synthesis/obligations.cjs','formal/synthesis/spec.cjs','formal/synthesis/b01-source.json','formal/synthesis/scope.json','evidence/F01.02.04/snapshot.json'];
function probe(root) {
 const script=path.join(root,'installed-probe.cjs'); fs.copyFileSync(path.join(__dirname,'fixtures/m0801-installed-probe.cjs'),script);
 const p=spawnSync(process.execPath,[script],{cwd:root,env:process.env,encoding:'utf8'});
 assert.equal(p.status,0,p.stderr); const r=JSON.parse(p.stdout);
 assert.deepEqual(r,{repair:'found-in-domain',cegis:'proved-in-b01-domain',denial:'FV_PROFILE_EMPTY',local:true});
}
function tmp(t) { const root=fs.mkdtempSync(path.join(os.tmpdir(),'m0801-')); t.after(()=>fs.rmSync(root,{recursive:true,force:true})); return root; }
test('clean temporary installation includes runtime dependencies and runs installed code with real solver',t=>{
 const root=tmp(t); install(root,false,null,true);
 for (const f of files) {assert.ok(extraAssets.has(f)); assert.deepEqual(fs.readFileSync(path.join(root,f)),fs.readFileSync(path.join(kit,f)));}
 assert.equal(fs.existsSync(path.join(root,'formal/gate.cjs')),false); probe(root);
});
test('upgrade from d75f0f5 preserves custom local policy and existing receipt',t=>{
 const base=tmp(t), old=path.join(base,'old'), root=path.join(base,'project'); fs.mkdirSync(old); fs.mkdirSync(root);
 const clone=spawnSync('git',['clone','-q','--no-hardlinks','--no-checkout',kit,old],{encoding:'utf8'}); assert.equal(clone.status,0,clone.stderr);
 const checkout=spawnSync('git',['checkout','-q','d75f0f5'],{cwd:old,encoding:'utf8'}); assert.equal(checkout.status,0,checkout.stderr);
 const helper=path.join(old,'old-install.cjs'); fs.writeFileSync(helper,"'use strict'; require('./auto-update.cjs').installFromCheckout(process.argv[2],false,null,true);\n");
 const proc=spawnSync(process.execPath,[helper,root],{encoding:'utf8',env:process.env}); assert.equal(proc.status,0,proc.stderr);
 const policy=path.join(root,'.claude/formal.local.json'), host=path.join(base,'host-policy.json'), receipt=path.join(root,'.caronte','receipts','existing.json');
 const hostText=JSON.stringify({...installPolicy(),maxTasks:17})+'\n', localText='{"schemaVersion":1,"maxTasks":8}\n';
 fs.mkdirSync(path.dirname(receipt),{recursive:true}); fs.writeFileSync(host,hostText); fs.writeFileSync(policy,localText); fs.writeFileSync(receipt,'{"historical":true}\n');
 const before=loadPolicy({root,hostPath:host}); assert.equal(before.effective.maxTasks,8);
 const updated=updateProject(root); assert.ok(updated && /^[a-f0-9]{40}$/.test(updated.revision));
 assert.equal(fs.readFileSync(policy,'utf8'),localText); assert.equal(fs.readFileSync(host,'utf8'),hostText); assert.equal(fs.readFileSync(receipt,'utf8'),'{"historical":true}\n');
 assert.deepEqual(loadPolicy({root,hostPath:host}).effective,before.effective);
 probe(root);
});
