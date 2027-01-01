'use strict';
// Registro budget (F07 T17): transizioni pure sullo snapshot e registro su disco sotto lock.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const B = require('../.claude/routing/formal/budget.cjs');

const BUDGET = require.resolve('../.claude/routing/formal/budget.cjs');
const DAY = 86400000;
const dirs = [];
process.on('exit', () => dirs.forEach(dir => fs.rmSync(dir, { recursive: true, force: true })));
const tmp = () => {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'budget-')));
  dirs.push(dir);
  return dir;
};
const git = (cwd, ...args) => {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
};
const repo = () => { const root = tmp(); git(root, 'init', '-q'); return root; };
const cfg = (over = {}) => ({ budgetMode: 'reserve', budgetLimitTokens: 100000, budgetSlots: 4, lockWaitMs: 5000, auditRetentionDays: 14, ...over });
const ask = (root, session, requestId, over = {}, config = cfg()) =>
  B.admit(root, { session, requestId, requestDigest: 'c-' + requestId, kind: 'delega', ...over }, config);
const fileOf = (root, session) => path.join(B.ledgerDir(root), B.runKey(session) + '.json');
const idIn = (session, requestId) => B.idOf(B.runKey(session), requestId);
const fails = code => error => error instanceof B.BudgetError && error.code === code;

// Snapshot puri.
const L0 = (limit = 100000) => B.emptyLedger('run', limit);
const hold = (ledger, id, quota, over = {}) =>
  B.reserve(ledger, { id, digest: 'd-' + id, kind: 'delega', quota, at: 1000, ...over }, { enforce: true });
const take = (ledger, id, quota, over) => {
  const result = hold(ledger, id, quota, over);
  assert.equal(result.outcome, 'accepted');
  return result.ledger;
};
const pay = (ledger, id, tokens, evidence = 'misurato', key = id) => B.settle(ledger, { id, evidence, samples: [{ key, tokens }] });

// Stato base: a saldata a 20000, b trattenuta a 50000.
const base = () => take(pay(take(L0(), 'a', 20000), 'a', 20000).ledger, 'b', 50000);

test('F07 T17: con limite 100000, consumo 20000 e prenotato 50000 passa una sola di due richieste da 20000', () => {
  const ledger = base();
  assert.equal(ledger.consumed, 20000);
  assert.equal(ledger.reserved, 50000);
  const first = hold(ledger, 'c', 20000);
  assert.equal(first.outcome, 'accepted');
  assert.equal(first.ledger.reserved, 70000);
  const second = hold(first.ledger, 'd', 20000);
  assert.equal(second.outcome, 'denied');
  assert.equal(second.ledger, first.ledger);
  assert.deepEqual(B.audit(first.ledger), []);
  // Al limite esatto passa, un token oltre no.
  assert.equal(hold(ledger, 'e', 30000).outcome, 'accepted');
  assert.equal(hold(ledger, 'e', 30001).outcome, 'denied');
});

test('F07 T17: dopo il saldo a 12000 il totale è 82000 e una nuova quota da 20000 resta negata', () => {
  const ledger = take(base(), 'c', 20000);
  const settled = pay(ledger, 'c', 12000);
  assert.equal(settled.outcome, 'settled');
  assert.equal(settled.ledger.consumed, 32000);
  assert.equal(settled.ledger.reserved, 50000);
  const summary = B.summarize(settled.ledger);
  assert.equal(summary.consumed + summary.reserved, 82000);
  assert.equal(summary.residual, 18000);
  assert.equal(summary.deviation, 8000);
  const denied = hold(settled.ledger, 'd', 20000);
  assert.equal(denied.outcome, 'denied');
  assert.equal(denied.ledger, settled.ledger);
  assert.equal(hold(settled.ledger, 'd', 18000).outcome, 'accepted');
});

test('F07 T17: report registra a quota zero, avvisa e non nega mai', () => {
  const ledger = base();
  const result = B.reserve(ledger, { id: 'x', digest: 'd', kind: 'delega', quota: 60000, at: 5 }, { enforce: false });
  assert.equal(result.outcome, 'would-deny');
  assert.equal(result.ledger.reserved, 50000);
  assert.deepEqual(result.ledger.records.x, { kind: 'delega', digest: 'd', quota: 0, phase: 'held', used: null, evidence: null, duplicates: 0, agent: null, at: 5 });
  assert.deepEqual(B.audit(result.ledger), []);
  // Il consumo di un record a quota zero resta osservabile.
  const paid = pay(result.ledger, 'x', 5000);
  assert.equal(paid.ledger.consumed, 25000);
  // Con ammissioni sospese report non nega: registra a quota zero.
  const suspended = pay(take(L0(), 'a', 1000), 'a', 1500).ledger;
  const after = B.reserve(suspended, { id: 'n', digest: 'd', kind: 'delega', quota: 10, at: 6 }, { enforce: false });
  assert.equal(after.outcome, 'would-deny');
  assert.equal(after.ledger.records.n.quota, 0);

  const root = repo();
  const config = cfg({ budgetMode: 'report', budgetLimitTokens: 10000, budgetSlots: 1 });
  const first = ask(root, 's', 'r1', {}, config);
  assert.equal(first.outcome, 'accepted');
  assert.equal(first.warning, null);
  const second = ask(root, 's', 'r2', {}, config);
  assert.equal(second.outcome, 'would-deny');
  assert.equal(second.warning, 'Budget (report): questa prenotazione supererebbe il limite di 10000 token; nessun diniego.');
  assert.equal(second.summary.reserved, 10000);
  assert.equal(second.summary.records.aperte, 2);
  assert.throws(() => ask(root, 's', 'r3', {}, cfg({ budgetLimitTokens: 10000, budgetSlots: 1 })), fails('BUDGET_DENIED'));
});

