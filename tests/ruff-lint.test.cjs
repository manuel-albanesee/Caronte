const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { tmpDir } = require('./helpers/lint-fixture.cjs');
const lt = require('../tools/static-analysis/lint-tools.cjs');
const rules = require('../tools/static-analysis/ruff-rules.cjs');
const runner = require('../tools/static-analysis/ruff-runner.cjs');
const registry = require('../tools/static-analysis/analyzers.cjs');
const { sha256 } = require('./helpers/lint-fixture.cjs');

const REQ = path.join(__dirname, '..', 'tools', 'static-analysis', 'ruff', 'requirements.txt');
const REQ_SHA = sha256(fs.readFileSync(REQ, 'utf8').replace(/\r\n/g, '\n'));
const HINT = 'esegui node tools/static-analysis/lint-tools.cjs install ruff';
const codes = ids => Object.keys(rules.RULES).filter(k => rules.RULES[k].severity === ids).map(k => k.slice(5));

// ---- regole ----

test('regole: 34 codici per gravità, più syntax-error', () => {
  assert.equal(Object.keys(rules.RULES).length, 35);
  assert.equal(rules.RULES['ruff/syntax-error'].severity, 'alta');
  assert.equal(rules.SELECT.length, 34);
  assert.ok(!rules.SELECT.includes('syntax-error'));
  assert.deepEqual(codes('alta').filter(c => c !== 'syntax-error').sort(),
    'F821 F811 F632 F701 F702 F706 B006 B023 S102 S307 S301 S506 S602'.split(' ').sort());
  assert.equal(codes('media').length, 13);
  assert.equal(codes('bassa').length, 8);
});

test('regole: OFF disgiunto da RULES, con motivo; TEST_OFF dentro RULES', () => {
  for (const [id, reason] of Object.entries(rules.OFF)) {
    assert.ok(!(id in rules.RULES), id);
    assert.ok(id.startsWith('ruff/') && typeof reason === 'string' && reason.length > 5, id);
  }
  assert.equal(rules.OFF['ruff/C901'], 'La complessità la misura crapper.');
  assert.equal(rules.OFF['ruff/S101'], 'assert è il modo di pytest.');
  assert.equal(rules.OFF['ruff/S106'], 'Falsi positivi sui nomi.');
  assert.deepEqual(Object.keys(rules.TEST_OFF).sort(), ['ruff/S108', 'ruff/S113', 'ruff/S310']);
  for (const id of Object.keys(rules.TEST_OFF)) assert.ok(id in rules.RULES);
});

test('regole: LINT_FILE e TEST_FILE', () => {
  assert.ok(rules.LINT_FILE.test('a/b.py') && !rules.LINT_FILE.test('a.pyc') && !rules.LINT_FILE.test('a.cjs'));
  for (const p of ['tests/a.py', 'pkg/test/a.py', 'x/__tests__/a.py', 'test_a.py', 'pkg/test_a.py', 'a_test.py', 'conftest.py', 'p/conftest.py']) {
    assert.ok(rules.TEST_FILE.test(p), p);
  }
  for (const p of ['src/a.py', 'pkg/latest.py', 'pkg/myconftest.py', 'contest/a.py']) assert.ok(!rules.TEST_FILE.test(p), p);
});

test('regole: rulesSha256 stabile e sensibile ai dati', () => {
  assert.match(rules.rulesSha256(), /^[0-9a-f]{64}$/);
  assert.equal(rules.rulesSha256(), rules.rulesSha256());
  assert.notEqual(rules.rulesSha256({}), rules.rulesSha256());
  assert.notEqual(rules.rulesSha256(rules.RULES, {}), rules.rulesSha256());
  assert.notEqual(rules.rulesSha256(rules.RULES, rules.TEST_OFF, { ruff: '0.0.1' }), rules.rulesSha256());
});

test('requirements: versione e sette hash', () => {
  const text = fs.readFileSync(REQ, 'utf8');
  assert.match(text, /^ruff==0\.16\.9 \\\n/);
  assert.equal(text.match(/--hash=sha256:[0-9a-f]{64}/g).length, 7);
});

// ---- registro ----

