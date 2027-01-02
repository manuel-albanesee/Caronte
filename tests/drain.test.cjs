'use strict';
// Chiusura ordinata della delega (F08 T07, F02 T20): registro dei processi, drenaggio, DRAINING, sospensione e ripresa.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { gitRepo, tempDir } = require('./helpers/formal-lab.cjs');
const state = require('../.claude/routing/state.cjs');
const delivery = require('../.claude/routing/delivery.cjs');
const { validateGrant } = require('../.claude/routing/formal/contracts.cjs');
const { canonicalize } = require('../.claude/routing/formal/config.cjs');

const ROOT = path.join(__dirname, '..');
const DELIVERY = path.join(ROOT, '.claude', 'routing', 'delivery.cjs');
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const DIGEST = 'a'.repeat(64);
const NODE = process.execPath;
const LINUX = process.platform === 'linux';
const HOST = (() => { try { return os.hostname() + '|' + fs.readlinkSync('/proc/self/ns/pid'); } catch { return os.hostname(); } })();
const startOf = pid => {
  try { const s = fs.readFileSync('/proc/' + pid + '/stat', 'utf8'); return s.slice(s.lastIndexOf(')') + 2).split(' ')[19]; } catch { return null; }
};
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const wait = ms => new Promise(resolve => { setTimeout(resolve, ms); });
const until = async (cond, ms = 8000) => {
  const end = Date.now() + ms;
  while (!cond()) { if (Date.now() > end) throw Error('attesa scaduta'); await wait(25); }
};
const alive = pid => { try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; } };
const killQuiet = (pid, signal = 'SIGKILL') => { try { process.kill(pid, signal); } catch { /* già terminato */ } };

