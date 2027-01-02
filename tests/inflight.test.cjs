'use strict';
// Operazioni in volo (F08 T07, parte di F02/F08 T20): stato, contratto, delivery e hook di chiusura.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const childProcess = require('node:child_process');
const { spawnSync } = childProcess;
const { gitRepo, tempDir } = require('./helpers/formal-lab.cjs');
const state = require('../.claude/routing/state.cjs');
const delivery = require('../.claude/routing/delivery.cjs');
const { validateGrant } = require('../.claude/routing/formal/contracts.cjs');
const { canonicalize } = require('../.claude/routing/formal/config.cjs');

const ROOT = path.join(__dirname, '..');
const HOOK = path.join(ROOT, '.claude', 'hooks', 'record-telemetry.cjs');
const A = '11111111-1111-4111-8111-111111111111';
const DIGEST = 'a'.repeat(64);
const HOST = (() => { try { return os.hostname() + '|' + fs.readlinkSync('/proc/self/ns/pid'); } catch { return os.hostname(); } })();
const startOf = pid => {
  try { const s = fs.readFileSync('/proc/' + pid + '/stat', 'utf8'); return s.slice(s.lastIndexOf(')') + 2).split(' ')[19]; } catch { return null; }
};
const owner = () => ({ pid: process.pid, host: HOST, startId: startOf(process.pid), token: 'altro-token', acquiredAt: '2000-01-01T00:00:00.000Z' });

const dirs = [];
test.after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const fresh = () => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'if-'))); dirs.push(d);
  return path.join(d, 'claude-routing-work');
};
const put = (dir, name, content) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, name), typeof content === 'string' ? content : canonicalize(content)); };
const get = (dir, name) => fs.readFileSync(path.join(dir, name), 'utf8');
const active = dir => JSON.parse(get(dir, 'active.json'));
const snapshot = dir => ['active.json', 'grant-registry.json', 'journal.jsonl'].map(n => fs.existsSync(path.join(dir, n)) ? get(dir, n) : null);
const journal = dir => get(dir, 'journal.jsonl').split('\n').filter(Boolean).map(l => { const r = JSON.parse(l); delete r.ts; return r; });
const req = () => ({ id: A, session: 's1', requestId: 't1', requestDigest: DIGEST });
const v2 = (o = {}) => ({ schemaVersion: 2, id: A, session: 's1', generation: '1', revision: 1, phase: 'OPEN', requestId: 't1', requestDigest: DIGEST, ...o });
const none = () => {};
const op = (tool = 'Write', kind = 'edit') => ({ tool, kind });
const opened = () => { const dir = fresh(); state.authorize(dir, req(), none); return dir; };
const boundDir = () => { const dir = opened(); state.begin(dir, v2(), 'ag'); return dir; };
const seenBound = dir => active(dir);
const busy = dir => put(dir, 'active.lock', JSON.stringify(owner()));
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

// ---- state.cjs ----
test('begin con op su delega aperta lega e registra insieme', () => {
  const dir = opened();
  const result = state.begin(dir, v2(), 'ag', { id: 'u1', tool: 'Write', kind: 'edit' });
  const at = result.inFlight.u1.at;
  assert.match(at, ISO);
  assert.deepEqual(result, v2({ phase: 'BOUND', agent: 'ag', revision: 2, inFlight: { u1: { tool: 'Write', kind: 'edit', at } } }));
  assert.deepEqual(active(dir), result);
  const binds = journal(dir).filter(r => r.kind === 'bind');
  assert.deepEqual(binds.filter(r => r.outcome === 'committed'), [{ kind: 'bind', id: A, requestId: 't1', before: '1:1', after: '1:2', outcome: 'committed' }]);
});

test('begin successivo aggiunge un\'operazione senza toccare journal, registro, generazione e revisione', () => {
  const dir = boundDir();
  const first = state.begin(dir, seenBound(dir), 'ag', { id: 'u1', tool: 'Write', kind: 'edit' });
  const before = [get(dir, 'journal.jsonl'), get(dir, 'grant-registry.json')];
  const next = state.begin(dir, first, 'ag', { id: 'u2', tool: 'Bash', kind: 'shell' });
  assert.deepEqual([get(dir, 'journal.jsonl'), get(dir, 'grant-registry.json')], before);
  assert.equal(next.generation, first.generation);
  assert.equal(next.revision, first.revision);
  assert.equal(next.phase, 'BOUND');
  assert.deepEqual(Object.keys(next.inFlight).sort(), ['u1', 'u2']);
  assert.deepEqual(next.inFlight.u1, first.inFlight.u1);
  assert.equal(next.inFlight.u2.tool, 'Bash');
  assert.equal(next.inFlight.u2.kind, 'shell');
  assert.match(next.inFlight.u2.at, ISO);
  assert.deepEqual(active(dir), next);
});

