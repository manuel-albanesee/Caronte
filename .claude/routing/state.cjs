'use strict';
// Stato della delega scrivibile: active.json, active.lock, journal.jsonl e grant-registry.json nella directory di
// stato del worktree (<git-dir>/claude-routing-work). Ogni cambiamento avviene sotto lock ed è registrato prima e dopo.
const { spawnSync } = require('node:child_process');
const { createHash, randomUUID } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseStrictJson, canonicalize } = require('./formal/config.cjs');
const { validateGrant } = require('./formal/contracts.cjs');

const LOCK_WAIT_MS = 1000;
const RENAME_TRIES = 8;
const JOURNAL_LIMIT = 256 * 1024;
const JOURNAL_KEEP = 200;
const RETIRED_LIMIT = 512;
const IN_FLIGHT_LIMIT = 64;
// Gli hook che chiudono un'operazione hanno 5 secondi: attendono più di chi la apre.
const COMPLETE_WAIT_MS = 3000;
const DRAIN_POLL_MS = 200;
// Dopo l'arresto dei processi, tempo lasciato agli hook per registrare la conclusione.
const SETTLE_WAIT_MS = 5000;
const LEGACY = 'legacy';
const TRANSIENT = new Set(['EPERM', 'EBUSY', 'EACCES']);
const RESUME = 'node .claude/routing/state.cjs resume --confirm ';

class StateError extends Error {
  constructor(code, message) { super(message + ' (' + code + ')'); this.code = code; }
}
const uncertain = message => new StateError('FV_UNCERTAIN', message);
const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const pause = () => sleep(10 + Math.floor(Math.random() * 31));
const files = dir => ({
  active: path.join(dir, 'active.json'), lock: path.join(dir, 'active.lock'),
  journal: path.join(dir, 'journal.jsonl'), registry: path.join(dir, 'grant-registry.json'),
  admission: path.join(dir, 'admission.json'),
});
// Su Windows un file in uso da un altro processo dà errori passeggeri: si riprova poche volte.
function retrying(action) {
  for (let attempt = 1; ; attempt++) {
    try { return action(); } catch (error) {
      if (!TRANSIENT.has(error.code) || attempt === RENAME_TRIES) throw error;
      pause();
    }
  }
}
// Un temporaneo che resta non fa danni; un errore qui, invece, lascerebbe il lock preso senza nessuno che lo rilasci.
function discard(file) {
  try { retrying(() => fs.rmSync(file, { force: true })); } catch (error) { if (!TRANSIENT.has(error.code)) throw error; }
}
function readText(file) {
  try { return retrying(() => fs.readFileSync(file, 'utf8')); } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}
function writeSynced(file, text, flag) {
  const fd = fs.openSync(file, flag, 0o600);
  try { fs.writeFileSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}
// Il controllo del lock precede ogni rename: chi ha perso il lock non sovrascrive lo stato di un altro.
function writeAtomic(file, text, stillMine) {
  const temp = file + '.' + randomUUID() + '.tmp';
  try {
    writeSynced(temp, text, 'wx');
    retrying(() => { stillMine(); fs.renameSync(temp, file); });
  } finally { discard(temp); }
}

// ---- Lock ----
// Lo spazio dei pid distingue due container con lo stesso nome host.
function hostId() {
  try { return os.hostname() + '|' + fs.readlinkSync('/proc/self/ns/pid'); } catch { return os.hostname(); }
}
// Istante di avvio del processo (campo 22 di /proc/<pid>/stat): riconosce un pid riusato. Assente fuori da Linux.
function startIdOf(pid) {
  try {
    const stat = fs.readFileSync('/proc/' + pid + '/stat', 'utf8');
    return stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19];
  } catch { return null; }
}
function pidGone(pid) {
  try { process.kill(pid, 0); return false; } catch (error) { return error.code === 'ESRCH'; }
}
// Morto solo con prova certa: mai per età. Altro host, pid illeggibile o permesso negato valgono come vivo.
function isDead(owner) {
  if (!owner || owner.host !== hostId() || !Number.isSafeInteger(owner.pid) || owner.pid <= 0) return false;
  if (pidGone(owner.pid)) return true;
  const now = startIdOf(owner.pid);
  return Boolean(owner.startId && now && owner.startId !== now);
}
function readOwner(file) {
  const text = readText(file);
  if (text === null) return null;
  try { return JSON.parse(text); } catch { return null; }
}
// link è atomico e il file nasce già pieno: nessuno può leggere un lock vuoto. Ritorna null se riesce, altrimenti il codice.
function tryLink(from, to) {
  try { fs.linkSync(from, to); return null; } catch (error) { return error.code; }
}
// Toglie un lock orfano e ritorna true se il recupero era suo. active.lock.break garantisce un solo recupero alla volta; il token riletto evita di togliere un lock nuovo.
function breakOrphan(lock, temp, dead) {
  const guard = lock + '.break';
  if (tryLink(temp, guard)) return false;
  try {
    if (readOwner(lock)?.token === dead.token) retrying(() => fs.unlinkSync(lock));
    return true;
  } finally { retrying(() => fs.unlinkSync(guard)); }
}
function lockFailure(lock, code) {
  if (code !== 'EEXIST') return new StateError('FV_LOCK_UNSUPPORTED', 'Il file system non permette il lock della delega: ' + code + '.');
  const guard = fs.existsSync(lock + '.break') ? ' Se nessuna sessione è attiva elimina ' + lock + '.break.' : '';
  return new StateError('FV_BUSY', 'Lo stato della delega è occupato da un altro processo: riprova.' + guard);
}
function acquire(lock, timeoutMs) {
  const token = randomUUID(), temp = lock + '.' + token + '.tmp', deadline = Date.now() + timeoutMs;
  fs.writeFileSync(temp, JSON.stringify({ pid: process.pid, host: hostId(), startId: startIdOf(process.pid), token, acquiredAt: new Date().toISOString() }), { flag: 'wx', mode: 0o600 });
  try {
    for (;;) {
      const code = tryLink(temp, lock);
      if (code === null) return token;
      const owner = code === 'EEXIST' ? readOwner(lock) : null;
      if (isDead(owner) && breakOrphan(lock, temp, owner)) continue;
      if (Date.now() >= deadline || (code !== 'EEXIST' && !TRANSIENT.has(code))) throw lockFailure(lock, code);
      pause();
    }
  } finally { discard(temp); }
}
function withLock(lock, action, { timeoutMs = LOCK_WAIT_MS } = {}) {
  fs.mkdirSync(path.dirname(lock), { recursive: true, mode: 0o700 });
  const token = acquire(lock, timeoutMs);
  const stillMine = () => { if (readOwner(lock)?.token !== token) throw uncertain('Il lock della delega è cambiato durante la scrittura.'); };
  try { return action(stillMine); } finally {
    if (readOwner(lock)?.token === token) retrying(() => fs.unlinkSync(lock));
  }
}

