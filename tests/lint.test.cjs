'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const lint = require('../tools/static-analysis/lint.cjs');
const lintTools = require('../tools/static-analysis/lint-tools.cjs');
const rules = require('../tools/static-analysis/eslint-rules.cjs');

const OK = () => ({ ok: true, dir: '/tools', errors: [] });
const tmp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'lint-test-')));
const finding = (p, ruleId, line, column = 1, message = 'm') => ({ path: p, ruleId, line, column, message });
const ids = list => list.map(e => e.id);

function fakeSpawn(runner, gitOut = 'a.js\0') {
  const calls = [];
  const fn = (cmd, args, o) => {
    calls.push({ cmd, args, o });
    if (cmd === 'git') return { status: 0, stdout: gitOut };
    return typeof runner === 'function' ? runner(args, o) : runner;
  };
  fn.calls = calls;
  return fn;
}
const json = list => ({ status: 0, stdout: JSON.stringify(list) });

function project(files) {
  const root = tmp();
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), text);
  }
  return root;
}

test('normalizeLine: CRLF, trim e spazi interni', () => {
  assert.equal(lint.normalizeLine('  a   b \t\r\n'), 'a b');
  assert.equal(lint.normalizeLine('x  y'), 'x y');
  assert.equal(lint.normalizeLine('x y'), 'x y');
  assert.equal(lint.normalizeLine('x\t\t y\tz'), 'x y z');
});

test('fingerprint: righe inserite sopra, CRLF e percorso Windows lasciano l id', () => {
  const f = [finding('src/a.js', 'r', 1)];
  const base = lint.fingerprint(f, { 'src/a.js': 'var  x = 1;' })[0];
  assert.match(base.id, /^[0-9a-f]{16}$/);
  const moved = lint.fingerprint([finding('src/a.js', 'r', 3)], { 'src/a.js': '\n\n  var x = 1;  \r\n' })[0];
  assert.equal(moved.id, base.id);
  const win = lint.fingerprint([finding('src\\a.js', 'r', 1)], { 'src/a.js': 'var x = 1;' })[0];
  assert.equal(win.id, base.id);
  assert.equal(win.path, 'src/a.js');
  assert.deepEqual(Object.keys(base), ['id', 'rule', 'severity', 'path', 'line', 'message']);
});

test('fingerprint: riga modificata, regola o percorso diversi cambiano l id', () => {
  const t = { 'a.js': 'x', 'b.js': 'x' };
  const a = lint.fingerprint([finding('a.js', 'r', 1)], t)[0].id;
  assert.notEqual(lint.fingerprint([finding('a.js', 'r', 1)], { 'a.js': 'y' })[0].id, a);
  assert.notEqual(lint.fingerprint([finding('a.js', 's', 1)], t)[0].id, a);
  assert.notEqual(lint.fingerprint([finding('b.js', 'r', 1)], t)[0].id, a);
});

test('fingerprint: k per riga e colonna, da 0, anche con ordine in ingresso diverso', () => {
  const t = { 'a.js': 'x\nx' };
  const first = lint.fingerprint([finding('a.js', 'r', 1, 1), finding('a.js', 'r', 1, 9)], t);
  assert.equal(new Set(ids(first)).size, 2);
  const rev = lint.fingerprint([finding('a.js', 'r', 1, 9), finding('a.js', 'r', 1, 1)], t);
  assert.deepEqual(ids(rev), ids(first));
  const hash = k => createHash('sha256').update('eslint\0r\0a.js\0x\0' + k).digest('hex').slice(0, 16);
  const byColumn = lint.fingerprint([finding('a.js', 'r', 1, 9, 'tardi'), finding('a.js', 'r', 1, 1, 'presto')], t);
  assert.equal(byColumn.find(e => e.message === 'presto').id, hash(0));
  assert.equal(byColumn.find(e => e.message === 'tardi').id, hash(1));
  // stessa riga di testo su righe diverse: k continua
  const lines = lint.fingerprint([finding('a.js', 'r', 2), finding('a.js', 'r', 1)], t);
  assert.equal(new Set(ids(lines)).size, 2);
  assert.equal(lines[0].line, 1);
  // k parte da 0
  assert.equal(lines[0].id, hash(0));
  assert.equal(lines[1].id, hash(1));
});

test('fingerprint: ordine per percorso, riga e regola con pareggi', () => {
  const t = { 'a.js': 'x', 'b.js': 'x' };
  const out = lint.fingerprint([
    finding('b.js', 'a', 1), finding('a.js', 'b', 2), finding('a.js', 'z', 1), finding('a.js', 'a', 2), finding('a.js', 'B', 2),
  ], t);
  assert.deepEqual(out.map(e => `${e.path}:${e.line}:${e.rule}`), ['a.js:1:z', 'a.js:2:B', 'a.js:2:a', 'a.js:2:b', 'b.js:1:a']);
});

