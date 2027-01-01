'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const path = require('node:path'), { spawnSync } = require('node:child_process');
test('registro host e worker separati in container', { timeout: 120000 }, t => {
  if (process.platform !== 'linux') return t.skip('Richiede Linux');
  const probe = spawnSync('docker', ['--version'], { encoding: 'utf8' });
  if (probe.error?.code === 'ENOENT') return t.skip('Docker non installato');
  assert.equal(probe.status, 0, probe.stderr);
  const root = path.resolve(__dirname, '..');
  const result = spawnSync('docker', ['run', '--rm', '--network', 'none', '--read-only', '--tmpfs', '/etc/caronte:rw,mode=755', '--tmpfs', '/work:rw,mode=777', '--tmpfs', '/tmp:rw,mode=1777', '--mount', `type=bind,src=${root},dst=/source,readonly`, 'node:22-bookworm', 'node', '/source/tests/fixtures/admission-host/container.cjs', 'host'], { encoding: 'utf8', timeout: 115000 });
  assert.equal(result.status, 0, `${result.error || ''}\n${result.stdout}\n${result.stderr}`);
  assert.match(result.stdout, /separate-uid: ok/);
});
