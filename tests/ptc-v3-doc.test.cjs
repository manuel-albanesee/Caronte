const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { RECIPES } = require('../tools/ptc-local/recipes.cjs');
const { runPlan } = require('../tools/ptc-local/ptc-local.cjs');

const kit = path.resolve(__dirname, '..');
const doc = fs.readFileSync(path.join(kit, 'docs', 'Caronte_PTC_Ricette.md'), 'utf8');
const blocks = [...doc.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => m[1]);

test('ogni ricetta registrata e documentata', () => {
  for (const id of Object.keys(RECIPES)) assert.ok(doc.includes(id), id);
});

test('gli strumenti citati sono solo ptc_run e ptc_validate', () => {
  const names = new Set([...doc.matchAll(/\bptc_[a-z]+\b/g)].map((m) => m[0]));
  assert.deepStrictEqual([...names].sort(), ['ptc_run', 'ptc_validate'].filter((n) => names.has(n)));
});

test('l\'esempio del documento produce l\'output dichiarato', async () => {
  assert.strictEqual(blocks.length, 2);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-doc-'));
  const logDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-doc-log-'));
  try {
    fs.mkdirSync(path.join(root, 'docs'));
    fs.writeFileSync(path.join(root, 'docs', 'x.md'), '# X\nresto\n');
    const result = await runPlan(blocks[0], { root, logDir });
    assert.strictEqual(result.exitCode, 0);
    assert.deepStrictEqual(JSON.parse(result.stdout), JSON.parse(blocks[1]));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(logDir, { recursive: true, force: true });
  }
});