test('fingerprint: testo assente, gravità e fatal', () => {
  const [a] = lint.fingerprint([finding('x.js', 'r', 5)], {});
  assert.match(a.id, /^[0-9a-f]{16}$/);
  const known = Object.keys(rules.RULES)[0];
  assert.equal(lint.fingerprint([finding('x.js', known, 1)], {})[0].severity, rules.RULES[known].severity);
  assert.equal(lint.fingerprint([finding('x.js', 'sconosciuta', 1)], {})[0].severity, 'media');
  const [fatal] = lint.fingerprint([finding('d\\x.js', 'fatal', 1)], {});
  assert.equal(fatal.id, 'fatal:d/x.js');
  assert.equal(fatal.severity, 'alta');
});

test('listFiles: git ls-files -z, filtro ed esclusioni', () => {
  const names = ['z.js', 'a.ts', 'README.md', 'x.min.js', 'node_modules/p/i.js', 'dist/o.js', 'build/o.js', 'coverage/o.js', 'vendor/o.js',
    'sub/node_modules/q.js', 'sub\\b.cjs', 'my-dist/ok.js', 'rebuild.js'];
  const spawn = fakeSpawn(null, names.join('\0') + '\0');
  assert.deepEqual(lint.listFiles('/r', spawn), ['a.ts', 'my-dist/ok.js', 'rebuild.js', 'sub/b.cjs', 'z.js']);
  const c = spawn.calls[0];
  assert.equal(c.cmd, 'git');
  assert.deepEqual(c.args.slice(0, 2), ['ls-files', '-z']);
  assert.equal(c.o.cwd, '/r');
  assert.equal(c.o.encoding, 'utf8');
  assert.ok(c.o.maxBuffer >= 256 * 1024 * 1024);
});

test('listFiles: git fallito lancia con il motivo', () => {
  const failing = result => () => result;
  assert.throws(() => lint.listFiles('/r', failing({ status: 128, stdout: 'a.js\0' })), { message: 'elenco dei file non disponibile: git ls-files uscita 128' });
  assert.throws(() => lint.listFiles('/r', failing({ status: 0, error: Object.assign(new Error('x'), { code: 'ENOENT' }) })), { message: 'elenco dei file non disponibile: git ls-files ENOENT' });
  assert.throws(() => lint.listFiles('/r', failing({ status: null, error: new Error('boom') })), { message: 'elenco dei file non disponibile: git ls-files boom' });
});

test('runAnalyzer: strumento mancante, nessuno spawn', () => {
  const spawn = fakeSpawn(json([]));
  const r = lint.runAnalyzer('/r', ['a.js'], { spawn, check: () => ({ ok: false, errors: ['manca', 'ancora'] }) });
  assert.equal(r.status, 'non eseguito');
  assert.equal(r.reason, 'manca\nancora');
  assert.deepEqual(r.findings, []);
  assert.equal(spawn.calls.length, 0);
});

test('runAnalyzer: invio al runner, impronte e file illeggibile', () => {
  const root = project({ 'a.js': 'var x;\n' });
  const spawn = fakeSpawn(json([finding('a.js', 'r', 1)]));
  const r = lint.runAnalyzer(root, ['a.js', 'manca.js'], { spawn, check: OK, timeoutMs: 5 });
  const call = spawn.calls[0];
  assert.equal(call.cmd, process.execPath);
  assert.match(call.args[0], /eslint-runner\.cjs$/);
  assert.equal(call.o.timeout, 5);
  assert.equal(call.o.encoding, 'utf8');
  assert.ok(call.o.maxBuffer >= 256 * 1024 * 1024);
  assert.deepEqual(JSON.parse(call.o.input), { toolsDir: '/tools', root, files: [{ path: 'a.js', text: 'var x;\n' }] });
  assert.equal(r.status, 'ok');
  assert.equal(r.analyzed, 2);
  assert.deepEqual(ids(r.findings).sort(), ['fatal:manca.js', lint.fingerprint([finding('a.js', 'r', 1)], { 'a.js': 'var x;\n' })[0].id].sort());
  assert.ok(r.findings.some(f => f.id === 'fatal:manca.js' && f.severity === 'alta'));
  assert.equal(r.findings.length, 2);
  const fatal = r.findings.find(f => f.id === 'fatal:manca.js');
  assert.equal(fatal.line, 1);
  assert.equal(fatal.message, 'file non leggibile: ENOENT');
});

