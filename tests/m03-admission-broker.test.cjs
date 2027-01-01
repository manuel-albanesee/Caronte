'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const path = require('node:path'), { spawnSync } = require('node:child_process');
test('protocollo broker: credenziali kernel, framing e replay', t => {
  if (process.platform !== 'linux') return t.skip('Richiede SO_PEERCRED Linux');
  const broker = path.join(__dirname, '../.claude/routing/formal/admission-broker.py');
  const fixture = path.join(__dirname, 'fixtures/admission-host/protocol.py');
  const result = spawnSync('python3', [fixture, broker], { encoding: 'utf8' });
  assert.equal(result.status, 0, `${result.error || ''}\n${result.stderr}`);
  assert.match(result.stdout, /protocol: ok/);
});