test('F07 T17: stessa richiesta ripetuta non addebita; contenuto diverso è conflitto', () => {
  const ledger = take(L0(), 'a', 1000);
  const again = hold(ledger, 'a', 1000);
  assert.equal(again.outcome, 'idempotent');
  assert.equal(again.ledger, ledger);
  const other = B.reserve(ledger, { id: 'a', digest: 'altro', kind: 'delega', quota: 1000, at: 1 }, { enforce: true });
  assert.equal(other.outcome, 'conflict');
  assert.equal(other.ledger, ledger);

  const root = repo();
  const first = ask(root, 's', 'r1');
  assert.equal(first.summary.reserved, 25000);
  const file = fileOf(root, 's');
  const before = fs.readFileSync(file, 'utf8');
  const repeated = ask(root, 's', 'r1');
  assert.equal(repeated.outcome, 'idempotent');
  assert.equal(repeated.summary.reserved, 25000);
  assert.equal(fs.readFileSync(file, 'utf8'), before);
  assert.throws(() => ask(root, 's', 'r1', { requestDigest: 'altro' }), fails('BUDGET_CONFLICT'));
  assert.throws(() => ask(root, 's', 'r1', { kind: 'continuazione' }), fails('BUDGET_CONFLICT'));
  assert.equal(fs.readFileSync(file, 'utf8'), before);
});

test('F07 T17: saldo ripetuto uguale è idempotente, diverso è conflitto', () => {
  const settled = pay(take(L0(), 'a', 1000), 'a', 400).ledger;
  const same = pay(settled, 'a', 400);
  assert.equal(same.outcome, 'idempotent');
  assert.equal(same.ledger, settled);
  const different = pay(settled, 'a', 401);
  assert.equal(different.outcome, 'conflict');
  assert.equal(different.ledger, settled);
  assert.equal(settled.consumed, 400);
  // Una stima ripetuta con lo stesso risultato è idempotente; una misura diversa è conflitto.
  const estimated = pay(take(L0(), 'e', 1000), 'e', 300, 'stimato').ledger;
  assert.equal(estimated.records.e.used, 1000);
  assert.equal(pay(estimated, 'e', 200, 'stimato').outcome, 'idempotent');
  assert.equal(pay(estimated, 'e', 300, 'misurato').outcome, 'conflict');
});

test('F07 T17: tempo scaduto trattiene la quota; saldo senza consumo osservato negato', () => {
  const ledger = take(L0(), 'a', 1000);
  const late = B.markUnknown(ledger, { id: 'a' });
  assert.equal(late.outcome, 'unknown');
  assert.equal(late.ledger.records.a.phase, 'unknown');
  assert.equal(late.ledger.reserved, 1000);
  assert.equal(late.ledger.consumed, 0);
  assert.deepEqual(B.audit(late.ledger), []);
  assert.equal(B.markUnknown(late.ledger, { id: 'a' }).outcome, 'idempotent');
  assert.equal(B.markUnknown(ledger, { id: 'assente' }).outcome, 'idempotent');
  // Senza consumo osservato, o con consumo non valido, il saldo è negato e il registro non cambia.
  for (const samples of [[], [{ key: 'k', tokens: -1 }], [{ key: 'k', tokens: 1.5 }], [{ key: 'k', tokens: '5' }]]) {
    const denied = B.settle(late.ledger, { id: 'a', evidence: 'misurato', samples });
    assert.equal(denied.outcome, 'denied');
    assert.equal(denied.ledger, late.ledger);
  }
  assert.equal(B.settle(late.ledger, { id: 'a', evidence: 'indovinato', samples: [{ key: 'k', tokens: 5 }] }).outcome, 'denied');
  assert.equal(pay(late.ledger, 'assente', 5).outcome, 'denied');
  // Il tempo scaduto non libera la quota: una nuova richiesta oltre il limite resta negata.
  assert.equal(hold(late.ledger, 'b', 99001).outcome, 'denied');
  const settled = pay(late.ledger, 'a', 700);
  assert.equal(settled.outcome, 'settled');
  assert.equal(settled.ledger.consumed, 700);
  assert.equal(settled.ledger.reserved, 0);
});

test('F07 T17: annullamento solo con prova di mancato uso', () => {
  const ledger = take(L0(), 'a', 1000);
  const unproven = B.cancel(ledger, { id: 'a', proven: false });
  assert.equal(unproven.outcome, 'denied');
  assert.equal(unproven.ledger, ledger);
  const proven = B.cancel(ledger, { id: 'a', proven: true });
  assert.equal(proven.outcome, 'cancelled');
  assert.equal(proven.ledger.reserved, 0);
  assert.equal(proven.ledger.consumed, 0);
  assert.equal(proven.ledger.records.a.phase, 'cancelled');
  assert.deepEqual(B.audit(proven.ledger), []);
  assert.equal(B.cancel(proven.ledger, { id: 'a', proven: true }).outcome, 'idempotent');
  assert.equal(pay(proven.ledger, 'a', 10).outcome, 'denied');
  assert.equal(B.cancel(ledger, { id: 'assente', proven: true }).outcome, 'denied');
  const settled = pay(ledger, 'a', 100).ledger;
  assert.equal(B.cancel(settled, { id: 'a', proven: true }).outcome, 'denied');
  // Anche una prenotazione incerta si annulla solo con la prova.
  const unknown = B.markUnknown(ledger, { id: 'a' }).ledger;
  assert.equal(B.cancel(unknown, { id: 'a', proven: false }).outcome, 'denied');
  const freed = B.cancel(unknown, { id: 'a', proven: true });
  assert.equal(freed.outcome, 'cancelled');
  assert.equal(freed.ledger.reserved, 0);
});

