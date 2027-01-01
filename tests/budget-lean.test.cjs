'use strict';
// Il registro del budget e il modello provato in Lean danno lo stesso risultato sugli stessi passi.
// I vettori li stampa formal/lean (job CI `lean`); qui si ripetono sul codice vero, senza Lean.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const B = require('../.claude/routing/formal/budget.cjs');

const LEAN = path.join(__dirname, '..', 'formal', 'lean');
const read = name => fs.readFileSync(path.join(LEAN, name), 'utf8');
const vectors = JSON.parse(read('vectors.json'));
const request = id => 'richiesta-' + id, worker = id => 'worker-' + id;
const evidence = estimated => (estimated ? 'stimato' : 'misurato');
const samples = (key, tokens) => [{ key, tokens }];
const APPLY = {
  reserve: (ledger, id, quota, enforce) => B.reserve(ledger, { id: request(id), digest: 'quota-' + quota, kind: 'delega', quota, at: 0 }, { enforce }),
  settle: (ledger, id, tokens, estimated) => B.settle(ledger, { id: request(id), evidence: evidence(estimated), samples: samples(id + '-' + tokens, tokens) }),
  markUnknown: (ledger, id) => B.markUnknown(ledger, { id: request(id) }),
  cancel: (ledger, id, proven) => B.cancel(ledger, { id: request(id), proven }),
  charge: (ledger, id, tokens, estimated) => B.charge(ledger, { agent: worker(id), evidence: evidence(estimated), samples: samples(worker(id), tokens), at: 0 }),
  attach: (ledger, id, agent) => B.attach(ledger, { id: request(id), agent: worker(agent) }),
};

test('F07 T17: il registro segue il modello provato in Lean, passo per passo', () => {
  const seen = new Set();
  for (const [index, { limit, steps }] of vectors.entries()) {
    let ledger = B.emptyLedger('run', limit);
    for (const [[name, ...args], outcome, consumed, reserved, suspended] of steps) {
      const result = APPLY[name](ledger, ...args), where = `sequenza ${index}, ${name} ${args.join(' ')}`;
      ledger = result.ledger;
      assert.deepEqual([result.outcome, ledger.consumed, ledger.reserved, ledger.suspended !== null], [outcome, consumed, reserved, suspended], where);
      assert.deepEqual(B.audit(ledger), [], where);
      seen.add(name + ' ' + outcome);
    }
  }
  assert.ok(vectors.length >= 100);
  // Ogni esito del modello compare almeno una volta: i vettori non provano solo i casi facili.
  for (const wanted of ['reserve accepted', 'reserve would-deny', 'reserve denied', 'reserve suspended', 'reserve idempotent', 'reserve conflict', 'settle settled', 'settle overrun', 'settle denied',
    'settle conflict', 'settle idempotent', 'markUnknown unknown', 'cancel cancelled', 'cancel denied', 'cancel idempotent', 'charge settled', 'charge overrun', 'charge idempotent',
    'attach attached', 'attach settled', 'attach overrun', 'attach idempotent']) assert.ok(seen.has(wanted), wanted);
});

test('F07 T17: fuori dagli interi esatti il registro si ferma invece di sbagliare i conti', () => {
  const max = Number.MAX_SAFE_INTEGER;
  const hold = (ledger, id, quota) => B.reserve(ledger, { id, digest: id, kind: 'delega', quota, at: 0 }, { enforce: true });
  for (const quota of [max + 1, 1.5, -1, NaN]) assert.equal(hold(B.emptyLedger('run', max), 'a', quota).outcome, 'denied', String(quota));
  const pay = (ledger, key, tokens) => B.charge(ledger, { evidence: 'misurato', samples: samples(key, tokens), at: 0 });
  assert.equal(pay(B.emptyLedger('run', 10), 'a', max + 1).outcome, 'denied');
  const past = pay(pay(B.emptyLedger('run', max), 'a', max).ledger, 'b', 2).ledger;
  assert.ok(B.audit(past).includes('valori non negativi'), 'un registro così non viene più letto: nessuna ammissione');
});

