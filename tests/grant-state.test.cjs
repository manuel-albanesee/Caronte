'use strict';
// Test unitari di .claude/routing/state.cjs: lock, scrittura atomica, delega, journal e recupero.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const state = require('../.claude/routing/state.cjs');
const { canonicalize } = require('../.claude/routing/formal/config.cjs');

const STATE_FILE = path.join(__dirname, '..', '.claude', 'routing', 'state.cjs');
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const sha = value => createHash('sha256').update(value).digest('hex');
const DEAD = 2147483646; // pid mai assegnabile: oltre pid_max di Linux (4194304), non multiplo di 4 su Windows. Il pid di un processo finito può essere riassegnato subito.
const HOST = (() => { try { return os.hostname() + '|' + fs.readlinkSync('/proc/self/ns/pid'); } catch { return os.hostname(); } })();
const startOf = pid => {
  try { const s = fs.readFileSync('/proc/' + pid + '/stat', 'utf8'); return s.slice(s.lastIndexOf(')') + 2).split(' ')[19]; } catch { return null; }
};
const START = startOf(process.pid);
const LINUX = process.platform === 'linux';
const USAGE = 'Uso: node .claude/routing/state.cjs status | resume --confirm <generazione>';

const dirs = [];
test.after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const tmp = () => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gs-'))); dirs.push(d); return d; };
const fresh = () => path.join(tmp(), 'claude-routing-work');
const put = (dir, name, content) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, name), typeof content === 'string' ? content : canonicalize(content)); };
const get = (dir, name) => fs.readFileSync(path.join(dir, name), 'utf8');
const has = (dir, name) => fs.existsSync(path.join(dir, name));
const names = dir => fs.readdirSync(dir).sort();
const journal = dir => get(dir, 'journal.jsonl').split('\n').filter(Boolean).map(l => { const r = JSON.parse(l); assert.equal(typeof r.ts, 'string'); delete r.ts; return r; });
const req = (o = {}) => ({ id: A, session: 's1', requestId: 't1', requestDigest: sha('x'), ...o });
const v2 = (o = {}) => ({ schemaVersion: 2, id: A, session: 's1', generation: '1', revision: 1, phase: 'OPEN', requestId: 't1', requestDigest: sha('x'), ...o });
const bound = (o = {}) => v2({ phase: 'BOUND', agent: 'ag', revision: 2, ...o });
const registry = (o = {}) => ({ schemaVersion: 1, lastGeneration: '0', retired: {}, suspended: null, ...o });
const owner = (o = {}) => ({ pid: process.pid, host: HOST, startId: START, token: 'altro-token', acquiredAt: '2000-01-01T00:00:00.000Z', ...o });
const lockOf = dir => path.join(dir, 'active.lock');
const none = () => {};
function patched(obj, name, impl, fn) {
  const original = obj[name];
  obj[name] = impl;
  try { return fn(original); } finally { obj[name] = original; }
}
const err = (code, message) => ({ code, message: message + ' (' + code + ')' });
const UNCERTAIN = gen => err('FV_UNCERTAIN', 'Lo stato della delega è incerto dopo un arresto: controlla i file del piano, poi esegui node .claude/routing/state.cjs resume --confirm ' + gen + '.');

// ---- withLock ----
test('withLock: ritorna il valore, rilascia anche dopo eccezione', () => {
  const dir = fresh(), lock = lockOf(dir);
  assert.equal(state.withLock(lock, s => { assert.equal(typeof s, 'function'); s(); assert.equal(has(dir, 'active.lock'), true); return 42; }), 42);
  assert.deepEqual(names(dir), []);
  assert.throws(() => state.withLock(lock, () => { throw new RangeError('boom'); }), { name: 'RangeError', message: 'boom' });
  assert.deepEqual(names(dir), []);
  const content = JSON.parse(state.withLock(lock, () => get(dir, 'active.lock')));
  assert.deepEqual(Object.keys(content).sort(), ['acquiredAt', 'host', 'pid', 'startId', 'token']);
  assert.equal(content.pid, process.pid);
  assert.equal(content.host, HOST);
  assert.equal(content.startId, START);
});

test('withLock: lock vivo con data vecchia non rubato, FV_BUSY entro il limite', () => {
  const dir = fresh(); put(dir, 'active.lock', JSON.stringify(owner()));
  const t0 = Date.now();
  assert.throws(() => state.withLock(lockOf(dir), () => 'no', { timeoutMs: 60 }),
    err('FV_BUSY', 'Lo stato della delega è occupato da un altro processo: riprova.'));
  const elapsed = Date.now() - t0;
  assert.ok(elapsed >= 50 && elapsed < 1500, 'trascorsi ' + elapsed);
  assert.equal(JSON.parse(get(dir, 'active.lock')).token, 'altro-token');
  assert.deepEqual(names(dir), ['active.lock']);
  assert.equal(state.LOCK_WAIT_MS, 1000);
});

test('withLock: pid morto recuperato, nessun residuo', () => {
  const dir = fresh(); put(dir, 'active.lock', JSON.stringify(owner({ pid: DEAD, startId: '1' })));
  assert.equal(state.withLock(lockOf(dir), () => 'ok'), 'ok');
  assert.deepEqual(names(dir), []);
});

test('withLock: stesso pid con startId diverso recuperato (Linux)', { skip: !LINUX }, () => {
  const dir = fresh(); put(dir, 'active.lock', JSON.stringify(owner({ startId: START + '0' })));
  assert.equal(state.withLock(lockOf(dir), () => 'ok'), 'ok');
  assert.deepEqual(names(dir), []);
});

test('withLock: startId assente o uguale vale come vivo', () => {
  const dir = fresh();
  for (const startId of [null, undefined, START]) {
    put(dir, 'active.lock', JSON.stringify(owner({ startId })));
    assert.throws(() => state.withLock(lockOf(dir), none, { timeoutMs: 20 }), { code: 'FV_BUSY' });
  }
});

test('withLock: altro host con pid inesistente non rubato', () => {
  const dir = fresh(); put(dir, 'active.lock', JSON.stringify(owner({ pid: DEAD, host: 'altro-host|x' })));
  assert.throws(() => state.withLock(lockOf(dir), none, { timeoutMs: 20 }), { code: 'FV_BUSY' });
  assert.equal(JSON.parse(get(dir, 'active.lock')).token, 'altro-token');
});

