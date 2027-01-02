'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const cmp = require('../tools/static-analysis/lint-compare.cjs');
const lint = require('../tools/static-analysis/lint.cjs');
const { put, tmpDir } = require('./helpers/lint-fixture.cjs');

const entry = (id, line = 1, rule = 'r', p = 'a.js') => ({ id, rule, severity: 'media', path: p, line, message: 'm' });
const ids = list => list.map(e => e.id);
const REASON = 'motivo scritto per il caso di prova';

function git(root, ...args) {
  const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: root, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}

function repo(files) {
  const root = tmpDir('lint-compare-');
  git(root, 'init', '-q');
  for (const [name, text] of Object.entries(files)) {
    put(root, name, text);
  }
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'base');
  return { root, base: git(root, 'rev-parse', 'HEAD') };
}

// Analizzatore finto: ogni riga che contiene BAD è un problema della regola r, FATAL della regola fatal.
function fakeAnalyze(root, sent, o = {}) {
  const found = [];
  for (const s of sent) {
    s.text.split('\n').forEach((line, i) => {
      if (line.includes('BAD')) found.push({ path: s.path, ruleId: 'r', line: i + 1, column: 1, message: 'm' });
      if (line.includes('FATAL')) found.push({ path: s.path, ruleId: 'fatal', line: i + 1, column: 1, message: 'm' });
    });
  }
  const texts = Object.fromEntries(sent.map(s => [s.path, s.text]));
  return { status: 'ok', findings: lint.fingerprint([...found, ...(o.fatal || [])], texts) };
}
const opts = { analyzeSent: fakeAnalyze, readFiles: lint.readFiles };
const run = (root, files, base, extra = {}) => cmp.compare(root, files, base, { ...opts, ...extra });
const putExceptions = (root, entries) => put(root, '.caronte/lint/eslint-exceptions.json', JSON.stringify({ version: 1, entries }));

test('classify caso 1: problema non presente alla base su una riga uguale a quella della base', () => {
  const r = cmp.classify([entry('a', 5), entry('b', 6)], [entry('a', 5)], []);
  assert.deepEqual(ids(r.new), ['b']);
  assert.deepEqual(ids(r.old), ['a']);
  assert.deepEqual(r.fixed, []);
  assert.deepEqual(r.excepted, []);
});

test('classify caso 2: problema spostato di riga resta vecchio; corretto finisce in fixed', () => {
  const r = cmp.classify([entry('a', 40)], [entry('a', 3), entry('gone', 4)], []);
  assert.deepEqual(ids(r.old), ['a']);
  assert.equal(r.old[0].line, 40);
  assert.deepEqual(ids(r.fixed), ['gone']);
  assert.deepEqual(r.new, []);
});

test('classify caso 3: base vuota, tutto nuovo', () => {
  const r = cmp.classify([entry('a'), entry('b')], [], []);
  assert.deepEqual(ids(r.new), ['a', 'b']);
  assert.deepEqual([r.old, r.fixed, r.excepted], [[], [], []]);
});

test('classify caso 13: fatal sempre nuovo, anche se nella base e con eccezione', () => {
  const f = entry('fatal:a.js', 1, 'fatal');
  const ex = [{ id: f.id, rule: 'fatal', path: 'a.js', reason: REASON }];
  const r = cmp.classify([f], [f], ex);
  assert.deepEqual(ids(r.new), ['fatal:a.js']);
  assert.deepEqual([r.old, r.excepted, r.fixed], [[], [], []]);
});

test('classify caso 19: l eccezione vale prima di old e porta il motivo', () => {
  const e = entry('a', 2);
  const r = cmp.classify([e], [e], [{ id: 'a', rule: 'r', path: 'a.js', reason: REASON }]);
  assert.deepEqual(r.old, []);
  assert.deepEqual(r.new, []);
  assert.deepEqual(r.excepted, [{ ...e, reason: REASON }]);
});

