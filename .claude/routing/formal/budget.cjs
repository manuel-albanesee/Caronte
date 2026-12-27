'use strict';
// Registro preventivo dei token di una sessione (F07): consumato C più prenotato R più nuova quota q resta entro il limite L.
// Le transizioni sono funzioni pure sullo snapshot; il disco si tocca solo in update, sotto il lock del registro.
// Il registro contiene solo hash e numeri. Nessun tetto reale del provider: il limite vale per le prenotazioni.
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { parseStrictJson, canonicalize, loadPolicy } = require('./config.cjs');
const state = require('../state.cjs');

const SCHEMA = 1;
const KEEP_CLOSED = 256;
const MAX_BYTES = 8 * 1024 * 1024;
const DAY = 86400000;
const OPEN = ['held', 'unknown'];
const EVIDENCE = ['misurato', 'stimato'];
const KIND_SHARE = { delega: 1, continuazione: 2 };

class BudgetError extends Error {
  constructor(code, message) { super(message + ' (' + code + ')'); this.code = code; }
}
const hash = (...parts) => createHash('sha256').update(parts.join('\0')).digest('hex').slice(0, 32);
const runKey = session => hash('run', session).slice(0, 16);
const idOf = (run, requestId) => hash('richiesta', run, requestId);
const isCount = value => Number.isSafeInteger(value) && value >= 0;
const quotaFor = (config, kind) => Math.max(1, Math.floor(config.budgetLimitTokens / (config.budgetSlots * KIND_SHARE[kind])));

// ---- Transizioni pure ----
const emptyLedger = (run, limit) => ({
  schemaVersion: SCHEMA, run, limit, consumed: 0, reserved: 0, suspended: null, revision: 0,
  records: {}, samples: {}, compacted: { records: 0, consumed: 0 },
});
const total = (records, value) => records.reduce((sum, record) => sum + value(record), 0);
const isOpen = record => OPEN.includes(record.phase);
const INVARIANTS = {
  'consumo contabilizzato': (ledger, records) => ledger.consumed === ledger.compacted.consumed + total(records.filter(r => r.phase === 'settled'), r => r.used),
  'prenotato contabilizzato': (ledger, records) => ledger.reserved === total(records.filter(isOpen), r => r.quota),
  'valori non negativi': (ledger, records) => [ledger.limit, ledger.consumed, ledger.reserved, ...records.map(r => r.quota)].every(isCount),
  'entro il limite': ledger => Boolean(ledger.suspended) || ledger.consumed + ledger.reserved <= ledger.limit,
  'chiusura con consumo osservato': (ledger, records) => records.every(r => (r.phase === 'settled' ? isCount(r.used) : r.used === null)),
};
// Nomi degli invarianti violati: vuoto se il registro è coerente.
function audit(ledger) {
  const records = Object.values(ledger.records);
  return Object.entries(INVARIANTS).filter(([, holds]) => !holds(ledger, records)).map(([name]) => name);
}
// Oltre il limite le ammissioni restano sospese, qualunque sia la causa.
const excessOf = ({ limit, consumed, reserved }) => (consumed + reserved > limit ? { id: null, used: consumed + reserved, quota: limit } : null);
const withRecord = (ledger, id, record, change = {}) => ({ ...ledger, ...change, records: { ...ledger.records, [id]: record } });
const unchanged = (ledger, outcome) => ({ ledger, outcome });