// ---- Delega ----
const text = value => typeof value === 'string' && value.length > 0;
const sha256 = value => createHash('sha256').update(value).digest('hex');
// Forma delle versioni precedenti: {id, session, agent?}. Si legge, e la prima transizione la riscrive in v2.
function legacyGrant(value) {
  const known = Object.keys(value).every(name => ['id', 'session', 'agent'].includes(name));
  if (!known || !text(value.id) || !text(value.session) || (value.agent !== undefined && !text(value.agent))) return null;
  return { ...value, generation: LEGACY, revision: 0 };
}
function parseGrant(raw) {
  const parsed = parseStrictJson(raw);
  if (!parsed.ok || parsed.value === null || typeof parsed.value !== 'object') throw uncertain('active.json non è leggibile.');
  if (parsed.value.schemaVersion === undefined) {
    const grant = legacyGrant(parsed.value);
    if (grant) return grant;
  } else if (validateGrant(parsed.value).ok && canonicalize(parsed.value) === raw) {
    return parsed.value;
  }
  throw uncertain('active.json ha un formato non riconosciuto.');
}
function readGrant(dir) {
  const raw = readText(files(dir).active);
  return raw === null ? null : parseGrant(raw);
}
const emptyRegistry = () => ({ schemaVersion: 1, lastGeneration: '0', retired: {}, suspended: null });
function readRegistry(dir) {
  const raw = readText(files(dir).registry);
  if (raw === null) return emptyRegistry();
  const parsed = parseStrictJson(raw);
  if (!parsed.ok || parsed.value?.schemaVersion !== 1) throw uncertain('grant-registry.json non è leggibile.');
  return parsed.value;
}
const nextGeneration = registry => String(BigInt(registry.lastGeneration) + 1n);
const order = generation => (generation === LEGACY ? 0 : Number(generation));
function retire(registry, agent, generation) {
  if (!agent) return registry;
  // Oltre il limite escono i più vecchi per generazione: sul disco le chiavi sono in ordine alfabetico.
  const entries = Object.entries({ ...registry.retired, [agent]: generation }).sort((a, b) => order(a[1]) - order(b[1]));
  return { ...registry, retired: Object.fromEntries(entries.slice(-RETIRED_LIMIT)) };
}

