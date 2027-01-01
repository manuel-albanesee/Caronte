'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { reserve } = require('../.claude/routing/formal/host-assignment-registry.cjs');
const modulePath = require.resolve('../.claude/routing/formal/host-assignment-registry.cjs');
test('host reserves each worker UID and delegation permanently and durably', t => {
  if (process.platform !== 'linux') return t.skip('Linux only');
  const dir = fs.mkdtempSync(path.join(process.cwd(), '.assignment-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const a = { workerUid: process.geteuid() + 10000, orchestratorUid: process.geteuid(), grantId: 'grant', generation: '1', agent: 'worker', admissionDigest: 'a'.repeat(64) };
  assert.deepEqual(reserve(dir, a), a);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'uid-' + a.workerUid, 'assignment.json'))), a);
  const script = `require(process.argv[1]).reserve(process.argv[2], JSON.parse(process.argv[3]))`;
  const again = value => spawnSync(process.execPath, ['-e', script, modulePath, dir, JSON.stringify(value)], { encoding: 'utf8' });
  assert.notEqual(again(a).status, 0);
  assert.notEqual(again({ ...a, grantId: 'different' }).status, 0);
  assert.notEqual(again({ ...a, workerUid: a.workerUid + 1 }).status, 0);
  assert.equal(again({ ...a, workerUid: a.workerUid + 2, grantId: 'another' }).status, 0);
});
test('registry rejects insecure storage and forged orchestrator', t => {
  if (process.platform !== 'linux') return t.skip('Linux only');
  const dir = fs.mkdtempSync(path.join(process.cwd(), '.assignment-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const a = { workerUid: process.geteuid() + 10000, orchestratorUid: process.geteuid() + 1, grantId: 'g', generation: '1', agent: 'w', admissionDigest: 'a'.repeat(64) };
  assert.throws(() => reserve(dir, a), /invalid assignment/);
  fs.chmodSync(dir, 0o770);
  assert.throws(() => reserve(dir, { ...a, orchestratorUid: process.geteuid() }), /untrusted registry/);
});

test('concurrent host processes cannot reserve the same worker UID', async t => {
  if (process.platform !== 'linux') return t.skip('Linux only');
  const dir = fs.mkdtempSync(path.join(process.cwd(), '.assignment-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const base = { workerUid: process.geteuid() + 20000, orchestratorUid: process.geteuid(), generation: '1', agent: 'worker', admissionDigest: 'a'.repeat(64) };
  const script = `require(process.argv[1]).reserve(process.argv[2], JSON.parse(process.argv[3]))`;
  const run = grantId => new Promise(resolve => {
    const child = spawn(process.execPath, ['-e', script, modulePath, dir, JSON.stringify({ ...base, grantId })], { stdio: 'ignore' });
    child.on('exit', code => resolve(code));
  });
  const results = await Promise.all([run('one'), run('two')]);
  assert.equal(results.filter(code => code === 0).length, 1);
  assert.equal(results.filter(code => code !== 0).length, 1);
});
