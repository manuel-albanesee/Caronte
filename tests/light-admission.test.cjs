'use strict';
// Ammissione: la delega e il debito di qualità cambiano nella stessa transazione (T25), anche dopo un arresto (T32).
const test = require('node:test');
test.beforeEach(t => require('./helpers/protected-host.cjs').protectedHost(t));
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { L, ROOT, delivery, POLICY, OBJ, repo, g, put, mkPlan, mkRun, stateDir, setState, getState, hasState, remedyFixture, RM } = require('./helpers/light-lab.cjs');
const state = require(path.join(ROOT, '.claude', 'routing', 'state.cjs'));

const FILES = ['src/a.js', 'src/b.js', 'docs/x.md', 'docs/y.md'];
const WORK = (r) => path.join(r.root, '.git', 'claude-routing-work');
const at = (r, name) => path.join(WORK(r), name);
const EV = (n = 1) => ({ session_id: 's1', tool_use_id: 'u' + n, tool_input: { subagent_type: 'implementazione-sonnet', prompt: 'p' } });
const evaluation = (r, plan, meta, ctx = {}) => () => L().evaluate(POLICY, r.root, meta, plan, { write: true, objective: OBJ, mode: 'balanced', ...ctx }, { UB_TOOLS_DIR: r.tools }, { settle: false });
const auth = (r, plan, meta, o = {}) => delivery.authorize(r.root, plan.id, o.event || EV(1), o.admission || evaluation(r, plan, meta, o.ctx));
const refOf = (r, x) => { try { return g(r.root, ['rev-parse', '--verify', '--quiet', 'refs/caronte/light/' + x]).trim(); } catch { return null; } };
const read = (r, id, name) => (hasState(r, id, name) ? fs.readFileSync(path.join(stateDir(r, id), name), 'utf8') : null);
const head = (r) => g(r.root, ['rev-parse', 'HEAD']).trim();
const scartati = (r) => fs.readdirSync(WORK(r)).filter((f) => f.endsWith('.scartato'));
const snapshot = (r, x) => ({ light: read(r, x, 'light.json'), transferred: read(r, x, 'transferred.json'), ref: refOf(r, x), refs: g(r.root, ['for-each-ref', 'refs/caronte']) });

function lightSetup() {
  const r = repo(), x = remedyFixture(r), plan = mkPlan(r, { files: FILES });
  return { r, x, plan, meta: RM(x) };
}
function icmSetup() {
  const r = repo(), x = remedyFixture(r), plan = mkPlan(r, { files: FILES }), run = mkRun(r);
  return { r, x, plan, run, meta: { remedy: x }, ctx: { run: run.run, stage: run.stage } };
}
// Simula un arresto: l'operazione del file system scelta lancia quando il percorso corrisponde.
function crash(fn, method, match) {
  const original = fs[method];
  fs[method] = (...args) => {
    if (match(path.basename(String(method === 'renameSync' ? args[1] : args[0])))) throw Object.assign(Error('arresto simulato'), { code: 'EIO' });
    return original.apply(fs, args);
  };
  try { assert.throws(fn, /arresto simulato/); } finally { fs[method] = original; }
}
const beforeDelegation = (fn) => crash(fn, 'renameSync', (n) => n === 'active.json');
const afterDelegation = (fn) => crash(fn, 'rmSync', (n) => n === 'admission.json');
const next = (r, plan) => state.release(WORK(r), plan.id);
const uncertain = (fn) => assert.throws(fn, (e) => e.code === 'FV_UNCERTAIN');

test('F02 T25: authorize negato per baseline superata dopo evaluate non lascia light.json, transferred.json né ref', () => {
  const { r, x, plan, meta } = lightSetup(), before = snapshot(r, x);
  const admission = () => { const done = evaluation(r, plan, meta)(); put(r.root, 'docs/x.md', 'cambiato dopo evaluate\n'); return done; };
  assert.throws(() => auth(r, plan, meta, { admission }), /Baseline superata/);
  assert.equal(hasState(r, plan.id, 'light.json'), false);
  assert.equal(hasState(r, x, 'transferred.json'), false);
  assert.equal(refOf(r, x), null);
  assert.deepEqual(snapshot(r, x), before);
  assert.equal(fs.existsSync(at(r, 'admission.json')), false);
  assert.equal(fs.existsSync(at(r, 'active.json')), false);
  const run = mkRun(r), icm = mkPlan(r, { files: FILES });
  assert.throws(() => auth(r, icm, { remedy: x }, { ctx: { run: run.run, stage: run.stage }, admission: () => { const done = evaluation(r, icm, { remedy: x }, { run: run.run, stage: run.stage })(); put(r.root, 'docs/y.md', 'cambiato\n'); return done; } }), /Baseline superata/);
  assert.equal(hasState(r, x, 'transferred.json'), false);
  assert.equal(refOf(r, x), null);
});

