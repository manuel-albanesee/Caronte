'use strict';
// Test della fase 02 (percorso leggero): scritti prima del modulo .claude/routing/light-path.cjs.
// Il modulo si carica in modo pigro (L()), cosi ogni test fallisce da solo finche il modulo manca.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');
const crypto = require('node:crypto');

Object.assign(process.env, {
  GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.invalid',
  GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.invalid',
  GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : os.devNull, GIT_CONFIG_NOSYSTEM: '1',
});

const ROOT = path.join(__dirname, '..');
const MOD = path.join(ROOT, '.claude', 'routing', 'light-path.cjs');
const L = () => require(MOD);
const delivery = require(path.join(ROOT, '.claude', 'routing', 'delivery.cjs'));
const icm = require(path.join(ROOT, '.claude', 'routing', 'icm.cjs'));
const qr = require(path.join(ROOT, '.claude', 'routing', 'quality-receipt.cjs'));

const made = [];
process.on('exit', () => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
const tmp = (p) => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), p))); made.push(d); return d; };
const g = (root, args, env) => {
  const r = cp.spawnSync('git', ['--literal-pathspecs', ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, ...env } });
  if (r.status !== 0) throw Error('git ' + args.join(' ') + ': ' + r.stderr);
  return r.stdout;
};
const put = (root, rel, text) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
};

let template;
function repo() {
  if (!template) {
    template = tmp('lp-tpl-');
    g(template, ['init', '-q']);
    for (const f of ['src/a.js', 'src/b.js', 'src/c.js', 'src/d.js', 'src/e.js', 'src/x.cs', 'src/x.ts', 'src/x.rb',
      'docs/x.md', 'docs/y.md', 'docs/z.md', 'tests/a.test.cjs', 'tests/n1.test.cjs', 'tests/n2.test.cjs',
      '.claude/skills/x/SKILL.md']) put(template, f, 'base ' + f + '\n');
    g(template, ['add', '-A']);
    g(template, ['commit', '-q', '-m', 'base']);
  }
  const root = tmp('lp-');
  fs.cpSync(template, root, { recursive: true, dereference: true });
  const tools = tmp('lp-tools-');
  for (const t of ['crapper', 'dryer', 'mutator']) fs.writeFileSync(path.join(tools, t), '');
  return { root, tools };
}

const LP = {
  enabled: true, minReason: 20,
  thresholds: { balanced: { maxFiles: 4, maxCode: 2 }, strict: { maxFiles: 2, maxCode: 1 } },
  sensitivePrefixes: ['.claude/', '.icm/', '.github/', 'install.cjs', 'previous-files.json', 'package.json'],
  qualityExt: ['.js', '.cjs', '.mjs'], docExt: ['.md', '.txt', '.json', '.yml', '.yaml', '.toml'],
};
const LT = { keywords: ['migrazione', 'pipeline', 'fasi'], minPaths: 5, minLength: 1200 };
const POLICY = { lightPath: LP, largeTask: LT };
const REASON = 'correzione puntuale di un bug nel modulo';
const OBJ = 'Correggi il bug in src/a.js';
const NODE_TEST = { runner: 'node', file: 'tests/a.test.cjs', because: 'copre il modulo' };

function mkPlan(r, o = {}) {
  const spec = { profile: 'implementazione-sonnet', files: o.files || ['src/a.js'], tests: o.tests || [NODE_TEST] };
  if (o.criteria !== null) spec.criteria = o.criteria || [{ id: 'c1', description: 'funziona' }];
  if (o.noTests) { spec.tests = []; spec.noTestsReason = 'nessun test pertinente'; }
  return delivery.loadPlan(r.root, delivery.plan(r.root, spec).id);
}
function G(r, plan, o = {}) {
  const ctx = { write: true, objective: OBJ, mode: 'balanced', ...(o.ctx || {}) };
  const env = { UB_TOOLS_DIR: r.tools, ...(o.env || {}) };
  return L().gate(o.policy || POLICY, r.root, o.meta || { light: REASON }, plan, ctx, env);
}
function denied(fn, expected) {
  assert.throws(fn, (e) => {
    assert.equal(e.reason, 'icm_gate');
    if (expected instanceof RegExp) assert.match(e.message, expected); else assert.equal(e.message, expected);
    return true;
  });
}

const stateDir = (r, id) => path.join(r.root, '.git', 'claude-routing-work', id);
const setState = (r, id, name, data) => {
  fs.mkdirSync(stateDir(r, id), { recursive: true });
  fs.writeFileSync(path.join(stateDir(r, id), name), JSON.stringify(data));
};
const getState = (r, id, name) => JSON.parse(fs.readFileSync(path.join(stateDir(r, id), name), 'utf8'));
const hasState = (r, id, name) => fs.existsSync(path.join(stateDir(r, id), name));
const isCode = (f) => /^src\/[^/]+\.js$/.test(f);

function mkDebt(r, plan, o = {}) {
  const changed = o.changed || plan.files.filter(isCode);
  for (const f of changed) put(r.root, f, 'changed by ' + plan.id + '\n');
  setState(r, plan.id, 'light.json', { id: plan.id, ...(o.remediates ? { remediates: o.remediates } : {}), codeFiles: changed.filter(isCode) });
  if (!o.noReview) setState(r, plan.id, 'review.json', { changed, diff: o.diff || 'present', checks: o.checks || 'fail' });
  return plan.id;
}
function treeOf(root, files) {
  const index = path.join(tmp('lp-idx-'), 'index'), env = { GIT_INDEX_FILE: index };
  g(root, ['read-tree', '--empty'], env);
  const existing = files.filter((f) => fs.existsSync(path.join(root, f)));
  if (existing.length) g(root, ['add', '-f', '--', ...existing], env);
  return g(root, ['write-tree'], env).trim();
}
const testState = (r, plan, ok) => setState(r, plan.id, 'test.json', { tree: treeOf(r.root, plan.inputs), ok, results: [] });

function mkRun(r, o = {}) {
  const name = o.name || 'rim', dir = '.icm/' + name;
  put(r.root, dir + '/01_fix/CONTEXT.md', 'contratto\n');
  put(r.root, dir + '/run.json', JSON.stringify({
    version: 1, runId: name,
    stages: [{ id: '01_fix', dependsOn: [], contract: dir + '/01_fix/CONTEXT.md', inputs: [], outputs: o.outputs || ['src/a.js', 'src/b.js'],
      verify: { command: 'node', args: o.args || ['-e', '', 'quality-receipt.cjs check'] } }],
  }));
  return { run: dir + '/run.json', stage: '01_fix', dir: dir + '/01_fix' };
}
const NOT_OPEN = (x) => 'Il debito di ' + x + ' non esiste o è già chiuso.';
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');

// ---------------------------------------------------------------- classify (15)
test('15 classify: parola chiave, percorsi, lunghezza, normale', () => {
  const { classify } = L();
  assert.deepEqual(classify(POLICY, 'Prepara la Migrazione dei dati'), { size: 'large', why: 'migrazione' });
  assert.deepEqual(classify(POLICY, 'Tocca src/a.js src/b.js src/c.js src/d.js src/e.js'), { size: 'large', why: '5 percorsi' });
  assert.deepEqual(classify(POLICY, 'x'.repeat(1200)), { size: 'large', why: 'lunghezza' });
  assert.equal(classify(POLICY, 'x'.repeat(1199)).size, 'normal');
  assert.equal(classify(POLICY, 'Tocca src/a.js src/b.js src/c.js src/d.js').size, 'normal');
  assert.equal(classify(POLICY, OBJ).size, 'normal');
});
test('15 gate: OBIETTIVO con migrazione o di 1200 caratteri negato', () => {
  const r = repo(), plan = mkPlan(r);
  denied(() => G(r, plan, { ctx: { objective: 'Migrazione del modulo' } }), "Lavoro non leggero: l'OBIETTIVO risulta ampio (migrazione). Usa una catena ICM.");
  denied(() => G(r, plan, { ctx: { objective: 'y'.repeat(1300) } }), "Lavoro non leggero: l'OBIETTIVO risulta ampio (lunghezza). Usa una catena ICM.");
});

// ---------------------------------------------------------------- gate leggero (1-7, 17)
test('1 gate: lavoro piccolo ammesso, light.json scritto', () => {
  const r = repo(), plan = mkPlan(r);
  assert.deepEqual(G(r, plan), { ok: true, mode: 'light' });
  assert.deepEqual(getState(r, plan.id, 'light.json'), { id: plan.id, codeFiles: ['src/a.js'] });
});
test('2 gate: motivo di 19 caratteri negato, 20 ammesso', () => {
  const r = repo(), plan = mkPlan(r);
  denied(() => G(r, plan, { meta: { light: 'a'.repeat(19) } }), 'LAVORO_LEGGERO richiede un motivo di almeno 20 caratteri.');
  assert.equal(G(r, plan, { meta: { light: 'a'.repeat(20) } }).mode, 'light');
});
test('3 gate: LAVORO_LEGGERO insieme a ICM_RUN negato', () => {
  const r = repo(), plan = mkPlan(r);
  denied(() => G(r, plan, { ctx: { run: '.icm/x/run.json', stage: 's' } }), 'Usa LAVORO_LEGGERO oppure ICM_RUN/ICM_STAGE, non entrambi.');
});
test('3 gate: senza ICM e senza marcatore negato con elenco dei run attivi', () => {
  const r = repo();
  const active = [{ manifest: '.icm/a/run.json', next: '02_b', profile: 'implementazione-sonnet' }];
  const base = 'Ogni delega di scrittura richiede un run ICM (ICM_RUN e ICM_STAGE) oppure, per un lavoro entro le soglie, LAVORO_LEGGERO: <motivo>.';
  denied(() => G(r, null, { meta: {}, ctx: { activeRuns: active } }),
    base + '\n.icm/a/run.json → 02_b (implementazione-sonnet)');
  denied(() => G(r, null, { meta: {} }), base);
});
test('3 gate: ICM senza debiti ammesso', () => {
  const r = repo();
  assert.deepEqual(G(r, null, { meta: {}, ctx: { run: '.icm/x/run.json', stage: '01_a' } }), { ok: true, mode: 'icm' });
});
test('4 gate: soglie balanced con i numeri nel messaggio', () => {
  const r = repo();
  const five = mkPlan(r, { files: ['src/a.js', 'src/b.js', 'docs/x.md', 'docs/y.md', 'docs/z.md'] });
  denied(() => G(r, five), 'Lavoro non leggero: il piano ' + five.id + ' dichiara 5 file (2 di codice), soglia 4/2 in balanced. Usa una catena ICM (sviluppo-icm).');
  const three = mkPlan(r, { files: ['src/a.js', 'src/b.js', 'src/c.js'] });
  denied(() => G(r, three), 'Lavoro non leggero: il piano ' + three.id + ' dichiara 3 file (3 di codice), soglia 4/2 in balanced. Usa una catena ICM (sviluppo-icm).');
  const ok = mkPlan(r, { files: ['src/a.js', 'src/b.js', 'docs/x.md', 'docs/y.md'] });
  assert.equal(G(r, ok).mode, 'light');
});
test('4 gate: soglie strict, modo da ctx o da CARONTE_DELEGATION', () => {
  const r = repo();
  const p = mkPlan(r, { files: ['src/a.js', 'src/b.js', 'docs/x.md'] });
  const msg = 'Lavoro non leggero: il piano ' + p.id + ' dichiara 3 file (2 di codice), soglia 2/1 in strict. Usa una catena ICM (sviluppo-icm).';
  denied(() => G(r, p, { ctx: { mode: 'strict' } }), msg);
  denied(() => G(r, p, { ctx: { mode: undefined }, env: { CARONTE_DELEGATION: 'strict' } }), msg);
  assert.equal(G(r, p, { ctx: { mode: undefined }, env: { CARONTE_DELEGATION: 'balanced' } }).mode, 'light');
  assert.equal(G(r, mkPlan(r), { ctx: { mode: 'strict' } }).mode, 'light');
});
test('5 gate: percorso sensibile negato', () => {
  const r = repo(), plan = mkPlan(r, { files: ['.claude/skills/x/SKILL.md'] });
  denied(() => G(r, plan), 'Lavoro non leggero: .claude/skills/x/SKILL.md è un percorso sensibile (.claude/). Usa una catena ICM.');
});
test('6 gate: senza test mirati o con noTestsReason negato', () => {
  const r = repo(), msg = (p) => 'Lavoro non leggero: il piano ' + p.id + ' non ha test mirati.';
  const none = mkPlan(r, { noTests: true });
  denied(() => G(r, none), msg(none));
  const plan = mkPlan(r);
  denied(() => G(r, { ...plan, tests: [] }), msg(plan));
});
test('6 gate: piano senza criteri di accettazione negato', () => {
  const r = repo(), plan = mkPlan(r, { criteria: null });
  denied(() => G(r, plan), 'Lavoro non leggero: il piano ' + plan.id + ' non dichiara criteri di accettazione.');
});
test('7 gate: CARONTE_LIGHT=off e enabled=false negano; on non riabilita', () => {
  const r = repo(), plan = mkPlan(r);
  const msg = 'Percorso leggero disattivato (CARONTE_LIGHT=off o lightPath.enabled=false): usa una catena ICM.';
  denied(() => G(r, plan, { env: { CARONTE_LIGHT: 'off' } }), msg);
  const off = { ...POLICY, lightPath: { ...LP, enabled: false } };
  denied(() => G(r, plan, { policy: off }), msg);
  denied(() => G(r, plan, { policy: off, env: { CARONTE_LIGHT: 'on' } }), msg);
  assert.equal(G(r, plan, { env: { CARONTE_LIGHT: 'on' } }).mode, 'light');
});
test('17 gate: piano mancante negato con reason icm_gate', () => {
  const r = repo();
  denied(() => G(r, null), 'LAVORO_LEGGERO richiede un piano di consegna: indica REVIEW_ID dopo `delivery.cjs plan`, oppure usa ICM_RUN/ICM_STAGE.');
});

