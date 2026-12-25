'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const cli = path.join(root, 'tools', 'ub-quality', 'ub-quality.cjs');
const { buildPlan, checkTools } = require(cli);

function run(args, toolsDir) {
  return spawnSync(process.execPath, [cli, ...args], {
    encoding: 'utf8',
    env: { ...process.env, UB_TOOLS_DIR: toolsDir },
  });
}

const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'ub-quality-'));
}

test('--check con cartella vuota elenca i tre tool mancanti', () => {
  const dir = tmp();
  const r = run(['--check'], dir);
  assert.notEqual(r.status, 0);
  for (const t of ['crapper', 'dryer', 'mutator']) {
    assert.match(r.stdout, new RegExp(`git clone https://github.com/unclebob/${t}`));
  }
  assert.deepEqual(checkTools(dir).missing, ['crapper', 'dryer', 'mutator']);
});

test('--check con tre cartelle finte non segnala mancanze', () => {
  const dir = tmp();
  for (const t of ['crapper', 'dryer', 'mutator']) fs.mkdirSync(path.join(dir, t));
  const r = run(['--check'], dir);
  assert.equal(r.status, 0);
  assert.doesNotMatch(r.stdout, /git clone/);
  assert.deepEqual(checkTools(dir).missing, []);
});

test('--plan filtra test e documentazione e usa il percorso assoluto del tool', () => {
  const dir = tmp();
  const r = run(['--plan', 'src/a.js', 'tests/a.test.js', 'README.md', 'lib/b.py', 'spec/c_test.py'], dir);
  assert.equal(r.status, 0);
  assert.match(r.stdout, new RegExp(`^${esc(path.join(dir, 'crapper'))} src/a\\.js lib/b\\.py$`, 'm'));
  assert.match(r.stdout, new RegExp(`^${esc(path.join(dir, 'dryer'))} lib/b\\.py$`, 'm'));
  assert.match(r.stdout, new RegExp(`^${esc(path.join(dir, 'mutator'))} src/a\\.js lib/b\\.py$`, 'm'));
  assert.match(r.stdout, /dryer: non supporta src\/a\.js/);
  const cmds = r.stdout.split('\n').filter((l) => l.startsWith(dir));
  assert.equal(cmds.length, 3);
  assert.doesNotMatch(cmds.join('\n'), /a\.test\.js|README|c_test/);
});

test('--plan scarta i file senza estensione supportata con messaggio', () => {
  const dir = tmp();
  const r = run(['--plan', 'x.txt', 'y.cjs'], dir);
  assert.match(r.stdout + r.stderr, /x\.txt/);
  assert.match(r.stdout, new RegExp(`^${esc(path.join(dir, 'crapper'))} y\\.cjs$`, 'm'));
  assert.doesNotMatch(r.stdout, /crapper .*x\.txt/);
  assert.doesNotMatch(r.stdout, new RegExp(`^${esc(path.join(dir, 'dryer'))}`, 'm'));
  assert.match(r.stdout, /dryer: non supporta y\.cjs/);
});

test('buildPlan e puro e dryer riceve solo le sue estensioni', () => {
  const input = { files: ['a.js', 'b.md', 'c.py', 'd.mjs'], toolsDir: '/t', root: '/r' };
  const snapshot = JSON.stringify(input);
  const p1 = buildPlan(input);
  const p2 = buildPlan(input);
  assert.deepEqual(p1, p2);
  assert.equal(JSON.stringify(input), snapshot);
  assert.deepEqual(p1.commands.map((c) => c.tool), ['crapper', 'dryer', 'mutator']);
  assert.deepEqual(p1.commands[0].args, ['a.js', 'c.py', 'd.mjs']);
  assert.deepEqual(p1.commands[1].args, ['c.py']);
  assert.deepEqual(p1.commands[2].args, ['a.js', 'c.py', 'd.mjs']);
  assert.equal(p1.commands[1].bin, path.join('/t', 'dryer'));
  assert.equal(p1.commands[1].cwd, '/r');
  assert.deepEqual(p1.skipped, ['b.md']);
  assert.deepEqual(p1.notes, ['dryer: non supporta a.js', 'dryer: non supporta d.mjs']);
});