test('withLock: EPERM e altri errori di process.kill valgono come vivo, ESRCH come morto', () => {
  const dir = fresh();
  for (const code of ['EPERM', 'EINVAL']) {
    put(dir, 'active.lock', JSON.stringify(owner({ pid: DEAD, startId: null })));
    patched(process, 'kill', () => { throw Object.assign(new Error(code), { code }); },
      () => assert.throws(() => state.withLock(lockOf(dir), none, { timeoutMs: 20 }), { code: 'FV_BUSY' }));
    assert.equal(has(dir, 'active.lock'), true);
  }
  let args;
  patched(process, 'kill', (...a) => { args = a; throw Object.assign(new Error('x'), { code: 'ESRCH' }); },
    () => assert.equal(state.withLock(lockOf(dir), () => 'ok'), 'ok'));
  assert.deepEqual(args, [DEAD, 0]);
  assert.deepEqual(names(dir), []);
});

test('withLock: proprietario illeggibile o non valido non rubato', () => {
  const dir = fresh();
  const raws = ['garbage', '', 'null', '[]', JSON.stringify(owner({ pid: 'x' })), JSON.stringify(owner({ pid: 0 })),
    JSON.stringify(owner({ pid: -5 })), JSON.stringify(owner({ pid: 1.5 })), JSON.stringify({ ...owner(), host: undefined })];
  for (const raw of raws) {
    put(dir, 'active.lock', raw);
    assert.throws(() => state.withLock(lockOf(dir), none, { timeoutMs: 20 }), { code: 'FV_BUSY' }, raw);
    assert.equal(get(dir, 'active.lock'), raw);
  }
  assert.deepEqual(names(dir), ['active.lock']);
});

test('withLock: .break orfano dà FV_BUSY col file nel messaggio', () => {
  const dir = fresh(), lock = lockOf(dir);
  put(dir, 'active.lock', JSON.stringify(owner({ pid: DEAD, startId: '1' })));
  put(dir, 'active.lock.break', 'x');
  assert.throws(() => state.withLock(lock, none, { timeoutMs: 30 }), err('FV_BUSY',
    'Lo stato della delega è occupato da un altro processo: riprova. Se nessuna sessione è attiva elimina ' + lock + '.break.'));
  assert.deepEqual(names(dir), ['active.lock', 'active.lock.break']);
});

test('withLock: recupero lascia il lock nuovo se è cambiato prima della rilettura', () => {
  const dir = fresh(), lock = lockOf(dir);
  put(dir, 'active.lock', JSON.stringify(owner({ pid: DEAD, token: 'morto', startId: '1' })));
  const fresher = owner({ token: 'nuovo' });
  patched(fs, 'linkSync', (from, to) => {
    if (to === lock + '.break') fs.writeFileSync(lock, JSON.stringify(fresher));
    return fs.linkSync.original(from, to);
  }, original => {
    fs.linkSync.original = original;
    assert.throws(() => state.withLock(lock, none, { timeoutMs: 30 }), { code: 'FV_BUSY' });
  });
  assert.equal(get(dir, 'active.lock'), JSON.stringify(fresher));
  assert.deepEqual(names(dir), ['active.lock']);
});

test('withLock: link non supportato dà FV_LOCK_UNSUPPORTED senza residui', () => {
  const dir = fresh();
  patched(fs, 'linkSync', () => { throw Object.assign(new Error('x'), { code: 'ENOTSUP' }); }, () =>
    assert.throws(() => state.withLock(lockOf(dir), none), err('FV_LOCK_UNSUPPORTED', 'Il file system non permette il lock della delega: ENOTSUP.')));
  assert.deepEqual(names(dir), []);
});

test('withLock: errore passeggero di link ritentato; se permanente FV_LOCK_UNSUPPORTED allo scadere', () => {
  const dir = fresh(); let calls = 0;
  patched(fs, 'linkSync', (from, to) => {
    if (++calls <= 2) throw Object.assign(new Error('x'), { code: 'EACCES' });
    return fs.linkSync.original(from, to);
  }, original => {
    fs.linkSync.original = original;
    assert.equal(state.withLock(lockOf(dir), () => 'ok'), 'ok');
  });
  assert.equal(calls, 3);
  patched(fs, 'linkSync', () => { throw Object.assign(new Error('x'), { code: 'EBUSY' }); }, () =>
    assert.throws(() => state.withLock(lockOf(dir), none, { timeoutMs: 40 }), err('FV_LOCK_UNSUPPORTED', 'Il file system non permette il lock della delega: EBUSY.')));
  assert.deepEqual(names(dir), []);
});

test('withLock: errori di lettura non ENOENT si propagano, EACCES è ritentato 8 volte', () => {
  const dir = fresh(); put(dir, 'active.lock', JSON.stringify(owner()));
  let calls = 0;
  patched(fs, 'readFileSync', (f, ...r) => {
    if (String(f) === lockOf(dir)) { calls++; throw Object.assign(new Error('x'), { code: 'EIO' }); }
    return fs.readFileSync.original(f, ...r);
  }, original => {
    fs.readFileSync.original = original;
    assert.throws(() => state.withLock(lockOf(dir), none), { code: 'EIO' });
  });
  assert.equal(calls, 1);
  calls = 0;
  patched(fs, 'readFileSync', (f, ...r) => {
    if (String(f) === lockOf(dir)) { calls++; throw Object.assign(new Error('x'), { code: 'EACCES' }); }
    return fs.readFileSync.original(f, ...r);
  }, original => {
    fs.readFileSync.original = original;
    assert.throws(() => state.withLock(lockOf(dir), none), { code: 'EACCES' });
  });
  assert.equal(calls, 8);
  assert.deepEqual(names(dir), ['active.lock']);
});

test('withLock: lock sostituito durante la scrittura dà FV_UNCERTAIN e non cancella il lock altrui', () => {
  const dir = fresh(), lock = lockOf(dir), other = JSON.stringify(owner({ token: 'altro' }));
  assert.throws(() => state.withLock(lock, stillMine => {
    fs.rmSync(lock); fs.writeFileSync(lock, other); stillMine();
  }), Object.assign(err('FV_UNCERTAIN', 'Il lock della delega è cambiato durante la scrittura.'), { name: 'Error' }));
  assert.equal(get(dir, 'active.lock'), other);
  assert.deepEqual(names(dir), ['active.lock']);
  // Anche se il lock sparisce: stillMine fallisce e non si crea nulla.
  fs.rmSync(lock);
  assert.throws(() => state.withLock(lock, stillMine => { fs.rmSync(lock); stillMine(); }), { code: 'FV_UNCERTAIN' });
  assert.deepEqual(names(dir), []);
});

