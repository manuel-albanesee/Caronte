'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { FIELDS, createEvidence, checkFresh } = require('../.claude/routing/formal/synthesis/evidence.cjs');
const { releaseDecision } = require('../.claude/routing/formal/synthesis/release.cjs');
const { invalidate, canonicalSpecification } = require('../.claude/routing/factory/invalidate.cjs');
test('la freschezza dipende da tutti i riferimenti e dal file reale', t => {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'evidence-')); t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.writeFileSync(path.join(root,'proof.txt'),'proof'); const refs=Object.fromEntries(FIELDS.map(k=>[k,'a'.repeat(64)]));
 const ev=createEvidence({property:'p',state:'test',verifier:'node',references:refs,artifactRoot:root,artifact:'proof.txt'});
 assert.equal(checkFresh(ev,refs,root),true);
 for (const key of FIELDS) assert.equal(checkFresh(ev,{...refs,[key]:'b'.repeat(64)},root),false);
 fs.writeFileSync(path.join(root,'proof.txt'),'alterato'); assert.equal(checkFresh(ev,refs,root),false);
 assert.throws(()=>createEvidence({property:'p',state:'test',verifier:'node',references:refs,artifactRoot:root,artifact:'../outside'}));
 assert.equal(releaseDecision().allowed,false);
});
test('invalidazione transitiva conservativa e specifica canonica', () => {
 const graph=[{id:'spec',dependsOn:[]},{id:'property',dependsOn:['spec']},{id:'proof',dependsOn:['property']},{id:'independent',dependsOn:[]}];
 assert.deepEqual(invalidate(graph,['spec']),{fullRecompute:false,stale:['proof','property','spec']});
 assert.equal(invalidate(graph,['missing']).fullRecompute,true);
 assert.equal(invalidate([{id:'a',dependsOn:['b']},{id:'b',dependsOn:['a']}],['a']).fullRecompute,true);
 assert.equal(canonicalSpecification('{"n":1,"x":2}'),canonicalSpecification('{ "x": 2, "n": 1 }'));
 assert.notEqual(canonicalSpecification('{"n":1}'),canonicalSpecification('{"n":2}'));
});
