'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const inventory = fs.readFileSync('formal/synthesis/inventario.md', 'utf8');
const lean = fs.readFileSync('formal/lean/Caronte/Budget.lean', 'utf8');
const budget = fs.readFileSync('.claude/routing/formal/budget.cjs', 'utf8');
const criteria = require('../formal/criteria/properties.json').properties;
test('F00.01: quattro teoremi esistenti, ciascuno scoperto e con responsabile proposto', () => {
  const table = inventory.split('## Tracciabilità F00.01')[1];
  for (const name of ['inv_from_empty', 'admit_bound', 'retry_idem', 'settle_within']) {
    assert.match(lean, new RegExp(`theorem ${name}\\b`));
    const row = table.split('\n').find(line => line.startsWith(`| \`${name}\` |`));
    assert.ok(row, name); assert.match(row, /\*\*scoperto\*\*/); assert.match(row, /responsabile proposto/);
    for (const label of ['teorema', 'tests/', 'nessuna osservazione provider']) assert.ok(row.includes(label), `${name}: ${label}`);
  }
  for (const name of ['reserve', 'settle', 'measure']) assert.match(budget, new RegExp(`function ${name}\\(`));
  assert.ok(criteria.T01 && criteria.T02);
  for (const word of ['digest', 'campioni', 'Freschezza', 'ICM locale']) assert.ok(inventory.includes(word));
});
