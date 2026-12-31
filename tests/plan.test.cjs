'use strict';
// Piano come DAG (F01, F07 T18): schema, derivazione dal manifest, vincoli per Z3 e validatore del testimone.
const test = require('node:test');
const assert = require('node:assert/strict');
const { validatePlan, derivePlan, compilePlan, witnessOf, validateWitness } = require('../.claude/routing/formal/plan.cjs');
const { enumerate } = require('./helpers/plan-enumerate.cjs');

const task = (taskId, over = {}) => ({ taskId, dependsOn: [], duration: 1, worktreeId: 'main', access: 'write', allowedProfiles: ['a'], ...over });
const planOf = (tasks, over = {}) => ({ schemaVersion: 1, planId: 'piano', tasks, ...over });
const check = (value, maxTasks = 32) => validatePlan(value, { maxTasks });
const refused = (value, field, taskId, maxTasks) =>
  assert.deepEqual(check(value, maxTasks), { ok: false, code: 'FV_PLAN_INVALID', field, ...(taskId === undefined ? {} : { taskId }) });
const without = (value, name) => { const copy = { ...value }; delete copy[name]; return copy; };

test('F01 T18: un piano completo è accettato così com\'è', () => {
  const plan = planOf([task('uno', { deadline: 1_000_000, reservation: 'porta', stage: '01_uno', duration: 1_000_000 }),
    task('due', { dependsOn: ['uno'], access: 'read', allowedProfiles: ['a', 'ecc:b'] })], { horizon: 1_000_000, maxCost: 0 });
  assert.deepEqual(check(plan, 2), { ok: true, plan });
  assert.equal(check(planOf([task('uno')], { horizon: 1, maxCost: 1_000_000_000 }), 1).ok, true);
});

test('F01 T18: ogni campo del piano sbagliato è rifiutato con il suo nome', () => {
  const good = planOf([task('uno')]);
  for (const value of [null, [], 'x', 3]) refused(value, '');
  refused({ ...good, extra: 1 }, 'extra');
  for (const name of ['schemaVersion', 'planId', 'tasks']) refused(without(good, name), name);
  const wrong = {
    schemaVersion: [0, 2, '1'], planId: ['', 'a b', 'x'.repeat(81), 7], horizon: [0, 1.5, 1_000_001, '3', null],
    maxCost: [-1, 1_000_000_001, 0.5], tasks: [[], {}, null],
  };
  for (const [name, values] of Object.entries(wrong)) for (const value of values) refused({ ...good, [name]: value }, name);
  refused(planOf([task('uno'), task('due')]), 'tasks', undefined, 1);
});

test('F01 T18: ogni campo del task sbagliato è rifiutato con campo e task', () => {
  const good = task('uno');
  refused(planOf([null]), '');
  refused(planOf([{ ...good, extra: 1 }]), 'extra', 'uno');
  for (const name of ['dependsOn', 'duration', 'worktreeId', 'access', 'allowedProfiles']) refused(planOf([without(good, name)]), name, 'uno');
  refused(planOf([without(good, 'taskId')]), 'taskId');
  const wrong = {
    dependsOn: [['b', 'b'], 'b', ['a b'], [1]], duration: [0, -1, 1.5, 1_000_001, '1'], deadline: [0, 1_000_001, null], worktreeId: ['', '../x'],
    access: ['scrive', undefined], allowedProfiles: [[], ['a', 'a'], ['a b'], ['x'.repeat(81)]], reservation: ['', 'a b'], stage: ['', 'a/b'],
  };
  for (const [name, values] of Object.entries(wrong)) for (const value of values) refused(planOf([{ ...good, [name]: value }]), name, 'uno');
  refused(planOf([task('primo'), { ...good, duration: 0 }]), 'duration', 'uno');
});

test('F01 T18: duplicati, riferimenti mancanti e cicli sono rifiutati', () => {
  refused(planOf([task('uno'), task('due'), task('due')]), 'taskId', 'due');
  refused(planOf([task('uno'), task('due', { dependsOn: ['uno', 'tre'] })]), 'dependsOn', 'due');
  refused(planOf([task('uno', { dependsOn: ['uno'] })]), 'dependsOn', 'uno');
  refused(planOf([task('zero'), task('uno', { dependsOn: ['tre'] }), task('due', { dependsOn: ['uno'] }), task('tre', { dependsOn: ['due'] })]), 'dependsOn', 'uno');
  assert.equal(check(planOf([task('tre', { dependsOn: ['due'] }), task('due', { dependsOn: ['uno'] }), task('uno')])).ok, true);
});

