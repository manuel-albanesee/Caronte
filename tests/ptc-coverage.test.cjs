'use strict';
// Copertura dei dati: ogni causa di troncamento blocca le aggregazioni (E_INCOMPLETE); T08-T11, T29.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { runPlan, EXIT } = require('../tools/ptc-local/ptc-local.cjs');
const cov = require('../tools/ptc-local/coverage.cjs');

function mk(files) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-cov-')));
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}
const grepArgs = (extra) => ({ pattern: 'hit', glob: 'src/**/*.txt', ...extra });
const groupPlan = (args, extra = {}) => ({
  version: 1,
  ...extra,
  steps: [
    { id: 'g', tool: 'grep', args },
    { id: 'by', op: 'group', from: 'g', by: 'path', aggregates: { n: { fn: 'count' } } },
  ],
  output: 'by',
});
const run = (plan, root) => runPlan(JSON.stringify(plan), { root });
async function incomplete(files, args, cause) {
  const r = await run(groupPlan(args), mk(files));
  assert.equal(r.exitCode, EXIT.E_INCOMPLETE);
  const e = JSON.parse(r.stdout).error;
  assert.equal(e.code, 'E_INCOMPLETE');
  assert.match(e.message, new RegExp(cause + '=\\d+'));
  return r;
}

test('EXIT.E_INCOMPLETE e distinto dagli altri codici', () => {
  const others = Object.entries(EXIT).filter(([k]) => k !== 'E_INCOMPLETE').map(([, v]) => v);
  assert.ok(!others.includes(EXIT.E_INCOMPLETE));
  assert.ok(![0, 1, 2].includes(EXIT.E_INCOMPLETE));
});

test('T08 list_cap: 1000 esatti sono completi, 1001 no', async () => {
  const ok = await run(groupPlan(grepArgs()), mk({ 'src/a.txt': 'hit\n'.repeat(1000) }));
  assert.equal(ok.exitCode, 0);
  assert.deepEqual(JSON.parse(ok.stdout), [{ key: 'src/a.txt', n: 1000 }]);
  await incomplete({ 'src/a.txt': 'hit\n'.repeat(1001) }, grepArgs(), 'list_cap');
});

test('T09 ultimo file oltre il taglio: nessuna classifica parziale', async () => {
  const files = { 'src/a.txt': 'hit\n'.repeat(600), 'src/b.txt': 'hit\n'.repeat(600), 'src/c.txt': 'hit\n'.repeat(900) };
  await incomplete(files, grepArgs(), 'list_cap');
});

test('T29 maxPerFile=1 su due righe valide: nessun totale dichiarato esatto', async () => {
  const r = await incomplete({ 'src/a.txt': 'hit\nhit\n' }, grepArgs({ maxPerFile: 1 }), 'max_per_file');
  assert.ok(!/"n":/.test(r.stdout));
});

test('T10 file_too_large: 262144 byte completo, 262145 incompleto', async () => {
  const line = 'x'.repeat(99) + '\n';
  const body = (n) => 'hit\n' + line.repeat(Math.floor((n - 4) / 100)) + 'y'.repeat((n - 4) % 100);
  const ok = await run(groupPlan(grepArgs()), mk({ 'src/a.txt': body(262144) }));
  assert.equal(ok.exitCode, 0);
  await incomplete({ 'src/a.txt': body(262145) }, grepArgs(), 'file_too_large');
});

test('T10 binario (NUL): dichiarato incompleto; testo vuoto: completo', async () => {
  await incomplete({ 'src/a.txt': Buffer.from('hit\0hit\n') }, grepArgs(), 'binary');
  const r = await run(groupPlan(grepArgs()), mk({ 'src/a.txt': '' }));
  assert.equal(r.exitCode, 0);
  assert.deepEqual(JSON.parse(r.stdout), []);
});

test('T11 riga oltre 500 caratteri: frammento abbreviato dichiarato', async () => {
  await incomplete({ 'src/a.txt': 'x'.repeat(600) + ' hit\n' }, grepArgs(), 'text_truncated');
});

test('preview: output marcato incompleto, senza errore', async () => {
  const plan = { version: 1, preview: true, steps: [{ id: 'g', tool: 'grep', args: grepArgs() }, { id: 't', op: 'take', from: 'g.matches', n: 1 }], output: 't' };
  const r = await run(plan, mk({ 'src/a.txt': 'hit\n'.repeat(1001) }));
  assert.equal(r.exitCode, 0);
  const o = JSON.parse(r.stdout);
  assert.equal(o.preview, true);
  assert.equal(o.incomplete, true);
  assert.equal(o.causes.list_cap, 1);
  assert.ok('data' in o);
});

test('preview con dati completi: output invariato', async () => {
  const root = mk({ 'src/a.txt': 'hit\n' });
  const a = await run(groupPlan(grepArgs(), { preview: true }), root);
  const b = await run(groupPlan(grepArgs()), root);
  assert.equal(a.stdout, b.stdout);
  assert.equal(a.exitCode, 0);
});

const takePlan = (extra = {}) => ({ version: 1, ...extra, steps: [{ id: 'g', tool: 'grep', args: grepArgs() }, { id: 't', op: 'take', from: 'g.matches', n: 1 }], output: 't' });

test('output finale incompleto senza preview: avviso su stderr, stdout ed exit invariati', async () => {
  const r = await run(takePlan(), mk({ 'src/a.txt': 'hit\n'.repeat(1001) }));
  assert.equal(r.exitCode, 0);
  assert.match(r.stderr, /^AVVISO: output incompleto \(list_cap=\d+\)\n$/);
  assert.ok(Array.isArray(JSON.parse(r.stdout)));
  assert.ok(!r.stderr.includes(os.tmpdir()));
});

test('output completo: nessun avviso, stdout identico con o senza preview', async () => {
  const root = mk({ 'src/a.txt': 'hit\n' });
  const a = await run(takePlan(), root);
  const b = await run(takePlan({ preview: true }), root);
  assert.ok(!a.stderr);
  assert.equal(a.stdout, b.stdout);
});

test('preview non booleano: errore di schema', async () => {
  const r = await run(groupPlan(grepArgs(), { preview: 'si' }), mk({ 'src/a.txt': 'hit\n' }));
  assert.equal(JSON.parse(r.stdout).error.code, 'E_SCHEMA');
});

test('modulo coverage: add, merge, absorb, assertComplete', () => {
  const a = cov.empty();
  assert.equal(a.complete, true);
  cov.add(a, 'max_walk', 0);
  assert.equal(a.complete, true);
  cov.add(a, 'max_walk', 2);
  assert.equal(a.complete, false);
  assert.equal(cov.merge(a, cov.empty()).causes.max_walk, 2);
  const t = cov.empty();
  cov.absorb(t, a);
  cov.absorb(t, null);
  assert.equal(t.causes.max_walk, 2);
  assert.throws(() => cov.assertComplete(t, 'group'), (e) => e.code === 'E_INCOMPLETE' && /max_walk=2/.test(e.message));
  assert.doesNotThrow(() => cov.assertComplete(cov.empty(), 'group'));
});