// ---- Journal e recupero ----
const stampOf = grant => (grant ? grant.generation + ':' + grant.revision : 'none');
function lastRecord(raw) {
  for (const line of raw.split('\n').reverse()) {
    try { return JSON.parse(line); } catch { /* riga troncata da un arresto: vale la precedente */ }
  }
  return null;
}
function appendRecord(file, record) {
  const raw = readText(file) ?? '';
  // Una riga troncata da un arresto non deve fondersi con quella nuova.
  const gap = raw && !raw.endsWith('\n') ? '\n' : '';
  writeSynced(file, gap + JSON.stringify({ ...record, ts: new Date().toISOString() }) + '\n', 'a');
}
function compact(file, stillMine) {
  const raw = readText(file) ?? '';
  if (Buffer.byteLength(raw) > JOURNAL_LIMIT) writeAtomic(file, raw.split('\n').slice(-JOURNAL_KEEP - 1).join('\n'), stillMine);
}
function currentStamp(dir) {
  try { return stampOf(readGrant(dir)); } catch (error) {
    if (error.code === 'FV_UNCERTAIN') return 'illeggibile';
    throw error;
  }
}
function suspendRegistry(dir, stillMine, stamp) {
  const { registry } = files(dir), current = readRegistry(dir);
  if (!current.suspended) writeAtomic(registry, canonicalize({ ...current, suspended: { generation: current.lastGeneration, stamp } }), stillMine);
}
// Un arresto a metà lascia un intent senza esito: lo stato su disco dice se la scrittura è avvenuta.
function settleIntent(dir, stillMine) {
  const { journal } = files(dir);
  const last = lastRecord(readText(journal) ?? '');
  const now = currentStamp(dir);
  const outcome = last?.outcome !== 'intent' ? null : now === last.before ? 'aborted' : now === last.after ? 'committed' : 'suspended';
  if (outcome === 'suspended' || now === 'illeggibile') suspendRegistry(dir, stillMine, now);
  if (outcome) appendRecord(journal, { ...last, kind: 'recover', outcome });
}

// ---- Ammissione: effetti sul debito di qualità che nascono solo insieme alla delega ----
// admission.json è l'intenzione: elenca file e ref da scrivere e il loro contenuto precedente. Dopo un arresto la delega
// su disco decide: se è nata si completa, altrimenti si annulla. Nessun recupero apre una delega.
const PLAN = '[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}';
const EFFECT_FILE = new RegExp('^' + PLAN + '/(?:light|transferred)\\.json$');
const EFFECT_REF = new RegExp('^refs/caronte/light/' + PLAN + '$');
const OBJECT = /^[0-9a-f]{40,64}$/;
const orNull = valid => value => value === null || valid(value);
const isObject = value => typeof value === 'string' && OBJECT.test(value);
const isText = value => typeof value === 'string';
const EFFECT_SHAPE = {
  file: effect => EFFECT_FILE.test(effect.name) && isText(effect.value) && orNull(isText)(effect.prior),
  ref: effect => EFFECT_REF.test(effect.name) && isObject(effect.value) && orNull(isObject)(effect.prior),
};
const validEffect = effect => Object.hasOwn(EFFECT_SHAPE, String(effect?.type)) && EFFECT_SHAPE[effect.type](effect);
// La directory di stato sta dentro la directory Git del worktree.
function gitRef(dir, args) {
  const result = spawnSync('git', ['--git-dir', path.dirname(dir), ...args], { cwd: dir, encoding: 'utf8', windowsHide: true });
  return { ok: result.status === 0, out: String(result.stdout).trim() };
}
function updateRef(dir, args) {
  if (!gitRef(dir, ['update-ref', ...args]).ok) throw uncertain('Il riferimento Git del debito non si può aggiornare.');
}
const TARGET = {
  file: {
    read: (dir, name) => readText(path.join(dir, name)),
    write: (dir, name, value, stillMine) => { fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true }); writeAtomic(path.join(dir, name), value, stillMine); },
    remove: (dir, name, stillMine) => { stillMine(); retrying(() => fs.unlinkSync(path.join(dir, name))); },
  },
  ref: {
    read: (dir, name) => { const found = gitRef(dir, ['rev-parse', '--verify', '--quiet', name]); return found.ok ? found.out : null; },
    write: (dir, name, value) => updateRef(dir, [name, value]),
    remove: (dir, name) => updateRef(dir, ['-d', name]),
  },
};
function applyEffect(dir, { type, name, value }, stillMine) {
  if (TARGET[type].read(dir, name) !== value) TARGET[type].write(dir, name, value, stillMine);
}
// Si annulla solo ciò che porta ancora il valore dell'intenzione: un contenuto cambiato da altri non si tocca.
function undoEffect(dir, { type, name, value, prior }, stillMine) {
  if (TARGET[type].read(dir, name) !== value || value === prior) return;
  if (prior === null) TARGET[type].remove(dir, name, stillMine); else TARGET[type].write(dir, name, prior, stillMine);
}
function openAdmission(dir, stillMine, { requestId, next }, effects) {
  const planned = effects.map(effect => ({ ...effect, prior: TARGET[effect.type].read(dir, effect.name) }));
  if (!planned.every(validEffect)) throw uncertain('Effetti della delega non riconosciuti.');
  writeAtomic(files(dir).admission, canonicalize({ schemaVersion: 1, requestId, generation: next.generation, effects: planned }), stillMine);
  for (const effect of planned) applyEffect(dir, effect, stillMine);
}
const closeAdmission = dir => retrying(() => fs.rmSync(files(dir).admission, { force: true }));
// Ritorna l'intenzione, null se non c'è, undefined se il file non è riconoscibile.
function readAdmission(dir) {
  const raw = readText(files(dir).admission);
  if (raw === null) return null;
  const { ok, value } = parseStrictJson(raw);
  return ok && value?.schemaVersion === 1 && Array.isArray(value.effects) && value.effects.every(validEffect) ? value : undefined;
}
function finishAdmission(dir, stillMine, admission) {
  const grant = readGrant(dir);
  const born = grant?.requestId === admission.requestId && grant.generation === admission.generation;
  if (born) for (const effect of admission.effects) applyEffect(dir, effect, stillMine);
  else for (const effect of [...admission.effects].reverse()) undoEffect(dir, effect, stillMine);
  closeAdmission(dir);
}
function recoverAdmission(dir, stillMine) {
  const admission = readAdmission(dir);
  if (admission === undefined) return suspendRegistry(dir, stillMine, 'ammissione');
  if (admission && !readRegistry(dir).suspended) finishAdmission(dir, stillMine, admission);
}
// Nella ripresa voluta da una persona un'intenzione illeggibile si mette da parte: i file restano come sono.
function resumeAdmission(dir, stillMine) {
  const { admission: file } = files(dir), admission = readAdmission(dir);
  if (admission === undefined) return fs.renameSync(file, file + '.' + randomUUID() + '.scartato');
  if (admission) finishAdmission(dir, stillMine, admission);
}
function requireActive(registry) {
  if (!registry.suspended) return;
  const { generation } = registry.suspended;
  throw uncertain('Lo stato della delega è incerto dopo un arresto: controlla i file del piano, poi esegui ' + RESUME + generation + '.');
}
// Scrive prima il registro e poi active.json: un arresto in mezzo salta un numero di generazione, non lo riusa.
function commit(dir, stillMine, before, change) {
  const target = files(dir), { kind, requestId, next, registry, effects = [] } = change;
  // Solo operazioni in volo: generazione, revisione e registro non cambiano e basta una scrittura atomica.
  if (kind === 'operation') return writeAtomic(target.active, canonicalize(next), stillMine);
  if (effects.length) openAdmission(dir, stillMine, change, effects);
  const record = { kind, id: (next || before).id, requestId, before: stampOf(before), after: stampOf(next) };
  appendRecord(target.journal, { ...record, outcome: 'intent' });
  writeAtomic(target.registry, canonicalize(registry), stillMine);
  if (next) writeAtomic(target.active, canonicalize(next), stillMine);
  else { stillMine(); retrying(() => fs.unlinkSync(target.active)); }
  appendRecord(target.journal, { ...record, outcome: 'committed' });
  if (effects.length) closeAdmission(dir);
  compact(target.journal, stillMine);
}
// Transizione: decide(grant, registry) ritorna {kind, requestId, next, registry} oppure null se non c'è nulla da scrivere.
function transition(dir, decide, options) {
  return withLock(files(dir).lock, stillMine => {
    settleIntent(dir, stillMine);
    recoverAdmission(dir, stillMine);
    const registry = readRegistry(dir);
    requireActive(registry);
    const grant = readGrant(dir);
    const change = decide(grant, registry);
    if (change) commit(dir, stillMine, grant, change);
    const result = change ? change.next : grant;
    if (options?.afterCommit) options.afterCommit(grant, change, result, stillMine);
    return result;
  }, options);
}