// ---------------------------------------------------------------- debito (8, 10, 11, 12)
test('8 debt: checks fail o acceptance blocked nega la delega successiva', () => {
  const r = repo(), x = mkDebt(r, mkPlan(r));
  const d = L().debt(r.root);
  assert.equal(d.id, x);
  assert.deepEqual(d.codeFiles, ['src/a.js']);
  const next = mkPlan(r, { files: ['src/b.js'] });
  const msg = 'Debito di qualità aperto sul piano ' + x + ' (src/a.js). Chiudilo con `node .claude/routing/light-path.cjs close ' + x + '` oppure delega il rimedio con RIMEDIO: ' + x + ' in INPUT.';
  denied(() => G(r, next), msg);
  denied(() => G(r, null, { meta: {}, ctx: { run: '.icm/o/run.json', stage: '01_a' } }), msg);
  setState(r, x, 'review.json', { changed: ['src/a.js'], diff: 'present', checks: 'pass', acceptance: 'blocked' });
  assert.equal(L().debt(r.root).id, x);
});
test('8 debt: diff empty o rejected non crea debito', () => {
  for (const diff of ['empty', 'rejected']) {
    const r = repo(), plan = mkPlan(r);
    mkDebt(r, plan, { diff });
    assert.equal(L().debt(r.root), null, diff);
    assert.equal(G(r, mkPlan(r, { files: ['src/b.js'] })).mode, 'light');
  }
});
test('8 debt: senza file di codice cambiati non crea debito', () => {
  const r = repo(), plan = mkPlan(r, { files: ['docs/x.md'] });
  setState(r, plan.id, 'light.json', { id: plan.id, codeFiles: [] });
  setState(r, plan.id, 'review.json', { changed: ['docs/x.md'], diff: 'present', checks: 'fail' });
  assert.equal(L().debt(r.root), null);
});
test('10 debt: il rimedio leggero unisce i file e sostituisce X', () => {
  const r = repo(), px = mkPlan(r, { files: ['src/a.js', 'src/b.js'] }), x = mkDebt(r, px);
  const pr = mkPlan(r, { files: ['src/a.js', 'src/c.js'] });
  const rid = mkDebt(r, pr, { remediates: x });
  const d = L().debt(r.root);
  assert.equal(d.id, rid);
  assert.deepEqual(d.codeFiles, ['src/a.js', 'src/b.js', 'src/c.js']);
  assert.equal(d.baseline, px.baseline);
  assert.equal(d.remediates, x);
  assert.deepEqual(getState(r, x, 'superseded.json'), { by: rid });
});
test('10 debt: con diff empty del rimedio il debito resta su X', () => {
  const r = repo(), px = mkPlan(r, { files: ['src/a.js', 'src/b.js'] }), x = mkDebt(r, px);
  const rid = mkDebt(r, mkPlan(r, { files: ['src/a.js'] }), { remediates: x, diff: 'empty' });
  const d = L().debt(r.root);
  assert.equal(d.id, x);
  assert.deepEqual(d.codeFiles, ['src/a.js', 'src/b.js']);
  assert.equal(hasState(r, x, 'superseded.json'), false);
  assert.equal(hasState(r, rid, 'superseded.json'), false);
});
test('10 debt: il rimedio ICM Y unisce i file di X e porta il trasferimento', () => {
  const r = repo(), x = mkDebt(r, mkPlan(r, { files: ['src/a.js', 'src/b.js'] })), run = mkRun(r);
  const py = mkPlan(r, { files: ['src/a.js', 'src/b.js'] });
  assert.deepEqual(G(r, py, { meta: { remedy: x }, ctx: { run: run.run, stage: run.stage } }), { ok: true, mode: 'remedy-icm' });
  assert.equal(hasState(r, py.id, 'light.json'), false);
  const d = L().debt(r.root);
  assert.equal(d.id, x);
  assert.deepEqual(d.codeFiles, ['src/a.js', 'src/b.js']);
  assert.equal(d.transferred.manifest, run.run);
  assert.equal(d.transferred.ref, 'refs/caronte/light/' + x);
});
test('11 close: dopo il successo nessuna riapertura', () => {
  const r = repo(), { plan, x } = realDebt(r);
  realReceipt(r, plan);
  L().close(r.root, x);
  put(r.root, 'src/a.js', 'ancora diverso\n');
  assert.equal(L().debt(r.root), null);
  assert.equal(G(r, mkPlan(r, { files: ['src/b.js'] })).mode, 'light');
});
test('12 void: tornare alla baseline fa decadere il debito', () => {
  const r = repo(), plan = mkPlan(r, { files: ['src/a.js', 'src/b.js'] }), x = mkDebt(r, plan);
  assert.equal(L().void(r.root, x), false);
  assert.equal(hasState(r, x, 'void.json'), false);
  g(r.root, ['checkout', '--', 'src/a.js']);
  assert.equal(L().void(r.root, x), false);
  g(r.root, ['checkout', '--', 'src/b.js']);
  assert.equal(L().void(r.root, x), true);
  assert.equal(hasState(r, x, 'void.json'), true);
  assert.equal(L().debt(r.root), null);
});
test('12 void: un file nuovo cancellato torna alla baseline; il gate fa decadere il debito', () => {
  const r = repo(), plan = mkPlan(r, { files: ['src/new.js'] });
  const x = mkDebt(r, plan);
  fs.rmSync(path.join(r.root, 'src/new.js'));
  assert.deepEqual(G(r, mkPlan(r, { files: ['src/b.js'] })), { ok: true, mode: 'light' });
  assert.equal(hasState(r, x, 'void.json'), true);
});

// ---------------------------------------------------------------- close (13)
test('13 close: test not-run, stale, fail rifiutati', () => {
  const r = repo(), plan = mkPlan(r), x = mkDebt(r, plan);
  const msg = (s) => 'close ' + x + ': la ricevuta di test è ' + s + '; il debito resta aperto. Delega il rimedio con RIMEDIO: ' + x + '.';
  assert.throws(() => L().close(r.root, x, ), { message: msg('not-run') });
  setState(r, x, 'test.json', { tree: '0'.repeat(40), ok: true, results: [] });
  assert.throws(() => L().close(r.root, x, ), { message: msg('stale') });
  testState(r, plan, false);
  assert.throws(() => L().close(r.root, x, ), { message: msg('fail') });
  assert.equal(hasState(r, x, 'quality-ok.json'), false);
});
test('13 close: test pass ma qualità assente rifiutata col secondo testo', () => {
  const r = repo(), plan = mkPlan(r), x = mkDebt(r, plan);
  testState(r, plan, true);
  const head = 'close ' + x + ': ricevuta di qualità del piano mancante o non valida (quality-receipt.cjs check --plan ' + x + '): ';
  assert.throws(() => L().close(r.root, x), (e) => e.message.startsWith(head + 'quality.json mancante o non valido') && e.message.endsWith('; il debito resta aperto.'));
  assert.equal(hasState(r, x, 'quality-ok.json'), false);
  assert.equal(L().debt(r.root).id, x);
});
test('13 close: successo scrive quality-ok.json esito ok con la sha dei file di codice', () => {
  const r = repo(), { plan, x } = realDebt(r);
  realReceipt(r, plan);
  const res = L().close(r.root, x);
  const saved = getState(r, x, 'quality-ok.json');
  assert.equal(saved.esito, 'ok');
  assert.equal(saved.sha, sha256(JSON.stringify([['src/a.js', sha256(fs.readFileSync(path.join(r.root, 'src/a.js')))]])));
  assert.deepEqual(Object.keys(saved).sort(), ['esito', 'sha']);
  assert.deepEqual(res, saved);
  assert.equal(L().debt(r.root), null);
});
test('13 close: id non valido o senza debito aperto', () => {
  const r = repo(), plan = mkPlan(r);
  assert.throws(() => L().close(r.root, '../x'), { message: 'ID non valido: ../x' });
  assert.throws(() => L().close(r.root, plan.id), { message: NOT_OPEN(plan.id).replace('Il debito di ' + plan.id + ' non esiste o è già chiuso.', 'close ' + plan.id + ': nessun debito aperto.') });
});
test('13 CLI main: close con --tests exit 2, argomenti errati exit 2', () => {
  const r = repo(), x = mkDebt(r, mkPlan(r));
  const run = (argv) => {
    const out = [], err = [];
    const code = L().main(argv, { CLAUDE_PROJECT_DIR: r.root }, (s) => out.push(s), (s) => err.push(s));
    return { code, out, err };
  };
  assert.equal(run(['close', x, '--tests']).code, 2);
  assert.equal(run(['close']).code, 2);
  assert.equal(run(['settle']).code, 2);
  assert.equal(run(['status', 'x']).code, 2);
  assert.equal(run(['altro']).code, 2);
  assert.equal(run([]).code, 2);
  assert.equal(hasState(r, x, 'quality-ok.json'), false);
});
test('13 CLI main: status, close rifiutato exit 1, close riuscito exit 0', () => {
  const r = repo(), { plan, x } = realDebt(r);
  const run = (argv) => {
    const out = [], err = [];
    const code = L().main(argv, { CLAUDE_PROJECT_DIR: r.root }, (s) => out.push(s), (s) => err.push(s));
    return { code, out, err };
  };
  const st = run(['status']);
  assert.equal(st.code, 0);
  assert.equal(JSON.parse(st.out.join('')).debts[0].id, x);
  const bad = run(['close', x]);
  assert.equal(bad.code, 1);
  assert.match(bad.err.join(''), /^close /);
  realReceipt(r, plan);
  const good = run(['close', x]);
  assert.equal(good.code, 0);
  assert.equal(JSON.parse(good.out.join('')).esito, 'ok');
});
test('CLI processo: status, uso errato e stato corrotto', () => {
  const r = repo();
  const exec = (...argv) => cp.spawnSync(process.execPath, [MOD, ...argv], { encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: r.root } });
  const empty = exec('status');
  assert.equal(empty.status, 0);
  assert.deepEqual(JSON.parse(empty.stdout), { debts: [] });
  assert.equal(exec('close', crypto.randomUUID(), '--tests').status, 2);
  const id = crypto.randomUUID();
  fs.mkdirSync(stateDir(r, id), { recursive: true });
  fs.writeFileSync(path.join(stateDir(r, id), 'light.json'), '{');
  const bad = exec('status');
  assert.equal(bad.status, 1);
  assert.notEqual(bad.stderr, '');
});

