'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {summarize,pair,promotionDecision}=require('../tools/caronte-bench/synthesis/metrics.cjs');
test('costi includono i fallimenti e nessun successo produce valore non definito',()=>{
 const rows=[{caseId:'a',outcome:'accepted',cost:2,ms:10,temperature:'warm'},{caseId:'b',outcome:'timeout',cost:3,ms:30,temperature:'cold'}];
 const m=summarize(rows); assert.equal(m.costPerAccepted,5); assert.equal(m.counts.timeout,1); assert.equal(m.latency.warm.p95,10);
 assert.equal(summarize([rows[1]]).costPerAccepted,null); assert.equal(summarize([{...rows[0],cost:null}]).totalCost,null);
 assert.equal(pair(rows,[rows[1],rows[0]]).length,2); assert.throws(()=>pair(rows,[rows[0]])); assert.equal(promotionDecision().allowed,false);
});
test('bootstrap appaiato deterministico, senza dichiarare dati provider',()=>{
 const {bootstrapDifference}=require('../tools/caronte-bench/synthesis/metrics.cjs');
 const pairs=[{left:1,right:2},{left:3,right:4},{left:2,right:3}];
 const result=bootstrapDifference(pairs,42,100); assert.deepEqual(result,bootstrapDifference(pairs,42,100));
 assert.deepEqual([result.n,result.difference,result.low,result.high],[3,1,1,1]); assert.throws(()=>bootstrapDifference([],42));
});