test('transition: lock perso prima del rename non scrive active.json né cancella il lock altrui', () => {
  const dir = fresh(), other = JSON.stringify(owner({ token: 'altro' }));
  assert.throws(() => state.authorize(dir, req(), () => { fs.rmSync(lockOf(dir)); fs.writeFileSync(lockOf(dir), other); }),
    { code: 'FV_UNCERTAIN', message: 'Il lock della delega è cambiato durante la scrittura. (FV_UNCERTAIN)' });
  assert.deepEqual(names(dir), ['active.lock', 'journal.jsonl']);
  assert.equal(get(dir, 'active.lock'), other);
  assert.deepEqual(journal(dir), [{ kind: 'authorize', id: A, requestId: 't1', before: 'none', after: '1:1', outcome: 'intent' }]);
});

// ---- Scrittura atomica ----
for (const code of ['EPERM', 'EBUSY', 'EACCES']) {
  test('scrittura: rename con ' + code + ' passeggero ritentato', () => {
    const dir = fresh(); let calls = 0;
    const result = patched(fs, 'renameSync', (a, b) => {
      if (++calls <= 3) throw Object.assign(new Error('x'), { code });
      return fs.renameSync.original(a, b);
    }, original => { fs.renameSync.original = original; return state.authorize(dir, req(), none); });
    assert.equal(calls, 5);
    assert.deepEqual(result, v2());
    assert.equal(get(dir, 'active.json'), canonicalize(v2()));
    assert.deepEqual(names(dir), ['active.json', 'grant-registry.json', 'journal.jsonl']);
  });
}

test('scrittura: rename permanente fallisce dopo 8 tentativi, senza residui', () => {
  const dir = fresh(); let calls = 0;
  patched(fs, 'renameSync', () => { calls++; throw Object.assign(new Error('occupato'), { code: 'EBUSY' }); }, () =>
    assert.throws(() => state.authorize(dir, req(), none), { code: 'EBUSY', message: 'occupato' }));
  assert.equal(calls, 8);
  assert.deepEqual(names(dir), ['journal.jsonl']);
  assert.deepEqual(journal(dir).map(r => r.outcome), ['intent']);
  // Il prossimo lock vede l'intent con stato invariato: aborted, e la richiesta riesce.
  assert.deepEqual(state.authorize(dir, req(), none), v2());
  assert.deepEqual(journal(dir).map(r => r.kind + ':' + r.outcome), ['authorize:intent', 'recover:aborted', 'authorize:intent', 'authorize:committed']);
});

test('scrittura: ENOSPC non ritentato', () => {
  const dir = fresh(); let calls = 0;
  patched(fs, 'renameSync', () => { calls++; throw Object.assign(new Error('pieno'), { code: 'ENOSPC' }); }, () =>
    assert.throws(() => state.authorize(dir, req(), none), { code: 'ENOSPC', message: 'pieno' }));
  assert.equal(calls, 1);
  assert.deepEqual(names(dir), ['journal.jsonl']);
});

// ---- readGrant e registro ----
test('readGrant: assente', () => {
  assert.equal(state.readGrant(fresh()), null);
});

test('readGrant: v1 con e senza agent', () => {
  const dir = fresh();
  put(dir, 'active.json', '{"id":"x","session":"s"}');
  assert.deepEqual(state.readGrant(dir), { id: 'x', session: 's', generation: 'legacy', revision: 0 });
  put(dir, 'active.json', '{"id":"x","session":"s","agent":"a"}');
  assert.deepEqual(state.readGrant(dir), { id: 'x', session: 's', agent: 'a', generation: 'legacy', revision: 0 });
});

test('readGrant: v1 con campo in più o vuoto è FV_UNCERTAIN', () => {
  const dir = fresh();
  const bad = ['{"id":"x","session":"s","extra":1}', '{"id":"","session":"s"}', '{"id":"x","session":""}', '{"id":"x"}', '{"session":"s"}',
    '{"id":"x","session":"s","agent":""}', '{"id":1,"session":"s"}', '{"id":"x","session":"s","agent":3}'];
  for (const raw of bad) {
    put(dir, 'active.json', raw);
    assert.throws(() => state.readGrant(dir), err('FV_UNCERTAIN', 'active.json ha un formato non riconosciuto.'), raw);
  }
});

test('readGrant: v2 canonico, anche legato', () => {
  const dir = fresh();
  put(dir, 'active.json', v2());
  assert.deepEqual(state.readGrant(dir), v2());
  put(dir, 'active.json', bound());
  assert.deepEqual(state.readGrant(dir), bound());
});

test('readGrant: v2 non canonico, versione 3, campi non validi', () => {
  const dir = fresh();
  const format = err('FV_UNCERTAIN', 'active.json ha un formato non riconosciuto.');
  for (const raw of [JSON.stringify(v2(), null, 2), JSON.stringify(v2()), JSON.stringify(v2()) + '\n', canonicalize(v2({ schemaVersion: 3 })),
    canonicalize(v2({ phase: 'BOUND' })), canonicalize(v2({ extra: 1 })), canonicalize(v2({ id: 'non-uuid' }))]) {
    put(dir, 'active.json', raw);
    assert.throws(() => state.readGrant(dir), format, raw);
  }
});

test('readGrant: chiave ripetuta, JSON corrotto, array e null', () => {
  const dir = fresh();
  const unreadable = err('FV_UNCERTAIN', 'active.json non è leggibile.');
  const dup = canonicalize(v2()).replace('"generation":"1"', '"generation":"1","generation":"2"');
  for (const raw of [dup, '{"id":"x","id":"y","session":"s"}', '{', '', 'null', '5', '"s"']) {
    put(dir, 'active.json', raw);
    assert.throws(() => state.readGrant(dir), unreadable, raw);
  }
  for (const raw of ['[]', '[1]']) {
    put(dir, 'active.json', raw);
    assert.throws(() => state.readGrant(dir), err('FV_UNCERTAIN', 'active.json ha un formato non riconosciuto.'), raw);
  }
});

test('readRegistry: assente, valido, non valido', () => {
  const dir = fresh();
  assert.deepEqual(state.readRegistry(dir), registry());
  put(dir, 'grant-registry.json', registry({ lastGeneration: '7', retired: { a: '3' } }));
  assert.deepEqual(state.readRegistry(dir), registry({ lastGeneration: '7', retired: { a: '3' } }));
  for (const raw of ['{', '[]', 'null', '{"schemaVersion":2}', '{"schemaVersion":1,"schemaVersion":1}']) {
    put(dir, 'grant-registry.json', raw);
    assert.throws(() => state.readRegistry(dir), err('FV_UNCERTAIN', 'grant-registry.json non è leggibile.'), raw);
  }
});