test('la prova Lean è completa: nessun passaggio saltato, nessun assioma, versione fissata', () => {
  const proof = read('Caronte/Budget.lean') + read('Caronte/Vectors.lean');
  assert.doesNotMatch(proof, /\b(sorry|admit|axiom|native_decide|unsafe|implemented_by|extern|partial)\b/);
  assert.doesNotMatch(proof, /^import (?!Caronte\.)/m);
  assert.equal(read('lean-toolchain'), 'leanprover/lean4:v4.26.0\n');
  const checked = [...read('Check.lean').matchAll(/^#print axioms Caronte\.(\w+)$/gm)].map(match => match[1]);
  assert.deepEqual(checked, ['inv_from_empty', 'admit_bound', 'suspended_denies', 'retry_idem', 'settle_within', 'unknown_holds', 'cancel_needs_proof']);
  for (const name of checked) assert.match(proof, new RegExp('^theorem ' + name + '\\b', 'm'), name);
});

// ---- formal/lean/check.cjs, con un Lean finto ----
const os = require('node:os');
const lean = require('../formal/lean/check.cjs');
const THEOREMS = [...read('Check.lean').matchAll(/^#print axioms (\S+)$/gm)].map(match => match[1]);
const AXIOMS = THEOREMS.map((name, i) => `'${name}' ${i ? 'depends on axioms: [propext, Quot.sound]' : 'does not depend on any axioms'}`).join('\n') + '\n';
const reply = (stdout, extra = {}) => ({ status: 0, stdout, stderr: '', ...extra });
function fakeLean(over = {}) {
  const answers = { build: reply('Build completed successfully.\n'), env: reply(AXIOMS), exe: reply(read('vectors.json')), admission: reply(read('admission-vectors.json')), ...over }, calls = [];
  return { calls, run: (dir, args) => { calls.push([dir, ...args]); return answers[args[0] === 'exe' && args[1] === 'admissionVectors' ? 'admission' : args[0]]; } };
}

test('controllo della prova: tutto in ordine', () => {
  const { calls, run } = fakeLean(), out = [];
  assert.equal(lean.main({ run, out: text => out.push(text) }), 0);
  assert.match(out.join('\n'), /^Prova Lean valida/);
  assert.deepEqual(calls, [[LEAN, 'build'], [LEAN, 'env', 'lean', 'Check.lean'], [LEAN, 'exe', 'admissionVectors'], [LEAN, 'exe', 'vettori']]);
  assert.deepEqual(lean.check({ run: fakeLean({ exe: reply(read('vectors.json').replace(/\n/g, '\r\n')), env: reply(AXIOMS.replace(/\n/g, '\r\n')) }).run }), []);
});

test('controllo della prova: ogni guasto ha il suo messaggio e uscita 1', () => {
  const problems = over => lean.check({ run: fakeLean(over).run });
  const failed = fakeLean({ build: reply('errore di tipo', { status: 1, stderr: ' riga 3' }) }), err = [];
  assert.equal(lean.main({ run: failed.run, err: text => err.push(text) }), 1);
  assert.deepEqual(err, ['compilazione: uscita 1\nerrore di tipo riga 3']);
  assert.equal(failed.calls.length, 1, 'senza compilazione non si controlla altro');
  assert.deepEqual(problems({ build: { error: Error('spawn lake ENOENT') } }), ['compilazione: spawn lake ENOENT']);
  assert.deepEqual(problems({ build: reply("warning: declaration uses 'sorry'") }), ['la prova contiene passaggi saltati']);
  assert.deepEqual(problems({ admission: reply('[]\n') }), ['admission-vectors.json non coincide con il modello']);
  assert.deepEqual(problems({ exe: reply('[]\n') }), ['vectors.json non coincide con il modello: rigeneralo con lake exe vettori > vectors.json']);
  assert.deepEqual(problems({ env: reply(AXIOMS.replace('Quot.sound', 'sorryAx')) }), [THEOREMS[1] + ' usa assiomi non ammessi: sorryAx']);
  assert.deepEqual(problems({ env: reply(AXIOMS.split('\n').slice(1).join('\n')) }), ['teorema non controllato: ' + THEOREMS[0]]);
});

test('controllo della prova: un elenco vuoto di teoremi non vale come prova', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-lean-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'Check.lean'), '');
  fs.writeFileSync(path.join(dir, 'vectors.json'), read('vectors.json'));
  fs.writeFileSync(path.join(dir, 'admission-vectors.json'), read('admission-vectors.json'));
  assert.deepEqual(lean.check({ dir, run: fakeLean().run }), ['Check.lean non elenca nessun teorema']);
});

test('controllo della prova: esegue lake nella cartella indicata', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-lean-')), saved = process.env.PATH;
  t.after(() => { process.env.PATH = saved; fs.rmSync(dir, { recursive: true, force: true }); });
  fs.writeFileSync(path.join(dir, 'Check.lean'), '');
  process.env.PATH = dir;
  assert.match(lean.check({ dir })[0], /^compilazione: spawnSync lake /);
});