function refusalOf(ledger, quota) {
  if (ledger.suspended) return 'suspended';
  return ledger.consumed + ledger.reserved + quota > ledger.limit ? 'denied' : null;
}
// Con enforce una quota eccedente è negata; altrimenti si registra a quota zero, così il consumo resta osservabile.
function reserve(ledger, { id, digest, kind, quota, at }, { enforce }) {
  const known = ledger.records[id];
  if (known) return unchanged(ledger, known.digest === digest ? 'idempotent' : 'conflict');
  if (!isCount(quota)) return unchanged(ledger, 'denied');
  const reason = refusalOf(ledger, quota);
  if (reason && enforce) return unchanged(ledger, reason);
  const held = reason ? 0 : quota;
  const record = { kind, digest, quota: held, phase: 'held', used: null, evidence: null, duplicates: 0, agent: null, at };
  return { ledger: withRecord(ledger, id, record, { reserved: ledger.reserved + held }), outcome: reason ? 'would-deny' : 'accepted' };
}
// Un messaggio già contato da un'altra prenotazione non si addebita di nuovo.
function measure(ledger, id, samples) {
  const unique = new Map(samples.map(sample => [hash('messaggio', sample.key), sample.tokens]));
  const mine = [...unique].filter(([key]) => (ledger.samples[key] ?? id) === id);
  return { tokens: total(mine, ([, tokens]) => tokens), keys: mine.map(([key]) => key), duplicates: samples.length - mine.length };
}
const usable = (evidence, samples) => EVIDENCE.includes(evidence) && samples.length > 0 && samples.every(sample => isCount(sample.tokens));
// Una stima non può liberare quota: vale almeno quanto prenotato.
const usedBy = (record, evidence, tokens) => (evidence === 'stimato' ? Math.max(tokens, record.quota) : tokens);
// Chi ha una prenotazione sfora la sua quota; un consumo senza prenotazione sfora solo il limite totale.
const overran = (record, used, committed, limit) => used > record.quota && (record.kind !== 'libero' || committed > limit);
function settle(ledger, { id, evidence, samples }) {
  const record = ledger.records[id];
  if (!record || record.phase === 'cancelled') return unchanged(ledger, 'denied');
  if (!usable(evidence, samples)) return unchanged(ledger, 'denied');
  const { tokens, keys, duplicates } = measure(ledger, id, samples);
  const used = usedBy(record, evidence, tokens);
  if (record.phase === 'settled') return unchanged(ledger, record.used === used ? 'idempotent' : 'conflict');
  const consumed = ledger.consumed + used, reserved = ledger.reserved - record.quota;
  const over = overran(record, used, consumed + reserved, ledger.limit);
  const suspended = ledger.suspended ?? (over ? { id, used, quota: record.quota } : null);
  const owned = Object.fromEntries(keys.map(key => [key, id]));
  const next = withRecord(ledger, id, { ...record, phase: 'settled', used, evidence, duplicates }, { consumed, reserved, suspended, samples: { ...ledger.samples, ...owned } });
  return { ledger: next, outcome: over ? 'overrun' : 'settled' };
}
// Il tempo scaduto non prova che il lavoro non sia partito: la quota resta trattenuta.
function markUnknown(ledger, { id }) {
  const record = ledger.records[id];
  if (record?.phase !== 'held') return unchanged(ledger, 'idempotent');
  return { ledger: withRecord(ledger, id, { ...record, phase: 'unknown' }), outcome: 'unknown' };
}
// proven: chi chiama sa che la richiesta non è mai partita.
function cancel(ledger, { id, proven }) {
  const record = ledger.records[id];
  if (record?.phase === 'cancelled') return unchanged(ledger, 'idempotent');
  if (!proven || !record || !isOpen(record)) return unchanged(ledger, 'denied');
  return { ledger: withRecord(ledger, id, { ...record, phase: 'cancelled' }, { reserved: ledger.reserved - record.quota }), outcome: 'cancelled' };
}
// Consumo senza prenotazione: si addebita per intero con quota zero. Solo messaggi non ancora contati.
function charge(ledger, { agent = null, evidence, samples, at }) {
  const fresh = samples.filter(sample => !Object.hasOwn(ledger.samples, hash('messaggio', sample.key)));
  if (!fresh.length) return unchanged(ledger, 'idempotent');
  const id = hash('libero', ...fresh.map(sample => sample.key));
  const record = { kind: 'libero', digest: id, quota: 0, phase: 'held', used: null, evidence: null, duplicates: 0, agent: agent && hash('agente', agent), at };
  return settle(withRecord(ledger, id, record), { id, evidence, samples: fresh });
}
// Il consumo di un worker già addebitato senza prenotazione passa alla sua prenotazione, appena si conosce il legame.
function adopt(ledger, id, freeId) {
  const free = ledger.records[freeId], record = ledger.records[id];
  const { [freeId]: moved, ...records } = ledger.records;
  const used = usedBy(record, free.evidence, free.used);
  const consumed = ledger.consumed - free.used + used, reserved = ledger.reserved - record.quota;
  const kept = ledger.suspended?.id === freeId ? null : ledger.suspended;
  const own = used > record.quota ? { id, used, quota: record.quota } : null;
  return {
    ledger: {
      // Altri consumi possono tenere il totale oltre il limite anche se questo rientra nella sua quota.
      ...ledger, consumed, reserved, suspended: kept ?? own ?? excessOf({ limit: ledger.limit, consumed, reserved }),
      samples: Object.fromEntries(Object.entries(ledger.samples).map(([key, owner]) => [key, owner === freeId ? id : owner])),
      records: { ...records, [id]: { ...record, phase: 'settled', used, evidence: free.evidence, duplicates: free.duplicates, agent: free.agent } },
    },
    outcome: used > record.quota ? 'overrun' : 'settled',
  };
}
// Lega la prenotazione al suo worker: il consumo può essere già arrivato oppure arriverà alla fine.
function attach(ledger, { id, agent }) {
  const record = ledger.records[id], key = hash('agente', agent);
  if (!record || !isOpen(record) || record.agent) return unchanged(ledger, 'idempotent');
  const free = Object.entries(ledger.records).find(([, r]) => r.kind === 'libero' && r.agent === key);
  if (free) return adopt(ledger, id, free[0]);
  return { ledger: withRecord(ledger, id, { ...record, agent: key }), outcome: 'attached' };
}
// Fine di un worker: il consumo va alla sua prenotazione se è nota, altrimenti si addebita senza prenotazione.
function finish(ledger, { agent, id = null, evidence, samples, at }) {
  const key = hash('agente', agent);
  const owned = id && ledger.records[id] ? id : Object.keys(ledger.records).find(name => ledger.records[name].agent === key && isOpen(ledger.records[name]));
  const target = owned && isOpen(ledger.records[owned]) ? owned : null;
  if (!samples.length) return target ? markUnknown(ledger, { id: target }) : unchanged(ledger, 'idempotent');
  return target ? settle(ledger, { id: target, evidence, samples }) : charge(ledger, { agent, evidence, samples, at });
}
// Prenotazioni rimaste senza delega dopo il tempo di grazia: diventano incerte, mai libere.
function reconcile(ledger, { openIds, before }) {
  const lost = Object.entries(ledger.records).filter(([id, r]) => r.phase === 'held' && !r.agent && r.at < before && !openIds.includes(id));
  const next = lost.reduce((current, [id]) => markUnknown(current, { id }).ledger, ledger);
  return { ledger: next, outcome: lost.length ? 'unknown' : 'idempotent' };
}
// I record chiusi più vecchi confluiscono in un totale: C, R e i messaggi già contati restano.
function compact(ledger) {
  const closed = Object.entries(ledger.records).filter(([, r]) => !isOpen(r)).sort((a, b) => a[1].at - b[1].at);
  const old = closed.slice(0, Math.max(0, closed.length - KEEP_CLOSED));
  if (!old.length) return ledger;
  const gone = new Set(old.map(([id]) => id));
  return {
    ...ledger, records: Object.fromEntries(Object.entries(ledger.records).filter(([id]) => !gone.has(id))),
    compacted: { records: ledger.compacted.records + old.length, consumed: ledger.compacted.consumed + total(old, ([, r]) => r.used ?? 0) },
  };
}
function summarize(ledger) {
  const records = Object.values(ledger.records);
  const measured = records.filter(r => r.evidence === 'misurato' && r.kind !== 'libero');
  const count = test => records.filter(test).length;
  return {
    limit: ledger.limit, consumed: ledger.consumed, reserved: ledger.reserved, residual: ledger.limit - ledger.consumed - ledger.reserved,
    deviation: total(measured, r => r.quota - r.used), suspended: ledger.suspended,
    records: {
      aperte: count(r => r.phase === 'held'), incerte: count(r => r.phase === 'unknown'), annullate: count(r => r.phase === 'cancelled'),
      misurate: count(r => r.evidence === 'misurato'), stimate: count(r => r.evidence === 'stimato'),
      duplicati: total(records, r => r.duplicates), compattate: ledger.compacted.records,
    },
    capability: { limitePrenotazioni: true, tettoProvider: false },
  };
}