test('registro: estensione, nomi, file e toolId', () => {
  assert.equal(registry.analyzerFor('pkg/a.py').id, 'ruff');
  assert.equal(registry.analyzerFor('src/a.cjs').id, 'eslint');
  assert.equal(registry.analyzerFor('README.md'), null);
  assert.equal(registry.analyzerById('nope'), null);
  const r = registry.analyzerById('ruff');
  assert.equal(r.baseline, '.caronte/lint/ruff-baseline.json');
  assert.equal(r.exceptions, '.caronte/lint/ruff-exceptions.json');
  assert.equal(r.toolId(), 'ruff@0.16.9');
  assert.equal(r.rules, rules);
  assert.ok(path.isAbsolute(r.runner) && fs.existsSync(r.runner));
  const e = registry.analyzerById('eslint');
  assert.equal(e.baseline, '.caronte/lint/eslint-baseline.json');
  assert.equal(e.exceptions, '.caronte/lint/eslint-exceptions.json');
  assert.equal(e.toolId(), `eslint@${lt.PINNED.eslint}`);
  assert.ok(fs.existsSync(e.runner));
  assert.equal(typeof e.check, 'function');
  assert.equal(typeof r.check, 'function');
});

// ---- runner ----

test('toFindings: codice, sintassi, posizione', () => {
  const out = runner.toFindings('a.py', [
    { code: 'F401', message: 'm', location: { row: 3, column: 5 } },
    { code: null, message: 's', location: { row: 1, column: 2 } },
    { code: 'invalid-syntax', message: 's', location: { row: 1, column: 2 } },
  ]);
  assert.deepEqual(out, [
    { path: 'a.py', ruleId: 'ruff/F401', line: 3, column: 5, message: 'm' },
    { path: 'a.py', ruleId: 'ruff/syntax-error', line: 1, column: 2, message: 's' },
    { path: 'a.py', ruleId: 'ruff/syntax-error', line: 1, column: 2, message: 's' },
  ]);
  assert.equal(runner.toFindings('a.py', [{ code: 'F401', message: 'x' }])[0].line, 1);
});

function fakeSpawn(calls, make = () => []) {
  return (bin, args, options) => {
    const files = args.slice(args.indexOf('--ignore-noqa') + 1);
    for (const f of files) assert.ok(fs.existsSync(path.join(options.cwd, f)), f);
    calls.push({ bin, args, cwd: options.cwd, files });
    const msgs = make(files, options.cwd).map(m => ({ ...m, filename: path.join(options.cwd, m.rel) }));
    return { status: msgs.length ? 1 : 0, stdout: JSON.stringify(msgs), stderr: '' };
  };
}

const input = files => ({ toolsDir: '/tools/ruff-x', root: '/r', files: files.map(path => ({ path, text: 'x = 1\n' })) });
const msg = (rel, code) => ({ rel, code, message: code, location: { row: 2, column: 4 } });

test('runner: comando esatto, percorsi relativi e gruppi di 100', () => {
  const calls = [];
  const names = Array.from({ length: 250 }, (_, i) => `pkg/m${i}.py`);
  const out = runner.analyze(input(names), fakeSpawn(calls, files => [msg(files[0], 'F401')]));
  assert.deepEqual(calls.map(c => c.files.length), [100, 100, 50]);
  const expected = ['check', '--isolated', '--no-cache', '--output-format', 'json', '--select', rules.SELECT.join(','), '--ignore-noqa'];
  assert.deepEqual(calls[0].args.slice(0, 8), expected);
  assert.equal(calls[0].bin, lt.ruffBinary('/tools/ruff-x'));
  assert.equal(out.length, 3);
  assert.deepEqual(out.map(f => f.path), ['pkg/m0.py', 'pkg/m100.py', 'pkg/m200.py']);
  assert.deepEqual(out[0], { path: 'pkg/m0.py', ruleId: 'ruff/F401', line: 2, column: 4, message: 'F401' });
});

test('runner: uscita 2 o errore di avvio è un errore e la cartella sparisce', () => {
  let cwd;
  const bad = (bin, args, options) => { cwd = options.cwd; return { status: 2, stdout: '', stderr: 'boom' }; };
  assert.throws(() => runner.analyze(input(['a.py']), bad), /ruff fallito \(uscita 2: boom\)/);
  assert.equal(fs.existsSync(cwd), false);
  const noBin = () => ({ status: null, error: new Error('ENOENT') });
  assert.throws(() => runner.analyze(input(['a.py']), noBin), /ruff fallito \(ENOENT\)/);
});

