'use strict';
// Linguaggio sperimentale di specifica: dati JSON, mai codice eseguibile.
const { parseStrictJson, canonicalize, digestOf } = require('../../.claude/routing/formal/config.cjs');
const IDENT = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const MAX_NAT = Number.MAX_SAFE_INTEGER;
const plain = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const fields = (value, names) => plain(value) && Object.keys(value).every(key => names.includes(key));
function fail(reason) { throw Object.assign(Error(reason), { code: 'FV_SPEC_INVALID' }); }
function typeOf(expr, env, depth = 0) {
  if (depth > 32 || !plain(expr) || typeof expr.op !== 'string') return fail('Espressione non valida o troppo profonda.');
  if (expr.op === 'var') {
    if (!fields(expr, ['op', 'name']) || typeof expr.name !== 'string' || !Object.hasOwn(env, expr.name)) return fail('Nome irrisolto.');
    return env[expr.name];
  }
  if (expr.op === 'nat') {
    if (!fields(expr, ['op', 'value']) || !Number.isSafeInteger(expr.value) || expr.value < 0 || expr.value > MAX_NAT) return fail('Naturale non valido.');
    return 'nat';
  }
  if (expr.op === 'bool') {
    if (!fields(expr, ['op', 'value']) || typeof expr.value !== 'boolean') return fail('Booleano non valido.');
    return 'bool';
  }
  const signatures = { add: ['nat', 'nat', 'nat'], lt: ['nat', 'nat', 'bool'], le: ['nat', 'nat', 'bool'], eq: ['nat', 'nat', 'bool'], and: ['bool', 'bool', 'bool'], implies: ['bool', 'bool', 'bool'] };
  if (!Object.hasOwn(signatures, expr.op) || !fields(expr, ['op', 'left', 'right'])) return fail('Operatore sconosciuto.');
  const [left, right, result] = signatures[expr.op];
  if (typeOf(expr.left, env, depth + 1) !== left || typeOf(expr.right, env, depth + 1) !== right) return fail('Tipo errato.');
  return result;
}
function declarations(items, env) {
  if (!Array.isArray(items) || items.length > 128) return fail('Dichiarazioni non valide.');
  for (const item of items) {
    if (!fields(item, ['name', 'type']) || typeof item.name !== 'string' || !IDENT.test(item.name) || !['nat', 'bool'].includes(item.type) || Object.hasOwn(env, item.name)) return fail('Dichiarazione non valida.');
    env[item.name] = item.type;
  }
}
function parseSpec(raw) {
  if (typeof raw !== 'string') return fail('La specifica deve essere JSON.');
  const parsed = parseStrictJson(raw, { maxBytes: 262144, maxDepth: 40 });
  if (!parsed.ok) return fail('JSON non valido.');
  const spec = parsed.value;
  if (!fields(spec, ['schemaVersion', 'inputs', 'initialState', 'operations', 'postconditions', 'frame', 'termination', 'notes']) || spec.schemaVersion !== 1) return fail('Schema non valido.');
  const env = Object.create(null);
  declarations(spec.inputs, env); declarations(spec.initialState, env);
  if (!Array.isArray(spec.operations) || !Array.isArray(spec.postconditions) || !Array.isArray(spec.frame) || spec.operations.length > 128 || spec.postconditions.length > 128 || spec.frame.length > 128) return fail('Sezioni non valide.');
  for (const name of spec.operations) if (typeof name !== 'string' || !IDENT.test(name)) return fail('Operazione non valida.');
  const stateNames = new Set(spec.initialState.map(item => item.name));
  for (const name of spec.frame) if (typeof name !== 'string' || !stateNames.has(name)) return fail('Frame non valido.');
  for (const clause of spec.postconditions) if (typeOf(clause, env) !== 'bool') return fail('Postcondizione non booleana.');
  if (typeOf(spec.termination, env) !== 'nat') return fail('Misura non naturale.');
  const { notes, ...semantic } = spec;
  const canonical = canonicalize(semantic);
  return { spec: JSON.parse(canonical), canonical, digest: digestOf(semantic) };
}
module.exports = { parseSpec };
