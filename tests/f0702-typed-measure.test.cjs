'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../tools/caronte-bench/synthesis/typed-measure.cjs');
const {locateZ3}=require('../.claude/routing/formal/z3.cjs');
test('misura typed con Z3 reale separa positivi, mutanti e temperature',()=>{
 const z3=locateZ3();assert.ok(z3.file,JSON.stringify(z3));
 const report=M.run(1);assert.equal(report.rows.length,8);
 assert.deepEqual(report.summary,{acceptance:{numerator:4,denominator:4},falsePositive:{numerator:0,denominator:4},negativeDetected:{numerator:4,denominator:4},inconclusive:0});
 assert.deepEqual(new Set(report.rows.map(r=>r.mode)),new Set(['provided','auto']));
 assert.deepEqual(new Set(report.rows.map(r=>r.temperature)),new Set(['cold','warm']));
 for(const row of report.rows){assert.equal(row.status,row.expected);assert.ok(row.wallMs>=0&&row.nodeCpuMs>=0);assert.equal(row.solverCpuMs,null);assert.equal(row.inputTokens,null);assert.equal(row.outputTokens,null);assert.equal(row.cacheReadTokens,null);assert.equal(row.cacheWriteTokens,null);assert.equal(row.providerCost,null);assert.equal(row.totalCost,null);}
});
test('il riepilogo conserva i denominatori anche per risultati inconcludenti',()=>{
 const summary=M.summarize([{variant:'correct',status:'inconclusive'},{variant:'strict-mutant',status:'inconclusive'}]);
 assert.deepEqual(summary,{acceptance:{numerator:0,denominator:1},falsePositive:{numerator:0,denominator:1},negativeDetected:{numerator:0,denominator:1},inconclusive:2});
 assert.throws(()=>M.run(0));
});
