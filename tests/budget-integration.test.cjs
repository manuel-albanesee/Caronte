'use strict';
const test = require('node:test'); const assert = require('node:assert/strict');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { ROOT, delivery, repo, put, mkPlan } = require('./helpers/light-lab.cjs');
test.beforeEach(t => require('./helpers/protected-host.cjs').protectedHost(t));
const mod = name => require(path.join(ROOT, '.claude', 'routing', name));
const state = mod('state.cjs'), B = mod('formal/budget.cjs'), { settleUsage } = mod('budget-usage.cjs');
const FILES = ['src/a.js', 'docs/x.md'];
const EV = (n = 1) => ({ session_id: 's1', tool_use_id: 'u' + n, tool_input: { subagent_type: 'implementazione-sonnet', prompt: 'p' } });
const work = r => state.stateDir(r.root);
const file = r => path.join(B.ledgerDir(r.root), B.runKey('s1') + '.json');
const ledger = r => { const l = JSON.parse(fs.readFileSync(file(r), 'utf8')); assert.deepEqual(B.audit(l), []); return l; };
const record = (r, n = 1) => ledger(r).records[B.idOf(B.runKey('s1'), 'u' + n)];
const temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'budget-int-')));
function withPolicy(over, action) {
  const f = path.join(os.userInfo().homedir, '.caronte/formal/policy.json');
  const saved = fs.readFileSync(f, 'utf8');
  fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(saved), ...over }));
  try { return action(); } finally { fs.writeFileSync(f, saved); }
}
const RESERVE = { budgetMode: 'reserve', budgetLimitTokens: 10000, budgetSlots: 1 }; // quota di una delega: 10000
const line = (id, tokens) => JSON.stringify({ type: 'assistant', sessionId: 's1', uuid: 'x' + id, message: { id: 'msg_' + id, role: 'assistant', content: [], usage: { input_tokens: tokens, output_tokens: 0, cache_creation_input_tokens: 0 } } });
const transcript = (...lines) => { const f = path.join(temp(), 't.jsonl'); fs.writeFileSync(f, lines.join('\n') + '\n'); return f; };
const stop = (r, agent, t) => settleUsage(r.root, { hook_event_name: 'SubagentStop', session_id: 's1', agent_id: agent, agent_transcript_path: t });
const result = (r, n, agent) => settleUsage(r.root, { hook_event_name: 'PostToolUse', tool_name: 'Agent', session_id: 's1', tool_use_id: 'u' + n, tool_response: { agentId: agent } });
const end = (r, t) => settleUsage(r.root, { hook_event_name: 'SessionEnd', session_id: 's1', transcript_path: t });
const open = (r, n = 1) => { const plan = mkPlan(r, { files: FILES }); const warning = delivery.authorize(r.root, plan.id, EV(n)); return { plan, warning }; };
const bind = (r, agent) => state.bind(work(r), state.readGrant(work(r)), agent);
const close = (r, plan) => state.release(work(r), plan.id);

test('F07 T17: due deleghe oltre il limite: in reserve la seconda è negata e nessuna delega nasce', () => {
  withPolicy(RESERVE, () => {
    const r = repo();
    const a = open(r, 1);
    close(r, a.plan);
    assert.throws(() => open(r, 2), { code: 'BUDGET_DENIED' });
    assert.equal(state.readGrant(work(r)), null);
    assert.equal(ledger(r).reserved, 10000);
  });
});

test('F07 T17: in report la delega nasce e l\'avviso è restituito', () => {
  withPolicy({ ...RESERVE, budgetMode: 'report' }, () => {
    const r = repo();
    const a = open(r, 1);
    close(r, a.plan);
    const b = open(r, 2);
    assert.match(String(b.warning), /^Budget \(report\)/);
    assert.ok(state.readGrant(work(r)));
    assert.equal(record(r, 2).quota, 0);
  });
});

test('F07 T29: delega rifiutata per baseline superata annulla la prenotazione', () => {
  const r = repo();
  const plan = mkPlan(r, { files: FILES });
  put(r.root, 'docs/x.md', 'altro\n');
  assert.throws(() => delivery.authorize(r.root, plan.id, EV(1)), /Baseline superata/);
  assert.equal(record(r, 1).phase, 'cancelled');
  assert.equal(ledger(r).reserved, 0);
});

test('F07 T29: delega con stato incerto lascia la quota trattenuta', () => {
  const r = repo();
  const plan = mkPlan(r, { files: FILES });
  fs.mkdirSync(work(r), { recursive: true });
  fs.writeFileSync(path.join(work(r), 'active.json'), 'x');
  assert.throws(() => delivery.authorize(r.root, plan.id, EV(1)), { code: 'FV_UNCERTAIN' });
  assert.equal(record(r, 1).phase, 'unknown');
  assert.equal(ledger(r).reserved, 125000);
});