test('buildPlan senza file per dryer omette il comando dryer', () => {
  const p = buildPlan({ files: ['a.cjs'], toolsDir: '/t', root: '/r' });
  assert.deepEqual(p.commands.map((c) => c.tool), ['crapper', 'mutator']);
});

test('--run esegue i tool con cwd nella radice del progetto', { skip: process.platform === 'win32' ? 'tool finti POSIX (#!/bin/sh)' : false }, () => {
  const dir = tmp();
  const out = path.join(dir, 'log.txt');
  for (const t of ['crapper', 'dryer', 'mutator']) {
    fs.mkdirSync(path.join(dir, t));
    fs.writeFileSync(path.join(dir, t, t), `#!/bin/sh\necho "${t} $PWD $@" >> "${out}"\n`, { mode: 0o755 });
  }
  const r = run(['--run', 'a.cjs', 'b.py'], dir);
  assert.equal(r.status, 0, r.stderr);
  const lines = fs.readFileSync(out, 'utf8').trim().split('\n');
  assert.equal(lines.length, 3);
  for (const l of lines) assert.ok(l.includes(` ${fs.realpathSync(root)} `), l);
  assert.ok(lines.some((l) => l.startsWith('dryer ') && l.endsWith(' b.py')));
  assert.ok(lines.some((l) => l.startsWith('crapper ') && l.endsWith(' a.cjs b.py')));
});

test('--check stampa la nota sul pin di tree-sitter-language-pack', () => {
  const dir = tmp();
  for (const t of ['crapper', 'dryer', 'mutator']) fs.mkdirSync(path.join(dir, t));
  assert.match(run(['--check'], dir).stdout, /tree-sitter-language-pack<2/);
  assert.match(run(['--check'], tmp()).stdout, /tree-sitter-language-pack<2/);
});

test('buildPlan senza file utili non produce comandi', () => {
  assert.deepEqual(buildPlan({ files: ['a.md'], toolsDir: '/t' }).commands, []);
});

test('--run con tool mancanti non esegue nulla', () => {
  const r = run(['--run', 'a.js'], tmp());
  assert.notEqual(r.status, 0);
  assert.match(r.stdout + r.stderr, /mancan/i);
});

const { main } = require(cli);
const SH = 'C:\\Program Files\\Git\\bin\\sh.exe';

function fakeTools() {
  const dir = tmp();
  for (const t of ['crapper', 'dryer', 'mutator']) fs.mkdirSync(path.join(dir, t));
  return dir;
}

function drive({ platform = 'win32', results = {}, existing = [SH], files = ['a.py'], extra = [], env = {} } = {}) {
  const dir = fakeTools();
  const calls = [];
  const lines = [];
  const spawn = (cmd, args, opts) => {
    calls.push({ cmd, args, opts });
    const tool = [cmd, ...args].map((x) => path.basename(x)).find((x) => ['crapper', 'dryer', 'mutator'].includes(x));
    return results[tool] || { status: 0 };
  };
  const exists = (p) => existing.includes(p) || p.startsWith(dir);
  const status = main(['--run', ...extra, ...files], { UB_TOOLS_DIR: dir, PATH: '', ProgramFiles: 'C:\\Program Files', ...env },
    (s) => lines.push(s), { spawn, platform, exists });
  return { status, calls, lines, dir };
}

test('win32: lancia ogni tool con sh e lo script dentro la cartella del tool', () => {
  const { status, calls, dir } = drive();
  assert.equal(status, 0);
  assert.equal(calls.length, 3);
  for (const c of calls) assert.equal(c.cmd, SH);
  assert.deepEqual(calls.map((c) => c.args[0]), ['crapper', 'dryer', 'mutator'].map((t) => path.join(dir, t, t)));
  assert.deepEqual(calls[0].args.slice(1), ['a.py']);
});

test('win32 senza shell POSIX: errore esplicito e status 1 senza lanciare nulla', () => {
  const { status, calls, lines } = drive({ existing: [] });
  assert.equal(status, 1);
  assert.equal(calls.length, 0);
  assert.match(lines.join('\n'), /shell POSIX|sh\b/i);
});

test('spawn con error o status null: messaggio e status 1', () => {
  const r1 = drive({ results: { crapper: { error: new Error('boom'), status: null } } });
  assert.equal(r1.status, 1);
  assert.match(r1.lines.join('\n'), /crapper.*boom/);
  const r2 = drive({ platform: 'linux', results: { dryer: { status: null, signal: 'SIGKILL' } } });
  assert.equal(r2.status, 1);
  assert.match(r2.lines.join('\n'), /dryer.*SIGKILL/);
});

