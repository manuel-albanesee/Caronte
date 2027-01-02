'use strict';
// Planner con Z3 (F01, F07 T18): esiti del processo, testimone ricontrollato, gate ICM e ripianificazione.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { tempDir } = require('./helpers/formal-lab.cjs');
const { enumerate } = require('./helpers/plan-enumerate.cjs');
const { SAT, readAnswer, solvePlan, replan, gateCheck, explain, inspect, render } = require('../.claude/routing/formal/planner.cjs');
const { locateZ3, runZ3 } = require('../.claude/routing/formal/z3.cjs');
const { resolveZ3 } = require('../tools/formal-tools/formal-tools.cjs');
const { compilePlan } = require('../.claude/routing/formal/plan.cjs');
const { FIELDS } = require('../.claude/routing/formal/config.cjs');
const { filePath, loadRun, gate } = require('../.claude/routing/icm.cjs');
const { main } = require('../formal-cli.cjs');

const REAL = resolveZ3();
// In CI Z3 è sempre installato: lì la sua assenza è un errore. In locale i soli test col programma vero si saltano.
const real = { skip: REAL.code && !process.env.CI ? 'Z3 non installato' : false };
const task = (taskId, over = {}) => ({ taskId, dependsOn: [], duration: 1, worktreeId: 'main', access: 'write', allowedProfiles: ['a'], ...over });
const planOf = (tasks, over = {}) => ({ schemaVersion: 1, planId: 'piano', tasks, ...over });
const FAKE = { file: path.join(path.sep, 'finto', 'z3'), version: '0', sha256: 'f'.repeat(64) };
const answering = (stdout, over = {}) => () => ({ status: 0, signal: null, stdout, stderr: '', ...over });
const config = over => ({ ...Object.fromEntries(Object.entries(FIELDS).map(([name, field]) => [name, field.fallback])), ...over });
const policy = (mode, over) => ({ effective: config({ mode, ...over }) });
const ONE = planOf([task('uno')]);
const ONE_SAT = 'sat\n((s0 0)\n (p0 0))\n(error "unsat core is not available")\n';

// ---- processo ----
test('F07 T18: Z3 parte senza shell, con ambiente vuoto e limiti di tempo, memoria e output', () => {
  let call;
  runZ3(FAKE.file, 'testo', 1500, (...args) => { call = args; return 'esito'; });
  const [file, args, options] = call;
  assert.equal(file, FAKE.file);
  assert.deepEqual(args, ['-smt2', '-in', '-T:2', 'memory_max_size=256']);
  assert.deepEqual(options, { shell: false, windowsHide: true, cwd: path.dirname(FAKE.file), env: process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {},
    input: 'testo', encoding: 'utf8', timeout: 2000, killSignal: 'SIGKILL', maxBuffer: 1024 * 1024 });
  assert.equal(runZ3(FAKE.file, '', 100, () => 'esito'), 'esito');
});

test('F07 T18: su Windows passa solo SystemRoot', t => {
  const before = process.env.SystemRoot;
  t.after(() => { if (before === undefined) delete process.env.SystemRoot; else process.env.SystemRoot = before; });
  process.env.SystemRoot = 'X:\\Windows';
  runZ3(FAKE.file, '', 100, (file, args, options) => assert.deepEqual(options.env, { SystemRoot: 'X:\\Windows' }));
});

test('F07 T18: Z3 si trova solo dal manifest e con l\'impronta giusta', t => {
  const home = tempDir(t), root = path.join(home, '.caronte', 'formal-tools');
  const found = () => resolveZ3({ env: {}, home });
  assert.deepEqual(found(), { code: 'FV_Z3_MISSING' });
  fs.mkdirSync(path.join(root, 'bin'), { recursive: true });
  const manifest = value => fs.writeFileSync(path.join(root, 'manifest.json'), JSON.stringify(value));
  manifest({});
  assert.deepEqual(found(), { code: 'FV_Z3_MISSING' });
  const sha256 = createHash('sha256').update('programma').digest('hex');
  manifest({ z3: { version: '9', path: 'bin/z3', sha256 } });
  assert.deepEqual(found(), { code: 'FV_Z3_MISSING' });
  fs.writeFileSync(path.join(root, 'bin', 'z3'), 'programma');
  const good = { file: path.join(root, 'bin', 'z3'), version: '9', sha256 };
  assert.deepEqual(found(), good);
  assert.deepEqual(locateZ3({ env: {}, home }), good);
  assert.deepEqual(resolveZ3({ env: { CARONTE_FORMAL_TOOLS: root }, home: 'altrove' }), good);
  fs.writeFileSync(path.join(root, 'bin', 'z3'), 'cambiato');
  assert.deepEqual(found(), { code: 'FV_Z3_ALTERED' });
});