test('F07 T29: la stessa delega ripetuta usa la stessa prenotazione', () => {
  const r = repo();
  const plan = mkPlan(r, { files: FILES });
  delivery.authorize(r.root, plan.id, EV(1));
  delivery.authorize(r.root, plan.id, EV(1));
  assert.equal(Object.keys(ledger(r).records).length, 1);
  assert.equal(ledger(r).reserved, 125000);
});

test('F07 T29: fine del worker con delega presa: consumo misurato sulla prenotazione', () => {
  const r = repo();
  open(r, 1);
  bind(r, 'agente-1');
  stop(r, 'agente-1', transcript(line(1, 160), line(1, 160), line(2, 40)));
  const rec = record(r, 1);
  assert.equal(rec.phase, 'settled');
  assert.equal(rec.used, 200);
  assert.equal(rec.evidence, 'misurato');
  assert.equal(ledger(r).reserved, 0);
  const consumed = ledger(r).consumed;
  stop(r, 'agente-1', transcript(line(1, 160), line(1, 160), line(2, 40)));
  assert.equal(ledger(r).consumed, consumed);
  stop(r, 'agente-1', transcript(line(1, 160), line(3, 30)));
  const libero = Object.values(ledger(r).records).filter(x => x.kind === 'libero');
  assert.equal(libero.length, 1);
  assert.equal(libero[0].used, 30);
  assert.equal(ledger(r).consumed, consumed + 30);
});

test('F07 T29: worker che non ha preso la delega: il risultato dell\'Agent sposta il consumo sulla prenotazione', () => {
  const r = repo();
  open(r, 1);
  stop(r, 'agente-1', transcript(line(1, 100)));
  const before = ledger(r).consumed;
  assert.ok(Object.values(ledger(r).records).some(x => x.kind === 'libero'));
  result(r, 1, 'agente-1');
  const rec = record(r, 1);
  assert.equal(rec.phase, 'settled');
  assert.equal(rec.used, 100);
  assert.ok(!Object.values(ledger(r).records).some(x => x.kind === 'libero'));
  assert.equal(ledger(r).consumed, before);
  // ordine inverso
  const r2 = repo();
  open(r2, 1);
  result(r2, 1, 'agente-1');
  stop(r2, 'agente-1', transcript(line(1, 100)));
  const rec2 = record(r2, 1);
  assert.equal(rec2.phase, 'settled');
  assert.equal(rec2.used, 100);
  assert.ok(!Object.values(ledger(r2).records).some(x => x.kind === 'libero'));
  assert.equal(ledger(r2).consumed, before);
});

test('F07 T29: transcript incompleto stimato, transcript assente incerto', () => {
  const r = repo();
  open(r, 1);
  bind(r, 'agente-1');
  stop(r, 'agente-1', transcript('x'.repeat(8 * 1024 * 1024 + 16), line(1, 160)));
  const rec = record(r, 1);
  assert.equal(rec.evidence, 'stimato');
  assert.equal(rec.used, 125000);
  const r2 = repo();
  open(r2, 1);
  bind(r2, 'agente-1');
  stop(r2, 'agente-1', undefined);
  assert.equal(record(r2, 1).phase, 'unknown');
});

test('F07 T29: worker di sola lettura e coordinatore a fine sessione contati una volta', () => {
  const r = repo();
  stop(r, 'lettore', transcript(line(1, 100)));
  const t = transcript(line(2, 50));
  end(r, t);
  end(r, t);
  const l = ledger(r);
  assert.equal(l.consumed, 150);
  assert.equal(l.reserved, 0);
});

test('F07 T29: prenotazione orfana diventa incerta a fine sessione', () => {
  const r = repo();
  const a = open(r, 1);
  close(r, a.plan);
  const rewrite = rr => { const l = JSON.parse(fs.readFileSync(file(rr), 'utf8')); l.records[B.idOf(B.runKey('s1'), 'u1')].at = 0; fs.writeFileSync(file(rr), JSON.stringify(l)); };
  rewrite(r);
  end(r, transcript(line(9, 1)));
  assert.equal(record(r, 1).phase, 'unknown');
  assert.equal(ledger(r).reserved, 125000);
  const r2 = repo();
  open(r2, 1);
  rewrite(r2);
  end(r2, transcript(line(9, 1)));
  assert.equal(record(r2, 1).phase, 'held');
});