test('--run esegue sempre crapper, dryer, mutator e restituisce il peggiore', () => {
  const r = drive({ platform: 'linux', results: { dryer: { status: 3 }, mutator: { status: 2 } } });
  assert.equal(r.calls.length, 3);
  assert.equal(r.status, 3);
  assert.equal(r.calls[0].cmd, path.join(r.dir, 'crapper', 'crapper'));
});

test('--run senza receipt: stdio del mutator con stderr in pipe, hint EPERM solo per il mutator con EPERM', () => {
  const r = drive({ platform: 'linux' });
  assert.equal(r.calls[0].opts.stdio, 'inherit');
  assert.deepEqual(r.calls[2].opts.stdio, ['inherit', 'inherit', 'pipe']);
  assert.doesNotMatch(r.lines.join('\n'), /Modalita sviluppatore/);
  const other = drive({ platform: 'linux', results: { crapper: { status: 1, error: Object.assign(new Error('x'), { code: 'EPERM' }) } } });
  assert.doesNotMatch(other.lines.join('\n'), /Modalita sviluppatore/);
});

test('--run con tool mancanti non lancia alcun processo', () => {
  const calls = [];
  const lines = [];
  const status = main(['--run', 'a.js'], { UB_TOOLS_DIR: tmp() }, (s) => lines.push(s),
    { spawn: (...a) => { calls.push(a); return { status: 0 }; }, platform: 'linux', exists: () => true });
  assert.equal(status, 1);
  assert.equal(calls.length, 0);
  assert.equal(lines.some((l) => l.startsWith('> ')), false);
});

test('--test-command e NODE_OPTIONS vanno solo al mutator', () => {
  const r = drive({ platform: 'linux', extra: ['--test-command', 'npm test'] });
  const [cr, dr, mu] = r.calls;
  assert.deepEqual(mu.args, ['--test-command', 'npm test', 'a.py']);
  assert.deepEqual(cr.args, ['a.py']);
  assert.deepEqual(dr.args, ['a.py']);
  assert.equal(mu.opts.env.NODE_OPTIONS, '--preserve-symlinks --preserve-symlinks-main');
  assert.notEqual(cr.opts.env.NODE_OPTIONS, mu.opts.env.NODE_OPTIONS);
});

test('mutator con EPERM: stampa il suggerimento sui symlink', () => {
  const r = drive({ results: { mutator: { status: 1, error: Object.assign(new Error('symlink'), { code: 'EPERM' }) } } });
  assert.equal(r.status, 1);
  assert.match(r.lines.join('\n'), /Modalita sviluppatore/);
  assert.match(r.lines.join('\n'), /Creare collegamenti simbolici/);
});

test('--run senza tool stampa i git clone come prima', () => {
  const lines = [];
  const status = main(['--run', 'a.js'], { UB_TOOLS_DIR: tmp() }, (s) => lines.push(s));
  assert.equal(status, 1);
  assert.match(lines.join('\n'), /mancanti/);
});

// ---- --receipt ----
const crypto = require('node:crypto');
const { parseRunArgs, parseCrapEdn, parseMutateEdn, buildReceipt } = require(cli);

const sha = (data) => crypto.createHash('sha256').update(data).digest('hex');
const outKey = (form, s, e) => JSON.stringify(['src/a.cjs', 'src.a', form, s, e, '===', '!==']);
const ednKey = (form, s, e) => JSON.stringify(outKey(form, s, e));
const formEdn = (id, line, end, k, s, u) => `{:id "${id}" :kind "defn" :file "x" :line ${line} :end-line ${end} :hash "h" :killed ${k} :survived ${s} :uncovered ${u} :sites ${k + s + u}}`;

function mutateEdn({ source = 'src/a.cjs', ns = 'src.a', at = new Date().toISOString(), outcomes = '', forms = '' }) {
  return `{:version 1 :tested-at "${at}" :source "${source}" :namespace "${ns}" :outcomes {${outcomes}} :forms [${forms}]}`;
}

