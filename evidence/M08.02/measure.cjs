'use strict';
// Diagnostica locale ripetibile: nessuna attivazione host o modifica di progetto.
const fs = require('node:fs'), crypto = require('node:crypto'), { spawnSync } = require('node:child_process');
const { performance } = require('node:perf_hooks');
const { compose } = require('../../.claude/routing/formal/contracts.cjs');
const binary = process.env.M0802_Z3;
if (!binary || crypto.createHash('sha256').update(fs.readFileSync(binary)).digest('hex') !== '4c13bd5b2526453ba7f88ffd852bbaec80a8132638cbe60ed3463dbc98952711') throw Error('Z3 assente o impronta inattesa');
const cases = [
 { id:'reservation-allow', query:'(declare-const x Int)(assert (= x 10))(assert (<= x 10))(check-sat)', expected:'sat', historical:'allow', formal:'allow' },
 { id:'reservation-deny', query:'(declare-const x Int)(assert (= x 11))(assert (<= x 10))(check-sat)', expected:'unsat', historical:'allow', formal:'deny' },
];
const quantile = (a,q) => [...a].sort((x,y)=>x-y)[Math.ceil(a.length*q)-1];
const results = [];
for (const c of cases) {
 const times = []; let solves = 0, mismatches = 0, unexpectedBlocks = 0;
 for (let i=0; i<33; i++) {
  const start = performance.now(), r = spawnSync(binary, ['-smt2','-in'], { input:c.query, encoding:'utf8', timeout:5000 });
  const elapsed = performance.now() - start;
  if (r.error || r.status !== 0 || !['sat','unsat'].includes(r.stdout.trim())) throw Error(`solver fallito ${c.id}: ${r.error || r.stderr}`);
  const result = r.stdout.trim(), decision = compose(c.historical,c.formal,'observe');
  if (i>=3) { times.push(elapsed); solves++; if(result !== c.expected) mismatches++; if(decision.final !== c.historical) unexpectedBlocks++; }
 }
 const d = compose(c.historical,c.formal,'observe');
 results.push({ id:c.id, warmup:3, n:times.length, solveCount:solves, samplesMs:times, p50Ms:quantile(times,.5), p95Ms:quantile(times,.95), solverMismatches:mismatches, unexpectedObserveBlocks:unexpectedBlocks, observeDivergence:d.divergence, observeFinal:d.final, unauthorizedStarts:null, residualBookings:null });
}
console.log(JSON.stringify({ kind:'local-diagnostic-not-runtime-replay', z3Sha256:'4c13bd5b2526453ba7f88ffd852bbaec80a8132638cbe60ed3463dbc98952711', node:process.version, platform:process.platform, arch:process.arch, results },null,2));