// ---- Disco ----
function ledgerDir(root) {
  const args = ['rev-parse', '--git-common-dir'];
  const result = state.gitRead(() => spawnSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true }), args);
  if (result.status !== 0) throw new BudgetError('BUDGET_UNCERTAIN', 'Repository Git non trovato: registro budget non disponibile.');
  return path.join(path.resolve(root, result.stdout.trim()), 'caronte-budget');
}
const uncertain = reason => new BudgetError('BUDGET_UNCERTAIN', 'Registro budget illeggibile o incoerente (' + reason + ')');
function parseLedger(text, run) {
  const parsed = parseStrictJson(text, { maxBytes: MAX_BYTES, maxDepth: 5 });
  if (!parsed.ok || parsed.value?.schemaVersion !== SCHEMA || parsed.value.run !== run) throw uncertain('formato');
  let violated;
  try { violated = audit(parsed.value); } catch { throw uncertain('formato'); }
  if (violated.length) throw uncertain(violated.join(', '));
  return parsed.value;
}
function load(file, run) {
  return fs.existsSync(file) ? parseLedger(fs.readFileSync(file, 'utf8'), run) : null;
}
function removeOld(dir, retentionDays, now) {
  for (const name of fs.readdirSync(dir)) {
    const file = path.join(dir, name);
    if (name.endsWith('.json') && fs.statSync(file).mtimeMs < now - retentionDays * DAY) fs.rmSync(file, { force: true });
  }
}
// Applica una transizione allo snapshot sotto lock. Ritorna { outcome, summary }; senza cambiamenti non scrive.
function update(root, session, config, change) {
  const run = runKey(session), dir = ledgerDir(root), file = path.join(dir, run + '.json');
  return state.withLock(file + '.lock', stillMine => {
    const stored = load(file, run);
    if (!stored) removeOld(dir, config.auditRetentionDays, Date.now());
    const base = stored ?? emptyLedger(run, config.budgetLimitTokens);
    // Un limite più basso vale subito; con impegni già oltre il nuovo limite le ammissioni si sospendono.
    const limit = Math.min(base.limit, config.budgetLimitTokens);
    const current = { ...base, limit, suspended: base.suspended ?? excessOf({ ...base, limit }) };
    const { ledger, outcome } = change(current, run);
    if (ledger !== current || limit !== base.limit) {
      state.writeAtomic(file, canonicalize({ ...compact(ledger), revision: base.revision + 1 }), stillMine);
    }
    return { outcome, summary: summarize(ledger) };
  }, { timeoutMs: config.lockWaitMs });
}
function read(root, session) {
  const run = runKey(session);
  const ledger = load(path.join(ledgerDir(root), run + '.json'), run);
  return ledger && summarize(ledger);
}

