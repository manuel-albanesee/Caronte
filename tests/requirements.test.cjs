'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const cp = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const MODULE = path.join(__dirname, '..', '.claude', 'routing', 'requirements.cjs');
const RQ = require(MODULE);

const T1 = 'Il piano cita il requisito.';
const T2 = 'Lo stato mostra le accettazioni.';
const OLD = 'Testo di prima.';
const BASE_META = {
  id: 'req-20261227-esempio',
  type: 'Requirement',
  description: 'Esempio di requisito',
  status: 'attivo',
  revision: '2',
  validFrom: '2026-12-27',
  validTo: '',
  supersedes: '',
  sourceRef: 'docs/decisioni/esempio.md',
};

function sha(id, text) {
  return crypto.createHash('sha256').update(`${id}\n${text}`).digest('hex').slice(0, 12);
}

function accLine(id, rev, digest) {
  return `- ${id} r${rev} ${digest} 2026-12-27 review=0123abcd`;
}

function docText({ meta = {}, crit = [], acc = [] } = {}) {
  const merged = { ...BASE_META, ...meta };
  const head = Object.entries(merged)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}: ${v}`.trimEnd());
  return ['---', ...head, '---', '# Esempio', '', '## Criteri', '', ...crit, '', '## Accettazioni', '', ...acc, ''].join('\n');
}

function parse(opts, file = 'docs/requisiti/x.md') {
  return RQ.parseRequirement(docText(opts), file);
}

function fakeIo(cwd) {
  const out = [];
  const err = [];
  return { out, err, io: { cwd, out: (l) => out.push(l), err: (l) => err.push(l) } };
}

function withTmp(fn) {
  const tmp = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'rq-test-'));
  try {
    fs.mkdirSync(path.join(tmp, 'docs', 'requisiti'), { recursive: true });
    return fn(tmp);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function put(tmp, name, text) {
  fs.writeFileSync(path.join(tmp, 'docs', 'requisiti', name), text);
}

const OK_DOC = docText({
  crit: [`- AC-01: ${T1}`, `- AC-03 (ritirato): ${OLD}`, '- AC-04: Mai accettato finora.'],
  acc: [accLine('AC-01', 2, sha('AC-01', T1))],
});
const STALE_DOC = docText({ crit: [`- AC-02: ${T2}`], acc: [accLine('AC-02', 1, sha('AC-02', OLD))] });
const BAD_DOC = docText({
  crit: [`- AC-01: ${T1}`, `- AC-01: ${T2}`, '- AC-04: Mai accettato finora.'],
  acc: [accLine('AC-04', 2, sha('AC-04', OLD)), accLine('AC-09', 1, sha('AC-09', T1))],
});

test('normalizeText: NFC, CRLF, spazi compressi, trim', () => {
  assert.equal(RQ.normalizeText('  Il  piano   cita e\u0301  '), 'Il piano cita \u00e9');
  assert.equal(RQ.normalizeText('a\r\nb\t\tc'), 'a b c');
  assert.equal(RQ.normalizeText(''), '');
});

test('criterionDigest: primi 12 hex di sha256(id + LF + testo normalizzato)', () => {
  const d = RQ.criterionDigest('AC-01', '  Il  piano   cita e\u0301  ');
  assert.equal(d, sha('AC-01', 'Il piano cita \u00e9'));
  assert.match(d, /^[0-9a-f]{12}$/);
  assert.notEqual(RQ.criterionDigest('AC-02', T1), RQ.criterionDigest('AC-01', T1));
  assert.equal(RQ.criterionDigest('AC-01', 'a\r\nb'), RQ.criterionDigest('AC-01', 'a b'));
});

test('parseRequirement: file valido', () => {
  const r = RQ.parseRequirement(OK_DOC, 'docs/requisiti/ok.md');
  assert.equal(r.meta.id, 'req-20261227-esempio');
  assert.strictEqual(r.meta.revision, 2);
  assert.deepEqual(r.criteria.map((c) => [c.id, c.text, c.retired]), [
    ['AC-01', T1, false], ['AC-03', OLD, true], ['AC-04', 'Mai accettato finora.', false]]);
  assert.deepEqual(r.acceptances, [
    { id: 'AC-01', revision: 2, digest: sha('AC-01', T1), date: '2026-12-27', review: '0123abcd' }]);
  assert.deepEqual(r.errors, []);
});

test('parseRequirement: CRLF e LF danno gli stessi criteri, BOM ignorato', () => {
  const lf = RQ.parseRequirement(OK_DOC, 'f.md');
  const crlf = RQ.parseRequirement(OK_DOC.replace(/\n/g, '\r\n'), 'f.md');
  const bom = RQ.parseRequirement(`\uFEFF${OK_DOC}`, 'f.md');
  assert.deepEqual(crlf, lf);
  assert.deepEqual(bom, lf);
});

test('parseRequirement: righe fuori dalle sezioni ignorate', () => {
  const text = `${OK_DOC}\n## Altro\n\n- una riga libera\n`;
  assert.deepEqual(RQ.parseRequirement(text, 'f.md').errors, []);
  assert.deepEqual(RQ.parseRequirement('# Titolo\n\n- libera\n', 'f.md').criteria, []);
});

