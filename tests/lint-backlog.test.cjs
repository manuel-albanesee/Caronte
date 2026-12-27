'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const backlog = require('../tools/static-analysis/lint-backlog.cjs');
const rules = require('../tools/static-analysis/eslint-rules.cjs');
const { PINNED } = require('../tools/static-analysis/lint-tools.cjs');
const { put, tmpDir, git } = require('./helpers/lint-fixture.cjs');

const LINT = path.join(__dirname, '..', 'tools', 'static-analysis', 'lint.cjs');
const BASE = '.caronte/lint/eslint-baseline.json';
const EXC = '.caronte/lint/eslint-exceptions.json';
const TOOL = `eslint@${PINNED.eslint}`;
const SHA = rules.rulesSha256();
const entry = (id, severity, file, line = 1) => ({ id, rule: 'r', severity, path: file, line, message: 'm' });
const list = entries => ({ version: 1, analyzer: 'eslint', tool: TOOL, rulesSha256: SHA, files: 1, entries });
const expected = { tool: TOOL, rulesSha256: SHA, since: rules.RULES_SINCE };
const shape = gs => gs.map(g => `${g.severity}:${g.path}:${g.entries.map(e => e.id).join('+')}`);
const full = (n, m, a, b, c) => `Analisi statica: ${n} problemi esistenti in ${m} file (alta ${a}, media ${b}, bassa ${c}), elenco in .caronte/lint/eslint-baseline.json. Per correggerli a piccoli gruppi, dai più gravi, con test e commit separati, lancia /correggi-lint. Se non lo lanci, si correggono quando uno sviluppo tocca quei file.`;
const OBSOLETE = 'Analisi statica: elenco generato con altre regole o versione; esegui node tools/static-analysis/lint.cjs scan.';
const readBase = root => JSON.parse(fs.readFileSync(path.join(root, BASE), 'utf8'));

const GROUP_CASES = [
  ['più voci prima, poi percorso', [entry('1', 'alta', 'a.cjs'), entry('2', 'alta', 'b.cjs'), entry('3', 'alta', 'b.cjs')], [], 2, ['alta:b.cjs:2+3', 'alta:a.cjs:1']],
  ['parità di voci: percorso', [entry('1', 'alta', 'b.cjs'), entry('2', 'alta', 'a.cjs')], [], 5, ['alta:a.cjs:2', 'alta:b.cjs:1']],
  ['gravità prima del conteggio', [entry('1', 'bassa', 'a.cjs'), entry('2', 'bassa', 'a.cjs'), entry('3', 'media', 'b.cjs'), entry('4', 'alta', 'c.cjs')], [], 5, ['alta:c.cjs:4', 'media:b.cjs:3', 'bassa:a.cjs:1+2']],
  ['max 1 divide', [entry('1', 'alta', 'a.cjs'), entry('2', 'alta', 'a.cjs'), entry('3', 'alta', 'b.cjs')], [], 1, ['alta:a.cjs:1', 'alta:a.cjs:2', 'alta:b.cjs:3']],
  ['max pari alle voci: un gruppo', [entry('1', 'alta', 'a.cjs'), entry('2', 'alta', 'a.cjs')], [], 2, ['alta:a.cjs:1+2']],
  ['max avanzo', [entry('1', 'alta', 'a.cjs'), entry('2', 'alta', 'a.cjs'), entry('3', 'alta', 'a.cjs')], [], 2, ['alta:a.cjs:1+2', 'alta:a.cjs:3']],
  ['eccezioni escluse', [entry('1', 'alta', 'a.cjs'), entry('2', 'alta', 'a.cjs')], [{ id: '1' }], 5, ['alta:a.cjs:2']],
  ['solo eccezioni: nessun gruppo', [entry('1', 'alta', 'a.cjs')], [{ id: '1' }], 5, []],
  ['elenco vuoto', [], [], 5, []],
];
for (const [name, entries, exceptions, max, want] of GROUP_CASES) {
  test(`groups: ${name}`, () => assert.deepEqual(shape(backlog.groups(list(entries), exceptions, max)), want));
}

