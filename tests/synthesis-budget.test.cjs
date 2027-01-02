'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const Module = require('node:module');
const crypto = require('node:crypto');
const source = path.resolve(__dirname, '../.claude/routing/formal/budget.cjs');
const b = require(source);
const scope = require('../formal/synthesis/scope.json');
const currentScope = require('../formal/synthesis/scope-v2.json');
const corpus = require('./fixtures/synthesis/reserve-public.json');
const run = b.runKey('fixture');
const req = (name, quota) => ({ id: b.idOf(run, name), digest: b.hash('test', name, String(quota)), quota, kind: 'delega', at: 10 });
const reserve = (ledger, name, quota, enforce = true) => b.reserve(ledger, req(name, quota), { enforce });

test('le revisioni storica e corrente corrispondono ai rispettivi perimetri', () => {
  const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  assert.equal(sha(path.join(__dirname, '../formal/synthesis/archive/budget-e01.cjs')), scope.sourceSha256);
  assert.equal(sha(source), currentScope.sourceSha256);
});
test('908 coppie sequenziali esaustive con limiti dichiarati', () => {
  let count = 0;
  for (let limit = 1; limit <= 12; limit++) for (let q = 0; q <= limit; q++) for (let r = 0; r <= limit + 1; r++) {
    const first = reserve(b.emptyLedger(run, limit), 'a', q);
    assert.equal(first.outcome, 'accepted');
    const second = reserve(first.ledger, 'b', r);
    assert.equal(second.outcome, q + r <= limit ? 'accepted' : 'denied');
    // Oracolo aritmetico autonomo: nessuna transizione del registro calcola l'atteso.
    const accepted = q + r <= limit;
    assert.deepEqual({ limit: second.ledger.limit, consumed: second.ledger.consumed, reserved: second.ledger.reserved, suspended: second.ledger.suspended, records: Object.keys(second.ledger.records).length },
      { limit, consumed: 0, reserved: q + (accepted ? r : 0), suspended: null, records: accepted ? 2 : 1 });
    if (!accepted) assert.strictEqual(second.ledger, first.ledger);
    assert.deepEqual(b.audit(second.ledger), []);
    count++;
  }
  assert.equal(count, 908);
});
test('riproduce il log del pacchetto, incluso overrun e sospensione', () => {
  const start = b.emptyLedger(run, 10), a = reserve(start, 'a', 7);
  const settled = b.settle(a.ledger, { id: req('a', 7).id, evidence: 'misurato', samples: [{ key: 'one', tokens: 12 }] });
  const cases = [ ['prima', a], ['retry', reserve(a.ledger, 'a', 7)], ['conflitto', reserve(a.ledger, 'a', 6)], ['limite', reserve(a.ledger, 'b', 4)], ['report', reserve(a.ledger, 'b', 4, false)], ['sforamento', settled], ['sospeso', reserve(settled.ledger, 'b', 1)], ['ignoto', b.markUnknown(a.ledger, { id: req('a', 7).id })], ['annullo senza prova', b.cancel(a.ledger, { id: req('a', 7).id, proven: false })] ];
  const lines = cases.map(([label, x]) => `${label} ${x.outcome} ${x.ledger.consumed} ${x.ledger.reserved} ${!!x.ledger.suspended}`);
  assert.equal(lines.join('\n') + '\nCoppie sequenziali verificate 908\n', fs.readFileSync(path.join(__dirname, '../formal/synthesis/budget-baseline.log'), 'utf8'));
  const probe = spawnSync(process.execPath, [path.join(__dirname, '../formal/synthesis/budget-probe.cjs'), path.join(__dirname, '..')], { encoding: 'utf8' });
  assert.equal(probe.status, 0, probe.stderr);
  assert.equal(probe.stdout, fs.readFileSync(path.join(__dirname, '../formal/synthesis/budget-baseline.log'), 'utf8'));
  assert.deepEqual({ outcome: settled.outcome, consumed: settled.ledger.consumed, reserved: settled.ledger.reserved, suspended: settled.ledger.suspended },
    { outcome: 'overrun', consumed: 12, reserved: 0, suspended: { id: req('a', 7).id, used: 12, quota: 7 } });
});
test('stesso id e digest diverso è conflitto anche con quota uguale', () => {
  const first = reserve(b.emptyLedger(run, 10), 'a', 7);
  const request = { ...req('a', 7), digest: 'differente' };
  const result = b.reserve(first.ledger, request, { enforce: true });
  assert.equal(result.outcome, 'conflict'); assert.strictEqual(result.ledger, first.ledger);
});
test('limite abbassato sotto gli impegni sospende le ammissioni', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synthesis-budget-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  assert.equal(spawnSync('git', ['init', '-q', root]).status, 0);
  const cfg = limit => ({ budgetLimitTokens: limit, auditRetentionDays: 14, lockWaitMs: 1000 });
  b.update(root, 's', cfg(10), ledger => reserve(ledger, 'a', 7));
  const result = b.update(root, 's', cfg(6), ledger => reserve(ledger, 'b', 1));
  assert.equal(result.outcome, 'suspended');
  assert.equal(result.summary.limit, 6);
  assert.deepEqual(result.summary.suspended, { id: null, used: 7, quota: 6 });
});
test('il corpus pubblico rileva la mutazione della soglia', () => {
  const code = fs.readFileSync(source, 'utf8');
  const mutated = code.replace('ledger.consumed + ledger.reserved + quota > ledger.limit', 'ledger.consumed + ledger.reserved + quota >= ledger.limit');
  assert.notEqual(mutated, code);
  const mod = new Module(source, module); mod.filename = source; mod.paths = module.paths; mod._compile(mutated, source);
  const failures = corpus.filter(c => mod.exports.reserve(mod.exports.emptyLedger(run, c.limit), req('a', c.quota), { enforce: true }).outcome !== c.expected);
  assert.deepEqual(failures.map(c => c.quota), [10]);
  for (const c of corpus) assert.equal(reserve(b.emptyLedger(run, c.limit), 'a', c.quota).outcome, c.expected);
});
