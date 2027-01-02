'use strict';
// Exhaustive checker for a deliberately small propositional language. It does
// not establish that a formula encodes a specification or implementation.
function recheckBooleanProof(formula) {
 const vars = new Set(); let count = 0;
 function validate(node, depth) {
  if (!node || typeof node !== 'object' || Array.isArray(node) || depth > 64 || ++count > 2048) throw Error('formula non valida');
  const keys = Object.keys(node).sort().join(',');
  if (node.op === 'var' && keys === 'name,op' && typeof node.name === 'string' && /^[a-z][a-z0-9_]{0,31}$/.test(node.name)) { vars.add(node.name); return; }
  if (node.op === 'not' && keys === 'arg,op') return validate(node.arg, depth + 1);
  if (['and','or','implies','eq'].includes(node.op) && keys === 'left,op,right') { validate(node.left, depth + 1); validate(node.right, depth + 1); return; }
  throw Error('formula non valida');
 }
 validate(formula, 0); if (vars.size > 12) throw Error('troppe variabili');
 const names = [...vars].sort();
 function evalNode(n, env) {
  if (n.op === 'var') return env[n.name];
  if (n.op === 'not') return !evalNode(n.arg, env);
  const a = evalNode(n.left, env), b = evalNode(n.right, env);
  if (n.op === 'and') return a && b;
  if (n.op === 'or') return a || b;
  if (n.op === 'implies') return !a || b;
  return a === b;
 }
 for (let mask = 0; mask < 2 ** names.length; mask++) {
  const env = Object.fromEntries(names.map((name, i) => [name, Boolean(mask & (1 << i))]));
  if (!evalNode(formula, env)) return { valid: false, counterexample: env };
 }
 return { valid: true, assignments: 2 ** names.length };
}
module.exports = { recheckBooleanProof };
