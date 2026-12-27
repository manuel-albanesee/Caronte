'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const cov = require('../formal/lib/coverage.cjs');
const reporter = require('../formal/test-reporter.cjs');

const ROOT = path.resolve(__dirname, '..');
const load = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const props = load('formal/properties.json');
const cases = load('formal/tla/cases.json').cases;
const queries = load('formal/z3/expected.json');
const findings = load('tests/fixtures/formal/findings.json').findings;

const validate = (p) => cov.validateProperties(p, cases, queries, findings);
const clone = () => JSON.parse(JSON.stringify(props));
const line = (file, name, status) => JSON.stringify({ file, name, status });
const ok = { ok: true };
const noCode = { coperti: [], mancanti: [], aperti: [], saltati: [], falliti: [], assenti: [] };

test('properties.json reale e valido', () => {
  assert.deepEqual(validate(props), []);
  assert.equal(Object.keys(props.properties).length, 11);
});

test('forma: radice e proprietà non valide', () => {
  assert.deepEqual(validate(null), ['properties.json non è un oggetto']);
  const bad = { version: 2, registry: '', properties: { F01: null, F02: { z3: 'x', tlc: {}, casi: [] } } };
  const errors = validate(bad).join('\n');
  for (const part of ['version', 'registry', 'F01: proprietà non valida', 'titolo', 'z3 non booleano', 'tlc.regge', 'casi non è']) {
    assert.match(errors, new RegExp(part));
  }
  assert.match(validate({ version: 1, registry: 'x' }).join('\n'), /properties mancante/);
});

test('caso TLC ignoto, caso orfano, query orfana e z3 senza query', () => {
  const p = clone();
  p.properties.F01.tlc.regge.push('XXX');
  p.properties.F04.z3 = false;
  p.properties.F01.z3 = true;
  const errors = validate(p);
  assert.ok(errors.includes('F01: caso TLC ignoto XXX'));
  assert.ok(errors.includes('F01: z3 senza query'));
  assert.ok(errors.some((e) => e.startsWith('query orfana F04_')));
  assert.deepEqual(errors.filter((e) => e.startsWith('caso orfano')), []);
  for (const prop of Object.values(p.properties)) {
    prop.tlc.regge = prop.tlc.regge.filter((c) => c !== 'NONE' && c !== 'XXX');
  }
  assert.ok(validate(p).includes('caso orfano NONE'));
});

test('difetto assente, diverso o fuori registro', () => {
  const p = clone();
  const entry = p.properties.F01.casi.T03[0];
  delete entry.difetto;
  assert.match(validate(p).join('\n'), /il titolo cita R1/);
  entry.difetto = 'R2a';
  assert.match(validate(p).join('\n'), /il titolo cita R1/);
  entry.difetto = 'R99';
  assert.match(validate(p).join('\n'), /difetto R99 non nel registro/);
});

test('voci duplicate e voci malformate', () => {
  const p = clone();
  const list = p.properties.F01.casi.T04 = [];
  list.push({ file: 'a.cjs', test: 'x' }, { file: 'a.cjs', test: 'x' }, { file: 1 });
  const errors = validate(p).join('\n');
  assert.match(errors, /F01\/T04\[1\]: voce duplicata/);
  assert.match(errors, /F01\/T04\[2\]: voce non valida/);
  p.properties.F01.casi.T18 = 'no';
  assert.match(validate(p).join('\n'), /F01\/T18: non è un array/);
});

