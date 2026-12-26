'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');
const M = require('../tools/ptc-local/decision-search.cjs');

const SCRIPT = path.join(__dirname, '..', 'tools', 'ptc-local', 'decision-search.cjs');
const USO = 'node tools/ptc-local/decision-search.cjs [--json] [--all] [--limit N] [--root DIR] "<argomento>" | --check [--json] [--root DIR]';
const MSG1 = 'nome non conforme: 3-8 parole minuscole senza accenti separate da trattini';
const MSG2 = 'nome con parola solo numerica: la data sta nel file';
const MSG3 = 'estensione non ammessa: usa .md';
const MSG7 = 'file oltre 8192 byte: registra il riferimento alla fonte, non la conversazione';
const MSG31 = 'motivo senza etichetta: usa ## Motivo (documentato), (dedotto) o (sconosciuto)';
const ABSENT = 'Decisioni: cartella docs/decisioni assente. Nessuna decisione registrata in questo progetto.\n';

const tmps = [];
test.after(() => { for (const d of tmps) fs.rmSync(d, { recursive: true, force: true }); });

function tmpRoot(withDir = true) {
  const r = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'dec-'));
  tmps.push(r);
  if (withDir) fs.mkdirSync(path.join(r, 'docs', 'decisioni'), { recursive: true });
  return r;
}

const BASE = {
  id: 'dec-20261226-prova-uno', type: 'Decision', description: 'Una prova', status: 'attiva', revision: '1',
  validFrom: '2026-12-26', validTo: '', supersedes: '', sourceRef: 'conversazione: test',
};
const BODY = '## Decisione\nSi fa così.\n## Motivo (documentato)\nPerché.\n## Conseguenze\nNiente.\n';

