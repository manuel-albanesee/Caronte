'use strict';
// Test di js-symbols (fase 01_simboli): tutto in memoria, nessun file.
const test = require('node:test');
const assert = require('node:assert/strict');
const { tokenize } = require('../tools/ptc-local/js-deps.cjs');
const { declarationsOf, exportedNames, commentAbove, paramsText, closeOf } = require('../tools/ptc-local/js-symbols.cjs');

const decl = (name, kind, line, endLine, params = '', exported = false) => ({ name, kind, line, endLine, params, exported });
const names = (src) => [...exportedNames(tokenize(src))].sort();

test('S1 function e async function: nome, kind, riga, params, generatori', () => {
  const src = 'function a(x, y = 1) {}\nasync function b() {}\nfunction* g() {}\nfunction () {}';
  assert.deepEqual(declarationsOf(src), [
    decl('a', 'function', 1, 1, 'x,y=1'),
    decl('b', 'function', 2, 2),
    decl('g', 'function', 3, 3),
  ]);
});

test('S2 const/let con funzione o freccia', () => {
  const src = [
    'const c = (p) => p + 1;', 'const d = function () {};', 'let e = x => x', 'const f = async () => {',
    '  return 1;', '};', 'const h = async x => x;', 'var i = async function named(a) {};',
  ].join('\n');
  assert.deepEqual(declarationsOf(src), [
    decl('c', 'arrow', 1, 1, 'p'),
    decl('d', 'function', 2, 2),
    decl('e', 'arrow', 3, 3, 'x'),
    decl('f', 'arrow', 4, 6),
    decl('h', 'arrow', 7, 7, 'x'),
    decl('i', 'function', 8, 8, 'a'),
  ]);
});

test('S2b non sono funzioni: require, destrutturazione, espressioni, valori semplici', () => {
  const src = [
    "const x = require('y');", 'const { a } = f();', 'const b = (b) + c;', 'const n = 5;',
    'const w = await z;', 'const m = (q) => {', '};',
  ].join('\n');
  assert.deepEqual(declarationsOf(src), [decl('m', 'arrow', 6, 7, 'q')]);
});

test('S3 class: kind class, metodi non elencati; senza nome o senza corpo', () => {
  assert.deepEqual(declarationsOf('class K extends B {\n  m() {}\n  static s() {}\n}\nclass {}'), [
    decl('K', 'class', 1, 4),
  ]);
  assert.deepEqual(declarationsOf('class Rotta extends B'), [decl('Rotta', 'class', 1, 1)]);
});

test('S4 annidate, stringhe, template e commenti non elencati', () => {
  const src = [
    'function a() {', '  function annidata() {}', '  const k = () => 1;', '}',
    "const s = 'function z() {}';", '// function q() {}', '/* function r() {} */',
    'const t = `function w() {} ${1}`;', 'if (x) { function dentro() {} }', 'function b() {}',
  ].join('\n');
  assert.deepEqual(declarationsOf(src), [decl('a', 'function', 1, 4), decl('b', 'function', 10, 10)]);
});

test('S5 module.exports = {...}: esportati a e c; metodi e coppie funzione', () => {
  const src = 'function a() {}\nconst c = () => 1;\nmodule.exports = { ...x, a, b: c, m(x) {}, n: () => 1, async o() {}, p: foo(1, 2), q: { r() {} }, s: async function () {} };';
  assert.deepEqual(declarationsOf(src), [
    decl('a', 'function', 1, 1, '', true),
    decl('c', 'arrow', 2, 2, '', true),
    decl('m', 'method', 3, 3, 'x', true),
    decl('n', 'method', 3, 3, '', true),
    decl('o', 'method', 3, 3, '', true),
    decl('s', 'method', 3, 3, '', true),
  ]);
  assert.deepEqual(names('module.exports = { a, b: c, d: e.f, g: h(), m(x) {}, ...z };'), ['a', 'c']);
});

test('S5b Object.assign(module.exports, ...) non e\' riconosciuto', () => {
  assert.deepEqual(declarationsOf('Object.assign(module.exports, { k() {} });\nfoo.exports.x = () => 1;'), []);
  assert.deepEqual(names('Object.assign(module.exports, { k() {} });'), []);
});

test('S6 module.exports.x, exports.y, export function/const, export {…}', () => {
  const src = [
    'module.exports.x = function(){};', 'exports.y = () => 0;', 'exports.v = 5;', 'export function z(){}',
    'export const w = () => 0;', 'export { q as r };', 'function q() {}', 'exports.z2 = async x => x;',
  ].join('\n');
  assert.deepEqual(declarationsOf(src), [
    decl('x', 'function', 1, 1, '', true),
    decl('y', 'arrow', 2, 2, '', true),
    decl('z', 'function', 4, 4, '', true),
    decl('w', 'arrow', 5, 5, '', true),
    decl('q', 'function', 7, 7, '', true),
    decl('z2', 'arrow', 8, 8, 'x', true),
  ]);
});