test('toRecord: livello 0, annidato, skip, todo, Windows', () => {
  const base = (data, type = 'test:pass') => ({ type, data: { nesting: 0, name: 'n', file: '/r/tests/a.cjs', ...data } });
  assert.deepEqual(reporter.toRecord(base({}), '/r'), { file: 'tests/a.cjs', name: 'n', status: 'pass' });
  assert.equal(reporter.toRecord(base({}, 'test:fail'), '/r').status, 'fail');
  assert.equal(reporter.toRecord(base({ nesting: 1 }), '/r'), null);
  assert.equal(reporter.toRecord(base({ skip: true }), '/r').status, 'skip');
  assert.equal(reporter.toRecord(base({ todo: 'x' }), '/r').status, 'todo');
  assert.equal(reporter.toRecord({ type: 'test:start', data: {} }, '/r'), null);
  assert.equal(reporter.toRecord(null), null);
  assert.equal(reporter.toRecord(base({ file: undefined }), '/r'), null);
  const rec = reporter.toRecord(base({ file: 'C:\\r\\tests\\a.cjs' }), 'C:\\r');
  assert.ok(rec === null || !rec.file.includes('\\'));
  assert.equal(reporter.toRecord(base({ file: path.join(process.cwd(), 'x', 'y.cjs') })).file, 'x/y.cjs');
});

test('reporter: una riga JSON per test di livello 0', async () => {
  const file = path.join(process.cwd(), 'tests', 'z.cjs');
  async function* src() {
    yield { type: 'test:pass', data: { nesting: 0, name: 'a', file } };
    yield { type: 'test:fail', data: { nesting: 1, name: 'b', file } };
    yield { type: 'test:fail', data: { nesting: 0, name: 'c', file } };
  }
  const out = [];
  for await (const chunk of reporter(src())) out.push(chunk);
  assert.deepEqual(out.map((l) => JSON.parse(l).status), ['pass', 'fail']);
  assert.ok(out.every((l) => l.endsWith('\n')));
});

test('indexResults: chiavi, righe non valide e duplicati', () => {
  const r = cov.indexResults([line('a', 'x', 'pass'), 'non json', '{"file":"a"}', '[1]', line('a', 'x', 'fail')]);
  assert.equal(r.index.size, 1);
  assert.equal(r.errors.length, 4);
  assert.match(r.errors[0], /non JSON/);
  assert.match(r.errors[1], /campi mancanti/);
  assert.match(r.errors[3], /duplicata/);
  assert.deepEqual(cov.indexResults([]).errors, []);
});

const mkProp = (casi) => ({ id: 'F01', casi });
const reg = [
  { id: 'R1', proprieta: 'F01', stato: 'aperto' },
  { id: 'R2', proprieta: 'F02', stato: 'corretto' },
  { id: 'R3', proprieta: 'F07', stato: 'aperto' },
];
const idx = (...lines) => cov.indexResults(lines).index;

test('judgeCode: coperto, mancante e difetto corretto', () => {
  const p = mkProp({ T1: [{ file: 'a', test: 'x' }], T2: [], T3: [{ file: 'a', test: 'y', difetto: 'R2' }] });
  const j = cov.judgeCode(p, idx(line('a', 'x', 'pass'), line('a', 'y', 'pass')), reg);
  assert.deepEqual(j.coperti, ['T1', 'T3']);
  assert.deepEqual(j.mancanti, ['T2']);
  assert.deepEqual(j.aperti, ['R1']);
});

test('judgeCode: difetto aperto o ignoto non copre', () => {
  const p = mkProp({ T1: [{ file: 'a', test: 'x', difetto: 'R3' }], T2: [{ file: 'a', test: 'y', difetto: 'R9' }] });
  const j = cov.judgeCode(p, idx(line('a', 'x', 'pass'), line('a', 'y', 'pass')), reg);
  assert.deepEqual(j.coperti, []);
  assert.deepEqual(j.mancanti, ['T1', 'T2']);
  assert.deepEqual(j.aperti, ['R1', 'R3']);
});

test('judgeCode: saltati, falliti e assenti', () => {
  const p = mkProp({ T1: [{ file: 'a', test: 's' }, { file: 'a', test: 'f' }, { file: 'a', test: 'm' }, { file: 'a', test: 't' }, { file: 'a', test: 'p' }] });
  const j = cov.judgeCode(p, idx(line('a', 's', 'skip'), line('a', 'f', 'fail'), line('a', 't', 'todo'), line('a', 'p', 'pass')), reg);
  assert.deepEqual(j.saltati, ['a :: s', 'a :: t']);
  assert.deepEqual(j.falliti, ['a :: f']);
  assert.deepEqual(j.assenti, ['a :: m']);
  assert.deepEqual(j.coperti, ['T1']);
});

