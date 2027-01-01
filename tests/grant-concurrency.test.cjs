'use strict';
// T03-T06 (F01, F02): concorrenza e arresti sullo stato della delega, con processi figli reali.
// Ogni figlio si ferma su una barriera a file (ready-<nome>, poi go-<nome>) prima della chiamata sotto prova.
// Compatibile Windows: process.execPath, nessun segnale POSIX, attese con scadenza e messaggio chiaro.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync, fork } = require('node:child_process');
const { createHash, randomUUID } = require('node:crypto');
const { SRC, gitRepo, tempDir, interleaveRead, cleanEnv } = require('./helpers/formal-lab.cjs');

const ROUTING = path.join(SRC, '.claude', 'routing');
const delivery = require(path.join(ROUTING, 'delivery.cjs'));
const state = require(path.join(ROUTING, 'state.cjs'));
const { canonicalize } = require(path.join(ROUTING, 'formal', 'config.cjs'));
const { protectedHost } = require('./helpers/protected-host.cjs');
const protectedPreload = path.join(__dirname, 'helpers', 'protected-host-preload.cjs');

const PROFILE = 'implementazione-haiku';
const SESSION = 'sess';
const WAIT_MS = 15000;
const CRASH_EXIT = 77;

// ------------------------------------------------------------------ figlio monouso
// argv: SRC root barrier nome operazione payload arresto. Arresto: none | first | before | after
// (first: al primo rename; before: prima del rename di active.json; after: subito dopo il rename di active.json).
const CHILD = `
const fs = require('node:fs'), path = require('node:path');
const [src, root, barrier, name, op, payload, crash] = process.argv.slice(1);
const out = value => fs.writeSync(1, JSON.stringify(value) + '\\n');
const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const routing = path.join(src, '.claude', 'routing');
const delivery = require(path.join(routing, 'delivery.cjs'));
const data = JSON.parse(payload);
if (crash !== 'none') {
  const real = fs.renameSync;
  fs.renameSync = function (from, to) {
    if (crash !== 'first' && path.basename(String(to)) !== 'active.json') return real.apply(fs, arguments);
    if (crash === 'after') real.apply(fs, arguments);
    process.exit(${CRASH_EXIT});
  };
}
fs.writeFileSync(path.join(barrier, 'ready-' + name), '');
const start = Date.now();
while (!fs.existsSync(path.join(barrier, 'go-' + name))) {
  if (Date.now() - start > ${WAIT_MS}) { out({ ok: false, timeout: true }); process.exit(3); }
  sleep(1);
}
// FV_BUSY vuol dire «riprova»: con Git lento il lock resta occupato oltre il secondo di attesa. Chi perde deve arrivare al suo esito vero.
function patient(action) {
  for (let left = 7; ; left--) {
    try { return action(); } catch (error) { if (error.code !== 'FV_BUSY' || left === 0) throw error; sleep(10); }
  }
}
try {
  if (op === 'enforce') delivery.enforceWorker(root, data);
  else if (op === 'authorize') patient(() => delivery.authorize(root, data.id, data.event));
  else throw Error('operazione ignota ' + op);
  out({ ok: true });
} catch (error) {
  out({ ok: false, code: error.code, message: error.message });
}
`;

const sleepMs = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(condition, label, ms = WAIT_MS) {
  const limit = Date.now() + ms;
  while (!condition()) {
    if (Date.now() > limit) throw new Error('Scadenza (' + ms + ' ms) in attesa di: ' + label);
    await sleepMs(5);
  }
}

function launch(barrier, name, root, op, payload, crash = 'none') {
  const child = spawn(process.execPath, ['-r', protectedPreload, '-e', CHILD, SRC, root, barrier, name, op, JSON.stringify(payload), crash],
    { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env: { ...process.env, CARONTE_TEST_PROTECTED_HOME: os.userInfo().homedir } });
  const info = { name, out: '', err: '', exited: false };
  child.stdout.on('data', chunk => { info.out += chunk; });
  child.stderr.on('data', chunk => { info.err += chunk; });
  info.done = new Promise(resolve => child.on('close', code => {
    info.exited = true;
    const lines = info.out.split('\n').filter(Boolean);
    resolve({ name, code, reply: lines.length ? JSON.parse(lines[lines.length - 1]) : null, err: info.err });
  }));
  info.kill = () => { if (!info.exited) child.kill(); };
  return info;
}

