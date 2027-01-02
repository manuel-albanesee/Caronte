'use strict';
const { canonicalize } = require('../formal/config.cjs');
function canonicalSpecification(json) { return canonicalize(JSON.parse(json)); }
function reverseIndex(nodes) {
 if (!Array.isArray(nodes)) throw Error('Indice non valido');
 const map = new Map(), ids = new Set(nodes.map(n => n.id));
 if (ids.size !== nodes.length || nodes.some(n => !n || typeof n.id !== 'string' || !n.id || !Array.isArray(n.dependsOn) || n.dependsOn.some(d => !ids.has(d)))) throw Error('Indice non valido');
 const visiting = new Set(), done = new Set(), byId = new Map(nodes.map(n => [n.id, n]));
 function visit(id) { if (visiting.has(id)) throw Error('Ciclo nell’indice'); if (done.has(id)) return; visiting.add(id); for (const dep of byId.get(id).dependsOn) visit(dep); visiting.delete(id); done.add(id); }
 for (const id of ids) visit(id);
 for (const id of ids) map.set(id, []);
 for (const n of nodes) for (const d of n.dependsOn) map.get(d).push(n.id);
 return map;
}
function invalidate(nodes, changed) {
 let index; try { index = reverseIndex(nodes); if (!Array.isArray(changed) || changed.some(id => !index.has(id))) throw Error(); }
 catch { return { fullRecompute: true, stale: Array.isArray(nodes) ? nodes.map(n => n?.id).filter(x => typeof x === 'string').sort() : [] }; }
 const stale = new Set(changed), queue = [...changed];
 while (queue.length) for (const id of index.get(queue.shift())) if (!stale.has(id)) { stale.add(id); queue.push(id); }
 return { fullRecompute: false, stale: [...stale].sort() };
}
module.exports = { canonicalSpecification, reverseIndex, invalidate };

// Il file è un acceleratore diagnostico: la fonte del grafo resta esterna.
const fs = require('node:fs');
const { parseStrictJson } = require('../formal/config.cjs');
const KINDS = new Set(['input', 'specification', 'property', 'task', 'proof']);
function normalGraph(nodes) {
 if (!Array.isArray(nodes) || !nodes.length || nodes.some(n => !n || !KINDS.has(n.kind) || Object.keys(n).sort().join() !== 'dependsOn,id,kind' || new Set(n.dependsOn || []).size !== (n.dependsOn || []).length)) throw Error('Grafo incompleto');
 reverseIndex(nodes);
 return nodes.map(n => ({ id: n.id, kind: n.kind, dependsOn: [...n.dependsOn].sort() })).sort((a, b) => a.id.localeCompare(b.id));
}
function indexDocument(nodes) {
 const graph = normalGraph(nodes), inverse = reverseIndex(graph);
 return { version: 1, nodes: graph, inverse: Object.fromEntries([...inverse].map(([key, value]) => [key, value.sort()])) };
}
function invalidatePersisted(file, expectedNodes, changed) {
 try {
  const expected = indexDocument(expectedNodes);
  const info = fs.lstatSync(file);
  if (!info.isFile() || info.isSymbolicLink() || info.size > 1048576) throw Error('Indice non valido');
  const parsed = parseStrictJson(fs.readFileSync(file, 'utf8'), { maxBytes: 1048576, maxDepth: 20 });
  if (!parsed.ok || canonicalize(parsed.value) !== canonicalize(expected)) throw Error('Indice incoerente');
  return invalidate(expected.nodes, changed);
 } catch {
  return { fullRecompute: true, stale: Array.isArray(expectedNodes) ? expectedNodes.map(n => n?.id).filter(x => typeof x === 'string').sort() : [] };
 }
}
module.exports.indexDocument = indexDocument;
module.exports.invalidatePersisted = invalidatePersisted;

// Diagnostic only. Callers must supply the complete property-to-stage mapping;
// ICM remains authoritative for its own raw-byte stamps and verification rules.
function projectSnapshot(root, manifest, bindings) {
 const { loadRun, filePath } = require('../icm.cjs');
 const { parseSpec } = require('../../../formal/synthesis/spec.cjs');
 const { createHash } = require('node:crypto');
 const run = loadRun(root, manifest);
 if (!Array.isArray(bindings) || !bindings.length) throw Error('Mappatura proprietà mancante');
 const stageIds = new Set(run.data.stages.map(s => s.id));
 const props = new Set(), specs = new Set();
 for (const b of bindings) {
  if (!b || typeof b.property !== 'string' || !/^[\w.-]+$/.test(b.property) || props.has(b.property) || typeof b.specification !== 'string' || !Array.isArray(b.stages) || !b.stages.length || new Set(b.stages).size !== b.stages.length || b.stages.some(s => !stageIds.has(s))) throw Error('Mappatura proprietà non valida');
  props.add(b.property); specs.add(b.specification);
 }
 if ([...stageIds].some(id => !bindings.some(b => b.stages.includes(id)))) throw Error('Fase senza proprietà');
 const nodes = [], values = Object.create(null), inputs = new Set();
 for (const s of run.data.stages) for (const p of [s.contract, ...s.inputs]) inputs.add(p);
 for (const p of specs) if (!inputs.has(p)) throw Error('Specifica non dichiarata come input ICM');
 for (const p of [...inputs].sort()) {
  const id = (specs.has(p) ? 'spec:' : 'input:') + p;
  const bytes = fs.readFileSync(filePath(run.root, p, true));
  values[id] = specs.has(p) ? parseSpec(bytes.toString('utf8')).digest : createHash('sha256').update(bytes).digest('hex');
  nodes.push({ id, kind: specs.has(p) ? 'specification' : 'input', dependsOn: [] });
 }
 for (const b of bindings) nodes.push({ id: 'property:' + b.property, kind: 'property', dependsOn: ['spec:' + b.specification] });
 for (const s of run.data.stages) {
  const deps = [...new Set([...[s.contract, ...s.inputs].map(p => (specs.has(p) ? 'spec:' : 'input:') + p), ...bindings.filter(b => b.stages.includes(s.id)).map(b => 'property:' + b.property), ...s.dependsOn.map(d => 'proof:' + d)])];
  nodes.push({ id: 'task:' + s.id, kind: 'task', dependsOn: deps });
  nodes.push({ id: 'proof:' + s.id, kind: 'proof', dependsOn: ['task:' + s.id] });
 }
 return { index: indexDocument(nodes), values, manifestDigest: require('../formal/config.cjs').digestOf(run.data) };
}
function diagnoseProject(indexFile, previous, current) {
 const full = () => ({ fullRecompute: true, stale: (current?.index?.nodes || []).map(n => n.id).sort() });
 try {
  if (!previous || !current || previous.manifestDigest !== current.manifestDigest || canonicalize(previous.index) !== canonicalize(current.index) || canonicalize(Object.keys(previous.values).sort()) !== canonicalize(Object.keys(current.values).sort())) return full();
  const changed = Object.keys(current.values).filter(k => previous.values[k] !== current.values[k]);
  return invalidatePersisted(indexFile, current.index.nodes, changed);
 } catch { return full(); }
}
module.exports.projectSnapshot = projectSnapshot;
module.exports.diagnoseProject = diagnoseProject;