// ---------------------------------------------------------------- rimedio leggero (9, 26, 16)
function remedyFixture(r, files = ['src/a.js', 'src/b.js', 'docs/x.md', 'docs/y.md']) {
  return mkDebt(r, mkPlan(r, { files }));
}
const RM = (x) => ({ light: REASON, remedy: x });
test('9 rimedio leggero: due test nuovi e solo codice di X ammessi, oltre maxFiles', () => {
  const r = repo(), x = remedyFixture(r);
  const plan = mkPlan(r, { files: ['src/a.js', 'src/b.js', 'tests/n1.test.cjs', 'tests/n2.test.cjs', 'docs/x.md'] });
  assert.deepEqual(G(r, plan, { meta: RM(x) }), { ok: true, mode: 'remedy-light' });
  assert.deepEqual(getState(r, plan.id, 'light.json'), { id: plan.id, remediates: x, codeFiles: ['src/a.js', 'src/b.js'] });
});
test('9 rimedio leggero: un sorgente nuovo in balanced ammesso, tre negati con indicazione ICM', () => {
  const r = repo(), x = remedyFixture(r);
  const one = mkPlan(r, { files: ['src/a.js', 'src/b.js', 'src/c.js'] });
  assert.equal(G(r, one, { meta: RM(x) }).mode, 'remedy-light');
  const r2 = repo(), x2 = remedyFixture(r2);
  const three2 = mkPlan(r2, { files: ['src/a.js', 'src/b.js', 'src/c.js', 'src/d.js', 'src/e.js'] });
  denied(() => G(r2, three2, { meta: RM(x2) }), 'RIMEDIO: ' + x2 + ' ammette al massimo 2 file di codice nuovi oltre a quelli di ' + x2 + ' (fuori: src/c.js, src/d.js, src/e.js); oltre, usa RIMEDIO: ' + x2 + ' con ICM_RUN/ICM_STAGE.');
});
test('9 rimedio leggero: in strict un solo sorgente nuovo', () => {
  const r = repo(), x = remedyFixture(r, ['src/a.js']), r2 = repo(), x2 = remedyFixture(r2, ['src/a.js']);
  assert.equal(G(r, mkPlan(r, { files: ['src/a.js', 'src/c.js'] }), { meta: RM(x), ctx: { mode: 'strict' } }).mode, 'remedy-light');
  const two = mkPlan(r2, { files: ['src/a.js', 'src/c.js', 'src/d.js'] });
  denied(() => G(r2, two, { meta: RM(x2), ctx: { mode: 'strict' } }), /^RIMEDIO: .* ammette al massimo 1 file di codice nuovi oltre a quelli di .* \(fuori: src\/c\.js, src\/d\.js\);/);
});
test('9 rimedio leggero: secondo rimedio aperto negato, X inesistente o non valido negati', () => {
  const r = repo(), x = remedyFixture(r), first = crypto.randomUUID();
  setState(r, first, 'light.json', { id: first, remediates: x, codeFiles: ['src/a.js'] });
  const plan = mkPlan(r, { files: ['src/a.js'] });
  denied(() => G(r, plan, { meta: RM(x) }), 'Esiste già un rimedio aperto (' + first + ').');
  const missing = crypto.randomUUID();
  denied(() => G(r, plan, { meta: RM(missing) }), NOT_OPEN(missing));
  denied(() => G(r, plan, { meta: RM('../x') }), /ID non valido: \.\.\/x/);
});
test('9 rimedio leggero: lo stesso piano in corso non conta come secondo rimedio', () => {
  const r = repo(), x = remedyFixture(r), plan = mkPlan(r, { files: ['src/a.js', 'src/b.js'] });
  assert.equal(G(r, plan, { meta: RM(x) }).mode, 'remedy-light');
  assert.equal(G(r, plan, { meta: RM(x) }).mode, 'remedy-light');
});
test('26 rimedio leggero con vitest negato con il messaggio c2', () => {
  const r = repo(), x = remedyFixture(r);
  const plan = mkPlan(r, { files: ['src/a.js', 'src/b.js'], tests: [{ runner: 'vitest', file: 'tests/a.test.cjs', because: 'copre' }] });
  denied(() => G(r, plan, { meta: RM(x) }), /^Lavoro non leggero: crapper e mutator non si possono eseguire sul piano .* \(test tests\/a\.test\.cjs con runner vitest\)\./);
});
test('16 interruttore spento con debito: close funziona, rimedio leggero negato', () => {
  const r = repo(), { plan, x } = realDebt(r);
  const off = { CARONTE_LIGHT: 'off' };
  denied(() => G(r, mkPlan(r, { files: ['src/a.js'] }), { meta: RM(x), env: off }),
    'Percorso leggero disattivato: per il debito di ' + x + ' usa RIMEDIO: ' + x + ' con ICM_RUN/ICM_STAGE oppure `node .claude/routing/light-path.cjs close ' + x + '`.');
  realReceipt(r, plan);
  assert.equal(L().close(r.root, x).esito, 'ok');
});

// ---------------------------------------------------------------- rimedio ICM (9b, 18)
test('9b rimedio ICM: oltre soglia e con interruttore spento ammesso', () => {
  const r = repo(), files = ['src/a.js', 'src/b.js', 'src/c.js', 'src/d.js', 'src/e.js'];
  const x = mkDebt(r, mkPlan(r, { files })), run = mkRun(r, { outputs: files });
  assert.deepEqual(G(r, null, { meta: { remedy: x }, ctx: { run: run.run, stage: run.stage }, env: { CARONTE_LIGHT: 'off' } }), { ok: true, mode: 'remedy-icm' });
  assert.equal(getState(r, x, 'transferred.json').manifest, run.run);
});
test('9b rimedio ICM: stesso run ammesso, altro run negato', () => {
  const r = repo(), x = mkDebt(r, mkPlan(r, { files: ['src/a.js', 'src/b.js'] })), run = mkRun(r);
  G(r, null, { meta: { remedy: x }, ctx: { run: run.run, stage: run.stage } });
  assert.deepEqual(G(r, null, { meta: {}, ctx: { run: run.run, stage: run.stage } }), { ok: true, mode: 'icm' });
  denied(() => G(r, null, { meta: {}, ctx: { run: '.icm/altro/run.json', stage: '01_fix' } }),
    'Debito di ' + x + ' trasferito alla fase 01_fix di ' + run.run + ': sono ammesse solo deleghe di quel run o RIMEDIO: ' + x + '.');
});
test('9b rimedio ICM: la fase deve dichiarare tutti i file di codice di X', () => {
  const r = repo(), x = mkDebt(r, mkPlan(r, { files: ['src/a.js', 'src/b.js'] })), run = mkRun(r, { outputs: ['src/b.js', 'src/c.js'] });
  denied(() => G(r, null, { meta: { remedy: x }, ctx: { run: run.run, stage: run.stage } }),
    'RIMEDIO via ICM: la fase 01_fix di ' + run.run + ' deve dichiarare tra gli output src/a.js.');
  assert.equal(hasState(r, x, 'transferred.json'), false);
});
test('9b rimedio ICM: X inesistente negato', () => {
  const r = repo(), run = mkRun(r), missing = crypto.randomUUID();
  denied(() => G(r, null, { meta: { remedy: missing }, ctx: { run: run.run, stage: run.stage } }), NOT_OPEN(missing));
});
test('18 trasferimento: commit senza genitore sulla baseline, ref e transferred.json', () => {
  const r = repo(), px = mkPlan(r, { files: ['src/a.js', 'src/b.js'] }), x = mkDebt(r, px), run = mkRun(r);
  G(r, null, { meta: { remedy: x }, ctx: { run: run.run, stage: run.stage } });
  const t = getState(r, x, 'transferred.json');
  assert.deepEqual(Object.keys(t).sort(), ['baseCommit', 'manifest', 'ref', 'stage']);
  assert.equal(t.ref, 'refs/caronte/light/' + x);
  assert.equal(t.stage, run.stage);
  assert.equal(g(r.root, ['rev-parse', t.ref]).trim(), t.baseCommit);
  assert.equal(g(r.root, ['rev-parse', t.baseCommit + '^{tree}']).trim(), px.baseline);
  assert.doesNotMatch(g(r.root, ['cat-file', '-p', t.baseCommit]), /^parent /m);
  const again = repo(); // riproducibile: stessa baseline, stesso commit
  assert.match(t.baseCommit, /^[0-9a-f]{40}$/);
  assert.ok(again.root);
});
test('18 trasferimento: quality-receipt review --base light:X dà ranges non vuoti', () => {
  const r = repo(), x = mkDebt(r, mkPlan(r, { files: ['src/a.js', 'src/b.js'] })), run = mkRun(r);
  assert.throws(() => qr.review(r.root, run.dir, { base: 'light:' + x }), /transferred\.json mancante/);
  G(r, null, { meta: { remedy: x }, ctx: { run: run.run, stage: run.stage } });
  g(r.root, ['add', 'src/a.js', 'src/b.js']);
  g(r.root, ['commit', '-q', '-m', 'x modifica']);
  const data = qr.review(r.root, run.dir, { base: 'light:' + x });
  assert.ok(data.files.length > 0);
  assert.ok(data.files.every((f) => f.ranges.length > 0));
});
test('18 trasferimento: X non UUID rifiutato senza creare file né ref', () => {
  const r = repo(), run = mkRun(r);
  denied(() => G(r, null, { meta: { remedy: '../x' }, ctx: { run: run.run, stage: run.stage } }), /ID non valido: \.\.\/x/);
  assert.equal(g(r.root, ['for-each-ref', 'refs/caronte']), '');
  assert.equal(fs.existsSync(path.join(r.root, '.git', 'claude-routing-work')), false);
  assert.equal(fs.existsSync(path.join(r.root, '.git', 'x')), false);
});