// ---- authorize ----
test('authorize: primo permesso, oggetto esatto e file su disco', () => {
  const dir = fresh(); const seen = [];
  const result = state.authorize(dir, req(), g => seen.push(g));
  assert.deepEqual(seen, [null]);
  assert.deepEqual(result, v2());
  assert.equal(get(dir, 'active.json'), canonicalize(v2()));
  assert.equal(get(dir, 'grant-registry.json'), canonicalize(registry({ lastGeneration: '1' })));
  assert.deepEqual(journal(dir), [
    { kind: 'authorize', id: A, requestId: 't1', before: 'none', after: '1:1', outcome: 'intent' },
    { kind: 'authorize', id: A, requestId: 't1', before: 'none', after: '1:1', outcome: 'committed' }]);
  assert.deepEqual(names(dir), ['active.json', 'grant-registry.json', 'journal.jsonl']);
});

test('authorize: retry identico non scrive', () => {
  const dir = fresh(); state.authorize(dir, req(), none);
  const before = { j: get(dir, 'journal.jsonl'), a: get(dir, 'active.json'), r: get(dir, 'grant-registry.json') }; const seen = [];
  assert.deepEqual(state.authorize(dir, req(), g => seen.push(g)), v2());
  assert.deepEqual(seen, [v2()]);
  assert.deepEqual({ j: get(dir, 'journal.jsonl'), a: get(dir, 'active.json'), r: get(dir, 'grant-registry.json') }, before);
});

test('authorize: conflitti e rifiuti', () => {
  const dir = fresh(); state.authorize(dir, req(), none);
  const snapshot = get(dir, 'journal.jsonl');
  assert.throws(() => state.authorize(dir, req({ requestDigest: sha('y') }), none), err('FV_CONFLICT',
    'Conflitto: la stessa richiesta (t1) è arrivata con un contenuto diverso; prepara una nuova delega.'));
  assert.throws(() => state.authorize(dir, req({ requestId: 't2' }), none), err('FV_CONFLICT',
    'Esiste già una delega aperta per REVIEW_ID ' + A + ' non ancora presa da un worker: un secondo permesso non è ammesso. Chiudila con review ' + A + ' (o discard se è isolata) e prepara un nuovo piano.'));
  const closeFirst = { message: 'Chiudi la delega scrivibile precedente con review ' + A + '.' };
  assert.throws(() => state.authorize(dir, req({ id: B }), none), closeFirst);
  assert.throws(() => state.authorize(dir, req({ session: 's2' }), none), closeFirst);
  assert.equal(get(dir, 'journal.jsonl'), snapshot);
  assert.equal(get(dir, 'active.json'), canonicalize(v2()));
});

test('authorize: delega legata, nuova richiesta rifiutata', () => {
  const dir = fresh(); put(dir, 'active.json', bound()); put(dir, 'grant-registry.json', registry({ lastGeneration: '1' }));
  assert.throws(() => state.authorize(dir, req(), none), { message: 'Chiudi la delega scrivibile precedente con review ' + A + '.' });
  assert.equal(get(dir, 'active.json'), canonicalize(bound()));
  assert.equal(has(dir, 'journal.jsonl'), false);
});

test('authorize: validate che lancia non scrive nulla', () => {
  const dir = fresh();
  assert.throws(() => state.authorize(dir, req(), () => { throw new SyntaxError('piano non valido'); }), { name: 'SyntaxError', message: 'piano non valido' });
  assert.deepEqual(names(dir), []);
  state.authorize(dir, req(), none);
  const snapshot = ['active.json', 'journal.jsonl', 'grant-registry.json'].map(n => get(dir, n));
  assert.throws(() => state.authorize(dir, req(), () => { throw new Error('no'); }), { message: 'no' });
  assert.deepEqual(['active.json', 'journal.jsonl', 'grant-registry.json'].map(n => get(dir, n)), snapshot);
  assert.deepEqual(names(dir), ['active.json', 'grant-registry.json', 'journal.jsonl']);
});

test('authorize: generazione crescente dopo release', () => {
  const dir = fresh();
  state.authorize(dir, req(), none);
  assert.equal(state.release(dir, A).generation, '1');
  assert.deepEqual(state.authorize(dir, req({ requestId: 't9' }), none), v2({ generation: '2', requestId: 't9' }));
  assert.equal(JSON.parse(get(dir, 'grant-registry.json')).lastGeneration, '2');
  state.release(dir, A);
  assert.equal(state.authorize(dir, req({ id: B }), none).generation, '3');
});

// ---- bind ----
test('bind: esatto, su disco e nel journal', () => {
  const dir = fresh(); const seen = state.authorize(dir, req(), none);
  const result = state.bind(dir, seen, 'ag');
  assert.deepEqual(result, bound());
  assert.equal(get(dir, 'active.json'), canonicalize(bound()));
  assert.equal(JSON.parse(get(dir, 'grant-registry.json')).lastGeneration, '1');
  assert.deepEqual(journal(dir).slice(2), [
    { kind: 'bind', id: A, requestId: 't1', before: '1:1', after: '1:2', outcome: 'intent' },
    { kind: 'bind', id: A, requestId: 't1', before: '1:1', after: '1:2', outcome: 'committed' }]);
  assert.deepEqual(names(dir), ['active.json', 'grant-registry.json', 'journal.jsonl']);
});

test('bind: già suo richiede lock ma non scrive', () => {
  const dir = fresh(); state.authorize(dir, req(), none); state.bind(dir, v2(), 'ag');
  const j = get(dir, 'journal.jsonl');
  put(dir, 'active.lock', JSON.stringify(owner()));
  const mine = bound();
  assert.throws(() => state.bind(dir, mine, 'ag'), { code: 'FV_BUSY' });
  assert.equal(get(dir, 'journal.jsonl'), j);
  fs.rmSync(lockOf(dir));
  // La revisione precedente è obsoleta; uno snapshot corrente non scrive.
  assert.throws(() => state.bind(dir, v2(), 'ag'), { code: 'FV_STALE' });
  assert.deepEqual(state.bind(dir, mine, 'ag'), bound());
  assert.equal(get(dir, 'journal.jsonl'), j);
  assert.deepEqual(names(dir), ['active.json', 'grant-registry.json', 'journal.jsonl']);
});

