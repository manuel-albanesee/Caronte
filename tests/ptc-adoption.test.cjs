'use strict';
// Adozione PTC (fase 01_adozione): alwaysLoad, use per ricetta, multi_grep output, tetto ricette, icm_summary per id, chiave cache.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const TOOLS = path.join(__dirname, '..', 'tools', 'ptc-local');
const { runPlan, EXIT } = require(path.join(TOOLS, 'ptc-local.cjs'));
const { RECIPES } = require(path.join(TOOLS, 'recipes.cjs'));
const { TOOLS: MCP_TOOLS, runDescription } = require(path.join(TOOLS, 'ptc-mcp-server.cjs'));
const { createCache } = require(path.join(TOOLS, 'cache.cjs'));

function mk(files) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-adopt-')));
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}
const run = (root, r, extra = {}) => runPlan(JSON.stringify(r), { root, useWorker: false, ...extra });
const val = async (root, r, extra) => JSON.parse((await run(root, r, extra)).stdout);

test('(a) alwaysLoad solo su ptc_run', () => {
  const byName = Object.fromEntries(MCP_TOOLS.map((t) => [t.name, t]));
  assert.equal(byName.ptc_run._meta['anthropic/alwaysLoad'], true);
  assert.equal(byName.ptc_validate._meta, undefined);
});

test('(b) use breve e descrizione una riga per ricetta', () => {
  for (const r of Object.values(RECIPES)) {
    assert.ok(typeof r.use === 'string' && r.use.length > 0 && r.use.length <= 60 && !/\n/.test(r.use), r.id);
  }
  assert.match(RECIPES.file_headers.use, /match/);
  const desc = runDescription(RECIPES);
  assert.ok(desc.length < 1500, String(desc.length));
  for (const r of Object.values(RECIPES)) assert.ok(desc.split('\n').some((l) => l.startsWith(r.id + '(') && l.endsWith(': ' + r.use)), r.id);
  const mcpDesc = MCP_TOOLS[0].description;
  for (const id of ['icm_summary', 'file_stats', 'multi_grep']) assert.ok(mcpDesc.split('\n').some((l) => l.startsWith(id + '(') && l.endsWith(': ' + RECIPES[id].use)), id);
  assert.equal(mcpDesc.split('\n').filter((l) => /^[a-z_]+\(.*\): /.test(l)).length, 3);
  assert.match(mcpDesc, /Per un lookup singolo usa Read o Grep/);
  assert.match(mcpDesc, /output=counts\|text/);
  const preamble = desc.split('Ricette:')[0];
  for (const op of ['icm_summary', 'file_stats', 'multi_grep']) assert.ok(preamble.includes(op), op);
  assert.ok(!preamble.includes('file_headers'));
  assert.ok(desc.split('Ricette:')[1].includes('file_headers('));
  assert.ok(!mcpDesc.includes('file_headers('));
  assert.ok(!MCP_TOOLS.some((t) => t.description.includes('file_headers(')));
  assert.ok(!/usala subito/.test(desc));
});

test('(c) multi_grep output counts e text', async () => {
  const long = 'x' + 'a'.repeat(400);
  const root = mk({ 'd/a.txt': 'uno\nfoo bar\n' + long + '\n', 'd/b.txt': 'niente\n' });
  const t = await val(root, { recipe: 'multi_grep', patterns: ['foo', '^x'], glob: 'd/*.txt', output: 'text' });
  assert.equal(t.data.length, 1);
  assert.equal(t.data[0][0], 'd/a.txt');
  assert.deepStrictEqual(t.data[0][1][0], [2, 'foo bar']);
  assert.equal(t.data[0][1][1][0], 3);
  assert.equal(t.data[0][1][1][1].length, 300);
  assert.equal(t.meta.cutLines, 1);
  const c = await val(root, { recipe: 'multi_grep', patterns: ['foo'], glob: 'd/*.txt' });
  const d = await val(root, { recipe: 'multi_grep', patterns: ['foo'], glob: 'd/*.txt', output: 'counts' });
  assert.deepStrictEqual(c, d);
  assert.equal(c.meta.cutLines, undefined);
  const bad = await run(root, { recipe: 'multi_grep', patterns: ['foo'], glob: 'd/*.txt', output: 'json' });
  assert.equal(bad.exitCode, EXIT.E_SCHEMA);
});

