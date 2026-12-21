'use strict';
// Classifica grep -> group -> sort -> take: esatta su dati completi, E_INCOMPLETE su dati troncati (P0.2).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { runPlan, EXIT } = require('../tools/ptc-local/ptc-local.cjs');

function mk(files) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-rank-')));
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}
const rankPlan = () => ({
  version: 1,
  steps: [
    { id: 'g', tool: 'grep', args: { pattern: 'hit', glob: 'src/**/*.txt' } },
    { id: 'by', op: 'group', from: 'g', by: 'path', aggregates: { n: { fn: 'count' } } },
    { id: 's', op: 'sort', from: 'by', by: [{ field: 'n', order: 'desc' }] },
    { id: 't', op: 'take', from: 's', n: 2 },
  ],
  output: 't',
});
const run = (root) => runPlan(JSON.stringify(rankPlan()), { root });

test('classifica esatta su dati completi (exit 0)', async () => {
  const root = mk({ 'src/a.txt': 'hit\nhit\n', 'src/b.txt': 'hit\n' });
  const r = await run(root);
  assert.equal(r.exitCode, 0);
  assert.deepEqual(JSON.parse(r.stdout), [{ key: 'src/a.txt', n: 2 }, { key: 'src/b.txt', n: 1 }]);
});

test('1001 righe in un file: E_INCOMPLETE, non una classifica con A=1000', async () => {
  const root = mk({ 'src/a.txt': 'hit\n'.repeat(1001), 'src/b.txt': 'hit\n' });
  const r = await run(root);
  assert.equal(r.exitCode, EXIT.E_INCOMPLETE);
  assert.notEqual(EXIT.E_INCOMPLETE, 0);
  const e = JSON.parse(r.stdout).error;
  assert.equal(e.code, 'E_INCOMPLETE');
  assert.match(e.message, /list_cap=2/, 'eccedenza totale: 1002 match su un tetto di 1000');
  assert.ok(!r.stdout.includes('src/a.txt') && !r.stdout.includes(root), 'nessun percorso o contenuto nel messaggio');
});
