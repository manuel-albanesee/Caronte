'use strict';
// Ricette strutturate (PTC v3, fase 06): json_extract, config_compare, icm_summary, project_inventory, duplicate_detection.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { runPlan, canonical, EXIT } = require('../tools/ptc-local/ptc-local.cjs');
const { RECIPES } = require('../tools/ptc-local/recipes.cjs');

function mk(files) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-struct-')));
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}
const run = (root, r) => runPlan(JSON.stringify(r), { root });
const val = async (root, r) => JSON.parse((await run(root, r)).stdout);
const code = (r) => JSON.parse(r.stdout).error.code;
const missing = path.join(os.tmpdir(), 'ptc-struct-inesistente-' + process.pid);

async function assertSchema(list) {
  for (const b of list) {
    const r = await run(missing, b);
    assert.equal(r.exitCode, EXIT.E_SCHEMA, JSON.stringify(b));
    assert.equal(code(r), 'E_SCHEMA');
  }
}
async function assertIncomplete(root, r, cause) {
  const out = await run(root, r);
  assert.equal(out.exitCode, EXIT.E_INCOMPLETE, out.stdout);
  assert.match(JSON.parse(out.stdout).error.message, new RegExp(cause));
}
const base = (unit, scanned, extra) => ({ unit, complete: true, filesScanned: scanned, excluded: 0, truncated: false, ...extra });

test('json_extract: found, missing e invalid_json per file', async () => {
  const root = mk({ 'c/a.json': '{"k":null}', 'c/b.json': '{"x":1}', 'c/c.json': '{rotto', 'c/d.json': '﻿{"k":[1,{"~/":7}]}' });
  const v = await val(root, { recipe: 'json_extract', glob: 'c/*.json', pointer: '/k' });
  assert.deepStrictEqual(v.data, [['c/a.json', { status: 'found', value: null }], ['c/b.json', { status: 'missing' }], ['c/c.json', { status: 'invalid_json' }], ['c/d.json', { status: 'found', value: [1, { '~/': 7 }] }]]);
  assert.deepStrictEqual(v.meta, base('files', 4, { found: 2, missing: 1, invalid: 1 }));
  assert.equal((await run(root, { recipe: 'json_extract', glob: 'c/*.json', pointer: '/k' })).stdout, canonical(v) + '\n');
  const esc = await val(root, { recipe: 'json_extract', glob: 'c/d.json', pointer: '/k/1/~0~1' });
  assert.deepStrictEqual(esc.data, [['c/d.json', { status: 'found', value: 7 }]]);
  const idx = await val(root, { recipe: 'json_extract', glob: 'c/d.json', pointer: '/k/0' });
  assert.deepStrictEqual(idx.data, [['c/d.json', { status: 'found', value: 1 }]]);
  for (const bad of ['/k/01', '/k/-', '/k/2', '/k/1e0']) {
    const m = await val(root, { recipe: 'json_extract', glob: 'c/d.json', pointer: bad });
    assert.deepStrictEqual(m.data, [['c/d.json', { status: 'missing' }]], bad);
  }
});

test('json_extract: pointer vuoto e la radice', async () => {
  const root = mk({ 'r.json': '[1,2]' });
  const v = await val(root, { recipe: 'json_extract', glob: 'r.json', pointer: '' });
  assert.deepStrictEqual(v.data, [['r.json', { status: 'found', value: [1, 2] }]]);
  assert.deepStrictEqual(v.meta, base('files', 1, { found: 1, missing: 0, invalid: 0 }));
});

test('json_extract: E_SCHEMA prima dell\'I/O e confini di list_cap', async () => {
  await assertSchema([{ recipe: 'json_extract', glob: '*' }, { recipe: 'json_extract', pointer: '' }, { recipe: 'json_extract', glob: '*', pointer: 'k' },
    { recipe: 'json_extract', glob: '*', pointer: '/~2' }, { recipe: 'json_extract', glob: '*', pointer: 5 }, { recipe: 'json_extract', glob: '*', pointer: '/' + 'a'.repeat(200) },
    { recipe: 'json_extract', glob: '*', pointer: '', extra: 1 }]);
  const files = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`m/f${String(i).padStart(4, '0')}.json`, '1']));
  // A 1000 righe l'output supera maxOutputBytes: il confine verde e' "non E_INCOMPLETE".
  const ok = await run(mk(files(1000)), { recipe: 'json_extract', glob: 'm/*.json', pointer: '' });
  assert.notEqual(ok.exitCode, EXIT.E_INCOMPLETE);
  await assertIncomplete(mk(files(1001)), { recipe: 'json_extract', glob: 'm/*.json', pointer: '' }, 'list_cap');
});