test('F02 T25: authorize negato per delega attiva lascia il debito invariato', () => {
  const r = repo(), open = mkPlan(r, { files: ['docs/z.md'] });
  delivery.authorize(r.root, open.id, EV(1));
  const x = remedyFixture(r), plan = mkPlan(r, { files: FILES }), before = snapshot(r, x);
  assert.throws(() => auth(r, plan, RM(x), { event: EV(2) }), /Chiudi la delega scrivibile precedente/);
  assert.deepEqual(snapshot(r, x), before);
  assert.equal(hasState(r, plan.id, 'light.json'), false);
  assert.equal(hasState(r, x, 'transferred.json'), false);
  assert.equal(JSON.parse(fs.readFileSync(at(r, 'active.json'), 'utf8')).id, open.id);
  assert.equal(fs.existsSync(at(r, 'admission.json')), false);
});

test('F11 T25: due RIMEDIO leggeri sullo stesso debito: il secondo è negato', () => {
  const { r, x, plan, meta } = lightSetup(), second = mkPlan(r, { files: FILES });
  auth(r, plan, meta);
  assert.equal(getState(r, plan.id, 'light.json').remediates, x);
  const ref = refOf(r, x), mine = read(r, plan.id, 'light.json');
  assert.match(ref, /^[0-9a-f]{40}$/);
  assert.throws(() => auth(r, second, meta, { event: EV(2) }), (e) => e.reason === 'icm_gate' && e.message === 'Esiste già un rimedio aperto (' + plan.id + ').');
  assert.equal(hasState(r, second.id, 'light.json'), false);
  assert.equal(refOf(r, x), ref);
  assert.equal(read(r, plan.id, 'light.json'), mine);
});

test('F11 T25: due RIMEDIO ICM verso fasi diverse: una sola transferred.json, il secondo negato', () => {
  const { r, x, plan, run, meta, ctx } = icmSetup(), other = mkRun(r, { name: 'altro' }), second = mkPlan(r, { files: FILES });
  auth(r, plan, meta, { ctx });
  const done = read(r, x, 'transferred.json'), ref = refOf(r, x);
  assert.equal(JSON.parse(done).manifest, run.run);
  assert.throws(() => auth(r, second, meta, { event: EV(2), ctx: { run: other.run, stage: other.stage } }),
    (e) => e.reason === 'icm_gate' && e.message === 'Debito di ' + x + ' trasferito alla fase 01_fix di ' + run.run + ': sono ammesse solo deleghe di quel run o RIMEDIO: ' + x + '.');
  assert.equal(read(r, x, 'transferred.json'), done);
  assert.equal(refOf(r, x), ref);
  assert.deepEqual(fs.readdirSync(stateDir(r, x)).filter((f) => f === 'transferred.json'), ['transferred.json']);
});

test('F11 T25: la stessa richiesta ripetuta non cambia il debito', () => {
  const { r, x, plan, meta, ctx } = icmSetup();
  auth(r, plan, meta, { ctx });
  const before = snapshot(r, x), active = fs.readFileSync(at(r, 'active.json'), 'utf8'), journal = fs.readFileSync(at(r, 'journal.jsonl'), 'utf8');
  auth(r, plan, meta, { ctx });
  assert.deepEqual(snapshot(r, x), before);
  assert.equal(fs.readFileSync(at(r, 'active.json'), 'utf8'), active);
  assert.equal(fs.readFileSync(at(r, 'journal.jsonl'), 'utf8'), journal);
  assert.equal(fs.existsSync(at(r, 'admission.json')), false);
});