test('F07 T17: consumo oltre quota registrato per intero e ammissioni sospese', () => {
  const over = pay(take(L0(), 'a', 1000), 'a', 1500);
  assert.equal(over.outcome, 'overrun');
  assert.equal(over.ledger.consumed, 1500);
  assert.equal(over.ledger.reserved, 0);
  assert.deepEqual(over.ledger.suspended, { id: 'a', used: 1500, quota: 1000 });
  assert.deepEqual(B.audit(over.ledger), []);
  assert.equal(hold(over.ledger, 'b', 10).outcome, 'suspended');
  assert.equal(hold(over.ledger, 'b', 10).ledger, over.ledger);
  // La prima sospensione resta; un secondo sforamento aggiunge consumo ma non la sostituisce.
  const second = pay(take(over.ledger.suspended && L0(), 'x', 1), 'x', 1).ledger;
  assert.equal(second.suspended, null);
  const twice = B.settle(B.reserve(over.ledger, { id: 'b', digest: 'd', kind: 'delega', quota: 10, at: 1 }, { enforce: false }).ledger,
    { id: 'b', evidence: 'misurato', samples: [{ key: 'b', tokens: 50 }] });
  assert.equal(twice.ledger.consumed, 1550);
  assert.deepEqual(twice.ledger.suspended, { id: 'a', used: 1500, quota: 1000 });
  // Un consumo libero oltre quota sospende solo se supera il limite.
  const free = pay(take(L0(10000), 'f', 100, { kind: 'libero' }), 'f', 300);
  assert.equal(free.outcome, 'settled');
  assert.equal(free.ledger.suspended, null);
  const freeOver = pay(take(L0(1000), 'f', 100, { kind: 'libero' }), 'f', 1001);
  assert.equal(freeOver.outcome, 'overrun');
  assert.deepEqual(freeOver.ledger.suspended, { id: 'f', used: 1001, quota: 100 });

  const root = repo();
  const config = cfg({ budgetLimitTokens: 10000, budgetSlots: 1 });
  ask(root, 's', 'r1', {}, config);
  const update = B.update(root, 's', config, ledger => pay(ledger, idIn('s', 'r1'), 15000));
  assert.equal(update.outcome, 'overrun');
  assert.equal(update.summary.consumed, 15000);
  assert.throws(() => ask(root, 's', 'r2', {}, config), fails('BUDGET_SUSPENDED'));
});

test('F07 T17: messaggi già contati da un\'altra prenotazione esclusi e contati come duplicati', () => {
  let ledger = take(take(L0(), 'a', 1000), 'b', 1000);
  const first = B.settle(ledger, { id: 'a', evidence: 'misurato', samples: [{ key: 'm1', tokens: 100 }, { key: 'm2', tokens: 200 }, { key: 'm1', tokens: 100 }] });
  assert.equal(first.ledger.records.a.used, 300);
  assert.equal(first.ledger.records.a.duplicates, 1);
  ledger = first.ledger;
  const second = B.settle(ledger, { id: 'b', evidence: 'misurato', samples: [{ key: 'm2', tokens: 200 }, { key: 'm3', tokens: 50 }, { key: 'm3', tokens: 50 }] });
  assert.equal(second.outcome, 'settled');
  assert.equal(second.ledger.records.b.used, 50);
  assert.equal(second.ledger.records.b.duplicates, 2);
  assert.equal(second.ledger.consumed, 350);
  assert.equal(Object.keys(second.ledger.samples).length, 3);
  assert.equal(B.summarize(second.ledger).records.duplicati, 3);
  assert.deepEqual(B.audit(second.ledger), []);
  // Solo messaggi già contati: nessun addebito.
  const third = B.settle(take(second.ledger, 'c', 1000), { id: 'c', evidence: 'misurato', samples: [{ key: 'm1', tokens: 100 }] });
  assert.equal(third.ledger.records.c.used, 0);
  assert.equal(third.ledger.records.c.duplicates, 1);
  assert.equal(third.ledger.consumed, 350);
});

test('F07 T17: transcript incompleto addebita almeno la quota', () => {
  const ledger = take(L0(), 'a', 1000);
  const low = pay(ledger, 'a', 300, 'stimato');
  assert.equal(low.outcome, 'settled');
  assert.equal(low.ledger.records.a.used, 1000);
  assert.equal(low.ledger.consumed, 1000);
  assert.equal(low.ledger.records.a.evidence, 'stimato');
  const high = pay(ledger, 'a', 1500, 'stimato');
  assert.equal(high.outcome, 'overrun');
  assert.equal(high.ledger.records.a.used, 1500);
  const measured = pay(ledger, 'a', 300, 'misurato');
  assert.equal(measured.ledger.records.a.used, 300);
  const summary = B.summarize(low.ledger);
  assert.equal(summary.records.stimate, 1);
  assert.equal(summary.records.misurate, 0);
  assert.equal(summary.deviation, 0);
  assert.equal(B.summarize(measured.ledger).deviation, 700);
});