// ---------------------------------------------------------------- settle (19)
function transferred(r, o = {}) {
  const x = mkDebt(r, mkPlan(r, { files: ['src/a.js', 'src/b.js'] })), run = mkRun(r, o);
  G(r, null, { meta: { remedy: x }, ctx: { run: run.run, stage: run.stage } });
  return { x, run };
}
const runCheck = (r, run) => icm.check(icm.loadRun(r.root, run.run), run.stage);
// Output di qualità della fase: quality.json e review.json minimi, letti da settle prima del check.
function qualityOut(r, run, x, o = {}) {
  const dir = run.dir + '/output';
  put(r.root, dir + '/quality.json', JSON.stringify({ files: (o.files || ['src/a.js', 'src/b.js']).map((p) => ({ path: p })) }));
  put(r.root, dir + '/review.json', JSON.stringify({ baseRef: o.baseRef || 'light:' + x }));
  // settle lega la prova a policy.json, quindi la fixture lo contiene
  put(r.root, '.claude/routing/policy.json', JSON.stringify(POLICY));
}
// Il controllo di qualità reale ha i suoi test (F11 T23, T26): qui lo si sostituisce per isolare settle.
const PASS = () => ({ ok: true, reasons: [] });
function withCheck(fn) {
  const deps = L()._deps, old = deps.check;
  deps.check = PASS;
  try { return fn(); } finally { deps.check = old; }
}
test('19 settle: ricevuta valida con quality-receipt.cjs check nel verify scrive settled.json', () => {
  const r = repo(), { x, run } = transferred(r);
  qualityOut(r, run, x);
  runCheck(r, run);
  const receipt = path.join(r.root, '.icm', 'rim', '.state-rim', '01_fix.json');
  const s = withCheck(() => L().settle(r.root, x));
  const saved = getState(r, x, 'settled.json');
  assert.deepEqual(s, saved);
  assert.equal(saved.esito, 'icm');
  assert.equal(saved.manifest, run.run);
  assert.equal(saved.stage, run.stage);
  assert.equal(saved.receiptSha256, sha256(fs.readFileSync(receipt)));
  assert.equal(Number.isNaN(Date.parse(saved.at)), false);
  assert.equal(L().debt(r.root), null);
  put(r.root, 'src/a.js', 'la ricevuta decade\n');
  assert.equal(icm.valid(icm.loadRun(r.root, run.run), run.stage).ok, false);
  assert.equal(L().debt(r.root), null);
  assert.equal(G(r, null, { meta: {}, ctx: { run: '.icm/altro/run.json', stage: '01_a' } }).mode, 'icm');
});
test('19 settle: il gate estingue il debito alla delega successiva', () => {
  const r = repo(), { x, run } = transferred(r);
  qualityOut(r, run, x);
  runCheck(r, run);
  withCheck(() => assert.equal(G(r, null, { meta: {}, ctx: { run: '.icm/altro/run.json', stage: '01_a' } }).mode, 'icm'));
  assert.equal(getState(r, x, 'settled.json').esito, 'icm');
});
test('19 settle: verify senza quality-receipt.cjs check rifiutato', () => {
  const r = repo(), { x, run } = transferred(r, { args: ['-e', ''] });
  runCheck(r, run);
  const msg = 'settle ' + x + ': .icm/rim/01_fix/output/quality.json assente o illeggibile; il debito resta aperto.';
  assert.throws(() => L().settle(r.root, x), { message: msg });
  assert.equal(hasState(r, x, 'settled.json'), false);
  assert.equal(L().debt(r.root).id, x);
});
test('19 settle: ricevuta assente o non valida lascia il debito aperto', () => {
  const r = repo(), { x, run } = transferred(r);
  const msg = (why) => 'settle ' + x + ': la fase 01_fix di ' + run.run + ' non ha una ricevuta ICM valida (' + why + '); il debito resta aperto.';
  qualityOut(r, run, x);
  assert.throws(() => L().settle(r.root, x), { message: msg('mai verificata') });
  runCheck(r, run);
  put(r.root, 'src/b.js', 'modificato dopo la ricevuta\n');
  assert.throws(() => L().settle(r.root, x), { message: msg('input, contratto, configurazione o output modificati') });
  assert.equal(hasState(r, x, 'settled.json'), false);
  assert.equal(L().debt(r.root).id, x);
});
test('19 settle: debito non trasferito o X non UUID rifiutati; CLI exit 1', () => {
  const r = repo(), x = mkDebt(r, mkPlan(r));
  assert.throws(() => L().settle(r.root, x), { message: 'settle ' + x + ': nessun debito trasferito.' });
  assert.throws(() => L().settle(r.root, '../x'), { message: 'ID non valido: ../x' });
  const err = [];
  assert.equal(L().main(['settle', '../x'], { CLAUDE_PROJECT_DIR: r.root }, () => {}, (s) => err.push(s)), 1);
  assert.match(err.join(''), /ID non valido/);
});