test('fingerprint: confronto dei percorsi in ordine inverso e pareggi', () => {
  const t = { 'a.js': 'x', 'b.js': 'x', 'c.js': 'x' };
  const out = lint.fingerprint([finding('c.js', 'r', 1), finding('a.js', 'r', 1), finding('b.js', 'r', 1)], t);
  assert.deepEqual(out.map(e => e.path), ['a.js', 'b.js', 'c.js']);
  const rev = lint.fingerprint([finding('b.js', 'r', 1), finding('a.js', 'r', 1)], t);
  assert.deepEqual(rev.map(e => e.path), ['a.js', 'b.js']);
});

test('runAnalyzer: runner non eseguito non espone analyzed', () => {
  const r = lint.runAnalyzer('/r', ['a.js'], { check: () => ({ ok: false, errors: ['m'] }) });
  assert.deepEqual(Object.keys(r), ['status', 'reason', 'findings']);
});

test('scan: git fallito non scrive e non lancia il runner', () => {
  const root = project({ 'a.js': 'x' });
  const calls = [];
  const spawn = (cmd) => { calls.push(cmd); return { status: 128, stdout: '' }; };
  const r = lint.scan(root, { spawn, check: OK });
  assert.deepEqual(r, { written: false, count: 0, entries: [], status: 'non eseguito', reason: 'elenco dei file non disponibile: git ls-files uscita 128' });
  assert.deepEqual(calls, ['git']);
  assert.ok(!fs.existsSync(path.join(root, '.caronte')));
});

test('cli: uscita predefinita con a capo', () => {
  const o = process.stdout.write;
  const e = process.stderr.write;
  const outs = [];
  const errs = [];
  process.stdout.write = s => { outs.push(s); return true; };
  process.stderr.write = s => { errs.push(s); return true; };
  try {
    lint.cli(['x']);
    const root = project({ 'a.js': 'x\n' });
    lint.cli(['check', 'a.js'], {}, { root, spawn: fakeSpawn(json([])), check: OK });
  } finally {
    process.stdout.write = o;
    process.stderr.write = e;
  }
  assert.deepEqual(errs, ['uso: lint.cjs scan | check <file...> | check --base <sha> --json <file...> | expected [eslint|ruff|spotbugs] | old <file...> | prune | groups [--max N] | notice\n']);
  assert.deepEqual(outs, ['Analisi statica: 0 nuovi, 0 vecchi.\n']);
});

test('runAnalyzer: timeout di 120 s per default, uscite 0, 1, 2 e stdout non JSON', () => {
  const root = project({ 'a.js': 'x' });
  const spawn = fakeSpawn(json([]));
  lint.runAnalyzer(root, ['a.js'], { spawn, check: OK });
  assert.equal(spawn.calls[0].o.timeout, 120000);
  const run = result => lint.runAnalyzer(root, ['a.js'], { spawn: fakeSpawn(result), check: OK });
  const timeout = run({ status: null, error: Object.assign(new Error('x'), { code: 'ETIMEDOUT' }) });
  assert.equal(timeout.status, 'non eseguito');
  assert.match(timeout.reason, /ETIMEDOUT/);
  assert.equal(run({ status: 0, stdout: json([]).stdout }).status, 'ok');
  for (const code of [1, 2]) {
    const r = run({ status: code, stdout: '[]' });
    assert.equal(r.status, 'non eseguito');
    assert.match(r.reason, new RegExp(`uscita ${code}`));
    assert.deepEqual(r.findings, []);
  }
  assert.match(run({ status: 0, stdout: 'non json' }).reason, /non JSON/);
  assert.match(run({ status: 0, stdout: '{"a":1}' }).reason, /elenco/);
  assert.match(run({ status: 0 }).reason, /non JSON/);
});

test('scan: scrittura, determinismo, written con versione e rulesSha256', () => {
  const root = project({ 'b.js': 'x\n', 'a.js': 'y\n' });
  const out = [finding('b.js', 'r', 1), finding('a.js', 'r', 1)];
  const opts = { spawn: fakeSpawn(json(out), 'b.js\0a.js\0'), check: OK };
  const first = lint.scan(root, opts);
  assert.equal(first.written, true);
  assert.equal(first.count, 2);
  const file = path.join(root, '.caronte', 'lint', 'eslint-baseline.json');
  const text = fs.readFileSync(file, 'utf8');
  const data = JSON.parse(text);
  assert.deepEqual(Object.keys(data), ['version', 'analyzer', 'tool', 'rulesSha256', 'files', 'entries']);
  assert.equal(data.version, 1);
  assert.equal(data.analyzer, 'eslint');
  assert.equal(data.tool, 'eslint@' + lintTools.PINNED.eslint);
  assert.equal(data.rulesSha256, rules.rulesSha256());
  assert.equal(data.files, 2);
  assert.deepEqual(data.entries.map(e => e.path), ['a.js', 'b.js']);
  assert.ok(!/\d{4}-\d{2}-\d{2}T/.test(text));
  const second = lint.scan(root, opts);
  assert.equal(second.written, false);
  assert.equal(second.count, 2);
  assert.equal(fs.readFileSync(file, 'utf8'), text);
  for (const key of ['tool', 'rulesSha256']) {
    fs.writeFileSync(file, JSON.stringify({ ...data, [key]: 'altro', entries: [] }));
    const r = lint.scan(root, opts);
    assert.equal(r.written, true, key);
    assert.equal(r.count, 2);
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).entries.length, 2);
  }
  fs.writeFileSync(file, JSON.stringify({ ...data, version: 2 }));
  assert.equal(lint.scan(root, opts).written, true);
  fs.writeFileSync(file, 'rotto');
  assert.equal(lint.scan(root, opts).written, true);
  fs.writeFileSync(file, JSON.stringify({ ...data, entries: 'x' }));
  assert.equal(lint.scan(root, opts).written, true);
});