test('config_compare: ordine chiavi irrilevante, array per indice, differenze ordinate', async () => {
  const root = mk({ 'a.json': '{"a":1,"b":2}', 'b.json': '{"b":2,"a":1}', 'x.json': '[1,2]', 'y.json': '[2,1]', 'p.json': '{"a":{"m":1,"n/o":2,"q":3},"t":1}', 'q.json': '{"a":{"m":2,"n/o":2,"z":null},"t":"1"}' });
  const eq = await val(root, { recipe: 'config_compare', left: 'a.json', right: 'b.json' });
  assert.deepStrictEqual(eq.data, []);
  assert.deepStrictEqual(eq.meta, base('differences', 2, { filesScanned: 2, equal: true, diffs: 0, invalid: [] }));
  const arr = await val(root, { recipe: 'config_compare', left: 'x.json', right: 'y.json' });
  assert.deepStrictEqual(arr.data, [['/0', 'changed', 1, 2], ['/1', 'changed', 2, 1]]);
  assert.equal(arr.meta.equal, false);
  assert.equal(arr.meta.diffs, 2);
  const d = await val(root, { recipe: 'config_compare', left: 'p.json', right: 'q.json' });
  assert.deepStrictEqual(d.data, [['/a/m', 'changed', 1, 2], ['/a/q', 'removed', 3], ['/a/z', 'added', null], ['/t', 'changed', 1, '1']]);
  const sub = await val(root, { recipe: 'config_compare', left: 'p.json', right: 'q.json', pointer: '/a' });
  assert.deepStrictEqual(sub.data, [['/a/m', 'changed', 1, 2], ['/a/q', 'removed', 3], ['/a/z', 'added', null]]);
  const gone = await val(mk({ 'p.json': '{"a":5}', 'z.json': '{"z":1}' }), { recipe: 'config_compare', left: 'p.json', right: 'z.json', pointer: '/a' });
  assert.deepStrictEqual(gone.data, [['/a', 'removed', 5]]);
  const kinds = await val(mk({ 'l.json': '{"k":[1]}', 'r.json': '{"k":{"0":1}}' }), { recipe: 'config_compare', left: 'l.json', right: 'r.json' });
  assert.deepStrictEqual(kinds.data, [['/k', 'changed', [1], { 0: 1 }]]);
});

test('config_compare: JSON invalido o assente, E_SCHEMA', async () => {
  const root = mk({ 'a.json': '{}', 'bad.json': '{x' });
  const v = await val(root, { recipe: 'config_compare', left: 'a.json', right: 'bad.json' });
  assert.deepStrictEqual(v.data, []);
  assert.deepStrictEqual(v.meta, base('differences', 2, { filesScanned: 2, equal: null, diffs: 0, invalid: ['bad.json'] }));
  const both = await val(root, { recipe: 'config_compare', left: 'nope.json', right: 'bad.json' });
  assert.deepStrictEqual(both.meta.invalid, ['nope.json', 'bad.json']);
  await assertSchema([{ recipe: 'config_compare', left: 'a' }, { recipe: 'config_compare', right: 'a' }, { recipe: 'config_compare', left: 'a', right: 'b', pointer: 'x' }, { recipe: 'config_compare', left: 'a', right: 'b', glob: '*' }]);
});

test('config_compare: confini di list_cap e di profondita', async () => {
  const obj = (n) => JSON.stringify(Object.fromEntries(Array.from({ length: n }, (_, i) => ['k' + i, i])));
  const ok = await run(mk({ 'l.json': '{}', 'r.json': obj(1000) }), { recipe: 'config_compare', left: 'l.json', right: 'r.json' });
  assert.notEqual(ok.exitCode, EXIT.E_INCOMPLETE);
  await assertIncomplete(mk({ 'l.json': '{}', 'r.json': obj(1001) }), { recipe: 'config_compare', left: 'l.json', right: 'r.json' }, 'list_cap');
  const nest = (n, leaf) => '['.repeat(n) + leaf + ']'.repeat(n);
  const deepOk = await val(mk({ 'l.json': nest(64, '1'), 'r.json': nest(64, '2') }), { recipe: 'config_compare', left: 'l.json', right: 'r.json' });
  assert.equal(deepOk.meta.diffs, 1);
  await assertIncomplete(mk({ 'l.json': nest(65, '1'), 'r.json': nest(65, '2') }), { recipe: 'config_compare', left: 'l.json', right: 'r.json' }, 'work_cap');
});

const manifest = (stages) => JSON.stringify({ version: 1, runId: 'r1', stages });
const stage = (id, dep) => ({ id, contract: `${id}/CONTEXT.md`, dependsOn: dep, inputs: [], outputs: [`${id}/out.md`], verify: { command: 'node', args: ['-v'] } });

test('icm_summary: incomplete, missing e invalid', async () => {
  const root = mk({ 'run.json': manifest([stage('s1', []), stage('s2', ['s1'])]), 'bad.json': '{', 'v0.json': JSON.stringify({ version: 2 }) });
  const v = await val(root, { recipe: 'icm_summary', run: 'run.json' });
  assert.equal(v.data.state, 'incomplete');
  assert.equal(v.data.runId, 'r1');
  assert.equal(v.data.next, 's1');
  assert.deepStrictEqual(v.data.stages.map((s) => [s[0], s[1]]), [['s1', false], ['s2', false]]);
  assert.ok(v.data.stages.every((s) => s.length === 3 && (s[2] === null || typeof s[2] === 'string')));
  assert.deepStrictEqual(v.meta, base('stages', 1));
  const none = await val(root, { recipe: 'icm_summary', run: 'nessuno.json' });
  assert.deepStrictEqual(none.data, { state: 'missing', runId: null, next: null, stages: [] });
  assert.deepStrictEqual(none.meta, base('stages', 0));
  for (const f of ['bad.json', 'v0.json']) {
    const inv = await val(root, { recipe: 'icm_summary', run: f });
    assert.deepStrictEqual(inv.data, { state: 'invalid', runId: null, next: null, stages: [] }, f);
  }
  await assertSchema([{ recipe: 'icm_summary' }, { recipe: 'icm_summary', run: '' }, { recipe: 'icm_summary', run: 'a', glob: '*' }]);
});