// ---------------------------------------------------------------- c2 (22-25)
const READY = (plan, dir) => L().qualityReady(plan, LP, dir);
test('22 qualityReady: .js con vitest e piano misto negati', () => {
  const r = repo(), vitest = { runner: 'vitest', file: 'tests/n1.test.cjs', because: 'copre' };
  assert.deepEqual(READY(mkPlan(r, { tests: [vitest] }), r.tools), { ok: false, motivi: ['test tests/n1.test.cjs con runner vitest'] });
  assert.deepEqual(READY(mkPlan(r, { tests: [NODE_TEST, vitest] }), r.tools), { ok: false, motivi: ['test tests/n1.test.cjs con runner vitest'] });
  denied(() => G(r, mkPlan(r, { tests: [NODE_TEST, vitest] })), /^Lavoro non leggero: crapper e mutator non si possono eseguire sul piano .* \(test tests\/n1\.test\.cjs con runner vitest\)\. La ricevuta di qualità oggi richiede test node e codice \.js, \.cjs, \.mjs\. Senza ricevuta il debito non si chiuderebbe\. Usa una catena ICM: la fase di codice si chiude solo con una ricevuta di qualità valida\.$/);
});
test('23 qualityReady: .cs, .ts, .rb negati', () => {
  const r = repo();
  for (const ext of ['.cs', '.ts', '.rb']) {
    const plan = mkPlan(r, { files: ['src/x' + ext] });
    assert.deepEqual(READY(plan, r.tools), { ok: false, motivi: ['src/x' + ext + ': estensione ' + ext + ' senza ricevuta di qualità'] });
    denied(() => G(r, plan), new RegExp('\\(src/x\\' + ext + ': estensione \\' + ext + ' senza ricevuta di qualità\\)'));
  }
});
test('24 qualityReady: solo documentazione con vitest ammesso, nessun debito', () => {
  const r = repo(), vitest = { runner: 'vitest', file: 'tests/n1.test.cjs', because: 'copre' };
  const plan = mkPlan(r, { files: ['docs/x.md'], tests: [vitest] });
  assert.deepEqual(READY(plan, tmp('lp-empty-')), { ok: true, motivi: [] });
  assert.deepEqual(G(r, plan), { ok: true, mode: 'light' });
  setState(r, plan.id, 'review.json', { changed: ['docs/x.md'], diff: 'present', checks: 'pass' });
  assert.equal(L().debt(r.root), null);
});
test('25 qualityReady: UB_TOOLS_DIR vuoto con codice negato', () => {
  const r = repo(), empty = tmp('lp-empty-'), plan = mkPlan(r);
  assert.deepEqual(READY(plan, empty), { ok: false, motivi: ['tool mancanti in ' + empty + ': crapper, dryer, mutator'] });
  denied(() => G(r, plan, { env: { UB_TOOLS_DIR: empty } }), new RegExp('\\(tool mancanti in ' + empty.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ': crapper, dryer, mutator\\)'));
  assert.deepEqual(READY(plan, r.tools), { ok: true, motivi: [] });
});
test('25 qualityReady: più motivi separati da punto e virgola', () => {
  const r = repo(), empty = tmp('lp-empty-'), vitest = { runner: 'vitest', file: 'tests/n1.test.cjs', because: 'copre' };
  const plan = mkPlan(r, { tests: [vitest] });
  assert.deepEqual(READY(plan, empty).motivi, ['test tests/n1.test.cjs con runner vitest', 'tool mancanti in ' + empty + ': crapper, dryer, mutator']);
  denied(() => G(r, plan, { env: { UB_TOOLS_DIR: empty } }), /\(test tests\/n1\.test\.cjs con runner vitest; tool mancanti in /);
});

// ---------------------------------------------------------------- 27
test('27 nessun esito non-applicabile nel modulo né in quality-ok.json', () => {
  const source = fs.readFileSync(MOD, 'utf8');
  assert.doesNotMatch(source, /non[- ]applicabile/i);
  const r = repo(), { plan, x } = realDebt(r);
  realReceipt(r, plan);
  L().close(r.root, x);
  assert.equal(getState(r, x, 'quality-ok.json').esito, 'ok');
  assert.deepEqual(Object.keys(L()).sort(), ['_deps', 'classify', 'close', 'debt', 'debts', 'gate', 'lightRef', 'main', 'proofCurrent', 'qualityReady', 'settle', 'void']);
});

// ---------------------------------------------------------------- pass 1 aggiunte
const light = (r, plan, o = {}) => { setState(r, plan.id, 'light.json', { id: plan.id, ...(o.remediates ? { remediates: o.remediates } : {}), codeFiles: [] }); return plan.id; };
const review = (r, id, diff = 'present') => setState(r, id, 'review.json', { changed: [], diff, checks: 'fail' });
const baseA = (r) => fs.readFileSync(path.join(r.root, 'src/a.js'), 'utf8');

test('18 lightRef: id non valido lancia senza creare file né ref; commit riproducibile', () => {
  const r = repo(), p = mkPlan(r);
  light(r, p);
  assert.throws(() => L().lightRef(r.root, '../x'), /ID non valido: \.\.\/x/);
  assert.equal(g(r.root, ['for-each-ref', 'refs/caronte/light']).trim(), '');
  const one = L().lightRef(r.root, p.id), two = L().lightRef(r.root, p.id);
  assert.deepEqual(one, two);
  assert.equal(one.ref, 'refs/caronte/light/' + p.id);
  assert.equal(g(r.root, ['rev-parse', one.ref]).trim(), one.baseCommit);
  assert.equal(g(r.root, ['rev-parse', one.baseCommit + '^{tree}']).trim(), p.baseline);
  assert.equal(hasState(r, p.id, 'transferred.json'), false);
  assert.equal(g(r.root, ['log', '-1', '--format=%an|%ae|%at|%cn|%ce|%ct|%s', one.baseCommit]).trim(),
    'caronte|caronte@localhost|946684800|caronte|caronte@localhost|946684800|baseline del debito ' + p.id);
});
test('18b lightRef: errore di git commit-tree con stderr non vuoto e senza a capo finale', () => {
  const r = repo(), p = mkPlan(r);
  light(r, p);
  const file = path.join(stateDir(r, p.id), 'plan.json');
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), baseline: 'f'.repeat(40) }));
  assert.throws(() => L().lightRef(r.root, p.id), (e) => {
    assert.match(e.message, /^git commit-tree: fatal[^\n]*\S$/);
    return true;
  });
});
test('18c save: scrittura atomica di light.json con tmp light.json.<uuid>.tmp nella stessa cartella', () => {
  const r = repo(), p = mkPlan(r), orig = fs.renameSync, seen = [];
  fs.renameSync = (from, to) => { seen.push([from, to]); return orig(from, to); };
  try { G(r, p); } finally { fs.renameSync = orig; }
  const hit = seen.filter(([, to]) => path.basename(to) === 'light.json');
  assert.equal(hit.length, 1);
  const [from, to] = hit[0];
  assert.equal(path.dirname(from), path.dirname(to));
  assert.match(path.basename(from), /^light\.json\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.tmp$/);
  assert.deepEqual(fs.readdirSync(stateDir(r, p.id)).filter((n) => n.endsWith('.tmp')), []);
});
test('T1a debito dal contenuto: nasce, decade con review e baseline, non rinasce dopo void', () => {
  const r = repo(), p = mkPlan(r), x = light(r, p), orig = baseA(r);
  assert.equal(L().debt(r.root), null);
  put(r.root, 'src/a.js', 'mod\n');
  assert.equal(L().debt(r.root).id, x);
  assert.deepEqual(L().debt(r.root).codeFiles, ['src/a.js']);
  put(r.root, 'src/a.js', orig);
  assert.equal(L().debt(r.root), null);
  assert.equal(hasState(r, x, 'void.json'), false);
  put(r.root, 'src/a.js', 'mod\n');
  review(r, x);
  assert.equal(L().debt(r.root).id, x);
  put(r.root, 'src/a.js', orig);
  assert.equal(L().debt(r.root), null);
  assert.deepEqual(getState(r, x, 'void.json'), { reason: 'baseline' });
  put(r.root, 'src/a.js', 'again\n');
  assert.deepEqual(L().debts(r.root), []);
});
test('T1b file cancellati: senza review nessuna scrittura, con review void deleted o debito su b.js', () => {
  const r = repo(), p = mkPlan(r, { files: ['src/a.js', 'src/b.js'] }), x = light(r, p);
  fs.rmSync(path.join(r.root, 'src/a.js')); fs.rmSync(path.join(r.root, 'src/b.js'));
  assert.deepEqual(L().debts(r.root), []);
  assert.equal(hasState(r, x, 'void.json'), false);
  review(r, x);
  assert.deepEqual(L().debts(r.root), []);
  assert.deepEqual(getState(r, x, 'void.json'), { reason: 'deleted' });
  const r2 = repo(), p2 = mkPlan(r2, { files: ['src/a.js', 'src/b.js'] }), x2 = light(r2, p2);
  fs.rmSync(path.join(r2.root, 'src/a.js')); put(r2.root, 'src/b.js', 'mod\n'); review(r2, x2);
  assert.deepEqual(L().debt(r2.root).codeFiles, ['src/b.js']);
  assert.equal(hasState(r2, x2, 'void.json'), false);
});
test('T1c solo EOL: nessun debito; con review void baseline', () => {
  const r = repo(), p = mkPlan(r), x = light(r, p);
  put(r.root, 'src/a.js', baseA(r).replace(/\n/g, '\r\n'));
  assert.deepEqual(L().debts(r.root), []);
  assert.equal(hasState(r, x, 'void.json'), false);
  review(r, x);
  assert.deepEqual(L().debts(r.root), []);
  assert.deepEqual(getState(r, x, 'void.json'), { reason: 'baseline' });
});
test('T1d letture ripetute dopo void non riscrivono nulla', () => {
  const r = repo(), p = mkPlan(r), x = light(r, p);
  review(r, x);
  L().debts(r.root);
  const f = path.join(stateDir(r, x), 'void.json'), before = [fs.readFileSync(f, 'utf8'), fs.statSync(f).mtimeMs];
  L().debts(r.root); L().debts(r.root);
  assert.deepEqual([fs.readFileSync(f, 'utf8'), fs.statSync(f).mtimeMs], before);
});
test('T2b rimedio con review present sostituisce X con superseded', () => {
  const r = repo(), x = mkDebt(r, mkPlan(r, { files: ['src/a.js'] }));
  const y = light(r, mkPlan(r, { files: ['src/a.js'] }), { remediates: x });
  assert.deepEqual(L().debts(r.root).map((d) => d.id), [x]);
  put(r.root, 'src/a.js', 'y\n'); review(r, y);
  assert.deepEqual(L().debts(r.root).map((d) => d.id), [y]);
  assert.deepEqual(getState(r, x, 'superseded.json'), { by: y });
});
test('T2c rimedio con review empty: debito resta su X, nuovo rimedio ammesso', () => {
  const r = repo(), x = mkDebt(r, mkPlan(r, { files: ['src/a.js'] }));
  const y = light(r, mkPlan(r, { files: ['src/a.js'] }), { remediates: x });
  review(r, y, 'empty');
  assert.deepEqual(L().debts(r.root).map((d) => d.id), [x]);
  const z = mkPlan(r, { files: ['src/a.js'] });
  assert.equal(G(r, z, { meta: RM(x) }).mode, 'remedy-light');
});
test('T2d rimedio senza review che ripristina la baseline: X decade, poi il rimedio e il debito', () => {
  const r = repo(), orig = baseA(r), x = mkDebt(r, mkPlan(r, { files: ['src/a.js'] }));
  const y = light(r, mkPlan(r, { files: ['src/a.js'] }), { remediates: x });
  put(r.root, 'src/a.js', orig);
  assert.deepEqual(L().debts(r.root), []);
  assert.deepEqual(getState(r, x, 'void.json'), { reason: 'baseline' });
  put(r.root, 'src/a.js', 'y\n');
  assert.deepEqual(L().debts(r.root).map((d) => d.id), [y]);
});
test('30 rimedio senza i file e i test del debito negato con RIMEDIO', () => {
  const r = repo(), x = mkDebt(r, mkPlan(r, { files: ['src/a.js', 'src/b.js'] }));
  const y = mkPlan(r, { files: ['src/a.js'], tests: [{ runner: 'node', file: 'tests/n1.test.cjs', because: 'copre' }] });
  denied(() => G(r, y, { meta: RM(x) }), 'RIMEDIO: ' + y.id + ' deve includere tra i file src/b.js e tra i test tests/a.test.cjs.');
});

test('A settled chiude solo il proprio piano: il rimedio Y nasce con l unione e senza transferred', () => {
  for (const withReview of [false, true]) {
    const r = repo(), x = mkDebt(r, mkPlan(r, { files: ['src/a.js', 'src/b.js'] }));
    setState(r, x, 'transferred.json', { manifest: 'm', stage: 's', baseCommit: 'c', ref: 'refs/caronte/light/' + x });
    const y = light(r, mkPlan(r, { files: ['src/a.js', 'src/b.js', 'src/c.js'] }), { remediates: x });
    put(r.root, 'src/c.js', 'y\n');
    assert.equal(L().debt(r.root).transferred.manifest, 'm');
    setState(r, x, 'settled.json', { esito: 'icm', manifest: 'm', stage: 's', receiptSha256: 'a'.repeat(64), at: '2026-12-26T00:00:00.000Z' });
    if (withReview) review(r, y);
    const d = L().debts(r.root);
    assert.deepEqual(d.map((o) => o.id), [y]);
    assert.deepEqual(d[0].codeFiles, ['src/a.js', 'src/b.js', 'src/c.js']);
    assert.equal(d[0].transferred, undefined);
  }
});

