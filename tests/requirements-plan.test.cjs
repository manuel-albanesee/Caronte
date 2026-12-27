'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { SRC, gitRepo, tempDir, put } = require('./helpers/formal-lab.cjs');

const RQ = require(path.join(SRC, '.claude', 'routing', 'requirements.cjs'));
const delivery = require(path.join(SRC, '.claude', 'routing', 'delivery.cjs'));
const state = require(path.join(SRC, '.claude', 'routing', 'state.cjs'));
const telemetry = require(path.join(SRC, '.claude', 'routing', 'telemetry.cjs'));

const FILE = 'docs/requisiti/x.md';
const T1 = 'Il piano cita il requisito.';
const T2 = 'Il testo e\' cambiato.';
const PROVEN = 'proven-pending-coordinator-review';
const META = { id: 'req-20261227-piano', type: 'Requirement', description: 'Piano', status: 'attivo', revision: '1',
  validFrom: '2026-12-27', validTo: '', supersedes: '', sourceRef: 'docs/decisioni/x.md' };

function doc({ meta = {}, crit = [`- AC-01: ${T1}`], acc = [], eol = '\n' } = {}) {
  const head = Object.entries({ ...META, ...meta }).map(([k, v]) => `${k}: ${v}`.trimEnd());
  const lines = ['---', ...head, '---', '# Piano', '', '## Criteri', '', ...crit, '', '## Accettazioni', '', ...acc, ''];
  return lines.join(eol);
}

const linked = (id = 'AC-01') => ({ id, description: 'criterio ' + id, tests: ['tests/v.test.cjs#somma'], expect: 'green' });
const untestable = id => ({ id, description: 'criterio ' + id, untestable: 'visuale' });
const TESTS = [{ runner: 'node', because: 'prova', file: 'tests/v.test.cjs', selector: 'somma' }];

function setup(t, { text = doc(), criteria = [linked()], requirement = FILE, extra = {} } = {}) {
  const root = gitRepo(t, { 'a.txt': 'a' });
  put(root, FILE, text);
  const spec = { profile: 'implementazione-haiku', files: ['src/v.cjs'], tests: TESTS, criteria, ...(requirement ? { requirement } : {}), ...extra };
  const plan = delivery.plan(root, spec);
  const dir = path.join(root, '.git', 'claude-routing-work', plan.id);
  return { root, id: plan.id, dir, plan };
}
function review(p, data) {
  fs.writeFileSync(path.join(p.dir, 'review.json'), JSON.stringify(data));
}
const met = id => ({ id, outcome: 'soddisfatto', status: 'soddisfatto', evidence: 'ok' });
const proven = (...ids) => ({ acceptance: PROVEN, criteria: ids.map(met) });
const planOf = p => JSON.parse(fs.readFileSync(path.join(p.dir, 'plan.json'), 'utf8'));
function run(root, argv, today = '2026-12-28') {
  const out = [], err = [];
  const code = RQ.main(argv, { cwd: root, today, out: l => out.push(l), err: l => err.push(l) });
  return { code, out, err };
}

test('percorso intero: piano, review provata, accept, righe incollate, status 0', t => {
  const p = setup(t);
  const ref = planOf(p).requirementRef;
  assert.deepEqual(ref, { file: FILE, id: META.id, revision: 1, digests: { 'AC-01': RQ.criterionDigest('AC-01', T1) } });
  review(p, proven('AC-01'));
  const lines = RQ.acceptanceLines(p.root, p.id, '2026-12-28');
  assert.deepEqual(lines, [`- AC-01 r1 ${ref.digests['AC-01']} 2026-12-28 review=${p.id.slice(0, 8)}`]);
  const before = fs.readFileSync(path.join(p.dir, 'review.json'), 'utf8');
  const res = run(p.root, ['accept', p.id]);
  assert.deepEqual([res.code, res.out, res.err], [0, lines, []]);
  assert.equal(fs.readFileSync(path.join(p.dir, 'review.json'), 'utf8'), before);
  put(p.root, FILE, doc({ acc: lines }));
  const status = run(p.root, ['status', FILE]);
  assert.equal(status.code, 0);
  assert.deepEqual(status.out, ['AC-01 accettato (r1)']);
});