test('begin con lo stesso id due volte non cambia nulla', () => {
  const dir = boundDir();
  const first = state.begin(dir, seenBound(dir), 'ag', { id: 'u1', tool: 'Write', kind: 'edit' });
  const before = snapshot(dir);
  const again = state.begin(dir, first, 'ag', { id: 'u1', tool: 'Edit', kind: 'edit' });
  assert.deepEqual(again, first);
  assert.deepEqual(snapshot(dir), before);
});

test('begin senza op su delega già legata richiede il lock', () => {
  const dir = boundDir();
  busy(dir);
  const seen = seenBound(dir);
  assert.throws(() => state.begin(dir, seen, 'ag'), { code: 'FV_BUSY' });
});

test('begin con op: altro worker, delega assente, worker ritirato', () => {
  const dir = boundDir();
  assert.throws(() => state.begin(dir, seenBound(dir), 'altro', { id: 'u1', tool: 'Write', kind: 'edit' }), { message: 'Il piano è assegnato a un altro worker.' });
  assert.equal(active(dir).inFlight, undefined);

  const absent = fresh();
  assert.throws(() => state.begin(absent, v2(), 'ag', { id: 'u1', tool: 'Write', kind: 'edit' }), { code: 'FV_STALE' });

  const retiredDir = boundDir();
  state.release(retiredDir, A);
  state.authorize(retiredDir, { ...req(), id: '22222222-2222-4222-8222-222222222222', requestId: 't2' }, none);
  const open = active(retiredDir);
  assert.throws(() => state.begin(retiredDir, open, 'ag', { id: 'u1', tool: 'Write', kind: 'edit' }), { code: 'FV_RETIRED' });
  assert.equal(active(retiredDir).agent, undefined);
});

test('begin: al massimo 64 operazioni, un id già presente passa', () => {
  const dir = boundDir();
  let seen = seenBound(dir);
  for (let i = 0; i < state.IN_FLIGHT_LIMIT; i++) seen = state.begin(dir, seen, 'ag', { id: 'u' + i, tool: 'Write', kind: 'edit' });
  assert.equal(Object.keys(seen.inFlight).length, 64);
  const before = snapshot(dir);
  assert.throws(() => state.begin(dir, seen, 'ag', { id: 'u64', tool: 'Write', kind: 'edit' }), {
    code: 'FV_LIMIT', message: 'Troppe operazioni in volo (64) per questo worker: attendi la loro conclusione. (FV_LIMIT)'
  });
  assert.deepEqual(snapshot(dir), before);
  assert.deepEqual(state.begin(dir, seen, 'ag', { id: 'u3', tool: 'Write', kind: 'edit' }), seen);
  assert.equal(state.IN_FLIGHT_LIMIT, 64);
});

test('complete toglie solo il proprio id e l\'ultimo toglie il campo', () => {
  const dir = boundDir();
  let seen = state.begin(dir, seenBound(dir), 'ag', { id: 'u1', tool: 'Write', kind: 'edit' });
  seen = state.begin(dir, seen, 'ag', { id: 'u2', tool: 'Bash', kind: 'shell' });
  assert.equal(state.complete(dir, { agent: 'ag', toolUseId: 'u1' }), true);
  const mid = active(dir);
  assert.deepEqual(mid.inFlight, { u2: seen.inFlight.u2 });
  assert.equal(mid.revision, 2);
  assert.equal(mid.agent, 'ag');
  assert.equal(state.complete(dir, { agent: 'ag', toolUseId: 'u2' }), true);
  const end = active(dir);
  assert.equal('inFlight' in end, false);
  assert.deepEqual(end, { ...v2({ phase: 'BOUND', agent: 'ag', revision: 2 }) });
});