test('runner: percorsi assoluti o con .. rifiutati senza lanciare ruff', () => {
  const calls = [];
  for (const p of ['../x.py', 'a/../../x.py', '/etc/x.py', 'C:/x.py', '..\\x.py', '']) {
    assert.throws(() => runner.analyze(input(['ok.py', p]), fakeSpawn(calls)), /percorso non valido/, p);
  }
  assert.equal(calls.length, 0);
});

test('runner: TEST_OFF tolto solo nei file di test, cartella pulita', () => {
  const calls = [];
  const make = files => files.flatMap(f => [msg(f, 'S108'), msg(f, 'F401')]);
  const out = runner.analyze(input(['tests/test_a.py', 'src/a.py']), fakeSpawn(calls, make));
  assert.deepEqual(out.map(f => `${f.path} ${f.ruleId}`), ['tests/test_a.py ruff/F401', 'src/a.py ruff/S108', 'src/a.py ruff/F401']);
  assert.equal(fs.existsSync(calls[0].cwd), false);
});

test('runner: output vuoto e percorso con backslash', () => {
  const spawn = () => ({ status: 0, stdout: '' });
  assert.deepEqual(runner.analyze(input(['a.py']), spawn), []);
  const calls = [];
  runner.analyze(input(['pkg\\a.py']), fakeSpawn(calls));
  assert.equal(calls.length, 1);
});

// ---- installazione ----

function binPath(target, platform) {
  return platform === 'win32' ? path.join(target, 'Scripts', 'ruff.exe') : path.join(target, 'bin', 'ruff');
}

function fakePip(calls, { platform = 'linux', content = 'ruff-binary', version = 'ruff 0.16.9' } = {}) {
  return (command, args, options) => {
    calls.push({ command, args, options });
    if (args[0] !== '-m') return { status: 0, stdout: version };
    const bin = binPath(args[args.indexOf('--target') + 1], platform);
    fs.mkdirSync(path.dirname(bin), { recursive: true });
    fs.writeFileSync(bin, content);
    return { status: 0 };
  };
}

function setup(extra = {}) {
  const root = tmpDir('ruff-tools-');
  const calls = [];
  const platform = extra.platform || 'linux';
  const opts = { env: { CARONTE_LINT_TOOLS: root }, home: '/nonexistent', platform, run: fakePip(calls, { platform }), ...extra };
  return { root, calls, opts, dir: path.join(root, `ruff-${REQ_SHA.slice(0, 8)}`) };
}

const leftovers = root => fs.readdirSync(root).filter(n => n.startsWith('.'));

test('RUFF_VERSION e cartella con sha8 del file', () => {
  assert.equal(lt.RUFF_VERSION, '0.16.9');
  const s = setup();
  assert.equal(lt.checkRuff(s.opts).dir, s.dir);
});

test('check: cartella mancante', () => {
  const r = lt.checkRuff(setup().opts);
  assert.equal(r.ok, false);
  assert.deepEqual(r.errors, [`analizzatore mancante: ruff; ${HINT}`]);
});

test('install: pip con argomenti esatti, manifest e check ok', () => {
  const s = setup();
  const done = lt.installRuff(s.opts);
  assert.deepEqual(done, { dir: s.dir, reqSha256: REQ_SHA });
  const call = s.calls[0];
  assert.equal(call.command, 'python3');
  assert.equal(call.options.shell, false);
  const part = call.args[call.args.indexOf('--target') + 1];
  assert.deepEqual(call.args, ['-m', 'pip', 'install', '--require-hashes', '--no-deps', '--only-binary=:all:', '--no-compile',
    '--disable-pip-version-check', '--target', part, '-r', REQ]);
  assert.equal(path.dirname(part), s.root);
  assert.match(path.basename(part), /^\..+\.part$/);
  const manifest = JSON.parse(fs.readFileSync(path.join(s.dir, 'manifest.json'), 'utf8'));
  assert.deepEqual(manifest, { version: 1, reqSha256: REQ_SHA, ruff: '0.16.9', binSha256: sha256('ruff-binary') });
  assert.deepEqual(lt.checkRuff(s.opts), { ok: true, dir: s.dir, errors: [] });
  assert.deepEqual(leftovers(s.root), []);
  s.calls.length = 0;
  lt.installRuff(s.opts);
  assert.equal(s.calls.length, 0);
});