const dirs = [];
test.after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const fresh = () => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dr-'))); dirs.push(d);
  return path.join(d, 'claude-routing-work');
};
const get = (dir, name) => fs.readFileSync(path.join(dir, name), 'utf8');
const active = dir => JSON.parse(get(dir, 'active.json'));
const registry = dir => JSON.parse(get(dir, 'grant-registry.json'));
const snapshot = dir => ['active.json', 'grant-registry.json', 'journal.jsonl'].map(n => (fs.existsSync(path.join(dir, n)) ? get(dir, n) : null));
const journal = dir => get(dir, 'journal.jsonl').split('\n').filter(Boolean).map(l => { const r = JSON.parse(l); delete r.ts; return r; });
const req = (o = {}) => ({ id: A, session: 's1', requestId: 't1', requestDigest: DIGEST, ...o });
const v2 = (o = {}) => ({ schemaVersion: 2, id: A, session: 's1', generation: '1', revision: 1, phase: 'OPEN', requestId: 't1', requestDigest: DIGEST, ...o });
const none = () => {};
const opened = () => { const dir = fresh(); state.authorize(dir, req(), none); return dir; };
const boundDir = () => { const dir = opened(); state.begin(dir, v2(), 'ag'); return dir; };
const withOp = (dir, id = 'u1') => state.begin(dir, active(dir), 'ag', { id, tool: 'Write', kind: 'edit' });
const spawned = [];
test('DRAINING rifiuta retry e bind anche con grant visto prima della chiusura', () => {
  const dir = opened();
  const seen = state.readGrant(dir);
  state.drain(dir, A, { timeoutMs: 100, stop: none });
  let validated = false;
  assert.throws(() => state.authorize(dir, req(), () => { validated = true; }), { code: 'FV_STALE' });
  assert.equal(validated, false);
  assert.throws(() => state.begin(dir, seen, 'ag'), { code: 'FV_STALE' });

  const bound = boundDir();
  const old = state.readGrant(bound);
  state.drain(bound, A, { timeoutMs: 100, stop: none });
  assert.throws(() => state.begin(bound, old, 'ag'), { code: 'FV_STALE' });
});
// child.kill() e non il pid: un figlio già finito ha liberato il suo numero, che Windows riassegna subito a un altro processo.
test.after(() => { for (const c of spawned) c.kill('SIGKILL'); });
const sleeper = () => { const c = spawn(NODE, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' }); spawned.push(c); return c; };
const RESUME = gen => 'node .claude/routing/state.cjs resume --confirm ' + gen;
const UNCERTAIN = gen => 'Cessazione dei processi non dimostrata: la delega è sospesa; controlla i processi, poi esegui ' + RESUME(gen) + '. (FV_UNCERTAIN)';

// ---- state.cjs: registro dei processi ----
test('trackProcess e untrackProcess: oggetto esatto, begin e release conservano', () => {
  const dir = boundDir();
  const seen = state.trackProcess(dir, A, 'r1', process.pid);
  const grant = active(dir);
  assert.deepEqual(seen, grant);
  assert.deepEqual(Object.keys(grant.procs), ['r1']);
  const rec = grant.procs.r1;
  assert.deepEqual(Object.keys(rec).sort(), ['at', 'host', 'pid', 'startId']);
  assert.equal(rec.pid, process.pid);
  assert.equal(rec.host, HOST);
  assert.equal(rec.startId, startOf(process.pid));
  assert.match(rec.at, ISO);
  assert.deepEqual(grant, v2({ phase: 'BOUND', agent: 'ag', revision: 2, procs: { r1: rec } }));

  // begin su worker legato con operazione: i processi restano
  const next = withOp(dir);
  assert.deepEqual(next.procs, { r1: rec });
  assert.deepEqual(Object.keys(next.inFlight), ['u1']);
  // un secondo processo si aggiunge, il primo non cambia
  state.trackProcess(dir, A, 'r2', process.pid);
  assert.deepEqual(Object.keys(active(dir).procs).sort(), ['r1', 'r2']);
  assert.deepEqual(active(dir).procs.r1, rec);
  state.untrackProcess(dir, A, 'r1');
  assert.deepEqual(Object.keys(active(dir).procs), ['r2']);
  state.untrackProcess(dir, A, 'r2');
  assert.equal('procs' in active(dir), false);
  assert.deepEqual(Object.keys(active(dir).inFlight), ['u1']);
  state.untrackProcess(dir, A, 'r2');
  assert.equal('procs' in active(dir), false);

  state.trackProcess(dir, A, 'r3', process.pid);
  state.release(dir, A);
  assert.equal(fs.existsSync(path.join(dir, 'active.json')), false);
});

test('trackProcess: begin conserva i processi registrati su delega aperta', () => {
  const dir = opened();
  state.trackProcess(dir, A, 'r1', process.pid);
  const bound = state.begin(dir, active(dir), 'ag');
  assert.deepEqual(Object.keys(bound.procs), ['r1']);
  assert.equal(bound.phase, 'BOUND');
});

test('trackProcess e untrackProcess: delega di altro id o di versione 1 non cambia nulla', () => {
  const dir = boundDir();
  state.trackProcess(dir, A, 'r1', process.pid);
  const before = snapshot(dir);
  state.trackProcess(dir, B, 'r9', process.pid);
  state.untrackProcess(dir, B, 'r1');
  assert.deepEqual(snapshot(dir), before);

  const old = fresh();
  fs.mkdirSync(old, { recursive: true });
  fs.writeFileSync(path.join(old, 'active.json'), canonicalize({ id: A, session: 's1' }));
  const raw = get(old, 'active.json');
  state.trackProcess(old, A, 'r1', process.pid);
  state.untrackProcess(old, A, 'r1');
  assert.equal(get(old, 'active.json'), raw);

  const none2 = fresh();
  state.trackProcess(none2, A, 'r1', process.pid);
  assert.equal(fs.existsSync(path.join(none2, 'active.json')), false);
});

test('sameProcess: stesso processo, startId diverso o nullo, altro host', () => {
  const dir = boundDir();
  state.trackProcess(dir, A, 'r1', process.pid);
  const rec = active(dir).procs.r1;
  if (LINUX) {
    assert.equal(state.sameProcess(rec), true);
    assert.equal(state.sameProcess({ ...rec, startId: rec.startId + '1' }), false);
  }
  assert.equal(state.sameProcess({ ...rec, startId: null }), false);
  assert.equal(state.sameProcess({ ...rec, host: 'altro-host' }), false);
});

test('pendingOf: operazioni e processi, delega assente', () => {
  assert.deepEqual(state.pendingOf(undefined), []);
  assert.deepEqual(state.pendingOf(null), []);
  assert.deepEqual(state.pendingOf(v2()), []);
  const dir = boundDir();
  withOp(dir, 'u1');
  state.trackProcess(dir, A, 'r1', process.pid);
  assert.deepEqual(state.pendingOf(active(dir)), ['u1', 'r1']);
  assert.deepEqual(state.pendingOf({ procs: { p: {} } }), ['p']);
});

// ---- state.cjs: drain ----
test('drain: delega di altro id non scrive nulla', () => {
  const dir = boundDir();
  const before = snapshot(dir);
  assert.deepEqual(state.drain(dir, B, { timeoutMs: 100, stop: () => assert.fail('stop non atteso') }), { drained: true });
  assert.deepEqual(snapshot(dir), before);
  const absent = fresh();
  assert.deepEqual(state.drain(absent, A, { timeoutMs: 100, stop: () => assert.fail('stop non atteso') }), { drained: true });
});

test('drain senza operazioni: fase DRAINING e journal con drain committed', () => {
  const dir = boundDir();
  const stop = () => assert.fail('stop non atteso');
  assert.deepEqual(state.drain(dir, A, { timeoutMs: 100, stop }), { drained: true });
  assert.deepEqual(active(dir), v2({ phase: 'DRAINING', agent: 'ag', revision: 3 }));
  const drains = journal(dir).filter(r => r.kind === 'drain');
  const entry = outcome => ({ kind: 'drain', id: A, requestId: 't1', before: '1:2', after: '1:3', outcome });
  assert.deepEqual(drains, [entry('intent'), entry('committed')]);
  // una seconda chiusura non scrive
  const before = snapshot(dir);
  assert.deepEqual(state.drain(dir, A, { timeoutMs: 100, stop }), { drained: true });
  assert.deepEqual(snapshot(dir), before);
});

test('drain: operazione conclusa durante l\'attesa, nessun arresto', async t => {
  const dir = boundDir();
  withOp(dir);
  const script = `const s = require(${JSON.stringify(path.join(ROOT, '.claude', 'routing', 'state.cjs'))});
setTimeout(() => { s.complete(${JSON.stringify(dir)}, { agent: 'ag', toolUseId: 'u1' }); }, 500);`;
  const child = spawn(NODE, ['-e', script], { stdio: 'ignore' });
  spawned.push(child);
  t.after(() => child.kill('SIGKILL'));
  const begin = Date.now();
  assert.deepEqual(state.drain(dir, A, { timeoutMs: 8000, stop: () => assert.fail('stop non atteso') }), { drained: true });
  const took = Date.now() - begin;
  assert.ok(took >= 300 && took < 4000, 'attesa ' + took);
  const grant = active(dir);
  assert.equal(grant.phase, 'DRAINING');
  assert.equal('inFlight' in grant, false);
});

test('drain: stop una volta per processo solo dopo timeoutMs; cessato toglie il processo', () => {
  const dir = boundDir();
  state.trackProcess(dir, A, 'r1', process.pid);
  state.trackProcess(dir, A, 'r2', process.pid);
  const seen = [];
  const begin = Date.now();
  const result = state.drain(dir, A, { timeoutMs: 600, settleMs: 100, stop: proc => { seen.push({ proc, at: Date.now() - begin }); return 'cessato'; } });
  assert.deepEqual(result, { drained: true });
  assert.equal(seen.length, 2);
  assert.ok(seen.every(s => s.at >= 600), 'stop prima della scadenza: ' + JSON.stringify(seen.map(s => s.at)));
  assert.deepEqual(seen.map(s => s.proc.pid), [process.pid, process.pid]);
  assert.deepEqual(Object.keys(seen[0].proc).sort(), ['at', 'host', 'pid', 'startId']);
  assert.equal('procs' in active(dir), false);
  assert.equal(active(dir).phase, 'DRAINING');
});

test('drain: cessazione non provata sospende con reason drain e messaggio esatto', () => {
  const dir = boundDir();
  state.trackProcess(dir, A, 'r1', process.pid);
  let calls = 0;
  assert.throws(() => state.drain(dir, A, { timeoutMs: 300, settleMs: 300, stop: () => { calls++; return 'non-provato'; } }),
    error => { assert.equal(error.code, 'FV_UNCERTAIN'); assert.equal(error.message, UNCERTAIN('1')); return true; });
  assert.equal(calls, 1);
  const grant = active(dir);
  assert.equal(grant.phase, 'DRAINING');
  assert.deepEqual(Object.keys(grant.procs), ['r1']);
  const suspended = registry(dir).suspended;
  assert.equal(suspended.reason, 'drain');
  assert.equal(suspended.generation, '1');
  assert.deepEqual(Object.keys(suspended).sort(), ['generation', 'reason', 'stamp']);
});

test('drain: processo fermato ma operazione ancora aperta sospende; settleMs è rispettato', () => {
  const dir = boundDir();
  withOp(dir);
  state.trackProcess(dir, A, 'r1', process.pid);
  const begin = Date.now();
  assert.throws(() => state.drain(dir, A, { timeoutMs: 300, settleMs: 700, stop: () => 'cessato' }), { code: 'FV_UNCERTAIN' });
  const took = Date.now() - begin;
  assert.ok(took >= 1000 && took < 5000, 'durata ' + took);
  assert.deepEqual(Object.keys(active(dir).inFlight), ['u1']);
  assert.equal('procs' in active(dir), false);
});

test('drain: delega di versione 1 viene rifiutata come incerta', () => {
  const dir = fresh();
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'active.json'), canonicalize({ id: A, session: 's1' }));
  assert.throws(() => state.drain(dir, A, { timeoutMs: 100, stop: none }), { code: 'FV_UNCERTAIN', message: 'Delega di una versione precedente: chiudila in modalità osservazione. (FV_UNCERTAIN)' });
});