test('complete ripetuta, id ignoto, agente diverso, delega assente: false, file identico, nessun lock', () => {
  const dir = boundDir();
  state.begin(dir, seenBound(dir), 'ag', { id: 'u1', tool: 'Write', kind: 'edit' });
  assert.equal(state.complete(dir, { agent: 'ag', toolUseId: 'u1' }), true);
  busy(dir);
  const before = snapshot(dir);
  assert.equal(state.complete(dir, { agent: 'ag', toolUseId: 'u1' }), false);
  assert.equal(state.complete(dir, { agent: 'ag', toolUseId: 'ignoto' }), false);
  assert.equal(state.complete(dir, { agent: 'altro', toolUseId: 'u1' }), false);
  assert.deepEqual(snapshot(dir), before);
  assert.equal(get(dir, 'active.lock'), JSON.stringify(owner()));

  const live = boundDir();
  state.begin(live, seenBound(live), 'ag', { id: 'u9', tool: 'Write', kind: 'edit' });
  busy(live);
  const liveBefore = snapshot(live);
  assert.equal(state.complete(live, { agent: 'altro', toolUseId: 'u9' }), false);
  assert.deepEqual(snapshot(live), liveBefore);

  const absent = fresh();
  busy(absent);
  assert.equal(state.complete(absent, { agent: 'ag', toolUseId: 'u1' }), false);
  assert.deepEqual(fs.readdirSync(absent), ['active.lock']);
});

test('reconcile per agente, per sessione e per estraneo; la delega resta BOUND', () => {
  const make = () => {
    const dir = boundDir();
    let seen = state.begin(dir, seenBound(dir), 'ag', { id: 'u1', tool: 'Write', kind: 'edit' });
    state.begin(dir, seen, 'ag', { id: 'u2', tool: 'Bash', kind: 'shell' });
    return dir;
  };
  const byAgent = make();
  assert.equal(state.reconcile(byAgent, { agent: 'ag', session: 'altra' }), 2);
  assert.deepEqual(active(byAgent), v2({ phase: 'BOUND', agent: 'ag', revision: 2 }));

  const bySession = make();
  assert.equal(state.reconcile(bySession, { session: 's1' }), 2);
  assert.deepEqual(active(bySession), v2({ phase: 'BOUND', agent: 'ag', revision: 2 }));

  const stranger = make();
  const before = snapshot(stranger);
  assert.equal(state.reconcile(stranger, { agent: 'estraneo', session: 'estranea' }), 0);
  assert.deepEqual(snapshot(stranger), before);
  assert.equal(state.reconcile(fresh(), { agent: 'ag', session: 's1' }), 0);
});

test('dopo release una complete tardiva non riapre nulla', () => {
  const dir = boundDir();
  state.begin(dir, seenBound(dir), 'ag', { id: 'u1', tool: 'Write', kind: 'edit' });
  state.release(dir, A);
  const before = snapshot(dir);
  assert.equal(state.complete(dir, { agent: 'ag', toolUseId: 'u1' }), false);
  assert.equal(state.reconcile(dir, { agent: 'ag', session: 's1' }), 0);
  assert.deepEqual(snapshot(dir), before);
});

// ---- validateGrant ----
test('validateGrant: inFlight valido accettato, forme errate rifiutate su inFlight', () => {
  const grant = {
    schemaVersion: 2, id: A, session: 's1', generation: '1', revision: 2, phase: 'BOUND', agent: 'ag', requestId: 't1', requestDigest: DIGEST
  };
  const good = { u1: { tool: 'Write', kind: 'edit', at: '2026-01-01T00:00:00.000Z' }, u2: { tool: 'Bash', kind: 'shell', at: '2026-01-01T00:00:00.000Z' } };
  assert.equal(validateGrant({ ...grant, inFlight: good }).ok, true);
  const okOp = good.u1;
  const bad = {
    vuoto: {},
    'campo extra': { u1: { ...okOp, extra: 1 } },
    'kind ignoto': { u1: { ...okOp, kind: 'read' } },
    'at non data': { u1: { ...okOp, at: 'ieri' } },
    'tool vuoto': { u1: { ...okOp, tool: '' } },
    array: [okOp]
  };
  for (const [name, value] of Object.entries(bad)) {
    const result = validateGrant({ ...grant, inFlight: value });
    if (name === 'vuoto') { assert.equal(result.ok, true, 'oggetto vuoto'); continue; }
    assert.equal(result.ok, false, name);
    assert.equal(result.field, 'inFlight', name);
  }
  const emptyOp = validateGrant({ ...grant, inFlight: { u1: {} } });
  assert.equal(emptyOp.ok, false);
  assert.equal(emptyOp.field, 'inFlight');
});