test('F07 T29: registro budget e stato della delega mai bloccati insieme', () => {
  const r = repo();
  const orig = fs.linkSync;
  const seen = new Set(); const bad = [];
  const activeLock = path.join(work(r), 'active.lock'), budgetLock = file(r) + '.lock';
  fs.linkSync = (a, b) => {
    const dest = String(b);
    if (dest.endsWith('.lock')) {
      if (dest === activeLock) { seen.add('active'); if (fs.existsSync(budgetLock)) bad.push('active con budget'); }
      else if (dest === budgetLock) { seen.add('budget'); if (fs.existsSync(activeLock)) bad.push('budget con active'); }
    }
    return orig.call(fs, a, b);
  };
  try {
    const a = open(r, 1);
    bind(r, 'agente-1');
    stop(r, 'agente-1', transcript(line(1, 10)));
    close(r, a.plan);
  } finally { fs.linkSync = orig; }
  assert.deepEqual(bad, []);
  assert.ok(seen.has('active') && seen.has('budget'));
});

test('F07 T29: caronte formal budget mostra limite, consumo, impegni, scostamento e assenza di tetto del provider', () => {
  const r = repo();
  const a = open(r, 1);
  close(r, a.plan);
  fs.cpSync(path.join(ROOT, ".claude", "routing"), path.join(r.root, ".claude", "routing"), { recursive: true, dereference: true }); // il laboratorio non include il kit formale e i moduli collegati
  const cli = require(path.join(ROOT, 'formal-cli.cjs'));
  const righe = [];
  const io = { root: r.root, out: x => righe.push(x), err: x => righe.push(x) };
  const code0 = cli.main(["budget"], io); assert.equal(code0, 0, righe.join("\n"));
  const text = righe.join('\n');
  for (const s of ['limite 2000000', 'consumo', 'impegni', 'scostamento', 'Nessun tetto reale del provider']) assert.ok(text.includes(s), s);
  const j = [];
  assert.equal(cli.main(['budget', '--json'], { root: r.root, out: x => j.push(x), err: x => j.push(x) }), 0);
  assert.ok(Array.isArray(JSON.parse(j.join('\n'))));
  fs.writeFileSync(file(r), 'x');
  assert.equal(cli.main(['budget'], { root: r.root, out: () => {}, err: () => {} }), 1);
  const p = spawnSync(process.execPath, [ROOT + '/.claude/hooks/record-telemetry.cjs'], { input: JSON.stringify({ hook_event_name: 'SessionEnd', session_id: 's1', cwd: r.root }), env: { ...process.env, CLAUDE_PROJECT_DIR: r.root } });
  assert.equal(p.status, 0);
  assert.equal(fs.readFileSync(file(r), 'utf8'), 'x');
});

test('F07 T29: consumo letto dal transcript: solo messaggi della sessione, token validi sommati, righe estranee ignorate', () => {
  const { usageSamples, sampleOf } = mod('telemetry.cjs');
  assert.deepEqual(usageSamples(undefined, 's1'), { samples: [], truncated: false });
  const row = (id, usage, over) => JSON.stringify({ type: 'assistant', sessionId: 's1', message: { id, usage }, ...over });
  const full = { input_tokens: 100, output_tokens: 20, cache_creation_input_tokens: 3 };
  const t = transcript('null', 'rotta', row('a', full), row('b', full, { sessionId: 's2' }), row('c', full, { type: 'user' }), row(7, full), row('d'),
    row('e', {}), row('f', { input_tokens: '5', output_tokens: -4, cache_creation_input_tokens: 1.5 }));
  const { samples, truncated } = usageSamples(t, 's1');
  assert.deepEqual([samples, truncated], [[['a', 123], ['e', 0], ['f', 0]].map(([id, tokens]) => ({ key: 's1\0' + id, tokens })), false]);
  assert.equal(sampleOf(null, 's1'), null);
});

test('F07 T29: eventi senza sessione, senza delega o di altri strumenti non toccano il registro', () => {
  const r = repo();
  open(r, 1);
  stop(r, 'agente-1', transcript(line(1, 100)));
  const before = fs.readFileSync(file(r), 'utf8');
  const base = { hook_event_name: 'PostToolUse', tool_name: 'Agent', session_id: 's1', tool_use_id: 'u1', tool_response: { agentId: 'agente-1' } };
  for (const over of [{ session_id: undefined }, { hook_event_name: 'Stop' }, { tool_name: 'Read' }, { tool_use_id: undefined }, { tool_response: undefined }, { tool_response: { agentId: 7 } }]) {
    assert.equal(settleUsage(r.root, { ...base, ...over }), null, JSON.stringify(over));
  }
  assert.equal(fs.readFileSync(file(r), 'utf8'), before);
  settleUsage(r.root, base);
  assert.equal(record(r, 1).phase, 'settled');
});