const CRAP_EDN = `{:entries [
  {:name "hot", :namespace "src.a", :complexity 2, :coverage 1.0, :crap 2.0}
  {:name "cold", :namespace "src.a", :complexity 3, :coverage 0.0, :crap 12.0}
  {:name "method", :namespace "src.a.Klass", :complexity 2, :coverage 1.0, :crap 11.5}
  {:name "zzz", :namespace "other.ns", :complexity 9, :coverage 0.0, :crap 90.0}
 ]}`;

function putFile(root, rel, text) {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
}

function receiptRun({ results = {}, writeLcov = true, covStatus = 0, mutateDocs, preCoverage = false, extra, noCommand = false, noCrap = false, staleCrap = false, envExtra = {},
  lcovText, extraCoverage = false, removeCoverage = false, staleCrapDir = false, rootDir } = {}) {
  const toolsDir = fakeTools();
  const root = rootDir || tmp();
  putFile(root, 'src/a.cjs', 'x\r\ny\n');
  putFile(root, 'tests/a.test.cjs', 't\n');
  putFile(root, 'run.json', JSON.stringify({ stages: [{ id: '02', contract: 'phase/CONTEXT.md', inputs: [], outputs: [] }] }));
  if (staleCrap) putFile(root, '.metrics/crap.edn', CRAP_EDN);
  if (staleCrapDir) putFile(root, '.metrics/crap/vecchio.edn', CRAP_EDN);
  if (preCoverage) putFile(root, 'coverage/altro.txt', 'tieni');
  const calls = [];
  const lines = [];
  const docs = mutateDocs || {
    'src.a.edn': mutateEdn({
      outcomes: `${ednKey('defn/hot', 10, 12)} :survived ${ednKey('defn/hot', 20, 22)} :killed`,
      forms: `${formEdn('defn/hot', 2, 4, 1, 1, 0)} ${formEdn('defn/cold', 6, 8, 0, 0, 1)}`,
    }),
    '.src.a.Klass.edn': mutateEdn({ ns: 'src.a.Klass', forms: formEdn('defn/method', 30, 35, 2, 0, 0) }),
    'vecchio.edn': mutateEdn({ at: '2000-01-01T00:00:00+00:00', outcomes: `${ednKey('defn/old', 1, 2)} :survived`, forms: formEdn('defn/old', 1, 2, 0, 1, 0) }),
  };
  const spawn = (cmd, args, opts) => {
    calls.push({ cmd, args, opts });
    if (cmd === process.execPath) {
      if (removeCoverage) fs.rmSync(path.join(root, 'coverage'), { recursive: true, force: true });
      else if (writeLcov) {
        putFile(root, 'coverage/lcov.info', lcovText ?? `SF:${root}/src/a.cjs\nend_of_record\n`);
        if (extraCoverage) putFile(root, 'coverage/extra.txt', 'x');
      }
      return { status: covStatus };
    }
    const tool = path.basename(cmd);
    if (tool === 'crapper' && !noCrap) putFile(root, '.metrics/crap.edn', CRAP_EDN);
    if (tool === 'mutator') for (const [n, text] of Object.entries(docs)) putFile(root, `.metrics/mutate/${n}`, text);
    return results[tool] || { status: 0, stdout: `${tool} ok\n` };
  };
  const argv = extra || ['--run', '--receipt', 'phase', '--test-command', noCommand ? '' : 'node --test tests/a.test.cjs', 'src/a.cjs', 'tests/a.test.cjs'];
  const status = main(argv, { UB_TOOLS_DIR: toolsDir, ...envExtra }, (s) => lines.push(s), { spawn, platform: 'linux', exists: () => true, root });
  const qpath = path.join(root, 'phase', 'output', 'quality.json');
  const quality = fs.existsSync(qpath) ? JSON.parse(fs.readFileSync(qpath, 'utf8')) : null;
  return { status, calls, lines, root, quality, toolsDir };
}

test('parseRunArgs riconosce --receipt', () => {
  assert.deepEqual(parseRunArgs(['--receipt', 'd', 'a.js']), { files: ['a.js'], testCommand: undefined, receipt: 'd' });
});

test('parseCrapEdn legge nome, namespace e crap', () => {
  const entries = parseCrapEdn(CRAP_EDN);
  assert.equal(entries.length, 4);
  assert.deepEqual(entries[1], { name: 'cold', namespace: 'src.a', crap: 12 });
  assert.deepEqual(parseCrapEdn('{:entries []}'), []);
});

