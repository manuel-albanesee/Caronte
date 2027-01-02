'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { recheckBooleanProof } = require('../formal/synthesis/boolean-proof.cjs');
const v = name => ({op:'var',name});
test('verifica esaustiva indipendente e controesempio', () => {
 assert.deepEqual(recheckBooleanProof({op:'implies',left:v('a'),right:v('a')}), {valid:true,assignments:2});
 assert.deepEqual(recheckBooleanProof({op:'and',left:v('a'),right:v('b')}), {valid:false,counterexample:{a:false,b:false}});
 assert.throws(() => recheckBooleanProof({op:'eval',code:'true'}));
 let f=v('v0'); for(let i=1;i<13;i++) f={op:'or',left:f,right:v('v'+i)};
 assert.throws(() => recheckBooleanProof(f), /troppe/);
});