test('criterio: testo di 300 caratteri valido, 301 non valido', () => {
  const ok = parse({ crit: [`- AC-01: ${'a'.repeat(300)}`] });
  assert.deepEqual(ok.errors, []);
  assert.equal(ok.criteria[0].text.length, 300);
  const long = `- AC-01: ${'a'.repeat(301)}`;
  const ko = parse({ crit: [long] }, 'f.md');
  assert.deepEqual(ko.errors, [`Errore: riga non valida in f.md: ${long}.`]);
  assert.deepEqual(ko.criteria, []);
});

test('accettazione: digest di 11 e 13 caratteri non validi, di 12 valido', () => {
  const d = sha('AC-01', T1);
  const crit = [`- AC-01: ${T1}`];
  assert.deepEqual(parse({ crit, acc: [accLine('AC-01', 1, d)] }).errors, []);
  for (const bad of [d.slice(0, 11), `${d}0`, d.toUpperCase()]) {
    const line = accLine('AC-01', 1, bad);
    assert.deepEqual(parse({ crit, acc: [line] }, 'f.md').errors, [`Errore: riga non valida in f.md: ${line}.`]);
  }
});

test('righe non valide: ID corto, ritirato malformato, review corta', () => {
  const r = parse({
    crit: ['- AC-1: corto', '- AC-05 (ritirata): x', '- AC-06:senza spazio'],
    acc: ['- AC-01 r1 abc 2026-12-27 review=0123abcd', `- AC-01 r1 ${sha('AC-01', T1)} 2026-12-27 review=0123abc`],
  }, 'f.md');
  assert.equal(r.errors.length, 5);
  assert.equal(r.errors[0], 'Errore: riga non valida in f.md: - AC-1: corto.');
  assert.deepEqual(r.criteria, []);
  assert.deepEqual(r.acceptances, []);
});

test('front matter: mancante, non chiuso, campi, type, status, revision', () => {
  const miss = RQ.parseRequirement('# Solo titolo\n', 'f.md');
  assert.deepEqual(miss.errors, ['Errore: front matter mancante in f.md.']);
  assert.ok(Number.isNaN(miss.meta.revision));
  assert.deepEqual(RQ.parseRequirement('---\nid: x\n', 'f.md').errors, ['Errore: front matter mancante in f.md.']);
  for (const k of ['id', 'type', 'description', 'status', 'revision', 'validFrom', 'validTo', 'supersedes', 'sourceRef']) {
    const errors = parse({ meta: { [k]: undefined } }, 'f.md').errors;
    assert.ok(errors.includes(`Errore: campo obbligatorio mancante: ${k} in f.md.`), k);
  }
  for (const k of ['id', 'description', 'validFrom', 'sourceRef']) {
    assert.deepEqual(parse({ meta: { [k]: '' } }, 'f.md').errors, [`Errore: campo obbligatorio mancante: ${k} in f.md.`]);
  }
  assert.deepEqual(parse({ meta: { validTo: '2027-01-01', supersedes: 'req-1' } }).errors, []);
  assert.deepEqual(parse({ meta: { type: 'Decision' } }, 'f.md').errors, ['Errore: type diverso da Requirement in f.md.']);
  assert.deepEqual(parse({ meta: { status: 'attiva' } }, 'f.md').errors, ['Errore: status non valido in f.md.']);
  assert.deepEqual(parse({ meta: { status: 'superato' } }).errors, []);
});

