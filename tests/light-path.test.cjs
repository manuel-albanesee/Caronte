'use strict';
// Test della fase 02 (percorso leggero): scritti prima del modulo .claude/routing/light-path.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const crypto = require('node:crypto');
const {
  L, ROOT, MOD, delivery, icm, qr, tmp, g, put, repo, LP, LT, POLICY, REASON, OBJ, NODE_TEST, mkPlan, G, denied, stateDir, setState, getState, hasState, isCode, mkDebt, treeOf, testState, mkRun, NOT_OPEN, sha256, light, review, fakeSpawn, realOut, realReceipt, realDebt, remedyFixture, RM,
} = require('./helpers/light-lab.cjs');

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

// ---------------------------------------------------------------- c2 (22-25)
const READY = (plan, dir) => L().qualityReady(plan, LP, dir);
const LPX = { ...LP, qualityRunners: ['node', 'vitest', 'jest'], qualityExt: ['.js', '.cjs', '.mjs', '.jsx', '.ts', '.tsx', '.mts', '.cts'] };
const POLICYX = { ...POLICY, lightPath: LPX };
const READYX = (plan, dir) => L().qualityReady(plan, LPX, dir);
const VITEST = { runner: 'vitest', file: 'tests/n1.test.cjs', because: 'copre' };
test('22 qualityReady: .js con vitest e piano misto negati senza qualityRunners', () => {
  const r = repo(), vitest = { runner: 'vitest', file: 'tests/n1.test.cjs', because: 'copre' };
  assert.deepEqual(READY(mkPlan(r, { tests: [vitest] }), r.tools), { ok: false, motivi: ['test tests/n1.test.cjs con runner vitest'] });
  assert.deepEqual(READY(mkPlan(r, { tests: [NODE_TEST, vitest] }), r.tools), { ok: false, motivi: ['test tests/n1.test.cjs con runner vitest'] });
  denied(() => G(r, mkPlan(r, { tests: [NODE_TEST, vitest] })), /^Lavoro non leggero: crapper e mutator non si possono eseguire sul piano .* \(test tests\/n1\.test\.cjs con runner vitest\)\. La ricevuta di qualità oggi richiede test node e codice \.js, \.cjs, \.mjs\. Senza ricevuta il debito non si chiuderebbe\. Usa una catena ICM: la fase di codice si chiude solo con una ricevuta di qualità valida\.$/);
});
test('23 qualityReady: .cs e .rb negati, .ts ammesso, pytest su .py ammesso, mvn negato, senza qualityRunners solo node', () => {
  const r = repo();
  for (const ext of ['.cs', '.rb']) {
    const plan = mkPlan(r, { files: ['src/x' + ext] });
    assert.deepEqual(READYX(plan, r.tools), { ok: false, motivi: ['src/x' + ext + ': estensione ' + ext + ' senza ricevuta di qualità'] });
    denied(() => G(r, plan, { policy: POLICYX }), new RegExp('\\(src/x\\' + ext + ': estensione \\' + ext + ' senza ricevuta di qualità\\)'));
  }
  const ts = mkPlan(r, { files: ['src/x.ts'], tests: [VITEST] });
  assert.deepEqual(READYX(ts, r.tools), { ok: true, motivi: [] });
  assert.deepEqual(READY(ts, r.tools), { ok: false, motivi: ['test tests/n1.test.cjs con runner vitest', 'src/x.ts: estensione .ts senza ricevuta di qualità'] });
  const py = { runner: 'pytest', file: 'tests/test_a.py', because: 'copre' };
  const mvn = { runner: 'mvn', file: 'tests/test_a.py', because: 'copre' };
  const lpy = { ...LPX, qualityRunners: [...LPX.qualityRunners, 'pytest'], qualityExt: [...LPX.qualityExt, '.py'] };
  assert.deepEqual(L().qualityReady({ files: ['src/a.py'], tests: [py] }, lpy, r.tools), { ok: true, motivi: [] });
  assert.deepEqual(L().qualityReady({ files: ['src/a.py'], tests: [mvn] }, lpy, r.tools), { ok: false, motivi: ['test tests/test_a.py con runner mvn'] });
});
test('22 qualityReady: vitest ammesso, piano misto negato, .tsx con node negato', () => {
  const r = repo();
  assert.deepEqual(READYX(mkPlan(r, { tests: [VITEST] }), r.tools), { ok: true, motivi: [] });
  const mixed = mkPlan(r, { tests: [NODE_TEST, VITEST] });
  assert.deepEqual(READYX(mixed, r.tools), { ok: false, motivi: ['runner diversi nello stesso piano: node, vitest'] });
  denied(() => G(r, mixed, { policy: POLICYX }), /\(runner diversi nello stesso piano: node, vitest\)\. La ricevuta di qualità oggi richiede test node, vitest, jest e codice \.js,/);
  const tsx = { files: ['src/x.tsx'], tests: [{ runner: 'node', file: 'tests/x.test.tsx', because: 'copre' }] };
  assert.deepEqual(READYX(tsx, r.tools).motivi, ['node --test non esegue .tsx: usa vitest o jest']);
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
  assert.deepEqual(Object.keys(L()).sort(), ['_deps', 'classify', 'close', 'debt', 'debts', 'evaluate', 'gate', 'lightRef', 'main', 'proofCurrent', 'qualityReady', 'settle', 'void']);
});