test("testo cambiato con revision 2: accept rifiuta e lo stato e' da rivalutare", t => {
  const p = setup(t);
  review(p, proven('AC-01'));
  const [line] = RQ.acceptanceLines(p.root, p.id, '2026-12-28');
  put(p.root, FILE, doc({ meta: { revision: '2' }, crit: [`- AC-01: ${T2}`], acc: [line] }));
  const status = run(p.root, ['status', FILE]);
  assert.equal(status.code, 1);
  assert.match(status.out[0], /AC-01 da rivalutare/);
  const res = run(p.root, ['accept', p.id]);
  assert.deepEqual([res.code, res.out, res.err], [1, [], ['Errore: Requisito cambiato dopo il piano: AC-01; prepara un nuovo piano.']]);
});

test('testo cambiato senza revision: errore e piano rifiutato', t => {
  const p = setup(t);
  review(p, proven('AC-01'));
  const [line] = RQ.acceptanceLines(p.root, p.id, '2026-12-28');
  put(p.root, FILE, doc({ crit: [`- AC-01: ${T2}`], acc: [line] }));
  assert.equal(run(p.root, ['status', FILE]).code, 1);
  const spec = { profile: 'implementazione-haiku', files: ['src/v.cjs'], tests: TESTS, criteria: [linked()], requirement: FILE };
  assert.throws(() => delivery.plan(p.root, spec), err => err.message === 'AC-01 cambiato senza aumentare revision (accettato a r1, file a r1).');
});

test('stesso digest con \\r\\n e \\n', t => {
  const p = setup(t, { text: doc({ eol: '\r\n' }) });
  review(p, proven('AC-01'));
  assert.equal(RQ.acceptanceLines(p.root, p.id, 'D').length, 1);
  put(p.root, FILE, doc({ eol: '\n' }));
  assert.equal(RQ.acceptanceLines(p.root, p.id, 'D').length, 1);
  put(p.root, FILE, doc({ eol: '\r\n', crit: [`- AC-01:   ${T1}  `] }));
  assert.equal(RQ.acceptanceLines(p.root, p.id, 'D').length, 1);
});

test('criterio untestable senza accettazione, nell\'ordine del piano', t => {
  const crit = [`- AC-01: ${T1}`, `- AC-02: ${T2}`, '- AC-03: Terzo.'];
  const p = setup(t, { text: doc({ crit }), criteria: [linked('AC-03'), untestable('AC-02'), linked('AC-01')] });
  review(p, { acceptance: 'worker-reported-met-pending-coordinator-review', criteria: [met('AC-01'), met('AC-02'), met('AC-03')] });
  const lines = RQ.acceptanceLines(p.root, p.id, 'D');
  assert.deepEqual(lines.map(l => l.split(' ')[1]), ['AC-03', 'AC-01']);
  assert.ok(lines.every(l => !l.includes('AC-02')));
});

test('solo i criteri soddisfatti ricevono la riga', t => {
  const p = setup(t, { text: doc({ crit: [`- AC-01: ${T1}`, `- AC-02: ${T2}`] }), criteria: [linked('AC-01'), linked('AC-02')] });
  review(p, { acceptance: 'blocked', criteria: [met('AC-01'), { ...met('AC-02'), outcome: 'non verificato' }] });
  assert.throws(() => RQ.acceptanceLines(p.root, p.id, 'D'), /^Error: La review non è provata: nessuna accettazione\.$/);
  review(p, { acceptance: PROVEN, criteria: [met('AC-01'), { ...met('AC-02'), outcome: 'non verificato' }] });
  assert.deepEqual(RQ.acceptanceLines(p.root, p.id, 'D').map(l => l.split(' ')[1]), ['AC-01']);
});