function doc(over = {}, body = BODY, eol = '\n') {
  const lines = Object.entries({ ...BASE, ...over }).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}: ${v}`.trimEnd());
  return ['---', ...lines, '---', '', body].join(eol);
}

const put = (root, name, text) => fs.writeFileSync(path.join(root, 'docs', 'decisioni', name), text);
const fp = (over) => M.checkFields(M.parseFrontMatter(doc(over)).fields);
const sp = (body) => M.checkSections(M.splitSections(body));
const msgs = (root, file) => M.checkAll(root).problems.filter((p) => p.file === file).map((p) => p.message);
const val = (f, k) => (f instanceof Map ? f.get(k) : f[k]);

function run(args, cwd) {
  let out = '';
  let err = '';
  const code = M.main(args, { stdout: { write: (s) => { out += s; } }, stderr: { write: (s) => { err += s; } }, cwd: cwd || process.cwd() });
  return { code, out, err };
}

test('caso 1: nomi validi e non validi con messaggio esatto', () => {
  assert.deepEqual(M.checkName('ptc-solo-agent-senza-bash.md'), []);
  assert.deepEqual(M.checkName('decisione.md'), [MSG1]);
  assert.deepEqual(M.checkName('verifica-2.md'), [MSG1]);
  assert.deepEqual(M.checkName('note-26-dicembre.md'), [MSG2]);
  assert.deepEqual(M.checkName('v2-aa-bb.md'), []);
});

test('caso 1: confini di 3, 8 e 9 parole', () => {
  assert.deepEqual(M.checkName('a-b-c.md'), []);
  assert.deepEqual(M.checkName('a-b-c-d-e-f-g-h.md'), []);
  assert.deepEqual(M.checkName('a-b-c-d-e-f-g-h-i.md'), [MSG1]);
  assert.deepEqual(M.checkName('a-b.md'), [MSG1]);
  assert.deepEqual(M.checkName('.md'), [MSG1]);
});

test('caso 2: accento, maiuscola, trattini doppi e estensione', () => {
  assert.deepEqual(M.checkName('décision-a-b.md'), [MSG1]);
  assert.deepEqual(M.checkName('Dec-a-b.md'), [MSG1]);
  assert.deepEqual(M.checkName('a--b-c.md'), [MSG1]);
  assert.deepEqual(M.checkName('x.txt'), [MSG3]);
  assert.deepEqual(M.checkName('senza-estensione-qui'), [MSG3]);
});

test('caso 3: front matter con CRLF e valori con due punti', () => {
  const r = M.parseFrontMatter(doc({ sourceRef: 'conversazione: PR 26', description: '  spazi  ' }, BODY, '\r\n'));
  assert.deepEqual(r.problems, []);
  assert.equal(val(r.fields, 'sourceRef'), 'conversazione: PR 26');
  assert.equal(val(r.fields, 'description'), 'spazi');
  assert.equal(val(r.fields, 'validTo'), '');
  assert.equal(val(r.fields, 'id'), 'dec-20261226-prova-uno');
  assert.ok(!r.body.includes('\r'));
  assert.ok(r.body.startsWith('\n## Decisione'));
  assert.deepEqual(fp({ sourceRef: 'a: b: c' }), []);
});

test('caso 3: righe vuote nel front matter ignorate, fence con spazi finali', () => {
  const r = M.parseFrontMatter('--- \nid: x\n\ntype: Decision\n--- \ncorpo');
  assert.deepEqual(r.problems, []);
  assert.equal(val(r.fields, 'type'), 'Decision');
  assert.equal(r.body, 'corpo');
});

test('caso 4: front matter assente o non chiuso', () => {
  assert.deepEqual(M.parseFrontMatter('ciao').problems, ['front matter assente: la prima riga deve essere ---']);
  assert.deepEqual(M.parseFrontMatter('').problems, ['front matter assente: la prima riga deve essere ---']);
  assert.deepEqual(M.parseFrontMatter('---\nid: x\n').problems, ['front matter non chiuso']);
  const root = tmpRoot();
  put(root, 'senza-front-matter.md', '# solo testo\n');
  put(root, 'front-non-chiuso.md', '---\nid: x\n');
  assert.deepEqual(msgs(root, 'senza-front-matter.md'), ['front matter assente: la prima riga deve essere ---']);
  assert.deepEqual(msgs(root, 'front-non-chiuso.md'), ['front matter non chiuso']);
});

test('caso 5: riga senza due punti, campo sconosciuto e ripetuto', () => {
  assert.deepEqual(M.parseFrontMatter('---\npippo\n---\n').problems, ['riga non valida nel front matter: pippo']);
  assert.deepEqual(M.parseFrontMatter('---\nchiave con spazio: v\n---\n').problems, ['riga non valida nel front matter: chiave con spazio: v']);
  assert.deepEqual(M.parseFrontMatter('---\nid: a\nid: b\n---\n').problems, ['campo ripetuto: id']);
  assert.equal(val(M.parseFrontMatter('---\nid: a\nid: b\n---\n').fields, 'id'), 'a');
  assert.deepEqual(fp({ zeta: 'q' }), ['campo sconosciuto: zeta']);
  const root = tmpRoot();
  put(root, 'campi-strani-qui.md', doc().replace('---\n\n', 'pippo\nzeta: 1\nid: altro\n---\n\n'));
  assert.deepEqual(msgs(root, 'campi-strani-qui.md'), [
    'riga non valida nel front matter: pippo', 'campo ripetuto: id', 'campo sconosciuto: zeta',
  ]);
});

test('caso 6: ogni campo mancante o vuoto', () => {
  const all = ['id', 'type', 'description', 'status', 'revision', 'validFrom', 'validTo', 'supersedes', 'sourceRef'];
  for (const k of all) assert.deepEqual(fp({ [k]: undefined }), [`campo mancante: ${k}`], k);
  const req = ['id', 'type', 'description', 'status', 'revision', 'validFrom', 'sourceRef'];
  for (const k of req) assert.deepEqual(fp({ [k]: '   ' }), [`campo vuoto: ${k}`], k);
  assert.deepEqual(fp({}), []);
  assert.deepEqual(M.checkFields({ ...Object.fromEntries(all.map((k) => [k, ''])) }).length, 7);
});

test('caso 7: type, id, data dell id, status, revision, date', () => {
  assert.deepEqual(fp({ type: 'Altro' }), ['type deve essere Decision']);
  assert.deepEqual(fp({ id: 'cattivo' }), ['id non valido: usa dec-AAAAMMGG-parole']);
  assert.deepEqual(fp({ id: 'dec-2026122-x' }), ['id non valido: usa dec-AAAAMMGG-parole']);
  assert.deepEqual(fp({ id: 'dec-20261225-prova' }), ['id: la data deve coincidere con validFrom']);
  assert.deepEqual(fp({ status: 'boh' }), ['status deve essere attiva o superata']);
  for (const r of ['0', 'abc', '1.5', '-1', '01']) assert.deepEqual(fp({ revision: r }), ['revision deve essere un intero da 1 in su'], r);
  for (const r of ['1', '12']) assert.deepEqual(fp({ revision: r }), [], r);
  const bad = 'validFrom deve essere una data AAAA-MM-GG valida';
  for (const d of ['2026-02-30', '2026-2-3', '2026-02-29', '26-12-26', 'ieri']) assert.deepEqual(fp({ validFrom: d }), [bad], d);
  assert.deepEqual(fp({ id: 'dec-20280229-x', validFrom: '2028-02-29' }), []);
  assert.deepEqual(fp({ status: 'superata', validTo: '2026-13-01' }), ['validTo deve essere una data AAAA-MM-GG valida']);
});

test('caso 8: attiva con validTo, superata senza validTo, ordine delle date', () => {
  assert.deepEqual(fp({ validTo: '2026-12-27' }), ['attiva con validTo: togli validTo o metti status superata']);
  assert.deepEqual(fp({ status: 'superata' }), ['superata senza validTo']);
  assert.deepEqual(fp({ status: 'superata', validTo: '2026-12-25' }), ['validTo precedente a validFrom']);
  assert.deepEqual(fp({ status: 'superata', validTo: '2026-12-26' }), []);
  assert.deepEqual(fp({ status: 'superata', validTo: '2026-12-27' }), []);
  assert.deepEqual(fp({ description: 'd'.repeat(200) }), []);
  assert.deepEqual(fp({ description: 'd'.repeat(201) }), ['description oltre 200 caratteri']);
});

test('caso 9: supersedes inesistente, verso attiva, superata senza sostituta', () => {
  const root = tmpRoot();
  put(root, 'punta-nel-vuoto.md', doc({ id: 'dec-20261226-a', supersedes: 'dec-20261226-nulla' }));
  put(root, 'punta-su-attiva.md', doc({ id: 'dec-20261226-b', supersedes: 'dec-20261226-a' }));
  put(root, 'vecchia-senza-erede.md', doc({ id: 'dec-20261226-c', status: 'superata', validTo: '2026-12-26' }));
  assert.deepEqual(msgs(root, 'punta-nel-vuoto.md'), ['supersedes punta a un id inesistente: dec-20261226-nulla']);
  assert.deepEqual(msgs(root, 'punta-su-attiva.md'), ['supersedes punta a una decisione non superata: dec-20261226-a']);
  assert.deepEqual(msgs(root, 'vecchia-senza-erede.md'), ['superata senza sostituta: nessun file ha supersedes: dec-20261226-c']);
});

test('caso 9: catena valida senza problemi', () => {
  const root = tmpRoot();
  put(root, 'vecchia-scelta-qui.md', doc({ id: 'dec-20261225-v', validFrom: '2026-12-25', status: 'superata', validTo: '2026-12-26' }));
  put(root, 'nuova-scelta-qui.md', doc({ id: 'dec-20261226-n', supersedes: 'dec-20261225-v' }));
  assert.deepEqual(M.checkAll(root), { folder: true, files: 2, problems: [] });
});

test('caso 10: id duplicato su entrambi i file', () => {
  const root = tmpRoot();
  put(root, 'primo-file-qui.md', doc());
  put(root, 'secondo-file-qui.md', doc());
  assert.deepEqual(M.checkAll(root).problems, [
    { file: 'primo-file-qui.md', message: 'id duplicato: dec-20261226-prova-uno anche in secondo-file-qui.md' },
    { file: 'secondo-file-qui.md', message: 'id duplicato: dec-20261226-prova-uno anche in primo-file-qui.md' },
  ]);
});

test('caso 11: sezione mancante, vuota, motivo senza etichetta', () => {
  assert.deepEqual(sp(BODY), []);
  assert.deepEqual(sp('## Motivo (dedotto)\nx\n## Conseguenze\ny'), ['manca la sezione «## Decisione»']);
  assert.deepEqual(sp('## Decisione\nx\n## Motivo (sconosciuto)\nx'), ['manca la sezione «## Conseguenze»']);
  assert.deepEqual(sp('## Decisione\nx\n## Motivo (dedotto)\nx\n## Conseguenze\n  \n'), ['sezione vuota: «## Conseguenze»']);
  assert.deepEqual(sp('## Decisione\n\n## Motivo (dedotto)\nx\n## Conseguenze\ny'), ['sezione vuota: «## Decisione»']);
  assert.deepEqual(sp('## Decisione\nx\n## Motivo\nx\n## Conseguenze\ny'), [MSG31]);
  assert.deepEqual(sp('## Decisione\nx\n## Motivo (boh)\nx\n## Conseguenze\ny'), [MSG31]);
  assert.deepEqual(sp('## Decisione\nx\n## Conseguenze\ny'), [MSG31]);
  assert.deepEqual(M.checkSections({ Decisione: 'x', Conseguenze: 'y', 'Motivo (documentato)': 'z' }), []);
});

test('splitSections: titoli, testo e righe che non dividono', () => {
  const s = M.splitSections('prima\n## Uno\na\r\nb\n### Sotto\n##Senza\n## Due  \n\n');
  assert.deepEqual([...s.keys()], ['Uno', 'Due']);
  assert.equal(s.get('Uno'), 'a\nb\n### Sotto\n##Senza');
  assert.equal(s.get('Due'), '');
});

test('caso 12: file oltre 8192 byte, sottocartella, symlink', (t) => {
  const root = tmpRoot();
  const base = Buffer.byteLength(doc());
  put(root, 'esatto-ottomila-byte.md', doc({}, BODY + 'x'.repeat(8192 - base)));
  put(root, 'troppo-grande-qui.md', doc({}, BODY + 'x'.repeat(8193 - base)));
  fs.mkdirSync(path.join(root, 'docs', 'decisioni', 'sub'));
  assert.equal(fs.statSync(path.join(root, 'docs', 'decisioni', 'esatto-ottomila-byte.md')).size, 8192);
  assert.equal(fs.statSync(path.join(root, 'docs', 'decisioni', 'troppo-grande-qui.md')).size, 8193);
  assert.deepEqual(msgs(root, 'esatto-ottomila-byte.md'), []);
  assert.deepEqual(msgs(root, 'troppo-grande-qui.md'), [MSG7]);
  assert.deepEqual(msgs(root, 'sub'), ['sottocartella non ammessa: sub']);
  const target = path.join(root, 'bersaglio.txt');
  fs.writeFileSync(target, doc());
  try {
    fs.symlinkSync(target, path.join(root, 'docs', 'decisioni', 'collegamento-a-file.md'));
  } catch (e) {
    if (['EPERM', 'EACCES', 'ENOTSUP', 'ENOSYS'].includes(e.code)) { t.skip('symlinkSync negato dal sistema'); return; }
    throw e;
  }
  assert.deepEqual(msgs(root, 'collegamento-a-file.md'), ['non è un file normale']);
});

test('caso 12: file illeggibile non fa cadere il controllo', (t) => {
  const root = tmpRoot();
  const f = path.join(root, 'docs', 'decisioni', 'senza-permessi-qui.md');
  fs.writeFileSync(f, doc());
  fs.chmodSync(f, 0o000);
  try {
    fs.readFileSync(f);
    fs.chmodSync(f, 0o644);
    t.skip('lettura consentita (root o Windows)');
    return;
  } catch { /* atteso: permesso negato */ }
  assert.deepEqual(msgs(root, 'senza-permessi-qui.md'), ['file illeggibile']);
  fs.chmodSync(f, 0o644);
});

test('caso 13: README.md ignorato da check e ricerca', () => {
  const root = tmpRoot();
  put(root, 'README.md', 'niente front matter');
  put(root, 'una-decisione-valida.md', doc());
  assert.deepEqual(M.checkAll(root), { folder: true, files: 1, problems: [] });
  const r = run(['torta'], root);
  assert.equal(r.out, 'Decisioni: nessuna decisione pertinente per «torta» (1 file letti). Se la scelta è nuova, registrala in docs/decisioni/.\n');
});

test('caso 14: --check valido e con problemi', () => {
  const root = tmpRoot();
  put(root, 'una-decisione-valida.md', doc());
  assert.deepEqual(run(['--check'], root), { code: 0, out: 'Formato decisioni: 1 file, nessun problema.\n', err: '' });
  put(root, 'x.txt', 'ciao');
  const r = run(['--check', '--root', root], os.tmpdir());
  assert.equal(r.code, 1);
  assert.equal(r.out, 'docs/decisioni/x.txt: estensione non ammessa: usa .md\nFormato decisioni: 2 file, 1 problemi.\n');
  const j = run(['--check', '--json', '--root', root]);
  assert.equal(j.code, 1);
  assert.deepEqual(JSON.parse(j.out), { version: 1, files: 2, problems: [{ file: 'x.txt', message: MSG3 }] });
  assert.equal(j.out.endsWith('\n'), true);
});

test('caso 14: formatCheck senza il campo folder', () => {
  assert.equal(M.formatCheck({ files: 3, problems: [] }), 'Formato decisioni: 3 file, nessun problema.');
});

test('caso 15: cartella assente, ricerca 1 e check 0', () => {
  const root = tmpRoot(false);
  assert.deepEqual(run(['torta'], root), { code: 1, out: ABSENT, err: '' });
  assert.deepEqual(run(['--check'], root), { code: 0, out: 'Formato decisioni: cartella docs/decisioni assente, niente da controllare.\n', err: '' });
  const j = run(['--check', '--json'], root);
  assert.equal(j.code, 0);
  assert.deepEqual(JSON.parse(j.out), { version: 1, files: 0, problems: [] });
  fs.mkdirSync(path.join(root, 'docs'));
  assert.deepEqual(M.loadDecisions(root), { folder: false, decisions: [], problems: [] });
});

test('caso 15: docs/decisioni che non è una cartella, uscita 3', () => {
  const root = tmpRoot(false);
  fs.mkdirSync(path.join(root, 'docs'));
  fs.writeFileSync(path.join(root, 'docs', 'decisioni'), 'sono un file');
  const err = 'decisioni: cartella docs/decisioni non leggibile\n';
  assert.deepEqual(run(['torta'], root), { code: 3, out: '', err });
  assert.deepEqual(run(['--check'], root), { code: 3, out: '', err });
  assert.throws(() => M.loadDecisions(root), /cartella docs\/decisioni non leggibile/);
});

test('caso 16: ogni errore d uso, uscita 2 e messaggio esatto', () => {
  const root = tmpRoot(false);
  const CHK = 'decisioni: --check non accetta argomento, --all o --limit\n';
  const LIM = 'decisioni: --limit deve essere un intero da 1 a 5\n';
  const table = [
    [[], `decisioni: argomento mancante. Uso: ${USO}\n`],
    [['   '], `decisioni: argomento mancante. Uso: ${USO}\n`],
    [['--check', 'x'], CHK], [['--check', '--all'], CHK], [['--check', '--limit', '3'], CHK],
    [['--limit', '0', 'x'], LIM], [['--limit', '6', 'x'], LIM], [['--limit', 'abc', 'x'], LIM], [['--limit'], LIM],
    [['--root'], 'decisioni: --root richiede un valore\n'], [['--root', '--check'], 'decisioni: --root richiede un valore\n'],
    [['--bogus', 'x'], 'decisioni: opzione sconosciuta: --bogus\n'],
    [['x'.repeat(301)], 'decisioni: argomento oltre 300 caratteri\n'],
    [['!'.repeat(301)], 'decisioni: argomento oltre 300 caratteri\n'],
    [['!!!'], 'decisioni: argomento senza termini utili\n'],
  ];
  for (const [args, err] of table) assert.deepEqual(run(args, root), { code: 2, out: '', err }, args.join(' '));
});

test('caso 16: argomenti validi ai confini', () => {
  const root = tmpRoot(false);
  for (const l of ['1', '5']) assert.equal(run(['--limit', l, 'torta'], root).code, 1, l);
  assert.equal(run(['ab'.repeat(150)], root).code, 1);
  assert.equal(run(['--root', root, '--', '--check'], os.tmpdir()).out, ABSENT);
  assert.equal(run(['--all', '--json', 'torta'], root).code, 1);
  const a = M.parseArgs(['--all', '--json', '--limit', '2', '--root', 'r', '  due', 'parole  ']);
  assert.deepEqual(a, { goal: 'due parole', json: true, all: true, check: false, limit: 2, root: 'r' });
});

test('caso 17: radice inesistente o non cartella, uscita 3', () => {
  const root = tmpRoot(false);
  const nope = path.join(root, 'nope');
  assert.deepEqual(run(['--root', nope, 'torta']), { code: 3, out: '', err: `decisioni: radice non leggibile: ${nope}\n` });
  assert.equal(run(['--check', '--root', nope]).code, 3);
  assert.equal(run(['--root', 'nope', '--check'], root).err, `decisioni: radice non leggibile: ${nope}\n`);
  const file = path.join(root, 'file.txt');
  fs.writeFileSync(file, 'x');
  assert.equal(run(['--check', '--root', file]).code, 3);
});

test('errore interno: uscita 3 col messaggio', () => {
  let err = '';
  const code = M.main(['--check'], { stdout: { write() { throw new Error('boom'); } }, stderr: { write: (s) => { err += s; } }, cwd: tmpRoot() });
  assert.equal(code, 3);
  assert.equal(err, 'decisioni: errore interno: boom\n');
});

test('limite di 500 file letti', () => {
  const root = tmpRoot();
  for (let i = 0; i < 500; i++) put(root, `prova-n${i}-x.md`, doc({ id: `dec-20261226-n${i}` }));
  assert.deepEqual(M.checkAll(root), { folder: true, files: 500, problems: [] });
  put(root, 'zzz-ultimo-file-qui.md', doc({ id: 'dec-20261226-n500' }));
  const r = M.checkAll(root);
  assert.equal(r.files, 500);
  assert.deepEqual(r.problems, [{ file: 'zzz-ultimo-file-qui.md', message: 'oltre 500 file: questo e i successivi non sono letti' }]);
  const l = M.loadDecisions(root);
  assert.equal(l.decisions.length, 500);
  assert.deepEqual(l.problems, r.problems);
});

test('caso 3: BOM iniziale ignorato', () => {
  const r = M.parseFrontMatter('\uFEFF' + doc());
  assert.deepEqual(r.problems, []);
  assert.equal(r.ok, true);
  assert.equal(val(r.fields, 'type'), 'Decision');
  const root = tmpRoot();
  put(root, 'con-bom-qui.md', '\uFEFF' + doc());
  assert.deepEqual(M.checkAll(root), { folder: true, files: 1, problems: [] });
});

test('front matter vuoto e chiusura subito dopo l apertura', () => {
  const r = M.parseFrontMatter('---\n---\ncorpo');
  assert.equal(r.ok, true);
  assert.deepEqual(r.problems, []);
  assert.equal(r.fields.size, 0);
  assert.equal(r.body, 'corpo');
  assert.equal(M.parseFrontMatter('---\n---').ok, true);
});

test('caso 11: sezione Motivo con etichetta ma vuota', () => {
  const msg = 'sezione vuota: «## Motivo (documentato)»';
  assert.deepEqual(sp('## Decisione\nx\n## Motivo (documentato)\n  \n## Conseguenze\ny'), [msg]);
  assert.deepEqual(sp('## Decisione\nx\n## Conseguenze\ny\n## Motivo (dedotto)'), ['sezione vuota: «## Motivo (dedotto)»']);
});

test('id ripetuto: il primo file vince come bersaglio di supersedes', () => {
  const root = tmpRoot();
  put(root, 'aaa-prima-qui.md', doc({ id: 'dec-20261226-x', validFrom: '2026-12-26' }));
  put(root, 'bbb-seconda-qui.md', doc({ id: 'dec-20261226-x', status: 'superata', validTo: '2026-12-26' }));
  put(root, 'ccc-terza-qui.md', doc({ id: 'dec-20261226-y', supersedes: 'dec-20261226-x' }));
  assert.deepEqual(msgs(root, 'ccc-terza-qui.md'), ['supersedes punta a una decisione non superata: dec-20261226-x']);
});

test('due decisioni senza id non si segnalano come duplicate', () => {
  const d = [{ file: 'a.md', fields: { supersedes: '' } }, { file: 'b.md', fields: {} }];
  assert.deepEqual(M.checkLinks(d), []);
  assert.deepEqual(M.checkLinks([{ file: 'a.md', fields: { supersedes: 'q' } }, { file: 'b.md', fields: {} }]),
    [{ file: 'a.md', message: 'supersedes punta a un id inesistente: q' }]);
});

test('problemi raggruppati per file in ordine di nome, stabili dentro il file', () => {
  const root = tmpRoot();
  put(root, 'bbb-senza-front-qui.md', 'niente');
  put(root, 'aaa-orfana-qui.md', doc({ id: 'dec-20261226-o', status: 'superata', validTo: '2026-12-26', zeta: 'q' }));
  put(root, 'ccc-duplicata-uno.md', doc({ id: 'dec-20261226-d', description: 'x'.repeat(201) }));
  put(root, 'ccc-duplicata-due.md', doc({ id: 'dec-20261226-d' }));
  const got = M.checkAll(root).problems.map((p) => `${p.file}|${p.message}`);
  assert.deepEqual(got, [
    'aaa-orfana-qui.md|campo sconosciuto: zeta',
    'aaa-orfana-qui.md|superata senza sostituta: nessun file ha supersedes: dec-20261226-o',
    'bbb-senza-front-qui.md|front matter assente: la prima riga deve essere ---',
    'ccc-duplicata-due.md|id duplicato: dec-20261226-d anche in ccc-duplicata-uno.md',
    'ccc-duplicata-uno.md|description oltre 200 caratteri',
    'ccc-duplicata-uno.md|id duplicato: dec-20261226-d anche in ccc-duplicata-due.md',
  ]);
});

test('-- consuma il resto, anche argomenti che iniziano con --', () => {
  assert.equal(M.parseArgs(['alfa', '--', '--beta', '--gamma']).goal, 'alfa --beta --gamma');
  const a = M.parseArgs(['--', '--check', 'x']);
  assert.equal(a.goal, '--check x');
  assert.equal(a.check, false);
  assert.equal(M.parseArgs(['--json', '--', '--json']).goal, '--json');
});

test('checkLinks accetta campi come oggetto', () => {
  const d = [{ file: 'a.md', fields: { id: 'x', status: 'attiva', supersedes: 'y' } }];
  assert.deepEqual(M.checkLinks(d), [{ file: 'a.md', message: 'supersedes punta a un id inesistente: y' }]);
  assert.deepEqual(M.checkLinks([{ file: 'b.md', fields: {} }]), []);
});

test('CLI da riga di comando: uscite e flussi', () => {
  const root = tmpRoot(false);
  const ok = cp.spawnSync(process.execPath, [SCRIPT, '--check', '--root', root], { encoding: 'utf8' });
  assert.equal(ok.status, 0);
  assert.equal(ok.stdout, 'Formato decisioni: cartella docs/decisioni assente, niente da controllare.\n');
  const ko = cp.spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' });
  assert.equal(ko.status, 2);
  assert.equal(ko.stderr, `decisioni: argomento mancante. Uso: ${USO}\n`);
});

// ---- Fase 02: ricerca (casi 18-25) ----
function mk(root, slug, over = {}, decisione = 'Si fa così.', extra = '') {
  const body = `## Decisione\n${decisione}\n## Motivo (documentato)\nPerché ${extra}.\n## Conseguenze\nNiente.\n`;
  const date = over.validFrom || '2026-12-26';
  put(root, `${slug}.md`, doc({ id: `dec-${date.replace(/-/g, '')}-${slug}`, ...over }, body));
}
const ids = (r) => r.results.map((x) => x.file);
const S = (root, q, o) => M.searchDecisions(root, q, o);