// ---- risposte ----
const answer = (result, plan = ONE) => readAnswer(result, plan, compilePlan(plan).names);
test('F07 T18: ogni guasto del processo ha il suo codice e nessuno ammette il piano', () => {
  const cases = [
    [{ error: { code: 'ETIMEDOUT' } }, 'FV_Z3_TIMEOUT'], [{ error: { code: 'ENOBUFS' } }, 'FV_Z3_OUTPUT'], [{ error: { code: 'EACCES' } }, 'FV_Z3_CRASH'],
    [{ status: null, signal: 'SIGKILL', stdout: ONE_SAT }, 'FV_Z3_CRASH'], [{ status: 2, stdout: ONE_SAT }, 'FV_Z3_CRASH'],
    [{ status: 0, stdout: 'timeout\n' }, 'FV_Z3_TIMEOUT'], [{ status: 0, stdout: 'unknown\n' }, 'FV_Z3_UNKNOWN'],
    [{ status: 0, stdout: '' }, 'FV_Z3_OUTPUT'], [{ status: 0, stdout: 'constructor\n' }, 'FV_Z3_OUTPUT'], [{ status: 0, stdout: ' sat\n' }, 'FV_Z3_OUTPUT'],
    [{ status: 0, stdout: 'sat\n((s0 0)\n' }, 'FV_Z3_OUTPUT'], [{ status: 0, stdout: 'sat\n((p0 0))\n' }, 'FV_Z3_OUTPUT'],
    [{ status: 0, stdout: 'unsat\n' }, 'FV_Z3_OUTPUT'], [{ status: 0, stdout: 'unsat\n()\n' }, 'FV_Z3_OUTPUT'], [{ status: 0, stdout: 'unsat\n(c0 c99)\n' }, 'FV_Z3_OUTPUT'],
  ];
  for (const [result, code] of cases) assert.deepEqual(answer(result), { code }, JSON.stringify(result));
  assert.equal(answer({ status: 1, stdout: ONE_SAT.replace(/\n/g, '\r\n') }).code, SAT);
  assert.deepEqual(answer({ status: 1, stdout: 'unsat\n(error "model")\n(c1 c0)\n' }).core.map(item => item.kind), ['HORIZON', 'START']);
});

test('F07 T18: solvePlan riporta solver e impronta; un testimone sbagliato è bloccato', () => {
  const options = { timeoutMs: 100, z3: FAKE }, { digest } = compilePlan(ONE, {}), solver = { version: '0', sha256: FAKE.sha256 };
  assert.deepEqual(solvePlan(ONE, {}, { ...options, spawn: answering(ONE_SAT) }), { code: SAT, witness: { uno: { start: 0, profile: 'a' } }, digest, solver });
  assert.deepEqual(solvePlan(ONE, {}, { ...options, spawn: answering(ONE_SAT.replace('(s0 0)', '(s0 1)')) }),
    { code: 'FV_Z3_WITNESS', problems: ['uno: fine oltre l\'orizzonte'], digest, solver });
  assert.deepEqual(solvePlan(ONE, {}, { ...options, spawn: answering('unknown\n') }), { code: 'FV_Z3_UNKNOWN', digest, solver });
  assert.deepEqual(solvePlan(ONE, {}, { timeoutMs: 100, z3: { code: 'FV_Z3_MISSING' }, spawn: () => assert.fail('nessun processo') }), { code: 'FV_Z3_MISSING', digest });
});

// ---- Z3 vero ----
const solve = (plan, host = {}) => solvePlan(plan, host, { timeoutMs: 10000 });
test('F01 T18: scadenza impossibile, poi valida, con Z3 vero', real, () => {
  const late = planOf([task('uno', { duration: 2 }), task('due', { dependsOn: ['uno'], deadline: 2 })]);
  const no = solve(late);
  assert.equal(no.code, 'FV_PLAN_UNSAT');
  assert.ok(no.core.some(item => item.kind === 'DEADLINE' && item.tasks[0] === 'due'));
  assert.ok(no.core.some(item => item.kind === 'DEP'));
  assert.match(explain(no), /^FV_PLAN_UNSAT, piano impossibile: .*due \(fine entro la scadenza 2\)/);
  const yes = solve(planOf([late.tasks[0], { ...late.tasks[1], deadline: 3 }]));
  assert.deepEqual([yes.code, yes.witness], [SAT, { uno: { start: 0, profile: 'a' }, due: { start: 2, profile: 'a' } }]);
});