// ---- Ammissione ----
const DENIAL = {
  denied: (quota, s) => new BudgetError('BUDGET_DENIED', 'Budget della sessione superato: consumo ' + s.consumed + ' + prenotato ' + s.reserved + ' + quota ' + quota + ' oltre il limite ' + s.limit + '. Chiudi o riconcilia le deleghe aperte prima di delegare.'),
  suspended: (quota, s) => new BudgetError('BUDGET_SUSPENDED', 'Ammissioni sospese: consumati ' + s.suspended.used + ' token su ' + s.suspended.quota + '. Il consumo è registrato per intero; per continuare apri una nuova sessione.'),
  conflict: () => new BudgetError('BUDGET_CONFLICT', 'Prenotazione già registrata con contenuto diverso: prepara una nuova delega.'),
};
// Prenota la quota di una delega o di una continuazione. In modalità reserve lancia se non è ammessa; in report ritorna
// un avviso e non nega mai.
function admit(root, { session, requestId, requestDigest, kind }, config) {
  const enforce = config.budgetMode === 'reserve', quota = quotaFor(config, kind);
  const request = run => ({ id: idOf(run, requestId), digest: hash('contenuto', requestDigest, kind), kind, quota, at: Date.now() });
  let result;
  try { result = update(root, session, config, (ledger, run) => reserve(ledger, request(run), { enforce })); } catch (error) {
    if (enforce) throw error;
    return { outcome: 'uncertain', warning: 'Budget (report): registro non aggiornato. ' + error.message };
  }
  if (enforce && DENIAL[result.outcome]) throw DENIAL[result.outcome](quota, result.summary);
  const warning = result.outcome === 'would-deny' ? 'Budget (report): questa prenotazione supererebbe il limite di ' + result.summary.limit + ' token; nessun diniego.' : null;
  return { ...result, warning };
}