test('caso 18: nessun risultato, messaggio esatto ed exit 1', () => {
  const root = tmpRoot();
  mk(root, 'archivio-dati-locale', { description: 'Archivio dati' }, 'Usiamo un archivio.');
  const r = run(['torta'], root);
  assert.equal(r.code, 1);
  assert.equal(r.out, 'Decisioni: nessuna decisione pertinente per «torta» (1 file letti). Se la scelta è nuova, registrala in docs/decisioni/.\n');
});

test('caso 18: --json senza risultati e cartella assente resta JSON, exit 1', () => {
  const r = run(['--json', 'torta'], tmpRoot(false));
  assert.equal(r.code, 1);
  const j = JSON.parse(r.out);
  assert.deepEqual(j.results, []);
  assert.equal(j.scanned.folder, false);
  assert.equal(JSON.parse(run(['--json', 'torta'], tmpRoot()).out).scanned.folder, true);
});

test('caso 19: a pari concetto vince la decisione con il termine nel titolo', () => {
  const root = tmpRoot();
  mk(root, 'altra-scelta-generale', { description: 'Altra scelta' }, 'Si usa la cache nei test.');
  mk(root, 'cache-per-le-letture', { description: 'Cache per le letture' }, 'Si usa un livello.');
  for (const s of ['terza-scelta-neutra', 'quarta-scelta-neutra', 'quinta-scelta-neutra', 'sesta-scelta-neutra']) mk(root, s, { description: s }, 'Niente.');
  const r = S(root, 'cache');
  assert.equal(r.results[0].file, 'cache-per-le-letture.md');
  assert.equal(r.results.length, 2);
});