test('F07 T17: registro corrotto, incoerente o di un\'altra sessione: reserve nega, report avvisa e non lo riscrive', () => {
  const root = repo();
  ask(root, 's', 'r1');
  const file = fileOf(root, 's');
  const good = fs.readFileSync(file, 'utf8');
  const parsed = JSON.parse(good);
  const variants = {
    'JSON troncato': good.slice(0, good.length - 5),
    'chiave ripetuta': '{"run":"x",' + good.slice(1),
    'consumo incoerente': JSON.stringify({ ...parsed, consumed: 7 }),
    'prenotato incoerente': JSON.stringify({ ...parsed, reserved: 0 }),
    'altra sessione': JSON.stringify({ ...parsed, run: '0000000000000000' }),
    'versione sconosciuta': JSON.stringify({ ...parsed, schemaVersion: 2 }),
  };
  for (const [name, text] of Object.entries(variants)) {
    fs.writeFileSync(file, text);
    assert.throws(() => ask(root, 's', 'r2'), fails('BUDGET_UNCERTAIN'), name);
    assert.equal(fs.readFileSync(file, 'utf8'), text, name);
    const report = ask(root, 's', 'r2', {}, cfg({ budgetMode: 'report' }));
    assert.equal(report.outcome, 'uncertain', name);
    assert.ok(report.warning.startsWith('Budget (report): registro non aggiornato. Registro budget illeggibile o incoerente'), name);
    assert.equal(fs.readFileSync(file, 'utf8'), text, name);
  }
});

test('F07 T17: il registro contiene solo hash e numeri', () => {
  const root = repo();
  const session = 'sessione-segreta';
  ask(root, session, 'richiesta-segreta', { requestDigest: 'contenuto-segreto' });
  const id = idIn(session, 'richiesta-segreta');
  B.update(root, session, cfg(), ledger => B.attach(ledger, { id, agent: 'agente-segreto' }));
  B.update(root, session, cfg(), ledger => pay(ledger, id, 1000, 'misurato', 'messaggio-segreto'));
  const text = fs.readFileSync(fileOf(root, session), 'utf8');
  for (const secret of ['segreta', 'segreto', root, 'delega-', 'richiesta-']) assert.equal(text.includes(secret), false, secret);
  const FIELDS = new Set(['schemaVersion', 'run', 'limit', 'consumed', 'reserved', 'suspended', 'revision', 'records', 'samples', 'compacted',
    'kind', 'digest', 'quota', 'phase', 'used', 'evidence', 'duplicates', 'agent', 'at', 'id']);
  const WORDS = new Set(['held', 'settled', 'delega', 'misurato']);
  const hex = /^[0-9a-f]{16,32}$/;
  const walk = (value, where) => {
    if (value === null || typeof value === 'boolean') return;
    if (typeof value === 'number') return assert.ok(Number.isSafeInteger(value), where);
    if (typeof value === 'string') return assert.ok(hex.test(value) || WORDS.has(value), where + ' = ' + value);
    for (const [key, inner] of Object.entries(value)) {
      assert.ok(hex.test(key) || FIELDS.has(key), where + ' chiave ' + key);
      walk(inner, where + '.' + key);
    }
  };
  const ledger = JSON.parse(text);
  walk(ledger, '$');
  assert.equal(ledger.records[id].phase, 'settled');
  assert.equal(ledger.records[id].used, 1000);
  assert.match(ledger.records[id].agent, hex);
  assert.deepEqual(Object.values(ledger.samples), [id]);
  assert.equal(path.basename(fileOf(root, session)), B.runKey(session) + '.json');
});

test('F07 T17: la compattazione conserva totali, invarianti e messaggi contati', () => {
  let ledger = L0(1e9);
  ledger = take(ledger, 'aperta', 5, { at: 0 });
  for (let i = 0; i < B.KEEP_CLOSED + 10; i++) {
    ledger = take(ledger, 'r' + i, 10, { at: i + 1 });
    ledger = i % 10 === 0 ? B.cancel(ledger, { id: 'r' + i, proven: true }).ledger : pay(ledger, 'r' + i, (i % 7) + 1, 'misurato', 'k' + i).ledger;
  }
  assert.deepEqual(B.audit(ledger), []);
  const compacted = B.compact(ledger);
  assert.equal(Object.keys(compacted.records).length, B.KEEP_CLOSED + 1);
  for (let i = 0; i < 10; i++) assert.equal(compacted.records['r' + i], undefined);
  assert.notEqual(compacted.records.r10, undefined);
  assert.notEqual(compacted.records.aperta, undefined);
  assert.deepEqual(compacted.compacted, { records: 10, consumed: 33 });
  assert.equal(compacted.consumed, ledger.consumed);
  assert.equal(compacted.reserved, ledger.reserved);
  assert.equal(compacted.reserved, 5);
  assert.deepEqual(compacted.samples, ledger.samples);
  assert.deepEqual(B.audit(compacted), []);
  assert.equal(B.compact(compacted), compacted);
  assert.equal(B.summarize(compacted).records.compattate, 10);
  // Un messaggio già contato da un record compattato resta un duplicato.
  const next = pay(take(compacted, 'nuova', 10, { at: 9999 }), 'nuova', 99, 'misurato', 'k5');
  assert.equal(next.ledger.records.nuova.used, 0);
  assert.equal(next.ledger.records.nuova.duplicates, 1);
  assert.equal(next.ledger.consumed, ledger.consumed);
});