test('scan: strumento mancante non scrive nulla', () => {
  const root = project({ 'a.js': 'x' });
  const r = lint.scan(root, { spawn: fakeSpawn(json([])), check: () => ({ ok: false, errors: ['manca'] }) });
  assert.equal(r.written, false);
  assert.equal(r.status, 'non eseguito');
  assert.ok(!fs.existsSync(path.join(root, '.caronte')));
});

test('checkFiles: nuovi e vecchi, elenco assente o corrotto', () => {
  const root = project({ 'a.js': 'x\n', 'n.md': 'y' });
  const out = [finding('a.js', 'r', 1)];
  const opts = { spawn: fakeSpawn(json(out)), check: OK };
  const [entry] = lint.fingerprint(out, { 'a.js': 'x\n' });
  const none = lint.checkFiles(root, ['a.js', 'n.md'], opts);
  assert.equal(none.status, 'ok');
  assert.deepEqual(ids(none.new), [entry.id]);
  assert.deepEqual(none.old, []);
  assert.deepEqual(JSON.parse(opts.spawn.calls[0].o.input).files.map(f => f.path), ['a.js']);
  const file = path.join(root, '.caronte', 'lint', 'eslint-baseline.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, 'rotto');
  assert.equal(lint.checkFiles(root, ['a.js'], opts).new.length, 1);
  fs.writeFileSync(file, JSON.stringify({ entries: 5 }));
  assert.equal(lint.checkFiles(root, ['a.js'], opts).new.length, 1);
  fs.writeFileSync(file, JSON.stringify({ entries: [{ id: entry.id }] }));
  const known = lint.checkFiles(root, ['a.js'], opts);
  assert.deepEqual(ids(known.old), [entry.id]);
  assert.deepEqual(known.new, []);
  assert.deepEqual(ids(known.findings), [entry.id]);
});

test('checkFiles: strumento mancante', () => {
  const r = lint.checkFiles('/r', ['a.js'], { spawn: fakeSpawn(json([])), check: () => ({ ok: false, errors: ['manca'] }) });
  assert.deepEqual([r.status, r.reason, r.findings, r.old, r.new], ['non eseguito', 'manca', [], [], []]);
});

function collect() {
  const lines = { out: [], err: [] };
  return { lines, io: { out: s => lines.out.push(s), err: s => lines.err.push(s) } };
}

test('cli scan: riepilogo con conteggi, uso errato ed esito 1', () => {
  const root = project({ 'a.js': 'x\nx\n', 'b.js': 'y\n' });
  const known = Object.keys(rules.RULES);
  const sev = s => known.find(k => rules.RULES[k].severity === s);
  const out = [finding('a.js', sev('alta'), 1), finding('a.js', sev('media'), 2), finding('b.js', sev('bassa'), 1), finding('b.js', sev('bassa'), 1, 5)];
  const opts = { root, spawn: fakeSpawn(json(out), 'a.js\0b.js\0'), check: OK };
  const c = collect();
  assert.equal(lint.cli(['scan'], c.io, opts), 0);
  assert.equal(c.lines.out.length, 1);
  assert.equal(c.lines.out[0], 'Analisi statica: 4 problemi esistenti in 2 file (alta 1, media 1, bassa 2), elenco in .caronte/lint/eslint-baseline.json. Si correggono quando uno sviluppo tocca quei file.');
  assert.ok(!c.lines.out[0].includes('/correggi-lint'));
  for (const argv of [[], ['altro'], ['scan', 'x'], ['check']]) {
    const u = collect();
    assert.equal(lint.cli(argv, u.io, opts), 2);
    assert.deepEqual(u.lines.err, ['uso: lint.cjs scan | check <file...> | check --base <sha> --json <file...> | expected [eslint|ruff|spotbugs] | old <file...> | prune | groups [--max N] | notice']);
  }
  const m = project({ 'a.js': 'x' });
  const miss = collect();
  assert.equal(lint.cli(['scan'], miss.io, { root: m, spawn: fakeSpawn(json([])), check: () => ({ ok: false, errors: ['manca'] }) }), 1);
  assert.deepEqual(miss.lines.err, ['manca']);
  assert.ok(!fs.existsSync(path.join(m, '.caronte')));
});

test('cli check: stampa i nuovi e il riepilogo, esce 0; 1 se non eseguito', () => {
  const root = project({ 'a.js': 'x\n' });
  const opts = { root, spawn: fakeSpawn(json([finding('a.js', 'r', 1, 1, 'brutto')])), check: OK };
  const c = collect();
  assert.equal(lint.cli(['check', 'a.js'], c.io, opts), 0);
  assert.deepEqual(c.lines.out, ['a.js:1 r [media] brutto', 'Analisi statica: 1 nuovi, 0 vecchi.']);
  const bad = collect();
  assert.equal(lint.cli(['check', 'a.js'], bad.io, { root, spawn: fakeSpawn(json([])), check: () => ({ ok: false, errors: ['manca'] }) }), 1);
  assert.deepEqual(bad.lines.err, ['manca']);
  assert.deepEqual(bad.lines.out, []);
});

test('fingerprint: l ordine per percorso vince sul numero di riga, in entrambi gli ordini di ingresso', () => {
  const t = { 'a.cjs': 'l1\nl2\nl3\nl4\nx', 'b.cjs': 'y' };
  const a = finding('a.cjs', 'r', 5);
  const b = finding('b.cjs', 'r', 1);
  assert.deepEqual(lint.fingerprint([b, a], t).map(e => e.path), ['a.cjs', 'b.cjs']);
  assert.deepEqual(lint.fingerprint([a, b], t).map(e => e.path), ['a.cjs', 'b.cjs']);
});

test('fingerprint: l ordine per regola vince su quello per id, a parità di riga', () => {
  for (let i = 0; i < 20; i++) {
    const t = { 'a.cjs': `x${i}` };
    const fa = finding('a.cjs', 'sonarjs/a', 1, 1);
    const fb = finding('a.cjs', 'sonarjs/b', 1, 2);
    assert.deepEqual(lint.fingerprint([fb, fa], t).map(e => e.rule), ['sonarjs/a', 'sonarjs/b']);
  }
});

test('scan: files conta anche i file non leggibili', () => {
  const root = project({ 'a.js': 'x\n' });
  const opts = { spawn: fakeSpawn(json([]), 'a.js\0mancante.js\0'), check: OK };
  assert.equal(lint.scan(root, opts).written, true);
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, '.caronte', 'lint', 'eslint-baseline.json'), 'utf8')).files, 2);
});