// ---- Operazioni ----
function sameRequest(grant, request) {
  if (grant.requestId !== request.requestId) {
    throw new StateError('FV_CONFLICT', 'Esiste già una delega aperta per REVIEW_ID ' + grant.id + ' non ancora presa da un worker: un secondo permesso non è ammesso. Chiudila con review ' + grant.id + ' (o discard se è isolata) e prepara un nuovo piano.');
  }
  if ((grant.schemaVersion === 3 || request.admission) && canonicalize(grant.admission ?? null) !== canonicalize(request.admission ?? null)) throw new StateError('FV_CONFLICT', 'La decisione di ammissione è cambiata.');
  if ((request.generation !== undefined && request.generation !== grant.generation) || (request.revision !== undefined && request.revision !== grant.revision)) throw new StateError('FV_CONFLICT', 'Generazione o revisione della delega cambiata.');
  if (grant.requestDigest !== request.requestDigest) {
    throw new StateError('FV_CONFLICT', 'Conflitto: la stessa richiesta (' + request.requestId + ') è arrivata con un contenuto diverso; prepara una nuova delega.');
  }
}
// Apre la delega. validate(grant) ripete sotto lock i controlli sul piano; può lanciare. Ritorna gli effetti sul debito
// ({type, name, value}) da scrivere insieme alla delega: un diniego o una richiesta già ammessa non ne scrive.
function authorize(dir, request, validate, verify = () => {}, binding = null) {
  let failure;
  const result = transition(dir, (grant, registry) => {
    try { verify(); } catch (error) { failure = error; return revokeChange(grant, registry); }
    if (grant) requireNotClosing(grant);
    const effects = validate(grant) ?? [];
    if (grant) {
      const mine = grant.id === request.id && grant.session === request.session && !grant.agent;
      if (!mine) throw Error('Chiudi la delega scrivibile precedente con review ' + grant.id + '.');
      sameRequest(grant, request);
      if (grant.schemaVersion === 3) {
        const authority = require('./formal/admission.cjs').revalidateProtectedReference(grant.admission);
        if (!authority.host?.root || path.resolve(stateDir(authority.host.root)) !== path.resolve(dir) ||
            authority.host.identity?.requestDigest !== grant.requestDigest)
          throw new StateError('FV_ADMISSION_MISMATCH', 'Riferimento host diverso dal grant.');
        if (!require('./formal/contracts.cjs').validScheduleBinding(binding) || !grant.scheduleBinding ||
            canonicalize(grant.scheduleBinding) !== canonicalize(binding))
          throw new StateError('FV_CONFLICT', 'Binding della soluzione assente o diverso: serve una nuova verifica.');
      }
      return null;
    }
    const generation = nextGeneration(registry);
    if (request.admission) {
      const authority = require('./formal/admission.cjs').readAuthority(request.admission, request.admissionContext);
      if (!authority.host || path.resolve(stateDir(authority.host.root)) !== path.resolve(dir)) throw new StateError('FV_ADMISSION_MISMATCH', 'Registro grant e progetto diversi.');
      const event = request.admissionContext?.event;
      const prompt = event?.tool_input?.prompt ?? '';
      const observedDigest = require('./formal/config.cjs').digestOf({ id: request.id, session: event?.session_id, profile: event?.tool_input?.subagent_type, prompt: String(prompt) });
      if (!require('./formal/contracts.cjs').validScheduleBinding(binding) || binding.runId !== request.admission.runId || binding.solutionDigest !== request.admission.solutionDigest ||
          request.admission.session !== request.session || request.admission.reviewId !== request.id || request.admission.requestId !== request.requestId ||
          event?.session_id !== request.session || (event?.tool_use_id || observedDigest) !== request.requestId || observedDigest !== request.requestDigest)
        throw new StateError('FV_ADMISSION_MISMATCH', 'Ammissione non corrispondente alla richiesta o al run corrente.');
      const current = require('./formal/admission.cjs').revalidateProtectedReference(request.admission, { initial: true });
      if (current.host?.identity?.requestDigest !== request.requestDigest || current.host?.root !== authority.host.root)
        throw new StateError('FV_ADMISSION_MISMATCH', 'Identità host diversa dalla richiesta.');
    }
    const next = { schemaVersion: request.admission ? 3 : 2, id: request.id, session: request.session, generation, revision: 1, phase: 'OPEN', requestId: request.requestId, requestDigest: request.requestDigest, ...(request.admission ? { admission: request.admission, scheduleBinding: binding } : {}) };
    return { kind: 'authorize', requestId: request.requestId, next, effects, registry: { ...registry, lastGeneration: generation } };
  }, { afterCommit: (before, change, grant, stillMine) => {
    if (!failure && binding) require('./formal/dispatch-state.cjs').bind(dir, grant, binding, stillMine, Boolean(change));
  } });
  if (failure) throw failure;
  return result;
}
function upgraded(grant, registry) {
  if (grant.generation !== LEGACY) return grant;
  return { schemaVersion: 2, id: grant.id, session: grant.session, generation: nextGeneration(registry), revision: 0, requestId: LEGACY, requestDigest: sha256(grant.id + ':' + grant.session) };
}
function requireSameGrant(grant, seen) {
  if (grant?.id === seen.id && grant.generation === seen.generation && grant.revision === seen.revision && grant.session === seen.session && grant.schemaVersion === seen.schemaVersion && canonicalize(grant.admission ?? null) === canonicalize(seen.admission ?? null)) return;
  throw new StateError('FV_STALE', 'La delega è cambiata durante il controllo (generazione ' + seen.generation + '): il permesso non è concesso.');
}
function bindChange(grant, registry, agent) {
  if (grant.agent) throw Error('Il piano è assegnato a un altro worker.');
  if (Object.hasOwn(registry.retired, agent)) {
    throw new StateError('FV_RETIRED', 'Questo worker era legato alla delega chiusa (generazione ' + registry.retired[agent] + '): per un nuovo piano avvia un nuovo worker con il tool Agent; un worker ripreso con SendMessage non riceve un nuovo piano.');
  }
  const current = upgraded(grant, registry);
  const next = { ...current, agent, phase: 'BOUND', revision: current.revision + 1 };
  return { kind: 'bind', requestId: current.requestId, next, registry: { ...registry, lastGeneration: next.generation } };
}
function requireNotClosing(grant) {
  if (grant.phase === 'DRAINING') throw new StateError('FV_STALE', 'La delega ' + grant.id + ' è in chiusura: nessuna nuova operazione è ammessa.');
}
// Aggiunge l'operazione alla delega già legata o alla modifica che la lega: legame e operazione nascono insieme.
function withOperation(change, op) {
  const inFlight = change.next.inFlight ?? {};
  if (Object.hasOwn(inFlight, op.id)) return change;
  if (Object.keys(inFlight).length >= IN_FLIGHT_LIMIT) throw new StateError('FV_LIMIT', 'Troppe operazioni in volo (' + IN_FLIGHT_LIMIT + ') per questo worker: attendi la loro conclusione.');
  return { ...change, next: { ...change.next, inFlight: { ...inFlight, [op.id]: { tool: op.tool, kind: op.kind, at: new Date().toISOString() } } } };
}
// Lega la delega vista durante i controlli (seen) al worker, solo se sotto lock è ancora la stessa, e registra
// l'operazione prima del permesso. Anche un worker già legato verifica la fase sotto lock.
function begin(dir, seen, agent, op = null, verify = () => {}) {
  let failure;
  const result = transition(dir, (grant, registry) => {
    try { verify(); } catch (error) { failure = error; return revokeChange(grant, registry); }
    requireSameGrant(grant, seen);
    requireNotClosing(grant);
    if (grant.schemaVersion === 3) {
      const authority = require('./formal/admission.cjs').revalidateProtectedReference(grant.admission);
      if (!authority.host?.root || path.resolve(stateDir(authority.host.root)) !== path.resolve(dir) ||
          authority.host.identity?.requestDigest !== grant.requestDigest)
        throw new StateError('FV_ADMISSION_MISMATCH', 'Riferimento host diverso dal grant.');
    }
    if (!op && grant.agent === agent) return null;
    const change = grant.agent === agent ? { kind: 'operation', next: grant } : bindChange(grant, registry, agent);
    return op ? withOperation(change, op) : change;
  });
  if (failure) throw failure;
  return result;
}
const bind = (dir, seen, agent) => begin(dir, seen, agent);
const operationsOf = grant => grant.inFlight ?? {};
// Toglie le operazioni scelte. Ritorna quante ne ha tolte; una conclusione ripetuta o tardiva non scrive nulla.
function removeOperations(dir, select) {
  if (!select(readGrant(dir)).length) return 0;
  let removed;
  transition(dir, grant => {
    const ids = select(grant);
    removed = ids.length;
    if (!removed) return null;
    const { inFlight, ...rest } = grant;
    const left = Object.entries(inFlight).filter(([id]) => !ids.includes(id));
    return { kind: 'operation', next: left.length ? { ...rest, inFlight: Object.fromEntries(left) } : rest };
  }, { timeoutMs: COMPLETE_WAIT_MS });
  return removed;
}
function complete(dir, { agent, toolUseId }) {
  return removeOperations(dir, grant => (grant?.agent === agent && Object.hasOwn(operationsOf(grant), toolUseId) ? [toolUseId] : [])) === 1;
}
// Primitiva isolata: il chiamante deve autenticare evento e identità fuori da
// questo modulo. Il controllo della decisione e la mutazione sono atomici.
// Gli ID conclusi restano nel grant fino alla sua chiusura: niente riuso.
function hostOperation(dir, expected, action, operation) {
  const validId = value => typeof value === 'string' && /^[A-Za-z0-9_:.-]{1,128}$/.test(value);
  const exact = (obj, names) => obj && typeof obj === 'object' && !Array.isArray(obj) && Object.keys(obj).sort().join() === names.sort().join();
  if (!exact(expected, ['grantId', 'generation', 'revision', 'requestId', 'decisionDigest', 'agent']) ||
      !validId(expected.grantId) || !validId(expected.requestId) || !validId(expected.agent) ||
      typeof expected.generation !== 'string' || !/^[1-9]\d{0,18}$/.test(expected.generation) ||
      !Number.isSafeInteger(expected.revision) || expected.revision < 0 || !/^[a-f0-9]{64}$/.test(expected.decisionDigest) ||
      !['begin', 'complete'].includes(action) || !exact(operation, action === 'begin' ? ['id', 'tool', 'kind', 'path'] : ['id']) ||
      !validId(operation.id) || (action === 'begin' && (!['Edit', 'Write'].includes(operation.tool) || operation.kind !== 'edit' || typeof operation.path !== 'string' || !operation.path || operation.path.length > 1024 || /[\\\x00-\x1f]/.test(operation.path) || operation.path.split('/').some(part => !part || part === '.' || part === '..') || /^\.git(?:\/|$)/i.test(operation.path) || /^\.claude\/(?:routing|hooks)(?:\/|$)/i.test(operation.path))))
    throw new StateError('FV_MEDIATION_INVALID', 'Operazione host non valida.');
  return transition(dir, grant => {
    if (!grant || grant.schemaVersion !== 3 || grant.phase !== 'BOUND' || grant.revoked ||
        grant.id !== expected.grantId || grant.generation !== expected.generation || grant.revision !== expected.revision ||
        grant.requestId !== expected.requestId || grant.agent !== expected.agent ||
        require('./formal/config.cjs').digestOf(grant.admission) !== expected.decisionDigest)
      throw new StateError('FV_STALE', 'Grant host assente o diverso.');
    // Il riferimento amministrativo viene ricostruito mentre il lock è detenuto;
    // nessun verificatore o elenco di ambito può arrivare dal chiamante.
    const authority = require('./formal/admission.cjs').revalidateProtectedReference(grant.admission);
    const host = authority.host;
    if (!host?.root || path.resolve(stateDir(host.root)) !== path.resolve(dir) || host.reviewId !== grant.id ||
        host.identity?.session !== grant.session || host.identity?.requestId !== grant.requestId ||
        host.identity?.requestDigest !== grant.requestDigest)
      throw new StateError('FV_ADMISSION_MISMATCH', 'Riferimento host diverso dal grant.');
    if (action === 'begin') {
      const planFile = path.join(dir, grant.id, 'plan.json');
      const parsed = parseStrictJson(fs.readFileSync(planFile, 'utf8'));
      if (!parsed.ok || !Array.isArray(parsed.value?.files) || !parsed.value.files.includes(operation.path))
        throw new StateError('FV_MEDIATION_SCOPE', 'Percorso non attestato nel piano.');
      // Reject links, including intermediate links, even when they resolve inside the worktree.
      const root = fs.realpathSync(host.root);
      let currentPath = root;
      for (const part of operation.path.split('/')) {
        currentPath = path.join(currentPath, part);
        try { if (fs.lstatSync(currentPath).isSymbolicLink()) throw new StateError('FV_MEDIATION_SCOPE', 'Link non ammesso.'); }
        catch (error) { if (error.code !== 'ENOENT') throw error; }
      }
    }
    const history = grant.hostOperations ?? {}, current = grant.inFlight ?? {};
    if (action === 'begin') {
      if (Object.hasOwn(history, operation.id) || Object.hasOwn(current, operation.id)) throw new StateError('FV_MEDIATION_REPLAY', 'Operazione già osservata.');
      if (Object.keys(history).length >= 512 || Object.keys(current).length >= IN_FLIGHT_LIMIT) throw new StateError('FV_LIMIT', 'Limite operazioni host.');
      return { kind: 'operation', next: { ...grant, hostOperations: { ...history, [operation.id]: 'active' },
        inFlight: { ...current, [operation.id]: { tool: operation.tool, kind: operation.kind, at: new Date().toISOString() } } } };
    }
    if (history[operation.id] !== 'active' || !Object.hasOwn(current, operation.id))
      throw new StateError('FV_MEDIATION_REPLAY', 'Operazione assente o già conclusa.');
    const { [operation.id]: removed, ...remaining } = current;
    const { inFlight, ...rest } = grant;
    return { kind: 'operation', next: { ...rest, ...(Object.keys(remaining).length ? { inFlight: remaining } : {}), hostOperations: { ...history, [operation.id]: 'done' } } };
  });
}
// Worker o sessione terminati: nessun loro strumento è ancora in corso. La delega resta aperta per la ripresa e la revisione.
function reconcile(dir, { agent, session }) {
  const owns = grant => Boolean(grant) && (grant.agent === agent || grant.session === session);
  return removeOperations(dir, grant => (owns(grant) ? Object.keys(operationsOf(grant)) : []));
}
// ---- Processi dei test mirati e chiusura ordinata ----
const processIdentity = pid => ({ pid, host: hostId(), startId: startIdOf(pid), at: new Date().toISOString() });
// Vero solo se il pid è ancora il processo registrato: prima di fermarlo si esclude un pid riusato da altri.
const sameProcess = proc => proc.host === hostId() && proc.startId !== null && startIdOf(proc.pid) === proc.startId;
function updateProcesses(dir, id, change) {
  return transition(dir, grant => {
    if (grant?.id !== id || grant.generation === LEGACY) return null;
    const { procs, ...rest } = grant;
    const next = change({ ...procs });
    return { kind: 'operation', next: Object.keys(next).length ? { ...rest, procs: next } : rest };
  }, { timeoutMs: COMPLETE_WAIT_MS });
}
const trackProcess = (dir, id, runId, pid) => updateProcesses(dir, id, procs => ({ ...procs, [runId]: processIdentity(pid) }));
const untrackProcess = (dir, id, runId) => updateProcesses(dir, id, ({ [runId]: ended, ...procs }) => procs);
const pendingOf = grant => (grant ? [...Object.keys(operationsOf(grant)), ...Object.keys(grant.procs ?? {})] : []);
function revokeChange(grant, registry) {
  if (!grant || grant.revoked) return null;
  if (grant.generation === LEGACY) throw uncertain('Delega precedente: revoca non verificabile.');
  return { kind: 'drain', requestId: grant.requestId, next: { ...grant, phase: 'DRAINING', revoked: true, revision: grant.revision + 1 }, registry };
}
function revoke(dir) { return transition(dir, revokeChange); }
function closing(dir, id) {
  return transition(dir, grant => {
    if (grant?.id !== id || grant.phase === 'DRAINING') return null;
    if (grant.generation === LEGACY) throw uncertain('Delega di una versione precedente: chiudila in modalità osservazione.');
    return { kind: 'drain', requestId: grant.requestId, next: { ...grant, phase: 'DRAINING', revision: grant.revision + 1 }, registry: readRegistry(dir) };
  });
}
function waitIdle(dir, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (pendingOf(readGrant(dir)).length) {
    if (Date.now() >= deadline) return false;
    sleep(DRAIN_POLL_MS);
  }
  return true;
}
function suspend(dir) {
  const target = files(dir);
  return withLock(target.lock, stillMine => {
    const registry = readRegistry(dir);
    writeAtomic(target.registry, canonicalize({ ...registry, suspended: { generation: registry.lastGeneration, stamp: currentStamp(dir), reason: 'drain' } }), stillMine);
    return registry.lastGeneration;
  });
}
// Attende la fine di operazioni e processi della delega. stop(proc) ferma un gruppo e ritorna 'cessato' solo con la prova.
// Senza prova la delega resta sospesa: nessun rilascio anticipato.
function drain(dir, id, { timeoutMs, stop, settleMs = SETTLE_WAIT_MS }) {
  if (closing(dir, id)?.id !== id || waitIdle(dir, timeoutMs)) return { drained: true };
  for (const [runId, proc] of Object.entries(readGrant(dir).procs ?? {})) if (stop(proc) === 'cessato') untrackProcess(dir, id, runId);
  if (waitIdle(dir, settleMs)) return { drained: true };
  throw uncertain('Cessazione dei processi non dimostrata: la delega è sospesa; controlla i processi, poi esegui ' + RESUME + suspend(dir) + '.');
}
// Chiude la delega del piano dopo avere salvato l'esito con persist, nella stessa sezione. Ritorna la delega chiusa o null.
function release(dir, id, persist = () => {}) {
  let closed = null;
  transition(dir, (grant, registry) => {
    if (grant?.id === id && grant.revoked && pendingOf(grant).length) throw new StateError('FV_BUSY', 'La delega revocata ha operazioni ancora in corso.');
    persist();
    if (grant?.id !== id) return null;
    closed = grant;
    return { kind: 'release', requestId: grant.requestId ?? LEGACY, next: null, registry: retire(registry, grant.agent, grant.generation) };
  }, { afterCommit: (before, change, result, stillMine) => {
    if (change?.kind === 'release') require('./formal/dispatch-state.cjs').confirmRelease(dir, before, stillMine);
  } });
  return closed;
}
// Chi conferma la ripresa dichiara conclusi operazioni e processi rimasti in sospeso.
function settled({ inFlight, procs, ...grant }) {
  let phase = grant.agent ? 'BOUND' : 'OPEN';
  if (grant.revoked) phase = 'DRAINING';
  return { ...grant, phase };
}
// Ripresa voluta da una persona: tiene la delega se è leggibile, altrimenti la mette da parte.
function resume(dir, generation) {
  const target = files(dir);
  return withLock(target.lock, stillMine => {
    settleIntent(dir, stillMine);
    const registry = readRegistry(dir);
    if (!registry.suspended) throw Error('Nessuna sospensione da riprendere.');
    if (registry.suspended.generation !== generation) throw Error('Generazione sbagliata: quella sospesa è ' + registry.suspended.generation + '.');
    const stamp = currentStamp(dir);
    if (stamp === 'illeggibile') fs.renameSync(target.active, target.active + '.' + randomUUID() + '.scartato');
    resumeAdmission(dir, stillMine);
    const grant = readGrant(dir);
    if (grant && grant.generation !== LEGACY) writeAtomic(target.active, canonicalize(settled(grant)), stillMine);
    writeAtomic(target.registry, canonicalize({ ...registry, suspended: null }), stillMine);
    appendRecord(target.journal, { kind: 'resume', before: stamp, after: stamp, outcome: 'committed' });
    return { resumed: true, grant: readGrant(dir) };
  });
}
const status = dir => ({ grant: currentStamp(dir) === 'illeggibile' ? 'illeggibile' : readGrant(dir), suspended: readRegistry(dir).suspended, lastGeneration: readRegistry(dir).lastGeneration });

function stateDir(root) {
  const result = spawnSync('git', ['rev-parse', '--absolute-git-dir'], { cwd: root, encoding: 'utf8', windowsHide: true });
  if (result.status !== 0) throw Error('Repository Git non trovato.');
  return path.join(result.stdout.trim(), 'claude-routing-work');
}
function main(args, root) {
  const [action, flag, generation] = args;
  if (action === 'status' && args.length === 1) return status(stateDir(root));
  if (action === 'resume' && flag === '--confirm' && args.length === 3) return resume(stateDir(root), generation);
  throw Error('Uso: node .claude/routing/state.cjs status | resume --confirm <generazione>');
}
if (require.main === module) {
  try { console.log(JSON.stringify(main(process.argv.slice(2), process.env.CLAUDE_PROJECT_DIR || process.cwd()), null, 2)); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { hostOperation, StateError, LOCK_WAIT_MS, IN_FLIGHT_LIMIT, JOURNAL_LIMIT, RETIRED_LIMIT, withLock, writeAtomic, stateDir, readGrant, readRegistry, transition, authorize, begin, bind, complete, reconcile, trackProcess, untrackProcess, sameProcess, pendingOf, revoke, drain, release, resume, status, main };