// Avvia i figli, attende che tutti siano pronti sulla barriera, poi li libera nell'ordine indicato.
async function runBarrier(t, barrier, specs, order = specs.map(spec => spec.name)) {
  const children = specs.map(spec => launch(barrier, spec.name, spec.root, spec.op, spec.payload, spec.crash));
  t.after(() => children.forEach(child => child.kill()));
  await until(() => children.every(child => fs.existsSync(path.join(barrier, 'ready-' + child.name)) || child.exited), 'figli pronti sulla barriera');
  for (const name of order) fs.writeFileSync(path.join(barrier, 'go-' + name), '');
  const results = await Promise.race([
    Promise.all(children.map(child => child.done)),
    sleepMs(WAIT_MS).then(() => { throw new Error('Scadenza (' + WAIT_MS + ' ms) in attesa della fine dei figli'); }),
  ]);
  return Object.fromEntries(results.map(result => [result.name, result]));
}
const barrierDir = t => tempDir(t);
const oks = results => Object.values(results).filter(result => result.reply?.ok);

// ------------------------------------------------------------------ fixture
const plan = (root, files = ['a.txt']) => delivery.plan(root, { profile: PROFILE, files, tests: [], noTestsReason: 'fixture' });
const authEvent = (toolUseId, prompt = 'p') => ({ session_id: SESSION, tool_use_id: toolUseId, tool_input: { subagent_type: PROFILE, prompt } });
const workerEvent = (root, agent, file = 'a.txt') => ({
  cwd: root, session_id: SESSION, agent_id: agent, agent_type: PROFILE,
  hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: file },
});
function stateDirOf(root) {
  const result = spawnSync('git', ['rev-parse', '--absolute-git-dir'], { cwd: root, encoding: 'utf8', env: cleanEnv(), windowsHide: true });
  assert.equal(result.status, 0, result.stderr);
  return path.join(fs.realpathSync.native(result.stdout.trim()), 'claude-routing-work');
}
const grantOf = root => state.readGrant(stateDirOf(root));
const journalOf = root => {
  const file = path.join(stateDirOf(root), 'journal.jsonl');
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)) : [];
};
const attempt = action => { try { action(); return { ok: true }; } catch (error) { return { ok: false, code: error.code, message: error.message }; } };
const permits = (root, agent) => attempt(() => delivery.enforceWorker(root, workerEvent(root, agent))).ok;
const authorizeP = (root, p, toolUseId = 'tu-1', prompt = 'p') => delivery.authorize(root, p.id, authEvent(toolUseId, prompt));
const isActiveRead = file => {
  const resolved = path.resolve(file);
  return path.basename(resolved) === 'active.json' && path.basename(path.dirname(resolved)) === 'claude-routing-work';
};

// ------------------------------------------------------------------ T03
for (const [label, invert] of [['ordine normale', false], ['ordine invertito', true]]) {
  test('F01 T03: due processi, stesso profilo, un solo permesso (' + label + ')', async t => {
    protectedHost(t);
    const root = gitRepo(t), barrier = barrierDir(t);
    authorizeP(root, plan(root));
    const results = await runBarrier(t, barrier, [
      { name: 'A', root, op: 'enforce', payload: workerEvent(root, 'A') },
      { name: 'B', root, op: 'enforce', payload: workerEvent(root, 'B') },
    ], invert ? ['B', 'A'] : ['A', 'B']);
    for (const result of Object.values(results)) assert.equal(result.code, 0, result.err);
    const winners = Object.keys(results).filter(name => results[name].reply.ok);
    assert.equal(winners.length, 1, 'permessi concessi: ' + winners.join(','));
    assert.equal(grantOf(root).agent, winners[0]);
    assert.equal(grantOf(root).phase, 'BOUND');
    assert.equal(permits(root, winners[0]), true, 'il vincitore resta ammesso');
    assert.equal(permits(root, winners[0] === 'A' ? 'B' : 'A'), false, 'lo sconfitto resta negato');
  });
}

