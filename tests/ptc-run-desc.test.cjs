'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { TOOLS, runDescription } = require(path.join(__dirname, '..', 'tools', 'ptc-local', 'ptc-mcp-server.cjs'));
const { RECIPES } = require(path.join(__dirname, '..', 'tools', 'ptc-local', 'recipes.cjs'));
const { runPlan, canonical } = require(path.join(__dirname, '..', 'tools', 'ptc-local', 'ptc-local.cjs'));

const desc = TOOLS[0].description;

test('ogni ricetta del registro e elencata come id(args)', () => {
  for (const r of Object.values(RECIPES)) assert.ok(desc.includes(`${r.id}(${r.args.join(',')})`), r.id);
});

test('la descrizione coincide con runDescription(RECIPES)', () => {
  assert.equal(desc, runDescription(RECIPES));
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

test('cita ptc_validate, la forma piano e Read/Grep', () => {
  assert.ok(desc.includes('ptc_validate'));
  assert.ok(desc.includes('{"version":1,"steps":[...],"output":"id"}'));
  assert.ok(desc.includes('Read o Grep'));
});

test('l esempio di ricetta e JSON valido e supera la validazione', async () => {
  const found = desc.match(/\{"recipe":[^}]*\}/g);
  assert.equal(found.length, 1);
  assert.ok(JSON.parse(found[0]).recipe);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-desc-'));
  try {
    const res = await runPlan(found[0], { root, validateOnly: true });
    assert.equal(res.exitCode, 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('byte canonici e lunghezza entro i limiti', () => {
  assert.ok(Buffer.byteLength(canonical({ tools: TOOLS })) < 1448);
  assert.ok(desc.length < 1500);
});
