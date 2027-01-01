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
