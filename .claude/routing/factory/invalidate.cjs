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
