'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

test('guardia host reale: ripristino Z3 con worker distinto in container', { timeout: 300000 }, t => {
  if (process.platform !== 'linux') return t.skip('container Linux richiesto');
  const probe = spawnSync('docker', ['--version'], { encoding: 'utf8' });
  if (probe.error?.code === 'ENOENT') return t.skip('Docker non installato');
  assert.equal(probe.status, 0, probe.stderr);
  const kit = path.resolve(__dirname, '..');
  const tools = fs.realpathSync(process.env.CARONTE_REAL_Z3_TOOLS || process.env.CARONTE_FORMAL_TOOLS || path.join(os.homedir(), '.caronte', 'formal-tools'));
  const z3 = require('../.claude/routing/formal/z3.cjs').locateZ3({ root: tools });
  assert.ok(z3.file, JSON.stringify(z3));
  const result = spawnSync('docker', ['run', '--rm', '--network', 'none', '--read-only', '--tmpfs', '/etc/caronte:rw,exec,nosuid,nodev,mode=755', '--tmpfs', '/work:rw,mode=777', '--tmpfs', '/tmp:rw,mode=1777',
    '--mount', `type=bind,src=${kit},dst=/source,readonly`, '--mount', `type=bind,src=${tools},dst=/tools,readonly`,
    'node:22-bookworm', 'node', '/source/tests/fixtures/formal-recovery/container.cjs', 'host'], { encoding: 'utf8', timeout: 290000 });
  assert.equal(result.status, 0, `${result.error || ''}\n${result.stdout}\n${result.stderr}`);
  for (const phase of ['before', 'offline', 'after']) assert.match(result.stdout, new RegExp(phase + ': ok'));
});