const pick = (seed, n) => (seed * 7919 + 13) % n;
function smallPlan(seed) {
  const count = 2 + pick(seed, 2);
  const tasks = Array.from({ length: count }, (_, i) => task('t' + i, {
    duration: 1 + pick(seed + i, 2), dependsOn: i > 0 && pick(seed + 3 * i, 3) === 0 ? ['t' + (i - 1)] : [],
    access: pick(seed + 5 * i, 3) === 0 ? 'read' : 'write', worktreeId: pick(seed + i, 5) === 0 ? 'b' : 'main',
    allowedProfiles: pick(seed + 2 * i, 2) ? ['a', 'b'] : ['b'], ...(pick(seed + i, 4) === 1 ? { reservation: 'r' } : {}),
    ...(pick(seed + 7 * i, 3) === 1 ? { deadline: 1 + pick(seed + i, 3) } : {}),
  }));
  return planOf(tasks, { horizon: 2 + pick(seed, 3), ...(pick(seed, 4) === 2 ? { maxCost: 3 + pick(seed, 3) } : {}) });
}
test('F07 T18: Z3 ed enumerazione esaustiva concordano su 60 piani piccoli', real, () => {
  const host = { costs: { a: 1, b: 2 } }, seen = { [SAT]: 0, FV_PLAN_UNSAT: 0 };
  for (let seed = 0; seed < 60; seed++) {
    const plan = smallPlan(seed), { code } = solve(plan, host);
    assert.equal(code, enumerate(plan, host).valid.length ? SAT : 'FV_PLAN_UNSAT', JSON.stringify(plan));
    seen[code]++;
  }
  assert.ok(seen[SAT] > 5 && seen.FV_PLAN_UNSAT > 5, JSON.stringify(seen));
});

// ---- gate ICM ----
const stageOf = (id, dependsOn = [], over = {}) => ({ id, dependsOn, class: 'decisione', contract: 'c.md', inputs: [], outputs: ['o.txt'], verify: { command: 'node', args: ['-v'] }, ...over });
function runOf(t, stages, plan) {
  const root = tempDir(t);
  fs.mkdirSync(path.join(root, '.claude', 'routing'), { recursive: true });
  fs.writeFileSync(path.join(root, '.claude', 'routing', 'policy.json'), JSON.stringify({ version: 1, classes: { decisione: { maxModel: 'opus' } }, builtinModels: { a: 'sonnet', b: 'sonnet', 'implementazione-sonnet': 'sonnet' } }));
  fs.writeFileSync(path.join(root, 'c.md'), 'contratto\n');
  if (plan !== undefined) fs.writeFileSync(path.join(root, 'plan.dag.json'), typeof plan === 'string' ? plan : JSON.stringify(plan));
  fs.writeFileSync(path.join(root, 'run.json'), JSON.stringify({ version: 1, runId: 'r', stages, ...(plan === undefined ? {} : { formalPlan: 'plan.dag.json' }) }));
  return loadRun(root, 'run.json');
}
// Z3 finto che risponde sì con i task in fila.
const inARow = (file, args, { input }) => {
  const count = (input.match(/declare-const s/g) || []).length;
  return { status: 1, signal: null, stdout: 'sat\n(' + Array.from({ length: count }, (_, i) => `(s${i} ${i}) (p${i} 0)`).join('\n') + ')\n' };
};
const gateWith = (run, id, mode, over = {}) => gateCheck(run, id, { filePath, passed: () => true, policy: policy(mode, over.config), z3: FAKE, spawn: inARow, ...over });
const stored = (run, name = 'plan-result.json') => JSON.parse(fs.readFileSync(path.join(run.stateDir, name), 'utf8'));

test('F01 T18: gate con piano ricavato dal manifest, senza sporcare lo stato a ogni controllo', t => {
  const run = runOf(t, [stageOf('01'), stageOf('02', ['01'], { profile: 'implementazione-sonnet' })]);
  assert.equal(gateWith(run, '02', 'enforce').code, SAT);
  const result = stored(run), file = path.join(run.stateDir, 'plan-result.json');
  assert.deepEqual([result.schemaVersion, result.code, result.witness['02']], [1, SAT, { start: 1, profile: 'implementazione-sonnet' }]);
  const { mtimeMs } = fs.statSync(file);
  assert.equal(gateWith(run, '01', 'enforce').code, SAT);
  assert.equal(fs.statSync(file).mtimeMs, mtimeMs);
  assert.equal(fs.existsSync(path.join(run.stateDir, 'plan-replans.json')), false);
});