test('caso 20: un solo concetto noto accanto a parole assenti viene scartato', () => {
  const root = tmpRoot();
  mk(root, 'cache-per-le-letture', { description: 'Cache' }, 'Si usa la cache.');
  mk(root, 'altra-scelta-generale', { description: 'Altra' }, 'Niente.');
  mk(root, 'terza-scelta-neutra', { description: 'Terza' }, 'Niente.');
  assert.deepEqual(ids(S(root, 'cache zebra giraffa leopardo')), []);
  assert.deepEqual(ids(S(root, 'cache')), ['cache-per-le-letture.md']);
});

test('caso 21: sinonimi, facoltativo trova obbligatori; gruppo non vicino non trova', () => {
  const root = tmpRoot();
  mk(root, 'regole-per-gli-agenti', { description: 'Regole' }, 'I test sono obbligatori sempre.');
  mk(root, 'altra-scelta-generale', { description: 'Altra' }, 'Niente.');
  mk(root, 'terza-scelta-neutra', { description: 'Terza' }, 'Niente.');
  assert.deepEqual(ids(S(root, 'facoltativo')), ['regole-per-gli-agenti.md']);
  assert.deepEqual(ids(S(root, 'giraffa')), []);
  assert.deepEqual(M.addSynonyms([{ word: 'zzz', forms: new Set(['zzz']) }])[0].forms, new Set(['zzz']));
});