test('F01 T03: arresto tra intent e scrittura, poi un solo permesso', async t => {
  protectedHost(t);
  const root = gitRepo(t), barrier = barrierDir(t);
  authorizeP(root, plan(root));
  const before = grantOf(root);
  const results = await runBarrier(t, barrier, [{ name: 'A', root, op: 'enforce', payload: workerEvent(root, 'A'), crash: 'first' }]);
  assert.equal(results.A.code, CRASH_EXIT, 'il figlio doveva fermarsi al rename: ' + results.A.err);
  const intents = journalOf(root);
  assert.equal(intents[intents.length - 1].outcome, 'intent', 'il giornale resta con un intent senza esito');
  assert.deepEqual(grantOf(root), before, 'active.json non e cambiato');
  const granted = ['A', 'B'].filter(agent => permits(root, agent));
  assert.equal(granted.length, 1, 'permessi concessi dopo l arresto: ' + granted.join(','));
  assert.equal(grantOf(root).agent, granted[0]);
  assert.ok(journalOf(root).some(record => record.kind === 'recover' && record.outcome === 'aborted'), 'intent chiuso come aborted');
});

// ------------------------------------------------------------------ T04
test('F01 T04: due piani nello stesso worktree, una sola delega', async t => {
  protectedHost(t);
  const root = gitRepo(t), barrier = barrierDir(t);
  const p = plan(root), q = plan(root);
  const results = await runBarrier(t, barrier, [
    { name: 'P', root, op: 'authorize', payload: { id: p.id, event: authEvent('tu-p') } },
    { name: 'Q', root, op: 'authorize', payload: { id: q.id, event: authEvent('tu-q') } },
  ]);
  for (const result of Object.values(results)) assert.equal(result.code, 0, result.err);
  assert.equal(oks(results).length, 1, 'deleghe aperte: ' + JSON.stringify(Object.values(results).map(result => result.reply)));
  const winner = results.P.reply.ok ? p : q;
  const loser = results.P.reply.ok ? results.Q : results.P;
  assert.match(loser.reply.message, /Chiudi la delega/);
  assert.equal(grantOf(root).id, winner.id);
});

test('F01 T04: worktree distinti hanno deleghe indipendenti', async t => {
  protectedHost(t);
  const root = gitRepo(t), barrier = barrierDir(t);
  const parent = tempDir(t), second = path.join(parent, 'wt2');
  const added = spawnSync('git', ['worktree', 'add', '-q', '-b', 'wt2', second], { cwd: root, encoding: 'utf8', env: cleanEnv(), windowsHide: true });
  assert.equal(added.status, 0, added.stderr);
  const other = fs.realpathSync.native(second);
  assert.notEqual(stateDirOf(root), stateDirOf(other), 'ogni worktree ha il proprio stato');
  const p = plan(root), q = plan(other);
  const results = await runBarrier(t, barrier, [
    { name: 'P', root, op: 'authorize', payload: { id: p.id, event: authEvent('tu-p') } },
    { name: 'Q', root: other, op: 'authorize', payload: { id: q.id, event: authEvent('tu-q') } },
  ]);
  for (const result of Object.values(results)) { assert.equal(result.code, 0, result.err); assert.equal(result.reply.ok, true, result.reply.message); }
  assert.equal(grantOf(root).id, p.id);
  assert.equal(grantOf(other).id, q.id);
  assert.equal(grantOf(root).generation, '1');
  assert.equal(grantOf(other).generation, '1');
});