test('parseMutateEdn legge forme, sopravvissuti e chiavi con virgolette', () => {
  const d = parseMutateEdn(mutateEdn({
    at: '2026-12-23T17:08:54+00:00',
    outcomes: `${ednKey('defn/hot', 10, 12)} :survived ${ednKey('defn/hot', 20, 22)} :killed`,
    forms: `${formEdn('defn/hot', 2, 4, 1, 1, 0)} ${formEdn('defn/cold', 6, 8, 0, 0, 1)}`,
  }));
  assert.equal(d.source, 'src/a.cjs');
  assert.equal(d.namespace, 'src.a');
  assert.equal(d.testedAt, '2026-12-23T17:08:54+00:00');
  assert.deepEqual(d.forms[1], { id: 'defn/cold', line: 6, endLine: 8, killed: 0, survived: 0, uncovered: 1, sites: 1 });
  assert.equal(d.forms[0].survived, 1);
  assert.deepEqual(d.outcomes.map((o) => o.result), ['survived', 'killed']);
  assert.deepEqual(d.outcomes[0], { key: outKey('defn/hot', 10, 12), file: 'src/a.cjs', form: 'defn/hot', start: 10, end: 12, result: 'survived' });
});

test('--receipt scrive quality.json con log, copertura, crap, sopravvissuti e non coperti', () => {
  const r = receiptRun();
  assert.equal(r.status, 0, r.lines.join('\n'));
  const q = r.quality;
  const p = (rel) => path.join(r.root, rel);
  assert.equal(q.version, 1);
  assert.equal(q.testCommand, 'node --test tests/a.test.cjs');
  assert.deepEqual(q.files, [
    { path: 'src/a.cjs', test: false, sha256: sha('x\ny\n') },
    { path: 'tests/a.test.cjs', test: true, sha256: sha('t\n') },
  ]);
  assert.equal(q.stage, '02');
  assert.equal(q.createdAt, q.finishedAt);
  assert.equal(fs.readdirSync(path.join(r.root, 'phase', 'output')).some((n) => n.includes('.tmp-')), false);
  assert.equal(q.coverage.log, 'phase/output/logs/lcov.info');
  assert.equal(q.coverage.sha256, sha(fs.readFileSync(p(q.coverage.log))));
  for (const t of ['crapper', 'mutator']) {
    assert.equal(q.tools[t].exit, 0);
    assert.equal(q.tools[t].log, `phase/output/logs/${t}.log`);
    assert.equal(fs.readFileSync(p(q.tools[t].log), 'utf8'), `${t} ok\n`);
    assert.equal(q.tools[t].logSha256, sha(`${t} ok\n`));
  }
  assert.equal(q.tools.dryer, undefined);
  assert.deepEqual(q.crap.map((c) => [c.name, c.line, c.endLine, c.crap]), [['hot', 2, 4, 2], ['cold', 6, 8, 12], ['method', 30, 35, 11.5]]);
  assert.ok(q.crap.every((c) => c.file === 'src/a.cjs'));
  assert.deepEqual(q.survivors, [{
    id: sha(outKey('defn/hot', 10, 12)).slice(0, 12), file: 'src/a.cjs', form: 'defn/hot', start: 10, end: 12, line: 2, endLine: 4,
  }]);
  assert.deepEqual(q.uncovered, [{
    id: sha('uncovered\nsrc/a.cjs\ndefn/cold').slice(0, 12), file: 'src/a.cjs', form: 'defn/cold', line: 6, endLine: 8, count: 1,
  }]);
  assert.match(r.lines.join('\n'), /^ricevuta: phase\/output\/quality\.json$/m);
  assert.match(r.lines.join('\n'), /^crapper ok$/m);
  assert.equal(fs.existsSync(p('coverage')), false);
});