test('F02 T32: arresto dopo admission.json e prima della delega: gli effetti sono annullati', () => {
  const { r, x, plan, meta } = lightSetup(), prior = head(r), name = 'refs/caronte/light/' + x;
  g(r.root, ['update-ref', name, prior]);
  setState(r, plan.id, 'light.json', { id: plan.id, remediates: x, codeFiles: ['src/vecchio.js'] });
  const old = read(r, plan.id, 'light.json'), debt = read(r, x, 'light.json');
  beforeDelegation(() => auth(r, plan, meta));
  const pending = JSON.parse(fs.readFileSync(at(r, 'admission.json'), 'utf8'));
  assert.deepEqual(pending.effects.map((e) => [e.type, e.prior]).sort(), [['file', old], ['ref', prior]].sort());
  assert.notEqual(refOf(r, x), prior);
  assert.notEqual(read(r, plan.id, 'light.json'), old);
  assert.equal(fs.existsSync(at(r, 'active.json')), false);
  assert.equal(next(r, plan), null);
  assert.equal(fs.existsSync(at(r, 'admission.json')), false);
  assert.equal(fs.existsSync(at(r, 'active.json')), false);
  assert.equal(read(r, plan.id, 'light.json'), old);
  assert.equal(refOf(r, x), prior);
  assert.equal(read(r, x, 'light.json'), debt);
  assert.equal(hasState(r, x, 'transferred.json'), false);
});

test('F02 T32: arresto dopo active.json e prima della fine: gli effetti restano completi', () => {
  const { r, x, plan, meta } = lightSetup(), expected = evaluation(r, plan, meta)().effects;
  afterDelegation(() => auth(r, plan, meta));
  assert.equal(fs.existsSync(at(r, 'admission.json')), true);
  assert.equal(JSON.parse(fs.readFileSync(at(r, 'active.json'), 'utf8')).id, plan.id);
  auth(r, plan, meta); // lo stesso tentativo ripetuto recupera l'intenzione rimasta
  assert.equal(fs.existsSync(at(r, 'admission.json')), false);
  assert.equal(JSON.parse(fs.readFileSync(at(r, 'active.json'), 'utf8')).id, plan.id);
  assert.equal(refOf(r, x), expected.find((e) => e.type === 'ref').value);
  assert.equal(read(r, plan.id, 'light.json'), expected.find((e) => e.type === 'file').value);
  assert.equal(getState(r, plan.id, 'light.json').remediates, x);
});

test('F08 T32: active illeggibile con intenzione pendente: stato sospeso, poi ripresa annulla gli effetti', () => {
  const { r, x, plan, meta } = lightSetup(), dir = WORK(r);
  beforeDelegation(() => auth(r, plan, meta));
  fs.writeFileSync(at(r, 'active.json'), '{"schemaVersion"');
  uncertain(() => next(r, plan));
  const { generation } = state.readRegistry(dir).suspended;
  assert.equal(state.readRegistry(dir).lastGeneration, generation);
  assert.equal(fs.existsSync(at(r, 'admission.json')), true);
  assert.equal(hasState(r, plan.id, 'light.json'), true);
  assert.match(refOf(r, x), /^[0-9a-f]{40}$/);
  assert.equal(state.resume(dir, generation).resumed, true);
  assert.equal(state.readRegistry(dir).suspended, null);
  assert.equal(fs.existsSync(at(r, 'admission.json')), false);
  assert.equal(fs.existsSync(at(r, 'active.json')), false);
  assert.equal(scartati(r).some((f) => f.startsWith('active.json.')), true);
  assert.equal(hasState(r, plan.id, 'light.json'), false);
  assert.equal(refOf(r, x), null);
  assert.equal(hasState(r, x, 'transferred.json'), false);
});