test('groups: max predefinito 5', () => {
  const six = [1, 2, 3, 4, 5, 6].map(i => entry(String(i), 'alta', 'a.cjs'));
  assert.deepEqual(backlog.groups(list(six), []).map(g => g.entries.length), [5, 1]);
  assert.deepEqual(Object.keys(backlog.groups(list(six), [])[0]), ['severity', 'path', 'entries']);
});

const E3 = [entry('1', 'alta', 'a.cjs'), entry('2', 'media', 'a.cjs'), entry('3', 'bassa', 'b.cjs')];
const NOTICE_CASES = [
  ['seen assente', E3, [], undefined, full(3, 2, 1, 1, 1)],
  ['conteggio maggiore', E3, [], { count: 2, rulesSha256: SHA }, full(3, 2, 1, 1, 1)],
  ['conteggio uguale', E3, [], { count: 3, rulesSha256: SHA }, ''],
  ['conteggio sceso', E3, [], { count: 4, rulesSha256: SHA }, ''],
  ['regole diverse', E3, [], { count: 3, rulesSha256: 'x' }, full(3, 2, 1, 1, 1)],
  ['eccezioni escluse dal conteggio', E3, [{ id: '1' }], { count: 3, rulesSha256: SHA }, ''],
  ['eccezioni escluse dal testo', E3, [{ id: '1' }], undefined, full(2, 2, 0, 1, 1)],
  ['nessuna voce', [], [], undefined, ''],
  ['tutte con eccezione', [entry('1', 'alta', 'a.cjs')], [{ id: '1' }], undefined, ''],
];
for (const [name, entries, exceptions, seen, want] of NOTICE_CASES) {
  test(`noticeText: ${name}`, () => {
    const r = backlog.noticeText(list(entries), exceptions, expected, seen);
    assert.equal(r.text, want);
    assert.deepEqual(r.record, { count: entries.filter(e => !exceptions.some(x => x.id === e.id)).length, rulesSha256: SHA });
  });
}

test('noticeText: elenco obsoleto per strumento o regole, anche se già visto', () => {
  const seen = { count: 3, rulesSha256: SHA };
  assert.equal(backlog.noticeText({ ...list(E3), tool: 'eslint@0' }, [], expected, seen).text, OBSOLETE);
  assert.equal(backlog.noticeText({ ...list(E3), rulesSha256: 'old' }, [], expected, undefined).text, OBSOLETE);
  assert.equal(backlog.noticeText(list(E3), [], { ...expected, tool: 'altro' }, undefined).text, OBSOLETE);
  assert.equal(backlog.noticeText(list(E3), [], { ...expected, rulesSha256: 'altro' }, undefined).text, OBSOLETE);
});

test('testsFor: git grep, esito non zero, file di test', () => {
  const calls = [];
  const spawn = (cmd, args, o) => { calls.push({ cmd, args, cwd: o.cwd }); return { status: 0, stdout: 'tests/b.test.cjs\ntests/a.test.cjs\n' }; };
  assert.deepEqual(backlog.testsFor('/r', 'tools\\static-analysis\\lint-compare.cjs', spawn), ['tests/a.test.cjs', 'tests/b.test.cjs']);
  assert.deepEqual(calls, [{ cmd: 'git', args: ['grep', '-l', '-F', 'lint-compare', '--', 'tests/', 'test/'], cwd: '/r' }]);
  assert.deepEqual(backlog.testsFor('/r', 'x.cjs', () => ({ status: 1, stdout: 'tests/a.test.cjs\n' })), []);
  assert.deepEqual(backlog.testsFor('/r', 'tests/x.test.cjs', () => assert.fail('nessuna ricerca')), ['tests/x.test.cjs']);
});

test('testsFor: repository Git temporaneo, spawn predefinito', () => {
  const root = tmpDir('lint-tests-for-');
  put(root, 'tests/lint-compare.test.cjs', "// richiama lint-compare\n");
  put(root, 'tests/altro.test.cjs', "// nessun riferimento\n");
  git(root, 'init', '-q');
  git(root, 'add', 'tests');
  const found = backlog.testsFor(root, 'tools/static-analysis/lint-compare.cjs');
  assert.ok(found.includes('tests/lint-compare.test.cjs'));
  assert.ok(!found.includes('tests/altro.test.cjs'));
});

