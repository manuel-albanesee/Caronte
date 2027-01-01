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

test('F07.02 risorse, costi e categorie restano separati', () => {
 const { summarizeResources } = require('../tools/caronte-bench/synthesis/metrics.cjs');
 const row = (outcome, temperature, ms, totalCost) => ({ outcome, temperature, ms, totalCost, inputTokens: 10, outputTokens: 2, cacheReadTokens: 3, cacheWriteTokens: 1, cpuMs: 4, providerCost: 0.1 });
 const rows = [row('accepted','cold',10,2), row('timeout','warm',20,3), row('false-positive','warm',30,4), row('false-rejection','warm',40,5), row('equivalent-mutant','warm',50,6), row('inconclusive','warm',60,7)];
 const m = summarizeResources(rows);
 assert.equal(m.costPerAccepted,27); assert.deepEqual(m.totals, { inputTokens:60, outputTokens:12, cacheReadTokens:18, cacheWriteTokens:6, cpuMs:24, providerCost:0.6, totalCost:27 });
 assert.deepEqual([m.counts['false-positive'], m.counts['false-rejection'], m.counts['equivalent-mutant'], m.counts.inconclusive], [1,1,1,1]);
 assert.deepEqual(m.latency.warm, { runs:5, n:5, p50:40, p95:60 });
 assert.equal(summarizeResources([rows[1]]).costPerAccepted,null);
 assert.equal(summarizeResources([{...rows[0], providerCost:null}]).totals.providerCost,null);
 assert.equal(summarizeResources([{...rows[0], totalCost:null}]).costPerAccepted,null);
 assert.throws(() => summarizeResources([{...rows[0], cpuMs:undefined}]));
});
test('F07.02 bootstrap per famiglia conserva appaiamento, seed e numerosità', () => {
 const { bootstrapByFamily } = require('../tools/caronte-bench/synthesis/metrics.cjs');
 const pairs = [{ family:'A',caseId:'1',left:1,right:2 },{ family:'A',caseId:'2',left:2,right:3 },{ family:'B',caseId:'3',left:3,right:1 }];
 const r = bootstrapByFamily(pairs,42,100); assert.deepEqual(r,bootstrapByFamily(pairs,42,100));
 assert.deepEqual([r.A.n,r.A.seed,r.A.iterations,r.A.difference,r.A.low,r.A.high], [2,42,100,1,1,1]);
 assert.deepEqual([r.B.n,r.B.difference,r.B.low,r.B.high],[1,-2,-2,-2]);
 assert.throws(() => bootstrapByFamily([...pairs,pairs[0]],42));
});