test('classify caso 20: eccezione con id, regola o percorso diversi non vale', () => {
  const e = entry('a', 2);
  for (const ex of [{ id: 'x', rule: 'r', path: 'a.js' }, { id: 'a', rule: 'q', path: 'a.js' }, { id: 'a', rule: 'r', path: 'b.js' }]) {
    const r = cmp.classify([e], [], [{ ...ex, reason: REASON }]);
    assert.deepEqual(ids(r.new), ['a'], JSON.stringify(ex));
    assert.deepEqual(r.excepted, []);
  }
});

test('classify: eccezione su un problema nuovo lo mette in excepted; eccezione senza elenco', () => {
  const r = cmp.classify([entry('a')], [], [{ id: 'a', rule: 'r', path: 'a.js', reason: REASON }]);
  assert.deepEqual(ids(r.excepted), ['a']);
  assert.deepEqual(r.new, []);
  assert.deepEqual(ids(cmp.classify([entry('a')], []).new), ['a']);
});

test('readExceptions: file assente, JSON non valido, forma non valida', () => {
  const root = tmpDir('lint-compare-');
  assert.deepEqual(cmp.readExceptions(root), { entries: [], errors: [] });
  put(root, '.caronte/lint/eslint-exceptions.json', '{rotto');
  assert.deepEqual(cmp.readExceptions(root).errors, ['.caronte/lint/eslint-exceptions.json: JSON non valido']);
  put(root, '.caronte/lint/eslint-exceptions.json', '{"entries":5}');
  assert.deepEqual(cmp.readExceptions(root).errors, ['.caronte/lint/eslint-exceptions.json: atteso un elenco di voci']);
  put(root, '.caronte/lint/eslint-exceptions.json', 'null');
  assert.equal(cmp.readExceptions(root).errors.length, 1);
  fs.rmSync(path.join(root, '.caronte/lint/eslint-exceptions.json'));
  fs.mkdirSync(path.join(root, '.caronte/lint/eslint-exceptions.json'));
  assert.match(cmp.readExceptions(root).errors[0], /non leggibile \(EISDIR\)/);
});

test('readExceptions caso 4: voce senza campi e motivo di 19 caratteri rifiutati, 20 accettato; elenco nudo ammesso', () => {
  const root = tmpDir('lint-compare-');
  const ok = { id: 'a', rule: 'r', path: 'a.js', reason: 'x'.repeat(20) };
  putExceptions(root, [ok, { id: 'b', rule: 'r', path: 'a.js' }, { ...ok, id: 'c', reason: 'x'.repeat(19) },
    { ...ok, id: 'd', reason: ' ' + 'x'.repeat(18) + '  ' }, { ...ok, id: 'e', path: '  ' }, 7, null]);
  const r = cmp.readExceptions(root);
  assert.deepEqual(ids(r.entries), ['a']);
  assert.deepEqual(r.errors, [
    '.caronte/lint/eslint-exceptions.json: voce 2 senza id, rule, path o reason',
    '.caronte/lint/eslint-exceptions.json: motivo sotto 20 caratteri: c',
    '.caronte/lint/eslint-exceptions.json: motivo sotto 20 caratteri: d',
    '.caronte/lint/eslint-exceptions.json: voce 5 senza id, rule, path o reason',
    '.caronte/lint/eslint-exceptions.json: voce 6 senza id, rule, path o reason',
    '.caronte/lint/eslint-exceptions.json: voce 7 senza id, rule, path o reason',
  ]);
  put(root, '.caronte/lint/eslint-exceptions.json', JSON.stringify([{ ...ok, reason: `  ${ok.reason}  ` }]));
  assert.deepEqual(cmp.readExceptions(root), { entries: [ok], errors: [] });
});

