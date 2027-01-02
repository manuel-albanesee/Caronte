'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const store=require('../../../formal/experiments/strategy/protected-catalog.cjs');
const dir='/protected/catalog';
if(process.argv[2]==='approve') {const a=store.approve(dir); assert.equal(a.approval.uid,1001); assert.equal(a.status,'approved');}
else if(process.argv[2]==='worker') {assert.equal(process.getuid(),1002); assert.throws(()=>store.approve(dir)); assert.throws(()=>fs.writeFileSync(dir+'/catalog.json','{}')); assert.throws(()=>store.revoke(dir,[]));}
else if(process.argv[2]==='revoke') {const a=store.read(dir), ref={version:1,candidateDigest:a.candidateDigest,sourceSha256:a.sourceSha256}; assert.equal(store.evaluate(dir,{lower:0,upper:1,value:1},ref),true); store.revoke(dir,[{id:'strategy',dependsOn:[]},{id:'task',dependsOn:['strategy']}]); assert.throws(()=>store.evaluate(dir,{lower:0,upper:1,value:1},ref));}
else throw Error('unknown mode');