const configOf = root => loadPolicy({ root }).effective;
// Un errore con un motivo noto prova che l'azione non è partita; ogni altro esito resta incerto e trattiene la quota.
const refused = error => !error.code || (String(error.code).startsWith('FV_') && error.code !== 'FV_UNCERTAIN');
// Il registro non deve cambiare l'esito di un'azione già decisa: un suo errore qui lascia la quota trattenuta.
function quietly(action) {
  try { return action(); } catch { return null; }
}
// Prenota, poi esegue l'azione fuori dal lock del registro. Un'azione rifiutata annulla solo la prenotazione appena creata.
function guarded(root, request, action, config = configOf(root)) {
  if (config.mode === 'off') return { value: action(), warning: null };
  const booking = admit(root, request, config);
  try { return { value: action(), warning: booking.warning }; } catch (error) {
    const created = booking.outcome === 'accepted' || booking.outcome === 'would-deny';
    if (created) {
      quietly(() => update(root, request.session, config, (ledger, run) => {
        const id = idOf(run, request.requestId);
        return refused(error) ? cancel(ledger, { id, proven: true }) : markUnknown(ledger, { id });
      }));
    }
    throw error;
  }
}
// Registra un consumo o un legame osservato dagli hook. change(ledger, idOf) usa le transizioni pure.
function observe(root, session, change, config = configOf(root)) {
  if (config.mode === 'off') return null;
  return update(root, session, config, (ledger, run) => change(ledger, requestId => idOf(run, requestId)));
}
// Registri di tutte le sessioni recenti, dal più nuovo. Uno illeggibile è segnalato, mai nascosto.
function readAll(root) {
  const dir = ledgerDir(root);
  if (!fs.existsSync(dir)) return [];
  const names = fs.readdirSync(dir).filter(name => name.endsWith('.json'));
  const rows = names.map(name => {
    const file = path.join(dir, name), run = name.slice(0, -5), at = fs.statSync(file).mtimeMs;
    try { return { run, at, ...summarize(load(file, run)) }; } catch (error) { return { run, at, error: error.message }; }
  });
  return rows.sort((a, b) => b.at - a.at);
}
const CAP = 'Nessun tetto reale del provider: il limite vale per le prenotazioni, non per ogni chiamata al modello.';
function render(rows) {
  if (!rows.length) return 'Budget: nessuna sessione registrata.\n' + CAP;
  return [...rows.map(row => 'Sessione ' + row.run + ': ' + (row.error ?? 'limite ' + row.limit + ', consumo ' + row.consumed + ', impegni ' + row.reserved
    + ', residuo ' + row.residual + ', scostamento ' + row.deviation + (row.suspended ? ', ammissioni sospese' : '')
    + '; prenotazioni aperte ' + row.records.aperte + ', incerte ' + row.records.incerte)), CAP].join('\n');
}

module.exports = {
  charge, finish, configOf, guarded, observe, readAll, render, BudgetError, KEEP_CLOSED, runKey, idOf, hash, quotaFor, emptyLedger, audit, reserve, settle, markUnknown, cancel, attach, reconcile,
  compact, summarize, ledgerDir, update, read, admit,
};
