'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const base = '/etc/caronte/formal', runtime = base + '/runtime', root = '/work/project';
const run = (cmd, args, opts = {}) => { const r = spawnSync(cmd, args, { encoding: 'utf8', ...opts }); assert.equal(r.status, 0, String(r.stderr)); return r.stdout; };
const put = (p, value) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, value); };
if (process.argv[2] === 'host') {
  fs.mkdirSync(runtime + '/.claude', { recursive: true });
  fs.cpSync('/source/.claude/routing', runtime + '/.claude/routing', { recursive: true });
  // Normalizzare soltanto la copia isolata, mai la sorgente montata.
  const normalize = file => {
    assert.ok(file === runtime || file.startsWith(runtime + '/'));
    const st = fs.lstatSync(file);
    assert.equal(st.isSymbolicLink(), false);
    assert.ok(st.isDirectory() || st.isFile());
    fs.chownSync(file, 0, 0);
    fs.chmodSync(file, st.isDirectory() || (st.mode & 0o111) ? 0o755 : 0o644);
    if (st.isDirectory()) for (const name of fs.readdirSync(file)) normalize(path.join(file, name));
  };
  normalize(runtime);
  fs.mkdirSync(base + '/admissions', { recursive: true, mode: 0o755 });
  fs.chmodSync('/work', 0o777);
  run(process.execPath, [__filename, 'setup'], { uid: 1000, gid: 1000 });
  const args = JSON.parse(fs.readFileSync('/work/request.json', 'utf8'));
  const admin = require(runtime + '/.claude/routing/formal/admission.cjs');
  const checked = admin.registerAuthority(root, args.reviewId, args.event, '.icm/run/run.json', 'a', 1000, 1000);
  fs.writeFileSync('/work/certificate.json', JSON.stringify(checked.admission));
  run(process.execPath, [__filename, 'worker'], { uid: 1000, gid: 1000 });
  console.log('separate-uid: ok');
} else if (process.argv[2] === 'setup') {
  fs.mkdirSync(root, { recursive: true });
  const git = (...args) => run('git', args, { cwd: root, env: { ...process.env, GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.invalid' } });
  git('init', '-q'); put(root + '/src/a.js', 'base'); put(root + '/tests/a.test.cjs', 'base'); git('add', '.'); git('commit', '-qm', 'base');
  fs.cpSync('/source/.claude/agents', root + '/.claude/agents', { recursive: true });
  fs.mkdirSync(root + '/.claude/routing', { recursive: true });
  fs.copyFileSync('/source/.claude/routing/policy.json', root + '/.claude/routing/policy.json');
  put(root + '/contract.md', 'contract');
  const profile = 'implementazione-sonnet';
  const stages = [{ id: 'a', contract: 'contract.md', inputs: [], outputs: ['src/a.js'], dependsOn: [], class: 'sviluppo', verify: { command: 'node', args: ['-e', 'process.exit(0)'] } }];
  put(root + '/.icm/run/run.json', JSON.stringify({ version: 1, runId: 'run', requireSchedule: true, formalPlan: 'plan.json', stages }));
  put(root + '/plan.json', JSON.stringify({ schemaVersion: 1, planId: 'p', tasks: [{ taskId: 'a', stage: 'a', dependsOn: [], duration: 1, worktreeId: 'main', access: 'write', allowedProfiles: [profile] }] }));
  const icm = require(runtime + '/.claude/routing/icm.cjs'), planner = require(runtime + '/.claude/routing/formal/planner.cjs');
  const policy = require(runtime + '/.claude/routing/formal/config.cjs').loadPolicy({ root });
  const project = icm.loadRun(root, '.icm/run/run.json');
  const solution = planner.gateCheck(project, 'a', { filePath: icm.filePath, passed: () => true, policy, z3: { file: '/fake/z3', version: '0', sha256: 'f'.repeat(64) }, spawn: () => ({ status: 0, signal: null, stdout: 'sat\n((s0 0) (p0 0))\n' }) });
  assert.ok(solution.schedule, JSON.stringify(solution));
  const delivery = require(runtime + '/.claude/routing/delivery.cjs');
  const plan = delivery.plan(root, { profile, files: ['src/a.js'], tests: [{ runner: 'node', file: 'tests/a.test.cjs', because: 'test della modifica' }] });
  const event = { session_id: 's', tool_use_id: 'r', tool_input: { subagent_type: profile, prompt: 'fixture' } };
  put('/work/request.json', JSON.stringify({ reviewId: plan.id, event }));
} else {
  const admission = require(runtime + '/.claude/routing/formal/admission.cjs');
  const certificate = JSON.parse(fs.readFileSync('/work/certificate.json', 'utf8'));
  const args = JSON.parse(fs.readFileSync('/work/request.json', 'utf8'));
  const context = { root, reviewId: args.reviewId, event: args.event, manifest: '.icm/run/run.json', stageId: 'a' };
  const record = admission.readAuthority(certificate, context);
  assert.throws(() => admission.requireGrantReady(context), { code: 'FV_ADMISSION_GRANT_UNAVAILABLE' });
  assert.throws(() => admission.readAuthority(certificate, { ...context, event: { ...args.event, injected: true } }), { code: 'FV_ADMISSION_MISMATCH' });
  const file = base + '/admissions/' + record.digest + '.json';
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /fixture/);
  assert.throws(() => fs.writeFileSync(file, '{}'), { code: 'EACCES' });
  assert.throws(() => admission.readAuthority({ ...certificate, runId: 'other-run' }, context), { code: 'FV_ADMISSION_UNTRUSTED' });
  assert.throws(() => admission.readAuthority(certificate, { ...context, stageId: 'other' }), { code: 'FV_ADMISSION_MISMATCH' });
  assert.throws(() => admission.registerAuthority(certificate), { code: 'FV_ADMISSION_UNTRUSTED' });
}