test('F01 T18: senza piano dichiarato ogni fase del manifest è un task', () => {
  const manifest = { runId: 'run-001', stages: [{ id: '01_a', dependsOn: [], profile: 'implementazione-sonnet' }, { id: '02_b', dependsOn: ['01_a'] }] };
  const plan = derivePlan(manifest, { '02_b': ['a', 'b'] });
  assert.deepEqual(plan, { schemaVersion: 1, planId: 'run-001', tasks: [
    { taskId: '01_a', dependsOn: [], duration: 1, worktreeId: 'main', access: 'write', allowedProfiles: ['implementazione-sonnet'], stage: '01_a' },
    { taskId: '02_b', dependsOn: ['01_a'], duration: 1, worktreeId: 'main', access: 'write', allowedProfiles: ['a', 'b'], stage: '02_b' },
  ] });
  assert.equal(check(plan).ok, true);
});

test('F01 T18: il testo per Z3 è esatto e non contiene nomi del piano', () => {
  const plan = planOf([task('uno', { allowedProfiles: ['caro', 'ignoto', 'poco'], reservation: 'porta', duration: 2 }),
    task('due', { dependsOn: ['uno'], deadline: 5, allowedProfiles: ['poco'], reservation: 'porta' })], { maxCost: 9 });
  const { text, names, digest } = compilePlan(plan, { costs: { caro: 7, poco: 1 }, budget: 8 });
  assert.equal(text, `(set-option :produce-models true)
(set-option :produce-unsat-cores true)
(set-option :smt.core.minimize true)
(set-logic QF_LIA)
(declare-const s0 Int)
(declare-const p0 Int)
(declare-const k0 Int)
(declare-const s1 Int)
(declare-const p1 Int)
(declare-const k1 Int)
(assert (! (>= s0 0) :named c0))
(assert (! (<= (+ s0 2) 3) :named c1))
(assert (! (>= s1 0) :named c2))
(assert (! (<= (+ s1 1) 3) :named c3))
(assert (! (<= (+ s1 1) 5) :named c4))
(assert (! (<= (+ s0 2) s1) :named c5))
(assert (! (or (<= (+ s0 2) s1) (<= (+ s1 1) s0)) :named c6))
(assert (! (or (<= (+ s0 2) s1) (<= (+ s1 1) s0)) :named c7))
(assert (! (or false (and (= p0 0) (= k0 7)) (and (= p0 2) (= k0 1))) :named c8))
(assert (! (or false (and (= p1 0) (= k1 1))) :named c9))
(assert (! (<= (+ 0 k0 k1) 8) :named c10))
(check-sat)
(get-value (s0 p0 s1 p1))
(get-unsat-core)
`);
  assert.deepEqual(Object.values(names).map(name => name.kind),
    ['START', 'HORIZON', 'START', 'HORIZON', 'DEADLINE', 'DEP', 'EXCL_WT', 'EXCL_RES', 'PROFILE', 'PROFILE', 'BUDGET']);
  assert.deepEqual(names.c0, { kind: 'START', tasks: ['uno'], why: 'inizio non negativo' });
  assert.deepEqual(names.c1, { kind: 'HORIZON', tasks: ['uno'], why: 'fine entro l\'orizzonte 3' });
  assert.deepEqual(names.c4, { kind: 'DEADLINE', tasks: ['due'], why: 'fine entro la scadenza 5' });
  assert.deepEqual(names.c5, { kind: 'DEP', tasks: ['uno', 'due'], why: 'due parte dopo la fine di uno' });
  assert.deepEqual(names.c6, { kind: 'EXCL_WT', tasks: ['uno', 'due'], why: 'scrivono entrambi nel worktree main' });
  assert.deepEqual(names.c7, { kind: 'EXCL_RES', tasks: ['uno', 'due'], why: 'usano entrambi la risorsa porta' });
  assert.deepEqual(names.c8, { kind: 'PROFILE', tasks: ['uno'], why: 'un profilo fra caro, ignoto, poco' });
  assert.deepEqual(names.c10, { kind: 'BUDGET', tasks: ['uno', 'due'], why: 'costo totale entro 8' });
  assert.match(digest, /^[0-9a-f]{64}$/);
  assert.notEqual(digest, compilePlan(plan, { costs: { caro: 7, poco: 1 }, budget: 7 }).digest);
});

test('F01 T18: senza limiti di costo, conflitti o scadenze quei vincoli non compaiono', () => {
  const plan = planOf([task('uno', { access: 'read' }), task('due'), task('tre', { worktreeId: 'altro', reservation: 'x' })]);
  const kinds = Object.values(compilePlan(plan).names).map(name => name.kind);
  assert.deepEqual([...new Set(kinds)], ['START', 'HORIZON', 'PROFILE']);
  assert.match(compilePlan(plan).text, /\(or false \(and \(= p0 0\) \(= k0 0\)\)\)/);
  assert.match(compilePlan(plan, { budget: 4 }).text, /\(<= \(\+ 0 k0 k1 k2\) 4\)/);
  assert.match(compilePlan({ ...plan, horizon: 7 }).text, /\(<= \(\+ s2 1\) 7\)/);
});