// ------------------------------------------------------------------ T05
function lateEvent(t, close) {
  const root = gitRepo(t), dir = stateDirOf(root);
  const p = plan(root);
  authorizeP(root, p, 'tu-p');
  assert.equal(permits(root, 'OLD'), true, 'precondizione: OLD ammesso sulla prima delega');
  assert.equal(grantOf(root).agent, 'OLD');
  close(root, dir, p);
  assert.equal(grantOf(root), null, 'precondizione: delega chiusa');
  const q = plan(root);
  authorizeP(root, q, 'tu-q');
  const late = attempt(() => delivery.enforceWorker(root, workerEvent(root, 'OLD')));
  assert.equal(late.ok, false, 'il vecchio worker e ammesso sulla nuova delega');
  assert.equal(late.code, 'FV_RETIRED');
  assert.equal(grantOf(root).id, q.id);
  assert.equal(grantOf(root).agent, undefined, 'la nuova delega non e legata al vecchio worker');
  assert.equal(permits(root, 'NEW'), true, 'il worker legittimo e negato');
  assert.equal(grantOf(root).agent, 'NEW');
}
test('F02 T05: evento tardivo dopo la review', t => { protectedHost(t); return lateEvent(t, (root, dir, p) => delivery.review(root, p.id)); });
// Un piano isolato richiede la modalita di isolamento: qui si chiude con state.release, lo stesso passo che discard esegue.
test('F02 T05: evento tardivo dopo discard', t => { protectedHost(t); return lateEvent(t, (root, dir, p) => state.release(dir, p.id)); });

test('F02 T05: review e nuova delega tra controllo e legame', t => {
  protectedHost(t);
  const root = gitRepo(t);
  const p = plan(root);
  authorizeP(root, p, 'tu-p');
  let q;
  const { result } = interleaveRead(isActiveRead, () => {
    delivery.review(root, p.id);
    q = plan(root);
    authorizeP(root, q, 'tu-q');
  }, () => attempt(() => delivery.enforceWorker(root, workerEvent(root, 'OLD'))));
  assert.ok(q, 'precondizione: nuova delega creata nella finestra');
  assert.equal(result.ok, false, 'il permesso e stato dato sulla delega chiusa');
  assert.equal(result.code, 'FV_STALE');
  assert.equal(grantOf(root).id, q.id, 'active.json punta alla delega chiusa');
  assert.equal(grantOf(root).agent, undefined);
  assert.equal(permits(root, 'NEW'), true);
});

// ------------------------------------------------------------------ T06
const AUTH_CRASH = [['prima', 'before'], ['dopo', 'after']];
test('F02 T06: arresto prima e dopo la scrittura', async t => {
  protectedHost(t);
  for (const [label, crash] of AUTH_CRASH) {
    const root = gitRepo(t), barrier = barrierDir(t);
    const p = plan(root);
    const results = await runBarrier(t, barrier, [{ name: 'A', root, op: 'authorize', payload: { id: p.id, event: authEvent('tu-1') }, crash }]);
    assert.equal(results.A.code, CRASH_EXIT, label + ': ' + results.A.err);
    const stopped = journalOf(root);
    assert.equal(stopped[stopped.length - 1].outcome, 'intent', label + ': intent senza esito');
    assert.equal(grantOf(root) === null, crash === 'before', label + ': active.json presente solo dopo la scrittura');
    authorizeP(root, p, 'tu-1');
    const grant = grantOf(root);
    assert.equal(grant.id, p.id, label);
    assert.equal(grant.phase, 'OPEN');
    assert.equal(grant.revision, 1);
    assert.equal(grant.generation, crash === 'before' ? '2' : '1', label + ': una generazione saltata ma mai riusata');
    assert.equal(journalOf(root).some(record => record.kind === 'recover' && record.outcome === (crash === 'before' ? 'aborted' : 'committed')), true, label);
    assert.equal(state.status(stateDirOf(root)).suspended, null, label);
  }
});

test('F02 T06: stessa richiesta ripetuta è idempotente', t => {
  protectedHost(t);
  const root = gitRepo(t), p = plan(root);
  authorizeP(root, p, 'tu-1');
  const first = grantOf(root);
  const writes = journalOf(root).length;
  authorizeP(root, p, 'tu-1');
  authorizeP(root, p, 'tu-1');
  assert.deepEqual(grantOf(root), first);
  assert.equal(journalOf(root).length, writes, 'nessuna nuova scrittura');
  assert.equal(state.readRegistry(stateDirOf(root)).lastGeneration, '1');
});