test('bind: altro worker, id/sessione/generazione cambiati, delega assente', () => {
  const dir = fresh(); state.authorize(dir, req(), none); state.bind(dir, v2(), 'ag');
  const j = get(dir, 'journal.jsonl');
  assert.throws(() => state.bind(dir, bound(), 'altro'), { message: 'Il piano è assegnato a un altro worker.' });
  const stale = g => err('FV_STALE', 'La delega è cambiata durante il controllo (generazione ' + g + '): il permesso non è concesso.');
  assert.throws(() => state.bind(dir, bound({ id: B, agent: 'x' }), 'altro'), stale('1'));
  assert.throws(() => state.bind(dir, bound({ session: 's2', agent: 'x' }), 'altro'), stale('1'));
  assert.throws(() => state.bind(dir, v2({ generation: '5' }), 'altro'), stale('5'));
  fs.rmSync(path.join(dir, 'active.json'));
  assert.throws(() => state.bind(dir, v2(), 'ag'), stale('1'));
  assert.equal(get(dir, 'journal.jsonl'), j);
});

test('bind: worker ritirato (FV_RETIRED)', () => {
  const dir = fresh(); state.authorize(dir, req(), none); state.bind(dir, v2(), 'ag'); state.release(dir, A);
  const second = state.authorize(dir, req({ requestId: 't2' }), none);
  assert.throws(() => state.bind(dir, second, 'ag'), err('FV_RETIRED',
    'Questo worker era legato alla delega chiusa (generazione 1): per un nuovo piano avvia un nuovo worker con il tool Agent; un worker ripreso con SendMessage non riceve un nuovo piano.'));
  assert.equal(get(dir, 'active.json'), canonicalize(second));
  assert.equal(state.bind(dir, second, 'nuovo').agent, 'nuovo');
});

test('bind: migrazione v1', () => {
  const dir = fresh(); put(dir, 'active.json', '{"id":"' + A + '","session":"s1"}');
  const seen = state.readGrant(dir);
  const expected = { schemaVersion: 2, id: A, session: 's1', agent: 'ag', generation: '1', revision: 1, phase: 'BOUND', requestId: 'legacy', requestDigest: sha(A + ':s1') };
  assert.deepEqual(state.bind(dir, seen, 'ag'), expected);
  assert.equal(get(dir, 'active.json'), canonicalize(expected));
  assert.equal(JSON.parse(get(dir, 'grant-registry.json')).lastGeneration, '1');
  assert.deepEqual(journal(dir).map(r => [r.kind, r.requestId, r.before, r.after, r.outcome]), [
    ['bind', 'legacy', 'legacy:0', '1:1', 'intent'], ['bind', 'legacy', 'legacy:0', '1:1', 'committed']]);
});

test('bind: v1 già legato ad altro worker', () => {
  const dir = fresh(); put(dir, 'active.json', '{"id":"' + A + '","session":"s1","agent":"x"}');
  assert.throws(() => state.bind(dir, state.readGrant(dir), 'y'), { message: 'Il piano è assegnato a un altro worker.' });
  assert.equal(state.bind(dir, state.readGrant(dir), 'x').agent, 'x');
  assert.equal(has(dir, 'journal.jsonl'), false);
});

// ---- release ----
test('release: persist prima della cancellazione, ritorna la delega, ritira l\'agent', () => {
  const dir = fresh(); state.authorize(dir, req(), none); state.bind(dir, v2(), 'ag');
  let during = null;
  const closed = state.release(dir, A, () => { during = { active: has(dir, 'active.json'), lock: has(dir, 'active.lock') }; });
  assert.deepEqual(during, { active: true, lock: true });
  assert.deepEqual(closed, bound());
  assert.equal(has(dir, 'active.json'), false);
  assert.equal(get(dir, 'grant-registry.json'), canonicalize(registry({ lastGeneration: '1', retired: { ag: '1' } })));
  assert.deepEqual(journal(dir).slice(4), [
    { kind: 'release', id: A, requestId: 't1', before: '1:2', after: 'none', outcome: 'intent' },
    { kind: 'release', id: A, requestId: 't1', before: '1:2', after: 'none', outcome: 'committed' }]);
  assert.deepEqual(names(dir), ['grant-registry.json', 'journal.jsonl']);
});

test('release: id diverso o nessuna delega ritorna null ma persist è chiamata', () => {
  const dir = fresh(); state.authorize(dir, req(), none);
  const j = get(dir, 'journal.jsonl'); let calls = 0;
  assert.equal(state.release(dir, B, () => calls++), null);
  assert.equal(calls, 1);
  assert.equal(get(dir, 'journal.jsonl'), j);
  assert.equal(get(dir, 'active.json'), canonicalize(v2()));
  fs.rmSync(path.join(dir, 'active.json'));
  assert.equal(state.release(dir, A, () => calls++), null);
  assert.equal(calls, 2);
  assert.equal(state.release(dir, A), null);
});

test('release: persist che lancia lascia la delega', () => {
  const dir = fresh(); state.authorize(dir, req(), none);
  const j = get(dir, 'journal.jsonl');
  assert.throws(() => state.release(dir, A, () => { throw new Error('disco pieno'); }), { message: 'disco pieno' });
  assert.equal(get(dir, 'active.json'), canonicalize(v2()));
  assert.equal(get(dir, 'journal.jsonl'), j);
  assert.deepEqual(names(dir), ['active.json', 'grant-registry.json', 'journal.jsonl']);
});

test('release: delega v1 con agent e senza', () => {
  const dir = fresh(); put(dir, 'active.json', '{"id":"' + A + '","session":"s1","agent":"ag"}');
  assert.deepEqual(state.release(dir, A), { id: A, session: 's1', agent: 'ag', generation: 'legacy', revision: 0 });
  assert.equal(get(dir, 'grant-registry.json'), canonicalize(registry({ retired: { ag: 'legacy' } })));
  assert.deepEqual(journal(dir)[1], { kind: 'release', id: A, requestId: 'legacy', before: 'legacy:0', after: 'none', outcome: 'committed' });
  put(dir, 'active.json', '{"id":"' + A + '","session":"s1"}');
  state.release(dir, A);
  assert.deepEqual(JSON.parse(get(dir, 'grant-registry.json')).retired, { ag: 'legacy' });
});

test('release: al massimo 512 ritirati, il più vecchio esce', () => {
  const dir = fresh(); const retired = {};
  for (let i = 0; i < state.RETIRED_LIMIT; i++) retired['a' + String(i).padStart(3, '0')] = '1';
  put(dir, 'grant-registry.json', registry({ lastGeneration: '600', retired }));
  put(dir, 'active.json', bound({ generation: '600', agent: 'zz-nuovo' }));
  state.release(dir, A);
  const after = JSON.parse(get(dir, 'grant-registry.json')).retired;
  assert.equal(Object.keys(after).length, 512);
  assert.equal(after['zz-nuovo'], '600');
  assert.equal(after.a000, undefined);
  assert.equal(after.a001, '1');
  assert.equal(after.a511, '1');
});

