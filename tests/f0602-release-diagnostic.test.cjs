'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const E = require('../formal/synthesis/evidence.cjs');
const {diagnose} = require('../formal/synthesis/release-diagnostic.cjs');
const {compose} = require('../.claude/routing/formal/contracts.cjs');
function fixture(t) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'f0602-')); t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const files=Object.fromEntries(E.FIELDS.map(k=>[k,k+'.txt']));
  for (const [k,v] of Object.entries(files)) fs.writeFileSync(path.join(root,v),k);
  fs.writeFileSync(path.join(root,'proof'),'fixture proof');
  const current={root,files,artifactRoot:root};
  const evidence=(property,state,verifier='node')=>E.create({...current,artifact:'proof',property,state,verifier});
  return {root,files,current,evidence};
}
const requirements=[{property:'p',obligations:[{id:'tests',compatible:[{state:'test',verifier:'node'}]},{id:'refinement',compatible:[{state:'solver-result',verifier:'z3'}]}]},{property:'q',obligations:[{id:'test',compatible:[{state:'test',verifier:'node'}]}]}];
test('requirements remain per property and obligation; metadata never grants authority', t => {
  const f=fixture(t), entries=[{obligation:'tests',evidence:f.evidence('p','test')},{obligation:'refinement',evidence:f.evidence('p','solver-result','z3')},{obligation:'test',evidence:f.evidence('q','test')}];
  const good=diagnose({requirements,entries,current:f.current,historical:'allow'});
  assert.equal(good.allowed,false); assert.equal(good.code,'FV_RELEASE_UNATTESTED'); assert.equal(good.historicalDiagnostic,'deny');
  assert.ok(good.properties.every(p=>p.obligations.every(o=>o.status==='diagnostic-match')));
  const wrong=structuredClone(entries); wrong[1].evidence.verifier='node';
  assert.equal(diagnose({requirements,entries:wrong,current:f.current}).properties[0].obligations[1].status,'missing-or-stale');
  assert.equal(diagnose({requirements,entries:entries.slice(0,2),current:f.current}).properties[1].obligations[0].status,'missing-or-stale');
  assert.equal(diagnose({requirements:[...requirements,requirements[0]],entries,current:f.current}).code,'FV_RELEASE_INVALID_REQUIREMENTS');
});
test('refutations and inconclusive states block even alongside matching entries', t => {
  const f=fixture(t), positive={obligation:'tests',evidence:f.evidence('p','test')};
  for (const state of ['refuted','inconclusive']) {
    const result=diagnose({requirements,entries:[positive,{obligation:'tests',evidence:f.evidence('p',state)}],current:f.current,historical:'deny'});
    assert.equal(result.allowed,false); assert.equal(result.historicalDiagnostic,'deny'); assert.ok(result.properties[0].problems.includes(state));
  }
  for (const mode of ['off','observe','enforce']) assert.equal(compose('deny','allow',mode).final,'deny');
});
test('actual file and artifact substitutions are detected on each diagnostic check', t => {
  const f=fixture(t), entries=[{obligation:'tests',evidence:f.evidence('p','test')}];
  const check=()=>diagnose({requirements,entries,current:f.current}).properties[0].obligations[0].status;
  assert.equal(check(),'diagnostic-match');
  fs.writeFileSync(path.join(f.root,f.files.source),'changed after check'); assert.equal(check(),'missing-or-stale');
  fs.writeFileSync(path.join(f.root,f.files.source),'source'); assert.equal(check(),'diagnostic-match');
  fs.writeFileSync(path.join(f.root,'proof'),'substituted after check'); assert.equal(check(),'missing-or-stale');
  assert.equal(diagnose({requirements,entries,current:f.current,historical:'allow'}).allowed,false);
});