test('F07 T17: due worktree dello stesso repository condividono il registro', () => {
  const root = repo();
  git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'x');
  const wt = path.join(tmp(), 'wt');
  git(root, 'worktree', 'add', '-q', '-b', 'altro', wt);
  const first = ask(root, 's', 'r1');
  const second = ask(wt, 's', 'r2');
  assert.equal(second.summary.reserved, 50000);
  assert.equal(second.summary.records.aperte, 2);
  assert.equal(ask(wt, 's', 'r1').outcome, 'idempotent');
  assert.equal(first.outcome, 'accepted');
  assert.equal(fs.realpathSync.native(B.ledgerDir(wt)), fs.realpathSync.native(B.ledgerDir(root)));
  assert.equal(B.read(root, 's').reserved, 50000);
  assert.deepEqual(fs.readdirSync(B.ledgerDir(root)).filter(name => name.endsWith('.json')), [B.runKey('s') + '.json']);
  assert.equal(fs.existsSync(path.join(wt, 'caronte-budget')), false);
  assert.equal(B.read(root, 'altra'), null);
});

test('F07 T17: limite abbassato vale subito, limite alzato no', () => {
  const root = repo();
  ask(root, 's', 'r1');
  ask(root, 's', 'r2');
  assert.equal(B.read(root, 's').limit, 100000);
  // Abbassato con spazio: vale subito, nessuna sospensione.
  const low = ask(root, 's', 'r2', {}, cfg({ budgetLimitTokens: 60000 }));
  assert.equal(low.summary.limit, 60000);
  assert.equal(low.summary.suspended, null);
  assert.equal(B.read(root, 's').limit, 60000);
  // Alzato: il limite memorizzato resta quello più basso.
  const high = ask(root, 's', 'r2', {}, cfg({ budgetLimitTokens: 200000 }));
  assert.equal(high.summary.limit, 60000);
  assert.equal(B.read(root, 's').limit, 60000);
  assert.throws(() => ask(root, 's', 'r3', {}, cfg({ budgetLimitTokens: 200000 })), fails('BUDGET_DENIED'));
  // Abbassato sotto gli impegni: ammissioni sospese.
  assert.throws(() => ask(root, 's', 'r4', {}, cfg({ budgetLimitTokens: 40000 })), fails('BUDGET_SUSPENDED'));
  const summary = B.read(root, 's');
  assert.equal(summary.limit, 40000);
  assert.deepEqual(summary.suspended, { id: null, used: 50000, quota: 40000 });
  assert.throws(() => ask(root, 's', 'r4', {}, cfg({ budgetLimitTokens: 500000 })), fails('BUDGET_SUSPENDED'));
  assert.equal(B.read(root, 's').limit, 40000);
});

const CHILD = `
const [budget, root, session, requestId, startAt] = process.argv.slice(1);
const B = require(budget);
const config = { budgetMode: 'reserve', budgetLimitTokens: 10000, budgetSlots: 1, lockWaitMs: 20000, auditRetentionDays: 14 };
while (Date.now() < Number(startAt)) {}
try {
  const result = B.admit(root, { session, requestId, requestDigest: 'c', kind: 'delega' }, config);
  console.log(JSON.stringify({ outcome: result.outcome }));
} catch (error) { console.log(JSON.stringify({ error: error.code })); }
`;
const runChild = (...args) => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, ['-e', CHILD, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  child.stdout.on('data', data => { out += data; });
  child.stderr.on('data', data => { err += data; });
  child.on('error', reject);
  child.on('close', code => (code === 0 ? resolve(JSON.parse(out)) : reject(new Error('figlio ' + code + ': ' + err))));
});

test('F07 T17: due processi concorrenti: una sola prenotazione eccedente ammessa', async () => {
  for (let round = 0; round < 3; round++) {
    const root = repo();
    const startAt = String(Date.now() + 800);
    const results = await Promise.all([runChild(BUDGET, root, 's', 'r1', startAt), runChild(BUDGET, root, 's', 'r2', startAt)]);
    assert.deepEqual(results.map(r => JSON.stringify(r)).sort(), [JSON.stringify({ error: 'BUDGET_DENIED' }), JSON.stringify({ outcome: 'accepted' })].sort(), 'giro ' + round);
    const summary = B.read(root, 's');
    assert.equal(summary.reserved, 10000);
    assert.equal(summary.records.aperte, 1);
    assert.deepEqual(B.audit(JSON.parse(fs.readFileSync(fileOf(root, 's'), 'utf8'))), []);
  }
});