test('propertyStatus: verificata e motivi', () => {
  assert.deepEqual(cov.propertyStatus({ modello: ok, mutanti: ok, codice: { ...noCode, coperti: ['T1'] } }, true),
    { stato: 'verificata', fatale: false, motivi: [] });
  const codice = { ...noCode, mancanti: ['T04'], aperti: ['R1'], saltati: ['f :: t'] };
  const s = cov.propertyStatus({ modello: ok, mutanti: ok, codice }, false);
  assert.equal(s.stato, 'non verificata');
  assert.equal(s.fatale, false);
  assert.deepEqual(s.motivi, ['T04 senza test', 'difetto aperto R1', 'test saltato: f :: t']);
  assert.equal(cov.propertyStatus({ modello: ok, mutanti: ok, codice }, true).fatale, true);
});

test('propertyStatus: fatale con modello, mutanti, falliti o assenti', () => {
  const bad = { ok: false };
  assert.equal(cov.propertyStatus({ modello: bad, mutanti: ok, codice: noCode }, false).fatale, true);
  assert.equal(cov.propertyStatus({ modello: ok, mutanti: bad, codice: noCode }, false).fatale, true);
  assert.deepEqual(cov.propertyStatus({ modello: bad, mutanti: bad, codice: noCode }, false).motivi, ['modello non ok', 'mutanti non ok']);
  const f = cov.propertyStatus({ modello: ok, mutanti: ok, codice: { ...noCode, falliti: ['a :: x'] } }, false);
  assert.equal(f.fatale, true);
  assert.deepEqual(f.motivi, ['test fallito: a :: x']);
  const a = cov.propertyStatus({ modello: ok, mutanti: ok, codice: { ...noCode, assenti: ['a :: y'] } }, false);
  assert.deepEqual([a.fatale, a.motivi], [true, ['test assente: a :: y']]);
  assert.equal(cov.propertyStatus({ modello: ok, mutanti: ok, codice: { ...noCode, mancanti: ['T1'] } }, true).fatale, true);
});

test('forma: titolo vuoto e voci nulle', () => {
  const p = { version: 1, registry: 'x', properties: { F01: { titolo: '', z3: false, tlc: { regge: [], mutanti: [], raggiungibilita: [] }, casi: { T1: [null, null, { file: 'a', test: 1 }, { file: 1, test: 'a' }] } } } };
  const errors = cov.validateProperties(p, [], [], []);
  assert.ok(errors.includes('F01: titolo mancante'));
  assert.ok(errors.includes('F01/T1[0]: voce non valida'));
  assert.ok(errors.includes('F01/T1[1]: voce duplicata'));
  assert.ok(errors.includes('F01/T1[2]: voce non valida'));
  assert.ok(errors.includes('F01/T1[3]: voce non valida'));
  assert.equal(errors.filter((e) => e.includes('[2]') || e.includes('[3]')).length, 2);
  p.properties.F01.titolo = 'ok';
  assert.ok(!cov.validateProperties(p, [], [], []).includes('F01: titolo mancante'));
  delete p.properties.F01.titolo;
  assert.ok(cov.validateProperties(p, [], [], []).includes('F01: titolo mancante'));
});

test('indexResults: ogni campo mancante o null è un errore', () => {
  for (const l of ['null', '5', '{"name":"n","status":"pass"}', '{"file":"f","status":"pass"}', '{"file":"f","name":"n"}',
    '{"file":1,"name":"n","status":"pass"}', '{"file":"f","name":1,"status":"pass"}', '{"file":"f","name":"n","status":1}']) {
    const r = cov.indexResults([l]);
    assert.equal(r.index.size, 0, l);
    assert.equal(r.errors.length, 1, l);
    assert.match(r.errors[0], /campi mancanti/);
  }
  assert.equal(cov.indexResults(['{"file":"f","name":"n","status":"pass"}']).index.size, 1);
});

