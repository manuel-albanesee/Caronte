'use strict';
// Interprete ristretto: interi naturali limitati, somme esatte e confronto.
const names = ['consumed', 'reserved', 'quota', 'limit'];
function evaluate(ast, input) {
  if (!input || Object.getPrototypeOf(input) !== Object.prototype || Object.keys(input).sort().join(',') !== [...names].sort().join(',')) throw Error('Input non valido');
  const values = Object.create(null);
  for (const name of names) {
    const descriptor = Object.getOwnPropertyDescriptor(input, name);
    if (!descriptor || !Object.hasOwn(descriptor, 'value') || !Number.isSafeInteger(descriptor.value) || descriptor.value < 0 || descriptor.value > 1000000) throw Error('Input non valido');
    values[name] = descriptor.value;
  }
  Object.freeze(values);
  let visited = 0;
  function go(node, depth) {
    if (++visited > 64 || depth > 8 || !node || Object.getPrototypeOf(node) !== Object.prototype || Object.getOwnPropertySymbols(node).length) throw Error('AST non valido');
    for (const key of Reflect.ownKeys(node)) if (!Object.hasOwn(Object.getOwnPropertyDescriptor(node, key), 'value')) throw Error('AST non valido');
    if (!Object.hasOwn(node, 'op')) throw Error('AST non valido');
    if (node.op === 'var' && Object.keys(node).sort().join(',') === 'name,op' && names.includes(node.name)) return values[node.name];
    if (['add', 'le', 'lt'].includes(node.op) && Object.keys(node).sort().join(',') === 'left,op,right') {
      const a = go(node.left, depth + 1), b = go(node.right, depth + 1);
      if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b)) throw Error('Tipo non valido');
      if (node.op === 'add') { const n = a + b; if (!Number.isSafeInteger(n)) throw Error('Overflow'); return n; }
      return node.op === 'le' ? a <= b : a < b;
    }
    throw Error('AST non valido');
  }
  const result = go(ast, 0); if (typeof result !== 'boolean') throw Error('Risultato non booleano'); return result;
}
module.exports = { evaluate };