test('analyzeSent: analizza i testi dati senza leggere il disco e conta i fatal', () => {
  const spawn = fakeSpawn(json([finding('a.js', 'r', 1)]));
  const fatal = [finding('b.js', 'fatal', 1)];
  const r = lint.analyzeSent('/nessuna', [{ path: 'a.js', text: 'x\n' }], { spawn, check: OK, fatal });
  assert.equal(r.status, 'ok');
  assert.equal(r.analyzed, 2);
  assert.deepEqual(r.findings.map(e => e.rule).sort(), ['fatal', 'r']);
  assert.deepEqual(JSON.parse(spawn.calls[0].o.input), { toolsDir: '/tools', root: '/nessuna', files: [{ path: 'a.js', text: 'x\n' }] });
  const down = lint.analyzeSent('/r', [], { spawn, check: () => ({ ok: false, errors: ['manca', 'ancora'] }) });
  assert.deepEqual(down, { status: 'non eseguito', reason: 'manca\nancora', findings: [] });
});

const HASH = 'c'.repeat(40);

// Git finto: diff senza rinomine e show che restituisce i testi della base.
function compareSpawn(baseTexts, found) {
  const inner = fakeSpawn((args, o) => json(JSON.parse(o.input).files.some(f => f.text.includes('BAD')) ? found : []));
  const fn = (cmd, args, o) => {
    if (cmd !== 'git') return inner(cmd, args, o);
    if (args[0] === 'diff') return { status: 0, stdout: '' };
    const name = args[1].slice(HASH.length + 1);
    return name in baseTexts ? { status: 0, stdout: baseTexts[name] } : { status: 128, stdout: '' };
  };
  fn.calls = inner.calls;
  return fn;
}