test('front matter: revision deve essere un intero positivo', () => {
  for (const v of ['0', '-1', '1.5', 'abc', '01', '1e2']) {
    const r = parse({ meta: { revision: v } }, 'f.md');
    assert.deepEqual(r.errors, ['Errore: revision non intera positiva in f.md.'], v);
    assert.ok(Number.isNaN(r.meta.revision), v);
  }
  assert.strictEqual(parse({ meta: { revision: '10' } }).meta.revision, 10);
});

const CUR = 'Testo corrente.';
const STATE_TABLE = [
  { name: 'ritirato senza accettazione', retired: true, accs: [], rev: 2, state: 'ritirato', line: 'AC-01 ritirato' },
  { name: 'ritirato con digest uguale', retired: true, accs: [[2, true]], rev: 2, state: 'ritirato', line: 'AC-01 ritirato' },
  { name: 'ritirato con digest diverso', retired: true, accs: [[2, false]], rev: 2, state: 'ritirato', line: 'AC-01 ritirato' },
  { name: 'mai accettato', retired: false, accs: [], rev: 2, state: 'mai accettato', line: 'AC-01 mai accettato' },
  { name: 'digest uguale, stessa revision', retired: false, accs: [[2, true]], rev: 2, state: 'accettato', line: 'AC-01 accettato (r2)' },
  { name: 'digest uguale, revision minore', retired: false, accs: [[1, true]], rev: 2, state: 'accettato', line: 'AC-01 accettato (r1)' },
  { name: 'digest uguale, revision maggiore', retired: false, accs: [[3, true]], rev: 2, state: 'accettato', line: 'AC-01 accettato (r3)' },
  {
    name: 'digest diverso, revision minore', retired: false, accs: [[1, false]], rev: 2, state: 'da rivalutare',
    line: "AC-01 da rivalutare: testo cambiato dopo l'accettazione r1",
  },
  {
    name: 'digest diverso, stessa revision', retired: false, accs: [[2, false]], rev: 2, state: 'errore',
    line: 'Errore: AC-01 cambiato senza aumentare revision (accettato a r2, file a r2).',
  },
  {
    name: 'digest diverso, revision maggiore', retired: false, accs: [[3, false]], rev: 2, state: 'errore',
    line: 'Errore: AC-01 cambiato senza aumentare revision (accettato a r3, file a r2).',
  },
  {
    name: 'ultima riga vale: vecchia poi nuova', retired: false, accs: [[1, false], [2, true]], rev: 2, state: 'accettato',
    line: 'AC-01 accettato (r2)',
  },
  {
    name: 'ultima riga vale: nuova poi vecchia', retired: false, accs: [[2, true], [1, false]], rev: 2, state: 'da rivalutare',
    line: "AC-01 da rivalutare: testo cambiato dopo l'accettazione r1",
  },
];

for (const c of STATE_TABLE) {
  test(`statusOf: ${c.name}`, () => {
    const crit = [c.retired ? `- AC-01 (ritirato): ${CUR}` : `- AC-01: ${CUR}`];
    const acc = c.accs.map(([rev, same]) => accLine('AC-01', rev, same ? sha('AC-01', CUR) : sha('AC-01', OLD)));
    const req = parse({ meta: { revision: String(c.rev) }, crit, acc });
    assert.deepEqual(RQ.statusOf(req), [{ id: 'AC-01', state: c.state, line: c.line }]);
  });
}

test('statusOf: ordine del file e nessun criterio', () => {
  const req = RQ.parseRequirement(OK_DOC, 'f.md');
  assert.deepEqual(RQ.statusOf(req).map((s) => s.line), ['AC-01 accettato (r2)', 'AC-03 ritirato', 'AC-04 mai accettato']);
  assert.deepEqual(RQ.statusOf(parse({})), []);
});

