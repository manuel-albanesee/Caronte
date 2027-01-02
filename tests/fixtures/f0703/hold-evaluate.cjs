'use strict';
const fs=require('node:fs');
const catalog=require('../../../.claude/routing/factory/catalog.cjs');
const original=catalog.evaluateStrategy;
catalog.evaluateStrategy=(...args)=>{fs.writeFileSync(process.argv[3],'held'); const end=Date.now()+10000; while(!fs.existsSync(process.argv[4])) {if(Date.now()>end) throw Error('timeout'); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,10);} return original(...args);};
const store=require('../../../formal/experiments/strategy/protected-catalog.cjs');
const x=store.read(process.argv[2]);
const ref={version:1,candidateDigest:x.candidateDigest,sourceSha256:x.sourceSha256};
if(store.evaluate(process.argv[2],{lower:0,upper:1,value:1},ref)!==true) process.exitCode=1;