test('groups: parità di voci ordinata per percorso, conteggi diversi prima', () => {
  const tie = [entry('1', 'alta', 'c.cjs'), entry('2', 'alta', 'a.cjs'), entry('3', 'alta', 'b.cjs')];
  assert.deepEqual(shape(backlog.groups(list(tie), [], 5)), ['alta:a.cjs:2', 'alta:b.cjs:3', 'alta:c.cjs:1']);
  const mixed = [entry('1', 'alta', 'c.cjs'), entry('2', 'alta', 'b.cjs'), entry('3', 'alta', 'b.cjs'), entry('4', 'alta', 'a.cjs')];
  assert.deepEqual(shape(backlog.groups(list(mixed), [], 5)), ['alta:b.cjs:2+3', 'alta:a.cjs:4', 'alta:c.cjs:1']);
});

function pruneRoot(entries, exceptions, files = ['a.cjs', 'b.cjs']) {
  const root = tmpDir('lint-backlog-');
  for (const f of files) put(root, f, 'x');
  put(root, BASE, JSON.stringify(list(entries)));
  if (exceptions) put(root, EXC, JSON.stringify({ version: 1, entries: exceptions }));
  return root;
}
const analyzeWith = (ids, seen = []) => (root, files) => { seen.push(files); return { status: 'ok', findings: ids.map(id => ({ id })) }; };

test('prune: toglie le sparite, conserva intestazione e analizza solo i file noti', () => {
  const root = pruneRoot([entry('1', 'alta', 'a.cjs'), entry('2', 'alta', 'b.cjs'), entry('3', 'alta', 'gone.cjs')], [{ id: 'e1', rule: 'r', path: 'c.cjs', reason: 'x' }], ['a.cjs', 'b.cjs', 'c.cjs', 'altro.cjs']);
  const seen = [];
  const r = backlog.prune(root, { analyze: analyzeWith(['1', 'e1'], seen) });
  assert.deepEqual(seen, [['a.cjs', 'b.cjs', 'c.cjs']]);
  assert.equal(r.status, 'ok');
  assert.equal(r.removed, 2);
  assert.deepEqual(r.entries.map(e => e.id), ['1']);
  assert.deepEqual(r.unused, []);
  const disk = readBase(root);
  assert.deepEqual(disk.entries.map(e => e.id), ['1']);
  assert.deepEqual([disk.version, disk.tool, disk.rulesSha256, disk.analyzer], [1, TOOL, SHA, 'eslint']);
  assert.deepEqual(fs.readdirSync(path.dirname(path.join(root, BASE))).sort(), ['eslint-baseline.json', 'eslint-exceptions.json']);
  assert.ok(fs.readFileSync(path.join(root, BASE), 'utf8').endsWith('}\n'));
});

test('prune: file cancellato, eccezioni non usate segnalate e non cancellate', () => {
  const exceptions = [{ id: 'e1', rule: 'r', path: 'a.cjs', reason: 'x' }, { id: 'e2', rule: 'r', path: 'gone.cjs', reason: 'x' }];
  const root = pruneRoot([entry('3', 'alta', 'gone.cjs')], exceptions, ['a.cjs']);
  const r = backlog.prune(root, { analyze: analyzeWith(['e1']) });
  assert.deepEqual(r.entries, []);
  assert.equal(r.removed, 1);
  assert.deepEqual(r.unused, ['eccezione non più usata: e2']);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, EXC), 'utf8')).entries, exceptions);
});

test('prune: se non cambia niente non riscrive', () => {
  const root = pruneRoot([entry('1', 'alta', 'a.cjs')]);
  const compact = fs.readFileSync(path.join(root, BASE), 'utf8');
  const r = backlog.prune(root, { analyze: analyzeWith(['1']) });
  assert.equal(r.removed, 0);
  assert.equal(r.entries.length, 1);
  assert.equal(fs.readFileSync(path.join(root, BASE), 'utf8'), compact);
});

