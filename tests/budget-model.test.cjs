'use strict';
// Modello di riferimento del registro budget (F07 T17), portato da verify_budget.py:
// due ID, limite 4, esplorazione in ampiezza di tutti gli stati e varianti mutate.
const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('../.claude/routing/formal/budget.cjs');

const LIMIT = 4;
const IDS = ['A', 'B'];
const record = (phase = 'absent', quota = 0, used = -1) => ({ phase, quota, used });
const INIT = { consumed: 0, reserved: 0, records: [record(), record()] };
const key = state => JSON.stringify(state);
const put = (s, i, rec, dc = 0, dr = 0) => {
  const records = s.records.slice();
  records[i] = rec;
  return { consumed: s.consumed + dc, reserved: s.reserved + dr, records };
};
const isOpen = r => r.phase === 'held' || r.phase === 'unknown';
const sum = (list, value) => list.reduce((total, item) => total + value(item), 0);

function check(s) {
  const bad = [];
  const charged = sum(s.records.filter(r => r.phase === 'settled'), r => r.used);
  const held = sum(s.records.filter(isOpen), r => r.quota);
  const actual = sum(s.records, r => Math.max(r.used, 0));
  if (s.consumed !== charged) bad.push('settled-accounting-consistency');
  if (s.reserved !== held) bad.push('reservation-accounting-consistency');
  if (!(s.consumed >= 0 && s.reserved >= 0 && s.consumed + s.reserved <= LIMIT)) bad.push('accounted-limit');
  if (actual > s.consumed + s.reserved) bad.push('known-actual-covered');
  if (s.records.some(r => r.phase === 'cancelled' && r.used !== 0)) bad.push('cancel-proven-nonuse');
  if (s.records.some(r => r.phase === 'settled' && r.used < 0)) bad.push('settle-proven-usage');
  return bad;
}

function* transitions(s, mode) {
  for (let i = 0; i < s.records.length; i++) {
    const r = s.records[i], name = IDS[i];
    if (r.phase === 'absent') {
      for (let q = 1; q <= LIMIT; q++) {
        if (s.consumed + s.reserved + q <= LIMIT) yield [`reserve(${name},${q})`, put(s, i, record('held', q), 0, q)];
      }
    }
    if (isOpen(r)) {
      if (mode === 'duplicate_reserve') yield [`retry_reserve(${name},${r.quota}) incorrectly charged`, put(s, i, r, 0, r.quota)];
      if (r.used < 0) {
        for (let u = 0; u <= r.quota; u++) yield [`provider_finished(${name},${u})`, put(s, i, { ...r, used: u })];
      }
      if (r.used >= 0) yield [`settle(${name},${r.used})`, put(s, i, { ...r, phase: 'settled' }, r.used, -r.quota)];
      else if (mode === 'settle_unknown') yield [`settle(${name},unknown) incorrectly assumes 0`, put(s, i, { ...r, phase: 'settled' }, 0, -r.quota)];
      if (r.phase === 'held') {
        yield [`timeout(${name})`, put(s, i, { ...r, phase: 'unknown' }, 0, mode === 'timeout_releases' ? -r.quota : 0)];
      }
      if (r.used <= 0) yield [`cancel_proven_nonuse(${name})`, put(s, i, { ...r, phase: 'cancelled', used: 0 }, 0, -r.quota)];
      else if (mode === 'cancel_without_proof') yield [`cancel_without_proof(${name})`, put(s, i, { ...r, phase: 'cancelled' }, 0, -r.quota)];
    }
    if (r.phase === 'settled' && mode === 'duplicate_settle') yield [`retry_settle(${name}) incorrectly charged`, put(s, i, r, r.used)];
    if (r.phase === 'cancelled' && mode === 'late_execution') {
      for (let u = 1; u <= r.quota; u++) yield [`late_provider(${name},${u})`, put(s, i, { ...r, used: u })];
    }
  }
}

// Operazioni esterne: esito e stato dopo l'operazione.
function tryReserve(s, i, quota) {
  const r = s.records[i];
  if (r.phase !== 'absent') return [quota === r.quota ? 'idempotent' : 'conflict', s];
  if (!(quota >= 1 && s.consumed + s.reserved + quota <= LIMIT)) return ['denied', s];
  return ['accepted', put(s, i, record('held', quota), 0, quota)];
}
function trySettle(s, i, reported) {
  const r = s.records[i];
  if (r.phase === 'settled') return [reported === r.used ? 'idempotent' : 'conflict', s];
  if (!isOpen(r) || r.used < 0 || reported !== r.used) return ['denied', s];
  return ['accepted', put(s, i, { ...r, phase: 'settled' }, r.used, -r.quota)];
}
function tryCancel(s, i, confirmed) {
  const r = s.records[i];
  if (r.phase === 'cancelled') return [confirmed ? 'idempotent' : 'conflict', s];
  if (!confirmed || !isOpen(r) || r.used > 0) return ['denied', s];
  return ['accepted', put(s, i, { ...r, phase: 'cancelled', used: 0 }, 0, -r.quota)];
}

