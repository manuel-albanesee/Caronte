'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), crypto = require('node:crypto'), { spawnSync } = require('node:child_process');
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
test('F07.03: Z3 reale confronto intervallo e mutante sui bordi', { skip: !process.env.F0703_Z3 && 'Z3 reale non configurato' }, () => {
 const file = process.env.F0703_Z3;
 assert.equal(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'), '4c13bd5b2526453ba7f88ffd852bbaec80a8132638cbe60ed3463dbc98952711');
 const run = text => { const r = spawnSync(file, ['-smt2','-in'], { input:text, encoding:'utf8', timeout:5000 }); assert.equal(r.status,0, r.stderr); return r.stdout.trim(); };
 const declarations = '(declare-const x Int)(declare-const lo Int)(declare-const hi Int)(assert (<= lo hi))';
 // Insieme intero matematico più ampio della rappresentazione JS sicura.
 assert.equal(run(`${declarations}(assert (xor (and (<= lo x) (<= x hi)) (and (>= x lo) (>= hi x))))(check-sat)`), 'unsat');
 assert.equal(run(`${declarations}(assert (= x lo))(assert (xor (and (<= lo x) (<= x hi)) (and (< lo x) (<= x hi))))(check-sat)`), 'sat');
});