test('prune: analisi non eseguita, niente scritture', () => {
  const root = pruneRoot([entry('1', 'alta', 'a.cjs')]);
  const compact = fs.readFileSync(path.join(root, BASE), 'utf8');
  const r = backlog.prune(root, { analyze: () => ({ status: 'non eseguito', reason: 'manca', findings: [] }) });
  assert.deepEqual([r.status, r.reason, r.removed, r.unused], ['non eseguito', 'manca', 0, []]);
  assert.equal(r.entries.length, 1);
  assert.equal(fs.readFileSync(path.join(root, BASE), 'utf8'), compact);
});

test('prune: nessun file da analizzare non lancia l analisi', () => {
  const root = pruneRoot([entry('3', 'alta', 'gone.cjs')], null, []);
  const r = backlog.prune(root, { analyze: () => assert.fail('analisi') });
  assert.equal(r.removed, 1);
  assert.deepEqual(readBase(root).entries, []);
});

const memoryOf = home => JSON.parse(fs.readFileSync(path.join(home, '.caronte', 'lint-notice.json'), 'utf8'));
function noticeRun(root, home) {
  const out = [];
  const code = backlog.runNotice(root, { out: s => out.push(s), err: () => assert.fail('err') }, { home });
  return { code, out };
}

test('runNotice: una volta, poi solo se cresce o cambiano le regole; memoria per progetto', () => {
  const root = pruneRoot(E3);
  const home = tmpDir('lint-home-');
  const key = crypto.createHash('sha256').update(fs.realpathSync(root)).digest('hex').slice(0, 16);
  assert.deepEqual(noticeRun(root, home), { code: 0, out: [full(3, 2, 1, 1, 1)] });
  assert.deepEqual(memoryOf(home), { version: 1, projects: { [key]: { count: 3, rulesSha256: SHA } } });
  assert.deepEqual(noticeRun(root, home), { code: 0, out: [] });
  put(root, BASE, JSON.stringify(list(E3.slice(0, 2))));
  assert.deepEqual(noticeRun(root, home).out, []);
  assert.equal(memoryOf(home).projects[key].count, 2);
  put(root, BASE, JSON.stringify(list(E3)));
  assert.equal(noticeRun(root, home).out.length, 1);
  const other = pruneRoot(E3);
  assert.equal(noticeRun(other, home).out.length, 1);
  assert.equal(Object.keys(memoryOf(home).projects).length, 2);
});

test('runNotice: elenco assente o vuoto non stampa e non scrive', () => {
  const home = tmpDir('lint-home-');
  assert.deepEqual(noticeRun(tmpDir('lint-backlog-'), home), { code: 0, out: [] });
  assert.deepEqual(noticeRun(pruneRoot([]), home), { code: 0, out: [] });
  assert.equal(fs.existsSync(path.join(home, '.caronte')), false);
});

test('runNotice: memoria illeggibile come assente (caso 36), elenco obsoleto, eccezioni', () => {
  const root = pruneRoot(E3);
  const home = tmpDir('lint-home-');
  for (const bad of ['{rotto', JSON.stringify({ version: 2, projects: {} }), JSON.stringify({ version: 1 })]) {
    put(home, '.caronte/lint-notice.json', bad);
    assert.deepEqual(noticeRun(root, home).out, [full(3, 2, 1, 1, 1)]);
  }
  put(root, EXC, JSON.stringify({ version: 1, entries: [{ id: '1' }] }));
  assert.deepEqual(noticeRun(root, home).out, []);
  put(root, BASE, JSON.stringify({ ...list(E3), rulesSha256: 'old' }));
  assert.deepEqual(noticeRun(root, home).out, [OBSOLETE]);
});

test('runNotice: errore di scrittura ignorato', () => {
  const root = pruneRoot(E3);
  const home = tmpDir('lint-home-');
  put(home, '.caronte', 'file, non cartella');
  assert.deepEqual(noticeRun(root, home), { code: 0, out: [full(3, 2, 1, 1, 1)] });
});