test('icm_summary: non usa l\'icm.cjs della radice analizzata', async () => {
  const root = mk({ 'run.json': manifest([stage('s1', [])]), '.claude/routing/icm.cjs': 'throw new Error("caricato dalla radice");' });
  const v = await val(root, { recipe: 'icm_summary', run: 'run.json' });
  assert.equal(v.data.state, 'incomplete');
});

test('project_inventory: estensioni, totali ed esclusioni', async () => {
  const root = mk({ 'a.TXT': 'abc', 'b.txt': 'de', 'Makefile': 'xxxx', 'src/m.js': '', 'node_modules/p/i.js': 'zz' });
  const v = await val(root, { recipe: 'project_inventory' });
  assert.deepStrictEqual(v.data, [['', 1, 4], ['.js', 1, 0], ['.txt', 2, 5]]);
  assert.equal(v.meta.unit, 'files');
  assert.equal(v.meta.complete, true);
  assert.equal(v.meta.truncated, false);
  assert.equal(v.meta.totalFiles, 4);
  assert.equal(v.meta.totalBytes, 9);
  assert.equal(v.meta.filesScanned, 4);
  assert.equal(v.meta.excluded, 0); // node_modules e' saltata dalla visita e non e' contata
  assert.deepStrictEqual(v.meta, base('files', 4, { totalFiles: 4, totalBytes: 9 }));
  const only = await val(root, { recipe: 'project_inventory', glob: 'src/*' });
  assert.deepStrictEqual(only.data, [['.js', 1, 0]]);
  assert.equal(only.meta.totalFiles, 1);
  await assertSchema([{ recipe: 'project_inventory', glob: '' }, { recipe: 'project_inventory', glob: 3 }, { recipe: 'project_inventory', x: 1 }]);
});

test('project_inventory: confine di list_cap sulle estensioni', async () => {
  const files = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`f.e${String(i).padStart(4, '0')}`, '']));
  const ok = await val(mk(files(1000)), { recipe: 'project_inventory' });
  assert.equal(ok.data.length, 1000);
  await assertIncomplete(mk(files(1001)), { recipe: 'project_inventory' }, 'list_cap');
});

test('duplicate_detection: gruppi confermati byte per byte', async () => {
  const root = mk({ 'd/a.txt': 'same', 'd/b.txt': 'same', 'd/c.txt': 'diff', 'd/e.txt': 'x', 'd/z.txt': 'same', 'd/f.txt': 'y' });
  const v = await val(root, { recipe: 'duplicate_detection', glob: 'd/*.txt' });
  const sha = require('node:crypto').createHash('sha256').update('same').digest('hex');
  assert.deepStrictEqual(v.data, [[sha, 4, ['d/a.txt', 'd/b.txt', 'd/z.txt']]]);
  assert.deepStrictEqual(v.meta, base('bytes', 6, { sameSize: 6, confirmed: 3, groups: 1 }));
  const min = await val(root, { recipe: 'duplicate_detection', glob: 'd/*.txt', minBytes: 5 });
  assert.deepStrictEqual(min.data, []);
  assert.deepStrictEqual(min.meta, base('bytes', 6, { sameSize: 0, confirmed: 0, groups: 0 }));
});

test('duplicate_detection: stessa dimensione ma contenuto diverso', async () => {
  const root = mk({ 'a.bin': 'abcd', 'b.bin': 'abce' });
  const v = await val(root, { recipe: 'duplicate_detection', glob: '*.bin' });
  assert.deepStrictEqual(v.data, []);
  assert.deepStrictEqual(v.meta, base('bytes', 2, { sameSize: 2, confirmed: 0, groups: 0 }));
});

test('duplicate_detection: E_SCHEMA, file_too_large e work_cap', async () => {
  await assertSchema([{ recipe: 'duplicate_detection' }, { recipe: 'duplicate_detection', glob: '*', minBytes: -1 }, { recipe: 'duplicate_detection', glob: '*', minBytes: 262145 }, { recipe: 'duplicate_detection', glob: '*', minBytes: 1.5 }]);
  const edge = await val(mk({ 'a': 'x'.repeat(262144), 'b': 'y'.repeat(262144) }), { recipe: 'duplicate_detection', glob: '*' });
  assert.equal(edge.meta.sameSize, 2);
  await assertIncomplete(mk({ 'a': 'x'.repeat(262145) }), { recipe: 'duplicate_detection', glob: '*' }, 'file_too_large');
  // 19 file da 262144 byte: 4980736 byte letti (entro MAX_WORK), il ventesimo supera 5000000.
  const many = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => ['m' + i, 'x'.repeat(262144)]));
  const okWork = await val(mk(many(19)), { recipe: 'duplicate_detection', glob: '*' });
  assert.equal(okWork.meta.groups, 1);
  await assertIncomplete(mk(many(20)), { recipe: 'duplicate_detection', glob: '*' }, 'work_cap');
});

test('mutator: pointer a 200 caratteri, BOM, contenitori e scalari', async () => {
  const root = mk({ 'k.json': '{"k":null,"s":"abc","n":5}' });
  const at200 = await val(root, { recipe: 'json_extract', glob: 'k.json', pointer: '/' + 'a'.repeat(199) });
  assert.deepStrictEqual(at200.data, [['k.json', { status: 'missing' }]]);
  for (const p of ['/k/x', '/s/length', '/n/x', '/s/0']) {
    const m = await val(root, { recipe: 'json_extract', glob: 'k.json', pointer: p });
    assert.deepStrictEqual(m.data, [['k.json', { status: 'missing' }]], p);
  }
  const bom = mk({ 'l.json': '﻿{"a":1}', 'r.json': '{"a":2}' });
  const d = await val(bom, { recipe: 'config_compare', left: 'l.json', right: 'r.json' });
  assert.deepStrictEqual(d.data, [['/a', 'changed', 1, 2]]);
  assert.deepStrictEqual(d.meta.invalid, []);
  const nul = await val(mk({ 'l.json': '{"a":null}', 'r.json': '{"a":{}}' }), { recipe: 'config_compare', left: 'l.json', right: 'r.json' });
  assert.deepStrictEqual(nul.data, [['/a', 'changed', null, {}]]);
  const same = await val(mk({ 'l.json': '{"a":null}', 'r.json': '{"a":null}' }), { recipe: 'config_compare', left: 'l.json', right: 'r.json' });
  assert.deepStrictEqual(same.data, []);
  assert.equal(same.meta.equal, true);
});

