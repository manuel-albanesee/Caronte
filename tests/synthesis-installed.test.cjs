'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto');
const {spawnSync} = require('node:child_process');
const {install} = require('../install.cjs');
function snapshot(dir, base=dir) {
  return fs.readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name)).flatMap(e=>{
    const p=path.join(dir,e.name), rel=path.relative(base,p), st=fs.lstatSync(p,{bigint:true});
    const metadata=[st.mode.toString(),st.mtimeNs.toString(),st.ctimeNs.toString()];
    if (e.isDirectory()) return [[rel,'dir',...metadata],...snapshot(p,base)];
    if (e.isFile()) return [[rel,'file',...metadata,crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')]];
    throw Error('unexpected filesystem entry: '+rel);
  });
}
function run(root, mode) {
  const p=spawnSync(process.execPath,['probe.cjs',mode],{cwd:root,env:process.env,encoding:'utf8'});
  assert.equal(p.status,0,p.stderr); return JSON.parse(p.stdout);
}
test('F08.01 installed generation, translation, threshold mutant and degraded no-write', t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'f0801-')); t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  install(root,false,null,true);
  fs.copyFileSync(path.join(__dirname,'fixtures/f0801-installed-probe.cjs'),path.join(root,'probe.cjs'));
  const result=run(root,'normal');
  assert.equal(result.local,true); assert.equal(result.generated.status,'found');
  assert.equal(result.checked.status,'equivalent-in-domain');
  assert.equal(result.mutant.status,'counterexample');
  assert.equal(result.mutant.expected,true); assert.equal(result.mutant.actual,false);
  const {consumed,reserved,quota,limit}=result.mutant.input;
  assert.equal(consumed+reserved+quota,limit);
  const before=snapshot(root), degraded=run(root,'degraded'), after=snapshot(root);
  assert.equal(degraded.local,true); assert.equal(degraded.generated.status,'inconclusive');
  assert.equal(degraded.checked.status,'unavailable'); assert.deepEqual(after,before);
  console.log('F0801 mutant concrete input: '+JSON.stringify(result.mutant.input));
});
