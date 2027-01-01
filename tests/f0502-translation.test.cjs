'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {checkArtifact,isCurrent,parse} = require('../formal/synthesis/translation.cjs');
const {evaluate} = require('../formal/synthesis/core.cjs');
const source = op => `module.exports = (consumed, reserved, quota, limit) => consumed + reserved + quota ${op} limit;\n`;
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'f0502-'));
  t.after(() => fs.rmSync(dir,{recursive:true,force:true}));
  return path.join(dir,'distributed.cjs');
}
test('real Z3 checks reconstructed relation and detects mutation in final artifact', t => {
  const file=fixture(t); fs.writeFileSync(file,source('<='));
  const report=checkArtifact(file);
  assert.equal(report.status,'equivalent-in-domain'); assert.equal(isCurrent(file,report),true);
  assert.equal(Buffer.from(report.artifact,'base64').toString(),source('<='));
  assert.equal(report.relation.errors,'none for primitive inputs in domain; outside domain not modeled');
  assert.match(report.relation.effect,/no effects during expression evaluation/);
  assert.equal(evaluate(report.relation.ast,{consumed:2,reserved:3,quota:5,limit:10}),true);
  fs.writeFileSync(file,source('<'));
  assert.equal(isCurrent(file,report),false);
  const mutant=checkArtifact(file); assert.equal(mutant.status,'counterexample');
  assert.equal(mutant.expected,true); assert.equal(mutant.actual,false);
  assert.equal(evaluate(mutant.relation.ast,mutant.input),false);
  assert.equal(isCurrent(file,mutant),false);
  assert.equal(Buffer.from(mutant.artifact,'base64').toString(),source('<'));
  fs.unlinkSync(file); assert.equal(isCurrent(file,report),false);
});
test('outside grammar rejects calls, effects, coercions, getters, arithmetic and aliases without execution', t => {
  const file=fixture(t);
  const forbidden=[
    'process.exit()\n',
    source('<=').replace('consumed + reserved + quota','Number(consumed) + reserved + quota'),
    source('<=').replace('consumed + reserved + quota','consumed.value + reserved + quota'),
    source('<=').replace('consumed + reserved + quota','consumed - reserved + quota'),
    source('<=').replace('=> consumed','=> (globalThis.pwned = true, consumed').replace('limit;','limit);'),
    source('<=').replace('=> consumed','=> { const alias = consumed; return alias').replace('limit;','limit; }'),
    source('<=').replace('=> consumed','=> /* call */ consumed'),
  ];
  for (const text of forbidden) {
    fs.writeFileSync(file,text); const report=checkArtifact(file);
    assert.equal(report.status,'unsupported'); assert.equal(Buffer.from(report.artifact,'base64').toString(),text);
    assert.equal(isCurrent(file,report),false);
  }
  assert.equal(parse(source('<=').replace('quota','quota0')),null);
  fs.writeFileSync(file,'x'.repeat(4097)); assert.equal(checkArtifact(file).reason,'artifact-too-large');
});
test('missing solver never proves the target and equal bytes cannot approve a rejected report', t => {
  const file=fixture(t); fs.writeFileSync(file,source('<='));
  const report=checkArtifact(file,{z3:{code:'FV_Z3_MISSING'}});
  assert.equal(report.status,'unavailable'); assert.equal(isCurrent(file,report),false);
  assert.equal(isCurrent(file,{}),false);
});