test('--receipt genera lcov con gli argomenti previsti e il NODE_OPTIONS del mutator', () => {
  const r = receiptRun();
  const cov = r.calls[0];
  assert.equal(cov.cmd, process.execPath);
  assert.deepEqual(cov.args, ['--test', '--experimental-test-coverage', '--test-reporter=lcov', '--test-reporter-destination=coverage/lcov.info', 'tests/a.test.cjs']);
  assert.equal(cov.opts.cwd, r.root);
  assert.equal(cov.opts.env.NODE_OPTIONS, '--preserve-symlinks --preserve-symlinks-main');
  assert.deepEqual(r.calls.slice(1).map((c) => path.basename(c.cmd)), ['crapper', 'mutator']);
  assert.deepEqual(r.calls[1].opts.stdio, ['inherit', 'pipe', 'pipe']);
  assert.equal(r.calls[1].opts.maxBuffer, 1 << 28);
  assert.equal(r.calls[1].opts.cwd, r.root);
});

test('--receipt registra l exit dei tool senza fallire e conserva la cartella coverage esistente', () => {
  const r = receiptRun({ results: { crapper: { status: 3, stdout: '' } }, preCoverage: true });
  assert.equal(r.status, 0);
  assert.equal(r.quality.tools.crapper.exit, 3);
  assert.equal(fs.readFileSync(path.join(r.root, 'coverage', 'altro.txt'), 'utf8'), 'tieni');
  assert.equal(fs.existsSync(path.join(r.root, 'coverage', 'lcov.info')), false);
});

test('--receipt non eredita NODE_TEST_CONTEXT nella generazione della copertura', () => {
  const r = receiptRun({ envExtra: { NODE_TEST_CONTEXT: 'child-v8', ALTRA: 'si' } });
  assert.equal(r.status, 0);
  assert.equal('NODE_TEST_CONTEXT' in r.calls[0].opts.env, false);
  assert.equal(r.calls[0].opts.env.ALTRA, 'si');
});

test('--receipt scarta un crap.edn vecchio se crapper non scrive nulla', () => {
  const r = receiptRun({ noCrap: true, staleCrap: true });
  assert.equal(r.status, 0);
  assert.deepEqual(r.quality.crap, []);
  assert.equal(fs.existsSync(path.join(r.root, '.metrics', 'crap.edn')), false);
});

test('--receipt senza risultati recenti del mutator segna il file come missing', () => {
  const r = receiptRun({ mutateDocs: { 'vecchio.edn': mutateEdn({ at: '2000-01-01T00:00:00+00:00' }) } });
  assert.equal(r.status, 0);
  assert.deepEqual(r.quality.survivors, [{ id: 'missing', file: 'src/a.cjs', form: null }]);
  assert.deepEqual(r.quality.uncovered, []);
  assert.equal(r.quality.crap.length, 2);
  assert.deepEqual(r.quality.crap.map((c) => c.line), [null, null]);
});

test('--receipt senza lcov o con test falliti esce 1 senza ricevuta e ripulisce', () => {
  const noLcov = receiptRun({ writeLcov: false });
  assert.equal(noLcov.status, 1);
  assert.equal(noLcov.quality, null);
  assert.equal(noLcov.calls.length, 1);
  assert.match(noLcov.lines.join('\n'), /lcov/);
  assert.equal(fs.existsSync(path.join(noLcov.root, 'coverage')), false);
  const failed = receiptRun({ covStatus: 1 });
  assert.equal(failed.status, 1);
  assert.equal(failed.quality, null);
  assert.equal(failed.calls.length, 1);
});

test('--receipt con spawn in errore o senza codice esce 1 senza ricevuta', () => {
  const r1 = receiptRun({ results: { mutator: { error: new Error('boom'), status: null } } });
  assert.equal(r1.status, 1);
  assert.equal(r1.quality, null);
  const r2 = receiptRun({ results: { crapper: { status: null, signal: 'SIGKILL' } } });
  assert.equal(r2.status, 1);
  assert.equal(r2.quality, null);
});

test('--receipt senza --test-command node --test esce 2', () => {
  const r = receiptRun({ noCommand: true });
  assert.equal(r.status, 2);
  assert.equal(r.calls.length, 0);
  assert.match(r.lines.join('\n'), /--receipt richiede/);
  const bad = receiptRun({ extra: ['--run', '--receipt', 'phase', '--test-command', 'node --test', 'src/a.cjs'] });
  assert.equal(bad.status, 2);
});

