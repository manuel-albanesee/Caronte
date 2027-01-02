'use strict';
// Il rapporto finale non può divergere dal registro delle proprietà.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const report = fs.readFileSync(path.join(ROOT, 'docs', 'Caronte_Verifica_formale_Rapporto.md'), 'utf8').replace(/\r\n/g, '\n');
const { properties } = JSON.parse(fs.readFileSync(path.join(ROOT, 'formal', 'properties.json'), 'utf8'));
const rows = prefix => report.split('\n').filter(line => new RegExp('^\\| ' + prefix + '\\d\\d \\|').test(line)).map(line => line.slice(2, -2).split(' | '));
const base = file => path.basename(file, '.test.cjs');

test('la tabella dei casi coincide con formal/properties.json, da T01 a T32 senza doppioni', () => {
  const cases = new Map();
  for (const [property, { casi = {} }] of Object.entries(properties)) {
    for (const [id, tests] of Object.entries(casi)) {
      const entry = cases.get(id) ?? { properties: new Set(), tests: 0, files: new Set() };
      cases.set(id, entry);
      entry.properties.add(property);
      entry.tests += tests.length;
      for (const { file } of tests) entry.files.add(base(file));
    }
  }
  const expected = [...cases.keys()].sort().map(id => {
    const entry = cases.get(id);
    return [id, [...entry.properties].join(', '), String(entry.tests), [...entry.files].join(', ')];
  });
  const original = expected.filter(([id]) => /^T\d\d$/.test(id));
  assert.deepEqual(rows('T'), original);
  assert.deepEqual(original.map(([id]) => id), Array.from({ length: 32 }, (_, i) => 'T' + String(i + 1).padStart(2, '0')));
  const extra = expected.filter(([id]) => !/^T\d\d$/.test(id));
  assert.deepEqual(extra, [['M07_04', 'F02', '5', 'dispatch-traces, m02-dispatch']]);
  const extraRows = report.split('\n').filter(line => /^\| M07_04 \|/.test(line)).map(line => line.slice(2, -2).split(' | '));
  assert.deepEqual(extraRows, extra);
});

test('ogni proprietà del registro ha una riga e un esito', () => {
  const ids = Object.keys(properties).sort();
  assert.deepEqual(rows('F').map(([id]) => id), ids);
  assert.ok(report.includes(`${ids.length} proprietà su ${ids.length}`));
});

test('il rapporto dichiara ciò che non è qualificato e non ha segnaposto', () => {
  for (const text of ['sessione reale di Claude Code', 'Sandlock', 'MXC', 'non qualificati', '`install()`']) assert.ok(report.includes(text), text);
  assert.doesNotMatch(report, /@@|TODO/);
});