// ---- delivery ----
const PROFILE = 'implementazione-haiku';
const stateDir = root => path.join(root, '.git', 'claude-routing-work');
function setup(t, env = {}) {
  const saved = {};
  for (const [k, v] of Object.entries(env)) { saved[k] = process.env[k]; process.env[k] = v; }
  t.after(() => { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  const root = gitRepo(t);
  const p = delivery.plan(root, { profile: PROFILE, files: ['a.txt', 'b.txt'], tests: [], noTestsReason: 'fixture' });
  delivery.authorize(root, p.id, { session_id: 'sess', tool_input: { subagent_type: PROFILE } });
  return { root, id: p.id, dir: stateDir(root) };
}
// Policy storica nella HOME simulata, senza affidarsi alla variabile host ignorata.
const legacyMode = (home, mode) => fs.writeFileSync(path.join(home, '.caronte/formal/policy.json'), JSON.stringify({ schemaVersion: 1, mode }));
const policy = (t, mode) => {
  const dir = tempDir(t); const file = path.join(dir, 'policy.json');
  fs.writeFileSync(file, JSON.stringify({ schemaVersion: 1, mode }));
  return file;
};
const ev = (root, o = {}) => ({
  cwd: root, session_id: 'sess', agent_id: 'ag', agent_type: PROFILE, hook_event_name: 'PreToolUse',
  tool_name: 'Write', tool_input: { file_path: 'a.txt' }, tool_use_id: 'tu1', ...o
});
const ids = dir => Object.keys(active(dir).inFlight ?? {}).sort();
const hook = (root, event) => {
  const r = spawnSync(process.execPath, [HOOK], { input: JSON.stringify(event), env: { ...process.env, CLAUDE_PROJECT_DIR: root }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r;
};

test('F08 T07: Begin registra prima del permesso e la conclusione toglie una volta', t => {
  // Fixture della macchina di stato legacy: confine host simulato.
  require('./helpers/protected-host.cjs').protectedHost(t);
  const { root, dir } = setup(t);
  delivery.enforceWorker(root, ev(root));
  const grant = active(dir);
  assert.equal(grant.phase, 'BOUND');
  assert.equal(grant.agent, 'ag');
  assert.deepEqual(Object.keys(grant.inFlight), ['tu1']);
  assert.equal(grant.inFlight.tu1.tool, 'Write');
  assert.equal(grant.inFlight.tu1.kind, 'edit');
  assert.match(grant.inFlight.tu1.at, ISO);
  hook(root, ev(root, { hook_event_name: 'PostToolUse', tool_response: {} }));
  const after = active(dir);
  assert.equal('inFlight' in after, false);
  assert.equal(after.agent, 'ag');
  assert.equal(after.phase, 'BOUND');
  assert.equal(after.revision, grant.revision);
});

test('F08 T07: conclusione duplicata o fallimento tardivo non scrivono', t => {
  // Fixture della macchina di stato legacy: confine host simulato.
  require('./helpers/protected-host.cjs').protectedHost(t);
  const { root, dir } = setup(t);
  delivery.enforceWorker(root, ev(root));
  assert.equal(delivery.completeOperation(root, ev(root)), true);
  const before = snapshot(dir);
  busy(dir);
  assert.equal(delivery.completeOperation(root, ev(root, { hook_event_name: 'PostToolUseFailure' })), false);
  assert.equal(delivery.completeOperation(root, ev(root, { tool_use_id: undefined })), false);
  assert.equal(delivery.completeOperation(root, ev(root, { agent_id: undefined })), false);
  assert.equal(delivery.completeOperation(root, ev(root, { agent_id: 'altro' })), false);
  assert.deepEqual(snapshot(dir), before);
});

test('F08 T07: PermissionDenied chiude l\'operazione', t => {
  // Fixture della macchina di stato legacy: confine host simulato.
  require('./helpers/protected-host.cjs').protectedHost(t);
  const { root, dir } = setup(t);
  delivery.enforceWorker(root, ev(root));
  assert.deepEqual(ids(dir), ['tu1']);
  hook(root, ev(root, { hook_event_name: 'PermissionDenied' }));
  assert.equal('inFlight' in active(dir), false);
  assert.equal(active(dir).agent, 'ag');
});

test('F08 T07: due operazioni parallele concluse fuori ordine', t => {
  // Fixture della macchina di stato legacy: confine host simulato.
  require('./helpers/protected-host.cjs').protectedHost(t);
  const { root, dir } = setup(t);
  delivery.enforceWorker(root, ev(root, { tool_use_id: 'tu1' }));
  delivery.enforceWorker(root, ev(root, { tool_use_id: 'tu2', tool_input: { file_path: 'b.txt' } }));
  assert.deepEqual(ids(dir), ['tu1', 'tu2']);
  assert.equal(delivery.completeOperation(root, ev(root, { tool_use_id: 'tu2' })), true);
  assert.deepEqual(ids(dir), ['tu1']);
  assert.equal(delivery.completeOperation(root, ev(root, { tool_use_id: 'tu1' })), true);
  assert.equal('inFlight' in active(dir), false);
});

test('F08 T07: conclusione persa, il worker continua e SubagentStop riconcilia', t => {
  // Fixture della macchina di stato legacy: confine host simulato.
  require('./helpers/protected-host.cjs').protectedHost(t);
  const { root, dir } = setup(t);
  delivery.enforceWorker(root, ev(root, { tool_use_id: 'tu1' }));
  delivery.enforceWorker(root, ev(root, { tool_use_id: 'tu2' }));
  assert.deepEqual(ids(dir), ['tu1', 'tu2']);
  delivery.enforceWorker(root, ev(root, { tool_use_id: 'tu3' }));
  assert.deepEqual(ids(dir), ['tu1', 'tu2', 'tu3']);
  hook(root, { cwd: root, session_id: 'sess', agent_id: 'ag', agent_type: PROFILE, hook_event_name: 'SubagentStop' });
  const after = active(dir);
  assert.equal('inFlight' in after, false);
  assert.equal(after.phase, 'BOUND');
  assert.equal(after.agent, 'ag');
  assert.equal(delivery.stopOperations(root, { session_id: 'sess', agent_id: 'ag' }), 0);
  delivery.enforceWorker(root, ev(root, { tool_use_id: 'tu4' }));
  assert.equal(delivery.stopOperations(root, { session_id: 'sess' }), 1);
  assert.equal('inFlight' in active(dir), false);
});

test('F08 T07: i matcher degli hook successivi coprono gli strumenti di modifica e shell', () => {
  const settings = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude', 'settings.routing.example.json'), 'utf8'));
  const callsTelemetry = h => JSON.stringify(h).includes('record-telemetry.cjs');
  const tools = ['Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'Bash', 'PowerShell'];
  for (const eventName of ['PostToolUse', 'PostToolUseFailure', 'PermissionDenied']) {
    const entries = settings.hooks[eventName].filter(e => e.hooks.some(callsTelemetry));
    assert.equal(entries.length, 1, eventName);
    const re = new RegExp(entries[0].matcher);
    for (const tool of tools) assert.equal(re.test(tool), true, eventName + ' ' + tool);
    assert.equal(re.test('Read'), false, eventName + ' Read');
  }
  for (const eventName of ['SubagentStop', 'SessionEnd']) {
    assert.ok(settings.hooks[eventName].some(e => e.hooks.some(callsTelemetry)), eventName);
  }
});

test('F08 T07: costo di una registrazione', () => {
  // Si contano le operazioni costose e non i millisecondi: il tempo reale dipende dal disco, le operazioni dipendono dal codice.
  const calls = { fsync: 0, rename: 0, link: 0, spawn: 0, waits: [] };
  const originals = {
    fsyncSync: fs.fsyncSync, renameSync: fs.renameSync, linkSync: fs.linkSync, wait: Atomics.wait, spawnSync: childProcess.spawnSync,
  };
  const stateKey = require.resolve('../.claude/routing/state.cjs');
  const cached = require.cache[stateKey];
  try {
    fs.fsyncSync = (...a) => { calls.fsync++; return originals.fsyncSync(...a); };
    fs.renameSync = (...a) => { calls.rename++; return originals.renameSync(...a); };
    fs.linkSync = (...a) => { calls.link++; return originals.linkSync(...a); };
    Atomics.wait = (...a) => { calls.waits.push(a[3]); return originals.wait(...a); };
    childProcess.spawnSync = (...a) => { calls.spawn++; return originals.spawnSync(...a); };
    // state.cjs destruttura spawnSync al caricamento: serve una copia fresca dopo la sostituzione.
    delete require.cache[stateKey];
    const counted = require('../.claude/routing/state.cjs');
    const dir = boundDir();
    let seen = seenBound(dir);
    const per = [];
    for (let i = 0; i < 50; i++) {
      const before = { fsync: calls.fsync, rename: calls.rename, link: calls.link, waits: calls.waits.length };
      seen = counted.begin(dir, seen, 'ag', { id: 'c' + i, tool: 'Write', kind: 'edit' });
      per.push({ fsync: calls.fsync - before.fsync, rename: calls.rename - before.rename, link: calls.link - before.link, waits: calls.waits.length - before.waits });
    }
    const median = key => per.map(p => p[key]).sort((x, y) => x - y)[24];
    assert.deepEqual(per.map(p => p.fsync), Array(50).fill(1), 'un fsync per ogni begin');
    assert.equal(median('rename'), 1);
    assert.equal(median('link'), 1);
    assert.equal(median('waits'), 0);
    assert.equal(calls.spawn, 0);
    assert.equal(Object.keys(active(dir).inFlight).length, 50);
    // Contesa deterministica: il lock è di un altro processo vivo, quindi begin attende e poi rinuncia con FV_BUSY.
    const contested = boundDir();
    busy(contested);
    const lockBefore = get(contested, 'active.lock');
    const waitsBefore = calls.waits.length;
    assert.throws(() => counted.begin(contested, seenBound(contested), 'ag', { id: 'x', tool: 'Write', kind: 'edit' }), { code: 'FV_BUSY' });
    const waited = calls.waits.slice(waitsBefore);
    assert.ok(waited.length >= 1, 'almeno un\'attesa');
    for (const ms of waited) assert.ok(ms >= 10 && ms <= 40, 'attesa di ' + ms + ' ms fuori da 10-40');
    assert.equal(get(contested, 'active.lock'), lockBefore);
  } finally {
    fs.fsyncSync = originals.fsyncSync;
    fs.renameSync = originals.renameSync;
    fs.linkSync = originals.linkSync;
    Atomics.wait = originals.wait;
    childProcess.spawnSync = originals.spawnSync;
    if (cached) require.cache[stateKey] = cached; else delete require.cache[stateKey];
  }
});

test('uno strumento negato dai controlli non registra nulla', t => {
  // Fixture della macchina di stato legacy: confine host simulato.
  require('./helpers/protected-host.cjs').protectedHost(t);
  const { root, dir } = setup(t);
  const before = snapshot(dir);
  assert.throws(() => delivery.enforceWorker(root, ev(root, { tool_input: { file_path: 'fuori.txt' } })), { message: /File fuori dal perimetro scrivibile/ });
  assert.throws(() => delivery.enforceWorker(root, ev(root, { tool_name: 'Bash', tool_input: { command: 'ls' } })), { message: 'Il worker può eseguire solo il comando di test mirato del brief. La suite completa spetta all’orchestratore.' });
  assert.deepEqual(snapshot(dir), before);
});

test('Read non registra', t => {
  // Fixture della macchina di stato legacy: confine host simulato.
  require('./helpers/protected-host.cjs').protectedHost(t);
  const { root, dir } = setup(t);
  const before = snapshot(dir);
  delivery.enforceWorker(root, ev(root, { tool_name: 'Read', tool_input: { file_path: 'a.txt' } }));
  assert.deepEqual(snapshot(dir), before);
});

test('modalità off non registra', t => {
  // Solo test legacy della macchina di stato: confine host simulato.
  const home = require('./helpers/protected-host.cjs').protectedHost(t);
  legacyMode(home, 'off');
  const { root, dir } = setup(t, { CARONTE_FORMAL_POLICY: policy(t, 'off') });
  delivery.enforceWorker(root, ev(root));
  assert.equal(active(dir).inFlight, undefined);
});

test('FV_LIMIT su worker legato: consentito in observe, negato in enforce', t => {
  // Solo test legacy della macchina di stato: confine host simulato.
  const home = require('./helpers/protected-host.cjs').protectedHost(t);
  legacyMode(home, 'observe');
  const { root, dir } = setup(t);
  delivery.enforceWorker(root, ev(root, { tool_use_id: 'p0' }));
  let seen = active(dir);
  for (let i = 1; i < 64; i++) seen = state.begin(dir, seen, 'ag', { id: 'p' + i, tool: 'Write', kind: 'edit' });
  const before = snapshot(dir);
  delivery.enforceWorker(root, ev(root, { tool_use_id: 'extra' }));
  assert.deepEqual(snapshot(dir), before);
  legacyMode(home, 'enforce');
  assert.throws(() => delivery.enforceWorker(root, ev(root, { tool_use_id: 'extra' })), { code: 'FV_LIMIT' });
  assert.deepEqual(snapshot(dir), before);
});

test('FV_BUSY su worker legato: consentito in observe, negato in enforce', t => {
  // Solo test legacy della macchina di stato: confine host simulato.
  const home = require('./helpers/protected-host.cjs').protectedHost(t);
  legacyMode(home, 'observe');
  const { root, dir } = setup(t);
  delivery.enforceWorker(root, ev(root, { tool_use_id: 'p0' }));
  busy(dir);
  const before = snapshot(dir);
  delivery.enforceWorker(root, ev(root, { tool_use_id: 'p1' }));
  assert.deepEqual(snapshot(dir), before);
  legacyMode(home, 'enforce');
  assert.throws(() => delivery.enforceWorker(root, ev(root, { tool_use_id: 'p2' })), { code: 'FV_BUSY' });
  assert.deepEqual(snapshot(dir), before);
});

test('un worker non ancora legato con lock occupato è sempre negato', t => {
  // Fixture della macchina di stato legacy: confine host simulato.
  require('./helpers/protected-host.cjs').protectedHost(t);
  const { root, dir } = setup(t);
  busy(dir);
  assert.throws(() => delivery.enforceWorker(root, ev(root)), { code: 'FV_BUSY' });
  assert.equal(active(dir).agent, undefined);
  assert.equal(active(dir).phase, 'OPEN');
});

test('F02 T20: riavvio con delega legata e journal troncato, nessun nuovo legame', t => {
  // Fixture della macchina di stato legacy: confine host simulato.
  require('./helpers/protected-host.cjs').protectedHost(t);
  const { root, dir } = setup(t);
  delivery.enforceWorker(root, ev(root, { tool_use_id: 'tu1' }));
  const bindsBefore = journal(dir).filter(r => r.kind === 'bind');
  assert.equal(bindsBefore.length >= 1, true);
  fs.appendFileSync(path.join(dir, 'journal.jsonl'), '{"ts":"t","kind":"bind","id":"' + active(dir).id + '","requ');
  const generation = active(dir).generation;
  delivery.enforceWorker(root, ev(root, { tool_use_id: 'tu2' }));
  const grant = active(dir);
  assert.equal(grant.agent, 'ag');
  assert.equal(grant.generation, generation);
  assert.deepEqual(ids(dir), ['tu1', 'tu2']);
  assert.throws(() => delivery.enforceWorker(root, ev(root, { agent_id: 'nuovo', tool_use_id: 'tu3' })), { message: 'Il piano è assegnato a un altro worker.' });
  assert.equal(active(dir).agent, 'ag');
  assert.deepEqual(ids(dir), ['tu1', 'tu2']);
});

test('F02 T20: il vecchio worker resta negato dopo la chiusura', t => {
  // Solo test legacy della macchina di stato: confine host simulato.
  const home = require('./helpers/protected-host.cjs').protectedHost(t);
  legacyMode(home, 'observe');
  const { root, id, dir } = setup(t);
  delivery.enforceWorker(root, ev(root));
  delivery.review(root, id);
  assert.throws(() => delivery.enforceWorker(root, ev(root, { tool_use_id: 'tardivo' })), /Nessun piano scrivibile attivo/);
  assert.equal(delivery.completeOperation(root, ev(root)), false);
  const registry = JSON.parse(get(dir, 'grant-registry.json'));
  assert.equal(typeof registry.retired.ag, 'string');
  assert.equal(state.readGrant(dir), null);
});
