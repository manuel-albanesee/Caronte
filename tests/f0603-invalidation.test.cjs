'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { canonicalSpecification, indexDocument, invalidatePersisted } = require('../.claude/routing/factory/invalidate.cjs');
// La specifica indipendente non legge la soglia e non condivide dipendenze.
const graph = [
 { id: 'threshold', kind: 'input', dependsOn: [] },
 { id: 'spec-limit', kind: 'specification', dependsOn: ['threshold'] },
 { id: 'property-limit', kind: 'property', dependsOn: ['spec-limit'] },
 { id: 'task-limit', kind: 'task', dependsOn: ['property-limit'] },
 { id: 'proof-limit', kind: 'proof', dependsOn: ['task-limit', 'property-limit'] },
 { id: 'spec-independent', kind: 'specification', dependsOn: [] },
 { id: 'proof-independent', kind: 'proof', dependsOn: ['spec-independent'] },
];
test('F06.03: soglia invalida la catena, ramo indipendente separato', t => {
 const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'f0603-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
 const index = path.join(dir, 'index.json'); fs.writeFileSync(index, JSON.stringify(indexDocument(graph)));
 assert.deepEqual(invalidatePersisted(index, graph, ['threshold']), { fullRecompute: false, stale: ['proof-limit', 'property-limit', 'spec-limit', 'task-limit', 'threshold'] });
 assert.equal(canonicalSpecification('{"limit":3,"unit":"ms"}'), canonicalSpecification('{ "unit": "ms", "limit": 3 }'));
 assert.notEqual(canonicalSpecification('{"limit":3}'), canonicalSpecification('{"limit":4}'));
});
test('F06.03: indice assente, alterato, incoerente o link impone ricalcolo completo', t => {
 const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'f0603-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
 const file = path.join(dir, 'index.json');
 assert.equal(invalidatePersisted(file, graph, ['threshold']).fullRecompute, true);
 const doc = indexDocument(graph); doc.inverse.threshold = [];
 fs.writeFileSync(file, JSON.stringify(doc)); assert.equal(invalidatePersisted(file, graph, ['threshold']).fullRecompute, true);
 fs.writeFileSync(file, JSON.stringify(indexDocument(graph))); assert.equal(invalidatePersisted(file, graph, ['unknown']).fullRecompute, true);
 const changed = structuredClone(graph); changed[1].dependsOn = []; assert.equal(invalidatePersisted(file, changed, ['threshold']).fullRecompute, true);
 fs.unlinkSync(file); fs.symlinkSync('/etc/passwd', file); assert.equal(invalidatePersisted(file, graph, ['threshold']).fullRecompute, true);
 assert.equal(invalidatePersisted(file, null, ['threshold']).fullRecompute, true);
});
