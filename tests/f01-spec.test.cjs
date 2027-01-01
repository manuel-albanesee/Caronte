'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseSpec } = require('../formal/synthesis/spec.cjs');
const spec = () => ({ schemaVersion: 1, inputs: [{ name: 'quota', type: 'nat' }], initialState: [{ name: 'limit', type: 'nat' }], operations: ['reserve'], postconditions: [{ op: 'le', left: { op: 'var', name: 'quota' }, right: { op: 'var', name: 'limit' } }], frame: ['limit'], termination: { op: 'nat', value: 0 }, notes: 'test' });
const parse = x => parseSpec(JSON.stringify(x));
test('specifica tipata: nomi irrisolti, tipi errati e operatori ignoti sono rifiutati', () => {
  const missing = spec(); missing.postconditions[0].left.name = 'missing'; assert.throws(() => parse(missing), /irrisolto/);
  const wrong = spec(); wrong.postconditions[0].left = { op: 'bool', value: true }; assert.throws(() => parse(wrong), /Tipo errato/);
  const op = spec(); op.postconditions[0].op = 'eval'; assert.throws(() => parse(op), /Operatore sconosciuto/);
});
test('note e ordine chiavi non cambiano identità; duplicati JSON rifiutati', () => {
  const x = spec(), a = parse(x); x.notes = 'altro';
  assert.equal(parse(x).digest, a.digest);
  const reordered = { notes: x.notes, termination: x.termination, frame: x.frame, postconditions: x.postconditions, operations: x.operations, initialState: x.initialState, inputs: x.inputs, schemaVersion: 1 };
  assert.equal(parse(reordered).digest, a.digest);
  assert.throws(() => parseSpec('{"schemaVersion":1,"schemaVersion":1}'), /JSON non valido/);
});
test('dichiarazioni incomplete e frame su input sono rifiutati', () => {
  const missing = spec(); missing.inputs = [{ type: 'nat' }]; assert.throws(() => parse(missing), /Dichiarazione/);
  const frame = spec(); frame.frame = ['quota']; assert.throws(() => parse(frame), /Frame/);
  const duplicate = spec(); duplicate.initialState.push({ name: 'quota', type: 'bool' }); assert.throws(() => parse(duplicate), /Dichiarazione/);
});
test('limiti, codice e operatori sono controllati prima della valutazione', () => {
  const deep = spec(); let expr = { op: 'bool', value: true };
  for (let i = 0; i < 35; i++) expr = { op: 'and', left: expr, right: { op: 'bool', value: true } };
  deep.postconditions = [expr]; assert.throws(() => parse(deep));
  const code = spec(); code.postconditions = [{ op: 'eval', value: 'process.exit()' }]; assert.throws(() => parse(code));
  const overflow = spec(); overflow.termination = { op: 'nat', value: Number.MAX_SAFE_INTEGER + 1 }; assert.throws(() => parse(overflow));
  assert.throws(() => parseSpec('x => x'));
});
test('variazioni semantiche cambiano identità', () => {
  const x = spec(); const a = parse(x); x.termination.value = 1; assert.notEqual(parse(x).digest, a.digest);
});