test('F07 T29: a fine sessione una prenotazione recente resta impegnata finché non scadono attesa e svuotamento', () => {
  const r = repo(), { plan } = open(r, 1);
  close(r, plan);
  const { drainTimeoutMs, lockWaitMs } = B.configOf(r.root);
  assert.ok(lockWaitMs > 0 && drainTimeoutMs > lockWaitMs);
  const l = JSON.parse(fs.readFileSync(file(r), 'utf8'));
  l.records[B.idOf(B.runKey('s1'), 'u1')].at = Date.now() - drainTimeoutMs;
  fs.writeFileSync(file(r), JSON.stringify(l));
  end(r, transcript(line(9, 1)));
  assert.equal(record(r, 1).phase, 'held');
});

test('F07 T29: readAll e render: nessuna sessione, registri dal più nuovo, illeggibile segnalato', () => {
  const r = repo(), cap = '\nNessun tetto reale del provider: il limite vale per le prenotazioni, non per ogni chiamata al modello.';
  assert.deepEqual(B.readAll(r.root), []);
  assert.equal(B.render([]), 'Budget: nessuna sessione registrata.' + cap);
  open(r, 1);
  const dir = B.ledgerDir(r.root), run = B.runKey('s1');
  fs.writeFileSync(path.join(dir, 'altra.json'), 'x');
  fs.writeFileSync(path.join(dir, 'nota.txt'), 'x');
  fs.utimesSync(path.join(dir, 'altra.json'), 1000, 1000);
  const rows = B.readAll(r.root);
  assert.deepEqual(rows.map(row => row.run), [run, 'altra']);
  assert.ok(rows[1].error);
  assert.equal(B.render(rows), 'Sessione ' + run + ': limite 2000000, consumo 0, impegni 125000, residuo 1875000, scostamento 0; prenotazioni aperte 1, incerte 0\nSessione altra: ' + rows[1].error + cap);
  assert.match(B.render([{ ...rows[0], suspended: { id: 'x' } }]), /, ammissioni sospese; prenotazioni aperte 1/);
});

const book = (l, id, quota) => B.reserve(l, { id, digest: id, kind: 'delega', quota, at: 1 }, { enforce: true }).ledger;
const spent = (l, id, agent, tokens) => B.finish(l, { agent, id, evidence: 'misurato', samples: [{ key: agent + id + tokens, tokens }], at: 2 });

test('F07 T17: un consumo adottato pari alla quota non sospende, uno in più sì', () => {
  for (const [tokens, outcome] of [[100, 'settled'], [101, 'overrun']]) {
    const free = spent(book(B.emptyLedger('r', 1000), 'w', 100), null, 'a1', tokens).ledger;
    const linked = B.attach(free, { id: 'w', agent: 'a1' });
    assert.deepEqual([linked.outcome, linked.ledger.suspended === null, linked.ledger.records.w.used], [outcome, tokens === 100, tokens]);
  }
});

test('F07 T17: una seconda prenotazione dello stesso worker si lega senza toccare quella già chiusa', () => {
  const first = spent(B.attach(book(B.emptyLedger('r', 1000), 'w1', 100), { id: 'w1', agent: 'a1' }).ledger, 'w1', 'a1', 40).ledger;
  const second = B.attach(book(first, 'w2', 100), { id: 'w2', agent: 'a1' });
  assert.equal(second.outcome, 'attached');
  assert.deepEqual(second.ledger.records.w1, first.records.w1);
  assert.deepEqual([second.ledger.records.w2.phase, second.ledger.reserved], ['held', 100]);
});

test('F07 T17: con un id mai prenotato il consumo va alla prenotazione legata al worker', () => {
  const linked = B.attach(book(B.emptyLedger('r', 1000), 'w', 100), { id: 'w', agent: 'a1' }).ledger;
  const done = spent(linked, 'ignoto', 'a1', 40);
  assert.deepEqual([done.outcome, done.ledger.records.w.used, Object.keys(done.ledger.records)], ['settled', 40, ['w']]);
});

test('F07 T17: un\'azione rifiutata annulla solo la prenotazione nata con lei', () => {
  const fail = () => { throw Object.assign(Error('rifiutata'), { budgetNotStarted: true }); };
  withPolicy(RESERVE, () => {
    const r = repo(), request = { session: 's1', requestId: 'u1', requestDigest: B.hash('d'), kind: 'delega' };
    assert.equal(B.guarded(r.root, request, () => 7).value, 7);
    assert.throws(() => B.guarded(r.root, request, fail), /rifiutata/);
    assert.deepEqual([record(r, 1).phase, ledger(r).reserved], ['held', 10000]);
  });
  withPolicy({ ...RESERVE, budgetMode: 'report' }, () => {
    const r = repo(), request = n => ({ session: 's1', requestId: 'u' + n, requestDigest: B.hash('d' + n), kind: 'delega' });
    B.guarded(r.root, request(1), () => 7);
    assert.throws(() => B.guarded(r.root, request(2), fail), /rifiutata/);
    assert.deepEqual([record(r, 1).phase, record(r, 2).phase], ['held', 'cancelled']);
  });
});