test('install: CARONTE_PYTHON ha la precedenza, python su win32', () => {
  const custom = setup();
  custom.opts.env.CARONTE_PYTHON = '/opt/py';
  lt.installRuff(custom.opts);
  assert.equal(custom.calls[0].command, '/opt/py');
  const win = setup({ platform: 'win32' });
  lt.installRuff(win.opts);
  assert.equal(win.calls[0].command, 'python');
});

test('Windows: binario in Scripts/ruff.exe, anche bin/ruff.exe', () => {
  const s = setup({ platform: 'win32' });
  lt.installRuff(s.opts);
  assert.equal(lt.ruffBinary(s.dir, 'win32'), path.join(s.dir, 'Scripts', 'ruff.exe'));
  assert.equal(lt.checkRuff(s.opts).ok, true);
  const d = tmpDir('ruff-bin-');
  fs.mkdirSync(path.join(d, 'bin'));
  fs.writeFileSync(path.join(d, 'bin', 'ruff.exe'), 'x');
  assert.equal(lt.ruffBinary(d, 'win32'), path.join(d, 'bin', 'ruff.exe'));
  assert.equal(lt.ruffBinary(d, 'linux'), path.join(d, 'bin', 'ruff'));
});

test('install: pip fallito riporta il codice e non lascia scarti', () => {
  for (const [run, code] of [[() => ({ status: 3 }), '3'], [() => ({ status: 0, error: Object.assign(new Error('x'), { code: 'ENOENT' }) }), 'ENOENT'],
    [() => ({ status: null, error: new Error('boom') }), 'boom']]) {
    const s = setup({ run });
    assert.throws(() => lt.installRuff(s.opts), { message: `pip non disponibile o installazione fallita (${code})` });
    assert.deepEqual(leftovers(s.root), []);
    assert.equal(fs.existsSync(s.dir), false);
  }
});

test('install: pip riuscito ma senza binario fallisce', () => {
  const s = setup({ run: () => ({ status: 0 }) });
  assert.throws(() => lt.installRuff(s.opts), { message: `analizzatore mancante: ruff; ${HINT}` });
  assert.deepEqual(leftovers(s.root), []);
});

test('check: binario alterato, versione trovata o binario diverso', () => {
  const s = setup();
  lt.installRuff(s.opts);
  fs.writeFileSync(lt.ruffBinary(s.dir, 'linux'), 'altro');
  s.opts.run = () => ({ status: 0, stdout: 'ruff 0.15.2\n' });
  const altered = v => [`analizzatore alterato: ruff (atteso 0.16.9, trovato ${v}); ${HINT}`];
  assert.deepEqual(lt.checkRuff(s.opts).errors, altered('0.15.2'));
  s.opts.run = () => ({ status: 1, stdout: '' });
  assert.deepEqual(lt.checkRuff(s.opts).errors, altered('binario diverso'));
  s.opts.run = () => ({ status: 0, stdout: 'niente versione' });
  assert.deepEqual(lt.checkRuff(s.opts).errors, altered('binario diverso'));
});

test('check: versione letta dalla prima riga di --version', () => {
  const s = setup();
  lt.installRuff(s.opts);
  fs.writeFileSync(lt.ruffBinary(s.dir, 'linux'), 'altro');
  const altered = v => [`analizzatore alterato: ruff (atteso 0.16.9, trovato ${v}); ${HINT}`];
  s.opts.run = () => ({ status: 0, stdout: 'ruff 0.15.0\n' });
  assert.deepEqual(lt.checkRuff(s.opts).errors, altered('0.15.0'));
  for (const stdout of ['', 'altro 1.2.3\n', 'ruff beta\n']) {
    s.opts.run = () => ({ status: 0, stdout });
    assert.deepEqual(lt.checkRuff(s.opts).errors, altered('binario diverso'));
  }
  s.opts.run = () => ({ status: 3, stdout: 'ruff 0.15.0\n' });
  assert.deepEqual(lt.checkRuff(s.opts).errors, altered('binario diverso'));
});