test('propertyStatus: strict con un solo elenco morbido o differenze che si annullano', () => {
  const st = (o, strict) => cov.propertyStatus({ modello: ok, mutanti: ok, codice: { ...noCode, ...o } }, strict).fatale;
  for (const key of ['mancanti', 'saltati', 'aperti']) {
    assert.equal(st({ [key]: ['x'] }, true), true, key);
    assert.equal(st({ [key]: ['x'] }, false), false, key);
  }
  assert.equal(st({ mancanti: ['x'], saltati: ['y'] }, true), true);
  assert.equal(st({ saltati: ['y'], aperti: ['z'] }, true), true);
  assert.equal(st({ mancanti: ['x'], aperti: ['z'] }, true), true);
  assert.equal(st({ mancanti: ['x'], saltati: ['y'], aperti: ['z'] }, true), true);
  assert.equal(st({ coperti: ['T1'] }, true), false);
});

test('reporter reale: pass, skip, todo, fail e sottotest su un file minuscolo', () => {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-'));
  const file = path.join(dir, 'mini.test.cjs');
  fs.writeFileSync(file, [
    "const t = require('node:test');",
    "t('p', () => {});",
    "t('s', { skip: true }, () => {});",
    "t('d', { todo: true }, () => {});",
    "t('f', () => { throw new Error('x'); });",
    "t('sub', async (c) => { await c.test('inner', () => {}); });",
  ].join('\n'));
  const dest = path.join(dir, 'out.jsonl');
  const reporterFile = path.join(ROOT, 'formal/test-reporter.cjs');
  const run = spawnSync(process.execPath, ['--test', `--test-reporter=${pathToFileURL(reporterFile).href}`, `--test-reporter-destination=${dest}`, file], { cwd: dir, env, encoding: 'utf8' });
  assert.ok(fs.existsSync(dest), `reporter non ha prodotto output (status ${run.status}): ${run.stderr}`);
  const { index, errors } = cov.indexResults(fs.readFileSync(dest, 'utf8').split('\n').filter(Boolean));
  assert.deepEqual(errors, []);
  const status = Object.fromEntries([...index.values()].map((r) => [r.name, r.status]));
  assert.deepEqual(status, { p: 'pass', s: 'skip', d: 'todo', f: 'fail', sub: 'pass' });
});

test('toRecord: un test fallito porta la prima riga del suo errore, gli altri no', () => {
  const event = (type, error) => ({ type, data: { nesting: 0, file: '/r/tests/a.cjs', name: 'n', details: { error } } });
  const errorOf = (...args) => reporter.toRecord(event(...args), '/r').error;
  assert.equal(errorOf('test:fail', { message: 'fuori', cause: { message: 'causa\nseconda riga' } }), 'causa');
  assert.equal(errorOf('test:fail', { message: 'solo messaggio' }), 'solo messaggio');
  assert.equal(errorOf('test:fail', { message: 'fuori', cause: { message: '' } }), 'fuori');
  assert.equal(errorOf('test:fail', { message: 'x'.repeat(400) }).length, 300);
  for (const error of [undefined, { message: 7 }, { message: '' }]) assert.deepEqual(reporter.toRecord(event('test:fail', error), '/r'), { file: 'tests/a.cjs', name: 'n', status: 'fail' });
  assert.equal(reporter.toRecord({ type: 'test:fail', data: { nesting: 0, file: '/r/tests/a.cjs', name: 'n' } }, '/r').status, 'fail');
  assert.equal(errorOf('test:pass', { message: 'ignorato' }), undefined);
});

test('judgeCode: il motivo del test fallito compare tra parentesi', () => {
  const p = mkProp({ T1: [{ file: 'a', test: 'f' }, { file: 'a', test: 'm' }] });
  const j = cov.judgeCode(p, idx(JSON.stringify({ file: 'a', name: 'f', status: 'fail', error: 'causa' })), reg);
  assert.deepEqual([j.falliti, j.assenti], [['a :: f (causa)'], ['a :: m']]);
});