test('F07 T17: i registri vecchi restano disponibili per conservare gli impegni', () => {
  const root = repo();
  ask(root, 'a', 'r1');
  const dir = B.ledgerDir(root);
  const age = (name, days) => { const when = new Date(Date.now() - days * DAY); fs.utimesSync(path.join(dir, name), when, when); };
  fs.writeFileSync(path.join(dir, 'vecchio.json'), '{}');
  fs.writeFileSync(path.join(dir, 'recente.json'), '{}');
  fs.writeFileSync(path.join(dir, 'vecchio.txt'), 'x');
  age('vecchio.json', 15);
  age('recente.json', 13);
  age('vecchio.txt', 30);
  const current = B.runKey('a') + '.json';
  age(current, 30);
  // Il registro corrente esiste: nessuna pulizia, nemmeno se è vecchio.
  assert.equal(ask(root, 'a', 'r1').outcome, 'idempotent');
  assert.deepEqual(fs.readdirSync(dir).sort(), [current, 'recente.json', 'vecchio.json', 'vecchio.txt'].sort());
  // Un nuovo registro non elimina impegni o identità dei registri precedenti.
  ask(root, 'b', 'r1');
  assert.deepEqual(fs.readdirSync(dir).sort(), [B.runKey('b') + '.json', current, 'recente.json', 'vecchio.json', 'vecchio.txt'].sort());
  // Con ritenzione di 60 giorni il vecchio registro sopravvive.
  const root2 = repo();
  ask(root2, 'a', 'r1');
  const dir2 = B.ledgerDir(root2);
  fs.writeFileSync(path.join(dir2, 'vecchio.json'), '{}');
  const when = new Date(Date.now() - 30 * DAY);
  fs.utimesSync(path.join(dir2, 'vecchio.json'), when, when);
  ask(root2, 'b', 'r1', {}, cfg({ auditRetentionDays: 60 }));
  assert.equal(fs.existsSync(path.join(dir2, 'vecchio.json')), true);
});

test('F07 T17: quote e messaggi di diniego', () => {
  const quota = (limit, slots, kind) => B.quotaFor({ budgetLimitTokens: limit, budgetSlots: slots }, kind);
  assert.equal(quota(2000000, 16, 'delega'), 125000);
  assert.equal(quota(2000000, 16, 'continuazione'), 62500);
  assert.equal(quota(10000, 256, 'delega'), 39);
  assert.equal(quota(10000, 256, 'continuazione'), 19);
  assert.equal(quota(50000000, 1, 'delega'), 50000000);
  assert.equal(quota(1, 256, 'delega'), 1);

  const root = repo();
  const config = cfg({ budgetLimitTokens: 10000, budgetSlots: 1 });
  ask(root, 's', 'r1', {}, config);
  assert.throws(() => ask(root, 's', 'r2', {}, config), error => error.code === 'BUDGET_DENIED' && error.message ===
    'Budget della sessione superato: consumo 0 + prenotato 10000 + quota 10000 oltre il limite 10000. Chiudi o riconcilia le deleghe aperte prima di delegare. (BUDGET_DENIED)');
  assert.throws(() => ask(root, 's', 'r1', { requestDigest: 'altro' }, config), error => error.code === 'BUDGET_CONFLICT' && error.message ===
    'Prenotazione già registrata con contenuto diverso: prepara una nuova delega. (BUDGET_CONFLICT)');
  B.update(root, 's', config, ledger => pay(ledger, idIn('s', 'r1'), 15000));
  assert.throws(() => ask(root, 's', 'r2', {}, config), error => error.code === 'BUDGET_SUSPENDED' && error.message ===
    'Ammissioni sospese: consumati 15000 token su 10000. Il consumo è registrato per intero; per continuare apri una nuova sessione. (BUDGET_SUSPENDED)');
  const report = ask(root, 's', 'r1', { requestDigest: 'altro' }, cfg({ budgetMode: 'report', budgetLimitTokens: 10000, budgetSlots: 1 }));
  assert.equal(report.outcome, 'conflict');
  assert.equal(report.warning, null);
  assert.throws(() => B.admit(path.join(tmp(), 'niente'), { session: 's', requestId: 'r', requestDigest: 'c', kind: 'delega' }, config), fails('BUDGET_UNCERTAIN'));
});

test('F07 T17: una prenotazione orfana diventa incerta, quelle con delega, worker o recenti no', () => {
  let ledger = L0(1e9);
  ledger = take(ledger, 'orfana', 100, { at: 100 });
  ledger = take(ledger, 'worker', 100, { at: 100 });
  ledger = take(ledger, 'recente', 100, { at: 900 });
  ledger = take(ledger, 'limite', 100, { at: 500 });
  ledger = take(ledger, 'aperta', 100, { at: 100 });
  ledger = take(ledger, 'chiusa', 100, { at: 100 });
  const attached = B.attach(ledger, { id: 'worker', agent: 'agente-1' });
  assert.equal(attached.outcome, 'attached');
  assert.equal(B.attach(attached.ledger, { id: 'worker', agent: 'agente-2' }).outcome, 'idempotent');
  assert.equal(B.attach(attached.ledger, { id: 'assente', agent: 'x' }).outcome, 'idempotent');
  ledger = pay(attached.ledger, 'chiusa', 10).ledger;
  assert.equal(B.attach(ledger, { id: 'chiusa', agent: 'x' }).outcome, 'idempotent');
  assert.equal(ledger.records.worker.agent, B.hash('agente', 'agente-1'));

  const result = B.reconcile(ledger, { openIds: ['aperta'], before: 500 });
  assert.equal(result.outcome, 'unknown');
  const phases = Object.fromEntries(Object.entries(result.ledger.records).map(([id, r]) => [id, r.phase]));
  assert.deepEqual(phases, { orfana: 'unknown', worker: 'held', recente: 'held', limite: 'held', aperta: 'held', chiusa: 'settled' });
  assert.equal(result.ledger.reserved, ledger.reserved);
  assert.equal(result.ledger.consumed, ledger.consumed);
  assert.deepEqual(B.audit(result.ledger), []);
  const again = B.reconcile(result.ledger, { openIds: ['aperta'], before: 500 });
  assert.equal(again.outcome, 'idempotent');
  assert.deepEqual(again.ledger, result.ledger);
  assert.equal(B.summarize(result.ledger).records.incerte, 1);
});