test('mutator: config_compare array di lunghezza diversa, ordine e file illeggibile', async () => {
  const add = await val(mk({ 'l.json': '[1]', 'r.json': '[1,2]' }), { recipe: 'config_compare', left: 'l.json', right: 'r.json' });
  assert.deepStrictEqual(add.data, [['/1', 'added', 2]]);
  const rem = await val(mk({ 'l.json': '[1,2]', 'r.json': '[1]' }), { recipe: 'config_compare', left: 'l.json', right: 'r.json' });
  assert.deepStrictEqual(rem.data, [['/1', 'removed', 2]]);
  const ord = await val(mk({ 'l.json': '{"z":1,"a":1,"m":1}', 'r.json': '{"z":2,"m":2,"a":2}' }), { recipe: 'config_compare', left: 'l.json', right: 'r.json' });
  assert.deepStrictEqual(ord.data.map((x) => x[0]), ['/a', '/m', '/z']);
  const dir = mk({ 'a.json': '{}', 'dir.json/x': '1' });
  const v = await val(dir, { recipe: 'config_compare', left: 'a.json', right: 'dir.json' });
  assert.deepStrictEqual(v.data, []);
  assert.deepStrictEqual(v.meta.invalid, ['dir.json']);
  assert.equal(v.meta.equal, null);
});

test('mutator: duplicate_detection ordinamento, work_cap esatto e file unici', async () => {
  const root = mk({ 'z2': 'ccc', 'z1': 'ccc', 'a2': 'bbbbb', 'a1': 'bbbbb', 'u': 'uuuuuuu' });
  const v = await val(root, { recipe: 'duplicate_detection', glob: '*' });
  const sha = (s) => require('node:crypto').createHash('sha256').update(s).digest('hex');
  assert.deepStrictEqual(v.data, [[sha('bbbbb'), 5, ['a1', 'a2']], [sha('ccc'), 3, ['z1', 'z2']]]);
  assert.deepStrictEqual(v.meta, base('bytes', 5, { sameSize: 4, confirmed: 4, groups: 2 }));
  const many = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => ['m' + i, 'x'.repeat(250000)]));
  const exact = await val(mk(many(20)), { recipe: 'duplicate_detection', glob: '*' });
  assert.equal(exact.meta.groups, 1);
  assert.equal(exact.meta.confirmed, 20);
  await assertIncomplete(mk(many(21)), { recipe: 'duplicate_detection', glob: '*' }, 'work_cap');
});

test('mutator: symbol_refs solo testuali, dependency_scan ordinamenti e cicli', async () => {
  const sr = await val(mk({ 'b.js': '// foo\n', 'a.js': 'foo();\n', 'c.js': 'x;\n' }), { recipe: 'symbol_refs', glob: '*', symbol: 'foo' });
  assert.deepStrictEqual(sr.data, [['a.js', 1, 1], ['b.js', 1, 0]]);
  const gap = '\n'.repeat(8);
  const src = 'require("./nope1");\n' + gap + 'require("./nope2");\n' + 'import("./b.js");\nrequire("./a.js");\n';
  const root = mk({ 'x.js': src, 'a.js': '', 'b.js': '' });
  const v = await val(root, { recipe: 'dependency_scan', glob: '*' });
  assert.deepStrictEqual(v.data.edges, [['x.js', 'a.js', 'require'], ['x.js', 'b.js', 'dynamic']]);
  assert.deepStrictEqual(v.data.unresolved, [['x.js', 1, 'require'], ['x.js', 10, 'require']]);
  const cyc = await val(mk({ 'z1.js': 'require("./z2.js");', 'z2.js': 'require("./z1.js");', 'a1.js': 'require("./a2.js");', 'a2.js': 'require("./a1.js");', 'm.js': 'require("./m.js");' }), { recipe: 'dependency_scan', glob: '*' });
  assert.deepStrictEqual(cyc.data.cycles, [['a1.js', 'a2.js'], ['m.js'], ['z1.js', 'z2.js']]);
  const chain = await val(mk({ 'a.js': 'require("./b.js");', 'b.js': 'require("./c.js");', 'c.js': '' }), { recipe: 'dependency_scan', glob: '*' });
  assert.deepStrictEqual(chain.data.cycles, []);
});

const LANGS = ['javascript', 'commonjs', 'esm'];

test('symbol_refs: commento e stringa contano solo come testuali', async () => {
  const root = mk({ 'a.js': '// foo\nconst s = "foo";\nfoo();\n', 'n.js': 'const x = 1;\n', 'd.txt': 'foo foo\n' });
  const v = await val(root, { recipe: 'symbol_refs', glob: '*', symbol: 'foo' });
  assert.deepStrictEqual(v.data, [['a.js', 3, 1]]);
  assert.deepStrictEqual(v.meta, base('occurrences', 3, { languages: LANGS, unsupported: 1 }));
  assert.ok((await run(root, { recipe: 'symbol_refs', glob: '*', symbol: 'foo' })).stdout.endsWith('\n'));
});