test('F01 T18: enforce nega, observe avvisa e registra, off non chiede nulla', t => {
  const run = runOf(t, [stageOf('01')]), missing = { z3: { code: 'FV_Z3_MISSING' } };
  assert.equal(gateWith(run, '01', 'off', { spawn: () => assert.fail('nessun processo') }), null);
  assert.equal(fs.existsSync(run.stateDir), false);
  assert.throws(() => gateWith(run, '01', 'enforce', missing),
    { code: 'FV_Z3_MISSING', message: 'ICM BLOCCATO 01: FV_Z3_MISSING, Z3 non installato: esegui node tools/formal-tools/formal-tools.cjs install' });
  assert.equal(stored(run).code, 'FV_Z3_MISSING');
  const seen = gateWith(run, '01', 'observe', { spawn: answering('unknown\n') });
  assert.deepEqual(seen, { code: 'FV_Z3_UNKNOWN', warning: 'Planner (osservazione): FV_Z3_UNKNOWN, Z3 non ha deciso' });
  assert.equal(stored(run).code, 'FV_Z3_UNKNOWN');
});

const blockedBy = (run, id, over) => { try { gateWith(run, id, 'enforce', over); return null; } catch (error) { return error.message.replace(/^ICM BLOCCATO \w+: /, ''); } };
test('F01 T18: piano dichiarato: fase, profilo e dipendenze reali ricontrollati prima del via', t => {
  const stages = [stageOf('01'), stageOf('02', [], { profile: 'a' }), stageOf('03')];
  const plan = planOf([task('prep', { stage: '01' }), task('libero'), task('fare', { stage: '02', dependsOn: ['prep', 'libero'], allowedProfiles: ['a', 'b'] })]);
  const run = runOf(t, stages, plan);
  assert.equal(blockedBy(run, '03'), 'FV_PLAN_INVALID, piano non valido nel task libero, campo auxiliaryTask');
  const valid = planOf([task('prep', { stage: '01' }), task('fare', { stage: '02', dependsOn: ['prep'], allowedProfiles: ['a', 'b'] }), task('end', { stage: '03' })]);
  const goodRun = runOf(t, stages, valid);
  assert.equal(blockedBy(goodRun, '02', { passed: id => id !== '01' }), 'FV_DISPATCH_STALE, il task prep non ha una ricevuta ICM valida');
  assert.equal(blockedBy(goodRun, '01'), null);
  const badProfile = planOf([task('prep', { stage: '01' }), task('fare', { stage: '02', allowedProfiles: ['b'] }), task('end', { stage: '03' })]);
  assert.equal(blockedBy(runOf(t, stages, badProfile), '02'), 'FV_PROFILE_EMPTY, nessun profilo autorizzato per la fase 02');
});

test('F01 T18: piano illeggibile, non valido, troppo grande o assente è bloccato senza chiamare Z3', t => {
  const spawn = () => assert.fail('nessun processo'), one = [stageOf('01')];
  assert.equal(blockedBy(runOf(t, one, '{'), '01', { spawn }), 'FV_PLAN_INVALID, piano non valido');
  assert.equal(blockedBy(runOf(t, one, planOf([task('x', { stage: '01', duration: 0 })])), '01', { spawn }), 'FV_PLAN_INVALID, piano non valido nel task x, campo duration');
  assert.equal(blockedBy(runOf(t, one, planOf([task('x', { stage: '01' }), task('y')])), '01', { spawn, config: { maxTasks: 1 } }), 'FV_PLAN_INVALID, piano non valido, campo tasks');
  const run = runOf(t, one, ONE);
  fs.rmSync(path.join(run.root, 'plan.dag.json'));
  assert.equal(blockedBy(run, '01', { spawn }), 'FV_PLAN_INVALID, piano non valido, campo formalPlan');
});

