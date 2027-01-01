'use strict';
// Interprete sperimentale: solo AST puri, nessuna coercizione o chiamata nell'AST.
const names = Object.freeze(['consumed', 'reserved', 'quota', 'limit']);
const MAX_INPUT = 1000000, MAX_NODES = 64, MAX_DEPTH = 8;
function fields(object, expected, message) {
  if (!object || Object.getPrototypeOf(object) !== Object.prototype) throw Error(message);
  const keys = Reflect.ownKeys(object);
  if (keys.length !== expected.length || keys.some(k => typeof k !== 'string' || !expected.includes(k))) throw Error(message);
  const result = Object.create(null);
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(object, key);
    if (!descriptor || !Object.hasOwn(descriptor, 'value') || !descriptor.enumerable) throw Error(message);
    result[key] = descriptor.value;
  }
  return result;
}
function snapshot(input) {
  const source = fields(input, names, 'Input non valido'), values = Object.create(null);
  for (const name of names) {
    const value = source[name];
    if (!Number.isSafeInteger(value) || value < 0 || value > MAX_INPUT) throw Error('Input non valido');
    values[name] = value;
  }
  return Object.freeze(values);
}
function validate(ast) {
  let visited = 0;
  function copy(node, depth) {
    if (++visited > MAX_NODES || depth > MAX_DEPTH || !node || Object.getPrototypeOf(node) !== Object.prototype) throw Error('AST non valido');
    const opDescriptor = Object.getOwnPropertyDescriptor(node, 'op');
    if (!opDescriptor || !Object.hasOwn(opDescriptor, 'value')) throw Error('AST non valido');
    const op = opDescriptor.value;
    if (op === 'var') {
      const x = fields(node, ['op', 'name'], 'AST non valido');
      if (!names.includes(x.name)) throw Error('AST non valido');
      return {type:'nat', node:Object.freeze({op, name:x.name})};
    }
    if (!['add', 'le', 'lt'].includes(op)) throw Error('AST non valido');
    const x = fields(node, ['op', 'left', 'right'], 'AST non valido');
    const left = copy(x.left, depth + 1), right = copy(x.right, depth + 1);
    if (left.type !== 'nat' || right.type !== 'nat') throw Error('Tipo non valido');
    return {type:op === 'add' ? 'nat' : 'bool', node:Object.freeze({op, left:left.node, right:right.node})};
  }
  const result = copy(ast, 0);
  if (result.type !== 'bool') throw Error('Risultato non booleano');
  return result.node;
}
function evaluate(ast, input) {
  const tree = validate(ast), values = snapshot(input);
  function go(node) {
    if (node.op === 'var') return values[node.name];
    const a = go(node.left), b = go(node.right);
    if (node.op === 'add') {
      const value = a + b;
      if (!Number.isSafeInteger(value)) throw Error('Overflow');
      return value;
    }
    return node.op === 'le' ? a <= b : a < b;
  }
  return go(tree);
}
module.exports = { evaluate, validate };