test('S6b exportedNames: tutte le forme', () => {
  assert.deepEqual(names('export { q as r, s }; export default function N(){}; export * from "x"; export const w = 1;'),
    ['N', 'q', 's', 'w']);
  assert.deepEqual(names('exports.y = 1; module.exports.z = 2; a.exports.k = 3; a.b;'), ['y', 'z']);
  assert.deepEqual(names('export async function* gen() {}; export default function () {}; export class C {}; export let l = 1;'),
    ['C', 'gen', 'l']);
  assert.deepEqual(names('export default foo; export var v; module.exports == {};'), ['foo', 'v']);
  assert.deepEqual(names(''), []);
});

test('S7 commentAbove: // contigue, blocchi, riga vuota, troncamento', () => {
  assert.equal(commentAbove(['// uno', '// due', 'function f() {}'], 3), 'uno due');
  assert.equal(commentAbove(['/**', ' * Legge il file.', ' * Secondo rigo.', ' */', 'function f() {}'], 5), 'Legge il file. Secondo rigo.');
  assert.equal(commentAbove(['/** Una riga */', 'function f() {}'], 2), 'Una riga');
  assert.equal(commentAbove(['/* x */', '// y', 'f'], 3), 'x y');
  assert.equal(commentAbove(['// staccato', '', '// vicino', 'function f() {}'], 4), 'vicino');
  assert.equal(commentAbove(['// a', 'codice();', 'function f() {}'], 3), '');
  assert.equal(commentAbove(['function f() {}'], 1), '');
  assert.equal(commentAbove(['// primo', 'f'], 2), 'primo');
  assert.equal(commentAbove(['// a'], 5), '');
  assert.equal(commentAbove(['// ' + 'x'.repeat(200), 'f'], 2), 'x'.repeat(160));
  assert.equal(commentAbove(['// r\r', 'f'], 2), 'r');
});

test('S8 CRLF e BOM non spostano le righe', () => {
  const src = '\uFEFFfunction a() {\r\n  function b() {}\r\n}\r\n\r\nconst c = () => 1;\r\n';
  assert.deepEqual(declarationsOf(src), [decl('a', 'function', 1, 3), decl('c', 'arrow', 5, 5)]);
  assert.deepEqual(declarationsOf('\uFEFFfunction a() {}'), [decl('a', 'function', 1, 1)]);
});

test('S9 endLine: più righe, freccia su una riga, freccia senza graffe su più righe', () => {
  const src = [
    'function a(x) {', '  function inner() {', '  }', '  return 1;', '}',
    'const b = () => 1', 'const c = (x) =>', '  g(x,', '    2);', 'const d = () => 1; const e = 2;', 'const f = () =>',
  ].join('\n');
  assert.deepEqual(declarationsOf(src), [
    decl('a', 'function', 1, 5, 'x'),
    decl('b', 'arrow', 6, 6),
    decl('c', 'arrow', 7, 9, 'x'),
    decl('d', 'arrow', 10, 10),
    decl('f', 'arrow', 11, 11),
  ]);
});

test('S10 paramsText: troncamento a 80 con …, parentesi non chiuse, spazi', () => {
  const long = 'a'.repeat(100);
  const t = tokenize(`function f(${long}) {}`);
  const p = paramsText(t, 2);
  assert.equal(p.text, 'a'.repeat(79) + '…');
  assert.equal(p.end, 4);
  const ok = paramsText(tokenize(`(${'a'.repeat(80)})`), 0);
  assert.equal(ok.text, 'a'.repeat(80));
  const open = tokenize('f(a, b = new Foo, c = "s"');
  assert.deepEqual(paramsText(open, 1), { text: "a,b=new Foo,c='s'", end: open.length - 1 });
  assert.deepEqual(paramsText(tokenize('x => x'), 0), { text: 'x', end: 0 });
  assert.deepEqual(paramsText(tokenize('('), 0), { text: '', end: 0 });
  assert.deepEqual(paramsText(tokenize('()'), 0), { text: '', end: 1 });
});

test('parametri con destrutturazione e valori predefiniti', () => {
  assert.deepEqual(declarationsOf('function a({ b = 1 }, [c] = []) {}'), [decl('a', 'function', 1, 1, '{b=1},[c]=[]')]);
});

test('closeOf: parentesi miste, annidate, mancanti', () => {
  const t = tokenize('f(a[1], {b: (2)}) x');
  assert.equal(closeOf(t, 1), 14);
  assert.equal(closeOf(t, 3), 5);
  assert.equal(closeOf(tokenize('{ a'), 0), 1);
  assert.equal(closeOf(tokenize('(()'), 0), 2);
});

