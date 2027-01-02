'use strict';
// Fixture effimera: usa il broker e il verificatore reali, non abilita delivery.authorize.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const base = '/etc/caronte/formal', runtime = base + '/runtime', root = '/work/project';
const run = (cmd, args, opts = {}) => { const r = spawnSync(cmd, args, { encoding: 'utf8', ...opts }); assert.equal(r.status, 0, `${cmd}: ${r.stdout} ${r.stderr}`); return r.stdout; };
const put = (p, value) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, value); };
const as = (uid, phase, env = {}) => run('/usr/bin/setpriv', ['--reuid', String(uid), '--regid', '2000', '--clear-groups', process.execPath, __filename, phase], { env: { ...process.env, HOME: uid === 1000 ? '/work/home-worker' : '/work/home-orchestrator', ...env } });
function rootTree(file) {
  const st = fs.lstatSync(file);
  assert.equal(st.isSymbolicLink(), false);
  assert.ok(st.isDirectory() || st.isFile());
  fs.chownSync(file, 0, 0); fs.chmodSync(file, st.isDirectory() || (st.mode & 0o111) ? 0o755 : 0o644);
  if (st.isDirectory()) for (const name of fs.readdirSync(file)) rootTree(path.join(file, name));
}
function readOnlyForGroup(file) {
  const st = fs.lstatSync(file);
  assert.equal(st.isSymbolicLink(), false);
  assert.ok(st.isDirectory() || st.isFile());
  fs.chownSync(file, 1001, 2000);
  fs.chmodSync(file, st.isDirectory() || (st.mode & 0o111) ? 0o750 : 0o640);
  if (st.isDirectory()) for (const name of fs.readdirSync(file)) readOnlyForGroup(path.join(file, name));
}
if (process.argv[2] === 'host') {
  fs.mkdirSync(runtime + '/.claude', { recursive: true });
  for (const name of ['routing', 'hooks']) fs.cpSync('/source/.claude/' + name, runtime + '/.claude/' + name, { recursive: true });
  for (const name of fs.readdirSync('/source').filter(name => name.endsWith('.cjs'))) fs.copyFileSync('/source/' + name, runtime + '/' + name);
  for (const [source, dest] of [['lifecycle-endpoint.py', 'fixture-lifecycle-endpoint.py'], ['lifecycle-client.py', 'fixture-lifecycle-client.py'], ['lifecycle-transition.cjs', 'fixture-lifecycle-transition.cjs']]) fs.copyFileSync('/source/tests/fixtures/admission-host/' + source, runtime + '/' + dest);
  fs.cpSync('/tools', base + '/tools', { recursive: true });
  fs.cpSync('/source/tools/formal-tools', runtime + '/tools/formal-tools', { recursive: true });
  rootTree(runtime); rootTree(base + '/tools');
  const hostPolicy = { ...require(runtime + '/.claude/routing/formal/config.cjs').installPolicy(), budgetMode: 'reserve', budgetLimitTokens: 10000, budgetSlots: 1 };
  fs.writeFileSync(base + '/policy.json', JSON.stringify(hostPolicy), { mode: 0o644 });
  fs.mkdirSync(base + '/admissions', { mode: 0o755 }); fs.mkdirSync(base + '/admission-replay', { mode: 0o700 });
  for (const [dir, uid] of [['project', 1001], ['other', 1001], ['home-worker', 1000], ['home-orchestrator', 1001]]) {
    fs.mkdirSync('/work/' + dir, { mode: 0o700 }); fs.chownSync('/work/' + dir, uid, 2000);
  }
  // Both Unix accounts must observe the same host-controlled budget policy.
  for (const home of ['/work/home-worker', '/work/home-orchestrator']) {
    fs.chownSync(home, 0, 0); fs.chmodSync(home, 0o755);
    fs.mkdirSync(home + '/.caronte/formal', { recursive: true, mode: 0o755 });
    fs.writeFileSync(home + '/.caronte/formal/policy.json', JSON.stringify(hostPolicy), { mode: 0o644 });
  }
  fs.chmodSync('/work/other', 0o755);
  fs.mkdirSync('/work/host', { mode: 0o750 }); fs.chownSync('/work/host', 1001, 2000); fs.chmodSync('/work/host', 0o750);
  fs.mkdirSync('/work/shared', { mode: 0o770 }); fs.chownSync('/work/shared', 1001, 2000); fs.chmodSync('/work/shared', 0o770);
  as(1001, 'setup');
  readOnlyForGroup(root);
  const privateState = root + '/.git/claude-routing-work';
  assert.equal(fs.statSync(privateState).uid, 1001);
  assert.equal(fs.statSync(privateState).gid, 2000);
  assert.equal(fs.statSync(privateState).mode & 0o022, 0);
  for (const file of ['src/a.js', 'tests/a.test.cjs']) { fs.chownSync(root + '/' + file, 1000, 2000); fs.chmodSync(root + '/' + file, 0o640); }
  fs.rmSync('/work/shared/filter.uid', { force: true });
  fs.writeFileSync(base + '/admission-broker.json', JSON.stringify({ orchestratorUid: 1001, workerUid: 1000, workerGid: 2000, nodePath: fs.realpathSync(process.execPath) }), { mode: 0o644 });
  const digest = require(runtime + '/.claude/routing/isolation-guard.cjs').moduleDigest(runtime);
  const env = { CARONTE_ISOLATION: '1', CARONTE_ISOLATION_MODULE: runtime + '/isolated-delivery.cjs', CARONTE_ISOLATION_MODULE_SHA256: digest };
  const broker = spawn('/usr/bin/python3', ['-I', runtime + '/.claude/routing/formal/admission-broker.py'], { stdio: 'inherit' });
  try {
    for (let n = 0; n < 100 && !fs.existsSync(base + '/admission.sock'); n++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    assert.ok(fs.existsSync(base + '/admission.sock'));
    as(1000, 'worker-denied', env);
    const killed = phase => {
      const child = spawnSync('/usr/bin/setpriv', ['--reuid', '1001', '--regid', '2000', '--clear-groups', process.execPath, __filename, phase], { env: { ...process.env, HOME: '/work/home-orchestrator', ...env }, encoding: 'utf8', timeout: 60000 });
      assert.equal(child.signal, 'SIGKILL', `${phase}: status=${child.status}, signal=${child.signal}, error=${child.error}, stderr=${child.stderr}`);
    };
    killed('crash-reserve');
    assert.ok(fs.existsSync('/work/host/reserve-crash.marker'));
    as(1001, 'inspect-reserve', env);
    killed('crash-commit');
    assert.ok(fs.existsSync('/work/host/commit-crash.marker'));
    for (let i = 0; i < 3; i++) as(1001, 'replay-grant', env);
    const schedulePath = root + '/.icm/run/.state-run/schedule-active.json', originalSchedule = fs.readFileSync(schedulePath);
    try { fs.writeFileSync(schedulePath, '{invalid'); as(1001, 'replay-stale', env); }
    finally { fs.writeFileSync(schedulePath, originalSchedule); }
    as(1001, 'publish', env);
    console.log('budget-crash-replay: ok');
    const event = JSON.parse(fs.readFileSync('/work/host/lifecycle-event.json', 'utf8'));
    const send = (uid, value) => JSON.parse(run('/usr/bin/setpriv', ['--reuid', String(uid), '--regid', '2000', '--clear-groups', '/usr/bin/python3', '-I', runtime + '/fixture-lifecycle-client.py', JSON.stringify(value)]));
    const snapshot = () => as(1001, 'lifecycle-snapshot', env);
    const start = () => {
      const service = spawn('/usr/bin/setpriv', ['--reuid', '1001', '--regid', '2000', '--clear-groups', '/usr/bin/python3', '-I', runtime + '/fixture-lifecycle-endpoint.py'], { stdio: 'inherit' });
      for (let n = 0; n < 100 && !fs.existsSync('/work/host/lifecycle.ready'); n++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
      assert.ok(fs.existsSync('/work/host/lifecycle.ready'));
      return service;
    };
    let service = start();
    try {
      const unchanged = snapshot();
      const corrupt = (file, replacement, action) => {
        const bytes = fs.readFileSync(file), stat = fs.statSync(file), mode = stat.mode & 0o777;
        try {
          if (replacement === null) fs.unlinkSync(file); else fs.writeFileSync(file, replacement);
          action();
          assert.equal(snapshot(), unchanged, 'grant/ledger changed during fault: ' + file);
        } finally { fs.writeFileSync(file, bytes, { mode }); fs.chownSync(file, stat.uid, stat.gid); fs.chmodSync(file, mode); }
      };
      const schedule = root + '/.icm/run/.state-run/schedule-active.json';
      const routingPolicy = root + '/.claude/routing/policy.json';
      for (const [file, value] of [[schedule, null], [schedule, '{broken'], [routingPolicy, null], [routingPolicy, '{broken']]) {
        corrupt(file, value, () => assert.equal(send(1002, event).ok, false, 'lifecycle fault: ' + file));
      }
      const effect = () => JSON.parse(as(1001, 'effect-inspect', env));
      assert.equal(effect().allowed, true, 'host guard normal path');
      as(1001, 'audit-fault', env);
      assert.equal(snapshot(), unchanged, 'grant/ledger changed during audit fault');
      console.log('recovery-faults: ok');
      assert.equal(send(1000, event).ok, false); // Worker knows the complete event.
      assert.equal(send(1003, event).ok, false);
      for (const [field, value] of Object.entries({ registration: 'uid-1003', grant: 'other', generation: '999', revision: '999', operation: 'other', tool: 'Write', path: 'contract.md' })) {
        assert.equal(send(1002, { ...event, [field]: value }).ok, false, field);
      }
      assert.equal(snapshot(), unchanged);
      assert.equal(send(1002, event).ok, true);
      const active = snapshot();
      assert.notEqual(active, unchanged);
      assert.equal(send(1002, event).ok, false); // replay
      assert.equal(snapshot(), active);
      service.kill('SIGTERM');
      // Wait until the endpoint process has actually exited before retrying.
      let stopped = false;
      for (let n = 0; n < 100; n++) {
        try { stopped = /^\d+ \(.+\) Z /.test(fs.readFileSync(`/proc/${service.pid}/stat`, 'utf8')); }
        catch (error) { if (error.code === 'ENOENT') stopped = true; else throw error; }
        if (stopped) break;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
      }
      assert.ok(stopped, 'endpoint did not stop');
      assert.equal(send(1002, { ...event, phase: 'complete' }).ok, false);
      assert.equal(snapshot(), active);
      as(1001, 'lifecycle-remove', env);
      service = start();
      assert.equal(send(1002, event).ok, false); // replay survives service restart
      assert.equal(snapshot(), active);
      assert.equal(send(1002, { ...event, phase: 'complete' }).ok, true);
      const completed = snapshot();
      assert.equal(send(1002, { ...event, phase: 'complete' }).ok, false);
      assert.equal(snapshot(), completed);
      // These faults invalidate the protected host guard. The first fault
      // revokes the existing grant; subsequent faults must be idempotent.
      const beforeFault = JSON.parse(snapshot());
      const grantBefore = JSON.parse(Buffer.from(beforeFault.grant, 'base64').toString());
      assert.equal(grantBefore.phase, 'BOUND');
      assert.notEqual(grantBefore.revoked, true);
      const solverFile = path.join(base, 'tools', JSON.parse(fs.readFileSync(base + '/tools/manifest.json', 'utf8')).z3.path);
      let revoked;
      for (const [file, value] of [[base + '/policy.json', null], [base + '/policy.json', '{broken'], [solverFile, null], [solverFile, 'altered']]) {
        const bytes = fs.readFileSync(file), stat = fs.statSync(file), mode = stat.mode & 0o777;
        try {
          if (value === null) fs.unlinkSync(file); else fs.writeFileSync(file, value);
          assert.equal(effect().allowed, false, 'guard fault: ' + file);
          const after = JSON.parse(snapshot());
          assert.deepEqual({ ...after, grant: beforeFault.grant }, beforeFault, 'non-grant state changed: ' + file);
          const grantAfter = JSON.parse(Buffer.from(after.grant, 'base64').toString());
          assert.deepEqual(grantAfter, { ...grantBefore, phase: 'DRAINING', revoked: true, revision: grantBefore.revision + 1 });
          if (revoked) assert.equal(JSON.stringify(after), revoked, 'repeat fault changed revoked state');
          revoked = JSON.stringify(after);
        } finally { fs.writeFileSync(file, bytes, { mode }); fs.chownSync(file, stat.uid, stat.gid); fs.chmodSync(file, mode); }
        assert.equal(effect().allowed, true, 'host guard after restoration');
        assert.equal(send(1002, event).code, 'FV_STALE');
        assert.equal(snapshot(), revoked, 'restoration reopened grant');
      }
      as(1001, 'lifecycle-revoke', env);
      assert.equal(snapshot(), revoked, 'explicit revocation must be idempotent');
      assert.equal(send(1002, event).code, 'FV_STALE');
      assert.equal(snapshot(), revoked);
      console.log('lifecycle-host-transition: ok');
    } finally { service.kill('SIGTERM'); }
    assert.equal(fs.existsSync('/work/shared/filter.uid'), false);
    as(1000, 'worker-after', env);
    console.log('protected-publication: ok');
  } finally { broker.kill('SIGTERM'); }
} else if (process.argv[2] === 'setup') {
  fs.mkdirSync(root, { recursive: true });
  run('git', ['init', '-q', '/work/other']);
  const git = (...args) => run('git', args, { cwd: root, env: { ...process.env, GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.invalid' } });
  git('init', '-q'); git('config', 'filter.probe.clean', 'id -u > /work/shared/filter.uid; cat');
  put(root + '/.gitattributes', 'src/a.js filter=probe\n');
  put(root + '/src/a.js', 'base'); put(root + '/tests/a.test.cjs', 'base'); put(root + '/contract.md', 'contract');
  fs.cpSync('/source/.claude/agents', root + '/.claude/agents', { recursive: true });
  fs.mkdirSync(root + '/.claude/routing', { recursive: true }); fs.copyFileSync('/source/.claude/routing/policy.json', root + '/.claude/routing/policy.json');
  const profile = 'implementazione-sonnet';
  const stages = [{ id: 'a', contract: 'contract.md', inputs: [], outputs: ['src/a.js', 'tests/a.test.cjs'], dependsOn: [], class: 'sviluppo', verify: { command: 'node', args: ['-e', 'process.exit(0)'] } }];
  put(root + '/.icm/run/run.json', JSON.stringify({ version: 1, runId: 'run', requireSchedule: true, formalPlan: 'plan.json', stages }));
  put(root + '/plan.json', JSON.stringify({ schemaVersion: 1, planId: 'p', tasks: [{ taskId: 'a', stage: 'a', dependsOn: [], duration: 1, worktreeId: 'main', access: 'write', allowedProfiles: [profile] }] }));
  git('add', '.'); git('commit', '-qm', 'base');
  const icm = require(runtime + '/.claude/routing/icm.cjs'), planner = require(runtime + '/.claude/routing/formal/planner.cjs');
  const policy = require(runtime + '/.claude/routing/formal/config.cjs').loadPolicy({ root });
  const project = icm.loadRun(root, '.icm/run/run.json');
  const z3 = require(runtime + '/.claude/routing/formal/z3.cjs').locateZ3({ root: base + '/tools' });
  assert.ok(z3.file, JSON.stringify(z3));
  const probe = spawnSync(z3.file, ['--version'], { encoding: 'utf8', env: {}, timeout: 10000 });
  assert.equal(probe.status, 0, `Z3 probe: status=${probe.status}, signal=${probe.signal}, error=${probe.error?.message || ''}, stdout=${probe.stdout}, stderr=${probe.stderr}`);
  assert.match(probe.stdout, /Z3 version/);
  const solution = planner.gateCheck(project, 'a', { filePath: icm.filePath, passed: () => true, policy, z3 });
  assert.ok(solution.schedule, JSON.stringify(solution));
  const plan = require(runtime + '/.claude/routing/delivery.cjs').plan(root, { profile, files: ['src/a.js', 'tests/a.test.cjs'], tests: [{ runner: 'node', file: 'tests/a.test.cjs', because: 'test della modifica' }] });
  const event = { session_id: 's', tool_use_id: 'r', tool_input: { subagent_type: profile, prompt: 'fixture' } };
  put('/work/host/request.json', JSON.stringify({ reviewId: plan.id, event }));
} else {
  const args = JSON.parse(fs.readFileSync('/work/host/request.json', 'utf8'));
  const context = { root, reviewId: args.reviewId, event: args.event, manifest: '.icm/run/run.json', stageId: 'a' };
  const admission = require(runtime + '/.claude/routing/formal/admission.cjs');
  const state = require(runtime + '/.claude/routing/state.cjs');
  const dir = state.stateDir(root), planFile = path.join(dir, args.reviewId, 'plan.json');
  if (process.argv[2] === 'lifecycle-snapshot') {
    const budget = require(runtime + '/.claude/routing/formal/budget.cjs');
    const ledgerFile = path.join(budget.ledgerDir(root), budget.runKey(args.event.session_id) + '.json');
    const crypto = require('node:crypto'), admissions = base + '/admissions';
    const records = Object.fromEntries(fs.readdirSync(admissions).sort().map(name => [name, crypto.createHash('sha256').update(fs.readFileSync(path.join(admissions, name))).digest('hex')]));
    process.stdout.write(JSON.stringify({ grant: fs.readFileSync(path.join(dir, 'active.json'), 'base64'), ledger: fs.readFileSync(ledgerFile, 'base64'), registry: fs.readFileSync(path.join(dir, 'grant-registry.json'), 'base64'), records, output: fs.readFileSync(root + '/src/a.js', 'base64'), testOutput: fs.readFileSync(root + '/tests/a.test.cjs', 'base64') }));
  } else if (process.argv[2] === 'effect-inspect') {
    process.stdout.write(JSON.stringify(require(runtime + '/.claude/routing/formal/effects.cjs').inspectEffect(root, 'host.apply')));
  } else if (process.argv[2] === 'audit-fault') {
    const icm = require(runtime + '/.claude/routing/icm.cjs'), planner = require(runtime + '/.claude/routing/formal/planner.cjs');
    const config = require(runtime + '/.claude/routing/formal/config.cjs'), project = icm.loadRun(root, context.manifest);
    const policy = config.loadPolicy({ root }), auditPath = path.join(path.dirname(dir), 'caronte/formal/audit');
    fs.mkdirSync(path.dirname(auditPath), { recursive: true }); fs.writeFileSync(auditPath, 'not a directory');
    try {
      const deps = { filePath: icm.filePath, passed: () => true, z3: { code: 'FV_Z3_MISSING' } };
      const observe = planner.gateCheck(project, 'a', { ...deps, policy: { ...policy, effective: { ...policy.effective, mode: 'observe' } } });
      assert.equal(observe.code, 'FV_Z3_MISSING');
      assert.throws(() => planner.gateCheck(project, 'a', { ...deps, policy: { ...policy, effective: { ...policy.effective, mode: 'enforce' } } }), { code: 'FV_Z3_MISSING' });
      assert.equal(fs.readFileSync(auditPath, 'utf8'), 'not a directory');
    } finally { fs.unlinkSync(auditPath); }
  } else if (process.argv[2] === 'lifecycle-revoke') {
    state.revoke(dir);
  } else if (process.argv[2] === 'lifecycle-remove') {
    fs.unlinkSync('/work/host/lifecycle.sock');
    fs.unlinkSync('/work/host/lifecycle.ready');
  } else if (process.argv[2] === 'worker-denied' || process.argv[2] === 'worker-after') {
    assert.equal(process.geteuid(), 1000); assert.equal(process.getegid(), 2000);
    assert.ok(fs.readFileSync(planFile, 'utf8').length > 0);
    assert.throws(() => fs.writeFileSync('/work/host/request.json', '{}'), error => ['EACCES', 'EPERM'].includes(error.code));
    assert.throws(() => fs.renameSync('/work/host/request.json', '/work/host/request.moved'), error => ['EACCES', 'EPERM'].includes(error.code));
    const other = spawnSync('git', ['-C', '/work/other', 'rev-parse', '--show-toplevel'], { encoding: 'utf8' });
    assert.notEqual(other.status, 0); assert.match(other.stderr, /dubious ownership/i);
    for (const action of [() => fs.writeFileSync(planFile, '{}'), () => fs.renameSync(planFile, planFile + '.moved'), () => fs.writeFileSync(path.join(dir, 'worker-write'), 'x')])
      assert.throws(action, error => ['EACCES', 'EPERM'].includes(error.code));
    if (process.argv[2] === 'worker-denied') {
      assert.throws(() => admission.requestBroker(context), { code: 'FV_ADMISSION_BROKER_UNAVAILABLE' });
      // Diagnostic only: this computes no authority and exercises the same
      // builder with the same UID and sanitized environment as the registrar.
      const built = spawnSync(process.execPath, ['-e', String.raw`
        const fs = require('node:fs');
        const request = JSON.parse(fs.readFileSync(0, 'utf8'));
        try {
          require(${JSON.stringify(runtime + '/.claude/routing/delivery.cjs')}).buildHostAdmission(request.root, request.reviewId, request.event, request.manifest, request.stageId);
        } catch (error) {
          process.stderr.write((error.code || 'ERROR') + ': ' + error.message + '\n');
          process.exitCode = 1;
        }
      `], { input: JSON.stringify(context), encoding: 'utf8', env: { PATH: '/usr/bin:/bin', HOME: '/nonexistent' }, timeout: 30000 });
      assert.equal(built.status, 0, `Unprivileged builder diagnostic: ${built.stderr || built.error?.message || built.signal}`);
    } else {
      assert.throws(() => fs.renameSync(path.join(dir, 'active.json'), path.join(dir, 'active.moved')), error => ['EACCES', 'EPERM'].includes(error.code));
      const budget = require(runtime + '/.claude/routing/formal/budget.cjs');
      const ledgerDir = budget.ledgerDir(root), ledger = path.join(ledgerDir, budget.runKey('s') + '.json');
      for (const action of [() => fs.readFileSync(ledger), () => fs.writeFileSync(ledger, '{}'),
        () => fs.renameSync(ledger, ledger + '.moved'), () => fs.writeFileSync(path.join(ledgerDir, 'worker-write'), 'x')])
        assert.throws(action, error => ['EACCES', 'EPERM'].includes(error.code));
      const cert = JSON.parse(fs.readFileSync('/work/host/certificate.json', 'utf8'));
      for (const value of ['first', 'second']) { fs.writeFileSync(root + '/tests/a.test.cjs', value); admission.revalidateProtectedReference(cert); }
    }
  } else if (['publish', 'crash-reserve', 'crash-commit', 'replay-grant', 'replay-stale', 'inspect-reserve'].includes(process.argv[2])) {
    assert.equal(process.geteuid(), 1001);
    const delivery = require(runtime + '/.claude/routing/delivery.cjs'), config = require(runtime + '/.claude/routing/formal/config.cjs');
    const request = { id: args.reviewId, session: args.event.session_id, requestId: args.event.tool_use_id,
      requestDigest: config.digestOf({ id: args.reviewId, session: args.event.session_id, profile: args.event.tool_input.subagent_type, prompt: args.event.tool_input.prompt }) };
    const recoveryFile = '/work/host/recovery-digest';
    const digest = process.argv[2] === 'crash-reserve' ? admission.requestBroker(context) : fs.readFileSync(recoveryFile, 'utf8');
    if (process.argv[2] === 'crash-reserve') fs.writeFileSync(recoveryFile, digest);
    const record = JSON.parse(fs.readFileSync(base + '/admissions/' + digest + '.json', 'utf8'));
    const budget = require(runtime + '/.claude/routing/formal/budget.cjs');
    const ledgerFile = path.join(budget.ledgerDir(root), budget.runKey(request.session) + '.json');
    const inspect = () => {
      const ledger = JSON.parse(fs.readFileSync(ledgerFile, 'utf8'));
      assert.equal(ledger.reserved, 10000); assert.equal(Object.keys(ledger.records).length, 1);
      assert.equal(ledger.records[budget.idOf(budget.runKey(request.session), request.requestId)].digest, budget.hash('contenuto-v2', request.requestDigest, digest, 'delega'));
      return { ledger: fs.readFileSync(ledgerFile, 'utf8'), grant: state.readGrant(dir) };
    };
    if (process.argv[2] === 'inspect-reserve') { assert.equal(inspect().grant, null); process.exit(0); }
    const snapshotFile = '/work/host/recovery-snapshot.json';
    const snapshot = process.argv[2] === 'replay-stale' ? JSON.parse(fs.readFileSync(snapshotFile, 'utf8')) : delivery.prepareAdmissionSnapshot(root, args.reviewId, context.manifest, context.stageId, request.requestDigest);
    if (process.argv[2] === 'crash-reserve') fs.writeFileSync(snapshotFile, JSON.stringify(snapshot));
    assert.equal(fs.existsSync('/work/shared/filter.uid'), false);
    const authority = admission.readAuthority(record.admission, context); assert.equal(authority.digest, digest);
    const bindingFile = '/work/host/recovery-binding.json';
    const current = process.argv[2] === 'replay-stale' ? null : JSON.parse(fs.readFileSync(root + '/.icm/run/.state-run/schedule-active.json', 'utf8'));
    const binding = current ? { runId: record.admission.runId, taskId: 'a', revision: current.solution.schedule.revision, solutionDigest: record.admission.solutionDigest } : JSON.parse(fs.readFileSync(bindingFile, 'utf8'));
    if (process.argv[2] === 'crash-reserve') fs.writeFileSync(bindingFile, JSON.stringify(binding));
    const effects = require(runtime + '/.claude/routing/formal/effects.cjs');
    const publish = () => delivery.publishBudgetedCertifiedGrant(dir, request, context, record.admission, () => {
      delivery.checkAdmissionSnapshot(snapshot);
      if (process.argv[2] === 'crash-reserve') { fs.writeFileSync('/work/host/reserve-crash.marker', 'reserved'); process.kill(process.pid, 'SIGKILL'); }
      return [];
    }, () => effects.checkEffect(root, 'host.apply'), binding);
    if (process.argv[2] === 'replay-stale') {
      const before = inspect(); assert.throws(publish, SyntaxError); assert.deepEqual(inspect(), before); process.exit(0);
    }
    const grant = publish();
    if (process.argv[2] === 'crash-commit') {
      const observed = inspect(); assert.equal(observed.grant.generation, grant.generation); assert.equal(grant.generation, '1');
      fs.writeFileSync('/work/host/commit-crash.marker', JSON.stringify({ generation: grant.generation, grant: observed.grant, ledger: observed.ledger }));
      process.kill(process.pid, 'SIGKILL');
    }
    if (process.argv[2] === 'replay-grant') {
      const marker = JSON.parse(fs.readFileSync('/work/host/commit-crash.marker', 'utf8')), observed = inspect();
      assert.equal(grant.generation, marker.generation); assert.deepEqual(observed.grant, marker.grant); assert.equal(observed.ledger, marker.ledger);
      process.exit(0);
    }
    const ledger = JSON.parse(fs.readFileSync(ledgerFile, 'utf8'));
    const budgetConfig = budget.configOf(root);
    assert.equal(budgetConfig.budgetMode, 'reserve');
    assert.equal(ledger.reserved, 10000); assert.equal(Object.keys(ledger.records).length, 1);
    const row = ledger.records[budget.idOf(budget.runKey(request.session), request.requestId)];
    assert.equal(row.digest, budget.hash('contenuto-v2', request.requestDigest, digest, 'delega'));
    assert.equal(publish().generation, grant.generation);
    assert.equal(fs.readFileSync(ledgerFile, 'utf8'), JSON.stringify(ledger));
    assert.throws(() => budget.admit(root, { session: request.session, requestId: request.requestId, requestDigest: request.requestDigest, decisionDigest: 'b'.repeat(64), kind: 'delega' }, budgetConfig), { code: 'BUDGET_CONFLICT' });
    assert.throws(() => budget.admit(root, { session: request.session, requestId: 'other', requestDigest: request.requestDigest, decisionDigest: digest, kind: 'delega' }, budgetConfig), { code: 'BUDGET_DENIED' });
    const ledgerDir = fs.statSync(budget.ledgerDir(root));
    assert.equal(ledgerDir.uid, 1001); assert.equal(ledgerDir.mode & 0o077, 0);
    assert.equal(grant.schemaVersion, 3); assert.deepEqual(grant.admission, record.admission);
    assert.equal(require(runtime + '/.claude/routing/formal/dispatch-state.cjs').read(dir, grant.generation).solutionDigest, record.admission.solutionDigest);
    for (const file of [root + '/contract.md', root + '/.claude/routing/policy.json']) {
      const original = fs.readFileSync(file);
      fs.writeFileSync(file, 'changed');
      assert.throws(() => admission.revalidateProtectedReference(record.admission));
      assert.throws(() => state.begin(dir, grant, 'worker', { id: 'tool', tool: 'Edit', kind: 'edit' }));
      assert.equal(state.readGrant(dir).agent, undefined);
      fs.writeFileSync(file, original);
    }
    // Isolated state primitive: real protected authority, not the production hook transport.
    const bound = state.bind(dir, grant, 'worker');
    const expected = { grantId: bound.id, generation: bound.generation, revision: bound.revision,
      requestId: bound.requestId, decisionDigest: digest, agent: bound.agent };
    const op = { id: 'host-op', tool: 'Edit', kind: 'edit', path: 'src/a.js' };
    assert.throws(() => state.hostOperation(dir, expected, 'begin', { ...op, path: 'contract.md' }), { code: 'FV_MEDIATION_SCOPE' });
    const originalContract = fs.readFileSync(root + '/contract.md');
    fs.writeFileSync(root + '/contract.md', 'changed');
    assert.throws(() => state.hostOperation(dir, expected, 'begin', op));
    assert.equal(state.readGrant(dir).hostOperations, undefined);
    fs.writeFileSync(root + '/contract.md', originalContract);
    state.hostOperation(dir, expected, 'begin', op);
    state.hostOperation(dir, expected, 'complete', { id: op.id });
    assert.throws(() => state.hostOperation(dir, expected, 'begin', op), { code: 'FV_MEDIATION_REPLAY' });
    fs.mkdirSync('/work/host/assignments', { mode: 0o700 });
    const assignments = require(runtime + '/.claude/routing/formal/host-assignment-registry.cjs');
    assignments.reserve('/work/host/assignments', { admissionDigest: digest, agent: bound.agent, generation: bound.generation,
      grantId: bound.id, orchestratorUid: 1001, workerUid: 1000 });
    const reference = { revision: bound.revision, requestId: bound.requestId, operation: 'transport-op', tool: 'Edit', path: 'src/a.js' };
    put('/work/host/lifecycle-reference.json', JSON.stringify(reference));
    put('/work/host/lifecycle-event.json', JSON.stringify({ registration: 'uid-1000', grant: bound.id, generation: bound.generation,
      revision: String(bound.revision), operation: reference.operation, phase: 'begin', tool: reference.tool, path: reference.path }));
    put('/work/host/certificate.json', JSON.stringify(record.admission));
  }
}