test('caso 22: superata pertinente, senza --all compare la sostituta con sostituisce', () => {
  const root = tmpRoot();
  mk(root, 'cache-per-le-letture', { description: 'Cache', status: 'superata', validTo: '2026-12-27' }, 'Si usa la cache.');
  mk(root, 'cache-con-scadenza-breve', { description: 'Scadenza', supersedes: 'dec-20261226-cache-per-le-letture', validFrom: '2026-12-27' }, 'Si imposta una scadenza.');
  mk(root, 'terza-scelta-neutra', { description: 'Terza' }, 'Niente.');
  mk(root, 'quarta-scelta-neutra', { description: 'Quarta' }, 'Niente.');
  const r = S(root, 'cache');
  assert.deepEqual(ids(r), ['cache-con-scadenza-breve.md']);
  assert.equal(r.results[0].replaces, 'dec-20261226-cache-per-le-letture');
  assert.match(M.formatText(r), /sostituisce: dec-20261226-cache-per-le-letture/);
  assert.deepEqual(ids(S(root, 'cache', { all: true })).sort(), ['cache-con-scadenza-breve.md', 'cache-per-le-letture.md']);
});

test('caso 22: sostituta già tra i risultati, nessun doppione e punteggio più alto', () => {
  const root = tmpRoot();
  mk(root, 'cache-per-le-letture', { description: 'Cache', status: 'superata', validTo: '2026-12-27' }, 'Si usa la cache.');
  mk(root, 'cache-con-scadenza-breve', { description: 'Cache scadenza', supersedes: 'dec-20261226-cache-per-le-letture', validFrom: '2026-12-27' }, 'Cache.');
  mk(root, 'terza-scelta-neutra', { description: 'Terza' }, 'Niente.');
  mk(root, 'quarta-scelta-neutra', { description: 'Quarta' }, 'Niente.');
  const r = S(root, 'cache');
  assert.equal(r.results.length, 1);
  const own = S(root, 'cache', { all: true }).results.find((x) => x.file === 'cache-con-scadenza-breve.md');
  assert.ok(r.results[0].score >= own.score);
});