test('robustezza: file vuoto, sintassi rotta, graffe di troppo, niente eccezioni', () => {
  assert.deepEqual(declarationsOf(''), []);
  assert.deepEqual(declarationsOf('function a(x, y\n'), [decl('a', 'function', 1, 1, 'x,y')]);
  assert.deepEqual(declarationsOf('}\n}\nfunction ok() {}'), [decl('ok', 'function', 3, 3)]);
  assert.deepEqual(declarationsOf('function b() {\n  if (x) {\n'), [decl('b', 'function', 1, 2)]);
  assert.deepEqual(declarationsOf('module.exports = {'), []);
  assert.deepEqual(declarationsOf('module.exports = { a: () => 1'), [decl('a', 'method', 1, 1, '', true)]);
  assert.deepEqual(declarationsOf('const = ;\nasync x;\nclass'), []);
  assert.deepEqual(declarationsOf('module.exports = {\n  a() {},\n}\nfunction z() {}'), [
    decl('a', 'method', 2, 2, '', true),
    decl('z', 'function', 4, 4),
  ]);
});

test('funzioni dentro parentesi non sono dichiarazioni; parentesi in eccesso non nascondono', () => {
  const src = "foo(function bar() {})\ntest('x', async function y() {})\nfunction z() {}";
  assert.deepEqual(declarationsOf(src), [decl('z', 'function', 3, 3)]);
  assert.deepEqual(declarationsOf(')\n]\nfunction a() {}\nmodule.exports = { m(x) {} }'), [
    decl('a', 'function', 3, 3),
    decl('m', 'method', 4, 4, 'x', true),
  ]);
  assert.deepEqual(declarationsOf('module.exports = { m() {} }\nfunction f() {}'), [
    decl('m', 'method', 1, 1, '', true),
    decl('f', 'function', 2, 2),
  ]);
});

test('freccia: servono entrambi i token =>', () => {
  const src = 'const a = (b) = c;\nconst d = (b) > c;\nconst e = (b) x > c;\nconst g = (b) => 1;';
  assert.deepEqual(declarationsOf(src), [decl('g', 'arrow', 4, 4, 'b')]);
});

test('async su riga diversa da function: la riga e\' quella di async', () => {
  assert.deepEqual(declarationsOf('x;\nasync\nfunction b() {\n}'), [decl('b', 'function', 2, 4)]);
});

test('class: prima graffa dopo il nome, assente, parentesi in eccesso', () => {
  assert.deepEqual(declarationsOf('class A\n)\nx'), [decl('A', 'class', 1, 3)]);
  assert.deepEqual(declarationsOf('{}\nclass B {\n}'), [decl('B', 'class', 2, 3)]);
  assert.deepEqual(declarationsOf('class C\n{\n}'), [decl('C', 'class', 1, 3)]);
});

test('closeOf: da un token non di apertura, chiusura in eccesso', () => {
  assert.equal(closeOf(tokenize('a ) b'), 0), 1);
  assert.equal(closeOf(tokenize(') b'), 0), 0);
  assert.equal(closeOf(tokenize('(a(b)c) d'), 0), 6);
});

test('var: serve un identificatore e poi =', () => {
  assert.deepEqual(declarationsOf('const * = () => 1;\nconst a b (x) => 1;\nconst k = () => 1;'), [
    decl('k', 'arrow', 3, 3),
  ]);
});

test('export: nomi con ultima voce, virgola finale e graffa non chiusa', () => {
  assert.deepEqual(names('module.exports = { a };'), ['a']);
  assert.deepEqual(names('module.exports = { a, };'), ['a']);
  assert.deepEqual(names('module.exports = { b: c };'), ['c']);
  assert.deepEqual(names('module.exports = { 1, a: 1, 1: b, a = c, a: b c };'), []);
  assert.deepEqual(names('export { a, b'), ['a']);
  assert.deepEqual(names('export { };'), []);
  assert.deepEqual(names('export * from "x"; export x; export function* g() {}'), ['g']);
});

test('exports senza punto non e\' un membro', () => {
  assert.deepEqual(names('exports = foo;\nmodule.exports = bar;'), []);
  assert.deepEqual(names('exports = foo\nx, y'), []);
  assert.deepEqual(declarationsOf('exports = x = () => 1;'), []);
  assert.deepEqual(declarationsOf('exports.a b (x) => 1;'), []);
  assert.deepEqual(declarationsOf('module.exports.a = () => 1;'), [decl('a', 'arrow', 1, 1, '', true)]);
});

test('membri: nomi async, voci annidate con virgole, corpo su piu\' righe', () => {
  const src = [
    'module.exports = {', '  async(x) {},', '  async: () => 1,', '  async o() {', '  },', '  p: foo(1, n() {}),', '  a b() {},', '};',
  ].join('\n');
  assert.deepEqual(declarationsOf(src), [
    decl('async', 'method', 2, 2, 'x', true),
    decl('async', 'method', 3, 3, '', true),
    decl('o', 'method', 4, 5, '', true),
  ]);
  assert.deepEqual(declarationsOf('module.exports = {\n  m(x)\n  {\n  },\n}'), [decl('m', 'method', 2, 4, 'x', true)]);
});

test('module.exports a inizio file e membro a riga diversa', () => {
  assert.deepEqual(declarationsOf('module.exports = { a() {} };'), [decl('a', 'method', 1, 1, '', true)]);
  assert.deepEqual(declarationsOf('x;\nexports.y\n  = () => 1;'), [decl('y', 'arrow', 2, 3, '', true)]);
});