test('F08 T32: admission.json troncato: stato sospeso, poi ripresa lo mette da parte', () => {
  const { r, x, plan, meta } = lightSetup(), dir = WORK(r);
  beforeDelegation(() => auth(r, plan, meta));
  const whole = fs.readFileSync(at(r, 'admission.json'), 'utf8');
  fs.writeFileSync(at(r, 'admission.json'), whole.slice(0, Math.floor(whole.length / 2)));
  uncertain(() => next(r, plan));
  const { generation } = state.readRegistry(dir).suspended;
  assert.equal(state.resume(dir, generation).resumed, true);
  assert.equal(state.readRegistry(dir).suspended, null);
  assert.equal(fs.existsSync(at(r, 'admission.json')), false);
  assert.equal(scartati(r).filter((f) => f.startsWith('admission.json.')).length, 1);
  // I file restano come sono: nessuna delega è nata e nulla viene indovinato.
  assert.equal(fs.existsSync(at(r, 'active.json')), false);
  assert.equal(hasState(r, plan.id, 'light.json'), true);
  assert.match(refOf(r, x), /^[0-9a-f]{40}$/);
});

test('F11 T32: effetto cambiato da altri dopo l\'arresto: il recupero non lo tocca', () => {
  const { r, x, plan, meta } = lightSetup();
  beforeDelegation(() => auth(r, plan, meta));
  setState(r, plan.id, 'light.json', { id: plan.id, scritto: 'da altri' });
  const other = head(r), changed = read(r, plan.id, 'light.json');
  g(r.root, ['update-ref', 'refs/caronte/light/' + x, other]);
  assert.equal(next(r, plan), null);
  assert.equal(fs.existsSync(at(r, 'admission.json')), false);
  assert.equal(read(r, plan.id, 'light.json'), changed);
  assert.equal(refOf(r, x), other);
});

test('F11 T32: RIMEDIO trasferito e mai eseguito: il debito resta aperto', () => {
  const { r, x, plan, run, meta, ctx } = icmSetup();
  auth(r, plan, meta, { ctx });
  assert.equal(next(r, plan).id, plan.id);
  assert.equal(fs.existsSync(at(r, 'active.json')), false);
  const open = L().debts(r.root).find((d) => d.id === x);
  assert.ok(open);
  assert.equal(open.transferred.manifest, run.run);
  assert.equal(open.transferred.stage, run.stage);
  assert.equal(hasState(r, x, 'quality-ok.json'), false);
  assert.equal(hasState(r, x, 'transferred.json'), true);
  assert.match(refOf(r, x), /^[0-9a-f]{40}$/);
  const again = mkPlan(r, { files: FILES });
  assert.throws(() => auth(r, again, { light: 'correzione puntuale di un bug nel modulo' }), (e) => e.reason === 'icm_gate' && e.message.startsWith('Debito di qualità aperto sul piano ' + x + ' '));
});

test("F02 T32: un'intenzione con nome di file o ref estraneo è rifiutata e non scrive fuori dallo stato", () => {
  const r = repo(), dir = WORK(r), branch = g(r.root, ['symbolic-ref', 'HEAD']).trim(), tip = head(r);
  const stray = g(r.root, ['commit-tree', g(r.root, ['write-tree']).trim(), '-m', 'estraneo']).trim();
  fs.mkdirSync(dir, { recursive: true });
  const id = '11111111-1111-1111-1111-111111111111';
  const bad = [
    { type: 'file', name: '../outside.json', value: '{}', prior: null },
    { type: 'file', name: 'active.json', value: '{}', prior: null },
    { type: 'file', name: id + '/plan.json', value: '{}', prior: null },
    { type: 'ref', name: branch, value: stray, prior: null },
    { type: 'ref', name: 'refs/caronte/light/../../heads/x', value: stray, prior: null },
    { type: 'ref', name: 'refs/caronte/light/' + id, value: 'non-un-oggetto', prior: null },
  ];
  for (const effect of bad) {
    fs.writeFileSync(at(r, 'admission.json'), JSON.stringify({ schemaVersion: 1, requestId: 'r', generation: '1', effects: [effect] }));
    uncertain(() => state.release(dir, id));
    assert.equal(fs.existsSync(path.join(r.root, '.git', 'outside.json')), false);
    assert.equal(fs.existsSync(path.join(dir, 'active.json')), false);
    assert.equal(fs.existsSync(path.join(dir, id, 'plan.json')), false);
    assert.equal(g(r.root, ['rev-parse', branch]).trim(), tip);
    assert.equal(refOf(r, id), null);
  }
  const { generation } = state.readRegistry(dir).suspended;
  state.resume(dir, generation);
  assert.equal(scartati(r).length, 1);
  assert.equal(g(r.root, ['rev-parse', branch]).trim(), tip);
  assert.equal(fs.existsSync(path.join(r.root, '.git', 'outside.json')), false);
});