test('--receipt elimina un vecchio lcov prima di generarlo', () => {
  const root = tmp();
  putFile(root, 'coverage/lcov.info', 'vecchio');
  const r = receiptRun({ writeLcov: false });
  assert.equal(r.status, 1);
  const lines = [];
  const status = main(['--run', '--receipt', 'p', '--test-command', 'node --test t.cjs', 'a.cjs'], { UB_TOOLS_DIR: fakeTools() }, (s) => lines.push(s),
    { spawn: () => ({ status: 0 }), platform: 'linux', exists: () => true, root });
  assert.equal(status, 1);
  assert.equal(fs.existsSync(path.join(root, 'coverage', 'lcov.info')), false);
});

test('buildReceipt usa il namespace derivato dal percorso quando manca l EDN', () => {
  const root = tmp();
  putFile(root, '.metrics/crap.edn', '{:entries [{:name "f", :namespace ".claude.hooks.x", :complexity 1, :coverage 1.0, :crap 1.0}]}');
  putFile(root, 'run.json', JSON.stringify({ stages: [{ id: 'sp', contract: 'p/CONTEXT.md', inputs: [], outputs: [] }] }));
  putFile(root, 'p/output/logs/lcov.info', 'SF:x\n');
  putFile(root, 'p/output/logs/crapper.log', '');
  const q = buildReceipt(root, 'p', { files: ['.claude/hooks/x.cjs'], testCommand: 'node --test t', results: { crapper: 0 }, startedAt: Date.now() });
  assert.deepEqual(q.crap, [{ file: '.claude/hooks/x.cjs', name: 'f', line: null, endLine: null, crap: 1 }]);
  assert.deepEqual(q.survivors, [{ id: 'missing', file: '.claude/hooks/x.cjs', form: null }]);
  assert.deepEqual(q.files, []);
  assert.equal(q.stage, 'sp');
});

test('parseCrapEdn scarta voci con nome o crap non leggibili', () => {
  const text = '{:entries [{:name "a" :crap abc} {:namespace "n" :crap 3.0} {:name "ok" :namespace "n" :crap 1.5}]}';
  assert.deepEqual(parseCrapEdn(text), [{ name: 'ok', namespace: 'n', crap: 1.5 }]);
});

test('parseMutateEdn accetta chiavi array da 5 elementi e scarta le altre', () => {
  const raw = (v) => JSON.stringify(JSON.stringify(v));
  const outcomes = [raw('abcdefg'), raw(['src/a.cjs', 'ns', 'defn/x', 1]), raw(['src/a.cjs', 'ns', 'defn/x', 1, 2])]
    .map((k) => `${k} :survived`).join(' ');
  const d = parseMutateEdn(mutateEdn({ outcomes }));
  assert.deepEqual(d.outcomes.map((o) => [o.file, o.form, o.start, o.end]), [['src/a.cjs', 'defn/x', 1, 2]]);
});

test('parseMutateEdn: una form senza contatori li vale 0', () => {
  const d = parseMutateEdn(mutateEdn({ forms: '{:id "defn/x" :line 1 :end-line 2}' }));
  assert.deepEqual(d.forms, [{ id: 'defn/x', line: 1, endLine: 2, killed: 0, survived: 0, uncovered: 0, sites: 0 }]);
});

test('buildReceipt include il risultato del mutator a startedAt - 1000 e scarta quello precedente', () => {
  const startedAt = 1800000000000;
  const survivorsFor = (testedAt) => {
    const root = tmp();
    putFile(root, 'run.json', JSON.stringify({ stages: [{ id: 'sp', contract: 'p/CONTEXT.md', inputs: [], outputs: [] }] }));
    putFile(root, 'p/output/logs/lcov.info', 'SF:x\n');
    putFile(root, 'p/output/logs/crapper.log', '');
    putFile(root, '.metrics/mutate/a.edn', mutateEdn({ at: new Date(testedAt).toISOString() }));
    return buildReceipt(root, 'p', { files: ['src/a.cjs'], testCommand: 'node --test t', results: { crapper: 0 }, startedAt }).survivors;
  };
  assert.deepEqual(survivorsFor(startedAt - 1000), []);
  assert.deepEqual(survivorsFor(startedAt - 1001), [{ id: 'missing', file: 'src/a.cjs', form: null }]);
});

test('--receipt: lcov di 0 byte non vale, di 1 byte si', () => {
  const empty = receiptRun({ lcovText: '' });
  assert.equal(empty.status, 1);
  assert.equal(empty.quality, null);
  assert.equal(receiptRun({ lcovText: 'x' }).status, 0);
});