test('release: il ritirato più vecchio per generazione esce, non il primo in ordine alfabetico', () => {
  const dir = fresh(); const retired = {};
  for (let i = 0; i < state.RETIRED_LIMIT; i++) retired['z' + String(i).padStart(3, '0')] = String(700 - i);
  retired.a000 = 'legacy';
  delete retired.z511;
  put(dir, 'grant-registry.json', registry({ lastGeneration: '800', retired }));
  put(dir, 'active.json', bound({ generation: '800', agent: 'b-nuovo' }));
  state.release(dir, A);
  const after = JSON.parse(get(dir, 'grant-registry.json')).retired;
  assert.equal(Object.keys(after).length, 512);
  assert.equal(after.a000, undefined);
  assert.equal(after['b-nuovo'], '800');
  assert.equal(after.z000, '700');
  assert.equal(after.z510, '190');
});

// ---- Recupero ----
const intent = (before, after, o = {}) => JSON.stringify({ ts: 't', kind: 'authorize', id: A, requestId: 't1', before, after, outcome: 'intent', ...o }) + '\n';

test('recupero: intent con stato uguale a before è aborted', () => {
  const dir = fresh(); put(dir, 'journal.jsonl', intent('none', '1:1'));
  assert.deepEqual(state.authorize(dir, req(), none), v2());
  assert.deepEqual(journal(dir).map(r => r.kind + ':' + r.outcome + ':' + r.before + ':' + r.after),
    ['authorize:intent:none:1:1', 'recover:aborted:none:1:1', 'authorize:intent:none:1:1', 'authorize:committed:none:1:1']);
  assert.equal(JSON.parse(get(dir, 'grant-registry.json')).suspended, null);
});

test('recupero: intent con stato uguale a after è committed', () => {
  const dir = fresh(); put(dir, 'journal.jsonl', intent('none', '1:1')); put(dir, 'active.json', v2());
  put(dir, 'grant-registry.json', registry({ lastGeneration: '1' }));
  assert.deepEqual(state.authorize(dir, req(), none), v2());
  assert.deepEqual(journal(dir).map(r => r.kind + ':' + r.outcome), ['authorize:intent', 'recover:committed']);
  assert.equal(JSON.parse(get(dir, 'grant-registry.json')).suspended, null);
});

test('recupero: intent senza esito e stato diverso sospende, resume sblocca', () => {
  const dir = fresh(); put(dir, 'journal.jsonl', intent('none', '1:1'));
  put(dir, 'active.json', v2({ generation: '3', revision: 5 })); put(dir, 'grant-registry.json', registry({ lastGeneration: '3' }));
  assert.throws(() => state.authorize(dir, req(), none), UNCERTAIN('3'));
  assert.deepEqual(JSON.parse(get(dir, 'grant-registry.json')).suspended, { generation: '3', stamp: '3:5' });
  assert.throws(() => state.bind(dir, v2({ generation: '3', revision: 5 }), 'ag'), UNCERTAIN('3'));
  assert.throws(() => state.release(dir, A), UNCERTAIN('3'));
  assert.deepEqual(journal(dir).map(r => r.kind + ':' + r.outcome), ['authorize:intent', 'recover:suspended']);
  assert.throws(() => state.resume(dir, '2'), { message: 'Generazione sbagliata: quella sospesa è 3.' });
  assert.deepEqual(state.resume(dir, '3'), { resumed: true, grant: v2({ generation: '3', revision: 5 }) });
  assert.equal(JSON.parse(get(dir, 'grant-registry.json')).suspended, null);
  assert.deepEqual(journal(dir).pop(), { kind: 'resume', before: '3:5', after: '3:5', outcome: 'committed' });
  assert.equal(state.release(dir, A).generation, '3');
  assert.throws(() => state.resume(dir, '3'), { message: 'Nessuna sospensione da riprendere.' });
  assert.deepEqual(names(dir), ['grant-registry.json', 'journal.jsonl']);
});

test('recupero: active.json illeggibile sospeso e messo da parte da resume', () => {
  const dir = fresh(); put(dir, 'active.json', 'garbage'); put(dir, 'grant-registry.json', registry({ lastGeneration: '4' }));
  assert.throws(() => state.authorize(dir, req(), none), UNCERTAIN('4'));
  assert.deepEqual(JSON.parse(get(dir, 'grant-registry.json')).suspended, { generation: '4', stamp: 'illeggibile' });
  assert.equal(get(dir, 'active.json'), 'garbage');
  assert.deepEqual(state.status(dir), { grant: 'illeggibile', suspended: { generation: '4', stamp: 'illeggibile' }, lastGeneration: '4' });
  assert.deepEqual(state.resume(dir, '4'), { resumed: true, grant: null });
  const kept = names(dir).filter(n => n.endsWith('.scartato'));
  assert.equal(kept.length, 1);
  assert.match(kept[0], /^active\.json\.[0-9a-f-]{36}\.scartato$/);
  assert.equal(get(dir, kept[0]), 'garbage');
  assert.equal(has(dir, 'active.json'), false);
  assert.deepEqual(journal(dir).pop(), { kind: 'resume', before: 'illeggibile', after: 'illeggibile', outcome: 'committed' });
  assert.equal(state.authorize(dir, req(), none).generation, '5');
});

test('recupero: riga finale troncata ignorata e non fusa con la nuova', () => {
  const dir = fresh(); put(dir, 'journal.jsonl', intent('none', '1:1') + '{"kind":"aut');
  state.authorize(dir, req(), none);
  const lines = get(dir, 'journal.jsonl').split('\n');
  assert.equal(lines[1], '{"kind":"aut');
  assert.equal(JSON.parse(lines[2]).kind, 'recover');
  assert.equal(JSON.parse(lines[2]).outcome, 'aborted');
  assert.equal(lines.length, 6);
  assert.equal(lines[5], '');
  assert.equal(lines.slice(2, 5).every(l => { JSON.parse(l); return true; }), true);
});

test('recupero: kill reale tra intent e rename', () => {
  for (const [allowed, generation] of [[0, '1'], [1, '2']]) {
    const dir = fresh();
    const script = 'const fs=require("fs");const s=require(process.argv[1]);let n=0;const r=fs.renameSync;' +
      'fs.renameSync=(a,b)=>{if(n++>=' + allowed + ')process.exit(7);return r(a,b)};' +
      's.authorize(process.argv[2],' + JSON.stringify(req()) + ',()=>{});';
    const child = spawnSync(process.execPath, ['-e', script, STATE_FILE, dir], { encoding: 'utf8' });
    assert.equal(child.status, 7, child.stderr);
    assert.equal(has(dir, 'active.lock'), true);
    assert.equal(has(dir, 'active.json'), false);
    assert.deepEqual(journal(dir).map(r => r.outcome), ['intent']);
    assert.deepEqual(state.authorize(dir, req(), none), v2({ generation }));
    assert.deepEqual(journal(dir).map(r => r.kind + ':' + r.outcome), ['authorize:intent', 'recover:aborted', 'authorize:intent', 'authorize:committed']);
    assert.equal(has(dir, 'active.lock'), false);
  }
});

