'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawnSync } = require('node:child_process');
test('pubblicazione host con stato privato e builder separato', { timeout: 120000 }, t => {
  if (process.platform !== 'linux') return t.skip('Richiede Linux');
  const probe = spawnSync('docker', ['--version'], { encoding: 'utf8' });
  if (probe.error?.code === 'ENOENT' && !process.env.CARONTE_REQUIRE_LIFECYCLE_CI) return t.skip('Docker non installato');
  assert.equal(probe.status, 0, probe.stderr);
  const configured = process.env.CARONTE_REAL_Z3_TOOLS || process.env.CARONTE_FORMAL_TOOLS || path.join(os.homedir(), '.caronte', 'formal-tools');
  if (!fs.existsSync(configured) && !process.env.CARONTE_REQUIRE_LIFECYCLE_CI) return t.skip('Strumenti formali non installati');
  assert.ok(fs.existsSync(configured), 'Strumenti formali richiesti per la prova CI');
  const tools = fs.realpathSync(configured), root = path.resolve(__dirname, '..');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'admission-gitconfig-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const config = path.join(temp, 'gitconfig');
  const passwd = path.join(temp, 'passwd'), group = path.join(temp, 'group');
  fs.writeFileSync(passwd, 'root:x:0:0:root:/root:/bin/sh\nworker:x:1000:2000:worker:/work/home-worker:/bin/sh\norchestrator:x:1001:2000:orchestrator:/work/home-orchestrator:/bin/sh\n', { mode: 0o644 });
  fs.writeFileSync(group, 'root:x:0:\nfixture:x:2000:worker,orchestrator\n', { mode: 0o644 });
  fs.writeFileSync(config, '[safe]\n\tdirectory = /work/project\n', { mode: 0o644 });
  const result = spawnSync('docker', ['run', '--rm', '--network', 'none', '--read-only',
    '--tmpfs', '/etc/caronte:rw,exec,nosuid,nodev,mode=755', '--tmpfs', '/work:rw,mode=755', '--tmpfs', '/tmp:rw,mode=1777',
    '--mount', `type=bind,src=${root},dst=/source,readonly`, '--mount', `type=bind,src=${tools},dst=/tools,readonly`,
    '--mount', `type=bind,src=${config},dst=/etc/gitconfig,readonly`,
    '--mount', `type=bind,src=${passwd},dst=/etc/passwd,readonly`, '--mount', `type=bind,src=${group},dst=/etc/group,readonly`,
    'node:22-bookworm', 'node', '/source/tests/fixtures/admission-host/publication-container.cjs', 'host'],
  { encoding: 'utf8', timeout: 115000 });
  assert.equal(result.status, 0, `${result.error || ''}\n${result.stdout}\n${result.stderr}`);
  assert.match(result.stdout, /protected-publication: ok/);
  assert.match(result.stdout, /budget-crash-replay: ok/);
  assert.match(result.stdout, /lifecycle-host-transition: ok/);
  assert.match(result.stdout, /recovery-faults: ok/);
});
