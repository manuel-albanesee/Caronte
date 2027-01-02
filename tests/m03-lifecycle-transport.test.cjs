'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const path = require('node:path'), { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const fixture = 'tests/fixtures/admission-host/lifecycle-protocol.py';
const modulePath = '.claude/routing/formal/lifecycle-transport.py';
test('trasporto lifecycle: credenziali kernel e framing', t => {
  if (process.platform !== 'linux') return t.skip('Richiede Linux');
  const result = spawnSync('python3', [path.join(root, fixture), path.join(root, modulePath)], { encoding: 'utf8' });
  assert.equal(result.status, 0, `${result.error || ''}\n${result.stderr}`);
  assert.match(result.stdout, /(?:local-peer|separate-uid): ok/);
});
test('trasporto lifecycle: runner, worker e orchestratore con UID reali distinti', { timeout: 120000 }, t => {
  if (process.platform !== 'linux') return t.skip('Richiede Linux');
  const probe = spawnSync('docker', ['--version'], { encoding: 'utf8' });
  if (probe.error?.code === 'ENOENT') return t.skip('Docker non installato');
  assert.equal(probe.status, 0, probe.stderr);
  const result = spawnSync('docker', ['run', '--rm', '--network', 'none', '--read-only', '--tmpfs', '/tmp:rw,mode=1777', '--mount', `type=bind,src=${root},dst=/source,readonly`, 'node:22-bookworm', 'python3', `/source/${fixture}`, `/source/${modulePath}`], { encoding: 'utf8', timeout: 115000 });
  assert.equal(result.status, 0, `${result.error || ''}\n${result.stdout}\n${result.stderr}`);
  assert.match(result.stdout, /separate-uid: ok/);
});