test('begin in DRAINING è negato con messaggio esatto; complete, untrackProcess e release sono ammessi', async t => {
  const dir = boundDir();
  withOp(dir);
  state.trackProcess(dir, A, 'r1', process.pid);
  // La delega entra in DRAINING senza sospensione: un altro processo resta in attesa finché operazione e processo non finiscono.
  const script = `const s = require(${JSON.stringify(path.join(ROOT, '.claude', 'routing', 'state.cjs'))});
const r = s.drain(${JSON.stringify(dir)}, ${JSON.stringify(A)}, { timeoutMs: 20000, stop: () => { throw Error('stop non atteso'); } });
process.exit(r.drained === true ? 0 : 3);`;
  const child = spawn(NODE, ['-e', script], { stdio: 'ignore' });
  spawned.push(child);
  t.after(() => child.kill('SIGKILL'));
  const exited = new Promise(resolve => child.once('close', resolve));
  await until(() => active(dir).phase === 'DRAINING' && journal(dir).some(r => r.kind === 'drain' && r.outcome === 'committed'));
  const seen = active(dir);
  assert.equal(registry(dir).suspended, null);
  const before = snapshot(dir);
  assert.throws(() => state.begin(dir, seen, 'ag', { id: 'u2', tool: 'Write', kind: 'edit' }),
    { code: 'FV_STALE', message: 'La delega ' + A + ' è in chiusura: nessuna nuova operazione è ammessa. (FV_STALE)' });
  assert.deepEqual(snapshot(dir), before);
  assert.equal(state.complete(dir, { agent: 'ag', toolUseId: 'u1' }), true);
  assert.equal('inFlight' in active(dir), false);
  assert.equal(active(dir).phase, 'DRAINING');
  state.untrackProcess(dir, A, 'r1');
  assert.equal('procs' in active(dir), false);
  assert.equal(await exited, 0);
  const last = active(dir);
  assert.deepEqual(last, v2({ phase: 'DRAINING', agent: 'ag', revision: last.revision }));
  const released = state.release(dir, A);
  assert.deepEqual(released, last);
  assert.equal(fs.existsSync(path.join(dir, 'active.json')), false);
  assert.deepEqual(journal(dir).filter(r => r.kind === 'release').map(r => r.outcome), ['intent', 'committed']);
});