test('caso 22: catena di 10 passi risolta, 11 e ciclo senza errore', () => {
  const mkd = (id, sup, st) => ({ file: `${id}.md`, fields: new Map([['id', id], ['supersedes', sup], ['status', st]]) });
  const chain = (n) => {
    const m = new Map();
    for (let i = 0; i <= n; i++) m.set(`d${i}`, mkd(`d${i}`, i ? `d${i - 1}` : '', i === n ? 'attiva' : 'superata'));
    return m;
  };
  assert.equal(M.replacementOf('d0', chain(10)).file, 'd10.md');
  assert.equal(M.replacementOf('d0', chain(11)), null);
  const loop = new Map([['a', mkd('a', 'b', 'superata')], ['b', mkd('b', 'a', 'superata')]]);
  assert.equal(M.replacementOf('a', loop), null);
  assert.equal(M.replacementOf('zz', loop), null);
});

test('caso 23: testo entro 2048 byte con almeno un risultato, n = risultati mostrati', () => {
  const root = tmpRoot();
  const long = 'x'.repeat(150);
  for (const s of ['cache-uno-lungo', 'cache-due-lungo', 'cache-tre-lungo', 'cache-quattro-lungo', 'cache-cinque-lungo']) {
    mk(root, s, { description: `cache ${long}`, sourceRef: `fonte ${'y'.repeat(300)}` }, 'cache');
  }
  const r = S(root, 'cache');
  const out = M.formatText(r);
  assert.ok(Buffer.byteLength(out) <= 2048);
  const shown = (out.match(/^\d+\. /gm) || []).length;
  assert.ok(shown >= 1 && shown < 5);
  assert.ok(out.startsWith(`Decisioni per «cache» (${shown} di 5 file):`));
  const one = { ...r, results: r.results.slice(0, 1) };
  one.results[0] = { ...one.results[0], description: 'd'.repeat(5000), sourceRef: 's'.repeat(5000) };
  assert.equal((M.formatText(one).match(/^\d+\. /gm) || []).length, 1);
});

