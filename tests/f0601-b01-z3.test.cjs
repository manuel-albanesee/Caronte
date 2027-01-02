'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const {locateZ3} = require('../.claude/routing/formal/z3.cjs');
const {expected,query,recheck} = require('../formal/synthesis/b01-evidence.cjs');
test('B01: Z3 reale ricontrolla specifica canonica e individua soglia mutante', () => {
 const z=locateZ3(); assert.ok(z.file, JSON.stringify(z));
 const spec=JSON.stringify(expected), yes=JSON.stringify({op:'le'}), mutant=JSON.stringify({op:'lt'});
 assert.equal(recheck(spec,yes,'B01.threshold',z.file).status,'verified');
 assert.equal(recheck(spec,mutant,'B01.threshold',z.file).status,'refuted');
 assert.throws(()=>query(spec,yes,'untrusted'));
 const wrong=structuredClone(expected); wrong.postconditions[0].op='lt'; assert.throws(()=>query(JSON.stringify(wrong),yes,'B01.threshold'));
});