test('resume dopo la sospensione toglie inFlight e procs e riporta BOUND', () => {
  const dir = boundDir();
  withOp(dir);
  state.trackProcess(dir, A, 'r1', process.pid);
  assert.throws(() => state.drain(dir, A, { timeoutMs: 200, settleMs: 200, stop: () => 'non-provato' }), { code: 'FV_UNCERTAIN' });
  assert.throws(() => state.resume(dir, '9'), { message: 'Generazione sbagliata: quella sospesa è 1.' });
  const result = state.resume(dir, '1');
  assert.equal(result.resumed, true);
  assert.deepEqual(result.grant, v2({ phase: 'BOUND', agent: 'ag', revision: 3 }));
  assert.deepEqual(active(dir), result.grant);
  assert.equal(registry(dir).suspended, null);
  assert.equal(journal(dir).filter(r => r.kind === 'resume').length, 1);
});

test('resume di una delega aperta (senza agent) riporta OPEN', () => {
  const dir = opened();
  state.trackProcess(dir, A, 'r1', process.pid);
  assert.throws(() => state.drain(dir, A, { timeoutMs: 200, settleMs: 200, stop: () => 'non-provato' }), { code: 'FV_UNCERTAIN' });
  assert.equal(active(dir).phase, 'DRAINING');
  assert.equal('agent' in active(dir), false);
  const result = state.resume(dir, '1');
  assert.deepEqual(result.grant, v2({ phase: 'OPEN', revision: 2 }));
  assert.throws(() => state.resume(dir, '1'), { message: 'Nessuna sospensione da riprendere.' });
});

