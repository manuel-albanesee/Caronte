'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const admissionPath = require.resolve('../.claude/routing/formal/admission.cjs');
const effectsPath = require.resolve('../.claude/routing/formal/effects.cjs');
const code = `
const assert = require('node:assert/strict');
Object.defineProperty(process, 'platform', { value: 'win32' });
const fs = require('node:fs');
const admission = require(${JSON.stringify(admissionPath)});
const effects = require(${JSON.stringify(effectsPath)});
fs.realpathSync = () => { throw Error('unexpected filesystem access'); };
assert.equal(effects.trustedHostPath('C:\\\\caronte\\\\policy.json'), false);
assert.throws(() => admission.registerAuthority(), { code: 'FV_ADMISSION_UNTRUSTED' });
assert.throws(() => admission.requestBroker({}), { code: 'FV_ADMISSION_BROKER_UNAVAILABLE' });
`;
test('la selezione Windows nega prima di cercare il broker POSIX', () => {
  const result = spawnSync(process.execPath, ['-e', code], { encoding: 'utf8' });
  assert.equal(result.status, 0, `${result.error || ''}\n${result.stderr}`);
});
test('Windows reale nega la registrazione e l’uso del broker POSIX', t => {
  if (process.platform !== 'win32') return t.skip('Richiede Windows reale');
  const admission = require(admissionPath), effects = require(effectsPath);
  assert.equal(effects.trustedHostPath(path.resolve('.')), false);
  assert.throws(() => admission.registerAuthority(), { code: 'FV_ADMISSION_UNTRUSTED' });
  assert.throws(() => admission.requestBroker({}), { code: 'FV_ADMISSION_BROKER_UNAVAILABLE' });
});