test('accept rifiuta nell\'ordine: ID, requisito, review, cambiamento', t => {
  assert.throws(() => RQ.acceptanceLines(tempDir(t), 'x', 'D'), /REVIEW_ID|git|Git|repository/i);
  const plain = setup(t, { requirement: null });
  assert.throws(() => RQ.acceptanceLines(plain.root, plain.id, 'D'), /^Error: Il piano non cita un requisito\.$/);
  const p = setup(t);
  const NOT_PROVEN = /^Error: La review non è provata: nessuna accettazione\.$/;
  assert.throws(() => RQ.acceptanceLines(p.root, p.id, 'D'), NOT_PROVEN);
  review(p, { acceptance: PROVEN, criteria: [] });
  assert.throws(() => RQ.acceptanceLines(p.root, p.id, 'D'), NOT_PROVEN);
  review(p, proven('AC-01'));
  const changed = /^Error: Requisito cambiato dopo il piano: AC-01; prepara un nuovo piano\.$/;
  put(p.root, FILE, doc({ crit: [`- AC-01 (ritirato): ${T1}`] }));
  assert.throws(() => RQ.acceptanceLines(p.root, p.id, 'D'), changed);
  put(p.root, FILE, doc({ crit: ['- AC-02: Altro.'] }));
  assert.throws(() => RQ.acceptanceLines(p.root, p.id, 'D'), changed);
  fs.rmSync(path.join(p.root, FILE));
  assert.throws(() => RQ.acceptanceLines(p.root, p.id, 'D'), changed);
});

test('planRequirement: nessun requirement non cambia il piano e requirementRef esterno si scarta', t => {
  assert.equal(RQ.planRequirement(tempDir(t), {}), undefined);
  const plain = setup(t, { requirement: null });
  assert.equal('requirementRef' in planOf(plain), false);
  const forged = setup(t, { requirement: null, extra: { requirementRef: { file: FILE, digests: {} } } });
  assert.equal('requirementRef' in planOf(forged), false);
  const mixed = setup(t, { extra: { requirementRef: { file: 'altro.md', digests: {} } } });
  assert.equal(planOf(mixed).requirementRef.file, FILE);
});

const PATHS = ['x.md', 'docs/requisiti/x.txt', 'docs/requisiti/sub/x.md', 'docs/requisiti/README.md', 'docs/requisiti/../x.md',
  'docs\\requisiti\\x.md', '/docs/requisiti/x.md', 'docs/requisiti/', 7, null, 'docs/requisiti/..md'];
for (const bad of PATHS) {
  test('planRequirement rifiuta il percorso ' + JSON.stringify(bad), t => {
    assert.throws(() => RQ.planRequirement(tempDir(t), { requirement: bad, criteria: [{ id: 'AC-01' }] }),
      err => err.message === 'requirement deve essere un file .md di docs/requisiti.');
  });
}

test('planRequirement: file mancante, errori, superato, criteri e ritirati', t => {
  const root = tempDir(t);
  const call = criteria => RQ.planRequirement(root, { requirement: FILE, criteria });
  const msg = text => err => err.message === text;
  assert.throws(() => call([{ id: 'AC-01' }]), msg(`Requisito non trovato: ${FILE}.`));
  put(root, FILE, doc({ meta: { type: 'Altro', status: 'strano' } }));
  assert.throws(() => call([{ id: 'AC-01' }]), msg(`type diverso da Requirement in ${FILE}.`));
  put(root, FILE, doc({ meta: { status: 'superato' } }));
  assert.throws(() => call([{ id: 'AC-01' }]), msg(`Requisito superato: ${FILE}.`));
  put(root, FILE, doc({ crit: [`- AC-01: ${T1}`, `- AC-02 (ritirato): ${T2}`] }));
  assert.throws(() => call(undefined), msg('Un piano con requirement deve citare almeno un criterio.'));
  assert.throws(() => call([]), msg('Un piano con requirement deve citare almeno un criterio.'));
  assert.throws(() => call([{ id: 'AC-09' }]), msg(`Criterio AC-09 assente o ritirato nel requisito ${FILE}.`));
  assert.throws(() => call([{ id: 'AC-01' }, { id: 'AC-02' }]), msg(`Criterio AC-02 assente o ritirato nel requisito ${FILE}.`));
  assert.deepEqual(call([{ id: 'AC-01' }]).digests, { 'AC-01': RQ.criterionDigest('AC-01', T1) });
});

