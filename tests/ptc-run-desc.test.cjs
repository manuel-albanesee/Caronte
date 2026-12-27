'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { TOOLS, runDescription, MCP_RECIPES, handleLine } = require(path.join(__dirname, '..', 'tools', 'ptc-local', 'ptc-mcp-server.cjs'));
const { RECIPES } = require(path.join(__dirname, '..', 'tools', 'ptc-local', 'recipes.cjs'));
const { compileRecipe, CONSTRAINTS, describeConstraint } = require(path.join(__dirname, '..', 'tools', 'ptc-local', 'compile-recipe.cjs'));
const { runPlan, canonical } = require(path.join(__dirname, '..', 'tools', 'ptc-local', 'ptc-local.cjs'));

const desc = TOOLS[0].description;
const BYTES_LIMIT = 1450; // byte canonici di tools: misurati 1398 + margine 52, vedi ptc-mcp-schema.test.cjs

test('le ricette ammesse sono elencate come id(args) con i vincoli, le altre assenti', () => {
  for (const r of Object.values(RECIPES)) {
    const args = r.args.map((a) => (CONSTRAINTS[r.id] && CONSTRAINTS[r.id][a] ? `${a}=${describeConstraint(CONSTRAINTS[r.id][a])}` : a));
    assert.equal(desc.includes(`${r.id}(${args.join(',')})`), MCP_RECIPES.includes(r.id), r.id);
    assert.equal(desc.includes(`${r.id}(`), MCP_RECIPES.includes(r.id), r.id);
  }
});

test('i vincoli attesi compaiono nella descrizione', () => {
  assert.ok(desc.includes('multi_grep(patterns,glob,output=counts|text)'));
  assert.ok(!desc.includes('grep_count('));
  assert.ok(runDescription(RECIPES).includes('grep_count(pattern,glob,unit=lines|occurrences,limit=1-100)'));
  for (const s of ['lines=1-20', 'mode=first|all', 'minBytes=0-262144', 'format=iso8601']) assert.ok(runDescription(RECIPES).includes(s), s);
});

test('vincoli coerenti con il check: valori elencati accettati, fuori respinti', () => {
  const base = { multi_grep: { patterns: ['x'], glob: 'a' }, grep_rank: { pattern: 'x', glob: 'a' }, grep_count: { pattern: 'x', glob: 'a' }, file_headers: { glob: 'a' }, file_sections: { path: 'a', start: 's' }, log_summary: { path: 'a', format: 'iso8601' }, duplicate_detection: { glob: 'a' } };
  for (const [id, args] of Object.entries(CONSTRAINTS)) {
    for (const [key, c] of Object.entries(args)) {
      const good = c.int ? [c.int[0], c.int[1]] : c.enum;
      const out = c.int ? [c.int[0] - 1, c.int[1] + 1, 1.5] : ['zz'];
      for (const v of good) assert.equal(compileRecipe({ recipe: id, ...base[id], [key]: v }).ok, true, `${id}.${key}=${v}`);
      for (const v of out) assert.equal(compileRecipe({ recipe: id, ...base[id], [key]: v }).ok, false, `${id}.${key}=${v}`);
    }
  }
});

test('la descrizione coincide con runDescription delle sole ricette ammesse', () => {
  assert.equal(desc, runDescription(Object.fromEntries(MCP_RECIPES.map((id) => [id, RECIPES[id]]))));
  assert.notEqual(desc, runDescription(RECIPES));
  assert.ok(desc.startsWith('Aggrega file locali in sola lettura, una chiamata, solo il risultato. Solo per: '));
  assert.ok(desc.endsWith('\nDiagnosi: ptc_validate.'));
});

test('descrizione di ptc_validate esatta', () => {
  assert.equal(TOOLS[1].description, 'Valida senza eseguire una ricetta ammessa da ptc_run (icm_summary, file_stats, multi_grep): {"valid":true} oppure un errore. Solo per debug.');
});

test('la descrizione e generata dal registro, non copiata', () => {
  const out = runDescription({ zz_fake: { id: 'zz_fake', args: ['a', 'b'] } });
  assert.ok(out.includes('zz_fake(a,b)'));
  assert.ok(!out.includes('dependency_scan('));
});

test('nessun rimando al contratto', () => {
  assert.ok(!desc.includes('Caronte_PTC_Locale_Contratto'));
  assert.ok(!desc.includes('Contratto'));
});

test('cita ptc_validate, E_SCOPE e Read/Grep, senza la forma piano', () => {
  assert.ok(desc.includes('ptc_validate'));
  assert.ok(desc.includes('E_SCOPE'));
  assert.ok(!desc.includes('"version":1'));
  assert.ok(desc.includes('Per un lookup singolo usa Read o Grep.'));
});

test('l esempio di ricetta e JSON valido e supera la validazione', async () => {
  const found = desc.match(/\{"recipe":[^}]*\}/g);
  assert.equal(found.length, 1);
  assert.ok(JSON.parse(found[0]).recipe);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-desc-'));
  try {
    const res = await runPlan(found[0], { root, validateOnly: true });
    assert.equal(res.exitCode, 0);
    const viaServer = await handleLine(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'ptc_validate', arguments: { plan: found[0] } } }));
    assert.equal(viaServer.result.isError, false);
    assert.deepEqual(JSON.parse(viaServer.result.content[0].text), { valid: true });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('byte canonici e lunghezza entro i limiti', () => {
  assert.ok(Buffer.byteLength(canonical({ tools: TOOLS })) < BYTES_LIMIT);
  assert.ok(desc.length < 1500);
});

test('il campo use compare dopo gli argomenti, e solo se presente', () => {
  const text = runDescription({ a: { id: 'uno', args: ['x'], use: 'solo qui' }, b: { id: 'due', args: [] } });
  assert.ok(text.includes('Ricette:\nuno(x): solo qui\ndue()\n'));
});