// ---- contratto della delega ----
test('validateGrant: procs validi e ogni campo errato', () => {
  const rec = { pid: 12, host: 'h', startId: '99', at: '2026-01-01T00:00:00.000Z' };
  const good = v2({ phase: 'BOUND', agent: 'ag', procs: { r1: rec, r2: { ...rec, startId: null } } });
  assert.deepEqual(validateGrant(good), { ok: true, grant: good });
  const bad = changes => validateGrant({ ...good, procs: { r1: { ...rec, ...changes } } });
  for (const changes of [{ pid: 0 }, { pid: -3 }, { pid: 1.5 }, { pid: '12' }, { host: '' }, { host: 5 }, { startId: '' }, { startId: 7 }, { at: 'ieri' }, { at: 5 }]) {
    assert.deepEqual(bad(changes), { ok: false, field: 'procs' }, JSON.stringify(changes));
  }
  assert.deepEqual(validateGrant({ ...good, procs: { r1: { pid: 12, host: 'h', startId: '1' } } }), { ok: false, field: 'procs' });
  assert.deepEqual(validateGrant({ ...good, procs: { r1: { ...rec, extra: 1 } } }), { ok: false, field: 'procs' });
  assert.deepEqual(validateGrant({ ...good, procs: [rec] }), { ok: false, field: 'procs' });
  assert.deepEqual(validateGrant({ ...good, procs: null }), { ok: false, field: 'procs' });
  assert.equal(validateGrant({ ...good, procs: {} }).ok, true);
});

test('validateGrant: DRAINING con e senza agent, agent non valido', () => {
  assert.equal(validateGrant(v2({ phase: 'DRAINING', agent: 'ag' })).ok, true);
  assert.equal(validateGrant(v2({ phase: 'DRAINING' })).ok, true);
  assert.deepEqual(validateGrant(v2({ phase: 'DRAINING', agent: '' })), { ok: false, field: 'agent' });
  assert.deepEqual(validateGrant(v2({ phase: 'DRAINING', agent: 5 })), { ok: false, field: 'agent' });
  assert.deepEqual(validateGrant(v2({ phase: 'BOUND' })), { ok: false, field: 'agent' });
  assert.deepEqual(validateGrant(v2({ phase: 'OPEN', agent: 'ag' })), { ok: false, field: 'agent' });
  assert.deepEqual(validateGrant(v2({ phase: 'CLOSED' })), { ok: false, field: 'phase' });
});