test('cli check --base --json: stampa il JSON del confronto, esce 0 anche con nuovi', () => {
  const root = project({ 'a.js': 'BAD\nx\n', 'n.md': 'y' });
  const spawn = compareSpawn({}, [finding('a.js', 'r', 1)]);
  const c = collect();
  assert.equal(lint.cli(['check', '--base', HASH, '--json', 'a.js', 'n.md'], c.io, { root, spawn, check: OK }), 0);
  assert.equal(c.lines.out.length, 1);
  const out = JSON.parse(c.lines.out[0]);
  assert.deepEqual(Object.keys(out), ['version', 'analyzer', 'tool', 'rulesSha256', 'base', 'files', 'texts', 'new', 'old', 'fixed', 'excepted']);
  assert.deepEqual([out.version, out.analyzer, out.base, out.files], [1, 'eslint', HASH, ['a.js']]);
  assert.equal(out.tool, `eslint@${lintTools.PINNED.eslint}`);
  assert.equal(out.rulesSha256, rules.rulesSha256());
  assert.deepEqual(out.texts, { 'a.js': createHash('sha256').update('BAD\nx\n').digest('hex') });
  assert.equal(out.new.length, 1);
  assert.deepEqual([out.old, out.fixed, out.excepted], [[], [], []]);
});

test('cli check --base --json: lo stesso problema alla base è vecchio e non scrive l elenco', () => {
  const root = project({ 'a.js': 'BAD\n' });
  const spawn = compareSpawn({ 'a.js': 'BAD\n' }, [finding('a.js', 'r', 1)]);
  const c = collect();
  assert.equal(lint.cli(['check', '--json', 'a.js', '--base', HASH], c.io, { root, spawn, check: OK }), 0);
  const out = JSON.parse(c.lines.out[0]);
  assert.deepEqual([out.new.length, out.old.length], [0, 1]);
  assert.ok(!fs.existsSync(path.join(root, '.caronte')));
});

test('cli check --base: uscita 1 se non eseguito, 3 se manca lo strumento, 2 per uso errato', () => {
  const root = project({ 'a.js': 'x\n' });
  const gone = { status: 128, stdout: '' };
  const missing = collect();
  assert.equal(lint.cli(['check', '--base', HASH, '--json', 'a.js'], missing.io, { root, spawn: () => gone, check: OK }), 1);
  assert.deepEqual(missing.lines.err, [`base ${HASH} non trovata nel repository; esegui git fetch`]);
  const tool = collect();
  const down = { root, spawn: compareSpawn({}, []), check: () => ({ ok: false, errors: ['manca lo strumento'] }) };
  assert.equal(lint.cli(['check', '--base', HASH, '--json', 'a.js'], tool.io, down), 3);
  assert.deepEqual(tool.lines.err, ['manca lo strumento']);
  assert.deepEqual(tool.lines.out, []);
  const plain = collect();
  assert.equal(lint.cli(['check', 'a.js'], plain.io, down), 1);
  for (const argv of [['check', '--base', HASH, 'a.js'], ['check', '--json', 'a.js'], ['check', '--base', '--json', 'a.js'],
    ['check', '--base', 'zz', '--json', 'a.js'], ['check', '--base', HASH, '--json'], ['check', '--base']]) {
    const u = collect();
    assert.equal(lint.cli(argv, u.io, { root, spawn: compareSpawn({}, []), check: OK }), 2, argv.join(' '));
    assert.deepEqual(u.lines.err, ['uso: lint.cjs scan | check <file...> | check --base <sha> --json <file...> | expected [eslint|ruff|spotbugs] | old <file...> | prune | groups [--max N] | notice']);
  }
});

test('cli expected: tool, rulesSha256 e since senza avviare ESLint', () => {
  const c = collect();
  const spawn = () => assert.fail('nessun processo');
  assert.equal(lint.cli(['expected'], c.io, { spawn, check: () => assert.fail('nessun controllo') }), 0);
  assert.deepEqual(JSON.parse(c.lines.out[0]), { tool: `eslint@${lintTools.PINNED.eslint}`, rulesSha256: rules.rulesSha256(), since: rules.RULES_SINCE });
  const u = collect();
  assert.equal(lint.cli(['expected', 'x'], u.io, {}), 2);
});