// ---------------------------------------------------------------- pass 1 aggiunte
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


// ---------------------------------------------------------------- close con ricevuta reale (13, 18, 40, 42, 43, M7)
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

// ---------------------------------------------------------------- vitest: rimedio e chiusura
test('22 rimedio di un debito con test vitest deve includerli', () => {
  const r = repo(), x = mkDebt(r, mkPlan(r, { files: ['src/a.js'], tests: [VITEST] }));
  const y = mkPlan(r, { files: ['src/a.js'] });
  denied(() => G(r, y, { meta: RM(x), policy: POLICYX }), 'RIMEDIO: ' + y.id + ' deve includere tra i file nessuno e tra i test tests/n1.test.cjs.');
});
test('22 settle di un debito con piano vitest controlla quei test', () => {
  const r = repo(), x = mkDebt(r, mkPlan(r, { files: ['src/a.js', 'src/b.js'], tests: [VITEST] })), run = mkRun(r);
  G(r, null, { meta: { remedy: x }, ctx: { run: run.run, stage: run.stage } });
  put(r.root, run.dir + '/output/quality.json', JSON.stringify({ files: [{ path: 'src/a.js' }, { path: 'src/b.js' }] }));
  put(r.root, run.dir + '/output/review.json', JSON.stringify({ baseRef: 'light:' + x }));
  put(r.root, '.claude/routing/policy.json', JSON.stringify(POLICY));
  icm.check(icm.loadRun(r.root, run.run), run.stage);
  const calls = [], deps = L()._deps, old = deps.check;
  deps.check = (...a) => { calls.push(a); return { ok: true, reasons: [] }; };
  try { L().settle(r.root, x); } finally { deps.check = old; }
  assert.deepEqual(calls, [[r.root, run.dir, ['tests/n1.test.cjs']]]);
});

// ---------------------------------------------------------------- settle: testo esatto degli errori
function settleReady(r) {
  const x = mkDebt(r, mkPlan(r, { files: ['src/a.js', 'src/b.js'] })), run = mkRun(r);
  G(r, null, { meta: { remedy: x }, ctx: { run: run.run, stage: run.stage } });
  put(r.root, run.dir + '/output/quality.json', JSON.stringify({ files: [{ path: 'src/a.js' }, { path: 'src/b.js' }] }));
  put(r.root, run.dir + '/output/review.json', JSON.stringify({ baseRef: 'light:' + x }));
  put(r.root, '.claude/routing/policy.json', JSON.stringify(POLICY));
  icm.check(icm.loadRun(r.root, run.run), run.stage);
  return { x, run };
}
function settleWith(r, x, fake) {
  const deps = L()._deps, old = deps.check;
  deps.check = fake;
  try { return L().settle(r.root, x); } finally { deps.check = old; }
}
test('c8 settle senza trasferimento: messaggio esatto e nessun settled.json', () => {
  const r = repo(), x = mkDebt(r, mkPlan(r, { files: ['src/a.js'] }));
  assert.throws(() => L().settle(r.root, x), { message: 'settle ' + x + ': nessun debito trasferito.' });
  assert.equal(hasState(r, x, 'settled.json'), false);
});
test('c8 settle con prova di qualità non valida: motivi uniti con punto e virgola', () => {
  const r = repo(), { x, run } = settleReady(r);
  assert.throws(
    () => settleWith(r, x, () => ({ ok: false, reasons: ['uno', 'due'] })),
    { message: 'settle ' + x + ': prova di qualità non valida (quality-receipt.cjs check ' + run.dir + '): uno; due; il debito resta aperto.' },
  );
  assert.equal(hasState(r, x, 'settled.json'), false);
});
test('c8 settle con prova incompleta: motivo esatto tra parentesi', () => {
  const r = repo(), { x } = settleReady(r);
  const policy = path.join(r.root, '.claude/routing/policy.json');
  assert.throws(
    () => settleWith(r, x, () => { fs.rmSync(policy); return { ok: true, reasons: [] }; }),
    { message: 'settle ' + x + ': prova incompleta (campo artifacts.policy mancante o di tipo errato); il debito resta aperto.' },
  );
  assert.equal(hasState(r, x, 'settled.json'), false);
});