// ---- delivery ----
const PROFILE = 'implementazione-haiku';
const stateDir = root => path.join(root, '.git', 'claude-routing-work');
const policyFile = (t, mode) => {
  const dir = tempDir(t), file = path.join(dir, 'policy.json');
  fs.writeFileSync(file, JSON.stringify({ schemaVersion: 1, mode, drainTimeoutMs: 1000 }));
  return file;
};
function setup(t, mode = 'enforce') {
  // Fixture legacy: autorità host simulata solo per questo test e il figlio review.
  const home = require('./helpers/protected-host.cjs').protectedHost(t);
  fs.writeFileSync(path.join(home, '.caronte/formal/policy.json'), JSON.stringify({ schemaVersion: 1, mode, drainTimeoutMs: 1000 }));
  const root = gitRepo(t);
  const p = delivery.plan(root, { profile: PROFILE, files: ['a.txt', 'b.txt'], tests: [], noTestsReason: 'fixture' });
  delivery.authorize(root, p.id, { session_id: 'sess', tool_input: { subagent_type: PROFILE } });
  return { root, id: p.id, dir: stateDir(root), policy: policyFile(t, mode), home };
}
const ev = (root, o = {}) => ({
  cwd: root, session_id: 'sess', agent_id: 'ag', agent_type: PROFILE, hook_event_name: 'PreToolUse',
  tool_name: 'Write', tool_input: { file_path: 'a.txt' }, tool_use_id: 'tu1', ...o,
});
// Revisione in un processo figlio: il test resta libero di osservare lo stato e di raccogliere i gruppi che ha avviato.
function reviewIn(t, { root, id, policy, home }) {
  const env = { ...process.env, CLAUDE_PROJECT_DIR: root };
  delete env.NODE_TEST_CONTEXT;
  env.CARONTE_TEST_PROTECTED_HOME = home;
  env.NODE_OPTIONS = '--require=' + JSON.stringify(path.join(ROOT, 'tests/helpers/protected-host-preload.cjs'));
  if (policy) env.CARONTE_FORMAL_POLICY = policy;
  const child = spawn(NODE, [DELIVERY, 'review', id], { env, cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
  spawned.push(child);
  t.after(() => child.kill('SIGKILL'));
  const out = { stdout: '', stderr: '' };
  child.stdout.on('data', d => { out.stdout += d; });
  child.stderr.on('data', d => { out.stderr += d; });
  const done = new Promise(resolve => child.once('close', (status, signal) => resolve({ status, signal, ...out })));
  return { child, done };
}
// La chiusura è completa solo quando anche il journal riporta l'esito: prima uno snapshot cambierebbe da solo.
const draining = dir => () => fs.existsSync(path.join(dir, 'active.json')) && active(dir).phase === 'DRAINING' && journal(dir).at(-1).outcome === 'committed';
const reviewJson = (dir, id) => path.join(dir, id, 'review.json');
// Gruppo di processi vero (figlio che avvia un nipote), con un supervisore finto che lo registra come farebbe supervise.cjs.
function realGroup(t, root, id, runId = 'run-1') {
  const code = `const { spawn } = require('node:child_process');
spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' });
setInterval(() => {}, 1000);`;
  const group = spawn(NODE, ['-e', code], { detached: true, stdio: 'ignore' });
  spawned.push(group);
  t.after(() => killQuiet(-group.pid));
  state.trackProcess(stateDir(root), id, runId, group.pid);
  return group;
}
const POSIX_GROUPS = LINUX;

test('F08 T07: stop con test pendente e nipote vivo, nessun rilascio anticipato', { skip: !POSIX_GROUPS }, async t => {
  const ctx = setup(t);
  const group = realGroup(t, ctx.root, ctx.id);
  const exited = new Promise(resolve => group.once('exit', resolve));
  const { done } = reviewIn(t, ctx);
  await until(draining(ctx.dir));
  assert.equal(fs.existsSync(reviewJson(ctx.dir, ctx.id)), false);
  assert.deepEqual(Object.keys(active(ctx.dir).procs), ['run-1']);
  assert.equal(alive(group.pid), true);
  // Il test finisce da solo: il supervisore ferma il gruppo e toglie la registrazione.
  process.kill(-group.pid, 'SIGKILL');
  await exited;
  state.untrackProcess(ctx.dir, ctx.id, 'run-1');
  const result = await done;
  assert.equal(result.status, 0, result.stderr);
  assert.equal(fs.existsSync(path.join(ctx.dir, 'active.json')), false);
  const review = JSON.parse(fs.readFileSync(reviewJson(ctx.dir, ctx.id), 'utf8'));
  assert.equal('drain' in review, false);
  assert.equal(JSON.parse(result.stdout).diff, 'empty');
});

test('F08 T07: conclusione tardiva dopo il drenaggio non riapre', async t => {
  const ctx = setup(t);
  delivery.enforceWorker(ctx.root, ev(ctx.root));
  assert.deepEqual(Object.keys(active(ctx.dir).inFlight), ['tu1']);
  const { done } = reviewIn(t, ctx);
  await until(draining(ctx.dir));
  assert.equal(fs.existsSync(reviewJson(ctx.dir, ctx.id)), false);
  assert.equal(delivery.completeOperation(ctx.root, ev(ctx.root)), true);
  const result = await done;
  assert.equal(result.status, 0, result.stderr);
  assert.equal(fs.existsSync(path.join(ctx.dir, 'active.json')), false);
  assert.equal(fs.existsSync(reviewJson(ctx.dir, ctx.id)), true);
  const before = snapshot(ctx.dir);
  assert.equal(delivery.completeOperation(ctx.root, ev(ctx.root)), false);
  assert.throws(() => delivery.enforceWorker(ctx.root, ev(ctx.root, { tool_use_id: 'tardivo' })), /Nessun piano scrivibile attivo/);
  assert.deepEqual(snapshot(ctx.dir), before);
  assert.equal(fs.existsSync(path.join(ctx.dir, 'active.json')), false);
});

test('F08 T07: alla scadenza il gruppo è fermato, poi review.json e rilascio', { skip: !POSIX_GROUPS }, async t => {
  const ctx = setup(t);
  const group = realGroup(t, ctx.root, ctx.id);
  const exited = new Promise(resolve => group.once('exit', resolve));
  const begin = Date.now();
  const { done } = reviewIn(t, ctx);
  const result = await done;
  assert.equal(result.status, 0, result.stderr);
  assert.ok(Date.now() - begin >= 1000, 'attesa di drainTimeoutMs');
  await exited;
  assert.equal(alive(group.pid), false);
  assert.throws(() => process.kill(-group.pid, 0), { code: 'ESRCH' });
  assert.equal(fs.existsSync(path.join(ctx.dir, 'active.json')), false);
  assert.equal(fs.existsSync(reviewJson(ctx.dir, ctx.id)), true);
  assert.deepEqual(JSON.parse(result.stdout).changed, []);
});

test('F08 T07: cessazione non provata sospende la delega', async t => {
  const ctx = setup(t);
  const live = sleeper();
  state.trackProcess(ctx.dir, ctx.id, 'run-1', live.pid);
  const { done } = reviewIn(t, ctx);
  const result = await done;
  // Su Linux lo startId esiste: il processo è davvero nostro e viene fermato. Altrove manca la prova e la delega resta sospesa.
  assert.equal(result.status === 0, LINUX, result.stderr);
  assert.deepEqual(state.pendingOf(state.readGrant(ctx.dir)), LINUX ? [] : ['run-1']);
});

test('F08 T07: cessazione non provata con pid non verificabile lascia DRAINING e registro sospeso', async t => {
  const ctx = setup(t);
  const live = sleeper();
  state.trackProcess(ctx.dir, ctx.id, 'run-1', live.pid);
  // Identità diversa da quella reale: sameProcess è falso e il processo non viene toccato.
  const grant = active(ctx.dir);
  fs.writeFileSync(path.join(ctx.dir, 'active.json'), canonicalize({ ...grant, procs: { 'run-1': { ...grant.procs['run-1'], startId: 'altro' } } }));
  const { done } = reviewIn(t, ctx);
  const result = await done;
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Cessazione dei processi non dimostrata: la delega è sospesa; controlla i processi, poi esegui node \.claude\/routing\/state\.cjs resume --confirm \d+\./);
  assert.equal(alive(live.pid), true);
  assert.equal(active(ctx.dir).phase, 'DRAINING');
  assert.equal(fs.existsSync(reviewJson(ctx.dir, ctx.id)), false);
  assert.equal(registry(ctx.dir).suspended.reason, 'drain');
});

test('F08 T07: in osservazione il rilascio avviene e segnala le operazioni pendenti', async t => {
  const ctx = setup(t, 'observe');
  delivery.enforceWorker(ctx.root, ev(ctx.root));
  const live = sleeper();
  state.trackProcess(ctx.dir, ctx.id, 'run-1', live.pid);
  const result = await reviewIn(t, ctx).done;
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).drain, { mode: 'observe', pending: ['tu1', 'run-1'] });
  assert.deepEqual(JSON.parse(fs.readFileSync(reviewJson(ctx.dir, ctx.id), 'utf8')).drain, { mode: 'observe', pending: ['tu1', 'run-1'] });
  assert.equal(fs.existsSync(path.join(ctx.dir, 'active.json')), false);
  assert.equal(alive(live.pid), true);
});