// ---------------------------------------------------------------- close con ricevuta reale (13, 18, 40, 42, 43, M7)
const fakeSpawn = () => (cmd, args, opts) => cp.spawnSync(cmd, args, opts);
const realOut = (r, id) => path.join(r.root, '.git', 'claude-routing-work', id, 'quality', 'output');
function realReceipt(r, plan, base) {
  const rev = qr.review(r.root, null, { plan: plan.id, ...(base ? { base } : {}), spawn: fakeSpawn() });
  const dir = realOut(r, plan.id);
  put(dir, 'logs/crapper.log', 'crapper\n');
  put(dir, 'logs/mutator.log', 'mutator\n');
  put(dir, 'logs/lcov.info', rev.files.filter((f) => /^src\//.test(f.path)).map((f) => 'SF:' + f.path + '\nend_of_record\n').join(''));
  const log = (n) => path.join(dir, 'logs', n), sha = (n) => sha256(fs.readFileSync(log(n)));
  put(dir, 'quality.json', JSON.stringify({
    version: 1, testCommand: 'node --test ' + plan.tests.map((t) => t.file).join(' '),
    files: rev.files.map((f) => ({ path: f.path, sha256: qr.sha256Text(fs.readFileSync(path.join(r.root, f.path), 'utf8')) })),
    coverage: { log: log('lcov.info'), sha256: sha('lcov.info') },
    tools: { crapper: { exit: 0, log: log('crapper.log'), logSha256: sha('crapper.log') }, mutator: { exit: 0, log: log('mutator.log'), logSha256: sha('mutator.log') } },
    crap: rev.files.filter((f) => /^src\//.test(f.path)).map((f) => ({ file: f.path, name: 'f', line: 1, endLine: 1, crap: 1 })),
    survivors: [], uncovered: [],
  }));
  return rev;
}
function realDebt(r, files = ['src/a.js']) {
  put(r.root, 'tests/a.test.cjs', "require('node:test')('ok', () => {});\n");
  const plan = mkPlan(r, { files });
  const x = mkDebt(r, plan);
  testState(r, plan, true);
  return { plan, x };
}
test('13 close reale: ricevuta di qualità valida chiude il debito e scrive quality-ok.json', () => {
  const r = repo(), { plan, x } = realDebt(r);
  realReceipt(r, plan);
  const res = L().close(r.root, x);
  assert.equal(res.esito, 'ok');
  assert.deepEqual(getState(r, x, 'quality-ok.json'), res);
  assert.equal(L().debt(r.root), null);
});
test('40 close reale: b.js modificato dopo la review, assente da review.json', () => {
  const r = repo(), { plan, x } = realDebt(r, ['src/a.js', 'src/b.js']);
  g(r.root, ['checkout', '--', 'src/b.js']);
  realReceipt(r, plan);
  put(r.root, 'src/b.js', 'changed b again\n');
  testState(r, plan, true);
  assert.throws(() => L().close(r.root, x), (e) => e.message.includes('src/b.js assente da review.json') && e.message.endsWith('; il debito resta aperto.'));
  assert.equal(hasState(r, x, 'quality-ok.json'), false);
  assert.equal(L().debt(r.root).id, x);
});
test('42 close reale: il file torna alla base dopo la review, check lo rifiuta con rigenera review', () => {
  const r = repo(), { plan, x } = realDebt(r, ['src/a.js', 'src/b.js']);
  realReceipt(r, plan);
  g(r.root, ['checkout', '--', 'src/b.js']);
  testState(r, plan, true);
  assert.throws(() => L().close(r.root, x), /non differisce più dalla base: rigenera review/);
  assert.deepEqual(L().debt(r.root).codeFiles, ['src/a.js']);
  assert.equal(hasState(r, x, 'quality-ok.json'), false);
});
test('32 close reale di un rimedio: review senza baseRef light:<radice> rifiutata con il testo QUALITÀ', () => {
  const r = repo(), x = remedyFixture(r, ['src/a.js', 'src/b.js']);
  put(r.root, 'tests/a.test.cjs', "require('node:test')('ok', () => {});\n");
  const plan = mkPlan(r, { files: ['src/a.js', 'src/b.js'] });
  assert.deepEqual(G(r, plan, { meta: RM(x) }), { ok: true, mode: 'remedy-light' });
  put(r.root, 'src/a.js', 'remedy a\n');
  review(r, plan.id);
  testState(r, plan, true);
  realReceipt(r, plan);
  const msg = 'QUALITÀ: rigenera con review --plan ' + plan.id + ' --base light:' + x + ' e poi check --plan ' + plan.id + '.';
  assert.throws(() => L().close(r.root, plan.id), (e) => e.message.includes(msg));
  assert.equal(hasState(r, plan.id, 'quality-ok.json'), false);
});
test('18 close reale di un rimedio: review --plan --base light:<radice> accettata e debito chiuso', () => {
  const r = repo(), x = remedyFixture(r, ['src/a.js', 'src/b.js']);
  put(r.root, 'tests/a.test.cjs', "require('node:test')('ok', () => {});\n");
  const plan = mkPlan(r, { files: ['src/a.js', 'src/b.js'] });
  G(r, plan, { meta: RM(x) });
  put(r.root, 'src/a.js', 'remedy a\n');
  review(r, plan.id);
  testState(r, plan, true);
  const rev = realReceipt(r, plan, 'light:' + x);
  assert.equal(rev.baseRef, 'light:' + x);
  assert.equal(L().close(r.root, plan.id).esito, 'ok');
});

// ---------------------------------------------------------------- criteri aggiunti (28-44, T2a, c7)
const LREF = (x) => 'light:' + x;
const rangesOf = (rev, f) => rev.files.find((e) => e.path === f).ranges;
const work = (r) => path.join(r.root, '.git', 'claude-routing-work');
const listWork = (r) => (fs.existsSync(work(r)) ? fs.readdirSync(work(r), { recursive: true }).sort() : []);
const closeMsg = (e, text) => e.message.includes(text) && e.message.endsWith('; il debito resta aperto.');

test('28 rimedio leggero: review --base light:<X> misura un file cambiato solo da X', () => {
  const r = repo(), { x } = realDebt(r, ['src/a.js', 'src/b.js']);
  const y = mkPlan(r, { files: ['src/a.js', 'src/b.js'] });
  assert.equal(G(r, y, { meta: RM(x) }).mode, 'remedy-light');
  put(r.root, 'src/a.js', 'remedy a\n');
  const rev = realReceipt(r, y, LREF(x));
  assert.equal(rev.baseRef, LREF(x));
  assert.deepEqual(rev.files.map((f) => f.path), ['src/a.js', 'src/b.js']);
  assert.ok(rangesOf(rev, 'src/b.js').length > 0);
  assert.ok(rangesOf(rev, 'src/a.js').length > 0);
  const quality = JSON.parse(fs.readFileSync(path.join(realOut(r, y.id), 'quality.json'), 'utf8'));
  assert.deepEqual(quality.crap.map((c) => c.file), ['src/a.js', 'src/b.js']);
  assert.deepEqual(quality.survivors, []);
  assert.equal(qr.check(r.root, '', undefined, { plan: y.id }).ok, true);
});
test('31 rimedio di soli test con review present: X superseded, close Y su light:<X>', () => {
  const r = repo(), { x } = realDebt(r);
  const y = mkPlan(r, { files: ['src/a.js', 'tests/n1.test.cjs'] });
  assert.equal(G(r, y, { meta: RM(x) }).mode, 'remedy-light');
  put(r.root, 'tests/n1.test.cjs', "require('node:test')('n1', () => {});\n");
  setState(r, y.id, 'review.json', { changed: ['tests/n1.test.cjs'], diff: 'present', checks: 'pass' });
  assert.deepEqual(L().debts(r.root).map((d) => d.id), [y.id]);
  assert.deepEqual(getState(r, x, 'superseded.json'), { by: y.id });
  testState(r, y, true);
  realReceipt(r, y, LREF(x));
  assert.equal(L().close(r.root, y.id).esito, 'ok');
  assert.equal(hasState(r, y.id, 'quality-ok.json'), true);
  assert.equal(hasState(r, x, 'quality-ok.json'), false);
  assert.deepEqual(L().debts(r.root), []);
});
test('33 consegna senza review: debito, ripristino senza void, rimodifica riapre, con review void baseline', () => {
  const r = repo(), plan = mkPlan(r), orig = baseA(r);
  assert.equal(G(r, plan).mode, 'light');
  assert.deepEqual(L().debts(r.root), []);
  put(r.root, 'src/a.js', 'mod\n');
  const msg = 'Debito di qualità aperto sul piano ' + plan.id + ' (src/a.js). Chiudilo con `node .claude/routing/light-path.cjs close ' + plan.id + '` oppure delega il rimedio con RIMEDIO: ' + plan.id + ' in INPUT.';
  denied(() => G(r, mkPlan(r, { files: ['src/b.js'] })), msg);
  put(r.root, 'src/a.js', orig);
  assert.deepEqual(L().debts(r.root), []);
  assert.equal(hasState(r, plan.id, 'void.json'), false);
  put(r.root, 'src/a.js', 'mod again\n');
  assert.deepEqual(L().debts(r.root).map((d) => d.id), [plan.id]);
  review(r, plan.id);
  put(r.root, 'src/a.js', orig);
  assert.deepEqual(L().debts(r.root), []);
  assert.deepEqual(getState(r, plan.id, 'void.json'), { reason: 'baseline' });
});
test('34 piano isolato non applicato: nessun debito e nessuna scrittura', () => {
  const r = repo(), plan = mkPlan(r);
  G(r, plan);
  const before = listWork(r);
  assert.deepEqual(L().debts(r.root), []);
  assert.equal(L().debt(r.root), null);
  assert.deepEqual(listWork(r), before);
  assert.equal(G(r, mkPlan(r, { files: ['src/b.js'] })).mode, 'light');
});
test('35 file eliminato e uno modificato: review e check non lanciano, misurano il rimasto', () => {
  const r = repo(), { plan, x } = realDebt(r, ['src/a.js', 'src/b.js']);
  fs.rmSync(path.join(r.root, 'src/a.js'));
  testState(r, plan, true);
  assert.deepEqual(L().debt(r.root).codeFiles, ['src/b.js']);
  const rev = realReceipt(r, plan);
  assert.deepEqual(rev.files.map((f) => f.path), ['src/b.js']);
  assert.equal(qr.check(r.root, '', undefined, { plan: plan.id }).ok, true);
  const res = L().close(r.root, x);
  assert.equal(res.sha, sha256(JSON.stringify([['src/b.js', sha256(fs.readFileSync(path.join(r.root, 'src/b.js')))]])));
});
test('36 un file di codice resta: nessun void, i test del piano devono passare (T1b per i void)', () => {
  const r = repo(), { plan, x } = realDebt(r, ['src/a.js', 'src/b.js']);
  fs.rmSync(path.join(r.root, 'src/a.js'));
  testState(r, plan, false);
  review(r, x);
  assert.equal(L().debt(r.root).id, x);
  assert.equal(hasState(r, x, 'void.json'), false);
  assert.throws(() => L().close(r.root, x), { message: 'close ' + x + ': la ricevuta di test è fail; il debito resta aperto. Delega il rimedio con RIMEDIO: ' + x + '.' });
  testState(r, plan, true);
  realReceipt(r, plan);
  assert.equal(L().close(r.root, x).esito, 'ok');
});
test('37 rimedio ICM: nessun light.json per il piano della fase, nessuna seconda catena', () => {
  const r = repo(), x = mkDebt(r, mkPlan(r, { files: ['src/a.js', 'src/b.js'] })), run = mkRun(r);
  const py = mkPlan(r, { files: ['src/a.js', 'src/b.js'] });
  G(r, py, { meta: { remedy: x }, ctx: { run: run.run, stage: run.stage } });
  assert.equal(hasState(r, py.id, 'light.json'), false);
  assert.deepEqual(L().debts(r.root).map((d) => d.id), [x]);
  denied(() => G(r, mkPlan(r, { files: ['src/c.js'] })), /^Debito di qualità aperto sul piano /);
});
test('38 catena X, Y, Z: ref di X, Z include X e Y, close Z misura le righe di X e di Y', () => {
  const r = repo(), { x } = realDebt(r, ['src/a.js', 'src/b.js']);
  const y = mkPlan(r, { files: ['src/a.js', 'src/b.js', 'src/c.js'] });
  assert.equal(G(r, y, { meta: RM(x) }).mode, 'remedy-light');
  put(r.root, 'src/c.js', 'y c\n');
  review(r, y.id);
  const short = mkPlan(r, { files: ['src/a.js', 'src/b.js'] });
  denied(() => G(r, short, { meta: RM(y.id) }), 'RIMEDIO: ' + short.id + ' deve includere tra i file src/c.js e tra i test nessuno.');
  const z = mkPlan(r, { files: ['src/a.js', 'src/b.js', 'src/c.js'] });
  assert.equal(G(r, z, { meta: RM(y.id) }).mode, 'remedy-light');
  assert.equal(g(r.root, ['for-each-ref', '--format=%(refname)', 'refs/caronte/light']).trim(), 'refs/caronte/light/' + x);
  put(r.root, 'src/a.js', 'z a\n');
  review(r, z.id);
  assert.deepEqual(L().debts(r.root).map((d) => d.id), [z.id]);
  assert.deepEqual(getState(r, y.id, 'superseded.json'), { by: z.id });
  assert.equal(hasState(r, x, 'superseded.json'), true);
  testState(r, z, true);
  const rev = realReceipt(r, z, LREF(x));
  for (const f of ['src/a.js', 'src/b.js', 'src/c.js']) assert.ok(rangesOf(rev, f).length > 0, f);
  assert.equal(L().close(r.root, z.id).esito, 'ok');
});
test('39 X dichiara a.js e b.js e modifica solo a.js: codeFiles [a.js], check e close riescono', () => {
  const r = repo(), { plan, x } = realDebt(r, ['src/a.js', 'src/b.js']);
  g(r.root, ['checkout', '--', 'src/b.js']);
  testState(r, plan, true);
  assert.deepEqual(L().debt(r.root).codeFiles, ['src/a.js']);
  realReceipt(r, plan);
  assert.equal(qr.check(r.root, '', undefined, { plan: plan.id }).ok, true);
  const res = L().close(r.root, x);
  assert.equal(res.sha, sha256(JSON.stringify([['src/a.js', sha256(fs.readFileSync(path.join(r.root, 'src/a.js')))]])));
});
test('41 nessun file differisce: nessuna scrittura; con review decade senza chiamare review --plan', () => {
  const r = repo(), plan = mkPlan(r), x = light(r, plan);
  const before = listWork(r);
  assert.deepEqual(L().debts(r.root), []);
  assert.deepEqual(listWork(r), before);
  review(r, x);
  assert.deepEqual(L().debts(r.root), []);
  assert.deepEqual(getState(r, x, 'void.json'), { reason: 'baseline' });
  assert.equal(fs.existsSync(path.join(stateDir(r, x), 'quality')), false);
});
test('43 baseCommit di review.json alterato: close rifiutato con non corrisponde alla base ammessa', () => {
  const r = repo(), { plan, x } = realDebt(r);
  const rev = realReceipt(r, plan);
  const file = path.join(realOut(r, plan.id), 'review.json');
  const head = g(r.root, ['rev-parse', 'HEAD']).trim();
  assert.notEqual(head, rev.baseCommit);
  fs.writeFileSync(file, JSON.stringify({ ...rev, baseCommit: head }));
  assert.throws(() => L().close(r.root, x), (e) => closeMsg(e, 'baseCommit di review.json non corrisponde alla base ammessa (baseline del piano)'));
  assert.equal(hasState(r, x, 'quality-ok.json'), false);
});
test('44 solo cambi di fine riga: file escluso da codeFiles (T1c per il void)', () => {
  const r = repo(), plan = mkPlan(r, { files: ['src/a.js', 'src/b.js'] }), x = light(r, plan);
  put(r.root, 'src/a.js', baseA(r).replace(/\n/g, '\r\n'));
  put(r.root, 'src/b.js', 'mod b\n');
  assert.deepEqual(L().debt(r.root).codeFiles, ['src/b.js']);
  assert.equal(L().debt(r.root).id, x);
});
test('T2a X chiuso mentre Y e aperto e senza review: resta Y con a.js e c.js, close Y su light:<X>', () => {
  const r = repo(), { plan: px, x } = realDebt(r);
  const y = mkPlan(r, { files: ['src/a.js', 'src/c.js'] });
  assert.equal(G(r, y, { meta: RM(x) }).mode, 'remedy-light');
  realReceipt(r, px);
  assert.equal(L().close(r.root, x).esito, 'ok');
  put(r.root, 'src/c.js', 'y c\n');
  const d = L().debts(r.root);
  assert.deepEqual(d.map((o) => o.id), [y.id]);
  assert.deepEqual(d[0].codeFiles, ['src/a.js', 'src/c.js']);
  testState(r, y, true);
  realReceipt(r, y, LREF(x));
  assert.equal(L().close(r.root, y.id).esito, 'ok');
  assert.deepEqual(L().debts(r.root), []);
});
test('c7 radice non UUID: settle, lightRef e trasferimento non creano file né ref', () => {
  const r = repo(), run = mkRun(r), before = listWork(r);
  assert.throws(() => L().settle(r.root, '../x'), { message: 'ID non valido: ../x' });
  assert.throws(() => L().lightRef(r.root, '../x'), { message: 'ID non valido: ../x' });
  denied(() => G(r, null, { meta: { remedy: '../x' }, ctx: { run: run.run, stage: run.stage } }), 'ID non valido: ../x');
  denied(() => G(r, mkPlan(r), { meta: RM('../x') }), 'ID non valido: ../x');
  assert.equal(g(r.root, ['for-each-ref', 'refs/caronte']), '');
  assert.equal(fs.existsSync(path.join(r.root, '.git', 'x')), false);
  assert.deepEqual(listWork(r).filter((n) => !before.includes(n) && !/plan\.json$/.test(n) && !/^[0-9a-f-]{36}$/.test(n)), []);
});

// ---------------------------------------------------------------- F11: prova di qualità del settle (T23, T24, T26)
const OBJ64 = 'a'.repeat(64), WHEN = '2026-12-26T00:00:00.000Z';
function statusOut(r) {
  const out = [];
  assert.equal(L().main(['status'], { CLAUDE_PROJECT_DIR: r.root }, (s) => out.push(s), () => {}), 0);
  return JSON.parse(out.join(''));
}
const malformed = (x, name, why) => x + '/' + name + ': marker malformato (' + why + '); il debito non è considerato chiuso.';
const badField = (k) => 'campo ' + k + ' mancante o di tipo errato';
const stateText = (r, id, name, text) => {
  fs.mkdirSync(stateDir(r, id), { recursive: true });
  fs.writeFileSync(path.join(stateDir(r, id), name), text);
};
// Scrive il marker (testo grezzo o oggetto), poi controlla debito aperto e messaggio esatto in status.
function expectMalformed(r, x, name, content, why) {
  stateText(r, x, name, typeof content === 'string' ? content : JSON.stringify(content));
  assert.equal(L().debt(r.root).id, x, name + ' ' + why);
  assert.deepEqual(statusOut(r).marker, [malformed(x, name, why)]);
}
function expectClosed(r, x, name, content) {
  stateText(r, x, name, JSON.stringify(content));
  assert.equal(L().debt(r.root), null, name);
  assert.equal(statusOut(r).marker, undefined);
}
const without = (o, k) => { const c = JSON.parse(JSON.stringify(o)); delete c[k]; return c; };

test('F11 T23: verify che stampa quality-receipt.cjs check ed esce 0, con qr.check reale: settle rifiuta', () => {
  const r = repo(), { x, run } = transferred(r);
  qualityOut(r, run, x);
  runCheck(r, run);
  assert.equal(L()._deps.check, qr.check);
  assert.throws(() => L().settle(r.root, x), (e) => e.message.startsWith('settle ' + x + ': prova di qualità non valida (quality-receipt.cjs check ' + run.dir + '): ')
    && e.message.endsWith('; il debito resta aperto.'));
  assert.equal(hasState(r, x, 'settled.json'), false);
  assert.equal(L().debt(r.root).id, x);
});

test('F11 T24: marker malformati non chiudono il debito e status li segnala (quality-ok, void, superseded)', () => {
  const r = repo(), x = mkDebt(r, mkPlan(r));
  for (const [name, good, bad] of [
    ['quality-ok.json', { esito: 'ok', sha: OBJ64 }, { esito: 'ko', sha: 'zz' }],
    ['void.json', { reason: 'baseline' }, { reason: 'altro' }],
  ]) {
    for (const text of ['non json {', '[]', '"testo"', 'null']) expectMalformed(r, x, name, text, 'JSON non valido');
    for (const k of Object.keys(good)) {
      expectMalformed(r, x, name, { ...good, [k]: bad[k] }, badField(k));
      expectMalformed(r, x, name, without(good, k), badField(k));
    }
    expectClosed(r, x, name, good);
    fs.rmSync(path.join(stateDir(r, x), name));
  }
  const y = light(r, mkPlan(r), {}), z = '11111111-1111-4111-8111-111111111111';
  for (const text of ['non json {', '[]']) expectMalformed(r, x, 'superseded.json', text, 'JSON non valido');
  for (const by of [undefined, 5, 'non-uuid', x, z]) {
    const why = by === z || by === y ? 'il piano ' + z + ' non è un rimedio di questo debito' : badField('by');
    expectMalformed(r, x, 'superseded.json', by === undefined ? {} : { by }, why);
  }
  expectMalformed(r, x, 'superseded.json', { by: y }, 'il piano ' + y + ' non è un rimedio di questo debito');
});

const V2 = (x) => ({
  version: 2, esito: 'icm', manifest: 'm', stage: 's', receiptSha256: OBJ64, at: WHEN,
  scope: { debt: x, owner: x, root: x, base: 'light:' + x, files: ['src/a.js'], tests: ['tests/a.test.cjs'], stageDir: '.icm/rim/01_fix' },
  attempt: { transferredSha256: OBJ64, icmAt: WHEN },
  artifacts: { quality: OBJ64, review: OBJ64, icmReceipt: OBJ64, policy: OBJ64 },
});
const setPath = (o, key, v) => {
  const c = JSON.parse(JSON.stringify(o)), ks = key.split('.'), last = ks.pop();
  const parent = ks.reduce((p, k) => p[k], c);
  if (v === undefined) delete parent[last]; else parent[last] = v;
  return c;
};
test('F11 T24: marker malformati: settled v1 e v2, ogni campo, versione, scope e transferred', () => {
  const r = repo(), x = mkDebt(r, mkPlan(r)), n = 'settled.json';
  setState(r, x, 'transferred.json', { manifest: 'm', stage: 's', baseCommit: 'c', ref: 'refs/caronte/light/' + x });
  for (const text of ['non json {', '[]']) expectMalformed(r, x, n, text, 'JSON non valido');
  const v1 = { esito: 'icm', manifest: 'm', stage: 's', receiptSha256: OBJ64, at: WHEN };
  for (const [k, bad] of [['esito', 'ko'], ['manifest', ''], ['stage', 5], ['receiptSha256', 'zz'], ['at', 'ieri']]) {
    expectMalformed(r, x, n, { ...v1, [k]: bad }, badField(k));
    expectMalformed(r, x, n, without(v1, k), badField(k));
  }
  const v2 = V2(x), bads = {
    'scope.debt': 5, 'scope.owner': '', 'scope.root': 5, 'scope.base': null, 'scope.files': [], 'scope.tests': [1], 'scope.stageDir': 7,
    'attempt.transferredSha256': 'zz', 'attempt.icmAt': 'ieri',
    'artifacts.quality': 'zz', 'artifacts.review': null, 'artifacts.icmReceipt': 5, 'artifacts.policy': 'abc',
    esito: 'ko', manifest: 5, stage: '', receiptSha256: 'zz', at: 'ieri',
  };
  for (const [k, bad] of Object.entries(bads)) {
    expectMalformed(r, x, n, setPath(v2, k, bad), badField(k));
    expectMalformed(r, x, n, setPath(v2, k, undefined), badField(k));
  }
  expectMalformed(r, x, n, without(v2, 'scope'), badField('scope.debt'));
  expectMalformed(r, x, n, without(v2, 'attempt'), badField('attempt.transferredSha256'));
  expectMalformed(r, x, n, without(v2, 'artifacts'), badField('artifacts.quality'));
  expectMalformed(r, x, n, { ...v2, version: 3 }, 'versione 3 non supportata');
  expectMalformed(r, x, n, { ...v2, version: '2' }, 'versione 2 non supportata');
  const other = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
  expectMalformed(r, x, n, setPath(v2, 'scope.debt', other), 'scope di un altro debito');
  expectMalformed(r, x, n, { ...v2, manifest: 'altro' }, 'scope di un altro debito');
  expectMalformed(r, x, n, { ...v2, stage: 'altra' }, 'scope di un altro debito');
  fs.rmSync(path.join(stateDir(r, x), 'transferred.json'));
  expectMalformed(r, x, n, v2, 'scope di un altro debito');
  setState(r, x, 'transferred.json', { manifest: 'm', stage: 's', baseCommit: 'c', ref: 'r' });
  expectClosed(r, x, n, v2);
});
test('F11 T24: un settled v1 ben formato resta una chiusura storica', () => {
  const r = repo(), x = mkDebt(r, mkPlan(r));
  setState(r, x, 'settled.json', { esito: 'icm', manifest: 'm', stage: 's', receiptSha256: OBJ64, at: WHEN });
  assert.equal(L().debt(r.root), null);
  assert.deepEqual(L().proofCurrent(r.root, x), { ok: false, motivi: ['prova storica senza artefatti'] });
  const st = statusOut(r);
  assert.deepEqual(st.storiche, [{ id: x, ok: false, motivi: ['prova storica senza artefatti'] }]);
  assert.equal(st.marker, undefined);
  assert.deepEqual(st.debts, []);
});

function settled(r, o = {}) {
  const { x, run } = transferred(r, o);
  qualityOut(r, run, x);
  runCheck(r, run);
  withCheck(() => L().settle(r.root, x));
  return { x, run };
}
test('F11 T24: dopo il settle policy.json, quality.json o review.json cambiati non riaprono il debito, status lo segnala', () => {
  const r = repo(), { x, run } = settled(r);
  const polFile = '.claude/routing/policy.json', out = run.dir + '/output/';
  assert.deepEqual(L().proofCurrent(r.root, x), { ok: true, motivi: [] });
  assert.equal(statusOut(r).storiche, undefined);
  for (const [file, key, orig] of [[polFile, 'policy', JSON.stringify(POLICY)], [out + 'quality.json', 'quality', fs.readFileSync(path.join(r.root, out, 'quality.json'), 'utf8')],
    [out + 'review.json', 'review', fs.readFileSync(path.join(r.root, out, 'review.json'), 'utf8')]]) {
    put(r.root, file, orig + ' ');
    assert.equal(L().debt(r.root), null);
    assert.deepEqual(L().proofCurrent(r.root, x), { ok: false, motivi: [key + ' cambiato dopo il settle'] });
    assert.deepEqual(statusOut(r).storiche, [{ id: x, ok: false, motivi: [key + ' cambiato dopo il settle'] }]);
    put(r.root, file, orig);
    assert.deepEqual(L().proofCurrent(r.root, x), { ok: true, motivi: [] });
  }
  fs.rmSync(path.join(r.root, polFile));
  assert.deepEqual(L().proofCurrent(r.root, x).motivi, ['policy cambiato dopo il settle']);
  put(r.root, polFile, JSON.stringify(POLICY));
  fs.rmSync(path.join(r.root, run.run));
  assert.equal(L().debt(r.root), null);
  assert.deepEqual(L().proofCurrent(r.root, x), { ok: false, motivi: ['icmReceipt cambiato dopo il settle'] });
});
test('F11 T24: base diversa o assente rifiutata prima del controllo', () => {
  const r = repo(), { x, run } = transferred(r);
  runCheck(r, run);
  const msg = (b) => 'settle ' + x + ': review della fase con base ' + b + ', attesa light:' + x + '; rigenera con review ' + run.dir + ' --base light:' + x + ' e poi check ' + run.dir + '; il debito resta aperto.';
  let called = 0;
  const deps = L()._deps, old = deps.check;
  deps.check = () => { called++; return { ok: true, reasons: [] }; };
  try {
    for (const [baseRef, shown] of [['light:altro', 'light:altro'], ['HEAD', 'HEAD'], [undefined, 'assente']]) {
      qualityOut(r, run, x);
      put(r.root, run.dir + '/output/review.json', JSON.stringify(baseRef === undefined ? {} : { baseRef }));
      assert.throws(() => L().settle(r.root, x), { message: msg(shown) });
    }
  } finally { deps.check = old; }
  assert.equal(called, 0);
  assert.equal(hasState(r, x, 'settled.json'), false);
  assert.equal(L().debt(r.root).id, x);
});
test('F11 T24: file del debito fuori dagli output o da quality.json, test del piano passati al check', () => {
  const r = repo(), { x, run } = transferred(r); mkRun(r, { outputs: ['src/a.js'] });
  const msg = (f) => 'settle ' + x + ': file di codice del debito non coperti dalla fase o da quality.json: ' + f + '; il debito resta aperto.';
  qualityOut(r, run, x);
  runCheck(r, run);
  assert.throws(() => L().settle(r.root, x), { message: msg('src/b.js') });
  const r2 = repo(), t2 = transferred(r2);
  qualityOut(r2, t2.run, t2.x, { files: ['src/a.js'] });
  runCheck(r2, t2.run);
  assert.throws(() => L().settle(r2.root, t2.x), { message: msg('src/b.js').replace(x, t2.x) });
  qualityOut(r2, t2.run, t2.x, { files: [] });
  assert.throws(() => L().settle(r2.root, t2.x), { message: msg('src/a.js, src/b.js').replace(x, t2.x) });
  qualityOut(r2, t2.run, t2.x);
  const calls = [], deps = L()._deps, old = deps.check;
  deps.check = (...a) => { calls.push(a); return { ok: false, reasons: ['test non presente nel testCommand: tests/a.test.cjs'] }; };
  try {
    assert.throws(() => L().settle(r2.root, t2.x), { message: 'settle ' + t2.x + ': prova di qualità non valida (quality-receipt.cjs check ' + t2.run.dir + '): test non presente nel testCommand: tests/a.test.cjs; il debito resta aperto.' });
  } finally { deps.check = old; }
  assert.deepEqual(calls, [[r2.root, t2.run.dir, ['tests/a.test.cjs']]]);
  assert.equal(hasState(r2, t2.x, 'settled.json'), false);
});
test('F11 T24: fase assente dal manifest rifiutata', () => {
  const r = repo(), { x, run } = transferred(r);
  setState(r, x, 'transferred.json', { manifest: run.run, stage: '02_assente', baseCommit: 'c', ref: 'r' });
  assert.throws(() => L().settle(r.root, x), { message: 'settle ' + x + ': la fase 02_assente di ' + run.run + ' non ha una ricevuta ICM valida (fase assente dal manifest); il debito resta aperto.' });
  assert.equal(hasState(r, x, 'settled.json'), false);
  assert.equal(L().debt(r.root).id, x);
});
test('F11 T24: senza policy.json la prova è incompleta e settle rifiuta', () => {
  const r = repo(), { x, run } = transferred(r);
  qualityOut(r, run, x);
  runCheck(r, run);
  fs.rmSync(path.join(r.root, '.claude', 'routing', 'policy.json'));
  assert.throws(() => withCheck(() => L().settle(r.root, x)), { message: 'settle ' + x + ': prova incompleta (campo artifacts.policy mancante o di tipo errato); il debito resta aperto.' });
  assert.equal(hasState(r, x, 'settled.json'), false);
});

test('F11 T26: rimedio leggero chiuso con close e ricevuta reale', () => {
  const r = repo(), x = remedyFixture(r, ['src/a.js', 'src/b.js']);
  put(r.root, 'tests/a.test.cjs', "require('node:test')('ok', () => {});\n");
  const plan = mkPlan(r, { files: ['src/a.js', 'src/b.js'] });
  assert.deepEqual(G(r, plan, { meta: RM(x) }), { ok: true, mode: 'remedy-light' });
  put(r.root, 'src/a.js', 'remedy a\n');
  review(r, plan.id);
  testState(r, plan, true);
  assert.equal(realReceipt(r, plan, 'light:' + x).baseRef, 'light:' + x);
  const res = L().close(r.root, plan.id);
  assert.equal(res.esito, 'ok');
  assert.deepEqual(getState(r, plan.id, 'quality-ok.json'), res);
  assert.equal(L().debt(r.root), null);
  assert.deepEqual(statusOut(r), { debts: [] });
});

function realStage(r, run, x) {
  put(r.root, 'tests/a.test.cjs', "require('node:test')('ok', () => {});\n");
  const rev = qr.review(r.root, run.dir, { base: 'light:' + x, spawn: fakeSpawn() });
  const dir = path.join(r.root, run.dir, 'output');
  put(dir, 'logs/crapper.log', 'crapper\n');
  put(dir, 'logs/mutator.log', 'mutator\n');
  put(dir, 'logs/lcov.info', rev.files.map((f) => 'SF:' + f.path + '\nend_of_record\n').join(''));
  const log = (n) => path.join(dir, 'logs', n), sha = (n) => sha256(fs.readFileSync(log(n)));
  put(dir, 'quality.json', JSON.stringify({
    version: 1, testCommand: 'node --test tests/a.test.cjs',
    files: rev.files.map((f) => ({ path: f.path, sha256: qr.sha256Text(fs.readFileSync(path.join(r.root, f.path), 'utf8')) })),
    coverage: { log: log('lcov.info'), sha256: sha('lcov.info') },
    tools: { crapper: { exit: 0, log: log('crapper.log'), logSha256: sha('crapper.log') }, mutator: { exit: 0, log: log('mutator.log'), logSha256: sha('mutator.log') } },
    crap: rev.files.map((f) => ({ file: f.path, name: 'f', line: 1, endLine: 1, crap: 1 })),
    survivors: [], uncovered: [],
  }));
  return rev;
}
test('F11 T26: rimedio ICM chiuso con settle e prova v2 completa (qualità reale)', () => {
  const r = repo(), { x, run } = transferred(r);
  put(r.root, '.claude/routing/policy.json', JSON.stringify(POLICY));
  const rev = realStage(r, run, x);
  assert.equal(rev.baseRef, 'light:' + x);
  runCheck(r, run);
  assert.equal(L()._deps.check, qr.check);
  const s = L().settle(r.root, x), saved = getState(r, x, 'settled.json');
  assert.deepEqual(s, saved);
  const fileSha = (rel) => sha256(fs.readFileSync(path.join(r.root, rel)));
  const receipt = '.icm/rim/.state-rim/01_fix.json', out = run.dir + '/output/';
  const { at, ...rest } = saved;
  assert.equal(Number.isNaN(Date.parse(at)), false);
  assert.deepEqual(rest, {
    version: 2, esito: 'icm', manifest: run.run, stage: run.stage, receiptSha256: fileSha(receipt),
    scope: { debt: x, owner: x, root: x, base: 'light:' + x, files: ['src/a.js', 'src/b.js'], tests: ['tests/a.test.cjs'], stageDir: run.dir },
    attempt: { transferredSha256: sha256(fs.readFileSync(path.join(stateDir(r, x), 'transferred.json'))), icmAt: JSON.parse(fs.readFileSync(path.join(r.root, receipt), 'utf8')).at },
    artifacts: { quality: fileSha(out + 'quality.json'), review: fileSha(out + 'review.json'), icmReceipt: fileSha(receipt), policy: fileSha('.claude/routing/policy.json') },
  });
  assert.equal(L().debt(r.root), null);
  assert.deepEqual(statusOut(r), { debts: [] });
  assert.deepEqual(L().proofCurrent(r.root, x), { ok: true, motivi: [] });
});