function explore(mode) {
  const seen = new Set([key(INIT)]);
  const queue = [{ s: INIT, trace: [] }];
  const states = [];
  let edges = 0, maxdepth = 0;
  for (let head = 0; head < queue.length; head++) {
    const { s, trace } = queue[head];
    states.push({ s, trace });
    maxdepth = Math.max(maxdepth, trace.length);
    const bad = check(s);
    if (bad.length) return { mode, violated: true, visited: states.length, discovered: seen.size, edges, maxdepth, invariants: bad, trace, states };
    for (const [event, next] of transitions(s, mode)) {
      edges++;
      if (!seen.has(key(next))) { seen.add(key(next)); queue.push({ s: next, trace: [...trace, event] }); }
    }
  }
  const phases = [...new Set(states.flatMap(({ s }) => s.records.map(r => r.phase)))].sort();
  return { mode, violated: false, visited: states.length, discovered: seen.size, edges, maxdepth, phases, states };
}

const EXPECTED_CORRECT = { visited: 1575, discovered: 1575, edges: 4150, maxdepth: 6, phases: ['absent', 'cancelled', 'held', 'settled', 'unknown'] };
const EXPECTED_MUTANTS = {
  duplicate_reserve: { invariants: ['reservation-accounting-consistency'], trace: ['reserve(A,1)', 'retry_reserve(A,1) incorrectly charged'], visited: 10, edges: 72 },
  timeout_releases: { invariants: ['reservation-accounting-consistency'], trace: ['reserve(A,1)', 'timeout(A)'], visited: 12, edges: 75 },
  settle_unknown: { invariants: ['settled-accounting-consistency', 'settle-proven-usage'], trace: ['reserve(A,1)', 'settle(A,unknown) incorrectly assumes 0'], visited: 12, edges: 83 },
  cancel_without_proof: { invariants: ['known-actual-covered', 'cancel-proven-nonuse'], trace: ['reserve(A,1)', 'provider_finished(A,1)', 'cancel_without_proof(A)'], visited: 67, edges: 357 },
  duplicate_settle: { invariants: ['settled-accounting-consistency'], trace: ['reserve(A,1)', 'provider_finished(A,1)', 'settle(A,1)', 'retry_settle(A) incorrectly charged'], visited: 214, edges: 1087 },
  late_execution: { invariants: ['known-actual-covered', 'cancel-proven-nonuse'], trace: ['reserve(A,1)', 'cancel_proven_nonuse(A)', 'late_provider(A,1)'], visited: 73, edges: 401 },
};

test('F07 T17: ogni stato raggiungibile del modello rispetta gli invarianti', () => {
  const result = explore('correct');
  assert.equal(result.violated, false);
  assert.deepEqual({ visited: result.visited, discovered: result.discovered, edges: result.edges, maxdepth: result.maxdepth, phases: result.phases }, EXPECTED_CORRECT);
  assert.deepEqual(check(INIT), []);
  // Sensibilità del controllo: ogni invariante rileva un guasto costruito a mano.
  assert.deepEqual(check({ ...INIT, consumed: 1 }), ['settled-accounting-consistency']);
  assert.deepEqual(check({ ...INIT, reserved: 1 }), ['reservation-accounting-consistency']);
  assert.deepEqual(check({ consumed: 3, reserved: 2, records: [record('settled', 3, 3), record('held', 2)] }), ['accounted-limit']);
  assert.deepEqual(check(put(INIT, 0, record('held', 1, 2), 0, 1)), ['known-actual-covered']);
});

test('F07 T17: ogni mutante del modello viola un invariante', () => {
  assert.deepEqual(Object.keys(EXPECTED_MUTANTS), ['duplicate_reserve', 'timeout_releases', 'settle_unknown', 'cancel_without_proof', 'duplicate_settle', 'late_execution']);
  for (const [mode, expected] of Object.entries(EXPECTED_MUTANTS)) {
    const result = explore(mode);
    assert.equal(result.violated, true, mode);
    assert.deepEqual({ invariants: result.invariants, trace: result.trace, visited: result.visited, edges: result.edges }, expected, mode);
    assert.deepEqual(check(result.states[result.states.length - 1].s), result.invariants, mode);
  }
});

// ---- Confronto con budget.cjs ----
const OUTCOME = { accepted: 'accepted', idempotent: 'idempotent', conflict: 'conflict', denied: 'denied' };
const reserveIn = (ledger, name, quota) => B.reserve(ledger, { id: name, digest: 'q' + quota, kind: 'delega', quota, at: 1 }, { enforce: true });
const settleIn = (ledger, name, tokens) => B.settle(ledger, { id: name, evidence: 'misurato', samples: tokens === null ? [] : [{ key: 'm' + name, tokens }] });
const cancelIn = (ledger, name, proven) => B.cancel(ledger, { id: name, proven });