test('F08 T07: senza operazioni pendenti il campo drain è assente, anche in off', async t => {
  for (const mode of ['observe', 'off']) {
    const ctx = setup(t, mode);
    const result = await reviewIn(t, ctx).done;
    assert.equal(result.status, 0, result.stderr);
    assert.equal('drain' in JSON.parse(result.stdout), false, mode);
    assert.equal(fs.existsSync(path.join(ctx.dir, 'active.json')), false);
  }
});

test('F08 T07: in off non segnala nemmeno con operazioni pendenti', async t => {
  const ctx = setup(t, 'off');
  delivery.enforceWorker(ctx.root, ev(ctx.root));
  const result = await reviewIn(t, ctx).done;
  assert.equal(result.status, 0, result.stderr);
  assert.equal('drain' in JSON.parse(result.stdout), false);
  assert.equal(fs.existsSync(path.join(ctx.dir, 'active.json')), false);
});

test('F08 T07: nessuna nuova operazione durante la chiusura', async t => {
  const ctx = setup(t);
  delivery.enforceWorker(ctx.root, ev(ctx.root));
  const { done } = reviewIn(t, ctx);
  await until(draining(ctx.dir));
  const before = snapshot(ctx.dir);
  assert.throws(() => delivery.enforceWorker(ctx.root, ev(ctx.root, { tool_use_id: 'nuova' })),
    { message: 'La delega ' + active(ctx.dir).id + ' è in chiusura: nessuna nuova operazione è ammessa. (FV_STALE)' });
  assert.deepEqual(snapshot(ctx.dir), before);
  assert.deepEqual(Object.keys(active(ctx.dir).inFlight), ['tu1']);
  assert.equal(delivery.completeOperation(ctx.root, ev(ctx.root)), true);
  assert.equal((await done).status, 0);
});