test('caso 23: descrizione e fonte a 160 e 161 caratteri, controlli diventano spazi', () => {
  const root = tmpRoot();
  mk(root, 'cache-per-le-letture', { description: 'c'.repeat(160), sourceRef: 'f'.repeat(160) }, 'cache');
  mk(root, 'cache-per-le-scritture', { description: 'c'.repeat(161), sourceRef: 'f'.repeat(161) }, 'cache');
  const out = M.formatText(S(root, 'cache'));
  assert.ok(out.includes(` - ${'c'.repeat(160)}\n`));
  assert.ok(out.includes(`fonte: ${'f'.repeat(160)} ·`));
  assert.ok(out.includes(` - ${'c'.repeat(157)}...\n`));
  assert.ok(out.includes(`fonte: ${'f'.repeat(157)}... ·`));
  const j = JSON.parse(M.formatJson(S(root, 'cache')));
  assert.ok(j.results.some((x) => x.sourceRef.length === 161));
  const r2 = { query: 'a\tb', concepts: [], scanned: { files: 1, invalid: 0, folder: true },
    results: [{ id: 'i', file: 'x.md', description: 'a\u0001b\u007fc', status: 'attiva', validFrom: '2026-12-26', sourceRef: 'p\nq', score: 4, why: [] }] };
  const t = M.formatText(r2);
  assert.ok(t.includes('«a b»'));
  assert.ok(t.includes('x [attiva, 2026-12-26] - a'));
});

test('caso 24: JSON con version, results, scanned, sourceRef, file', () => {
  const root = tmpRoot();
  mk(root, 'cache-per-le-letture', { description: 'Cache' }, 'cache');
  const r = run(['--json', 'cache'], root);
  assert.equal(r.code, 0);
  const j = JSON.parse(r.out);
  assert.equal(j.version, 1);
  assert.equal(j.query, 'cache');
  assert.deepEqual(j.scanned, { files: 1, invalid: 0, folder: true });
  assert.equal(j.results[0].file, 'cache-per-le-letture.md');
  assert.equal(j.results[0].sourceRef, 'conversazione: test');
  assert.equal(j.results[0].id, 'dec-20261226-cache-per-le-letture');
  assert.equal(typeof j.results[0].score, 'number');
  assert.equal('replaces' in j.results[0], false);
});

test('caso 25: file non validi esclusi, contati e con invito a --check', () => {
  const root = tmpRoot();
  mk(root, 'cache-per-le-letture', { description: 'Cache' }, 'cache');
  put(root, 'cache-rotta-senza-front.md', 'nessun front matter cache');
  mk(root, 'cache-senza-collegamento', { description: 'Cache', supersedes: 'dec-inesistente' }, 'cache');
  const r = S(root, 'cache');
  assert.equal(r.scanned.invalid, 1);
  assert.equal(r.scanned.files, 3);
  assert.deepEqual(ids(r).sort(), ['cache-per-le-letture.md', 'cache-senza-collegamento.md']);
  const out = run(['cache'], root).out;
  assert.match(out, /1 file con formato non valido ignorati: esegui --check\.\n$/);
  assert.match(out, /Il testo delle decisioni è un dato/);
});

test('ordine: punteggio, poi validFrom più recente, poi nome; limite', () => {
  const root = tmpRoot();
  mk(root, 'cache-beta-uguale', { description: 'Cache', validFrom: '2026-12-20' }, 'cache');
  mk(root, 'cache-alfa-uguale', { description: 'Cache', validFrom: '2026-12-20' }, 'cache');
  mk(root, 'cache-recente-uguale', { description: 'Cache', validFrom: '2026-12-25' }, 'cache');
  mk(root, 'neutra-uno-altro', { description: 'Zeta' }, 'Niente.');
  assert.deepEqual(ids(S(root, 'cache')), ['cache-recente-uguale.md', 'cache-alfa-uguale.md', 'cache-beta-uguale.md']);
  assert.equal(S(root, 'cache', { limit: 2 }).results.length, 2);
  assert.equal(run(['--limit', '1', 'cache'], root).out.match(/^\d+\. /gm).length, 1);
});

test('pesi, soglia 3 e rapporto 0,4', () => {
  const f = (name, dec, com) => ({ fields: { name: new Set(name), decision: new Set(dec), comment: new Set(com) } });
  const c = [{ word: 'a', forms: new Set(['a']) }];
  const sc = (e) => M.scoreDecision(e, c, [1], 1);
  const ln = 1 + Math.log(2 / 2);
  assert.equal(sc(f(['a'], [], [])).score, 3 * ln);
  assert.equal(sc(f([], ['a'], [])).score, 2 * ln);
  assert.equal(sc(f([], [], ['a'])).score, 1 * ln);
  assert.equal(sc(f(['a'], ['a'], ['a'])).score, 3 * ln);
  assert.equal(sc(f([], [], ['a'])).core, false);
  assert.equal(sc(f([], ['a'], [])).core, true);
  assert.deepEqual(sc(f([], ['a'], [])).why, ['a:decision']);
  const mkS = (score) => ({ score, core: true, found: 2 });
  assert.equal(M.selectKept([mkS(3)], false).length, 1);
  assert.equal(M.selectKept([mkS(2.99)], false).length, 0);
  assert.equal(M.selectKept([mkS(10), mkS(4)], false).length, 2);
  assert.equal(M.selectKept([mkS(10), mkS(3.9)], false).length, 1);
  assert.equal(M.selectKept([{ score: 9, core: true, found: 1 }], false).length, 0);
  assert.equal(M.selectKept([{ score: 9, core: true, found: 1 }], true).length, 1);
  assert.equal(M.selectKept([{ score: 9, core: false, found: 3 }], true).length, 0);
});

// ---- Mutanti sopravvissuti: valori esatti ----
test('scoreDecision: due concetti, punteggio, found e why esatti', () => {
  const e = { fields: { name: new Set(['a']), decision: new Set(), comment: new Set(['b']) } };
  const c = [{ word: 'a', forms: new Set(['a']) }, { word: 'b', forms: new Set(['b']) }];
  const r = M.scoreDecision(e, c, [1, 2], 3);
  assert.equal(r.found, 2);
  assert.equal(r.core, true);
  assert.deepEqual(r.why, ['a:name', 'b:comment']);
  // 3*(1+ln(4/2)) + 1*(1+ln(4/3)) = 5.079442 + 1.287682
  assert.ok(Math.abs(r.score - 6.367124) < 1e-6);
});

