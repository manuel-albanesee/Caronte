'use strict';
// node budget-probe.cjs <root del checkout Caronte>
const assert = require('node:assert/strict');
const path = require('node:path');
const b = require(path.resolve(process.argv[2]||'.','.claude/routing/formal/budget.cjs'));
const run=b.runKey('fixture');
const req=(n,q)=>({id:b.idOf(run,n),digest:b.hash('test',n,String(q)),quota:q,kind:'delega',at:10});
const reserve=(s,n,q,enforce=true)=>b.reserve(s,req(n,q),{enforce});
const start=b.emptyLedger(run,10);
const a=reserve(start,'a',7);
assert.equal(a.outcome,'accepted');
const settle=b.settle(a.ledger,{id:req('a',7).id,evidence:'misurato',samples:[{key:'one',tokens:12}]});
for (const [label,v,expected] of [
 ['prima',a,'accepted'],['retry',reserve(a.ledger,'a',7),'idempotent'],
 ['conflitto',reserve(a.ledger,'a',6),'conflict'],['limite',reserve(a.ledger,'b',4),'denied'],
 ['report',reserve(a.ledger,'b',4,false),'would-deny'],['sforamento',settle,'overrun'],
 ['sospeso',reserve(settle.ledger,'b',1),'suspended'],
 ['ignoto',b.markUnknown(a.ledger,{id:req('a',7).id}),'unknown'],
 ['annullo senza prova',b.cancel(a.ledger,{id:req('a',7).id,proven:false}),'denied']]){
 const s=v.ledger;
 console.log(label,v.outcome,s.consumed,s.reserved,!!s.suspended);
 assert.equal(v.outcome,expected); assert.deepEqual(b.audit(s),[]);
}
let count=0;
for(let L=1;L<=12;L++)for(let q=0;q<=L;q++)for(let r=0;r<=L+1;r++){
 const s=reserve(b.emptyLedger(run,L),'a',q).ledger;
 const t=reserve(s,'b',r);
 assert.equal(t.outcome,q+r<=L?'accepted':'denied');
 assert.deepEqual(b.audit(t.ledger),[]);count++;
}
console.log('Coppie sequenziali verificate',count);
