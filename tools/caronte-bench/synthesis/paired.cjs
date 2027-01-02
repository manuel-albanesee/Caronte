'use strict';
// Offline lab. Oracle input is evaluator-side; no provider process or secret isolation is claimed.
const fs = require('node:fs');
const {performance} = require('node:perf_hooks');
const {valid} = require('../../../formal/synthesis/budget-enumerate.cjs');
const {locateZ3,runZ3} = require('../../../.claude/routing/formal/z3.cjs');
const {digestOf} = require('../../../.claude/routing/formal/config.cjs');
const budget=Object.freeze({attempts:1,solverCalls:1,solverTimeoutMs:3000,tokenLimit:1000,reviewLimitMs:300000});
const positiveText = s => typeof s === 'string' && s.trim().length > 0;
function validateSplit(development, evaluation) {
  const check = cases => {
    if (!Array.isArray(cases) || !cases.length) throw Error('Corpus vuoto');
    const ids=new Set();
    for (const c of cases) {
      if (!c || !positiveText(c.id) || ids.has(c.id) || !positiveText(c.family) || !positiveText(c.template) || !positiveText(c.requirement) || !['provided','auto'].includes(c.mode)) throw Error('Caso non valido');
      ids.add(c.id);
    }
  };
  check(development); check(evaluation);
  for (const a of development) for (const b of evaluation) {
    if (a.id===b.id || a.family===b.family || a.template===b.template || a.requirement===b.requirement) throw Error('Sovrapposizione corpus');
  }
}
function localProposal(c) {
  const spec = c.mode === 'provided' ? c.specification : {op:'le',left:['consumed','quota','reserved'],right:['limit']};
  return {specification:structuredClone(spec),candidate:structuredClone(spec)};
}
function local(c, proposal, oracle, z3, spawn) {
  const start=performance.now();
  const row={caseId:c.id,arm:'local',family:c.family,mode:c.mode,requirement:c.requirement,budget:{...budget},outcome:'inconclusive',providerTokens:0,providerCost:0,reviewMs:null,attempts:1,solverCalls:0,proofMs:null,proofStatus:'not-run',elapsedMs:null};
  const finish = outcome => { row.outcome=outcome; row.elapsedMs=performance.now()-start; return row; };
  if (!proposal || !valid(proposal.specification,['eq','le','lt']) || !valid(proposal.candidate,['eq','le','lt'])) return finish('invalid');
  if (!oracle || !valid(oracle.specification,['eq','le','lt'])) return finish('oracle-unavailable');
  if (digestOf(proposal.specification)!==digestOf(oracle.specification)) return finish('specification-mismatch');
  // The evaluator contract is not expressible in this arithmetic-only grammar.
  // In particular it cannot represent the Boolean active guard. Never turn
  // equivalence to an incomplete arithmetic oracle into acceptance.
  return finish('unsupported-contract');
}
function run({development,evaluation,oracleFile,z3=locateZ3(),proposals={}}) {
  validateSplit(development,evaluation);
  // Generate proposals before reading the evaluator oracle; no provider is invoked.
  const generated=evaluation.map(c => {
    try { return Object.hasOwn(proposals,c.id) ? proposals[c.id] : localProposal(c); } catch { return null; }
  });
  let oracle;
  try { oracle=JSON.parse(fs.readFileSync(oracleFile,'utf8')); } catch { oracle={}; }
  if (!oracle || typeof oracle !== 'object' || Array.isArray(oracle)) oracle={};
  const rows=[];
  evaluation.forEach((c,i)=> {
    for (const arm of ['direct','hybrid']) rows.push({caseId:c.id,arm,family:c.family,mode:c.mode,requirement:c.requirement,budget:{...budget},outcome:null,providerTokens:null,providerCost:null,reviewMs:null,attempts:null,solverCalls:null,proofMs:null,proofStatus:null,elapsedMs:null});
    rows.push(local(c,generated[i],oracle[c.id],z3));
  });
  return {kind:'offline-local-only',rows,limitations:['direct and hybrid provider unavailable','oracle is evaluator-side but not isolated from same-user code','solver equivalence is not a kernel-rechecked proof','human review not measured']};
}
module.exports={budget,validateSplit,localProposal,local,run};