test('F02 T06: stesso id con contenuto diverso è un conflitto', t => {
  protectedHost(t);
  const root = gitRepo(t), p = plan(root);
  authorizeP(root, p, 'tu-1', 'prompt uno');
  const first = grantOf(root);
  const second = attempt(() => authorizeP(root, p, 'tu-1', 'prompt due'));
  assert.equal(second.ok, false);
  assert.equal(second.code, 'FV_CONFLICT');
  assert.match(second.message, /la stessa richiesta \(tu-1\) è arrivata con un contenuto diverso/);
  assert.deepEqual(grantOf(root), first);
});

test('F02 T06: seconda delega con lo stesso REVIEW_ID negata', t => {
  protectedHost(t);
  const root = gitRepo(t), p = plan(root);
  authorizeP(root, p, 'tu-1');
  const first = grantOf(root);
  const second = attempt(() => authorizeP(root, p, 'tu-2'));
  assert.equal(second.ok, false);
  assert.equal(second.code, 'FV_CONFLICT');
  assert.match(second.message, /un secondo permesso non è ammesso/);
  assert.deepEqual(grantOf(root), first);
});

test('F02 T06: revisione manomessa', t => {
  protectedHost(t);
  // a mano e non canonico: illeggibile, tutto negato, stato sospeso
  const root = gitRepo(t), p = plan(root), dir = stateDirOf(root);
  authorizeP(root, p, 'tu-1');
  const file = path.join(dir, 'active.json');
  fs.writeFileSync(file, JSON.stringify({ ...grantOf(root), revision: 9 }, null, 2));
  assert.equal(attempt(() => state.readGrant(dir)).code, 'FV_UNCERTAIN');
  assert.equal(attempt(() => delivery.enforceWorker(root, workerEvent(root, 'A'))).ok, false);
  const again = attempt(() => authorizeP(root, p, 'tu-1'));
  assert.equal(again.code, 'FV_UNCERTAIN');
  assert.notEqual(state.readRegistry(dir).suspended, null, 'stato sospeso');

  // canonico ma con revisione diversa da quella dell intent: sospeso, ogni transizione negata
  const other = gitRepo(t), q = plan(other), dir2 = stateDirOf(other);
  authorizeP(other, q, 'tu-1');
  const barrier = barrierDir(t);
  return runBarrier(t, barrier, [{ name: 'A', root: other, op: 'enforce', payload: workerEvent(other, 'A'), crash: 'before' }]).then(results => {
    assert.equal(results.A.code, CRASH_EXIT, results.A.err);
    fs.writeFileSync(path.join(dir2, 'active.json'), canonicalize({ ...grantOf(other), revision: 7 }));
    for (const agent of ['A', 'B']) {
      const denied = attempt(() => delivery.enforceWorker(other, workerEvent(other, agent)));
      assert.equal(denied.ok, false, 'worker ' + agent + ' ammesso con revisione manomessa');
      assert.equal(denied.code, 'FV_UNCERTAIN');
    }
    assert.equal(grantOf(other).revision, 7, 'nessuna scrittura sopra lo stato incerto');
    assert.equal(grantOf(other).agent, undefined);
    assert.notEqual(state.readRegistry(dir2).suspended, null, 'stato sospeso');
  });
});