test('M01.01: errori di corrispondenza distinti prima del solver', t => {
  const stages = [stageOf('01'), stageOf('02', ['01'])];
  const a = task('a', { stage: '01' }), b = task('b', { stage: '02', dependsOn: ['a'] });
  const cases = [
    [[a, b, task('dup', { stage: '01' })], 'dup', 'duplicateStage'],
    [[a, task('b', { stage: '02' })], 'b', 'manifestDependency'],
    [[a, b, task('aux')], 'aux', 'auxiliaryTask'],
    [[a, b, task('unknown', { stage: '99' })], 'unknown', 'unknownStage'],
    [[a], '02', 'missingStage'],
  ];
  for (const [tasks, id, field] of cases) {
    const run = runOf(t, stages, planOf(tasks));
    const spawn = () => assert.fail('il solver non deve essere invocato');
    assert.equal(blockedBy(run, '01', { spawn }), `FV_PLAN_INVALID, piano non valido nel task ${id}, campo ${field}`);
    assert.equal(fs.existsSync(path.join(run.stateDir, 'plan-replans.json')), false);
  }
});

test('F07 T18: con le prenotazioni attive il limite di token entra nel piano', t => {
  const run = runOf(t, [stageOf('01'), stageOf('02')]), texts = [];
  const spawn = (file, args, options) => { texts.push(options.input); return inARow(file, args, options); };
  const limits = { budgetLimitTokens: 10000, budgetSlots: 2 };
  gateWith(run, '01', 'observe', { spawn, config: limits });
  gateWith(run, '01', 'observe', { spawn, config: { ...limits, budgetMode: 'reserve' } });
  assert.match(texts[0], /\(= k0 5000\)/);
  assert.doesNotMatch(texts[0], /10000/);
  assert.match(texts[1], /\(<= \(\+ 0 k0 k1\) 10000\)/);
});

test('F07 T18: ripianificazione limitata, senza cambiare ciò che è fisso', t => {
  const planned = over => planOf([task('x', { stage: '01', ...over })]);
  const run = runOf(t, [stageOf('01')], planned()), write = plan => fs.writeFileSync(path.join(run.root, 'plan.dag.json'), JSON.stringify(plan));
  const tries = { config: { maxReplans: 1 } };
  assert.equal(blockedBy(run, '01', tries), null);
  assert.equal(stored(run, 'schedule-active.json').record.replans, 0);
  write(planned({ duration: 2 }));
  assert.equal(blockedBy(run, '01', tries), null);
  assert.equal(blockedBy(run, '01', tries), null);
  assert.equal(stored(run, 'schedule-active.json').record.replans, 1);
  write(planned({ duration: 3 }));
  assert.equal(blockedBy(run, '01', tries), 'FV_PLAN_REPLAN_LIMIT, piano cambiato più di 1 volte');
  write(planned({ deadline: 9 }));
  assert.equal(blockedBy(run, '01', tries), 'FV_PLAN_FROZEN, la nuova versione del piano cambia deadline, che resta fisso');
  fs.writeFileSync(path.join(run.stateDir, 'schedule-active.json'), '{');
  assert.throws(() => gateWith(run, '01', 'enforce'), SyntaxError);
});

test('F07 T18: ogni campo fisso è riconosciuto; l\'ordine non conta', () => {
  const base = planOf([task('uno', { allowedProfiles: ['a', 'b'] }), task('due'), task('tre', { dependsOn: ['uno', 'due'] })], { horizon: 9, maxCost: 9 });
  const { record } = replan(null, base, 2), changed = (tasks, over) => replan(record, { ...base, tasks, ...over }, 2);
  const [uno, due, tre] = base.tasks;
  assert.equal(replan(record, base, 0).record, record);
  assert.equal(changed([{ ...tre, dependsOn: ['due', 'uno'] }, { ...uno, allowedProfiles: ['b', 'a'] }, due]).record.replans, 1);
  const cases = [[[uno, due], {}, 'task'], [[uno, due, { ...tre, dependsOn: ['uno'] }], {}, 'dependsOn'], [[{ ...uno, allowedProfiles: ['a'] }, due, tre], {}, 'allowedProfiles'],
    [[{ ...uno, deadline: 3 }, due, tre], {}, 'deadline'], [base.tasks, { maxCost: 10 }, 'maxCost'], [base.tasks, { horizon: 10 }, 'horizon']];
  for (const [tasks, over, field] of cases) assert.deepEqual(changed(tasks, over), { problem: { code: 'FV_PLAN_FROZEN', field } });
});