test('runNotice: memoria con versione diversa da 1 vale come assente', () => {
  const root = pruneRoot(E3);
  const key = crypto.createHash('sha256').update(fs.realpathSync(root)).digest('hex').slice(0, 16);
  const stored = { projects: { [key]: { count: 3, rulesSha256: SHA } } };
  for (const version of [0, 2]) {
    const home = tmpDir('lint-home-');
    put(home, '.caronte/lint-notice.json', JSON.stringify({ version, ...stored }));
    assert.deepEqual(noticeRun(root, home).out, [full(3, 2, 1, 1, 1)]);
    assert.equal(memoryOf(home).version, 1);
  }
});

function groupsRun(root, args, spawn) {
  const out = [];
  const code = backlog.runGroups(root, args, { out: s => out.push(s), err: () => assert.fail('err') }, { spawn });
  return { code, out };
}

test('describeGroup: elenco dei test trovati, oppure trattino se assenti', () => {
  const root = pruneRoot([entry('1', 'alta', 'a.cjs')]);
  const withTests = () => ({ status: 0, stdout: 'tests/b.test.cjs\ntests/a.test.cjs\n' });
  assert.deepEqual(groupsRun(root, ['--max', '5'], withTests), {
    code: 0,
    out: ['alta a.cjs (1): 1 r:1\n  test: tests/a.test.cjs, tests/b.test.cjs'],
  });
  const noTests = () => ({ status: 1, stdout: '' });
  assert.deepEqual(groupsRun(root, ['--max', '5'], noTests), {
    code: 0,
    out: ['alta a.cjs (1): 1 r:1\n  test: -'],
  });
});

function cli(root, home, ...args) {
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  const r = spawnSync(process.execPath, [LINT, ...args], { cwd: root, env, encoding: 'utf8' });
  return { status: r.status, out: r.stdout, err: r.stderr };
}

const MAX_CASES = [['--max', '0'], ['--max', 'x'], ['--max', '-1'], ['--max', '2.5'], ['--max'], ['--max', '2', 'x'], ['2']];
for (const args of MAX_CASES) {
  test(`cli groups ${args.join(' ')}: uso errato`, () => {
    const root = pruneRoot(E3);
    const r = cli(root, tmpDir('lint-home-'), 'groups', ...args);
    assert.equal(r.status, 2);
    assert.match(r.err, /^uso: lint\.cjs .*groups \[--max N\]/);
    assert.equal(r.out, '');
  });
}

test('cli groups: primo gruppo con --max e predefinito; notice; senza argomenti extra', () => {
  const root = pruneRoot([entry('1', 'alta', 'a.cjs'), entry('2', 'alta', 'b.cjs'), entry('3', 'alta', 'b.cjs')]);
  const home = tmpDir('lint-home-');
  const g = cli(root, home, 'groups', '--max', '2');
  assert.equal(g.status, 0);
  assert.ok(g.out.indexOf('b.cjs') < g.out.indexOf('a.cjs'));
  assert.match(g.out.split('\n')[0], /^alta b\.cjs \(2\): 2 r:1, 3 r:1$/);
  assert.equal(cli(root, home, 'groups').status, 0);
  const n = cli(root, home, 'notice');
  assert.equal(n.status, 0);
  assert.equal(n.out.trim(), full(3, 2, 3, 0, 0));
  assert.equal(cli(root, home, 'notice').out, '');
  assert.equal(cli(root, home, 'notice', 'x').status, 2);
  assert.equal(readBase(root).entries.length, 3);
});

test('cli prune: senza ESLint esce 3 e non scrive', () => {
  const root = pruneRoot(E3);
  const before = fs.readFileSync(path.join(root, BASE), 'utf8');
  const r = cli(root, tmpDir('lint-home-'), 'prune');
  assert.equal(r.status, 3);
  assert.equal(fs.readFileSync(path.join(root, BASE), 'utf8'), before);
});

test('withEntries: un elenco con una sola voce conta', () => {
  const src = baseline => ({ baseline });
  assert.equal(backlog.withEntries([src(list([entry('1', 'alta', 'a.cjs')])), src(list([]))]).length, 1);
});

test('runNotice: una sola voce viene annunciata', () => {
  const root = pruneRoot([entry('1', 'alta', 'a.cjs')]);
  assert.deepEqual(noticeRun(root, tmpDir('lint-home-')).out, [full(1, 1, 1, 0, 0)]);
});
