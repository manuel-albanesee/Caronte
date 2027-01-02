'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { locateZ3, runZ3 } = require('../.claude/routing/formal/z3.cjs');
const { candidate, simulate, publication } = require('../formal/experiments/strategy/pilot.cjs');
const { catalog } = require('../.claude/routing/factory/catalog.cjs');
test('F07.03: riuso e revoca nella sola simulazione locale', () => {
 const before = JSON.stringify(catalog), c = candidate(), pilot = simulate();
 assert.equal(c.sourceId, 'interval-v1'); assert.deepEqual(c.hypothesis, ['safe-integers', 'ordered-bounds']);
 for (const [value, expected] of [[-1,false],[0,true],[10,true],[11,false],[Number.MAX_SAFE_INTEGER,false]]) assert.equal(pilot.evaluate({lower:0,upper:10,value},1), expected);
 assert.throws(() => pilot.evaluate({lower:1,upper:0,value:0},1));
 assert.throws(() => pilot.evaluate({lower:0,upper:1,value:0},2));
 assert.equal(publication({ approved: true }).allowed, false);
 assert.deepEqual(pilot.withdraw(), { fullRecompute:false, stale:['reused-proof','reused-task','strategy'] });
 assert.throws(() => pilot.evaluate({lower:0,upper:1,value:0},1)); assert.equal(JSON.stringify(catalog), before);
});
test('F07.03: Z3 reale confronto intervallo e mutante sui bordi', () => {
 const z3 = locateZ3();
 assert.ok(z3.file, 'Z3 non disponibile o alterato: ' + JSON.stringify(z3));
 const run = text => { const r = runZ3(z3.file, text, 5000); assert.equal(r.status,0, r.stderr); return r.stdout.trim(); };
 const declarations = '(declare-const x Int)(declare-const lo Int)(declare-const hi Int)(assert (<= lo hi))';
 // Insieme intero matematico più ampio della rappresentazione JS sicura.
 assert.equal(run(`${declarations}(assert (xor (and (<= lo x) (<= x hi)) (and (>= x lo) (>= hi x))))(check-sat)`), 'unsat');
 assert.equal(run(`${declarations}(assert (= x lo))(assert (xor (and (<= lo x) (<= x hi)) (and (< lo x) (<= x hi))))(check-sat)`), 'sat');
});

test('F07.03: catalogo protetto su disco, approvazione separata e revoca persistente', t => {
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const store=require('../formal/experiments/strategy/protected-catalog.cjs');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'strategy-')); t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const a=store.approve(dir), ref={version:1,candidateDigest:a.candidateDigest,sourceSha256:a.sourceSha256};
 assert.equal(store.evaluate(dir,{lower:0,upper:10,value:10},ref),true);
 assert.throws(()=>store.evaluate(dir,{lower:0,upper:10,value:10},{...ref,version:2})); fs.rmdirSync(path.join(dir,'.lock')); 
 assert.throws(()=>store.approve(dir)); fs.rmdirSync(path.join(dir,'.lock'));
 assert.deepEqual(store.revoke(dir,[{id:'strategy',dependsOn:[]},{id:'task',dependsOn:['strategy']},{id:'proof',dependsOn:['task']}]),{fullRecompute:false,stale:['proof','strategy','task']});
 assert.throws(()=>store.evaluate(dir,{lower:0,upper:10,value:10},ref)); fs.rmdirSync(path.join(dir,'.lock')); assert.equal(store.read(dir).status,'revoked');
 fs.chmodSync(dir,0o755); assert.throws(()=>store.read(dir),/protetta/);
});

test('F07.03: lock residuo fallisce chiuso e catalogo sostituito è rifiutato', t=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path'), store=require('../formal/experiments/strategy/protected-catalog.cjs');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'strategy-crash-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 fs.mkdirSync(path.join(dir,'.lock'));assert.throws(()=>store.approve(dir));fs.rmdirSync(path.join(dir,'.lock'));
 store.approve(dir); fs.mkdirSync(path.join(dir,'.lock')); assert.throws(()=>store.read(dir),/bloccato/); fs.rmdirSync(path.join(dir,'.lock')); const p=path.join(dir,'catalog.json'),x=JSON.parse(fs.readFileSync(p));x.sourceSha256='0'.repeat(64);fs.writeFileSync(p,JSON.stringify(x));assert.throws(()=>store.read(dir),/incompatibile/);
});

test('F07.03: processi distinti serializzano uso e revoca; crash lascia lock chiuso', async t=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawn}=require('node:child_process'),store=require('../formal/experiments/strategy/protected-catalog.cjs');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'strategy-race-')); t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const a=store.approve(dir), ref={version:1,candidateDigest:a.candidateDigest,sourceSha256:a.sourceSha256};
 const held=path.join(dir,'held'),release=path.join(dir,'release'),fixture=path.join(__dirname,'fixtures/f0703/hold-evaluate.cjs');
 const waitFile=async()=>{for(let i=0;i<200;i++){if(fs.existsSync(held))return;await new Promise(r=>setTimeout(r,10));}throw Error('processo non ha acquisito lock');};
 const run=()=>spawn(process.execPath,[fixture,dir,held,release],{stdio:'ignore'});
 let child=run();t.after(()=>child.kill('SIGKILL')); let done=new Promise(r=>child.once('exit',(code,signal)=>r({code,signal})));await waitFile();
 assert.throws(()=>store.revoke(dir,[{id:'strategy',dependsOn:[]}]),/EEXIST/);
 fs.writeFileSync(release,'go');assert.deepEqual(await done,{code:0,signal:null});
 fs.unlinkSync(held);fs.unlinkSync(release);child=run();done=new Promise(r=>child.once('exit',(code,signal)=>r({code,signal})));await waitFile();child.kill('SIGKILL');assert.equal((await done).signal,'SIGKILL');
 assert.throws(()=>store.evaluate(dir,{lower:0,upper:1,value:1},ref),/EEXIST/);assert.throws(()=>store.read(dir),/bloccato/);assert.throws(()=>store.revoke(dir,[{id:'strategy',dependsOn:[]}]),/EEXIST/);
 fs.rmdirSync(path.join(dir,'.lock'));store.revoke(dir,[{id:'strategy',dependsOn:[]}]);assert.throws(()=>store.evaluate(dir,{lower:0,upper:1,value:1},ref));
});
