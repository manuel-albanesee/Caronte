'use strict';
// Container effimero: host UID 0 prepara lo storage, worker UID 1000 legge.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const base = '/etc/caronte/formal', runtime = base + '/runtime', store = base + '/evidence', root = '/work/project';
const E = () => require(runtime + '/formal/synthesis/evidence.cjs');
if (process.argv[2] === 'host') {
 assert.equal(process.geteuid(), 0);
 fs.mkdirSync(runtime + '/formal', { recursive: true }); fs.cpSync('/source/formal/synthesis', runtime + '/formal/synthesis', {recursive:true});
 fs.mkdirSync(runtime + '/.claude/routing', {recursive:true}); fs.cpSync('/source/.claude/routing/formal', runtime + '/.claude/routing/formal', {recursive:true});
 fs.mkdirSync(runtime + '/tools', {recursive:true}); fs.cpSync('/source/tools/formal-tools', runtime + '/tools/formal-tools', {recursive:true});
 fs.cpSync('/tools', base + '/tools', {recursive:true});
 fs.mkdirSync(store, {recursive:true}); fs.mkdirSync(root, {recursive:true}); fs.chownSync(root,1000,1000);
 const files = Object.fromEntries(E().FIELDS.map(k => [k, k + '.txt']));
 for (const [k,p] of Object.entries(files)) { fs.writeFileSync(path.join(root,p), k); fs.chownSync(path.join(root,p),1000,1000); }
 const query = JSON.stringify({op:'implies',left:{op:'var',name:'p'},right:{op:'var',name:'p'}});
 fs.writeFileSync(store + '/query.json', query);
 const report = E().create({root, files, artifactRoot:store, artifact:'query.json', state:'rechecked-proof', property:'p', verifier:'boolean-exhaustive-v1'});
 fs.writeFileSync(store + '/report.json',JSON.stringify(report));
 fs.writeFileSync(store + '/contract.json',JSON.stringify({schemaVersion:1,inputRoot:root,files,report:'report.json'}));
 function run(phase) { const r=spawnSync(process.execPath,[__filename,phase],{uid:1000,gid:1000,encoding:'utf8'}); assert.equal(r.status,0,phase+': '+r.stdout+r.stderr); process.stdout.write(r.stdout); }
 run('fresh'); run('stale');
 fs.writeFileSync(store + '/query.json', JSON.stringify({op:'var',name:'p'}));
 run('substituted');
 // A protected report can contain a false formula: fresh hashes do not establish it.
 const falseReport=E().create({root, files, artifactRoot:store, artifact:'query.json', state:'rechecked-proof', property:'p', verifier:'boolean-exhaustive-v1'});
 fs.writeFileSync(store + '/report.json',JSON.stringify(falseReport)); run('refuted');
 const spec = JSON.stringify(require(runtime + '/formal/synthesis/b01-evidence.cjs').expected);
 fs.writeFileSync(root+'/specification.txt',spec);
 fs.copyFileSync(base+'/tools/manifest.json',root+'/toolchain.txt');
 function z3report(op) {
  const candidate=JSON.stringify({op}); fs.writeFileSync(store+'/query.json',candidate); fs.writeFileSync(root+'/source.txt',candidate);
  const r=E().create({root,files,artifactRoot:store,artifact:'query.json',state:'solver-result',property:'B01.threshold',verifier:'b01-z3-v1'});
  fs.writeFileSync(store+'/report.json',JSON.stringify(r));
 }
 z3report('le'); run('z3fresh'); run('z3stale'); fs.writeFileSync(root+'/specification.txt',spec); z3report('lt'); run('z3mutant');
} else {
 assert.equal(process.geteuid(),1000);
 const inspect=()=>E().inspectHostEvidence();
 if (process.argv[2] === 'fresh') {
  assert.deepEqual(inspect(),{allowed:false,code:'FV_EVIDENCE_RECHECKED_DIAGNOSTIC',assignments:2});
  assert.throws(()=>fs.writeFileSync(store+'/query.json','forged'),{code:'EACCES'});
  assert.throws(()=>fs.renameSync(store+'/query.json',store+'/moved'),{code:'EACCES'});
 } else if (process.argv[2] === 'stale') {
  fs.writeFileSync(root+'/test.txt','changed'); assert.equal(inspect().code,'FV_EVIDENCE_STALE'); fs.writeFileSync(root+'/test.txt','test');
  fs.writeFileSync(root+'/toolchain.txt','changed'); assert.equal(inspect().code,'FV_EVIDENCE_STALE'); fs.writeFileSync(root+'/toolchain.txt','toolchain');
  fs.writeFileSync(root+'/source.txt','changed'); assert.equal(inspect().code,'FV_EVIDENCE_STALE'); fs.writeFileSync(root+'/source.txt','source');
 } else if (process.argv[2] === 'substituted') assert.equal(inspect().code,'FV_EVIDENCE_STALE');
 else if (process.argv[2] === 'refuted') assert.equal(inspect().code,'FV_EVIDENCE_REFUTED');
 else if (process.argv[2] === 'z3fresh') assert.deepEqual(inspect(),{allowed:false,code:'FV_EVIDENCE_Z3_DIAGNOSTIC'});
 else if (process.argv[2] === 'z3mutant') assert.deepEqual(inspect(),{allowed:false,code:'FV_EVIDENCE_REFUTED'});
 else if (process.argv[2] === 'z3stale') { fs.writeFileSync(root+'/specification.txt','changed'); assert.equal(inspect().code,'FV_EVIDENCE_STALE'); }
 else throw Error('fase sconosciuta');
 console.log(process.argv[2]+': ok');
}