test('cli old: voci dell elenco per i file dati, in formato fisso', () => {
  const entries = [
    { id: 'i1', rule: 'r', severity: 'alta', path: 'a.js', line: 3, message: 'brutto' },
    { id: 'i2', rule: 'q', severity: 'bassa', path: 'b.js', line: 9, message: 'altro' },
    { id: 'i3', rule: 'q', severity: 'media', path: 'a.js', line: 12, message: 'ancora' },
  ];
  const root = project({ '.caronte/lint/eslint-baseline.json': JSON.stringify({ entries }) });
  const c = collect();
  assert.equal(lint.cli(['old', 'a.js', 'x.js'], c.io, { root }), 0);
  assert.deepEqual(c.lines.out, ['a.js:3 r [alta] brutto (i1)', 'a.js:12 q [media] ancora (i3)']);
  const none = collect();
  assert.equal(lint.cli(['old', 'a.js'], none.io, { root: project({}) }), 0);
  assert.deepEqual(none.lines.out, []);
  fs.writeFileSync(path.join(root, '.caronte/lint/eslint-baseline.json'), '{"entries":3}');
  const bad = collect();
  assert.equal(lint.cli(['old', 'a.js'], bad.io, { root }), 0);
  assert.deepEqual(bad.lines.out, []);
  assert.equal(lint.cli(['old'], collect().io, { root }), 2);
});

test('cli: un comando che coincide con una proprietà di Object è un uso errato', () => {
  for (const name of ['constructor', 'toString', '__proto__']) {
    const c = collect();
    assert.equal(lint.cli([name, 'a.js'], c.io, {}), 2, name);
  }
});

test('check semplice: i vecchi vengono dall elenco e nessun file viene scritto', () => {
  const root = project({ 'a.js': 'x\n' });
  const opts = { root, spawn: fakeSpawn(json([finding('a.js', 'r', 1)])), check: OK };
  const c = collect();
  assert.equal(lint.cli(['check', 'a.js'], c.io, opts), 0);
  assert.ok(!fs.existsSync(path.join(root, '.caronte')));
});

test('cli prune: toglie le voci sparite, esce 3 senza strumento e 2 con argomenti', () => {
  const root = project({ 'a.js': 'var x;', '.caronte/lint/eslint-baseline.json': JSON.stringify({ version: 1, tool: 't', rulesSha256: 'r', entries: [{ id: 'gone', rule: 'r', severity: 'media', path: 'a.js', line: 1, message: 'm' }] }) });
  const file = path.join(root, '.caronte/lint/eslint-baseline.json');
  const lines = { out: [], err: [] };
  const io = { out: s => lines.out.push(s), err: s => lines.err.push(s) };
  assert.equal(lint.cli(['prune'], io, { root, check: () => ({ ok: false, errors: ['manca'] }) }), 3);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).entries.length, 1);
  assert.equal(lint.cli(['prune'], io, { root, check: OK, spawn: fakeSpawn(json([])) }), 0);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).entries, []);
  assert.deepEqual(lines.out, ['Analisi statica: 1 voci tolte, 0 restano.']);
  assert.equal(lint.cli(['prune', 'x'], io, { root }), 2);
});

test('cli prune: analisi non valida esce 1, scrive il motivo e lascia invariato l elenco', () => {
  const root = project({ 'a.js': 'var x;', '.caronte/lint/eslint-baseline.json': JSON.stringify({ version: 1, tool: 't', rulesSha256: 'r', entries: [{ id: 'kept', rule: 'r', severity: 'media', path: 'a.js', line: 1, message: 'm' }] }) });
  const file = path.join(root, '.caronte/lint/eslint-baseline.json');
  const before = fs.readFileSync(file, 'utf8');
  const lines = { out: [], err: [] };
  const io = { out: s => lines.out.push(s), err: s => lines.err.push(s) };
  const spawn = fakeSpawn({ status: 0, stdout: '{"non": "un elenco"}' });
  assert.equal(lint.cli(['prune'], io, { root, check: OK, spawn }), 1);
  assert.equal(lines.err.length, 1);
  assert.match(lines.err[0], /uscita del runner non valida/);
  assert.deepEqual(lines.out, []);
  assert.equal(fs.readFileSync(file, 'utf8'), before);
});

// ---- mutanti: scelta dell analizzatore ----

const registry = require('../tools/static-analysis/analyzers.cjs');
const emptyTools = () => ({ env: { CARONTE_LINT_TOOLS: tmp() }, home: '/nonexistent' });
const USAGE_LINE = 'uso: lint.cjs scan | check <file...> | check --base <sha> --json <file...> | expected [eslint|ruff|spotbugs] | old <file...> | prune | groups [--max N] | notice';

test('listFiles: venv e site-packages esclusi solo per Ruff', () => {
  const names = ['venv/a.js', 'site-packages/a.js', 'venv/a.py', 'site-packages/a.py', '.venv/a.py', '__pycache__/a.py', 'pkg/a.py', 'pkg/venv/b.py'];
  assert.deepEqual(lint.listFiles('/r', fakeSpawn(null, names.join('\0') + '\0')), ['site-packages/a.js', 'venv/a.js']);
  const py = lint.listFiles('/r', fakeSpawn(null, names.join('\0') + '\0'), registry.analyzerById('ruff'));
  assert.deepEqual(py, ['pkg/a.py']);
});