test('F01 T18: dai valori di Z3 al testimone per task', () => {
  const plan = planOf([task('uno', { allowedProfiles: ['a', 'b'] }), task('due')]);
  assert.deepEqual(witnessOf(plan, { s0: 1, p0: 1, s1: 0, p1: 0 }), { uno: { start: 1, profile: 'b' }, due: { start: 0, profile: 'a' } });
});

test('F01 T18: il validatore spiega ogni testimone sbagliato', () => {
  const plan = planOf([task('uno', { duration: 2 }), task('due', { dependsOn: ['uno'], deadline: 4, allowedProfiles: ['a', 'b'] }),
    task('tre', { worktreeId: 'altro', access: 'read' })], { horizon: 5 });
  const at = (one, two, three = 0, profile = 'a') => ({ uno: { start: one, profile: 'a' }, due: { start: two, profile }, tre: { start: three, profile: 'a' } });
  const problems = (witness, host) => validateWitness(plan, witness, host).problems;
  assert.deepEqual(validateWitness(plan, at(0, 2)), { ok: true, problems: [] });
  assert.deepEqual(validateWitness(plan, at(1, 3, 4)), { ok: true, problems: [] });
  assert.deepEqual(problems(at(-1, 2)), ['uno: inizio non valido']);
  assert.deepEqual(problems(at(0.5, 3)), ['uno: inizio non valido']);
  assert.deepEqual(problems({}), ['uno: inizio non valido', 'due: inizio non valido', 'tre: inizio non valido']);
  assert.deepEqual(problems(at(0, 2, 5)), ['tre: fine oltre l\'orizzonte']);
  assert.deepEqual(problems(at(0, 4)), ['due: fine oltre la scadenza']);
  assert.deepEqual(problems(at(0, 2, 0, 'z')), ['due: profilo non ammesso']);
  assert.deepEqual(problems(at(0, 2, 0, 'b'), { costs: { a: 1 } }), ['due: profilo non ammesso']);
  assert.deepEqual(problems(at(0, 1)), ['due: parte prima della fine di uno', 'uno e due: sovrapposti sulla stessa risorsa']);
  assert.deepEqual(problems(at(0, 2), { costs: { a: 2 }, budget: 5 }), ['costo 6 oltre il limite 5']);
  assert.deepEqual(problems(at(0, 2), { costs: { a: 2 }, budget: 6 }), []);
  assert.deepEqual(problems(at(0, 2), { budget: 0 }), []);
  assert.deepEqual(problems(at(0, 2), { costs: { a: 2 } }), []);
});

// Piani piccoli: il validatore deve concordare con l'enumerazione su ogni assegnazione possibile.
const SMALL = [
  ['due scrittori', planOf([task('uno'), task('due')])],
  ['scadenza impossibile', planOf([task('uno', { duration: 2, deadline: 1 })])],
  ['catena con scadenza', planOf([task('uno'), task('due', { dependsOn: ['uno'], deadline: 2 }), task('tre', { dependsOn: ['uno'] })])],
  ['risorsa comune', planOf([task('uno', { access: 'read', reservation: 'r' }), task('due', { worktreeId: 'b', reservation: 'r', duration: 2 }), task('tre', { worktreeId: 'c' })])],
  ['costo', planOf([task('uno', { allowedProfiles: ['a', 'b'] }), task('due', { allowedProfiles: ['b', 'z'] })], { maxCost: 5 }), { costs: { a: 1, b: 3 }, budget: 4 }],
];
for (const [label, plan, host] of SMALL) {
  test('F07 T18: validatore ed enumerazione concordano (' + label + ')', () => {
    const { valid, refused: bad } = enumerate(plan, host);
    assert.ok(bad.length > 0);
    assert.equal(valid.length > 0, label !== 'scadenza impossibile');
    for (const witness of valid) assert.deepEqual(validateWitness(plan, witness, host).problems, []);
    for (const witness of bad) assert.equal(validateWitness(plan, witness, host).ok, false, JSON.stringify(witness));
  });
}

test('F01 T18: anche due task non vicini che scrivono nello stesso worktree sono esclusi', () => {
  const plan = planOf([task('uno'), task('lettore', { access: 'read' }), task('altro', { worktreeId: 'b' }), task('ultimo')]);
  const pairs = Object.values(compilePlan(plan).names).filter(rule => rule.kind === 'EXCL_WT').map(rule => rule.tasks);
  assert.deepEqual(pairs, [['uno', 'ultimo']]);
});