test('--receipt ripulisce coverage creata con altri file e tollera che sparisca', () => {
  const extra = receiptRun({ extraCoverage: true });
  assert.equal(extra.status, 0);
  assert.equal(fs.existsSync(path.join(extra.root, 'coverage')), false);
  const gone = receiptRun({ removeCoverage: true });
  assert.equal(gone.status, 1);
});

test('--receipt elimina anche una cartella .metrics/crap con file vecchi', () => {
  const r = receiptRun({ noCrap: true, staleCrapDir: true });
  assert.equal(r.status, 0);
  assert.deepEqual(r.quality.crap, []);
  assert.equal(fs.existsSync(path.join(r.root, '.metrics', 'crap')), false);
});

test('CLAUDE.md cita ub-mode', () => {
  assert.match(fs.readFileSync(path.join(root, 'CLAUDE.md'), 'utf8'), /ub-mode/);
});

test('SKILL.md non contiene "main line" fuori dalla nota di adattamento', () => {
  const s = fs.readFileSync(path.join(root, '.claude', 'skills', 'ub-mode', 'SKILL.md'), 'utf8');
  const idx = s.indexOf('## Strumenti e adattamenti Caronte');
  assert.ok(idx >= 0);
  const outside = s.slice(0, idx) + s.slice(s.indexOf('\n# ', idx + 1) >= 0 ? s.indexOf('\n# ', idx + 1) : s.length);
  assert.doesNotMatch(outside, /main line/);
});

test('--receipt assoluto: cartella fuori dalla root, stage dal piano, log e ricevuta senza concatenare la root', () => {
  const planDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ubq-plan-'));
  const dir = path.join(planDir, '3a785cd4-07aa-43da-a181-51eec3719381', 'quality');
  const r = receiptRun({ extra: ['--run', '--receipt', dir, '--test-command', 'node --test tests/a.test.cjs', 'src/a.cjs', 'tests/a.test.cjs'] });
  assert.equal(r.status, 0, r.lines.join('\n'));
  const q = JSON.parse(fs.readFileSync(path.join(dir, 'output', 'quality.json'), 'utf8'));
  assert.equal(q.stage, '3a785cd4-07aa-43da-a181-51eec3719381');
  assert.equal(q.coverage.log, `${dir}/output/logs/lcov.info`);
  assert.equal(q.coverage.sha256, sha(fs.readFileSync(q.coverage.log)));
  assert.equal(q.tools.crapper.log, `${dir}/output/logs/crapper.log`);
  assert.equal(q.tools.crapper.logSha256, sha(fs.readFileSync(q.tools.crapper.log)));
  assert.deepEqual(r.lines.filter((l) => l.startsWith('ricevuta:')), [`ricevuta: ${dir}/output/quality.json`]);
  assert.equal(fs.existsSync(path.join(r.root, dir)), false);
  assert.equal(fs.existsSync(path.join(r.root, 'phase')), false);
});

test('--receipt relativo con sottocartelle senza run.json accanto fallisce sotto la root', () => {
  const rootDir = tmp();
  assert.throws(
    () => receiptRun({ rootDir, extra: ['--run', '--receipt', 'a/b', '--test-command', 'node --test tests/a.test.cjs', 'src/a.cjs'] }),
    (e) => e.code === 'ENOENT' && e.path === path.join(rootDir, 'a', 'run.json'),
  );
  assert.equal(fs.existsSync(path.join(rootDir, 'a', 'b', 'output', 'logs', 'crapper.log')), true);
});

test('--receipt assoluto dentro un manifest usa lo stage del manifest', () => {
  const holder = fs.mkdtempSync(path.join(os.tmpdir(), 'ubq-abs-'));
  const dir = path.join(holder, 'ph');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(holder, 'run.json'), JSON.stringify({ stages: [{ id: 'S9', contract: `${toPosixPath(dir)}/CONTEXT.md`, inputs: [], outputs: [] }] }));
  const r = receiptRun({ extra: ['--run', '--receipt', dir, '--test-command', 'node --test tests/a.test.cjs', 'src/a.cjs'] });
  assert.equal(r.status, 0, r.lines.join('\n'));
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'output', 'quality.json'), 'utf8')).stage, 'S9');
});

const toPosixPath = (p) => p.replace(/\\/g, '/');