test('scanAll: un solo file Python usa solo Ruff, nessun file riconosciuto solo ESLint', () => {
  const py = project({ 'pkg/a.py': 'x = 1\n' });
  const r = lint.scanAll(py, { spawn: fakeSpawn(json([]), 'pkg/a.py\0'), check: OK });
  assert.deepEqual(r.map(o => [o.analyzer, o.status]), [['ruff', 'ok']]);
  const md = project({ 'README.md': 'x' });
  const m = lint.scanAll(md, { spawn: fakeSpawn(json([]), 'README.md\0'), check: OK });
  assert.deepEqual(m.map(o => [o.analyzer, o.status]), [['eslint', 'ok']]);
});

test('checkFiles: solo file non riconosciuti passano da ESLint', () => {
  const spawn = fakeSpawn(json([]));
  const r = lint.checkFiles('/r', ['README.md'], { spawn, check: OK });
  assert.deepEqual([r.status, r.findings, r.old, r.new], ['ok', [], [], []]);
  assert.equal(spawn.calls.length, 1);
  const down = lint.checkFiles('/r', ['README.md'], { spawn: fakeSpawn(json([])), check: () => ({ ok: false, errors: ['manca eslint'] }) });
  assert.deepEqual([down.status, down.reason], ['non eseguito', 'manca eslint']);
});

test('compareFiles senza analizzatore: Python usa Ruff, nessun file riconosciuto ESLint', () => {
  const root = project({ 'pkg/a.py': 'x\n', 'README.md': 'x' });
  const py = lint.compareFiles(root, ['pkg/a.py'], HASH, { spawn: compareSpawn({}, []), ...emptyTools() });
  assert.equal(py.status, 'non eseguito');
  assert.match(py.reason, /ruff/);
  const md = lint.compareFiles(root, ['README.md'], HASH, { spawn: compareSpawn({}, []), ...emptyTools() });
  assert.equal(md.status, 'non eseguito');
  assert.match(md.reason, /eslint/);
  const ok = lint.compareFiles(root, ['README.md'], HASH, { spawn: compareSpawn({}, []), check: OK });
  assert.equal(ok.status, 'ok');
});

test('cli check --base: solo Python chiede Ruff, nessun file riconosciuto chiede ESLint', () => {
  const root = project({ 'pkg/a.py': 'x\n', 'README.md': 'x' });
  const py = collect();
  assert.equal(lint.cli(['check', '--base', HASH, '--json', 'pkg/a.py'], py.io, { root, spawn: compareSpawn({}, []), ...emptyTools() }), 3);
  assert.equal(py.lines.err.length, 1);
  assert.match(py.lines.err[0], /ruff/);
  assert.doesNotMatch(py.lines.err[0], /eslint/);
  const md = collect();
  assert.equal(lint.cli(['check', '--base', HASH, '--json', 'README.md'], md.io, { root, spawn: compareSpawn({}, []), ...emptyTools() }), 3);
  assert.match(md.lines.err[0], /eslint/);
  assert.doesNotMatch(md.lines.err[0], /ruff/);
});

test('cli expected: senza argomenti ESLint, ruff Ruff, due argomenti o nome ignoto uso', () => {
  const none = collect();
  assert.equal(lint.cli(['expected'], none.io, {}), 0);
  assert.equal(JSON.parse(none.lines.out[0]).tool, `eslint@${lintTools.PINNED.eslint}`);
  const ruff = collect();
  assert.equal(lint.cli(['expected', 'ruff'], ruff.io, {}), 0);
  assert.equal(ruff.lines.out.length, 1);
  assert.equal(JSON.parse(ruff.lines.out[0]).tool, 'ruff@0.16.9');
  const eslintNamed = collect();
  assert.equal(lint.cli(['expected', 'eslint'], eslintNamed.io, {}), 0);
  assert.equal(JSON.parse(eslintNamed.lines.out[0]).tool, `eslint@${lintTools.PINNED.eslint}`);
  for (const argv of [['expected', 'ruff', 'eslint'], ['expected', 'nope']]) {
    const u = collect();
    assert.equal(lint.cli(argv, u.io, {}), 2, argv.join(' '));
    assert.deepEqual(u.lines.err, [USAGE_LINE]);
    assert.deepEqual(u.lines.out, []);
  }
});

test('readFiles: file non leggibile diventa fatal alla riga 1 colonna 1', () => {
  const root = project({ 'a.js': 'x\n' });
  const r = lint.readFiles(root, ['a.js', 'manca.js']);
  assert.equal(r.sent.length, 1);
  assert.equal(r.fatal.length, 1);
  assert.equal(r.fatal[0].line, 1);
  assert.equal(r.fatal[0].column, 1);
  assert.equal(r.fatal[0].ruleId, 'fatal');
});