test('le eccezioni del repository sono valide e corrispondono a baseline o snapshot fissati', () => {
  const root = path.join(__dirname, '..');
  const { entries, errors } = cmp.readExceptions(root);
  assert.deepEqual(errors, []);
  assert.equal(entries.length, 22);
  const baseline = JSON.parse(fs.readFileSync(path.join(root, '.caronte/lint/eslint-baseline.json'), 'utf8')).entries;
  for (const ex of entries) {
    if (ex.sha256) {
      assert.equal(require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(root, ex.path))).digest('hex'), ex.sha256);
      continue;
    }
    const found = baseline.find(b => b.id === ex.id);
    assert.ok(found, ex.id);
    assert.deepEqual([found.rule, found.path], [ex.rule, ex.path], ex.id);
  }
});

test('baseTexts: testo alla base, file assente vuoto, rinomina con il vecchio percorso', () => {
  const { root, base } = repo({ 'a.js': 'uno\n', 'old.js': 'contenuto che resta uguale\nsecondo rigo\n', 'src/c.js': 'c\n' });
  git(root, 'mv', 'old.js', 'new.js');
  put(root, 'a.js', 'cambiato\n');
  put(root, 'nuovo.js', 'x\n');
  const r = cmp.baseTexts(root, base, ['a.js', 'new.js', 'nuovo.js', 'src/c.js']);
  assert.deepEqual(r, [
    { path: 'a.js', text: 'uno\n' },
    { path: 'new.js', text: 'contenuto che resta uguale\nsecondo rigo\n' },
    { path: 'nuovo.js', text: '' },
    { path: 'src/c.js', text: 'c\n' },
  ]);
});

test('baseTexts caso 18: base assente dal repository', () => {
  const { root } = repo({ 'a.js': 'x\n' });
  const missing = 'a'.repeat(40);
  assert.deepEqual(cmp.baseTexts(root, missing, ['a.js']), { reason: `base ${missing} non trovata nel repository; esegui git fetch` });
});

test('baseTexts: git non eseguibile', () => {
  const spawn = () => ({ error: Object.assign(new Error('x'), { code: 'ENOENT' }) });
  assert.deepEqual(cmp.baseTexts('/r', 'b', ['a.js'], spawn), { reason: 'git non disponibile: ENOENT' });
  assert.deepEqual(cmp.baseTexts('/r', 'b', [], () => ({ error: new Error('boom') })), { reason: 'git non disponibile: boom' });
});

test('baseTexts: la rinomina si legge dall uscita -z, anche con percorsi con spazi', () => {
  const calls = [];
  const spawn = (cmd, args) => {
    calls.push(args.join(' '));
    if (args[0] === 'diff') return { status: 0, stdout: 'M\0m.js\0R100\0vecchio nome.js\0nuovo nome.js\0A\0z.js\0' };
    return { status: 0, stdout: `T:${args[1]}` };
  };
  const r = cmp.baseTexts('/r', 'b', ['nuovo nome.js', 'm.js'], spawn);
  assert.deepEqual(r.map(x => x.text), ['T:b:vecchio nome.js', 'T:b:m.js']);
  assert.equal(calls[0], 'diff -M --name-status -z b --');
});

test('compare caso 1: una seconda occorrenza di una riga identica è nuova', () => {
  const { root, base } = repo({ 'a.js': 'BAD\nok\n' });
  put(root, 'a.js', 'BAD\nok\nBAD\n');
  const r = run(root, ['a.js'], base);
  assert.equal(r.status, 'ok');
  assert.equal(r.result.new.length, 1);
  assert.equal(r.result.new[0].line, 3);
  assert.equal(r.result.old.length, 1);
});

test('compare caso 2: problema spostato è vecchio e corretto è fixed', () => {
  const { root, base } = repo({ 'a.js': 'x\nBAD\nBAD two\n' });
  put(root, 'a.js', 'a\nb\nBAD\n');
  const r = run(root, ['a.js'], base).result;
  assert.deepEqual([r.new.length, r.old.length, r.fixed.length], [0, 1, 1]);
  assert.equal(r.old[0].line, 3);
  assert.equal(r.fixed[0].line, 3);
});