test('symbol_refs: regex, template, divisione e accesso a proprieta', async () => {
  const src = 'const r = /foo/;\nconst t = `x ${foo} foo`;\nconst d = a / foo / 2;\no.foo();\nconst foobar = 1;\n/* foo */\n';
  const v = await val(mk({ 'a.mjs': src }), { recipe: 'symbol_refs', glob: '*', symbol: 'foo' });
  assert.deepStrictEqual(v.data, [['a.mjs', 6, 3]]);
  const dollar = await val(mk({ 'a.js': 'const $a = 1; // $a\n' }), { recipe: 'symbol_refs', glob: '*', symbol: '$a' });
  assert.deepStrictEqual(dollar.data, [['a.js', 2, 1]]);
});

test('symbol_refs: E_SCHEMA e confini di list_cap', async () => {
  await assertSchema([{ recipe: 'symbol_refs', glob: '*' }, { recipe: 'symbol_refs', symbol: 'a' }, { recipe: 'symbol_refs', glob: '*', symbol: '1a' },
    { recipe: 'symbol_refs', glob: '*', symbol: 'a-b' }, { recipe: 'symbol_refs', glob: '*', symbol: 'a'.repeat(201) }, { recipe: 'symbol_refs', glob: '*', symbol: 5 },
    { recipe: 'symbol_refs', glob: '*', symbol: 'a', extra: 1 }]);
  const files = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`m/f${String(i).padStart(4, '0')}.js`, 'foo();']));
  const ok = await run(mk(files(1000)), { recipe: 'symbol_refs', glob: 'm/*.js', symbol: 'foo' });
  assert.notEqual(ok.exitCode, EXIT.E_INCOMPLETE);
  await assertIncomplete(mk(files(1001)), { recipe: 'symbol_refs', glob: 'm/*.js', symbol: 'foo' }, 'list_cap');
  const edge = await val(mk({ 'a.js': 'x' }), { recipe: 'symbol_refs', glob: '*', symbol: 'a'.repeat(200) });
  assert.deepStrictEqual(edge.data, []);
});

test('dependency_scan: archi, esterni, non risolti e cicli', async () => {
  const root = mk({
    'a.js': "import { x } from './b.js';\nconst n = 'q';\nrequire(n);\nconst z = import('./c.js');\nconst fs = require('fs');\n",
    'b.js': "const a = require('./a');\n",
    'c.js': 'export default 1;\n',
    'd.txt': "require('x')\n",
  });
  const v = await val(root, { recipe: 'dependency_scan', glob: '*' });
  assert.deepStrictEqual(v.data, {
    edges: [['a.js', 'b.js', 'static'], ['a.js', 'c.js', 'dynamic'], ['b.js', 'a.js', 'require']],
    external: [['a.js', 'fs']],
    unresolved: [['a.js', 3, 'require']],
    cycles: [['a.js', 'b.js']],
  });
  assert.deepStrictEqual(v.meta, base('edges', 4, { languages: LANGS, unsupported: 1 }));
  assert.ok((await run(root, { recipe: 'dependency_scan', glob: '*' })).stdout.endsWith('\n'));
});

test('dependency_scan: forme di import, self-loop, template e index', async () => {
  const root = mk({
    's.js': "import './s.js';\nexport * from './lib';\nexport { q } from 'pkg';\nconst t = require(`./${n}`);\nconst u = require('./a' + b);\nimport(v);\nobj.require('zz');\n",
    'lib/index.js': 'import def, * as ns from "../s.js";\n',
  });
  const v = await val(root, { recipe: 'dependency_scan', glob: '**' });
  assert.deepStrictEqual(v.data, {
    edges: [['lib/index.js', 's.js', 'static'], ['s.js', 'lib/index.js', 'static'], ['s.js', 's.js', 'static']],
    external: [['s.js', 'pkg']],
    unresolved: [['s.js', 4, 'require'], ['s.js', 5, 'require'], ['s.js', 6, 'dynamic']],
    cycles: [['lib/index.js', 's.js']],
  });
  const loop = await val(mk({ 'x.js': "require('./x');" }), { recipe: 'dependency_scan', glob: '*' });
  assert.deepStrictEqual(loop.data.cycles, [['x.js']]);
  assert.deepStrictEqual(loop.meta, base('edges', 1, { languages: LANGS, unsupported: 0 }));
});

test('dependency_scan: E_SCHEMA e confini di list_cap', async () => {
  await assertSchema([{ recipe: 'dependency_scan' }, { recipe: 'dependency_scan', glob: 5 }, { recipe: 'dependency_scan', glob: '*', extra: 1 }]);
  const files = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`m/f${String(i).padStart(4, '0')}.js`, "require('pkg');"]));
  const ok = await run(mk(files(1000)), { recipe: 'dependency_scan', glob: 'm/*.js' });
  assert.notEqual(ok.exitCode, EXIT.E_INCOMPLETE);
  await assertIncomplete(mk(files(1001)), { recipe: 'dependency_scan', glob: 'm/*.js' }, 'list_cap');
});