test('F07 T17: consumo senza prenotazione addebitato per intero, una volta sola', () => {
  const m1 = { key: 'm1', tokens: 1000 };
  const m2 = { key: 'm2', tokens: 500 };
  const m3 = { key: 'm3', tokens: 300 };
  const first = B.charge(L0(2000), { evidence: 'misurato', samples: [m1, m2], at: 1 });
  assert.equal(first.outcome, 'settled');
  assert.equal(first.ledger.consumed, 1500);
  assert.equal(first.ledger.reserved, 0);
  assert.equal(first.ledger.suspended, null);
  assert.deepEqual(B.audit(first.ledger), []);
  const repeated = B.charge(first.ledger, { evidence: 'misurato', samples: [m1, m2], at: 2 });
  assert.equal(repeated.outcome, 'idempotent');
  assert.equal(repeated.ledger, first.ledger);
  const more = B.charge(first.ledger, { evidence: 'misurato', samples: [m1, m2, m3], at: 3 });
  assert.equal(more.outcome, 'settled');
  assert.equal(more.ledger.consumed, 1800);
  assert.equal(more.ledger.suspended, null);
  assert.deepEqual(B.audit(more.ledger), []);
  assert.equal(B.charge(more.ledger, { evidence: 'misurato', samples: [m1, m2, m3], at: 4 }).outcome, 'idempotent');
  // Sospensione solo se consumo più impegni supera il limite.
  const over = B.charge(more.ledger, { evidence: 'misurato', samples: [{ key: 'm4', tokens: 300 }], at: 5 });
  assert.equal(over.outcome, 'overrun');
  assert.equal(over.ledger.consumed, 2100);
  assert.ok(over.ledger.suspended);
  assert.deepEqual(B.audit(over.ledger), []);
});

test('F07 T17: il consumo libero di un worker passa alla sua prenotazione e gli invarianti restano', () => {
  const agent = 'worker-1';
  // Sotto quota: il consumo libero passa alla prenotazione, che risulta chiusa.
  const free = B.charge(take(L0(), 'w', 1000), { agent, evidence: 'misurato', samples: [{ key: 'm1', tokens: 300 }], at: 2 });
  assert.equal(free.outcome, 'settled');
  assert.equal(free.ledger.consumed, 300);
  assert.equal(free.ledger.reserved, 1000);
  const linked = B.attach(free.ledger, { id: 'w', agent });
  assert.equal(linked.outcome, 'settled');
  assert.equal(linked.ledger.consumed, 300);
  assert.equal(linked.ledger.reserved, 0);
  assert.equal(linked.ledger.records.w.phase, 'settled');
  assert.equal(linked.ledger.records.w.used, 300);
  assert.deepEqual(Object.keys(linked.ledger.records), ['w']);
  assert.equal(linked.ledger.samples[B.hash('messaggio', 'm1')], 'w');
  assert.deepEqual(B.audit(linked.ledger), []);
  assert.equal(B.attach(linked.ledger, { id: 'w', agent }).outcome, 'idempotent');
  // Sopra quota: overrun e ammissioni sospese.
  const overFree = B.charge(take(L0(), 'w', 1000), { agent, evidence: 'misurato', samples: [{ key: 'm2', tokens: 1500 }], at: 3 });
  const overLinked = B.attach(overFree.ledger, { id: 'w', agent });
  assert.equal(overLinked.outcome, 'overrun');
  assert.equal(overLinked.ledger.consumed, 1500);
  assert.equal(overLinked.ledger.reserved, 0);
  assert.deepEqual(overLinked.ledger.suspended, { id: 'w', used: 1500, quota: 1000 });
  assert.deepEqual(B.audit(overLinked.ledger), []);
  // Evidenza stimata: si addebita almeno la quota.
  const estFree = B.charge(take(L0(), 'w', 1000), { agent, evidence: 'stimato', samples: [{ key: 'm3', tokens: 300 }], at: 4 });
  const est = B.attach(estFree.ledger, { id: 'w', agent });
  assert.equal(est.outcome, 'settled');
  assert.equal(est.ledger.records.w.used, 1000);
  assert.equal(est.ledger.consumed, 1000);
  assert.equal(est.ledger.reserved, 0);
  assert.deepEqual(B.audit(est.ledger), []);
  // Attach prima e finish dopo: l'attach ripetuto non ha effetto.
  const early = B.attach(take(L0(), 'w', 1000), { id: 'w', agent });
  assert.equal(early.outcome, 'attached');
  assert.equal(B.attach(early.ledger, { id: 'w', agent }).ledger, early.ledger);
  const late = B.finish(early.ledger, { agent, id: 'w', evidence: 'misurato', samples: [{ key: 'm4', tokens: 400 }], at: 5 });
  assert.equal(late.outcome, 'settled');
  assert.equal(late.ledger.consumed, 400);
  assert.equal(late.ledger.reserved, 0);
  assert.equal(late.ledger.records.w.phase, 'settled');
  assert.deepEqual(B.audit(late.ledger), []);
});

