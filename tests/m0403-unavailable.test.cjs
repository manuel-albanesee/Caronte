'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { solvePlan } = require('../.claude/routing/formal/planner.cjs');
const { withStarted } = require('../.claude/routing/formal/schedule.cjs');
const { diagnose, render } = require('../.claude/routing/formal/doctor.cjs');
const audit = require('../.claude/routing/formal/audit.cjs');
const task = id => ({ taskId: id, dependsOn: [], duration: 1, worktreeId: 'main', access: 'write', allowedProfiles: ['a'] });
const plan = { schemaVersion: 1, planId: 'p', horizon: 2, tasks: [task('a'), task('b')] };
const fake = { file: '/simulated/z3', version: 'test', sha256: 'f'.repeat(64) };
const answer = stdout => () => ({ status: 0, stdout });
const temp = t => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm0403-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; };

test('M04.03.01: solver reale e guasti simulati con codici riproducibili', () => {
  assert.equal(solvePlan(plan, {}, { timeoutMs: 10000 }).code, 'FV_PLAN_SAT');
  const cases = [
    [{ z3: { code: 'FV_Z3_MISSING' }, spawn: () => assert.fail('spawn') }, 'FV_Z3_MISSING'],
    [{ z3: fake, spawn: () => ({ error: { code: 'ETIMEDOUT' } }) }, 'FV_Z3_TIMEOUT'],
    [{ z3: fake, spawn: answer('unknown\n') }, 'FV_Z3_UNKNOWN'],
    [{ z3: fake, spawn: answer('sat\n((s0 0))\n') }, 'FV_Z3_OUTPUT'],
  ];
  for (const [options, code] of cases) assert.equal(solvePlan(plan, {}, { timeoutMs: 100, ...options }).code, code);
});
test('M04.03.02: SAT simulato con profilo fuori intervallo o overlap è rifiutato', () => {
  for (const out of ['sat\n((s0 0) (p0 9) (s1 1) (p1 0))\n', 'sat\n((s0 0) (p0 0) (s1 0) (p1 0))\n']) {
    assert.equal(solvePlan(plan, {}, { timeoutMs: 100, z3: fake, spawn: answer(out) }).code, 'FV_Z3_WITNESS');
  }
});
test('M04.03.03: riferimento assente o corrotto non esegue azione grant', t => {
  const dir = temp(t); let grants = 0;
  const attempt = () => withStarted(dir, 'a'.repeat(64), 'a', () => assert.fail('check'), () => grants++);
  assert.throws(attempt, { code: 'FV_SCHEDULE_INVALID' });
  fs.writeFileSync(path.join(dir, 'schedule-active.json'), '{broken');
  assert.throws(attempt, { code: 'FV_SCHEDULE_INVALID' });
  assert.equal(grants, 0);
});
test('M04.03.04: doctor legge modalità e origine senza revocare; audit non disponibile ha codice', t => {
  const root = temp(t), home = temp(t);
  const state = require('../.claude/routing/state.cjs');
  t.mock.method(state, 'revoke', () => assert.fail('doctor non deve mutare lo stato'));
  const report = diagnose({ root, home, env: {} });
  assert.equal(report.mode, 'observe'); assert.equal(report.source.host, 'assente');
  assert.equal(report.writeGate.allowed, false); assert.match(report.writeGate.code, /^FV_WRITE_/);
  assert.match(render(report), /Modalità effettiva: osservazione/); assert.match(render(report), /Scrittura protetta: negata/);
  const blocker = path.join(root, 'file'); fs.writeFileSync(blocker, 'x');
  const record = audit.buildRecord('planner', { historical: 'allow', formal: 'deny', final: 'deny', divergence: false, ruleId: 'R-PLAN-01', reasonCode: 'FV_Z3_MISSING' }, { now: new Date(), event: 'gate', mode: 'enforce', policyDigest: null });
  assert.deepEqual(audit.emit(path.join(blocker, 'audit'), record), { ok: false, code: 'FV_AUDIT_IO' });
});