test('checkRequirement: file valido senza errori, con i tre errori e con errori di parse', () => {
  assert.deepEqual(RQ.checkRequirement(RQ.parseRequirement(OK_DOC, 'f.md')), []);
  assert.deepEqual(RQ.checkRequirement(RQ.parseRequirement(BAD_DOC, 'docs/requisiti/bad.md')), [
    'Errore: ID ripetuto AC-01 in docs/requisiti/bad.md.',
    'Errore: accettazione di AC-09 senza criterio corrispondente.',
    'Errore: AC-04 cambiato senza aumentare revision (accettato a r2, file a r2).',
  ]);
  const parseErr = RQ.checkRequirement(RQ.parseRequirement('niente', 'f.md'));
  assert.deepEqual(parseErr, ['Errore: front matter mancante in f.md.']);
});

test('checkRequirement: ID ripetuto e orfano segnalati una volta sola', () => {
  const req = parse({
    crit: [`- AC-01: ${T1}`, `- AC-01: ${T2}`, `- AC-01 (ritirato): ${OLD}`],
    acc: [accLine('AC-07', 1, sha('AC-07', T1)), accLine('AC-07', 2, sha('AC-07', T2))],
  }, 'f.md');
  const lines = RQ.checkRequirement(req);
  assert.equal(lines.filter((l) => l === 'Errore: ID ripetuto AC-01 in f.md.').length, 1);
  assert.equal(lines.filter((l) => l === 'Errore: accettazione di AC-07 senza criterio corrispondente.').length, 1);
});

test('main: file valido, righe su stdout, codice 0', () => withTmp((tmp) => {
  put(tmp, 'ok.md', OK_DOC);
  const f = fakeIo(tmp);
  assert.equal(RQ.main(['status', 'docs/requisiti/ok.md'], f.io), 0);
  assert.deepEqual(f.out, ['AC-01 accettato (r2)', 'AC-03 ritirato', 'AC-04 mai accettato']);
  assert.deepEqual(f.err, []);
}));

test('main: da rivalutare dà 1, errori su stderr dà 1, riga non valida dà 1', () => withTmp((tmp) => {
  put(tmp, 'stale.md', STALE_DOC);
  put(tmp, 'bad.md', BAD_DOC);
  put(tmp, 'inv.md', docText({ meta: { revision: '1' }, crit: ['- AC-1: corto'] }));
  const a = fakeIo(tmp);
  assert.equal(RQ.main(['status', 'docs/requisiti/stale.md'], a.io), 1);
  assert.deepEqual(a.out, ["AC-02 da rivalutare: testo cambiato dopo l'accettazione r1"]);
  const b = fakeIo(tmp);
  assert.equal(RQ.main(['status', 'docs/requisiti/bad.md'], b.io), 1);
  assert.equal(b.err.length, 3);
  assert.ok(b.err.includes('Errore: ID ripetuto AC-01 in docs/requisiti/bad.md.'));
  const c = fakeIo(tmp);
  assert.equal(RQ.main(['status', 'docs/requisiti/inv.md'], c.io), 1);
  assert.deepEqual(c.err, ['Errore: riga non valida in docs/requisiti/inv.md: - AC-1: corto.']);
}));

test('main: uso errato dà 2', () => {
  for (const argv of [['boh'], [], undefined]) {
    const f = fakeIo(os.tmpdir());
    assert.equal(RQ.main(argv, f.io), 2);
    assert.equal(f.err.length, 1);
    assert.deepEqual(f.out, []);
  }
});

test('main: file illeggibile e percorsi con backslash', () => withTmp((tmp) => {
  fs.mkdirSync(path.join(tmp, 'docs', 'requisiti', 'dir.md'));
  const a = fakeIo(tmp);
  assert.equal(RQ.main(['status', 'docs/requisiti/manca.md'], a.io), 1);
  assert.deepEqual(a.err, ['Errore: file illeggibile in docs/requisiti/manca.md.']);
  const b = fakeIo(tmp);
  assert.equal(RQ.main(['status', 'docs/requisiti/dir.md'], b.io), 1);
  assert.equal(b.err.length, 1);
  put(tmp, 'ok.md', OK_DOC);
  const c = fakeIo(tmp);
  assert.equal(RQ.main(['status', 'docs\\requisiti\\ok.md'], c.io), process.platform === 'win32' ? 0 : 1);
  assert.equal(c.err.length === 0 || c.err[0].includes('docs/requisiti/ok.md'), true);
}));

