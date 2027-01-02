'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const {checkReservation,replay}=require('../formal/synthesis/reservation-check.cjs');
const {bindVerified}=require('../formal/synthesis/translation.cjs');
const source=op=>`module.exports = (consumed, reserved, quota, limit) => consumed + reserved + quota ${op} limit;\n`;
test('real solver checks full bounded ledger domain and detects boundary comparison mutation',()=>{
 const good=checkReservation({op:'le'}), mutant=checkReservation({op:'lt'});
 assert.equal(good.status,'equivalent-in-domain'); assert.match(good.formula,/1000000/);
 assert.equal(mutant.status,'counterexample'); assert.equal(mutant.expected,true); assert.equal(mutant.actual,false);
 for (const x of [{consumed:1000000,reserved:0,quota:0,limit:1000000},{consumed:0,reserved:999999,quota:1,limit:1000000},{consumed:500000,reserved:500000,quota:1000000,limit:1000000}]) {
   const goodResult=replay(x,{op:'le'}); assert.equal(goodResult.actual,goodResult.expected);
 }
 assert.deepEqual(replay({consumed:0,reserved:0,quota:0,limit:0},{op:'lt'}),{expected:true,actual:false});
 assert.deepEqual(replay({consumed:0,reserved:999999,quota:1,limit:1000000},{op:'lt'}),{expected:true,actual:false});
});
test('bound evaluator uses verified in-memory snapshot after replacement or deletion',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'f0502-bound-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'artifact.cjs'); fs.writeFileSync(file,source('<='));
 const bound=bindVerified(file), input={consumed:0,reserved:999999,quota:1,limit:1000000};
 fs.writeFileSync(file,source('<')); assert.equal(bound.evaluate(input),true); assert.throws(()=>bindVerified(file),/non verificato/);
 fs.writeFileSync(file,'process.exit(1)'); assert.equal(bound.evaluate(input),true); assert.throws(()=>bindVerified(file),/non verificato/);
 fs.unlinkSync(file); assert.equal(bound.evaluate(input),true);
 assert.throws(()=>bound.evaluate({...input,reserved:1000001}),/Input/);
 assert.throws(()=>bound.evaluate({...input,consumed:2}),/dominio/);
 assert.throws(()=>bindVerified(path.join(dir,'missing')));
});
