'use strict';
// Test del settle (19) e della prova di qualità F11 (T23, T24, T26) del percorso leggero.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const crypto = require('node:crypto');
const {
  L, ROOT, MOD, delivery, icm, qr, tmp, g, put, repo, LP, LT, POLICY, REASON, OBJ, NODE_TEST, mkPlan, G, denied, stateDir, setState, getState, hasState, isCode, mkDebt, treeOf, testState, mkRun, NOT_OPEN, sha256, light, review, fakeSpawn, realOut, realReceipt, realDebt, remedyFixture, RM,
} = require('./helpers/light-lab.cjs');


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
  const st = statusOut(r);
  assert.equal(st.debts[0].id, x, name + ' ' + why);
  assert.deepEqual(st.marker, [malformed(x, name, why)]);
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
test('F11 T24: senza rules di fase il cambio di policy.json invalida già la ricevuta ICM', () => {
  const r = repo(), { x, run } = transferred(r, { rules: null });
  runCheck(r, run);
  const loaded = icm.loadRun(r.root, run.run);
  assert.equal(icm.valid(loaded, run.stage).ok, true);
  qualityOut(r, run, x);
  assert.deepEqual(icm.valid(loaded, run.stage), { ok: false, reason: 'input, contratto, configurazione o output modificati' });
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

// ---------------------------------------------------------------- classify (15)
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

test('F11 T24: proofCurrent senza settled o malformato non è mai attuale', () => {
  const r = repo(), x = mkDebt(r, mkPlan(r, { files: ['src/a.js', 'src/b.js'] }));
  const expected = { ok: false, motivi: ['settled.json assente o malformato'] };
  assert.deepEqual(L().proofCurrent(r.root, x), expected);
  setState(r, x, 'settled.json', { esito: 'ko' });
  assert.deepEqual(L().proofCurrent(r.root, x), expected);
});
test('F11 T26: remedyOpen, un rimedio chiuso, già rivisto o di un altro debito non blocca un nuovo rimedio', () => {
  const plan = (r) => mkPlan(r, { files: ['src/a.js', 'src/b.js'] });
  {
    const r = repo(), x = remedyFixture(r), first = crypto.randomUUID();
    setState(r, first, 'light.json', { id: first, remediates: x, codeFiles: ['src/a.js'] });
    denied(() => G(r, plan(r), { meta: RM(x) }), 'Esiste già un rimedio aperto (' + first + ').');
  }
  {
    const r = repo(), x = remedyFixture(r), first = crypto.randomUUID();
    setState(r, first, 'light.json', { id: first, remediates: x, codeFiles: ['src/a.js'] });
    setState(r, first, 'quality-ok.json', { esito: 'ok', sha: sha256('x') });
    assert.equal(G(r, plan(r), { meta: RM(x) }).mode, 'remedy-light');
  }
  {
    const r = repo(), x = remedyFixture(r), first = crypto.randomUUID();
    setState(r, first, 'light.json', { id: first, remediates: x, codeFiles: ['src/a.js'] });
    review(r, first, 'none');
    assert.equal(G(r, plan(r), { meta: RM(x) }).mode, 'remedy-light');
  }
  {
    const r = repo(), x = remedyFixture(r), first = crypto.randomUUID();
    setState(r, first, 'light.json', { id: first, remediates: crypto.randomUUID(), codeFiles: ['src/a.js'] });
    assert.equal(G(r, plan(r), { meta: RM(x) }).mode, 'remedy-light');
  }
});
test('F11 T26: un debito con trasferimento già chiuso non ha più un proprietario del trasferimento', () => {
  const r = repo(), x = mkDebt(r, mkPlan(r, { files: ['src/a.js', 'src/b.js'] }));
  setState(r, x, 'transferred.json', { manifest: 'm', stage: 's', baseCommit: 'c', ref: 'refs/caronte/light/' + x });
  setState(r, x, 'settled.json', { esito: 'icm', manifest: 'm', stage: 's', receiptSha256: 'a'.repeat(64), at: '2026-12-26T00:00:00.000Z' });
  const y = light(r, mkPlan(r, { files: ['src/a.js', 'src/b.js', 'src/c.js'] }), { remediates: x });
  put(r.root, 'src/c.js', 'y\n');
  const d = L().debt(r.root);
  assert.equal(d.id, y);
  assert.equal(d.transferred, undefined);
});
test('voidDebt: ritorna true solo la prima volta', () => {
  const r = repo(), x = mkDebt(r, mkPlan(r, { files: ['src/a.js', 'src/b.js'] }));
  assert.equal(L().void(r.root, x), false);
  g(r.root, ['checkout', '--', 'src/a.js', 'src/b.js']);
  assert.equal(L().void(r.root, x), true);
  assert.equal(L().void(r.root, x), false);
});