test('main: senza file legge docs/requisiti escluso README, in ordine, con intestazioni', () => withTmp((tmp) => {
  put(tmp, 'b.md', OK_DOC);
  put(tmp, 'a.md', STALE_DOC);
  put(tmp, 'note.txt', 'non conta');
  put(tmp, 'README.md', '# Requisiti\n\n- non e un criterio\n');
  const f = fakeIo(tmp);
  assert.equal(RQ.main(['status'], f.io), 1);
  assert.deepEqual(f.out, [
    'docs/requisiti/a.md:', "AC-02 da rivalutare: testo cambiato dopo l'accettazione r1",
    'docs/requisiti/b.md:', 'AC-01 accettato (r2)', 'AC-03 ritirato', 'AC-04 mai accettato']);
  fs.rmSync(path.join(tmp, 'docs', 'requisiti', 'a.md'));
  const g = fakeIo(tmp);
  assert.equal(RQ.main(['status'], g.io), 0);
  assert.equal(g.out[0], 'AC-01 accettato (r2)');
}));

test('main: senza cartella o senza file dà 0 e lo dice', () => {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'rq-empty-'));
  try {
    const f = fakeIo(dir);
    assert.equal(RQ.main(['status'], f.io), 0);
    assert.deepEqual(f.out, ['Nessun requisito trovato.']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('main: io predefinito usa process.cwd e gli stream', () => {
  const lines = [];
  const orig = process.stderr.write;
  process.stderr.write = (s) => { lines.push(String(s)); return true; };
  try {
    assert.equal(RQ.main(['boh']), 2);
  } finally {
    process.stderr.write = orig;
  }
  assert.equal(lines.length, 1);
  assert.ok(lines[0].endsWith('\n'));
});

function runCli(cwd, args) {
  const o = cp.spawnSync(process.execPath, [MODULE, ...args], { cwd, encoding: 'utf8', timeout: 30000 });
  return { code: o.status, lines: `${o.stdout}${o.stderr}`.split(/\r?\n/).filter(Boolean) };
}

test('CLI: processo in cartella temporanea', () => withTmp((tmp) => {
  put(tmp, 'ok.md', OK_DOC);
  put(tmp, 'crlf.md', OK_DOC.replace(/\n/g, '\r\n'));
  put(tmp, 'bad.md', BAD_DOC);
  const ok = runCli(tmp, ['status', 'docs/requisiti/ok.md', 'docs/requisiti/crlf.md']);
  assert.equal(ok.code, 0);
  assert.equal(ok.lines.filter((l) => l === 'AC-01 accettato (r2)').length, 2);
  const bad = runCli(tmp, ['status', 'docs/requisiti/bad.md']);
  assert.equal(bad.code, 1);
  assert.ok(bad.lines.includes('Errore: AC-04 cambiato senza aumentare revision (accettato a r2, file a r2).'));
  assert.ok(bad.lines.includes('Errore: accettazione di AC-09 senza criterio corrispondente.'));
  assert.ok(bad.lines.includes('Errore: ID ripetuto AC-01 in docs/requisiti/bad.md.'));
  assert.equal(runCli(tmp, ['boh']).code, 2);
  fs.unlinkSync(path.join(tmp, 'docs', 'requisiti', 'bad.md'));
  fs.unlinkSync(path.join(tmp, 'docs', 'requisiti', 'crlf.md'));
  put(tmp, 'README.md', '# Requisiti\n\n- questa riga non è un criterio\n');
  const none = runCli(tmp, ['status']);
  assert.equal(none.code, 0);
  assert.deepEqual(none.lines, ['AC-01 accettato (r2)', 'AC-03 ritirato', 'AC-04 mai accettato']);
}));

test('front matter vuoto: nove campi mancanti nell\'ordine delle chiavi', () => {
  const keys = ['id', 'type', 'description', 'status', 'revision', 'validFrom', 'validTo', 'supersedes', 'sourceRef'];
  assert.deepEqual(
    RQ.parseRequirement('---\n---\n', 'f.md').errors,
    keys.map((k) => `Errore: campo obbligatorio mancante: ${k} in f.md.`),
  );
});

test('front matter: type, status, revision mancanti danno un solo errore', () => {
  for (const k of ['type', 'status', 'revision']) {
    assert.deepEqual(
      parse({ meta: { [k]: undefined } }, 'f.md').errors,
      [`Errore: campo obbligatorio mancante: ${k} in f.md.`],
      k,
    );
  }
});