test('check: manifest con versione diversa, sha diverso, assente o non valido', () => {
  const s = setup();
  lt.installRuff(s.opts);
  const file = path.join(s.dir, 'manifest.json');
  const original = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify({ ...original, ruff: '0.15.0' }));
  assert.deepEqual(lt.checkRuff(s.opts).errors, [`analizzatore alterato: ruff (atteso 0.16.9, trovato 0.15.0); ${HINT}`]);
  for (const patch of [{ reqSha256: 'x' }, { version: 2 }, { binSha256: undefined }]) {
    fs.writeFileSync(file, JSON.stringify({ ...original, ...patch }));
    assert.deepEqual(lt.checkRuff(s.opts).errors, [`analizzatore mancante: ruff; ${HINT}`]);
  }
  fs.writeFileSync(file, '{non json');
  assert.equal(lt.checkRuff(s.opts).ok, false);
  fs.writeFileSync(file, JSON.stringify(original));
  fs.rmSync(lt.ruffBinary(s.dir, 'linux'));
  assert.deepEqual(lt.checkRuff(s.opts).errors, [`analizzatore mancante: ruff; ${HINT}`]);
});

test('install: cartella alterata sostituita, cartella vecchia tolta', () => {
  const s = setup();
  lt.installRuff(s.opts);
  fs.writeFileSync(path.join(s.dir, 'stray.txt'), 'x');
  fs.writeFileSync(lt.ruffBinary(s.dir, 'linux'), 'altro');
  s.calls.length = 0;
  lt.installRuff(s.opts);
  assert.equal(s.calls.filter(c => c.args[0] === '-m').length, 1);
  assert.equal(fs.existsSync(path.join(s.dir, 'stray.txt')), false);
  assert.equal(lt.checkRuff(s.opts).ok, true);
  assert.deepEqual(leftovers(s.root), []);
});

test('concorrenza: un secondo installatore completa la cartella, il primo la riusa', () => {
  const s = setup();
  const first = fakePip([]);
  s.opts.run = (command, args, options) => {
    const r = first(command, args, options);
    if (args[0] === '-m') {
      lt.installRuff({ ...s.opts, run: fakePip([]) });
      fs.writeFileSync(path.join(s.dir, 'sentinel.txt'), 'x');
    }
    return r;
  };
  assert.deepEqual(lt.installRuff(s.opts), { dir: s.dir, reqSha256: REQ_SHA });
  assert.equal(fs.readFileSync(path.join(s.dir, 'sentinel.txt'), 'utf8'), 'x');
  assert.equal(lt.checkRuff(s.opts).ok, true);
  assert.deepEqual(leftovers(s.root), []);
});

// ---- CLI ----

function runCli(argv, opts) {
  const out = [];
  const err = [];
  const code = lt.cli(argv, { out: s => out.push(s), err: s => err.push(s) }, opts);
  return { code, out, err };
}

function bothRun(calls) {
  const pip = fakePip(calls);
  return (command, args, options) => {
    if (args[0] === '-m' || options.cwd === undefined) return pip(command, args, options);
    for (const [name, version] of Object.entries(lt.PINNED)) {
      const dir = path.join(options.cwd, 'node_modules', name);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name, version }));
    }
    return { status: 0 };
  };
}

test('CLI: senza nome vale solo ESLint e pip non viene mai chiamato', () => {
  const s = setup();
  s.opts.run = bothRun(s.calls);
  const inst = runCli(['install'], s.opts);
  assert.equal(inst.code, 0);
  assert.equal(inst.out[0].split('\n').length, 1);
  assert.deepEqual(runCli(['check'], s.opts).out, ['ok']);
  const json = JSON.parse(runCli(['check', '--json'], s.opts).out[0]);
  assert.deepEqual(Object.keys(json), ['ok', 'dir', 'errors']);
  assert.deepEqual(s.calls, []);
});

test('CLI: con il nome solo quello; ruff mancante esce con 1', () => {
  const s = setup();
  const miss = runCli(['check', 'ruff'], s.opts);
  assert.equal(miss.code, 1);
  assert.deepEqual(miss.err, [`analizzatore mancante: ruff; ${HINT}`]);
  const inst = runCli(['install', 'ruff'], s.opts);
  assert.deepEqual(inst.out, [`installato in ${s.dir}`]);
  assert.deepEqual(JSON.parse(runCli(['install', 'ruff', '--json'], s.opts).out[0]), { dir: s.dir, reqSha256: REQ_SHA });
  assert.deepEqual(JSON.parse(runCli(['check', '--json', 'ruff'], s.opts).out[0]), { ok: true, dir: s.dir, errors: [] });
  const bare = runCli(['check'], s.opts);
  assert.equal(bare.code, 1);
  assert.match(bare.err[0], /analizzatore mancante: eslint/);
});

