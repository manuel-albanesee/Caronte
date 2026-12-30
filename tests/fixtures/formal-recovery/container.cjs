'use strict';
// Executed inside an ephemeral, network-disabled container; repository and tool mounts are read-only.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const base = '/etc/caronte/formal', runtime = base + '/runtime', root = '/work/project', dir = '/work/state';
const request = { id: '11111111-1111-4111-8111-111111111111', session: 's', requestId: 'r', requestDigest: 'a'.repeat(64) };
if (process.argv[2] === 'host') {
  fs.mkdirSync(runtime + '/.claude', { recursive: true });
  for (const name of ['routing', 'hooks']) fs.cpSync('/source/.claude/' + name, runtime + '/.claude/' + name, { recursive: true });
  fs.mkdirSync(runtime + '/tools', { recursive: true });
  fs.cpSync('/source/tools/formal-tools', runtime + '/tools/formal-tools', { recursive: true });
  for (const name of fs.readdirSync('/source').filter(n => n.endsWith('.cjs'))) fs.copyFileSync('/source/' + name, runtime + '/' + name);
  fs.cpSync('/tools', base + '/tools', { recursive: true });
  // Verify content before changing permissions, and make only its ancestors traversable.
  const z3 = require(runtime + '/.claude/routing/formal/z3.cjs');
  const checked = z3.locateZ3({ root: base + '/tools' });
  assert.ok(checked.file, JSON.stringify(checked));
  let parent = path.dirname(checked.file);
  while (parent === base + '/tools' || parent.startsWith(base + '/tools/')) {
    assert.equal(fs.lstatSync(parent).uid, 0, 'directory non amministrativa: ' + parent);
    fs.chmodSync(parent, 0o755);
    if (parent === base + '/tools') break;
    parent = path.dirname(parent);
  }
  assert.equal(fs.lstatSync(checked.file).uid, 0, 'solver non amministrativo');
  fs.chmodSync(checked.file, 0o755);
  const config = require(runtime + '/.claude/routing/formal/config.cjs');
  fs.writeFileSync(base + '/policy.json', JSON.stringify(config.installPolicy()));
  const digest = require(runtime + '/.claude/routing/isolation-guard.cjs').moduleDigest(runtime);
  fs.mkdirSync(root, { recursive: true }); fs.chmodSync('/work', 0o777); fs.chmodSync(root, 0o777);
  const env = { ...process.env, CARONTE_ISOLATION: '1', CARONTE_ISOLATION_MODULE: runtime + '/isolated-delivery.cjs', CARONTE_ISOLATION_MODULE_SHA256: digest };
  const run = phase => { const r = spawnSync(process.execPath, [__filename, phase], { uid: 1000, gid: 1000, env, encoding: 'utf8' }); assert.equal(r.status, 0, `${phase}: ${r.stdout} ${r.stderr}`); process.stdout.write(r.stdout); };
  run('before');
  const manifest = JSON.parse(fs.readFileSync(base + '/tools/manifest.json'));
  const solver = path.join(base, 'tools', manifest.z3.path); fs.renameSync(solver, solver + '.offline');
  run('offline'); fs.renameSync(solver + '.offline', solver);
  run('after');
} else {
  const state = require(runtime + '/.claude/routing/state.cjs');
  const effects = require(runtime + '/.claude/routing/formal/effects.cjs');
  const z3 = require(runtime + '/.claude/routing/formal/z3.cjs');
  const verify = () => effects.checkEffect(root, 'Write');
  const grantFile = '/work/grant.json';
  if (process.argv[2] === 'before') {
    const solver = z3.locateZ3({ root: base + '/tools' }); assert.ok(solver.file);
    for (const file of ['/etc', '/etc/caronte', base, base + '/tools', path.dirname(path.dirname(solver.file)), path.dirname(solver.file), solver.file]) {
      const st = fs.statSync(file);
      console.log(`stat ${file}: uid=${st.uid} mode=${(st.mode & 0o777).toString(8)}`);
      assert.equal(st.uid, 0, 'proprietario inatteso: ' + file);
      assert.equal(st.mode & 0o022, 0, 'percorso modificabile dal worker: ' + file);
      fs.accessSync(file, fs.constants.X_OK);
    }
    fs.accessSync(solver.file, fs.constants.R_OK);
    const deps = spawnSync('ldd', [solver.file], { encoding: 'utf8' });
    assert.equal(deps.status, 0, `ldd error=${deps.error} status=${deps.status} stdout=${deps.stdout} stderr=${deps.stderr}`);
    assert.doesNotMatch(deps.stdout || '', /not found/);
    const result = z3.runZ3(solver.file, '(check-sat)\n', 5000);
    assert.equal(result.status, 0, `Z3 error=${result.error} status=${result.status} signal=${result.signal} stdout=${result.stdout} stderr=${result.stderr}`);
    assert.match(result.stdout || '', /^sat/);
    verify(); state.authorize(dir, request, () => [], verify);
    const first = state.readGrant(dir); fs.writeFileSync(grantFile, JSON.stringify(first));
    state.begin(dir, first, 'worker', { id: 'running', tool: 'Write', kind: 'edit' }, verify);
  } else if (process.argv[2] === 'offline') {
    assert.equal(effects.inspectEffect(root, 'Read').allowed, true);
    const first = JSON.parse(fs.readFileSync(grantFile));
    assert.throws(() => state.begin(dir, first, 'worker', { id: 'denied', tool: 'Write', kind: 'edit' }, verify));
    assert.equal(state.readGrant(dir).phase, 'DRAINING');
    assert.deepEqual(state.pendingOf(state.readGrant(dir)), ['running']);
  } else if (process.argv[2] === 'after') {
    verify(); const first = JSON.parse(fs.readFileSync(grantFile));
    assert.throws(() => state.begin(dir, first, 'worker', null, verify), { code: 'FV_STALE' });
    assert.throws(() => state.authorize(dir, request, () => [], verify), { code: 'FV_STALE' });
    state.complete(dir, { agent: 'worker', toolUseId: 'running' });
    state.drain(dir, request.id, { timeoutMs: 100, stop: () => 'stopped' }); state.release(dir, request.id);
    const fresh = state.authorize(dir, { ...request, requestId: 'r2', requestDigest: 'b'.repeat(64) }, () => [], verify);
    assert.notEqual(fresh.generation, first.generation);
    state.begin(dir, fresh, 'worker2', { id: 'new', tool: 'Write', kind: 'edit' }, verify);
  } else throw Error('fase sconosciuta');
  console.log(process.argv[2] + ': ok');
}