test('F11 T25: il percorso leggero valuta motivo, piano, interruttore, debiti, ambito e strumenti senza scrivere', () => {
  const r = repo(), plan = mkPlan(r), light = { light: 'correzione puntuale di un bug nel modulo' };
  const decide = (meta, { policy = POLICY, on = plan, env = {}, ctx = {} } = {}) => L().evaluate(policy, r.root, meta, on, { write: true, objective: OBJ, mode: 'balanced', ...ctx }, { UB_TOOLS_DIR: r.tools, ...env });
  const refused = (match, ...args) => assert.throws(() => decide(...args), (e) => e.reason === 'icm_gate' && match.test(e.message), String(match));
  refused(/almeno 20 caratteri/, { light: '   troppo corto   ' });
  refused(/richiede un piano di consegna/, light, { on: null });
  refused(/CARONTE_LIGHT=off/, light, { env: { CARONTE_LIGHT: 'off' } });
  refused(/^Percorso leggero disattivato: per il debito di x1 /, { ...light, remedy: 'x1' }, { policy: { ...POLICY, lightPath: { ...POLICY.lightPath, enabled: false } } });
  refused(/risulta ampio/, light, { ctx: { objective: 'Esegui la migrazione della pipeline in più fasi' } });
  refused(/percorso sensibile \(\.claude\/\)/, light, { on: mkPlan(r, { files: ['.claude/skills/x/SKILL.md'] }) });
  refused(/non ha test mirati/, light, { on: mkPlan(r, { noTests: true }) });
  refused(/non dichiara criteri/, light, { on: mkPlan(r, { criteria: null }) });
  refused(/soglia 4\/2 in balanced/, light, { on: mkPlan(r, { files: ['src/a.js', 'src/b.js', 'src/c.js'] }) });
  refused(/crapper e mutator non si possono eseguire/, light, { env: { UB_TOOLS_DIR: path.join(r.tools, 'assente') } });
  refused(/non entrambi/, light, { ctx: { run: '.icm/x/run.json' } });
  refused(/\.icm\/x\/run\.json → 01_fix \(p\)$/, {}, { ctx: { activeRuns: [{ manifest: '.icm/x/run.json', next: '01_fix', profile: 'p' }] } });
  const { mode, effects } = decide(light);
  assert.deepEqual([mode, effects.length, hasState(r, plan.id, 'light.json')], ['light', 1, false]);
  const x = remedyFixture(r);
  refused(new RegExp(x), light);
  assert.equal(hasState(r, plan.id, 'light.json'), false);
});

test('F02 T25: checkRouting valuta la delega e restituisce la rivalutazione da ripetere sotto lock, senza effetti', () => {
  const rules = require(path.join(ROOT, '.claude', 'routing', 'policy.cjs'));
  const r = repo(), plan = mkPlan(r);
  put(r.root, '.claude/routing/policy.json', fs.readFileSync(path.join(ROOT, '.claude/routing/policy.json'), 'utf8'));
  const policy = rules.load(r.root, {});
  const route = (meta, constraints = {}, over = {}) => rules.checkRouting(policy, r.root, { tool_input: { subagent_type: 'implementazione-sonnet', model: 'sonnet', prompt: 'p' } },
    { constraints: { ROUTING: 'sviluppo', ...constraints }, meta, stage: null, run: null, plan, objective: OBJ, activeRuns: [], fsrAgents: [], ...over }, { UB_TOOLS_DIR: r.tools });
  const write = { CAPABILITY: 'write', REVIEW_ID: plan.id }, light = { LAVORO_LEGGERO: 'correzione puntuale di un bug nel modulo' };
  const refused = (match, ...args) => assert.throws(() => route(...args), (e) => e.reason === 'icm_gate' && match.test(e.message), String(match));
  refused(/ICM_SKIP non è più ammesso/, { ICM_SKIP: 'motivo' });
  refused(/ICM/, {}, { REVIEW_ID: plan.id });
  refused(/non entrambi/, { ...light, ICM_RUN: '.icm/x/run.json' }, write);
  assert.equal(route({}), undefined);
  const admission = route(light, write);
  assert.deepEqual([admission().mode, hasState(r, plan.id, 'light.json')], ['light', false]);
  const policyFile = path.join(r.root, '.claude/routing/policy.json');
  const original = fs.readFileSync(policyFile, 'utf8');
  const changed = JSON.parse(original); changed.mode = changed.mode === 'strict' ? 'balanced' : 'strict';
  fs.writeFileSync(policyFile, JSON.stringify(changed));
  assert.throws(admission, { code: 'FV_POLICY_CHANGED' });
  fs.rmSync(policyFile);
  assert.throws(admission, (e) => e.reason === 'routing_policy');
  fs.writeFileSync(policyFile, original);
  remedyFixture(r);
  assert.throws(admission, (e) => e.reason === 'icm_gate');
});