test('journal: oltre 256 KB compattato a 200 righe', () => {
  const dir = fresh(); const lines = [];
  for (let i = 0; i < 1500; i++) lines.push(JSON.stringify({ n: i, pad: 'x'.repeat(200) }));
  put(dir, 'journal.jsonl', lines.join('\n') + '\n');
  assert.ok(Buffer.byteLength(get(dir, 'journal.jsonl')) > state.JOURNAL_LIMIT);
  state.authorize(dir, req(), none);
  const raw = get(dir, 'journal.jsonl');
  assert.ok(raw.endsWith('\n'));
  const kept = raw.split('\n').filter(Boolean).map(l => JSON.parse(l));
  assert.equal(kept.length, 200);
  assert.equal(kept[0].n, 1302);
  assert.equal(kept[197].n, 1499);
  assert.equal(kept[199].outcome, 'committed');
  assert.deepEqual(names(dir), ['active.json', 'grant-registry.json', 'journal.jsonl']);
});

test('journal: sotto il limite non è compattato', () => {
  const dir = fresh(); const lines = [];
  for (let i = 0; i < 300; i++) lines.push(JSON.stringify({ n: i, pad: 'x'.repeat(200) }));
  put(dir, 'journal.jsonl', lines.join('\n') + '\n');
  state.authorize(dir, req(), none);
  assert.equal(get(dir, 'journal.jsonl').split('\n').filter(Boolean).length, 302);
});

// ---- status e main ----
test('status: vuoto, con delega, sospeso', () => {
  const dir = fresh();
  assert.deepEqual(state.status(dir), { grant: null, suspended: null, lastGeneration: '0' });
  state.authorize(dir, req(), none);
  assert.deepEqual(state.status(dir), { grant: v2(), suspended: null, lastGeneration: '1' });
  put(dir, 'grant-registry.json', registry({ lastGeneration: '1', suspended: { generation: '1', stamp: 'x' } }));
  assert.deepEqual(state.status(dir).suspended, { generation: '1', stamp: 'x' });
});

function repo() {
  const root = tmp();
  assert.equal(spawnSync('git', ['init', '-q'], { cwd: root }).status, 0);
  return { root, dir: path.join(root, '.git', 'claude-routing-work') };
}

test('main: status, resume e uso errato', () => {
  const { root, dir } = repo();
  assert.deepEqual(state.main(['status'], root), { grant: null, suspended: null, lastGeneration: '0' });
  put(dir, 'active.json', v2()); put(dir, 'grant-registry.json', registry({ lastGeneration: '1' }));
  assert.deepEqual(state.main(['status'], root).grant, v2());
  assert.throws(() => state.main(['resume', '--confirm', '1'], root), { message: 'Nessuna sospensione da riprendere.' });
  put(dir, 'grant-registry.json', registry({ lastGeneration: '1', suspended: { generation: '1', stamp: '1:1' } }));
  assert.deepEqual(state.main(['resume', '--confirm', '1'], root), { resumed: true, grant: v2() });
  for (const args of [[], ['status', 'x'], ['resume'], ['resume', '--confirm'], ['resume', '--force', '1'], ['resume', '--confirm', '1', 'x'], ['altro']]) {
    assert.throws(() => state.main(args, root), { message: USAGE }, args.join(' '));
  }
  assert.throws(() => state.main(['status'], tmp()), { message: 'Repository Git non trovato.' });
});

test('CLI: processo in un repository Git temporaneo', () => {
  const { root, dir } = repo();
  const run = (args, env = {}) => spawnSync(process.execPath, [STATE_FILE, ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: '', ...env } });
  let out = run(['status']);
  assert.equal(out.status, 0, out.stderr);
  assert.equal(out.stdout, JSON.stringify({ grant: null, suspended: null, lastGeneration: '0' }, null, 2) + '\n');
  put(dir, 'active.json', 'garbage'); put(dir, 'grant-registry.json', registry({ lastGeneration: '4', suspended: { generation: '4', stamp: 'illeggibile' } }));
  out = run(['status'], { CLAUDE_PROJECT_DIR: root });
  assert.deepEqual(JSON.parse(out.stdout), { grant: 'illeggibile', suspended: { generation: '4', stamp: 'illeggibile' }, lastGeneration: '4' });
  out = run(['resume', '--confirm', '9']);
  assert.equal(out.status, 1);
  assert.equal(out.stdout, '');
  assert.equal(out.stderr, 'Generazione sbagliata: quella sospesa è 4.\n');
  out = run(['resume', '--confirm', '4']);
  assert.equal(out.status, 0, out.stderr);
  assert.equal(out.stdout, JSON.stringify({ resumed: true, grant: null }, null, 2) + '\n');
  out = run(['boh']);
  assert.equal(out.status, 1);
  assert.equal(out.stdout, '');
  assert.equal(out.stderr, USAGE + '\n');
});

// ---- Mutanti residui: nomi dei temporanei, recupero lock, ordine di ritiro, release legacy ----
test('temporanei: lock e scritture atomiche nascono accanto alla destinazione', () => {
  const seen = [];
  const spy = name => function (target, ...rest) {
    if (typeof target === 'string' && target.endsWith('.tmp')) seen.push(target);
    return fs[name].original.call(fs, target, ...rest);
  };
  const track = (name, fn) => {
    const original = fs[name];
    const wrapper = spy(name);
    wrapper.original = original;
    fs[name] = wrapper;
    try { return fn(); } finally { fs[name] = original; }
  };
  const dir = fresh(), lock = lockOf(dir);
  track('writeFileSync', () => state.withLock(lock, none));
  assert.equal(seen.length, 1);
  assert.equal(seen[0].startsWith(lock + '.'), true, seen[0]);
  seen.length = 0;
  const dir2 = fresh();
  track('openSync', () => track('writeFileSync', () => state.authorize(dir2, req(), none)));
  const prefixes = [path.join(dir2, 'grant-registry.json') + '.', path.join(dir2, 'active.json') + '.', lockOf(dir2) + '.'];
  assert.ok(seen.length >= 3, String(seen.length));
  for (const t of seen) assert.equal(prefixes.some(p => t.startsWith(p)), true, t);
  for (const p of prefixes.slice(0, 2)) assert.equal(seen.some(t => t.startsWith(p)), true, p);
});