test('F01 T18: ogni esito ha una spiegazione', () => {
  assert.equal(explain({ code: SAT }), 'FV_PLAN_SAT, piano eseguibile');
  assert.equal(explain({ code: 'FV_Z3_WITNESS', problems: ['a', 'b'] }), 'FV_Z3_WITNESS, il piano proposto da Z3 non supera il controllo: a; b');
  assert.equal(explain({ code: 'FV_PLAN_UNSAT', core: [{ tasks: ['a', 'b'], why: 'x' }, { tasks: ['c'], why: 'y' }] }), 'FV_PLAN_UNSAT, piano impossibile: a e b (x); c (y)');
  for (const [code, words] of [['FV_Z3_ALTERED', /impronta registrata/], ['FV_Z3_TIMEOUT', /solverTimeoutMs/], ['FV_Z3_CRASH', /interrotto/], ['FV_Z3_OUTPUT', /incompleta/]]) assert.match(explain({ code }), words);
});

// ---- comandi ----
test('F01 T18: gate vero di icm.cjs e comando caronte formal plan', real, t => {
  const run = runOf(t, [stageOf('01'), stageOf('02', ['01'])]);
  assert.equal(gate(run, '01').id, '01');
  assert.equal(stored(run).code, SAT);
  for (const part of ['.claude/routing', 'tools/formal-tools']) fs.cpSync(path.join(__dirname, '..', part), path.join(run.root, part), { recursive: true, dereference: true });
  const call = (...args) => { const lines = []; const code = main(['plan', ...args], { root: run.root, out: line => lines.push(line), err: line => lines.push(line) }); return [code, lines.join('\n')]; };
  const [runCode, runText] = call('run.json');
  assert.equal(runCode, 0);
  assert.match(runText, /^FV_PLAN_SAT, piano eseguibile\n  0: 01 \([\w:.-]+\)\n  1: 02 \([\w:.-]+\)$/);
  fs.writeFileSync(path.join(run.root, 'plan.dag.json'), JSON.stringify(planOf([task('uno', { deadline: 1, duration: 2 })])));
  const [code, text] = call('plan.dag.json', '--json');
  assert.deepEqual([code, JSON.parse(text).code], [1, 'FV_PLAN_UNSAT']);
  assert.equal(call()[0], 2);
  assert.equal(call('--json')[0], 2);
  assert.equal(call('run.json', 'altro')[0], 2);
});

test('F01 T18: inspect su file assente, JSON errato o piano non valido', t => {
  const root = tempDir(t), look = name => inspect(root, name, { policy: policy('observe'), z3: FAKE, spawn: inARow });
  const write = (name, text) => fs.writeFileSync(path.join(root, name), text);
  assert.deepEqual(look('manca.json'), { code: 'FV_PLAN_INVALID', field: 'file' });
  write('rotto.json', '{');
  assert.deepEqual(look('rotto.json'), { code: 'FV_PLAN_INVALID', field: '' });
  write('vuoto.json', 'null');
  assert.deepEqual(look('vuoto.json'), { ok: false, code: 'FV_PLAN_INVALID', field: '' });
  write('buono.json', JSON.stringify(planOf([task('b'), task('a')])));
  const good = look('buono.json');
  assert.deepEqual([good.planId, good.code], ['piano', SAT]);
  assert.equal(render({ ...good, witness: { z: { start: 4, profile: 'p' }, a: { start: 2, profile: 'q' } } }), 'FV_PLAN_SAT, piano eseguibile\n  2: a (q)\n  4: z (p)');
});