// ------------------------------------------------------------------ stress
const STRESS = `
const fs = require('node:fs'), path = require('node:path');
const [src, dir, barrier, name] = process.argv.slice(2);
const state = require(path.join(src, '.claude', 'routing', 'state.cjs'));
const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
// Contatori attivi solo dentro l'azione (dopo gate): attese con i ms richiesti, fallimenti di fs, fsync, link riusciti, FV_BUSY assorbiti.
let on = false;
const c = { waits: 0, minMs: 1e9, maxMs: 0, failures: 0, fsync: 0, linkOk: 0, busy: 0 };
const realWait = Atomics.wait;
Atomics.wait = (a, i, v, ms) => {
  if (on) { c.waits++; c.minMs = Math.min(c.minMs, ms); c.maxMs = Math.max(c.maxMs, ms); }
  return realWait(a, i, v, ms);
};
for (const m of ['linkSync', 'renameSync', 'unlinkSync', 'rmSync', 'readFileSync', 'fsyncSync']) {
  const real = fs[m];
  fs[m] = (...a) => {
    try {
      const r = real(...a);
      if (on && m === 'linkSync') c.linkOk++;
      if (on && m === 'fsyncSync') c.fsync++;
      return r;
    } catch (e) {
      if (on && ['EEXIST', 'EPERM', 'EBUSY', 'EACCES'].includes(e.code)) c.failures++;
      throw e;
    }
  };
}
const reset = () => { Object.assign(c, { waits: 0, minMs: 1e9, maxMs: 0, failures: 0, fsync: 0, linkOk: 0, busy: 0 }); on = true; };
function gate(key) {
  fs.writeFileSync(path.join(barrier, 'ready-' + key + '-' + name), '');
  const start = Date.now();
  while (!fs.existsSync(path.join(barrier, 'go-' + key))) {
    if (Date.now() - start > ${WAIT_MS}) throw Error('barriera ' + key + ' non rilasciata');
    sleep(1);
  }
}
// FV_BUSY vuol dire «riprova»: su una macchina lenta il lock può restare occupato oltre il secondo di attesa. Chi perde deve comunque arrivare al suo esito vero.
function patient(action) {
  for (let left = 20; ; left--) {
    try { return action(); } catch (error) { if (error.code !== 'FV_BUSY' || left === 0) throw error; if (on) c.busy++; }
  }
}
function run(msg) {
  if (msg.step === 'authorize') {
    gate(msg.key); reset();
    patient(() => state.authorize(dir, { id: msg.id, session: 's', requestId: msg.requestId, requestDigest: msg.digest }, () => {}));
  } else if (msg.step === 'bind') {
    const seen = state.readGrant(dir);
    gate(msg.key); reset();
    return { agent: patient(() => state.bind(dir, seen, msg.agent)).agent };
  } else if (msg.step === 'count') {
    gate(msg.key); reset();
    const counter = path.join(dir, 'counter.txt');
    for (let i = 0; i < msg.n; i++) {
      state.withLock(path.join(dir, 'active.lock'), () => fs.writeFileSync(counter, String(Number(fs.readFileSync(counter, 'utf8')) + 1)), { timeoutMs: 10000 });
    }
  } else if (msg.step === 'exit') process.exit(0);
  return {};
}
process.on('message', msg => {
  let reply;
  try { reply = { ok: true, ...run(msg) }; } catch (error) { reply = { ok: false, code: error.code, message: error.message }; }
  on = false;
  reply.cost = { ...c };
  process.send(reply);
});
`;