test('withLock: lock di un processo morto recuperato subito con timeout 0', () => {
  const dir = fresh();
  put(dir, 'active.lock', { pid: DEAD, host: HOST, startId: null, token: 'morto', acquiredAt: '2000-01-01T00:00:00.000Z' });
  assert.equal(state.withLock(lockOf(dir), () => 'ok', { timeoutMs: 0 }), 'ok');
  assert.equal(has(dir, 'active.lock'), false);
  assert.equal(has(dir, 'active.lock.break'), false);
});

test('withLock: pid 1 con startId diverso è un pid riusato e il lock è recuperato', { skip: !LINUX || startOf(1) === null }, () => {
  const dir = fresh();
  put(dir, 'active.lock', { pid: 1, host: HOST, startId: 'diverso-' + startOf(1), token: 'riusato', acquiredAt: '2000-01-01T00:00:00.000Z' });
  assert.equal(state.withLock(lockOf(dir), () => 'ok', { timeoutMs: 0 }), 'ok');
});

function sparse(entries) {
  // Ordine sparso: la chiave dell'agente non dipende dalla generazione.
  const retired = {};
  for (const [agent, generation] of entries) retired[agent] = generation;
  return retired;
}

test('release oltre RETIRED_LIMIT: esce la generazione più bassa in ordine numerico', () => {
  const dir = fresh();
  const entries = [['w-100', '100'], ['w-fill-0', '101']];
  for (let i = 1; i < state.RETIRED_LIMIT - 4; i++) entries.push(['w-fill-' + i, String(101 + i)]);
  entries.push(['w-9', '9'], ['w-x', '700'], ['w-10', '10']);
  assert.equal(entries.length, state.RETIRED_LIMIT);
  put(dir, 'grant-registry.json', registry({ lastGeneration: '1000', retired: sparse(entries) }));
  put(dir, 'active.json', bound({ generation: '1000', agent: 'ag' }));
  assert.equal(state.release(dir, A).id, A);
  const retired = state.readRegistry(dir).retired;
  assert.equal(Object.keys(retired).length, state.RETIRED_LIMIT);
  assert.equal(Object.hasOwn(retired, 'w-9'), false);
  for (const keep of ['w-10', 'w-100', 'w-x', 'ag']) assert.equal(Object.hasOwn(retired, keep), true, keep);
  assert.equal(retired.ag, '1000');
});

test('release oltre RETIRED_LIMIT: legacy esce per primo anche se inserito in mezzo', () => {
  const dir = fresh();
  const entries = [['w-1', '1']];
  for (let i = 0; i < state.RETIRED_LIMIT - 3; i++) entries.push(['w-fill-' + i, String(2 + i)]);
  entries.splice(5, 0, ['w-legacy', 'legacy']);
  entries.push(['w-last', '900']);
  assert.equal(entries.length, state.RETIRED_LIMIT);
  put(dir, 'grant-registry.json', registry({ lastGeneration: '1000', retired: sparse(entries) }));
  put(dir, 'active.json', bound({ generation: '1000', agent: 'ag' }));
  state.release(dir, A);
  const retired = state.readRegistry(dir).retired;
  assert.equal(Object.keys(retired).length, state.RETIRED_LIMIT);
  assert.equal(Object.hasOwn(retired, 'w-legacy'), false);
  for (const keep of ['w-1', 'w-last', 'ag']) assert.equal(Object.hasOwn(retired, keep), true, keep);
});

test('release di una delega della forma vecchia: requestId legacy nel journal', () => {
  const dir = fresh();
  put(dir, 'active.json', { id: A, session: 's1', agent: 'ag' });
  assert.equal(state.release(dir, A).generation, 'legacy');
  const records = journal(dir).filter(r => r.kind === 'release');
  assert.equal(records.length, 2);
  for (const r of records) assert.equal(r.requestId, 'legacy');
  assert.equal(state.readRegistry(dir).retired.ag, 'legacy');
});

// Su Windows un antivirus o un altro processo può tenere aperto per un attimo un file appena scritto.
function failing(method, match, times, code, fn) {
  const real = fs[method];
  let count = 0;
  fs[method] = (...args) => {
    if (!match(String(args[0]))) return real.apply(fs, args);
    count++;
    if (count <= times) throw Object.assign(Error('occupato'), { code });
    return real.apply(fs, args);
  };
  try { fn(); } finally { fs[method] = real; }
  return count;
}
const isTemp = file => file.endsWith('.tmp');

test('withLock: temporaneo occupato per un attimo tolto al tentativo dopo', () => {
  const dir = fresh();
  assert.equal(failing('rmSync', isTemp, 2, 'EPERM', () => assert.equal(state.withLock(lockOf(dir), () => 7), 7)), 3);
  assert.deepEqual(names(dir), []);
});

test('withLock: temporaneo sempre occupato: il lock resta usabile e viene rilasciato', () => {
  const dir = fresh();
  assert.equal(failing('rmSync', isTemp, Infinity, 'EBUSY', () => assert.equal(state.withLock(lockOf(dir), () => 7), 7)), 8);
  assert.equal(has(dir, 'active.lock'), false);
  assert.equal(names(dir).length, 1);
  assert.equal(state.withLock(lockOf(dir), () => 8, { timeoutMs: 0 }), 8);
});

test('withLock: errore non passeggero sul temporaneo si propaga subito', () => {
  const dir = fresh();
  assert.equal(failing('rmSync', isTemp, Infinity, 'EIO', () => assert.throws(() => state.withLock(lockOf(dir), () => 7), { code: 'EIO' })), 1);
});

test('withLock: .break occupato per un attimo non resta dopo il recupero', () => {
  const dir = fresh();
  put(dir, 'active.lock', JSON.stringify(owner({ pid: DEAD })));
  assert.equal(failing('unlinkSync', file => file.endsWith('.break'), 2, 'EBUSY', () => assert.equal(state.withLock(lockOf(dir), () => 7), 7)), 3);
  assert.deepEqual(names(dir), []);
});

test('withLock: lock morto sparito prima della rilettura: si prende subito, senza residui', () => {
  const dir = fresh(), lock = lockOf(dir), original = fs.linkSync;
  put(dir, 'active.lock', JSON.stringify(owner({ pid: DEAD, token: 'morto', startId: '1' })));
  patched(fs, 'linkSync', (from, to) => {
    if (to === lock + '.break') fs.unlinkSync(lock);
    return original(from, to);
  }, () => assert.equal(state.withLock(lock, () => 7, { timeoutMs: 0 }), 7));
  assert.deepEqual(names(dir), []);
});
