'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const B = require('../.claude/routing/formal/budget.cjs');
const {project} = require('../formal/synthesis/projection.cjs');
const req = (id, quota, at=1) => ({id,digest:id,kind:'delega',quota,at});
// Independent, deliberately finite abstract steps for this trace, not all ledger operations.
function abstract(state, step) {
  const s=structuredClone(state);
  if (step.kind === 'reserve') { s.reserved+=step.quota; s.records.push({id:step.id,phase:'held',quota:step.quota,used:null}); }
  else if (step.kind === 'unknown') s.records.find(r=>r.id===step.id).phase='unknown';
  else if (step.kind === 'lower') { s.limit=step.limit; s.suspended=s.suspended || s.consumed+s.reserved>s.limit; }
  else if (step.kind === 'settle') { const r=s.records.find(x=>x.id===step.id); s.reserved-=r.quota; s.consumed+=step.used; s.suspended=s.suspended || step.used>r.quota; r.phase='settled'; r.used=step.used; }
  else if (step.kind !== 'stutter') throw Error('Unmodeled abstract step');
  s.records.sort((a,b)=>a.id.localeCompare(b.id)); return s;
}
test('projection tracks open quota, spent, suspension and compacted records', () => {
  let ledger=B.emptyLedger('trace',1000);
  for (let i=0;i<257;i++) {
    const id='r'+i; ledger=B.reserve(ledger,req(id,1,i),{enforce:true}).ledger;
    ledger=B.settle(ledger,{id,evidence:'misurato',samples:[{key:id,tokens:1}]}).ledger;
  }
  ledger=B.reserve(ledger,req('held',2),{enforce:true}).ledger;
  const before=project(ledger), after=project(B.compact(ledger));
  assert.equal(before.records.length,258); assert.equal(after.records.length,257);
  assert.equal(after.compacted,1); assert.equal(after.compactedRecords,1);
  assert.deepEqual([after.consumed,after.reserved,after.suspended],[257,2,false]);
  assert.deepEqual(after.records.find(r=>r.id==='held'),{id:'held',phase:'held',quota:2,used:null});
  assert.throws(()=>project({...ledger,compacted:{records:-1,consumed:0}}),/Registro/);
});
test('disk trace: process dies after reservation; retry, unknown, lower limit and overrun simulate abstract steps', t => {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'f0503-')); t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  assert.equal(spawnSync('git',['init','-q',root]).status,0);
  const config={budgetLimitTokens:100,budgetSlots:10,budgetMode:'reserve',lockWaitMs:2000};
  const run=B.runKey('trace'), id=B.idOf(run,'work');
  const ledgerFile=path.join(B.ledgerDir(root),run+'.json');
  const child=spawnSync(process.execPath,[path.join(__dirname,'fixtures/f0503-crash.cjs'),root]);
  if (process.platform === 'win32') assert.equal(child.status,77); else assert.equal(child.signal,'SIGKILL');
  const read=()=>project(JSON.parse(fs.readFileSync(ledgerFile,'utf8')));
  let model=project(B.emptyLedger(run,100)); model=abstract(model,{kind:'reserve',id,quota:10}); assert.deepEqual(read(),model);
  const retry=B.admit(root,{session:'trace',requestId:'work',requestDigest:'digest',kind:'delega'},config);
  assert.equal(retry.outcome,'idempotent'); model=abstract(model,{kind:'stutter'}); assert.deepEqual(read(),model);
  B.update(root,'trace',config,l=>B.markUnknown(l,{id})); model=abstract(model,{kind:'unknown',id}); assert.deepEqual(read(),model);
  // Lowering is performed by update before invoking the transition.
  const lowered={...config,budgetLimitTokens:5};
  B.update(root,'trace',lowered,l=>({ledger:l,outcome:'idempotent'})); model=abstract(model,{kind:'lower',limit:5}); assert.deepEqual(read(),model);
  B.update(root,'trace',lowered,l=>B.settle(l,{id,evidence:'misurato',samples:[{key:'sample',tokens:12}]}));
  model=abstract(model,{kind:'settle',id,used:12}); assert.deepEqual(read(),model);
  const duplicate=B.update(root,'trace',lowered,l=>B.settle(l,{id,evidence:'misurato',samples:[{key:'sample',tokens:12}]}));
  assert.equal(duplicate.outcome,'idempotent'); model=abstract(model,{kind:'stutter'}); assert.deepEqual(read(),model);
});