test('CLI: nome sconosciuto o doppio esce con 2 e uso', () => {
  const s = setup();
  for (const argv of [['check', 'x'], ['install', 'ruff', 'eslint'], ['x', 'ruff']]) {
    const r = runCli(argv, s.opts);
    assert.equal(r.code, 2);
    assert.deepEqual(r.err, ['uso: lint-tools.cjs install|check [eslint|ruff|spotbugs] [--json]']);
  }
});

test('CLI: install ruff con pip fallito esce con 1', () => {
  const s = setup({ run: () => ({ status: 5 }) });
  const r = runCli(['install', 'ruff'], s.opts);
  assert.equal(r.code, 1);
  assert.deepEqual(r.err, ['pip non disponibile o installazione fallita (5)']);
});

// ---- ruff vero ----

const real = lt.checkRuff();

test('ruff vero: trova un problema e toglie TEST_OFF', { skip: real.ok ? false : 'ruff non installato (pip: esegui install ruff)' }, () => {
  const text = 'import os\n\n\ndef f():\n    return 1\n';
  const files = [{ path: 'pkg/a.py', text }, { path: 'tests/test_a.py', text: 'open("/tmp/x")\n' }, { path: 'pkg/bad.py', text: 'def (:\n' }];
  const out = runner.analyze({ toolsDir: real.dir, root: '/r', files });
  const ids = out.map(f => `${f.path} ${f.ruleId}`);
  assert.ok(ids.includes('pkg/a.py ruff/F401'), ids.join());
  assert.ok(ids.includes('pkg/bad.py ruff/syntax-error'), ids.join());
  assert.ok(!ids.some(i => i.startsWith('tests/test_a.py ruff/S108')));
});

// ---- mutanti: confini e opzioni ----

test('check: --version del binario alterato parte senza shell', () => {
  const s = setup();
  lt.installRuff(s.opts);
  fs.writeFileSync(lt.ruffBinary(s.dir, 'linux'), 'altro');
  const seen = [];
  s.opts.run = (command, args, options) => { seen.push({ args, options }); return { status: 0, stdout: 'ruff 0.15.2\n' }; };
  lt.checkRuff(s.opts);
  assert.equal(seen.length, 1);
  assert.deepEqual(seen[0].args, ['--version']);
  assert.equal(seen[0].options.shell, false);
});

test('toFindings: senza posizione o con posizione vuota riga e colonna valgono 1', () => {
  for (const location of [undefined, null, {}, { row: 0, column: 0 }]) {
    const [f] = runner.toFindings('a.py', [{ code: 'F401', message: 'm', location }]);
    assert.equal(f.line, 1);
    assert.equal(f.column, 1);
  }
  const [only] = runner.toFindings('a.py', [{ code: 'F401', message: 'm', location: { row: 7 } }]);
  assert.deepEqual([only.line, only.column], [7, 1]);
});

test('runner: esattamente GROUP_SIZE file è un solo gruppo, zero file nessuna chiamata', () => {
  assert.equal(runner.GROUP_SIZE, 100);
  const exact = [];
  runner.analyze(input(Array.from({ length: 100 }, (_, i) => `pkg/m${i}.py`)), fakeSpawn(exact));
  assert.deepEqual(exact.map(c => c.files.length), [100]);
  const none = [];
  assert.deepEqual(runner.analyze(input([]), fakeSpawn(none)), []);
  assert.equal(none.length, 0);
});

test('runner: ruff parte senza shell', () => {
  const opts = [];
  const spawn = (bin, args, options) => { opts.push(options); return { status: 0, stdout: '[]' }; };
  runner.analyze(input(['a.py']), spawn);
  assert.equal(opts.length, 1);
  assert.equal(opts[0].shell, false);
});

test('runner: la cartella già sparita non fa fallire la pulizia', () => {
  const spawn = (bin, args, options) => {
    fs.rmSync(options.cwd, { recursive: true, force: true });
    return { status: 0, stdout: '[]' };
  };
  assert.deepEqual(runner.analyze(input(['a.py']), spawn), []);
});
