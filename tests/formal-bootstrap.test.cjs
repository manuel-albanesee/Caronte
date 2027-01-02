'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { diagnose, render } = require('../.claude/routing/formal/doctor.cjs');
const { inspectEffect } = require('../.claude/routing/formal/effects.cjs');
test('doctor espone lo stato host e i verificatori necessari per la scrittura', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bootstrap-doctor-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'bootstrap-home-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const report = diagnose({ root, home, env: {} });
  assert.equal(report.hostStatus, 'missing');
  assert.deepEqual(report.writeGate.requiredVerifiers, ['Z3']);
  assert.equal(report.writeGate.allowed, false);
  assert.match(report.writeGate.code, /^FV_WRITE_/);
  assert.match(render(report), /Scrittura protetta: negata/);
  assert.deepEqual(inspectEffect(root, 'Read'), { allowed: true, requiredVerifiers: [], code: null });
});

test('setup esplicito in user namespace verifica gli archivi e non sovrascrive', { skip: process.platform !== 'linux' || !process.env.CARONTE_BOOTSTRAP_ASSET_DIR }, t => {
  const { spawnSync } = require('node:child_process');
  const assets = process.env.CARONTE_BOOTSTRAP_ASSET_DIR;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'host-install-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const target = path.join(dir, 'formal'), script = path.resolve(__dirname, '../tools/formal-tools/host-bootstrap.cjs');
  const args = ['-Ur', process.execPath, script, 'install', '--target', target, '--tla', path.join(assets, 'tla2tools.jar'), '--z3', path.join(assets, 'solver.zip')];
  const run = () => spawnSync('unshare', args, { encoding: 'utf8' });
  const installed = run(); assert.equal(installed.status, 0, installed.stderr);
  assert.equal(JSON.parse(fs.readFileSync(path.join(target, 'policy.json'))).mode, 'enforce');
  const formalTools = require('../tools/formal-tools/formal-tools.cjs');
  assert.equal(formalTools.check({ root: path.join(target, 'tools') }).ok, true);
  assert.ok(fs.existsSync(path.join(target, 'runtime/.claude/hooks/validate-agent-brief.cjs')));
  const runtime = path.join(target, 'runtime'), probe = path.join(runtime, 'installed-probe.cjs');
  fs.copyFileSync(path.join(__dirname, 'fixtures/m0801-installed-probe.cjs'), probe);
  const tested = spawnSync(process.execPath, [probe], { cwd:runtime, encoding:'utf8', env:{...process.env,CARONTE_FORMAL_TOOLS:path.join(target,'tools')} });
  assert.equal(tested.status, 0, tested.stderr);
  assert.deepEqual(JSON.parse(tested.stdout), {repair:'found-in-domain',cegis:'proved-in-b01-domain',denial:'FV_PROFILE_EMPTY',local:true});
  const settings = JSON.parse(fs.readFileSync(path.join(target, 'settings.host.json')));
  assert.equal(settings.env.CARONTE_ISOLATION, '1');
  assert.equal(settings.env.CARONTE_ISOLATION_MODULE, path.join(target, 'runtime/isolated-delivery.cjs'));
  assert.equal(settings.hooks.PreToolUse[0].hooks[0].args[0], path.join(target, 'runtime/.claude/hooks/validate-agent-brief.cjs'));
  assert.match(settings.env.CARONTE_ISOLATION_MODULE_SHA256, /^[0-9a-f]{64}$/);
  const again = run(); assert.notEqual(again.status, 0); assert.match(again.stderr, /non viene sovrascritto/);
  const bad = path.join(dir, 'bad.zip'), failedTarget = path.join(dir, 'failed'); fs.writeFileSync(bad, 'altered');
  const failed = spawnSync('unshare', ['-Ur', process.execPath, script, 'install', '--target', failedTarget, '--tla', path.join(assets, 'tla2tools.jar'), '--z3', bad], { encoding: 'utf8' });
  assert.notEqual(failed.status, 0); assert.match(failed.stderr, /sha256 errato/); assert.equal(fs.existsSync(failedTarget), false);
});

test('UNSAT, UNKNOWN e timeout non avviano retry automatici', () => {
  const { solvePlan } = require('../.claude/routing/formal/planner.cjs');
  const plan = { schemaVersion: 1, planId: 'p', tasks: [{ taskId: 'uno', dependsOn: [], duration: 1, worktreeId: 'main', access: 'write', allowedProfiles: ['a'] }] };
  const z3 = { file: '/finto/z3', version: '0', sha256: 'f'.repeat(64) };
  const cases = [[{ status: 1, stdout: 'unsat\n(error "model")\n(c0)\n' }, 'FV_PLAN_UNSAT'],
    [{ status: 0, stdout: 'unknown\n' }, 'FV_Z3_UNKNOWN'], [{ error: { code: 'ETIMEDOUT' } }, 'FV_Z3_TIMEOUT']];
  for (const [result, expected] of cases) {
    let calls = 0;
    const answer = solvePlan(plan, {}, { timeoutMs: 100, z3, spawn: () => { calls++; return result; } });
    assert.equal(answer.code, expected); assert.equal(calls, 1);
  }
});