test('main accept: senza ID codice 2, data locale predefinita e funzione iniettabile', t => {
  const none = run(tempDir(t), ['accept']);
  assert.deepEqual([none.code, none.out], [2, []]);
  assert.match(none.err[0], /accept <REVIEW_ID>/);
  const p = setup(t);
  review(p, proven('AC-01'));
  const dated = run(p.root, ['accept', p.id], () => '2027-01-02');
  assert.match(dated.out[0], / 2027-01-02 review=/);
  const localDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const before = localDay(new Date());
  const out = [], err = [];
  const code = RQ.main(['accept', p.id], { cwd: p.root, out: l => out.push(l), err: l => err.push(l) });
  const after = localDay(new Date());
  assert.deepEqual([code, err], [0, []]);
  const m = /^- AC-01 r1 [0-9a-f]{12} (\d{4}-\d{2}-\d{2}) review=[0-9a-f]{8}$/.exec(out[0]);
  assert.ok(m, out[0]);
  assert.ok(m[1] === before || m[1] === after, `${m[1]} non e' ${before}`);
  const unknown = run(p.root, ['accept', 'sconosciuto']);
  assert.equal(unknown.code, 1);
  assert.match(unknown.err[0], /^Errore: /);
});

test('loadReview: null senza review, contenuto con review, ID non valido', t => {
  const p = setup(t);
  assert.equal(delivery.loadReview(p.root, p.id), null);
  review(p, proven('AC-01'));
  assert.equal(delivery.loadReview(p.root, p.id).acceptance, PROVEN);
  assert.throws(() => delivery.loadReview(p.root, 'x'), /REVIEW_ID non valido/);
});

test('percorso vero: piano red-green, codice, check, review, accept, righe incollate, status 0', t => {
  const SUITE = "const test = require('node:test');\nconst assert = require('node:assert/strict');\nconst m = require('../src/v.cjs');\ntest('somma', () => { assert.equal(m.v(), 2); });\n";
  const root = gitRepo(t, { 'a.txt': 'a', [FILE]: doc(), '.claude/settings.local.json': JSON.stringify({ env: { CARONTE_ISOLATION_ALLOW_FAKE: '1' } }) });
  telemetry.initialize(root);
  const spec = { profile: 'implementazione-haiku', files: ['src/v.cjs', 'tests/v.test.cjs'], tests: TESTS, requirement: FILE,
    criteria: [{ ...linked(), expect: 'red-green' }] };
  const plan = delivery.plan(root, spec);
  delivery.authorize(root, plan.id, { session_id: 'sess', tool_use_id: 'tu-1', tool_input: { subagent_type: 'implementazione-haiku', prompt: 'p' } });
  const work = path.join(root, '.git', 'claude-routing-work');
  state.bind(work, state.readGrant(work), 'worker');
  const ref = JSON.parse(fs.readFileSync(path.join(work, plan.id, 'plan.json'), 'utf8')).requirementRef;
  assert.equal(ref.digests['AC-01'], RQ.criterionDigest('AC-01', T1));
  put(root, 'src/v.cjs', 'exports.v = () => 2;\n');
  put(root, 'tests/v.test.cjs', SUITE);
  assert.equal(delivery.check(root, plan.id).ok, true);
  const result = delivery.review(root, plan.id);
  assert.equal(result.acceptance, PROVEN);
  assert.equal(result.criteria[0].status, 'soddisfatto');
  const res = run(root, ['accept', plan.id]);
  assert.deepEqual([res.code, res.err], [0, []]);
  assert.deepEqual(res.out, [`- AC-01 r1 ${ref.digests['AC-01']} 2026-12-28 review=${plan.id.slice(0, 8)}`]);
  put(root, FILE, doc({ acc: res.out }));
  const status = run(root, ['status', FILE]);
  assert.deepEqual([status.code, status.out], [0, ['AC-01 accettato (r1)']]);
});
