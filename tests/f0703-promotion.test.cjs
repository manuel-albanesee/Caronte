'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { locateZ3, runZ3 } = require('../.claude/routing/formal/z3.cjs');
const { candidate, simulate, publication } = require('../formal/experiments/strategy/pilot.cjs');
const { catalog } = require('../.claude/routing/factory/catalog.cjs');
test('F07.03: riuso e revoca nella sola simulazione locale', () => {
 const before = JSON.stringify(catalog), c = candidate(), pilot = simulate();
 assert.equal(c.sourceId, 'interval-v1'); assert.deepEqual(c.hypothesis, ['safe-integers', 'ordered-bounds']);
 for (const [value, expected] of [[-1,false],[0,true],[10,true],[11,false],[Number.MAX_SAFE_INTEGER,false]]) assert.equal(pilot.evaluate({lower:0,upper:10,value},1), expected);
 assert.throws(() => pilot.evaluate({lower:1,upper:0,value:0},1));
 assert.throws(() => pilot.evaluate({lower:0,upper:1,value:0},2));
 assert.equal(publication({ approved: true }).allowed, false);
 assert.deepEqual(pilot.withdraw(), { fullRecompute:false, stale:['reused-proof','reused-task','strategy'] });
 assert.throws(() => pilot.evaluate({lower:0,upper:1,value:0},1)); assert.equal(JSON.stringify(catalog), before);
});
test('F07.03: Z3 reale confronto intervallo e mutante sui bordi', () => {
 const z3 = locateZ3();
 assert.ok(z3.file, 'Z3 non disponibile o alterato: ' + JSON.stringify(z3));
 const run = text => { const r = runZ3(z3.file, text, 5000); assert.equal(r.status,0, r.stderr); return r.stdout.trim(); };
 const declarations = '(declare-const x Int)(declare-const lo Int)(declare-const hi Int)(assert (<= lo hi))';
 // Insieme intero matematico più ampio della rappresentazione JS sicura.
 assert.equal(run(`${declarations}(assert (xor (and (<= lo x) (<= x hi)) (and (>= x lo) (>= hi x))))(check-sat)`), 'unsat');
 assert.equal(run(`${declarations}(assert (= x lo))(assert (xor (and (<= lo x) (<= x hi)) (and (< lo x) (<= x hi))))(check-sat)`), 'sat');
});