test('compare caso 3: file nuovo, tutto nuovo; i testi sono gli hash dei file attuali', () => {
  const { root, base } = repo({ 'a.js': 'ok\n' });
  put(root, 'n.js', 'BAD\nBAD\n');
  const r = run(root, ['a.js', 'n.js'], base);
  assert.equal(r.result.new.length, 2);
  assert.deepEqual(r.result.files, ['a.js', 'n.js']);
  assert.deepEqual(r.result.texts, {
    'a.js': require('node:crypto').createHash('sha256').update('ok\n').digest('hex'),
    'n.js': require('node:crypto').createHash('sha256').update('BAD\nBAD\n').digest('hex'),
  });
  assert.deepEqual(Object.keys(r.result), ['files', 'texts', 'new', 'old', 'fixed', 'excepted']);
});

test('compare caso 13: file non leggibile è fatal e nuovo', () => {
  const { root, base } = repo({ 'a.js': 'ok\n' });
  const r = run(root, ['a.js', 'manca.js'], base).result;
  assert.deepEqual(r.new.map(e => [e.rule, e.path]), [['fatal', 'manca.js']]);
  assert.deepEqual(Object.keys(r.texts), ['a.js']);
});

test('compare caso 17: file rinominato mantiene i problemi vecchi', () => {
  const { root, base } = repo({ 'old.js': 'BAD\nuna riga abbastanza lunga\nancora un altro rigo\n' });
  git(root, 'mv', 'old.js', 'new.js');
  const r = run(root, ['new.js'], base).result;
  assert.deepEqual([r.new.length, r.old.length, r.fixed.length], [0, 1, 0]);
  assert.equal(r.old[0].path, 'new.js');
});

test('compare caso 18: base assente, non eseguito', () => {
  const { root } = repo({ 'a.js': 'x\n' });
  const base = 'b'.repeat(40);
  assert.deepEqual(run(root, ['a.js'], base), { status: 'non eseguito', reason: `base ${base} non trovata nel repository; esegui git fetch` });
});

test('compare casi 19 e 20: eccezione prima di old, eccezione con percorso diverso non vale', () => {
  const { root, base } = repo({ 'a.js': 'BAD\n' });
  const [e] = fakeAnalyze(root, [{ path: 'a.js', text: 'BAD\n' }]).findings;
  putExceptions(root, [{ id: e.id, rule: 'r', path: 'a.js', reason: REASON }]);
  const r = run(root, ['a.js'], base).result;
  assert.deepEqual([r.excepted.length, r.old.length, r.new.length], [1, 0, 0]);
  assert.equal(r.excepted[0].reason, REASON);
  putExceptions(root, [{ id: e.id, rule: 'r', path: 'b.js', reason: REASON }]);
  const other = run(root, ['a.js'], base).result;
  assert.deepEqual([other.excepted.length, other.old.length], [0, 1]);
});

test('compare: eccezioni non valide e analizzatore non eseguito fermano il confronto', () => {
  const { root, base } = repo({ 'a.js': 'x\n' });
  putExceptions(root, [{ id: 'a', rule: 'r', path: 'a.js', reason: 'corto' }]);
  const bad = run(root, ['a.js'], base);
  assert.equal(bad.status, 'non eseguito');
  assert.match(bad.reason, /motivo sotto 20 caratteri: a/);
  fs.rmSync(path.join(root, '.caronte'), { recursive: true });
  const down = () => ({ status: 'non eseguito', reason: 'giù' });
  assert.deepEqual(run(root, ['a.js'], base, { analyzeSent: down }), { status: 'non eseguito', reason: 'giù' });
  let n = 0;
  const second = (r, sent, o) => (++n === 2 ? down() : fakeAnalyze(r, sent, o));
  assert.deepEqual(run(root, ['a.js'], base, { analyzeSent: second }), { status: 'non eseguito', reason: 'giù' });
});