test('F01 T18: ogni piano non dimostrato lascia una riga nel registro di osservazione, senza nomi né percorsi', t => {
  const run = runOf(t, [stageOf('fase_riservata')]), missing = { z3: { code: 'FV_Z3_MISSING' }, config: { auditRetentionDays: 2 } };
  const gateOf = (mode, over = missing) => { try { return gateWith(run, 'fase_riservata', mode, { ...over, policy: { ...policy(mode, over.config), digest: 'd'.repeat(64) } }); } catch (error) { return error.code; } };
  assert.equal(gateOf('observe').code, 'FV_Z3_MISSING', 'senza Git il gate risponde lo stesso');
  assert.equal(require('node:child_process').spawnSync('git', ['init', '-q'], { cwd: run.root }).status, 0);
  const dir = path.join(run.root, '.git', 'caronte', 'formal', 'audit'), day = offset => 'audit-' + new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10) + '.jsonl';
  gateOf('observe', {});
  assert.equal(fs.existsSync(dir), false, 'un piano dimostrato non scrive');
  fs.mkdirSync(dir, { recursive: true });
  for (const old of [1, 5]) fs.writeFileSync(path.join(dir, day(old)), '');
  gateOf('observe');
  assert.equal(gateOf('enforce'), 'FV_Z3_MISSING');
  assert.deepEqual(fs.readdirSync(dir).length, 2, 'i giorni oltre il limite spariscono');
  assert.equal(fs.existsSync(path.join(dir, day(5))), false);
  const text = fs.readdirSync(dir).map(name => fs.readFileSync(path.join(dir, name), 'utf8')).join('');
  const rows = text.trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(rows.map(row => [row.kind, row.event, row.mode, row.historical, row.formal, row.final, row.divergence, row.ruleId, row.reasonCode]), [
    ['planner', 'gate', 'observe', 'allow', 'deny', 'allow', true, 'R-PLAN-01', 'FV_Z3_MISSING'],
    ['planner', 'gate', 'enforce', 'allow', 'deny', 'deny', true, 'R-PLAN-01', 'FV_Z3_MISSING'],
  ]);
  assert.equal(rows[0].policyDigest, 'd'.repeat(64));
  assert.equal(text.includes('riservata'), false);
});

test('F07 T18: un solo vincolo nel core basta come prova; un piano illeggibile nomina il campo ripetuto', t => {
  assert.deepEqual(answer({ status: 1, stdout: 'unsat\n(c0)\n' }).core.map(item => item.kind), ['START']);
  const run = runOf(t, [stageOf('01')], '{"schemaVersion":1,"schemaVersion":1}');
  assert.equal(blockedBy(run, '01'), 'FV_PLAN_INVALID, piano non valido, campo schemaVersion');
});

test('F01 T18: comando icm: stato, via libera con esito del planner, check e rifiuti con uscita 1', t => {
  const { root } = runOf(t, [stageOf('01'), stageOf('02', ['01'])]);
  fs.writeFileSync(path.join(root, 'o.txt'), 'fatto\n');
  const ICM = path.join(__dirname, '..', '.claude', 'routing', 'icm.cjs');
  const icm = (args, env = { CLAUDE_PROJECT_DIR: root }, cwd = __dirname) => {
    const result = require('node:child_process').spawnSync(process.execPath, [ICM, ...args], { cwd, encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: '', ...env } });
    return result.status === 0 ? JSON.parse(result.stdout) : [result.status, result.stderr.trim()];
  };
  assert.equal(icm(['status', 'run.json']).next, '01');
  const ready = icm(['gate', 'run.json', '01'], {}, root);
  assert.deepEqual([ready.stage, ready.ready, /^FV_/.test(ready.plan.code)], ['01', true, true]);
  assert.deepEqual(icm(['gate', 'run.json', '02']), [1, 'ICM BLOCCATO 02: 01, mai verificata']);
  assert.equal(icm(['check', 'run.json', '01']).status, 'pass');
  assert.equal(icm(['gate', 'run.json', '02']).ready, true);
  for (const args of [[], ['status'], ['altro', 'run.json']]) assert.match(icm(args)[1], /^Uso: node/);
});

test('M01.04: gate ripetuto non consuma tentativi anche con testimoni diversi', t => {
  const run = runOf(t, [stageOf('01')], planOf([task('x', { stage: '01', allowedProfiles: ['a', 'b'] })]));
  let calls = 0;
  const spawn = () => ({ status: 1, signal: null, stdout: `sat\n((s0 0) (p0 ${calls++}))\n` });
  assert.equal(gateWith(run, '01', 'enforce', { spawn }).code, SAT);
  const first = stored(run).witness.x.profile;
  assert.equal(gateWith(run, '01', 'enforce', { spawn }).code, SAT);
  const second = stored(run).witness.x.profile;
  assert.equal(first, second);
  assert.equal(stored(run, 'schedule-active.json').record.replans, 0);
});

test('M01.04: migra il contatore storico solo dopo un solve valido', t => {
  const plan = planOf([task('x', { stage: '01' })]);
  const run = runOf(t, [stageOf('01')], plan);
  fs.mkdirSync(run.stateDir, { recursive: true });
  const historical = replan(null, plan, 2).record;
  historical.replans = 1;
  fs.writeFileSync(path.join(run.stateDir, 'plan-replans.json'), JSON.stringify(historical));
  assert.throws(() => gateWith(run, '01', 'enforce', { z3: { code: 'FV_Z3_MISSING' } }), { code: 'FV_Z3_MISSING' });
  assert.equal(fs.existsSync(path.join(run.stateDir, 'schedule-active.json')), false);
  assert.equal(gateWith(run, '01', 'enforce').code, SAT);
  assert.equal(stored(run, 'schedule-active.json').record.replans, 1);
});

