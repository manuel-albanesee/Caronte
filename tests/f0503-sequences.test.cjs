'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const B = require('../.claude/routing/formal/budget.cjs');
const {project} = require('../formal/synthesis/projection.cjs');

// Independent state machine for this deliberately bounded alphabet; no production transition is used.
function step(s, op) {
  s = structuredClone(s);
  if (op.limit < s.limit) s.limit = op.limit;
  if (s.consumed + s.reserved > s.limit) s.suspended = true;
  let r = s.records.find(x => x.id === op.id), outcome = 'idempotent';
  if (op.type === 'reserve') {
    if (r) outcome = r.digest === op.digest ? 'idempotent' : 'conflict';
    else if (s.suspended) outcome = 'suspended';
    else if (s.consumed + s.reserved + 4 > s.limit) outcome = 'denied';
    else { s.reserved += 4; s.records.push({id:op.id, digest:op.digest, phase:'held', quota:4, used:null}); outcome='accepted'; }
  } else if (op.type === 'unknown') {
    if (r && r.phase === 'held') { r.phase='unknown'; outcome='unknown'; }
  } else if (op.type === 'cancel') {
    if (r && r.phase === 'cancelled') outcome='idempotent';
    else if (!r || !['held','unknown'].includes(r.phase) || !op.proven) outcome='denied';
    else { s.reserved-=4; r.phase='cancelled'; outcome='cancelled'; }
  } else if (op.type === 'settle') {
    if (!r || r.phase === 'cancelled') outcome='denied';
    else if (r.phase === 'settled') outcome=r.used === op.used ? 'idempotent' : 'conflict';
    else { s.reserved-=4; s.consumed+=op.used; r.phase='settled'; r.used=op.used; if (op.used>4) s.suspended=true; outcome=op.used>4?'overrun':'settled'; }
  }
  return [s,outcome];
}
function visible(s) {
  return {...s, records:s.records.map(({digest,...r})=>r).sort((a,b)=>a.id.localeCompare(b.id))};
}
function random(seed) { return () => { seed=(Math.imul(seed,1664525)+1013904223)>>>0; return seed >>> 8; }; }
function trace(seed) {
  const rnd=random(seed), types=['reserve','reserve','unknown','settle','settle','cancel','limit','compact','restart'];
  return Array.from({length:35},()=>({type:types[rnd()%types.length], id:'r'+(rnd()%3), digest:'d'+(rnd()%2), used:[2,4,6][rnd()%3], proven:!!(rnd()%2), limit:[12,12,8,4][rnd()%4]}));
}
test('seeded disk traces refine an independent bounded state machine after every step', t => {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'f0503-sequences-')); t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  assert.equal(spawnSync('git',['init','-q',root]).status,0);
  for (let seed=1;seed<=40;seed++) {
    const session='seed-'+seed, run=B.runKey(session), file=path.join(B.ledgerDir(root),run+'.json');
    B.update(root,session,{budgetLimitTokens:12,lockWaitMs:2000},l=>({ledger:{...l},outcome:'idempotent'}));
    let model={consumed:0,reserved:0,limit:12,suspended:false,compacted:0,compactedRecords:0,records:[]};
    const ops=trace(seed);
    for (let i=0;i<ops.length;i++) {
      const op=ops[i], config={budgetLimitTokens:op.limit,lockWaitMs:2000};
      try {
        let expected; [model,expected]=step(model,op);
        const actual=B.update(root,session,config,l=> {
          if (op.type==='reserve') return B.reserve(l,{id:op.id,digest:op.digest,kind:'delega',quota:4,at:i},{enforce:true});
          if (op.type==='unknown') return B.markUnknown(l,{id:op.id});
          if (op.type==='settle') return B.settle(l,{id:op.id,evidence:'misurato',samples:[{key:op.id,tokens:op.used}]});
          if (op.type==='cancel') return B.cancel(l,{id:op.id,proven:op.proven});
          if (op.type==='compact') return {ledger:B.compact(l),outcome:'idempotent'};
          return {ledger:l,outcome:'idempotent'};
        });
        assert.equal(actual.outcome,expected);
        // Reopening the file after every transition checks persisted state, including restart stutters.
        const ledger=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):B.emptyLedger(run,op.limit);
        assert.deepEqual(project(ledger),visible(model));
      } catch (error) {
        error.message += '\nseed='+seed+' shortest failing prefix='+JSON.stringify(ops.slice(0,i+1));
        throw error;
      }
    }
  }
});

test('disk compaction preserves accounting and removes only oldest closed record', t => {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'f0503-compact-')); t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  assert.equal(spawnSync('git',['init','-q',root]).status,0);
  const session='compaction', run=B.runKey(session), config={budgetLimitTokens:1000,lockWaitMs:2000};
  for (let i=0;i<257;i++) {
    const id='r'+i;
    B.update(root,session,config,l=>B.reserve(l,{id,digest:id,kind:'delega',quota:1,at:i},{enforce:true}));
    B.update(root,session,config,l=>B.settle(l,{id,evidence:'misurato',samples:[{key:id,tokens:1}]}));
  }
  B.update(root,session,config,l=>({ledger:B.compact(l),outcome:'idempotent'}));
  const file=path.join(B.ledgerDir(root),run+'.json'), actual=project(JSON.parse(fs.readFileSync(file,'utf8')));
  const records=Array.from({length:256},(_,j)=>({id:'r'+(j+1),phase:'settled',quota:1,used:1})).sort((a,b)=>a.id.localeCompare(b.id));
  assert.deepEqual(actual,{consumed:257,reserved:0,limit:1000,suspended:false,compacted:1,compactedRecords:1,records});
});