test('F08 T32: la ripresa chiede una sospensione aperta e la sua generazione, poi conserva la delega leggibile', () => {
  const r = repo(), plan = mkPlan(r), dir = WORK(r);
  auth(r, plan, { light: 'correzione puntuale di un bug nel modulo' });
  assert.throws(() => state.resume(dir, 1), { message: 'Nessuna sospensione da riprendere.' });
  const file = at(r, 'grant-registry.json'), registry = JSON.parse(fs.readFileSync(file, 'utf8')), grant = state.readGrant(dir);
  fs.writeFileSync(file, JSON.stringify({ ...registry, suspended: { generation: grant.generation, reason: 'prova' } }));
  assert.throws(() => state.resume(dir, grant.generation + 1), /Generazione sbagliata: quella sospesa è /);
  const resumed = state.resume(dir, grant.generation);
  assert.deepEqual([resumed.resumed, resumed.grant.id, resumed.grant.phase, state.status(dir).suspended], [true, plan.id, 'OPEN', null]);
});

test('F11 T25: ogni via ammessa dichiara esito, modo ed effetti esatti', () => {
  const r = repo(), min = POLICY.lightPath.minReason, env = { UB_TOOLS_DIR: r.tools };
  const decide = (meta, plan, ctx = {}) => L().evaluate(POLICY, r.root, meta, plan, { write: true, objective: OBJ, mode: 'balanced', ...ctx }, env, { settle: false });
  const small = mkPlan(r), done = decide({ light: 'x'.repeat(min) }, small);
  assert.deepEqual([done.ok, done.mode], [true, 'light']);
  assert.throws(() => decide({ light: 'x'.repeat(min - 1) }, small), /almeno/);
  // gate scrive ciò che evaluate elenca e non restituisce gli effetti.
  assert.deepEqual(L().gate(POLICY, r.root, { light: 'x'.repeat(min) }, small, { write: true, objective: OBJ, mode: 'balanced' }, env), { ok: true, mode: 'light' });
  assert.equal(read(r, small.id, 'light.json'), done.effects[0].value);
  fs.rmSync(path.join(stateDir(r, small.id), 'light.json'));
  const x = remedyFixture(r), plan = mkPlan(r, { files: FILES }), run = mkRun(r), other = mkRun(r, { name: 'altro', outputs: ['docs/q.md'] });
  const remedy = decide(RM(x), plan);
  assert.deepEqual([remedy.ok, remedy.mode, remedy.effects.map((e) => e.type)], [true, 'remedy-light', ['ref', 'file']]);
  const icmDone = decide({ remedy: x }, plan, { run: run.run, stage: run.stage });
  assert.deepEqual([icmDone.ok, icmDone.mode, icmDone.effects.map((e) => e.type)], [true, 'remedy-icm', ['ref', 'file']]);
  assert.throws(() => decide({ remedy: x }, plan, { run: other.run, stage: other.stage }), (e) => e.reason === 'icm_gate'
    && e.message === 'RIMEDIO via ICM: la fase 01_fix di ' + other.run + ' deve dichiarare tra gli output src/a.js, src/b.js.');
  const author = g(r.root, ['show', '-s', '--format=%an|%ae|%at|%cn|%ce|%ct|%s', remedy.effects[0].value]).trim();
  assert.equal(author, 'caronte|caronte@localhost|946684800|caronte|caronte@localhost|946684800|baseline del debito ' + x);
});