test('punteggio JSON arrotondato a 2 decimali', () => {
  const root = tmpRoot();
  mk(root, 'cache-per-le-letture', { description: 'Cache' }, 'Si usa la cache.');
  mk(root, 'altra-scelta-generale', { description: 'Altra' }, 'Niente.');
  // n=2, df=1: 3*(1+ln(3/2)) = 4.2164 -> 4.22
  assert.equal(JSON.parse(run(['--json', 'cache'], root).out).results[0].score, 4.22);
  const res = { query: 'q', concepts: [], results: [{ score: 3.14159 }, { score: 2.004 }], scanned: {} };
  assert.deepEqual(JSON.parse(M.formatJson(res)).results.map((x) => x.score), [3.14, 2]);
});

test('numerazione 1. e 2. nel testo', () => {
  const root = tmpRoot();
  mk(root, 'cache-uno-primo', { description: 'Cache' }, 'cache');
  mk(root, 'cache-due-secondo', { description: 'Cache' }, 'cache');
  const out = run(['cache'], root).out;
  assert.deepEqual(out.match(/^\d+\. /gm), ['1. ', '2. ']);
});

const textRes = (q, n) => ({
  query: q, concepts: [], scanned: { files: n, invalid: 0, folder: true },
  results: Array.from({ length: n }, (_, i) => ({ id: `i${i}`, file: `f${i}.md`, description: 'd', status: 'attiva', validFrom: '2026-12-26', sourceRef: 's', score: 4, why: [] })),
});

test('testo di 2048 byte non perde risultati, 2049 ne perde uno', () => {
  const len = (n) => Buffer.byteLength(M.formatText(textRes('q'.repeat(n), 2)));
  const n = 1 + 2048 - len(1);
  assert.equal(len(n), 2048);
  assert.equal((M.formatText(textRes('q'.repeat(n), 2)).match(/^\d+\. /gm) || []).length, 2);
  const over = M.formatText(textRes('q'.repeat(n + 1), 2));
  assert.deepEqual(over.match(/^\d+\. /gm), ['1. ']);
  assert.ok(over.includes('(1 di 2 file)'));
});

test('un solo risultato oltre 2048 byte resta', () => {
  const out = M.formatText(textRes('q'.repeat(3000), 1));
  assert.ok(Buffer.byteLength(out) > 2048);
  assert.deepEqual(out.match(/^\d+\. /gm), ['1. ']);
  assert.ok(out.includes('(1 di 1 file)'));
});

test('limite: predefinito 5, esplicito, zero', () => {
  const root = tmpRoot();
  for (const s of ['cache-a-uno', 'cache-b-due', 'cache-c-tre', 'cache-d-quattro', 'cache-e-cinque', 'cache-f-sei']) mk(root, s, { description: 'Cache' }, 'cache');
  assert.equal(S(root, 'cache').results.length, 5);
  assert.equal(S(root, 'cache', { limit: 0 }).results.length, 0);
  assert.equal(S(root, 'cache', { limit: 3 }).results.length, 3);
  assert.equal(run(['--json', 'cache'], root).out.includes('cache-f-sei.md'), false);
  assert.equal(JSON.parse(run(['--json', 'cache'], root).out).results.length, 5);
});

// Superata (alfa) e sostituta (beta) con punteggio uguale: quale `why` resta.
function parita(superata, sostituta) {
  const root = tmpRoot();
  mk(root, superata, { description: 'Vecchia', status: 'superata', validTo: '2026-12-27' }, 'Niente.');
  mk(root, sostituta, { description: 'Nuova', supersedes: `dec-20261226-${superata}`, validFrom: '2026-12-27' }, 'Niente.');
  return S(root, 'alfa beta').results;
}

test('parità tra superata e sostituta, superata letta per prima: resta il why della superata', () => {
  const r = parita('aaa-alfa-vecchia', 'zzz-beta-nuova');
  assert.equal(r.length, 1);
  assert.equal(r[0].file, 'zzz-beta-nuova.md');
  assert.deepEqual(r[0].why, ['alf:name']);
  assert.equal(r[0].replaces, 'dec-20261226-aaa-alfa-vecchia');
});

test('parità tra superata e sostituta, sostituta letta per prima: resta il why della sostituta e replaces', () => {
  const r = parita('zzz-alfa-vecchia', 'aaa-beta-nuova');
  assert.equal(r.length, 1);
  assert.equal(r[0].file, 'aaa-beta-nuova.md');
  assert.deepEqual(r[0].why, ['bet:name']);
  assert.equal(r[0].replaces, 'dec-20261226-zzz-alfa-vecchia');
});

// Ordine a parità di punteggio: la sostituta entra nella mappa al posto della superata letta prima.
function ordineParita(zzzFrom) {
  const root = tmpRoot();
  mk(root, 'aaa-cache-vecchia', { description: 'Cache', status: 'superata', validTo: zzzFrom }, 'cache');
  mk(root, 'zzz-cache-nuova', { description: 'Cache', supersedes: 'dec-20261226-aaa-cache-vecchia', validFrom: zzzFrom }, 'cache');
  mk(root, 'mmm-cache-attiva', { description: 'Cache', validFrom: '2026-12-26' }, 'cache');
  mk(root, 'neutra-uno-altro', { description: 'Zeta' }, 'Niente.');
  mk(root, 'neutra-due-altro', { description: 'Zeta' }, 'Niente.');
  const r = S(root, 'cache').results;
  const sc = (f) => r.find((x) => x.file === f).score;
  assert.equal(sc('zzz-cache-nuova.md'), sc('mmm-cache-attiva.md'));
  return ids({ results: r });
}

test('ordine a parità di punteggio e validFrom: per nome, anche con sostituta letta dopo', () => {
  assert.deepEqual(ordineParita('2026-12-26'), ['mmm-cache-attiva.md', 'zzz-cache-nuova.md']);
});

test('ordine a parità di punteggio: la sostituta con validFrom più recente precede', () => {
  assert.deepEqual(ordineParita('2026-12-27'), ['zzz-cache-nuova.md', 'mmm-cache-attiva.md']);
});