// Ricostruisce lo snapshot con le funzioni pure lungo la traccia del modello.
function replay(trace) {
  let ledger = B.emptyLedger('run', LIMIT);
  for (const event of trace) {
    const [, op, name, number] = event.match(/^(\w+)\((\w)(?:,(\d+))?\)$/);
    if (op === 'provider_finished') continue; // il consumo osservato entra solo nel saldo, come samples
    const state = ledger;
    const used = Number(number);
    const step = {
      reserve: () => reserveIn(state, name, used),
      settle: () => settleIn(state, name, used),
      timeout: () => B.markUnknown(state, { id: name }),
      cancel_proven_nonuse: () => cancelIn(state, name, true),
    }[op]();
    assert.ok(['accepted', 'settled', 'unknown', 'cancelled'].includes(step.outcome), event + ' -> ' + step.outcome);
    ledger = step.ledger;
  }
  return ledger;
}
function sameState(ledger, s, where) {
  assert.equal(ledger.consumed, s.consumed, where + ' consumed');
  assert.equal(ledger.reserved, s.reserved, where + ' reserved');
  assert.deepEqual(B.audit(ledger), [], where + ' audit');
  s.records.forEach((r, i) => {
    const got = ledger.records[IDS[i]];
    if (r.phase === 'absent') return assert.equal(got, undefined, where + ' ' + IDS[i]);
    assert.equal(got.phase, r.phase, where + ' ' + IDS[i]);
    assert.equal(got.quota, r.quota, where + ' ' + IDS[i]);
    if (r.phase === 'settled') assert.equal(got.used, r.used, where + ' ' + IDS[i]);
  });
}

test('F07 T17: budget.cjs e il modello danno lo stesso esito e gli stessi totali su ogni stato esplorato', () => {
  const { states } = explore('correct');
  let compared = 0;
  const same = (got, [status, next], s, where) => {
    assert.equal(got.outcome, status, where);
    if (status === 'accepted') sameState(got.ledger, next, where + ' dopo');
    compared++;
  };
  for (const { s, trace } of states) {
    const ledger = replay(trace);
    const where = trace.join(' > ') || 'iniziale';
    sameState(ledger, s, where);
    s.records.forEach((r, i) => {
      const name = IDS[i];
      for (let q = 1; q <= LIMIT; q++) {
        const model = tryReserve(s, i, q), got = reserveIn(ledger, name, q);
        same({ outcome: got.outcome, ledger: got.ledger }, model, s, `${where} reserve(${name},${q})`);
        if (model[0] !== 'accepted') assert.equal(got.ledger, ledger, where + ' invariato');
      }
      // Saldo: il codice riceve samples con il consumo osservato dal modello.
      if (isOpen(r) && r.used >= 0) {
        const model = trySettle(s, i, r.used), got = settleIn(ledger, name, r.used);
        assert.equal(model[0], 'accepted');
        same({ outcome: got.outcome === 'settled' ? 'accepted' : got.outcome, ledger: got.ledger }, model, s, `${where} settle(${name},${r.used})`);
      } else if (isOpen(r)) {
        for (let u = 0; u <= LIMIT; u++) assert.equal(trySettle(s, i, u)[0], 'denied');
        const got = settleIn(ledger, name, null);
        assert.equal(got.outcome, 'denied', where);
        assert.equal(got.ledger, ledger, where);
        compared++;
      } else {
        for (let u = 0; u <= LIMIT; u++) {
          const model = trySettle(s, i, u), got = settleIn(ledger, name, u);
          assert.equal(got.outcome, model[0] === 'accepted' ? 'settled' : model[0], `${where} settle(${name},${u})`);
          assert.equal(got.ledger, ledger, where);
          compared++;
        }
      }
      // Annullamento con prova: possibile solo senza consumo osservato positivo.
      if (!(isOpen(r) && r.used > 0)) {
        const model = tryCancel(s, i, true), got = cancelIn(ledger, name, true);
        same({ outcome: got.outcome === 'cancelled' ? 'accepted' : got.outcome, ledger: got.ledger }, model, s, `${where} cancel(${name})`);
      }
      // Senza prova nessuna prenotazione si annulla (una già annullata resta fuori: il modello dà conflitto, il codice idempotente).
      if (r.phase !== 'cancelled') {
        const got = cancelIn(ledger, name, false);
        assert.equal(tryCancel(s, i, false)[0], 'denied');
        assert.equal(got.outcome, 'denied', where);
        assert.equal(got.ledger, ledger, where);
        compared++;
      }
    });
  }
  assert.equal(states.length, EXPECTED_CORRECT.visited);
  assert.equal(compared, 27110);
});