test('F02 T20: la chiusura sopravvive al riavvio e la review la riprende', async t => {
  const ctx = setup(t);
  delivery.enforceWorker(ctx.root, ev(ctx.root));
  const first = reviewIn(t, ctx);
  await until(draining(ctx.dir));
  const stored = active(ctx.dir);
  first.child.kill('SIGKILL');
  await first.done;
  // Riavvio: la delega è ancora in chiusura, con l'operazione e la revisione invariate; nulla è stato rilasciato.
  await wait(100);
  assert.deepEqual(active(ctx.dir), stored);
  assert.equal(stored.phase, 'DRAINING');
  assert.equal(fs.existsSync(reviewJson(ctx.dir, ctx.id)), false);
  assert.throws(() => delivery.enforceWorker(ctx.root, ev(ctx.root, { tool_use_id: 'nuova' })), /in chiusura/);
  const second = reviewIn(t, ctx);
  await wait(300);
  assert.equal(delivery.completeOperation(ctx.root, ev(ctx.root)), true);
  const result = await second.done;
  assert.equal(result.status, 0, result.stderr);
  assert.equal(fs.existsSync(path.join(ctx.dir, 'active.json')), false);
});

test('F02 T20: processo registrato con pid riusato non viene fermato', async t => {
  const ctx = setup(t);
  const stranger = sleeper();
  state.trackProcess(ctx.dir, ctx.id, 'run-1', stranger.pid);
  const grant = active(ctx.dir);
  // Il pid è stato riusato da un altro processo: l'identità registrata non corrisponde più.
  fs.writeFileSync(path.join(ctx.dir, 'active.json'), canonicalize({ ...grant, procs: { 'run-1': { ...grant.procs['run-1'], startId: 'vecchio-avvio' } } }));
  const { done } = reviewIn(t, ctx);
  await until(draining(ctx.dir));
  await wait(1600);
  assert.equal(alive(stranger.pid), true);
  state.untrackProcess(ctx.dir, ctx.id, 'run-1');
  const result = await done;
  assert.equal(result.status, 0, result.stderr);
  assert.equal(alive(stranger.pid), true);
  assert.equal(fs.existsSync(reviewJson(ctx.dir, ctx.id)), true);
});

test('F08 T07: il processo con pid 1 è valido, perché in un container può essere quello dei test', () => {
  const good = v2({ phase: 'BOUND', agent: 'ag', procs: { r1: { pid: 1, startId: null, host: 'h', at: '2026-01-01T00:00:00.000Z' } } });
  assert.deepEqual(validateGrant(good), { ok: true, grant: good });
});
