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

test('fixture ICM: file reali, specifica canonica e dipendenze dichiarate', t => {
 const { projectSnapshot, diagnoseProject } = require('../.claude/routing/factory/invalidate.cjs');
 const { loadRun, check, valid } = require('../.claude/routing/icm.cjs');
 const root = fs.mkdtempSync(path.join(os.tmpdir(), 'f0603-project-')); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
 const write = (p, value) => fs.writeFileSync(path.join(root, p), value);
 const spec = { schemaVersion: 1, inputs: [], initialState: [], operations: ['reserve'], postconditions: [], frame: [], termination: { op: 'nat', value: 0 }, notes: 'prima' };
 write('spec.json', JSON.stringify(spec)); write('independent.json', JSON.stringify(spec)); write('contract.md', 'contratto'); write('other.txt', 'altro'); write('out-a', 'a'); write('out-b', 'b'); write('out-c', 'c');
 const stage = (id, inputs, dependsOn) => ({ id, contract: 'contract.md', inputs, outputs: ['out-' + id], dependsOn, verify: { command: process.execPath, args: ['-e', 'process.exit(0)'] } });
 write('run.json', JSON.stringify({ version: 1, runId: 'fixture', stages: [stage('a', ['spec.json'], []), stage('b', [], ['a']), stage('c', ['other.txt', 'independent.json'], [])] }));
 const binding = [{ property: 'limit', specification: 'spec.json', stages: ['a', 'b'] }, { property: 'independent', specification: 'independent.json', stages: ['c'] }];
 // Two specifications and their input sets are explicitly separate; b depends on a.
 const snap = () => projectSnapshot(root, 'run.json', binding), before = snap(), file = path.join(root, 'index.json');
 write('index.json', JSON.stringify(before.index));
 check(loadRun(root, 'run.json'), 'a'); assert.equal(valid(loadRun(root, 'run.json'), 'a').ok, true);
 spec.notes = 'dopo'; write('spec.json', JSON.stringify(spec, null, 2));
 assert.deepEqual(diagnoseProject(file, before, snap()), { fullRecompute: false, stale: [] });
 assert.equal(valid(loadRun(root, 'run.json'), 'a').ok, false); // ICM hashes raw bytes.
 spec.termination.value = 1; write('spec.json', JSON.stringify(spec));
 const semantic = diagnoseProject(file, before, snap());
 assert.equal(semantic.fullRecompute, false); assert.ok(semantic.stale.includes('property:limit')); assert.ok(semantic.stale.includes('proof:a')); assert.ok(semantic.stale.includes('proof:b')); assert.ok(!semantic.stale.includes('proof:c'));
 spec.termination.value = 0; write('spec.json', JSON.stringify(spec)); write('other.txt', 'modificato');
 assert.deepEqual(diagnoseProject(file, before, snap()).stale, ['input:other.txt', 'proof:c', 'task:c']);
 fs.unlinkSync(file); assert.equal(diagnoseProject(file, before, snap()).fullRecompute, true);
 write('index.json', JSON.stringify(before.index)); const bad = JSON.parse(fs.readFileSync(file)); bad.inverse['input:other.txt'] = []; write('index.json', JSON.stringify(bad));
 assert.equal(diagnoseProject(file, before, snap()).fullRecompute, true);
});