test('registro: 14 ricette, le strutturate con revisione 1', () => {
  assert.deepStrictEqual(Object.keys(RECIPES).sort(), ['config_compare', 'dependency_scan', 'duplicate_detection', 'file_headers', 'file_sections', 'file_stats', 'grep_count', 'grep_rank', 'icm_summary', 'json_extract', 'log_summary', 'multi_grep', 'project_inventory', 'symbol_refs']);
  for (const id of ['json_extract', 'config_compare', 'icm_summary', 'duplicate_detection', 'project_inventory', 'symbol_refs', 'dependency_scan']) {
    assert.equal(RECIPES[id].id, id);
    assert.equal(RECIPES[id].revision, 1);
  }
});

// ---------- js-deps: test unitari diretti del tokenizzatore ----------
const jsDeps = require('../tools/ptc-local/js-deps.cjs');
const toks = (src) => jsDeps.tokenize(src).map((t) => [t.t, t.v]);
const deps = (src) => jsDeps.extractDeps(jsDeps.tokenize(src));

test('js-deps: identificatori, numeri, righe e punteggiatura', () => {
  assert.deepStrictEqual(toks('$a_1 b2 éx'), [['id', '$a_1'], ['id', 'b2'], ['id', 'éx']]);
  assert.deepStrictEqual(toks('1a 1.5e3 x'), [['num', '1a'], ['num', '1.5e3'], ['id', 'x']]);
  assert.deepStrictEqual(toks('a;(b)'), [['id', 'a'], ['p', ';'], ['p', '('], ['id', 'b'], ['p', ')']]);
  assert.deepStrictEqual(jsDeps.tokenize('a\r\n\tb\nc').map((t) => t.line), [1, 2, 3]);
  assert.deepStrictEqual(toks(''), []);
});

test('js-deps: stringhe, escape e stringhe non chiuse', () => {
  assert.deepStrictEqual(toks("'ab"), [['str', 'ab']]);
  assert.deepStrictEqual(toks("'a\\'b'"), [['str', "a'b"]]);
  assert.deepStrictEqual(toks("'a\\\\b'"), [['str', 'a\\b']]);
  assert.deepStrictEqual(toks("'a\\"), [['str', 'a']]);
  assert.deepStrictEqual(toks('"a\'b" c'), [['str', "a'b"], ['id', 'c']]);
});

test('js-deps: commenti di riga e di blocco', () => {
  assert.deepStrictEqual(toks('a // b'), [['id', 'a']]);
  assert.deepStrictEqual(toks('// c\nb'), [['id', 'b']]);
  assert.strictEqual(jsDeps.tokenize('// c\nb')[0].line, 2);
  assert.deepStrictEqual(toks('a /* b'), [['id', 'a']]);
  assert.deepStrictEqual(toks('a /* x */ b'), [['id', 'a'], ['id', 'b']]);
  assert.deepStrictEqual(toks('/*/ b'), []);
  assert.deepStrictEqual(toks('/**/b'), [['id', 'b']]);
  assert.strictEqual(jsDeps.tokenize('/* a\n b */ c')[0].line, 2);
});

test('js-deps: template con sostituzioni annidate, escape e chiusure mancanti', () => {
  assert.deepStrictEqual(toks('`ab'), [['str', 'ab']]);
  assert.deepStrictEqual(toks('`a\\`b`'), [['str', 'a`b']]);
  assert.deepStrictEqual(toks('`a\\'), [['str', 'a']]);
  assert.deepStrictEqual(toks('`x`  y'), [['str', 'x'], ['id', 'y']]);
  assert.deepStrictEqual(toks('{a}'), [['p', '{'], ['id', 'a'], ['p', '}']]);
  assert.deepStrictEqual(toks('}'), [['p', '}']]);
  const t1 = toks('`a${b}c`');
  assert.deepStrictEqual(t1, [['tpl', 'ac'], ['id', 'b']]);
  assert.ok(t1.some((t) => t[0] === 'id' && t[1] === 'b'));
  assert.deepStrictEqual(toks('`a${b'), [['tpl', 'a'], ['id', 'b']]);
});

test('js-deps: regex dopo operatori e parole chiave, divisione dopo operandi', () => {
  assert.deepStrictEqual(toks('(/a/)'), [['p', '('], ['re', ''], ['p', ')']]);
  assert.deepStrictEqual(toks('x=/a/g'), [['id', 'x'], ['p', '='], ['re', '']]);
  assert.deepStrictEqual(toks('f(a,/b/)'), [['id', 'f'], ['p', '('], ['id', 'a'], ['p', ','], ['re', ''], ['p', ')']]);
  assert.deepStrictEqual(toks('return /a/'), [['id', 'return'], ['re', '']]);
  assert.deepStrictEqual(toks('typeof /a/'), [['id', 'typeof'], ['re', '']]);
  assert.deepStrictEqual(toks('/a/'), [['re', '']]);
  assert.deepStrictEqual(toks('a / b / c'), [['id', 'a'], ['p', '/'], ['id', 'b'], ['p', '/'], ['id', 'c']]);
  assert.deepStrictEqual(toks('1 /2/ 3'), [['num', '1'], ['p', '/'], ['num', '2'], ['p', '/'], ['num', '3']]);
  assert.deepStrictEqual(toks('(a)/b/c'), [['p', '('], ['id', 'a'], ['p', ')'], ['p', '/'], ['id', 'b'], ['p', '/'], ['id', 'c']]);
  assert.deepStrictEqual(toks('a[0]/2/1'), [['id', 'a'], ['p', '['], ['num', '0'], ['p', ']'], ['p', '/'], ['num', '2'], ['p', '/'], ['num', '1']]);
  assert.deepStrictEqual(toks("'a'/2"), [['str', 'a'], ['p', '/'], ['num', '2']]);
  assert.deepStrictEqual(toks('}/a/'), [['p', '}'], ['re', '']]);
});

