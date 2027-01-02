'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const state = require('../.claude/routing/state.cjs');

test('la perdita osservata revoca atomicamente, conserva le operazioni e richiede un nuovo grant', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'solver-revocation-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const solver = path.join(dir, 'solver');
  fs.writeFileSync(solver, 'available');
  const verify = () => fs.accessSync(solver);
  const request = { id: '11111111-1111-4111-8111-111111111111', session: 's', requestId: 'r', requestDigest: 'a'.repeat(64) };
  const stateDir = path.join(dir, 'state');
  state.authorize(stateDir, request, () => [], verify);
  const first = state.readGrant(stateDir);
  state.begin(stateDir, first, 'worker', { id: 'running', tool: 'Write', kind: 'edit' }, verify);
  fs.unlinkSync(solver);
  assert.throws(() => state.begin(stateDir, first, 'worker', { id: 'new', tool: 'Write', kind: 'edit' }, verify));
  const revoked = state.readGrant(stateDir);
  assert.equal(revoked.phase, 'DRAINING');
  assert.deepEqual(state.pendingOf(revoked), ['running']);
  assert.throws(() => state.release(stateDir, request.id), { code: 'FV_BUSY' });
  fs.writeFileSync(solver, 'available');
  assert.throws(() => state.begin(stateDir, revoked, 'worker', null, verify), { code: 'FV_STALE' });
  assert.throws(() => state.authorize(stateDir, request, () => [], verify), { code: 'FV_STALE' });
  state.complete(stateDir, { agent: 'worker', toolUseId: 'running' });
  state.drain(stateDir, request.id, { timeoutMs: 100, stop: () => 'non-provato' });
  state.release(stateDir, request.id);
  const next = state.authorize(stateDir, request, () => [], verify);
  assert.notEqual(next.generation, first.generation);
});

test('la guardia reale revoca prima di un diniego anticipato del brief', t => {
  const { spawnSync } = require('node:child_process');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'early-denial-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  assert.equal(spawnSync('git', ['init', '-q', root]).status, 0);
  const dir = state.stateDir(root);
  const request = { id: '11111111-1111-4111-8111-111111111111', session: 's', requestId: 'r', requestDigest: 'a'.repeat(64) };
  state.authorize(dir, request, () => []);
  const { validate } = require('../.claude/hooks/validate-agent-brief.cjs');
  assert.throws(() => validate({ tool_name: 'Agent', tool_input: {} }, root));
  assert.equal(state.readGrant(dir).revoked, true);
  assert.equal(state.readGrant(dir).phase, 'DRAINING');
});
