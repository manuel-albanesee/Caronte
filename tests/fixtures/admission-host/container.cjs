'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const base = '/etc/caronte/formal', runtime = base + '/runtime', root = '/work/project';
const run = (cmd, args, opts = {}) => { const r = spawnSync(cmd, args, { encoding: 'utf8', ...opts }); assert.equal(r.status, 0, String(r.stderr)); return r.stdout; };
const put = (p, value) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, value); };
const runAs = (uid, phase) => run('/usr/bin/setpriv', ['--reuid', String(uid), '--regid', String(uid), '--clear-groups', process.execPath, __filename, phase]);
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
  runAs(1000, 'setup');
  fs.rmSync('/work/filter.uid', { force: true });
  fs.mkdirSync(base + '/admission-replay', { mode: 0o700 });
  fs.writeFileSync(base + '/admission-broker.json', JSON.stringify({ orchestratorUid: 1001, workerUid: 1000, workerGid: 1000, nodePath: fs.realpathSync(process.execPath) }), { mode: 0o644 });
  const broker = spawn('/usr/bin/python3', ['-I', runtime + '/.claude/routing/formal/admission-broker.py'], { stdio: 'inherit' });
  try {
    for (let n = 0; n < 100 && !fs.existsSync(base + '/admission.sock'); n++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    assert.ok(fs.existsSync(base + '/admission.sock'), 'broker socket non disponibile');
    runAs(1000, 'unauthorized');
    runAs(1001, 'orchestrator');
    assert.equal(fs.existsSync('/work/filter.uid'), false);
    runAs(1001, 'altered');
    const files = fs.readdirSync(base + '/admissions').filter(name => name.endsWith('.json'));
    assert.equal(files.length, 1);
    const record = JSON.parse(fs.readFileSync(base + '/admissions/' + files[0], 'utf8'));
    fs.writeFileSync('/work/certificate.json', JSON.stringify(record.admission));
    runAs(1001, 'replay');
    runAs(1000, 'worker');
    console.log('separate-uid: ok');
  } finally { broker.kill('SIGTERM'); }
} else if (process.argv[2] === 'setup') {
  assert.equal(process.getgroups().includes(0), false);
  fs.mkdirSync(root, { recursive: true });
  const git = (...args) => run('git', args, { cwd: root, env: { ...process.env, GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.invalid' } });
  git('init', '-q');
  git('config', 'filter.probe.clean', 'id -u > /work/filter.uid; cat');
  put(root + '/.gitattributes', 'src/a.js filter=probe\n');
  put(root + '/src/a.js', 'base'); put(root + '/tests/a.test.cjs', 'base'); git('add', '.'); git('commit', '-qm', 'base');
  fs.cpSync('/source/.claude/agents', root + '/.claude/agents', { recursive: true });
  fs.mkdirSync(root + '/.claude/routing', { recursive: true });
  fs.copyFileSync('/source/.claude/routing/policy.json', root + '/.claude/routing/policy.json');
  put(root + '/contract.md', 'contract');
  const profile = 'implementazione-sonnet';
  const stages = [{ id: 'a', contract: 'contract.md', inputs: [], outputs: ['src/a.js', 'tests/a.test.cjs'], dependsOn: [], class: 'sviluppo', verify: { command: 'node', args: ['-e', 'process.exit(0)'] } }];
  put(root + '/.icm/run/run.json', JSON.stringify({ version: 1, runId: 'run', requireSchedule: true, formalPlan: 'plan.json', stages }));
  put(root + '/plan.json', JSON.stringify({ schemaVersion: 1, planId: 'p', tasks: [{ taskId: 'a', stage: 'a', dependsOn: [], duration: 1, worktreeId: 'main', access: 'write', allowedProfiles: [profile] }] }));
  const icm = require(runtime + '/.claude/routing/icm.cjs'), planner = require(runtime + '/.claude/routing/formal/planner.cjs');
  const policy = require(runtime + '/.claude/routing/formal/config.cjs').loadPolicy({ root });
  const project = icm.loadRun(root, '.icm/run/run.json');
  const solution = planner.gateCheck(project, 'a', { filePath: icm.filePath, passed: () => true, policy, z3: { file: '/fake/z3', version: '0', sha256: 'f'.repeat(64) }, spawn: () => ({ status: 0, signal: null, stdout: 'sat\n((s0 0) (p0 0))\n' }) });
  assert.ok(solution.schedule, JSON.stringify(solution));
  const delivery = require(runtime + '/.claude/routing/delivery.cjs');
  const plan = delivery.plan(root, { profile, files: ['src/a.js', 'tests/a.test.cjs'], tests: [{ runner: 'node', file: 'tests/a.test.cjs', because: 'test della modifica' }] });
  const event = { session_id: 's', tool_use_id: 'r', tool_input: { subagent_type: profile, prompt: 'fixture' } };
  put('/work/request.json', JSON.stringify({ reviewId: plan.id, event }));
} else {
  assert.equal(process.getgroups().includes(0), false);
  const admission = require(runtime + '/.claude/routing/formal/admission.cjs');
  const args = JSON.parse(fs.readFileSync('/work/request.json', 'utf8'));
  const context = { root, reviewId: args.reviewId, event: args.event, manifest: '.icm/run/run.json', stageId: 'a' };
  if (process.argv[2] === 'unauthorized') {
    assert.throws(() => admission.requireGrantReady(context), { code: 'FV_ADMISSION_BROKER_UNAVAILABLE' });
    process.exit(0);
  }
  if (process.argv[2] === 'orchestrator') {
    assert.throws(() => admission.requireGrantReady(context), { code: 'FV_ADMISSION_GRANT_UNAVAILABLE' });
    process.exit(0);
  }
  if (process.argv[2] === 'altered') {
    context.event.tool_use_id = 'changed';
    context.stageId = 'other';
    assert.throws(() => admission.requireGrantReady(context), { code: 'FV_ADMISSION_BROKER_UNAVAILABLE' });
    process.exit(0);
  }
  if (process.argv[2] === 'replay') {
    context.event.injected = true;
    assert.throws(() => admission.requireGrantReady(context), { code: 'FV_ADMISSION_BROKER_UNAVAILABLE' });
    process.exit(0);
  }
  const certificate = JSON.parse(fs.readFileSync('/work/certificate.json', 'utf8'));
  const record = admission.readAuthority(certificate, context);
  assert.equal(record.schemaVersion, 2);
  assert.equal(record.host.identity.profile, args.event.tool_input.subagent_type);
  assert.equal(record.host.identity.requestId, args.event.tool_use_id);
  assert.equal(admission.revalidateProtectedReference(certificate).digest, record.digest);
  const contractFile = root + '/contract.md', original = fs.readFileSync(contractFile);
  fs.writeFileSync(contractFile, 'changed');
  assert.throws(() => admission.revalidateProtectedReference(certificate));
  fs.writeFileSync(contractFile, original);
  const outputFile = root + '/tests/a.test.cjs', oldOutput = fs.readFileSync(outputFile);
  for (const content of ['first edit', 'second edit']) {
    fs.writeFileSync(outputFile, content);
    assert.equal(admission.revalidateProtectedReference(certificate).digest, record.digest);
  }
  fs.writeFileSync(outputFile, oldOutput);
  assert.throws(() => admission.requireGrantReady(context), { code: 'FV_ADMISSION_BROKER_UNAVAILABLE' });
  assert.throws(() => admission.readAuthority(certificate, { ...context, event: { ...args.event, injected: true } }), { code: 'FV_ADMISSION_MISMATCH' });
  const file = base + '/admissions/' + record.digest + '.json';
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /fixture/);
  assert.throws(() => fs.writeFileSync(file, '{}'), { code: 'EACCES' });
  // Mutazioni singole interrogano il registro reale root-owned, non solo il comparatore.
  for (const key of Object.keys(certificate).filter(name => name !== 'schemaVersion')) {
    const value = key.endsWith('Digest') ? (certificate[key] === 'f'.repeat(64) ? 'e'.repeat(64) : 'f'.repeat(64)) : 'other';
    assert.throws(() => admission.readAuthority({ ...certificate, [key]: value }, context), { code: 'FV_ADMISSION_UNTRUSTED' }, key);
  }
  assert.throws(() => admission.readAuthority(certificate, { ...context, stageId: 'other' }), { code: 'FV_ADMISSION_MISMATCH' });
  assert.throws(() => admission.registerAuthority(certificate), { code: 'FV_ADMISSION_UNTRUSTED' });
}