test('js-deps: regex con classi, escape, flag e righe non chiuse', () => {
  assert.deepStrictEqual(toks('x=/[/]/'), [['id', 'x'], ['p', '='], ['re', '']]);
  assert.deepStrictEqual(toks('x=/\\//'), [['id', 'x'], ['p', '='], ['re', '']]);
  assert.deepStrictEqual(toks('x=/a/gi;'), [['id', 'x'], ['p', '='], ['re', ''], ['p', ';']]);
  assert.deepStrictEqual(toks('x=/a/g+1'), [['id', 'x'], ['p', '='], ['re', ''], ['p', '+'], ['num', '1']]);
  assert.deepStrictEqual(toks('x=/a/'), [['id', 'x'], ['p', '='], ['re', '']]);
  assert.deepStrictEqual(toks('x=/a\ny'), [['id', 'x'], ['p', '='], ['p', '/'], ['id', 'a'], ['id', 'y']]);
  assert.deepStrictEqual(toks('/'), [['p', '/']]);
});

test('js-deps: extractDeps per import, export, require e import()', () => {
  assert.deepStrictEqual(deps("import x from 'a'"), [{ kind: 'static', spec: 'a', line: 1 }]);
  assert.deepStrictEqual(deps('import {\n a,\n b\n} from "c"'), [{ kind: 'static', spec: 'c', line: 1 }]);
  assert.deepStrictEqual(deps("\nimport 'd'"), [{ kind: 'static', spec: 'd', line: 2 }]);
  assert.deepStrictEqual(deps("import( 'e' )"), [{ kind: 'dynamic', spec: 'e', line: 1 }]);
  assert.deepStrictEqual(deps('import(x)'), [{ kind: 'dynamic', spec: null, line: 1 }]);
  assert.deepStrictEqual(deps("import('e' + x)"), [{ kind: 'dynamic', spec: null, line: 1 }]);
  assert.deepStrictEqual(deps('import.meta.url'), []);
  assert.deepStrictEqual(deps('import x;'), []);
  assert.deepStrictEqual(deps("\n\nrequire ( 'f' )"), [{ kind: 'require', spec: 'f', line: 3 }]);
  assert.deepStrictEqual(deps('require(x)'), [{ kind: 'require', spec: null, line: 1 }]);
  assert.deepStrictEqual(deps('require(`a`)'), [{ kind: 'require', spec: 'a', line: 1 }]);
  assert.deepStrictEqual(deps("obj.require('g')"), []);
  assert.deepStrictEqual(deps('require'), []);
  assert.deepStrictEqual(deps("export * from 'h'"), [{ kind: 'static', spec: 'h', line: 1 }]);
  assert.deepStrictEqual(deps("export { a } from 'i'"), [{ kind: 'static', spec: 'i', line: 1 }]);
  assert.deepStrictEqual(deps('export const x = 1'), []);
  assert.deepStrictEqual(deps("export {a};\nimport 'k'"), [{ kind: 'static', spec: 'k', line: 2 }]);
});

test('js-deps: findFrom si ferma dopo 400 token', () => {
  const src = (m) => 'export { ' + 'a '.repeat(m) + "} from 'z'";
  assert.deepStrictEqual(deps(src(5)), [{ kind: 'static', spec: 'z', line: 1 }]);
  assert.deepStrictEqual(deps(src(500)), []);
});

test('mutator js-deps: template, classi di regex, token mancanti e from', () => {
  assert.deepStrictEqual(toks('`a{b`'), [['str', 'a{b']]);
  assert.deepStrictEqual(toks('`a$b`'), [['str', 'a$b']]);
  assert.deepStrictEqual(toks('}}'), [['p', '}'], ['p', '}']]);
  assert.deepStrictEqual(toks('x=/[a/]/'), [['id', 'x'], ['p', '='], ['re', '']]);
  assert.deepStrictEqual(toks("'a'"), [['str', 'a']]);
  assert.deepStrictEqual(toks('a/*c*/'), [['id', 'a']]);
  assert.deepStrictEqual(deps('import'), []);
  assert.deepStrictEqual(deps('import x'), []);
  assert.deepStrictEqual(deps('import x from'), []);
  assert.deepStrictEqual(deps('import x from y'), []);
  assert.deepStrictEqual(deps('export'), []);
  assert.deepStrictEqual(deps('export *'), []);
  assert.deepStrictEqual(deps('export * from'), []);
  assert.deepStrictEqual(deps('require('), [{ kind: 'require', spec: null, line: 1 }]);
  assert.deepStrictEqual(deps('import('), [{ kind: 'dynamic', spec: null, line: 1 }]);
  assert.deepStrictEqual(deps("require('a'"), [{ kind: 'require', spec: null, line: 1 }]);
  assert.deepStrictEqual(deps("import {a, 'b' as c} from 'd'"), [{ kind: 'static', spec: 'd', line: 1 }]);
  assert.deepStrictEqual(deps("export {a, 'b'} from 'd'"), [{ kind: 'static', spec: 'd', line: 1 }]);
  assert.deepStrictEqual(deps("a;import x from 'b'"), [{ kind: 'static', spec: 'b', line: 1 }]);
  assert.deepStrictEqual(deps("a;\nexport * from 'b'"), [{ kind: 'static', spec: 'b', line: 2 }]);
  assert.deepStrictEqual(deps("import x;from 'b'"), []);
  assert.deepStrictEqual(deps("import {a} from\n'b'"), [{ kind: 'static', spec: 'b', line: 1 }]);
});