test('F11 T25: gate scrive light.json con un file temporaneo accanto alla destinazione', (t) => {
  const r = repo(), plan = mkPlan(r), renames = t.mock.method(fs, 'renameSync');
  L().gate(POLICY, r.root, { light: 'correzione puntuale di un bug nel modulo' }, plan, { write: true, objective: OBJ, mode: 'balanced' }, { UB_TOOLS_DIR: r.tools });
  const [from, to] = renames.mock.calls.map((c) => c.arguments.map(String)).find(([, target]) => path.basename(target) === 'light.json');
  assert.match(from.slice(to.length), /^\.[0-9a-f-]{36}\.tmp$/);
  assert.equal(from.startsWith(to), true);
});

test('F11 T25: una fase ICM passa solo se i debiti aperti sono trasferiti al suo run', () => {
  const { r, x, plan, run, meta, ctx } = icmSetup();
  const decide = (at) => evaluation(r, plan, {}, at)();
  assert.throws(() => decide(ctx), (e) => e.reason === 'icm_gate' && e.message.startsWith('Debito di qualità aperto sul piano ' + x + ' '));
  auth(r, plan, meta, { ctx });
  assert.deepEqual(decide(ctx), { ok: true, mode: 'icm', effects: [] });
  assert.throws(() => decide({ run: '.icm/altro/run.json', stage: '01_fix' }), (e) => e.reason === 'icm_gate' && e.message.startsWith('Debito di ' + x + ' trasferito alla fase '));
});

test('F02 T25: la chiusura dei debiti trasferiti si tenta alla prima valutazione e non si ripete sotto lock', (t) => {
  const rules = require(path.join(ROOT, '.claude', 'routing', 'policy.cjs'));
  const { r, plan, run, meta, ctx } = icmSetup();
  put(r.root, '.claude/routing/policy.json', fs.readFileSync(path.join(ROOT, '.claude/routing/policy.json'), 'utf8'));
  const policy = rules.load(r.root, {});
  auth(r, plan, meta, { ctx });
  const reads = t.mock.method(fs, 'readFileSync'), manifest = path.normalize(run.run);
  const looked = (fn) => { reads.mock.resetCalls(); const value = fn(); return [value, reads.mock.calls.some((c) => String(c.arguments[0]).endsWith(manifest))]; };
  const route = (keys) => rules.checkRouting(policy, r.root, { tool_input: { subagent_type: 'implementazione-sonnet', model: 'sonnet', prompt: 'p' } },
    { constraints: { ROUTING: 'sviluppo', CAPABILITY: 'write', REVIEW_ID: plan.id }, meta: keys, stage: null, run: null, plan, objective: OBJ, activeRuns: [], fsrAgents: [] }, { UB_TOOLS_DIR: r.tools });
  const [admission, first] = looked(() => route({ ICM_RUN: run.run, ICM_STAGE: run.stage }));
  assert.equal(first, true);
  const [again, second] = looked(admission);
  assert.deepEqual([again.mode, second], ['icm', false]);
  assert.throws(() => route({ ICM_RUN: run.run }), (e) => e.reason === 'icm_gate' && /ICM_RUN e ICM_STAGE/.test(e.message));
});

test("F08 T32: un'intenzione vuota o con un effetto nullo sospende lo stato", () => {
  for (const text of ['null', '{"schemaVersion":1,"effects":[null]}']) {
    const r = repo(), dir = WORK(r);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(at(r, 'admission.json'), text);
    uncertain(() => state.release(dir, '11111111-1111-1111-1111-111111111111'));
  }
});

test('F08 T32: la ripresa toglie dalla delega le operazioni rimaste in corso', () => {
  const r = repo(), plan = mkPlan(r), dir = WORK(r);
  auth(r, plan, { light: 'correzione puntuale di un bug nel modulo' });
  state.begin(dir, state.readGrant(dir), 'agente-1', { id: 'op-1', tool: 'Write', kind: 'edit' });
  assert.equal(Object.keys(state.readGrant(dir)).includes('inFlight'), true);
  const file = at(r, 'grant-registry.json'), { generation } = state.readGrant(dir);
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), suspended: { generation, reason: 'prova' } }));
  assert.equal(Object.keys(state.resume(dir, generation).grant).includes('inFlight'), false);
});