test('M01.04: due gate concorrenti pubblicano un unico testimone', async t => {
  const { spawn } = require('node:child_process');
  const run = runOf(t, [stageOf('01')], planOf([task('x', { stage: '01', allowedProfiles: ['a', 'b'] })]));
  const script = `
    const fs = require('node:fs'), path = require('node:path');
    const { loadRun, filePath } = require(process.argv[1]);
    const { gateCheck } = require(process.argv[2]);
    const { FIELDS } = require(process.argv[3]);
    const root = process.argv[4], index = Number(process.argv[5]);
    const run = loadRun(root, 'run.json');
    const config = Object.fromEntries(Object.entries(FIELDS).map(([k,v]) => [k,v.fallback]));
    const solver = () => {
      fs.writeFileSync(path.join(root, 'ready' + index), '');
      const until = Date.now() + 10000;
      while (!fs.existsSync(path.join(root, 'ready' + (1-index)))) {
        if (Date.now() > until) throw Error('barrier timeout');
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
      }
      return { status: 0, stdout: 'sat\\n((s0 0) (p0 ' + index + '))\\n' };
    };
    gateCheck(run, '01', { filePath, passed: () => true, policy: { effective: { ...config, mode: 'enforce' } }, z3: { file: '/fake', version: 'test', sha256: 'a'.repeat(64) }, spawn: solver });
    process.stdout.write(JSON.stringify(JSON.parse(fs.readFileSync(path.join(run.stateDir, 'schedule-active.json'))).solution));
  `;
  const invoke = index => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['-e', script, require.resolve('../.claude/routing/icm.cjs'), require.resolve('../.claude/routing/formal/planner.cjs'), require.resolve('../.claude/routing/formal/config.cjs'), run.root, String(index)]);
    let out = '', err = ''; child.stdout.on('data', chunk => out += chunk); child.stderr.on('data', chunk => err += chunk);
    child.on('error', reject); child.on('close', code => code === 0 ? resolve(JSON.parse(out)) : reject(Error(err)));
  });
  const [a, b] = await Promise.all([invoke(0), invoke(1)]);
  assert.deepEqual(a, b);
  assert.equal(stored(run, 'schedule-active.json').record.replans, 0);
});

test('M04.03: audit di osservazione irraggiungibile non rimuove il diniego enforce', t => {
  const run = runOf(t, [stageOf('01')]);
  assert.equal(require('node:child_process').spawnSync('git', ['init', '-q'], { cwd: run.root }).status, 0);
  const parent = path.join(run.root, '.git', 'caronte', 'formal');
  fs.mkdirSync(parent, { recursive: true }); fs.writeFileSync(path.join(parent, 'audit'), 'not a directory');
  assert.throws(() => gateWith(run, '01', 'enforce', { z3: { code: 'FV_Z3_MISSING' } }), { code: 'FV_Z3_MISSING' });
  assert.equal(fs.existsSync(path.join(run.root, '.git', 'claude-routing-work', 'active.json')), false);
});

test('M04.03: audit osservativo non disponibile non è autorità del planner o del grant', real, t => {
  const run = runOf(t, [stageOf('01')]);
  assert.equal(require('node:child_process').spawnSync('git', ['init', '-q'], { cwd: run.root }).status, 0);
  const auditDir = path.join(run.root, '.git', 'caronte', 'formal', 'audit');
  const check = () => gateWith(run, '01', 'enforce', { z3: REAL, spawn: undefined });
  assert.equal(fs.existsSync(auditDir), false);
  assert.equal(check().code, SAT, 'il gate planner non crea audit per SAT');
  fs.mkdirSync(path.dirname(auditDir), { recursive: true }); fs.writeFileSync(auditDir, 'registro non disponibile');
  assert.equal(check().code, SAT, 'il registro di osservazione non è una premessa del planner');
  assert.throws(() => require('../.claude/routing/formal/admission.cjs').requireGrantReady({ root: run.root }),
    { code: 'FV_ADMISSION_BROKER_UNAVAILABLE' });
  assert.equal(fs.existsSync(path.join(run.root, '.git', 'claude-routing-work', 'active.json')), false);
});