test('F07 T17: fine di un worker senza messaggi trattiene la quota', () => {
  const agent = 'worker-2';
  // Con id: la prenotazione resta trattenuta e diventa incerta.
  const withId = B.finish(take(L0(), 'w', 1000), { agent, id: 'w', evidence: 'misurato', samples: [], at: 6 });
  assert.equal(withId.outcome, 'unknown');
  assert.equal(withId.ledger.records.w.phase, 'unknown');
  assert.equal(withId.ledger.reserved, 1000);
  assert.equal(withId.ledger.consumed, 0);
  assert.deepEqual(B.audit(withId.ledger), []);
  // Con agente legato: la quota resta trattenuta anche senza id.
  const linked = B.attach(take(L0(), 'w', 1000), { id: 'w', agent }).ledger;
  const byAgent = B.finish(linked, { agent, evidence: 'misurato', samples: [], at: 7 });
  assert.equal(byAgent.outcome, 'unknown');
  assert.equal(byAgent.ledger.records.w.phase, 'unknown');
  assert.equal(byAgent.ledger.reserved, 1000);
  assert.deepEqual(B.audit(byAgent.ledger), []);
  // Senza prenotazione: nulla da trattenere, il registro non cambia.
  const empty = L0();
  const none = B.finish(empty, { agent, evidence: 'misurato', samples: [], at: 8 });
  assert.equal(none.outcome, 'idempotent');
  assert.equal(none.ledger, empty);
  assert.deepEqual(B.audit(none.ledger), []);
});

test('F07 T29: il consumo passa alla sua prenotazione ma altri consumi tengono sospese le ammissioni', () => {
  const free = (ledger, agent, key, tokens) => B.finish(ledger, { agent, evidence: 'misurato', samples: [{ key, tokens }], at: 1 }).ledger;
  const start = take(take(B.emptyLedger('r', 100), 'a', 50), 'b', 50);
  // Due consumi senza prenotazione: il primo sospende, il secondo resta oltre il limite anche dopo l'adozione del primo.
  const over = B.attach(free(free(start, 'x', 'k1', 40), 'z', 'k2', 50), { id: 'a', agent: 'x' }).ledger;
  assert.deepEqual([over.consumed, over.reserved], [90, 50]);
  assert.deepEqual(over.suspended, { id: null, used: 140, quota: 100 });
  assert.deepEqual(B.audit(over), []);
  // Esattamente al limite: la sospensione del primo cade.
  const edge = B.attach(free(free(start, 'x', 'k1', 40), 'z', 'k2', 10), { id: 'a', agent: 'x' }).ledger;
  assert.deepEqual([edge.consumed, edge.reserved, edge.suspended], [50, 50, null]);
  assert.deepEqual(B.audit(edge), []);
});

test('F07 T17: un consumo senza prenotazione sfora solo oltre il limite totale', () => {
  const at = tokens => {
    const free = hold(take(L0(100), 'a', 40), 'libero', 0, { kind: 'libero' }).ledger;
    return pay(free, 'libero', tokens);
  };
  assert.deepEqual([at(60).outcome, at(60).ledger.suspended], ['settled', null], 'al limite esatto non sfora');
  assert.deepEqual([at(61).outcome, at(61).ledger.suspended], ['overrun', { id: 'libero', used: 61, quota: 0 }]);
});

test('F07 T17: la compattazione toglie i record chiusi più vecchi per data, non per ordine di arrivo', () => {
  let ledger = L0();
  const ages = Array.from({ length: B.KEEP_CLOSED + 2 }, (_, i) => (i * 7) % (B.KEEP_CLOSED + 2));
  for (const age of ages) ledger = pay(take(ledger, 'r' + age, 1, { at: 1000 + age }), 'r' + age, 1).ledger;
  const { records, compacted } = B.compact(ledger);
  assert.equal(new Set(ages).size, ages.length);
  assert.deepEqual([Object.hasOwn(records, 'r0'), Object.hasOwn(records, 'r1'), Object.hasOwn(records, 'r2')], [false, false, true]);
  assert.deepEqual(compacted, { records: 2, consumed: 2 });
});

test('F07 T17: riepilogo per fase, capacità dichiarate, impronte e revisione', () => {
  const closed = pay(take(L0(), 'pagata', 10), 'pagata', 5).ledger;
  const gone = B.cancel(take(take(closed, 'via', 10), 'aperta', 10), { id: 'via', proven: true }).ledger;
  const { records, capability } = B.summarize(gone);
  assert.deepEqual([records.aperte, records.incerte, records.annullate, records.misurate], [1, 0, 1, 1]);
  assert.deepEqual(capability, { limitePrenotazioni: true, tettoProvider: false });
  const sha = text => require('node:crypto').createHash('sha256').update(text).digest('hex');
  assert.equal(B.hash('a', 'b'), sha('a\0b').slice(0, 32));
  const root = repo(), stored = () => JSON.parse(fs.readFileSync(fileOf(root, 's'), 'utf8')).revision;
  ask(root, 's', 'uno');
  assert.equal(stored(), 1);
  ask(root, 's', 'due');
  assert.equal(stored(), 2);
  fs.writeFileSync(fileOf(root, 's'), 'null');
  assert.throws(() => ask(root, 's', 'tre'), fails('BUDGET_UNCERTAIN'));
});
