'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawn}=require('node:child_process');
const barrier=require('../formal/experiments/maintenance/barrier.cjs');
function dirFor(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'m0803-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));barrier.init(dir);return dir;}
const clear=dir=>fs.rmdirSync(path.join(dir,'.lock'));
test('la barriera separata nega nuovi grant e snapshot finché esistono grant o budget incerti',t=>{
 const dir=dirFor(t);barrier.admit(dir,'r-one');barrier.suspend(dir);assert.throws(()=>barrier.admit(dir,'r-two'));
 assert.throws(()=>barrier.snapshot(dir),/sicuro/);
 barrier.reconcile(dir,'r-one',{grant:'active',budget:'settled'});assert.throws(()=>barrier.snapshot(dir),/sicuro/);
 barrier.reconcile(dir,'r-one',{grant:'settled',budget:'settled'});const x=barrier.snapshot(dir);assert.equal(x.mode,'suspended');assert.deepEqual(x.entries['r-one'],{grant:'settled',budget:'settled'});assert.equal(x.revision,4);
});
test('stato corrotto, permessi deboli e lock residuo falliscono chiusi',t=>{
 const dir=dirFor(t);fs.writeFileSync(path.join(dir,'state.json'),'{bad');assert.throws(()=>barrier.suspend(dir));assert.throws(()=>barrier.admit(dir,'r-one'),/EEXIST/);clear(dir);fs.chmodSync(dir,0o755);assert.throws(()=>barrier.suspend(dir),/protetta/);
});
test('processi reali coordinano ammissione e sospensione e crash conserva il blocco',async t=>{
 const dir=dirFor(t),signal=path.join(dir,'signal'),release=path.join(dir,'release'),fixture=path.join(__dirname,'fixtures/m0803/child.cjs');let child;
 t.after(()=>child?.kill('SIGKILL'));const start=mode=>spawn(process.execPath,[fixture,mode,dir,signal,release],{stdio:'ignore'});const exit=c=>new Promise(r=>c.once('exit',(code,signal)=>r({code,signal})));const wait=async()=>{for(let i=0;i<200;i++){if(fs.existsSync(signal))return;await new Promise(r=>setTimeout(r,10));}throw Error('lock non acquisito');};
 child=start('admit');let done=exit(child);await wait();assert.throws(()=>barrier.suspend(dir),/EEXIST/);fs.writeFileSync(release,'go');assert.deepEqual(await done,{code:0,signal:null});
 fs.unlinkSync(signal);fs.unlinkSync(release);child=start('crash');done=exit(child);assert.equal((await done).signal,'SIGKILL');assert.throws(()=>barrier.admit(dir,'r-two'),/EEXIST/);assert.throws(()=>barrier.snapshot(dir),/EEXIST/);
 // Trusted host inspects state and clears the abandoned lock; no automatic recovery.
 const state=JSON.parse(fs.readFileSync(path.join(dir,'state.json')));assert.equal(state.mode,'suspended');assert.equal(state.entries['r-one'].grant,'active');clear(dir);assert.throws(()=>barrier.snapshot(dir),/sicuro/);barrier.reconcile(dir,'r-one',{grant:'settled',budget:'settled'});assert.equal(barrier.snapshot(dir).mode,'suspended');
});
test('budget incerto nega snapshot anche quando il grant è chiuso',t=>{
 const dir=dirFor(t);barrier.admit(dir,'r-one');barrier.suspend(dir);barrier.reconcile(dir,'r-one',{grant:'settled',budget:'uncertain'});assert.throws(()=>barrier.snapshot(dir),/sicuro/);barrier.reconcile(dir,'r-one',{grant:'settled',budget:'settled'});assert.equal(barrier.snapshot(dir).entries['r-one'].budget,'settled');
});

test('la barriera separata non coordina il lock reale del ledger: corsa riproducibile',async t=>{
 const {spawnSync}=require('node:child_process'),budget=require('../.claude/routing/formal/budget.cjs');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'m0803-actual-')); t.after(()=>fs.rmSync(root,{recursive:true,force:true})); assert.equal(spawnSync('git',['init','-q',root]).status,0);
 const dir=path.join(root,'barrier');fs.mkdirSync(dir,{mode:0o700});barrier.init(dir);
 const held=path.join(root,'held'),release=path.join(root,'release');const child=spawn(process.execPath,[path.join(__dirname,'fixtures/m0803/budget-race-child.cjs'),root,held,release],{stdio:['ignore','ignore','pipe']});t.after(()=>child.kill('SIGKILL'));let stderr='';child.stderr.on('data',d=>stderr+=d);const done=new Promise(r=>child.once('exit',(code,signal)=>r({code,signal})));
 for(let i=0;i<200&&!fs.existsSync(held);i++)await new Promise(r=>setTimeout(r,10));assert.ok(fs.existsSync(held),'lock budget non acquisito');
 barrier.suspend(dir);const snapshot=barrier.snapshot(dir);assert.deepEqual(snapshot.entries,{});
 fs.writeFileSync(release,'go');const result=await done;assert.equal(result.code,0,stderr);const actual=budget.read(root,'s');assert.equal(actual.reserved,100);assert.equal(actual.records.aperte,1);
 const backup=path.join(root,'.claude-routing-backups','old');fs.mkdirSync(backup,{recursive:true});fs.writeFileSync(path.join(root,'kit.txt'),'new');fs.writeFileSync(path.join(backup,'kit.txt'),'old');const sha=require('node:crypto').createHash('sha256').update('new').digest('hex');fs.writeFileSync(path.join(backup,'manifest.json'),JSON.stringify({version:2,entries:[{path:'kit.txt',existed:true,installed:sha}]}));assert.equal(require('../rollback.cjs').rollback(root).refused.code,'ROLLBACK_UNSAFE');assert.equal(fs.readFileSync(path.join(root,'kit.txt'),'utf8'),'new');
});
