'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { incomplete } = require('../.icm/caronte-m00s/03_disponibilita/verify.cjs');
test('la verifica ICM distingue zero skip, skip reali e fallimenti del runner', () => {
  assert.equal(incomplete({ status: 0, stdout: 'ok 1 - test\n# skipped 0\n' }), false);
  assert.equal(incomplete({ status: 0, stdout: 'ok 1 - test # SKIP non disponibile\n# skipped 1\n' }), true);
  assert.equal(incomplete({ status: 0, stdout: '# skipped 1\n' }), true);
  assert.equal(incomplete({ status: 1, stdout: '# skipped 0\n' }), true);
  assert.equal(incomplete({ status: null, error: { code: 'ETIMEDOUT' }, stdout: '' }), true);
});