test('compare: l analisi della base non riceve i fatal della versione corrente', () => {
  const { root, base } = repo({ 'a.js': 'x\n' });
  const seen = [];
  const spy = (r, sent, o) => {
    seen.push({ sent: sent.map(s => s.path), fatal: o.fatal.length });
    return fakeAnalyze(r, sent, o);
  };
  run(root, ['a.js', 'manca.js'], base, { analyzeSent: spy });
  assert.deepEqual(seen, [{ sent: ['a.js'], fatal: 1 }, { sent: ['a.js', 'manca.js'], fatal: 0 }]);
});

test('compare: eccezioni lette da un altro file (ruff-exceptions.json)', () => {
  const other = '.caronte/lint/ruff-exceptions.json';
  const { root, base } = repo({ 'a.py': 'x\n' });
  put(root, 'a.py', 'BAD\n');
  const first = run(root, ['a.py'], base, { exceptions: other });
  assert.equal(first.status, 'ok');
  const found = first.result.new[0];
  assert.ok(found);
  put(root, other, JSON.stringify({ version: 1, entries: [{ id: found.id, rule: found.rule, path: found.path, reason: REASON }] }));
  const valid = run(root, ['a.py'], base, { exceptions: other });
  assert.deepEqual([valid.result.new.length, ids(valid.result.excepted)], [0, [found.id]]);
  // il file di ESLint non conta quando si legge quello di Ruff
  putExceptions(root, [{ id: 'z', rule: 'r', path: 'a.py', reason: 'corto' }]);
  assert.equal(run(root, ['a.py'], base, { exceptions: other }).status, 'ok');
  put(root, other, '{rotto');
  const broken = run(root, ['a.py'], base, { exceptions: other });
  assert.equal(broken.status, 'non eseguito');
  assert.match(broken.reason, /^\.caronte\/lint\/ruff-exceptions\.json: JSON non valido/);
  assert.ok(!broken.reason.includes('eslint-exceptions'));
  put(root, other, JSON.stringify({ version: 1, entries: [{ id: 'a', rule: 'r', path: 'a.py', reason: 'corto' }] }));
  const short = run(root, ['a.py'], base, { exceptions: other });
  assert.equal(short.status, 'non eseguito');
  assert.match(short.reason, /ruff-exceptions\.json: motivo sotto 20 caratteri: a/);
});


test('eccezione vincolata ai byte: mutazioni e fatal non sono eccepiti', () => {
  const { root, base } = repo({ 'a.js': 'ok\n' });
  const original = 'BAD\nunchanged\n';
  put(root, 'a.js', original);
  const [e] = fakeAnalyze(root, [{ path: 'a.js', text: original }]).findings;
  const hash = require('node:crypto').createHash('sha256').update(original).digest('hex');
  const ex = { id: e.id, rule: e.rule, path: e.path, reason: REASON, sha256: hash };
  putExceptions(root, [ex]);
  assert.equal(run(root, ['a.js'], base).result.excepted.length, 1);
  put(root, 'a.js', original + 'other\n');
  assert.equal(run(root, ['a.js'], base).result.new.length, 1);
  fs.writeFileSync(path.join(root, 'a.js'), Buffer.concat([Buffer.from(original), Buffer.from([255])]));
  assert.equal(run(root, ['a.js'], base).result.new.length, 1);
  put(root, 'a.js', original + 'FATAL\n');
  const r = run(root, ['a.js'], base).result;
  assert.equal(r.excepted.length, 0);
  assert.ok(r.new.some(f => f.rule === 'fatal'));
  for (const invalid of ['', 'a'.repeat(63), 'G'.repeat(64), null, 4]) {
    putExceptions(root, [{ ...ex, sha256: invalid }]);
    assert.match(run(root, ['a.js'], base).reason, /sha256 non valido/);
  }
});
