'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {decode,execute,createReplayStore} = require('../formal/synthesis/replay.cjs');
const {checkBudget} = require('../formal/synthesis/check.cjs');
const dir = path.join(__dirname,'fixtures/synthesis');
const crypto = require('node:crypto');
const fixture = (name, run, sha256) => {
 const bytes = fs.readFileSync(path.join(dir, name + '.cjs'));
 assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), sha256);
 return {run, sha256};
};
const strict = fixture('strict', require('./fixtures/synthesis/strict.cjs'), '07723ffc8ad34ce250e5f186cc6f3a1aeb5cfe84e664105c2e5582c2c83e4949');
const fixed = fixture('inclusive', require('./fixtures/synthesis/inclusive.cjs'), '08b3917f478c26456d9776ae083dc4e9b06783cdda3595b8eb84246b2aa76734');
const encode = e => `sat\n((v_consumed ${e.consumed}) (v_limit ${e.limit}) (v_quota ${e.quota}) (v_reserved ${e.reserved}) (v_suspended ${e.suspended}))`;
test('real Z3 model becomes red strict and green inclusive artifact regression', () => {
 const c = {op:'lt',left:['consumed','quota','reserved'],right:['limit']};
 const found = checkBudget(c); assert.equal(found.status,'sat');
 const store = createReplayStore(), r = store.ingest(found.model,strict);
 assert.equal(r.status,'counterexample'); assert.deepEqual(execute(r.input,strict.run),{expected:true,actual:false});
 assert.deepEqual(execute(r.input,fixed.run),{expected:true,actual:true});
 assert.equal(store.ingest(found.model,strict).duplicate,true);
 assert.equal(store.regressions().length,1);
 assert.equal(checkBudget({...c,op:'le'}).status,'unsat');
});
test('spurious and invalid models are quarantined and never alter regression specification', () => {
 const store = createReplayStore(), input = {consumed:0,limit:0,quota:0,reserved:0,suspended:false};
 assert.equal(store.ingest(encode(input),fixed).status,'spurious');
 assert.equal(store.ingest('x'.repeat(1025),strict).status,'spurious');
 assert.equal(store.review().length,2); assert.deepEqual(store.regressions(),[]);
 assert.throws(()=>decode(encode({...input,limit:9007199254740992})));
 assert.throws(()=>decode(encode({...input,suspended:'maybe'})));
 assert.throws(()=>decode(encode({...input,limit:9007199254740991,quota:1})));
});