test('F01 T03: 50 giri a due processi', async t => {
  const scripts = tempDir(t), dir = tempDir(t), barrier = tempDir(t);
  const script = path.join(scripts, 'stress-child.cjs');
  fs.writeFileSync(script, STRESS);
  const names = ['A', 'B'];
  const children = names.map(name => fork(script, [SRC, dir, barrier, name], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'], windowsHide: true }));
  t.after(() => children.forEach(child => { if (child.exitCode === null && child.signalCode === null) child.kill(); }));
  let seq = 0;
  // Si contano operazioni e attese richieste, non millisecondi: la durata dipende dal disco, i conteggi dipendono dal codice.
  // Costanti di fsync del vincitore, misurate sul working tree (codice di dba7286) con un contatore temporaneo nei figli: authorize 4, bind 4.
  const FSYNC_AUTHORIZE = 4, FSYNC_BIND = 4;
  const journalFile = path.join(dir, 'journal.jsonl');
  const journalSize = () => fs.existsSync(journalFile) ? fs.statSync(journalFile).size : 0;
  // Verifiche per passo e figlio: attese solo dopo un fallimento, ms richiesti tra 10 e 40, fsync dello sconfitto 0.
  function checkCost(tag, replies, winnerFsync) {
    replies.forEach((reply, index) => {
      const cost = reply.cost, who = tag + names[index] + ': ';
      assert.ok(cost, who + 'costi mancanti ' + JSON.stringify(reply));
      assert.ok(cost.waits <= cost.failures, who + 'attese ' + cost.waits + ' oltre i fallimenti ' + cost.failures);
      if (cost.waits > 0) { assert.ok(cost.minMs >= 10, who + 'attesa minima ' + cost.minMs + ' ms'); assert.ok(cost.maxMs <= 40, who + 'attesa massima ' + cost.maxMs + ' ms'); }
      assert.equal(cost.fsync, reply.ok ? winnerFsync : 0, who + 'fsync ' + JSON.stringify(cost));
    });
  }
  // Un passo con barriera: ogni figlio segnala ready-<passo>-<nome>, poi il padre rilascia entrambi insieme.
  async function step(msgFor) {
    const key = 'k' + (seq++);
    const replies = children.map((child, index) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Scadenza in attesa della risposta del figlio ' + names[index] + ' al passo ' + key)), WAIT_MS * 2);
      child.once('message', message => { clearTimeout(timer); resolve(message); });
      child.once('exit', code => { clearTimeout(timer); reject(new Error('Figlio ' + names[index] + ' terminato (' + code + ') al passo ' + key)); });
      child.send({ ...msgFor(names[index], index), key });
    }));
    await until(() => names.every(name => fs.existsSync(path.join(barrier, 'ready-' + key + '-' + name))), 'figli pronti al passo ' + key);
    fs.writeFileSync(path.join(barrier, 'go-' + key), '');
    return Promise.all(replies);
  }
  let lastSize = 0;
  for (let round = 0; round < 50; round++) {
    const id = randomUUID();
    const tag = 'giro ' + round + ': ';
    const opened = await step((name, index) => ({ step: 'authorize', id, requestId: 'req-' + round + name, digest: createHash('sha256').update(id + name).digest('hex'), index }));
    assert.equal(opened.filter(reply => reply.ok).length, 1, tag + 'deleghe aperte ' + JSON.stringify(opened));
    assert.equal(opened.find(reply => !reply.ok).code, 'FV_CONFLICT', tag + 'lo sconfitto riceve un conflitto');
    checkCost(tag + 'authorize ', opened, FSYNC_AUTHORIZE);
    assert.equal(state.readGrant(dir).id, id);
    const bound = await step(name => ({ step: 'bind', agent: name + '-' + round }));
    assert.equal(bound.filter(reply => reply.ok).length, 1, tag + 'permessi concessi ' + JSON.stringify(bound));
    checkCost(tag + 'bind ', bound, FSYNC_BIND);
    const winner = bound.find(reply => reply.ok).agent;
    assert.equal(state.readGrant(dir).agent, winner, tag + 'agente registrato');
    assert.equal(state.release(dir, id)?.id, id);
    assert.equal(state.readGrant(dir), null);
    // Compattazione del journal esclusa: il file cresce a ogni giro e resta sotto JOURNAL_LIMIT.
    const size = journalSize();
    assert.ok(size > lastSize && size < state.JOURNAL_LIMIT, tag + 'journal ' + lastSize + ' -> ' + size + ': compattazione inattesa');
    lastSize = size;
  }
  assert.equal(state.readRegistry(dir).lastGeneration, '50', '50 deleghe: il bind non consuma una generazione');
  fs.writeFileSync(path.join(dir, 'counter.txt'), '0');
  const counted = await step(() => ({ step: 'count', n: 300 }));
  assert.deepEqual(counted.map(reply => reply.ok), [true, true], JSON.stringify(counted));
  counted.forEach((reply, index) => {
    assert.equal(reply.cost.linkOk, 300, 'link riusciti del figlio ' + names[index]);
    assert.equal(reply.cost.fsync, 0, 'fsync del figlio ' + names[index]);
  });
  checkCost('count ', counted, 0);
  assert.equal(Number(fs.readFileSync(path.join(dir, 'counter.txt'), 'utf8')), 600, 'incrementi persi sotto lock');
  children.forEach(child => child.send({ step: 'exit' }));
});