test('(c) confini di clipLine: 300, 301 e surrogati', async () => {
  const text = async (line) => {
    const root = mk({ 'd/a.txt': line + '\n' });
    const v = await val(root, { recipe: 'multi_grep', patterns: ['.'], glob: 'd/*.txt', output: 'text' });
    return { t: v.data[0][1][0][1], cut: v.meta.cutLines };
  };
  const e300 = await text('a'.repeat(300));
  assert.equal(e300.t, 'a'.repeat(300));
  assert.equal(e300.cut, 0);
  const e301 = await text('a'.repeat(301));
  assert.equal(e301.t.length, 300);
  assert.equal(e301.cut, 1);
  for (const cp of [0x10000, 0x10FFFF, 0x1F600]) {
    const s = String.fromCodePoint(cp);
    const at299 = await text('a'.repeat(299) + s + 'bb');
    assert.equal(at299.t, 'a'.repeat(299));
    assert.equal(at299.cut, 1);
    const at298 = await text('a'.repeat(298) + s + 'bb');
    assert.equal(at298.t, 'a'.repeat(298) + s);
    assert.equal(at298.t.length, 300);
  }
});

test('(d) tetto 32768 per le ricette, 16384 per i piani liberi', async () => {
  const line = 'k' + 'b'.repeat(99) + '\n';
  const mid = mk({ 'm.txt': line.repeat(200) });
  const ok = await run(mid, { recipe: 'multi_grep', patterns: ['^k'], glob: 'm.txt', output: 'text' });
  assert.equal(ok.exitCode, 0, ok.stdout);
  assert.ok(Buffer.byteLength(ok.stdout) > 16384);
  const big = mk({ 'g.txt': ('k' + 'b'.repeat(299) + '\n').repeat(200) });
  const over = await run(big, { recipe: 'multi_grep', patterns: ['^k'], glob: 'g.txt', output: 'text' });
  assert.equal(over.exitCode, EXIT.E_OUTPUT_TOO_LARGE);
  const msg = JSON.parse(over.stdout).error.message;
  assert.match(msg, /32768/);
  assert.match(msg, /Rimedio:/);
});

test('(e) icm_summary accetta id, cartella e percorso .json', async () => {
  const man = JSON.stringify({ version: 1, runId: 'r9', stages: [{ id: 's1', contract: 's1/CONTEXT.md', dependsOn: [], inputs: [], outputs: ['s1/o.md'], verify: { command: 'node', args: ['-v'] } }] });
  const root = mk({ '.icm/r9/run.json': man });
  for (const run_ of ['r9', '.icm/r9', '.icm/r9/', '.icm/r9/run.json']) {
    const v = await val(root, { recipe: 'icm_summary', run: run_ });
    assert.equal(v.data.runId, 'r9', run_);
  }
  const esc = await val(root, { recipe: 'icm_summary', run: '../x' });
  assert.notEqual(esc.data && esc.data.runId, 'r9');
  assert.equal(esc.data && esc.data.state, 'missing');
});

test('(f) la cache distingue i pattern con lo stesso glob', async () => {
  const root = mk({ 'a.txt': 'alfa\nbeta\n' });
  const cache = createCache(mk({}));
  const one = await run(root, { recipe: 'multi_grep', patterns: ['alfa'], glob: 'a.txt', output: 'text' }, { cache });
  const two = await run(root, { recipe: 'multi_grep', patterns: ['beta'], glob: 'a.txt', output: 'text' }, { cache });
  assert.notEqual(one.stdout, two.stdout);
  assert.deepStrictEqual(JSON.parse(two.stdout).data[0][1], [[2, 'beta']]);
  const again = await run(root, { recipe: 'multi_grep', patterns: ['alfa'], glob: 'a.txt', output: 'text' }, { cache });
  assert.equal(again.stdout, one.stdout);
});