test('mutator: pointer 200/201, BOM, file mancante o non valido, list_cap esatto, ordini', async () => {
  await assertSchema([{ recipe: 'json_extract', glob: '*', pointer: '/' + 'a'.repeat(200) }, { recipe: 'json_extract', glob: '*', pointer: '/' + 'a'.repeat(250) }]);
  const bomRoot = mk({ 'b.json': '﻿{"a":[7]}' });
  const bv = await val(bomRoot, { recipe: 'json_extract', glob: 'b.json', pointer: '/a/0' });
  assert.deepStrictEqual(bv.data, [['b.json', { status: 'found', value: 7 }]]);
  const gone = await val(mk({ 'r.json': '{}' }), { recipe: 'config_compare', left: 'nope.json', right: 'r.json' });
  assert.deepStrictEqual(gone.data, []);
  assert.equal(gone.meta.equal, null);
  assert.deepStrictEqual(gone.meta.invalid, ['nope.json']);
  const bad = await val(mk({ 'l.json': '{x', 'r.json': '{}' }), { recipe: 'config_compare', left: 'l.json', right: 'r.json' });
  assert.deepStrictEqual(bad.data, []);
  assert.equal(bad.meta.equal, null);
  assert.deepStrictEqual(bad.meta.invalid, ['l.json']);
  const files = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`m/f${String(i).padStart(4, '0')}.json`, '1']));
  await assertIncomplete(mk(files(1001)), { recipe: 'json_extract', glob: 'm/*.json', pointer: '' }, 'list_cap=1\\)');
  await assertIncomplete(mk(files(1003)), { recipe: 'json_extract', glob: 'm/*.json', pointer: '' }, 'list_cap=3\\)');
  const dup = await val(mk({ 'a1': 'xx', 'a2': 'xx', 'b1': 'yyyy', 'b2': 'yyyy', 'c1': 'zzzzzz', 'c2': 'zzzzzz' }), { recipe: 'duplicate_detection', glob: '*' });
  assert.deepStrictEqual(dup.data.map((g) => g[1]), [2, 4, 6]);
  const dupRev = await val(mk({ 'a1': 'zzzzzz', 'a2': 'zzzzzz', 'b1': 'yyyy', 'b2': 'yyyy', 'c1': 'xx', 'c2': 'xx' }), { recipe: 'duplicate_detection', glob: '*' });
  assert.deepStrictEqual(dupRev.data.map((g) => g[1]), [6, 4, 2]);
  const min = await val(mk({ 'a': 'xx', 'b': 'xx' }), { recipe: 'duplicate_detection', glob: '*', minBytes: 2 });
  assert.equal(min.meta.groups, 1);
  const txtOnly = await val(mk({ 'a.js': '// foo\n' }), { recipe: 'symbol_refs', glob: '*', symbol: 'foo' });
  assert.deepStrictEqual(txtOnly.data, [['a.js', 1, 0]]);
  const rows = await val(mk({ 'b.js': 'foo foo\nfoo', 'a.js': 'foo' }), { recipe: 'symbol_refs', glob: '*', symbol: 'foo' });
  assert.deepStrictEqual(rows.data, [['a.js', 1, 1], ['b.js', 3, 3]]);
  const inv = await val(mk({ 'z.b': '', 'a.c': '', 'm.a': '' }), { recipe: 'project_inventory' });
  assert.deepStrictEqual(inv.data.map((r) => r[0]), inv.data.map((r) => r[0]).slice().sort());
});

test('js-deps: countIdent, countTextual, resolveSpec, isRelative, isSupported', () => {
  assert.strictEqual(jsDeps.countIdent(jsDeps.tokenize("a.a; 'a'; a"), 'a'), 3);
  assert.strictEqual(jsDeps.countIdent(jsDeps.tokenize('ab'), 'a'), 0);
  assert.strictEqual(jsDeps.countTextual('a ab $a a1 a_ xa.a', 'a'), 2);
  assert.strictEqual(jsDeps.countTextual('$a $a x$a', '$a'), 2);
  assert.strictEqual(jsDeps.countTextual('', 'a'), 0);
  const f = new Set(['src/b.js', 'c.cjs', 'src/d/index.js', 'src/e', 'src/e.js', 'src/m.mjs']);
  assert.strictEqual(jsDeps.resolveSpec('src/a.js', './b', f), 'src/b.js');
  assert.strictEqual(jsDeps.resolveSpec('src/a.js', '../c', f), 'c.cjs');
  assert.strictEqual(jsDeps.resolveSpec('src/a.js', './d', f), 'src/d/index.js');
  assert.strictEqual(jsDeps.resolveSpec('src/a.js', './e', f), 'src/e');
  assert.strictEqual(jsDeps.resolveSpec('src/a.js', './m', f), 'src/m.mjs');
  assert.strictEqual(jsDeps.resolveSpec('src/a.js', './zz', f), null);
  for (const s of ['.', '..', './x', '../x']) assert.strictEqual(jsDeps.isRelative(s), true, s);
  for (const s of ['x', '.x', '..x', '/a']) assert.strictEqual(jsDeps.isRelative(s), false, s);
  for (const s of ['a.js', 'a.JS', 'a.cjs', 'a.mjs']) assert.strictEqual(jsDeps.isSupported(s), true, s);
  for (const s of ['a.ts', 'a', 'js']) assert.strictEqual(jsDeps.isSupported(s), false, s);
  assert.deepStrictEqual(jsDeps.LANGUAGES, ['javascript', 'commonjs', 'esm']);
});
