'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { distinguish, resolve, freezeBytes } = require('../formal/synthesis/intent.cjs');
const example = { consumed: 0, reserved: 0, quota: 10, limit: 10 };
test('la soglia distingue > da >= e la regola esistente risolve', () => {
  const witness = distinguish([example]);
  assert.deepEqual(witness, { input: example, inclusive: true, strict: false });
  const corpus = JSON.parse(fs.readFileSync('tests/fixtures/synthesis/reserve-public.json'));
  const examples = corpus.map(e => ({ consumed: 0, reserved: 0, quota: e.quota, limit: e.limit, accepted: e.expected === 'accepted' }));
  assert.deepEqual(resolve(witness, examples), { status: 'resolved-by-existing-example', choice: 'inclusive' });
  assert.equal(resolve(witness, []).status, 'needs-owner');
  assert.equal(resolve(witness, [{ ...example, accepted: true }, { ...example, accepted: false }]).status, 'needs-owner');
  assert.equal(distinguish([{ ...example, quota: 9 }]), null);
  assert.throws(() => distinguish([{ ...example, quota: Number.MAX_SAFE_INTEGER, consumed: 1 }]));
});
test('una bozza del modello non approva né congela', () => {
  assert.throws(() => freezeBytes(Buffer.from('draft'), { status: 'model-approved', choice: 'inclusive' }));
  assert.equal(freezeBytes(Buffer.from('x'), { status: 'resolved-by-existing-example', choice: 'inclusive' }).bytes, 1);
});
test('host congela e avvia il generatore con snapshot in sola lettura', t => {
  const os = require('node:os'), path = require('node:path');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'f0102-host-'));
  t.after(() => { for (const dir of fs.readdirSync(root)) { const frozen = path.join(root, dir, 'frozen'); if (fs.existsSync(frozen)) fs.chmodSync(frozen, 0o700); } fs.rmSync(root, { recursive: true, force: true }); });
  const { run } = require('../formal/synthesis/freeze-run.cjs');
  const result = run('tests/fixtures/synthesis/generator.cjs', root);
  assert.match(result.stdout, /scrittura negata/);
  const predicate = require(path.join(result.output, 'predicate.cjs'));
  assert.equal(predicate(true, 0, 0, 10, 10), true);
  assert.equal(predicate(true, 0, 0, 11, 10), false);
  assert.equal(predicate(false, 0, 0, 10, 10), false);
  assert.equal(require('node:crypto').createHash('sha256').update(fs.readFileSync(result.snapshot)).digest('hex'), result.sha256);
});
