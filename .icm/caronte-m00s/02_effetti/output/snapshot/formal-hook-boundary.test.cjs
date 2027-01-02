'use strict';
// Processo locale reale e protocollo JSON dell'hook; nessuna chiamata a provider.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const kit = path.resolve(__dirname, '..');
const state = require('../.claude/routing/state.cjs');
const bwrap = '/usr/bin/bwrap';

test('protocollo hook reale nega la scrittura prima di quote o effetti e consente il drain host', { skip: process.platform !== 'linux' || !fs.existsSync(bwrap) }, t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hook-boundary-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const root = path.join(tmp, 'project'); fs.mkdirSync(path.join(root, '.claude/routing'), { recursive: true });
  fs.copyFileSync(path.join(kit, '.claude/routing/policy.json'), path.join(root, '.claude/routing/policy.json'));
  const unchanged = () => { assert.deepEqual(fs.readdirSync(root), ['.claude']); assert.deepEqual(fs.readdirSync(path.join(root, '.claude/routing')), ['policy.json']); };
  const id = '11111111-1111-4111-8111-111111111111';
  const prompt = `OBIETTIVO: Correggi un file\nINPUT: file del progetto\nFATTI: difetto osservato\nVINCOLI: modifica ammessa\nCAPABILITY: write\nREVIEW_ID: ${id}\nUSCITA: file corretto\nVERIFICA: controlla il file`;
  const request = { tool_name: 'Agent', session_id: 's', tool_use_id: 'r', cwd: root, tool_input: { subagent_type: 'implementazione-sonnet', prompt } };
  const worker = { tool_name: 'Write', agent_id: 'a', agent_type: 'implementazione-sonnet', session_id: 's', cwd: root, tool_input: { file_path: 'file.txt', content: 'cambiato' } };
  const run = (hook, event) => {
    const child = spawnSync(bwrap, ['--unshare-user', '--unshare-pid', '--die-with-parent', '--cap-drop', 'ALL', '--ro-bind', '/', '/', '--tmpfs', '/etc', '--bind', tmp, tmp, '--proc', '/proc', '--dev', '/dev', process.execPath, path.join(kit, '.claude/hooks', hook)], { cwd: root, input: JSON.stringify(event), encoding: 'utf8', env: { PATH: process.env.PATH || '/usr/bin:/bin' } });
    assert.equal(child.status, 0, child.stderr);
    const response = JSON.parse(child.stdout);
    assert.equal(response.hookSpecificOutput.permissionDecision, 'deny');
    assert.match(response.hookSpecificOutput.permissionDecisionReason, /Operazione protetta negata/);
  };
  run('validate-agent-brief.cjs', request);
  run('enforce-worker.cjs', worker);
  unchanged();
  const dir = path.join(tmp, 'host-state');
  state.authorize(dir, { id, session: 's', requestId: 'r', requestDigest: crypto.createHash('sha256').update('r').digest('hex') }, () => []);
  state.drain(dir, id, { timeoutMs: 100, stop: () => 'stopped' });
  state.release(dir, id);
  assert.equal(state.readGrant(dir), null);
  unchanged();
});
