'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const dir = path.join(__dirname, '..', 'formal', 'tla');
const table = JSON.parse(fs.readFileSync(path.join(dir, 'cases.json'), 'utf8'));
const cases = table.cases;

test('29 id unici', () => {
  assert.equal(cases.length, 29);
  assert.equal(new Set(cases.map((c) => c.id)).size, 29);
});

test('ogni cfg e ogni modulo dei casi esiste', () => {
  for (const c of cases) {
    assert.ok(fs.existsSync(path.join(dir, `${c.id}.cfg`)), c.id);
    assert.ok(fs.existsSync(path.join(dir, c.module)), c.module);
  }
});

test('ogni cfg della cartella e citato da un caso', () => {
  const ids = new Set(cases.map((c) => `${c.id}.cfg`));
  const cfgs = fs.readdirSync(dir).filter((f) => f.endsWith('.cfg'));
  assert.equal(cfgs.length, 29);
  for (const f of cfgs) assert.ok(ids.has(f), f);
});

test('exit in 0, 12, 13', () => {
  for (const c of cases) assert.ok([0, 12, 13].includes(c.exit), c.id);
});

test('tipo coerente con id ed exit', () => {
  for (const c of cases) {
    let atteso = c.exit === 0 ? 'regge' : 'mutante';
    if (/^(AB_)?PROBE_/.test(c.id)) atteso = 'raggiungibilita';
    assert.equal(c.tipo, atteso, c.id);
  }
});

test('ogni caso usa il modulo previsto', () => {
  for (const c of cases) {
    let expected = 'Lifecycle.tla';
    if (c.id.startsWith('AB_')) expected = 'ApplyBoundary.tla';
    if (c.id.startsWith('SCHEDULE')) expected = 'ScheduleLifecycle.tla';
    assert.equal(c.module, expected, c.id);
  }
});

test('marcatore non vuoto', () => {
  for (const c of cases) assert.ok(typeof c.marker === 'string' && c.marker.length > 0, c.id);
});
