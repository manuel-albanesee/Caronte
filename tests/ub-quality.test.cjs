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
const { checkOutput } = require('./helpers/lint-fixture.cjs');

const BASE_COMMIT = 'a'.repeat(40);

function run(args, toolsDir) {
  return spawnSync(process.execPath, [cli, ...args], {
    encoding: 'utf8',
    env: { ...process.env, UB_TOOLS_DIR: toolsDir },
  });
}

const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const MADE = [];
const mk = (prefix) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix)); MADE.push(d); return d; };
test.after(() => { for (const d of MADE) fs.rmSync(d, { recursive: true, force: true }); });

function tmp() {
  return mk('ub-quality-');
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
  // C/DR1: il dryer copre ora anche la famiglia JS (copie rinominate), quindi src/a.js non e' piu' scartato
  assert.match(r.stdout, new RegExp(`^${esc(path.join(dir, 'dryer'))} src/a\\.js lib/b\\.py$`, 'm'));
  assert.match(r.stdout, new RegExp(`^${esc(path.join(dir, 'mutator'))} src/a\\.js lib/b\\.py$`, 'm'));
  assert.doesNotMatch(r.stdout, /dryer: non supporta/);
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
  assert.match(r.stdout, new RegExp(`^${esc(path.join(dir, 'dryer'))} y\\.cjs$`, 'm'));
  assert.doesNotMatch(r.stdout, /dryer: non supporta/);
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
  assert.deepEqual(p1.commands[1].args, ['a.js', 'c.py', 'd.mjs']);
  assert.deepEqual(p1.commands[2].args, ['a.js', 'c.py', 'd.mjs']);
  assert.equal(p1.commands[1].bin, path.join('/t', 'dryer'));
  assert.equal(p1.commands[1].cwd, '/r');
  assert.deepEqual(p1.skipped, ['b.md']);
  assert.deepEqual(p1.notes, []);
});

test('buildPlan: il dryer c e per la famiglia JS e manca senza file supportati', () => {
  const p = buildPlan({ files: ['a.cjs'], toolsDir: '/t', root: '/r' });
  assert.deepEqual(p.commands.map((c) => c.tool), ['crapper', 'dryer', 'mutator']);
  const q = buildPlan({ files: ['a.md', 'a.txt'], toolsDir: '/t', root: '/r' });
  assert.equal(q.commands.some((c) => c.tool === 'dryer'), false);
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
  assert.ok(lines.some((l) => l.startsWith('dryer ') && l.endsWith(' a.cjs b.py')));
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
  const r = drive({ platform: 'linux', extra: ['--test-command', 'npm test', '--workers', '2'] });
  const [cr, dr, mu] = r.calls;
  assert.deepEqual(mu.args, ['--test-command', 'npm test', '--max-workers', '2', 'a.py']);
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

const CANARY_NAME = '__caronte_canary__.ts';
const candEdn = (score, l, r) => `{:score ${score} :language "ts" :left-nodes 30 :right-nodes 30 :left {:file "${l.file}" :start-line ${l.start} :end-line ${l.end}} :right {:file "${r.file}" :start-line ${r.start} :end-line ${r.end}}}`;

// Dryer finto: scrive <--root>/.metrics/dry.edn con la coppia canarino-copia per ogni copia ricevuta (salvo `skip`) piu' le coppie date.
function fakeDryerRun(args, dry = {}) {
  const tmpRoot = args[args.indexOf('--root') + 1];
  const names = args.slice(args.indexOf('--format') + 2);
  const cands = [];
  for (const f of names.filter((n) => n !== CANARY_NAME && !(dry.skip || []).includes(n))) {
    const text = fs.readFileSync(path.join(tmpRoot, f), 'utf8');
    if (spawnSync(process.execPath, ['--check', '-'], { input: text }).status !== 0) continue; // sintassi errata: nessun canarino
    const at = text.split('\n').findIndex((l) => l.includes('function __caronteDryCanary__')) + 1;
    if (at > 0) cands.push(candEdn(1.0, { file: f, start: at, end: at + 8 }, { file: CANARY_NAME, start: 1, end: 9 }));
  }
  cands.push(...(typeof dry.pairs === 'function' ? dry.pairs(names, tmpRoot) : dry.pairs || []));
  fs.mkdirSync(path.join(tmpRoot, '.metrics'), { recursive: true });
  fs.writeFileSync(path.join(tmpRoot, '.metrics', 'dry.edn'), `{:candidates [${cands.join(' ')}]}\n`);
  return { status: dry.status ?? 0, stdout: 'dryer ok\n' };
}

function receiptRun({ dry, results = {}, writeLcov = true, covStatus = 0, mutateDocs, preCoverage = false, extra, noCommand = false, noCrap = false, staleCrap = false, envExtra = {},
  lcovText, extraCoverage = false, removeCoverage = false, staleCrapDir = false, rootDir, review, flags = [], seedMetrics, realGit = false, onMutator, keepSource = false, noManifest = false, onSpawn, deps } = {}) {
  const toolsDir = fakeTools();
  if (realGit) putFile(toolsDir, 'mutator/src/mutator/m.py', 'x = 1\n');
  const root = rootDir || tmp();
  if (!keepSource || !fs.existsSync(path.join(root, 'src/a.cjs'))) putFile(root, 'src/a.cjs', 'x\r\ny\n');
  putFile(root, 'tests/a.test.cjs', 't\n');
  if (!noManifest) putFile(root, 'run.json', JSON.stringify({ stages: [{ id: '02', contract: 'phase/CONTEXT.md', inputs: [], outputs: [] }] }));
  if (staleCrap) putFile(root, '.metrics/crap.edn', CRAP_EDN);
  if (staleCrapDir) putFile(root, '.metrics/crap/vecchio.edn', CRAP_EDN);
  if (preCoverage) putFile(root, 'coverage/altro.txt', 'tieni');
  const reviewJson = JSON.stringify({ baseCommit: BASE_COMMIT, ...review });
  const rcAt = extra ? extra.indexOf('--receipt') : -1;
  const reviewDir = path.resolve(root, rcAt >= 0 ? extra[rcAt + 1] : 'phase'); // ricevuta fuori da phase: review.json nella sua cartella (assoluta o relativa alla root)
  if (!(realGit && fs.existsSync(path.join(reviewDir, 'output', 'review.json')))) putFile(reviewDir, 'output/review.json', reviewJson); // con git vero tiene la review vera gia' scritta
  for (const [n, t] of Object.entries(seedMetrics || {})) putFile(root, `.metrics/mutate/${n}`, t);
  const calls = [];
  const lines = [];
  const docs = mutateDocs || {
    'src.a.edn': mutateEdn({
      outcomes: `${ednKey('defn/hot', 10, 12)} :survived ${ednKey('defn/hot', 20, 22)} :killed`,
      forms: `${formEdn('defn/hot', 2, 4, 1, 1, 0)} ${formEdn('defn/cold', 6, 8, 0, 0, 1)}`,
    }),
    '.src.a.Klass.edn': mutateEdn({ ns: 'src.a.Klass', forms: formEdn('defn/method', 30, 35, 2, 0, 0) }),
    // B/D7: il vecchio snapshot con tested-at 2000 non e' piu' scartato per data (coperto da buildReceipt D7)
  };
  const spawn = (cmd, args, opts) => {
    // il passo lint e' provato in tests/ub-quality-lint.test.cjs
    if (String(args && args[0]).endsWith('lint.cjs')) return { status: 0, stdout: `${checkOutput(root, args[args.indexOf('--base') + 1], args.slice(args.indexOf('--json') + 1))}\n` };
    calls.push({ cmd, args, opts });
    const early = onSpawn && onSpawn(cmd, args, opts);
    if (early) return early;
    if (realGit && cmd === 'git') return spawnSync(cmd, args, { ...opts, encoding: 'utf8' });
    if (cmd === process.execPath) {
      if (removeCoverage) fs.rmSync(path.join(root, 'coverage'), { recursive: true, force: true });
      else if (writeLcov) {
        putFile(root, 'coverage/lcov.info', lcovText ?? `SF:${root}/src/a.cjs\nend_of_record\n`);
        if (extraCoverage) putFile(root, 'coverage/extra.txt', 'x');
      }
      return { status: covStatus };
    }
    const tool = path.basename(cmd);
    if (tool === 'dryer' && !results.dryer) return fakeDryerRun(args, dry);
    if (tool === 'crapper' && !noCrap) putFile(root, '.metrics/crap.edn', CRAP_EDN);
    if (tool === 'mutator' && onMutator) return onMutator(args, root, calls.filter((x) => path.basename(x.cmd) === 'mutator').length, opts);
    if (tool === 'mutator') for (const [n, text] of Object.entries(docs)) putFile(root, `.metrics/mutate/${n}`, text);
    return results[tool] || { status: 0, stdout: `${tool} ok\n` };
  };
  const argv = extra || ['--run', '--receipt', 'phase', '--test-command', noCommand ? '' : 'node --test tests/a.test.cjs', ...flags, 'src/a.cjs', 'tests/a.test.cjs'];
  const status = main(argv, { UB_TOOLS_DIR: toolsDir, ...envExtra }, (s) => lines.push(s), { spawn, platform: 'linux', exists: () => true, root, ...deps });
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
  assert.equal(q.version, 2); // C/D5: ricevuta v2
  assert.equal(typeof q.host.cpus, 'number');
  assert.equal(q.host.loadavg.length, 3);
  assert.equal(q.testCommand, 'node --test tests/a.test.cjs');
  // B: il file sorgente porta l'oggetto mutation dell'invocazione per-file; il test no.
  const { mutation, ...srcEntry } = q.files[0];
  assert.deepEqual(srcEntry, { path: 'src/a.cjs', test: false, sha256: sha('x\ny\n') });
  assert.deepEqual(q.files[1], { path: 'tests/a.test.cjs', test: true, sha256: sha('t\n') });
  assert.equal(mutation.mode, 'full');
  assert.equal(mutation.log.path, 'phase/output/logs/mutator-1.log');
  assert.equal(q.stage, '02');
  assert.equal(q.createdAt, q.finishedAt);
  assert.equal(fs.readdirSync(path.join(r.root, 'phase', 'output')).some((n) => n.includes('.tmp-')), false);
  assert.equal(q.coverage.log, 'phase/output/logs/lcov.info');
  assert.equal(q.coverage.sha256, sha(fs.readFileSync(p(q.coverage.log))));
  for (const t of ['crapper', 'dryer', 'mutator']) {
    assert.equal(q.tools[t].exit, 0);
    assert.equal(q.tools[t].log, `phase/output/logs/${t}.log`);
    assert.equal(fs.readFileSync(p(q.tools[t].log), 'utf8'), `${t} ok\n`);
    assert.equal(q.tools[t].logSha256, sha(`${t} ok\n`));
  }
  assert.equal(q.dry.edn.path, 'phase/output/logs/dry.edn');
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
  // B: cacheOf interroga git (git rev-parse) prima del mutator: lo filtro, non e' un tool di qualita'.
  const tools = r.calls.slice(1).filter((c) => c.cmd !== 'git');
  assert.deepEqual(tools.map((c) => path.basename(c.cmd)), ['crapper', 'dryer', 'mutator']); // C: il dryer gira tra crapper e mutator
  assert.deepEqual(tools[0].opts.stdio, ['inherit', 'pipe', 'pipe']);
  assert.equal(tools[2].opts.maxBuffer, 1 << 28);
  assert.equal(tools[2].opts.cwd, r.root);
  assert.notEqual(tools[1].opts.cwd, r.root); // il dryer lavora sulle copie, mai nel repository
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

test('--receipt senza invocazione del mutator per il file lo segna come missing', () => {
  // B/D7: senza filtro tested-at conta solo l'invocazione; un file mai passato al mutator resta missing.
  const root = tmp();
  putFile(root, 'run.json', JSON.stringify({ stages: [{ id: 'sp', contract: 'p/CONTEXT.md', inputs: [], outputs: [] }] }));
  putFile(root, 'p/output/logs/lcov.info', 'SF:x\n');
  putFile(root, 'p/output/logs/crapper.log', '');
  putFile(root, '.metrics/mutate/a.edn', mutateEdn({ at: new Date().toISOString(), outcomes: `${ednKey('defn/hot', 1, 2)} :survived`, forms: formEdn('defn/hot', 1, 2, 0, 1, 0) }));
  const q = buildReceipt(root, 'p', { files: ['src/a.cjs'], testCommand: 'node --test t', results: { crapper: 0 }, startedAt: 1 });
  assert.deepEqual(q.survivors, [{ id: 'missing', file: 'src/a.cjs', form: null }]);
  const r = receiptRun({ mutateDocs: { 'vecchio.edn': mutateEdn({ at: '2000-01-01T00:00:00+00:00' }) } });
  assert.equal(r.status, 0);
  // l'invocazione c'e' stata (snapshot del file assente): nessun sopravvissuto e nessun missing
  assert.deepEqual(r.quality.survivors, []);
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

test('buildReceipt (D7): tested-at recente senza invocazione non entra, forma eseguita si anche se vecchia', () => {
  const build = (testedAt, mutations) => {
    const root = tmp();
    putFile(root, 'run.json', JSON.stringify({ stages: [{ id: 'sp', contract: 'p/CONTEXT.md', inputs: [], outputs: [] }] }));
    putFile(root, 'p/output/logs/lcov.info', 'SF:x\n');
    putFile(root, 'p/output/logs/crapper.log', '');
    putFile(root, '.metrics/mutate/a.edn', mutateEdn({ at: new Date(testedAt).toISOString(), outcomes: `${ednKey('defn/hot', 10, 12)} :survived`, forms: formEdn('defn/hot', 2, 4, 0, 1, 0) }));
    return buildReceipt(root, 'p', { files: ['src/a.cjs'], testCommand: 'node --test t', results: { crapper: 0 }, startedAt: 1800000000000, mutations }).survivors;
  };
  const recent = 1800000000000 + 5000;
  assert.deepEqual(build(recent, {}), [{ id: 'missing', file: 'src/a.cjs', form: null }]);
  const old = build(1000, { 'src/a.cjs': { exit: 0 } });
  assert.equal(old.length, 1);
  assert.equal(old[0].form, 'defn/hot');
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
  const planDir = mk('ubq-plan-');
  const dir = path.join(planDir, '3a785cd4-07aa-43da-a181-51eec3719381', 'quality');
  const r = receiptRun({ extra: ['--run', '--receipt', dir, '--test-command', 'node --test tests/a.test.cjs', 'src/a.cjs', 'tests/a.test.cjs'] });
  assert.equal(r.status, 0, r.lines.join('\n'));
  const q = JSON.parse(fs.readFileSync(path.join(dir, 'output', 'quality.json'), 'utf8'));
  assert.equal(q.stage, '3a785cd4-07aa-43da-a181-51eec3719381');
  assert.equal(q.coverage.log, `${toPosixPath(dir)}/output/logs/lcov.info`);
  assert.equal(q.coverage.sha256, sha(fs.readFileSync(q.coverage.log)));
  assert.equal(q.tools.crapper.log, `${toPosixPath(dir)}/output/logs/crapper.log`);
  assert.equal(q.tools.crapper.logSha256, sha(fs.readFileSync(q.tools.crapper.log)));
  assert.deepEqual(r.lines.filter((l) => l.startsWith('ricevuta:')), [`ricevuta: ${toPosixPath(dir)}/output/quality.json`]);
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
  const holder = mk('ubq-abs-');
  const dir = path.join(holder, 'ph');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(holder, 'run.json'), JSON.stringify({ stages: [{ id: 'S9', contract: `${toPosixPath(dir)}/CONTEXT.md`, inputs: [], outputs: [] }] }));
  const r = receiptRun({ extra: ['--run', '--receipt', dir, '--test-command', 'node --test tests/a.test.cjs', 'src/a.cjs'] });
  assert.equal(r.status, 0, r.lines.join('\n'));
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'output', 'quality.json'), 'utf8')).stage, 'S9');
});

const toPosixPath = (p) => p.replace(/\\/g, '/');

const bail = require(path.join(root, 'tools', 'ub-quality', 'bail-runner.cjs'));

function bailTmp() { return mk('ubq-bail-'); }

test('bail-runner: nessun file -> 2 e nessun processo', () => {
  let n = 0;
  assert.equal(bail.run([], {}, { spawn: () => { n++; return { status: 0 }; } }), 2);
  assert.equal(n, 0);
});

test('bail-runner (o6): esegue nell ordine degli argomenti, senza shell, e si ferma al primo non zero', () => {
  const d = bailTmp();
  const big = path.join(d, 'big.js'); const small = path.join(d, 'small.js'); const mid = path.join(d, 'mid.js');
  fs.writeFileSync(big, 'xxxxxxxx'); fs.writeFileSync(small, 'x'); fs.writeFileSync(mid, 'xxx');
  const calls = [];
  const spawn = (cmd, args, opts) => { calls.push({ cmd, args, opts }); return { status: calls.length === 2 ? 3 : 0 }; };
  assert.equal(bail.run([big, mid, small], {}, { spawn }), 3);
  assert.deepEqual(calls.map((c) => c.args), [['--test', big], ['--test', mid]]);
  assert.equal(calls[0].cmd, process.execPath);
  assert.equal(calls[0].opts.stdio, 'inherit');
  assert.equal(calls[0].opts.shell, undefined);
  const all = [];
  assert.equal(bail.run([big, small, mid], {}, { spawn: (c, a) => { all.push(a[1]); return { status: 0 }; } }), 0);
  assert.deepEqual(all, [big, small, mid]);
  assert.equal('sortBySize' in bail, false);
  fs.rmSync(d, { recursive: true, force: true });
});

test('bail-runner: cartella E gia cancellata dal figlio -> exit 0, nessuna eccezione, E assente', () => {
  const d = bailTmp(); const f = path.join(d, 'a.js'); fs.writeFileSync(f, 'x');
  let e;
  const spawn = (c, a, o) => { e = o.env.TMPDIR; fs.rmSync(e, { recursive: true, force: true }); return { status: 0 }; };
  assert.equal(bail.run([f], { UB_BAIL_TMP: d }, { spawn }), 0);
  assert.equal(fs.existsSync(e), false);
  fs.rmSync(d, { recursive: true, force: true });
});

test('bail-runner: tutti verdi -> 0; stato null -> 1', () => {
  const f = path.join(bailTmp(), 'a.js'); fs.writeFileSync(f, 'x');
  assert.equal(bail.run([f], {}, { spawn: () => ({ status: 0 }) }), 0);
  assert.equal(bail.run([f], {}, { spawn: () => ({ status: null }) }), 1);
});

test('bail-runner: UB_BAIL_LOG ha start e end con id unico, E esiste solo durante i test e viene tolta', () => {
  const d = bailTmp(); const log = path.join(d, 'bail.log'); const f = path.join(d, 'a.js');
  fs.writeFileSync(f, 'x'); fs.writeFileSync(log, '');
  let seen = null;
  const spawn = (c, a, o) => {
    const e = o.env.TMPDIR;
    seen = { tmp: e, same: o.env.TMP === e && o.env.TEMP === e, owner: fs.readFileSync(path.join(e, '.owner'), 'utf8'), base: path.dirname(e) };
    return { status: 0 };
  };
  const env = { UB_BAIL_LOG: log, UB_BAIL_TMP: d };
  bail.run([f], env, { spawn }); bail.run([f], env, { spawn });
  const lines = fs.readFileSync(log, 'utf8').trim().split('\n');
  assert.equal(lines.length, 4);
  const ids = lines.filter((l) => l.startsWith('start ')).map((l) => l.slice(6));
  assert.equal(new Set(ids).size, 2);
  assert.deepEqual(lines.filter((l) => l.startsWith('end ')).map((l) => l.slice(4)), ids);
  assert.equal(seen.same, true);
  assert.equal(seen.owner, String(process.pid));
  assert.equal(seen.base, d);
  assert.match(path.basename(seen.tmp), /^br-/);
  assert.equal(fs.existsSync(seen.tmp), false);
  fs.rmSync(d, { recursive: true, force: true });
});

test('bail-runner: senza UB_BAIL_TMP non crea cartelle e non passa TMPDIR', () => {
  const f = path.join(bailTmp(), 'a.js'); fs.writeFileSync(f, 'x');
  let opts;
  bail.run([f], { PATH: 'p' }, { spawn: (c, a, o) => { opts = o; return { status: 0 }; } });
  assert.equal(opts.env.TMPDIR, undefined);
});

test('bail-runner: pulizia delle cartelle br-* orfane solo con .owner valido e pid morto', () => {
  const d = bailTmp();
  const mk = (n, owner) => { const p = path.join(d, n); fs.mkdirSync(p); if (owner !== undefined) fs.writeFileSync(path.join(p, '.owner'), owner); return p; };
  const dead = mk('br-dead', '999999'); const none = mk('br-none'); const bad = mk('br-bad', 'abc');
  const zero = mk('br-zero', '0'); const mine = mk('br-mine', String(process.pid)); const other = mk('zz-dead', '999999');
  const eperm = mk('br-eperm', '4242');
  const kill = (pid) => { if (pid === 4242) { const e = new Error('x'); e.code = 'EPERM'; throw e; } if (pid === 999999) { const e = new Error('x'); e.code = 'ESRCH'; throw e; } };
  const realKill = process.kill;
  process.kill = kill;
  try { bail.cleanStale(d, fs); } finally { process.kill = realKill; }
  assert.equal(fs.existsSync(dead), false);
  for (const keep of [none, bad, zero, mine, other, eperm]) assert.equal(fs.existsSync(keep), true, keep);
  fs.rmSync(d, { recursive: true, force: true });
});

test('bail-runner: cleanStale tollera la cartella orfana cancellata da un altro runner prima della rimozione', () => {
  const d = bailTmp();
  const dead = path.join(d, 'br-dead'); fs.mkdirSync(dead); fs.writeFileSync(path.join(dead, '.owner'), '999999');
  let calls = 0;
  const racing = { ...fs, rmSync: (p, o) => { calls++; fs.rmSync(p, { recursive: true, force: true }); return fs.rmSync(p, o); } };
  const realKill = process.kill;
  process.kill = () => { const e = new Error('x'); e.code = 'ESRCH'; throw e; };
  try {
    assert.doesNotThrow(() => bail.cleanStale(d, racing));
    assert.equal(fs.existsSync(dead), false);
    assert.equal(calls, 1);
  } finally { process.kill = realKill; fs.rmSync(d, { recursive: true, force: true }); }
});

test('bail-runner: pidAlive distingue ESRCH, EPERM e vivo', () => {
  const k = (code) => () => { const e = new Error('x'); e.code = code; throw e; };
  assert.equal(bail.pidAlive(1, k('ESRCH')), false);
  assert.equal(bail.pidAlive(1, k('EPERM')), true);
  assert.equal(bail.pidAlive(1, () => true), true);
});

test('bail-runner: ENOSPC su mkdtemp -> riga enospc nel log, errore su stderr, exit 1; altri errori risalgono', () => {
  const d = bailTmp(); const log = path.join(d, 'l.log'); const f = path.join(d, 'a.js');
  fs.writeFileSync(f, 'x'); fs.writeFileSync(log, '');
  const mkErr = (code) => ({ ...fs, mkdtempSync: () => { const e = new Error('disco pieno'); e.code = code; throw e; } });
  let err = '';
  const env = { UB_BAIL_LOG: log, UB_BAIL_TMP: d };
  let spawned = 0;
  const spawn = () => { spawned++; return { status: 0 }; };
  assert.equal(bail.run([f], env, { fs: mkErr('ENOSPC'), spawn, err: (m) => { err += m; } }), 1);
  assert.equal(spawned, 0);
  assert.match(err, /disco pieno/);
  assert.match(fs.readFileSync(log, 'utf8'), /^start (\S+)\nenospc \1 disco pieno\nend \1\n$/);
  assert.throws(() => bail.run([f], env, { fs: mkErr('EACCES'), spawn }), /disco pieno/);
  fs.rmSync(d, { recursive: true, force: true });
});

test('bail-runner: da riga di comando esce 2 senza file e 0 con un test verde', () => {
  const d = bailTmp(); const f = path.join(d, 'ok.test.cjs');
  fs.writeFileSync(f, "require('node:test')('ok', () => {});");
  const br = path.join(root, 'tools', 'ub-quality', 'bail-runner.cjs');
  assert.equal(spawnSync(process.execPath, [br], { encoding: 'utf8' }).status, 2);
  assert.equal(spawnSync(process.execPath, [br, f], { encoding: 'utf8' }).status, 0);
  fs.rmSync(d, { recursive: true, force: true });
});

const hasKey = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const logKinds = (log) => fs.readFileSync(log, 'utf8').trim().split('\n');

test('bail-runner (r1): con UB_BAIL_TMP i figli non ricevono UB_BAIL_LOG e ricevono TMPDIR, TMP, TEMP', () => {
  const d = bailTmp(); const log = path.join(d, 'r1.log'); const f = path.join(d, 'a.js');
  try {
    fs.writeFileSync(f, 'x'); fs.writeFileSync(log, '');
    let o;
    const env = { UB_BAIL_LOG: log, UB_BAIL_TMP: d, PATH: 'p' };
    assert.equal(bail.run([f], env, { spawn: (c, a, opts) => { o = opts; return { status: 0 }; } }), 0);
    assert.equal(hasKey(o.env, 'UB_BAIL_LOG'), false);
    assert.ok(o.env.TMPDIR);
    assert.equal(o.env.TMP, o.env.TMPDIR);
    assert.equal(o.env.TEMP, o.env.TMPDIR);
    assert.equal(o.env.UB_BAIL_TMP, d);
    assert.equal(o.env.PATH, 'p');
    const lines = logKinds(log);
    assert.equal(lines.length, 2);
    assert.match(lines[0], /^start \S+$/);
    assert.equal(lines[1], `end ${lines[0].slice(6)}`);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('bail-runner (r2): senza UB_BAIL_TMP i figli non ricevono UB_BAIL_LOG ne TMPDIR e env resta intatto', () => {
  const d = bailTmp(); const log = path.join(d, 'r2.log'); const f = path.join(d, 'a.js');
  try {
    fs.writeFileSync(f, 'x'); fs.writeFileSync(log, '');
    let o;
    const env = { UB_BAIL_LOG: log, PATH: 'p' };
    const before = { ...env };
    assert.equal(bail.run([f], env, { spawn: (c, a, opts) => { o = opts; return { status: 0 }; } }), 0);
    assert.equal(hasKey(o.env, 'UB_BAIL_LOG'), false);
    assert.equal(o.env.TMPDIR, undefined);
    assert.equal(o.env.TMP, undefined);
    assert.equal(o.env.TEMP, undefined);
    assert.equal(o.env.PATH, 'p');
    assert.deepStrictEqual(env, before);
    const lines = logKinds(log);
    assert.equal(lines.filter((l) => l.startsWith('start ')).length, 1);
    assert.equal(lines.filter((l) => l.startsWith('end ')).length, 1);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('bail-runner (r3): un bail-runner annidato non scrive nel registro della corsa esterna', () => {
  const d = bailTmp(); const log = path.join(d, 'r3.log');
  try {
    const br = path.join(root, 'tools', 'ub-quality', 'bail-runner.cjs');
    const ok = path.join(d, 'ok.test.cjs'); const nest = path.join(d, 'nest.test.cjs');
    fs.writeFileSync(ok, "require('node:test')('ok', () => {});");
    fs.writeFileSync(nest, [
      "const test = require('node:test');",
      "const assert = require('node:assert');",
      "const { spawnSync } = require('node:child_process');",
      `test('nest', () => { assert.equal(spawnSync(process.execPath, [${JSON.stringify(br)}, ${JSON.stringify(ok)}], { encoding: 'utf8' }).status, 0); });`,
    ].join('\n'));
    fs.writeFileSync(log, '');
    const { UB_BAIL_LOG: _l, UB_BAIL_TMP: _t, NODE_TEST_CONTEXT: _c, ...base } = process.env;
    const r = spawnSync(process.execPath, [br, nest], { encoding: 'utf8', env: { ...base, UB_BAIL_LOG: log } });
    assert.equal(r.status, 0);
    const lines = logKinds(log);
    assert.equal(lines.length, 2);
    assert.match(lines[0], /^start \S+$/);
    assert.equal(lines[1], `end ${lines[0].slice(6)}`);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

// ---- blocco A: D1 worker, T1 cartelle temporanee, T2 spazio ----

const { resolveWorkers } = require(cli);
const FREE = { bavail: 4e9, bsize: 1, files: 1e6, ffree: 1e6 };

function runA({ extra = [], env = {}, deps = {}, onSpawn, files = ['a.py'], root: rootDir } = {}) {
  const dir = fakeTools();
  const calls = [];
  const lines = [];
  const spawn = (cmd, args, opts) => { calls.push({ cmd, args, opts }); return (onSpawn && onSpawn(cmd, args, opts, calls)) || { status: 0 }; };
  const status = main(['--run', ...extra, ...files], { UB_TOOLS_DIR: dir, PATH: '', ...env }, (x) => lines.push(x),
    { spawn, platform: 'linux', exists: () => true, root: rootDir || tmp(), statfs: () => FREE, ...deps });
  return { status, calls, lines, dir };
}
const mutOf = (r) => r.calls.find((c) => c.args.includes('--max-workers'));

test('D1: precedenza --workers > UB_MUTATOR_WORKERS > cpus-1, minimo 1', () => {
  assert.deepEqual(resolveWorkers({ flag: '3', env: { UB_MUTATOR_WORKERS: '5' }, cpus: 8 }), { workers: 3 });
  assert.deepEqual(resolveWorkers({ env: { UB_MUTATOR_WORKERS: '5' }, cpus: 8 }), { workers: 5 });
  assert.deepEqual(resolveWorkers({ env: {}, cpus: 8 }), { workers: 7 });
  assert.deepEqual(resolveWorkers({ env: {}, cpus: 1 }), { workers: 1 });
  assert.deepEqual(resolveWorkers({ env: {}, cpus: 2 }), { workers: 1 });
  assert.deepEqual(resolveWorkers({ env: {}, cpus: 3 }), { workers: 2 });
});

test('D1: valori non validi -> exit 2 con messaggio e nessun tool', () => {
  for (const bad of ['0', '-1', 'x', '1.5', '', ' 2']) {
    const r = runA({ extra: ['--workers', bad] });
    assert.equal(r.status, 2, bad);
    assert.equal(r.calls.length, 0);
    assert.match(r.lines.join('\n'), /numero di worker non valido/);
  }
  const e = runA({ env: { UB_MUTATOR_WORKERS: 'abc' } });
  assert.equal(e.status, 2);
  assert.equal(resolveWorkers({ flag: '2', env: { UB_MUTATOR_WORKERS: 'abc' }, cpus: 4 }).workers, 2);
});

test('D1: il mutator riceve --max-workers N, gli altri tool no', () => {
  const r = runA({ extra: ['--workers', '4', '--test-command', 'npm test'] });
  assert.deepEqual(mutOf(r).args, ['--test-command', 'npm test', '--max-workers', '4', 'a.py']);
  assert.equal(r.calls.filter((c) => c.args.includes('--max-workers')).length, 1);
  assert.equal(mutOf(runA({ deps: { cpus: 6 } })).args[1], '5');
});

test('T1a: R esiste durante il run con .owner, e i figli ricevono TMPDIR/TMP/TEMP uguali; poi viene tolta', () => {
  let seen;
  const r = runA({ onSpawn: (c, a, o) => {
    const t = o.env.TMPDIR;
    seen = seen || { t, same: o.env.TMP === t && o.env.TEMP === t, owner: fs.readFileSync(path.join(t, '.owner'), 'utf8'), name: path.basename(t) };
  } });
  assert.equal(r.status, 0);
  assert.equal(seen.same, true);
  assert.equal(seen.owner, String(process.pid));
  assert.match(seen.name, /^caronte-ubq-/);
  assert.equal(fs.existsSync(seen.t), false);
});

test('T1b: ogni invocazione del mutator ha la sua M dentro R, tolta prima del ritorno', () => {
  let m;
  let bail;
  runA({ onSpawn: (c, a, o) => {
    if (!a.includes('--max-workers')) return undefined;
    m = o.env.TMPDIR;
    bail = o.env.UB_BAIL_LOG;
    assert.equal(o.env.UB_BAIL_TMP, m);
    assert.equal(o.env.TMP, m);
    assert.equal(o.env.TEMP, m);
    assert.match(path.basename(m), /^m-/);
    assert.equal(fs.readFileSync(bail, 'utf8'), '');
    return undefined;
  } });
  assert.equal(fs.existsSync(m), false);
  assert.equal(path.dirname(bail), path.dirname(m));
});

test('T1a: root dentro R -> exit 2 senza tool e vecchia ricevuta cancellata', () => {
  const realTmp = fs.realpathSync(os.tmpdir());
  const r = runA({ root: realTmp, extra: ['--receipt', path.join('ubq-rcpt-x'), '--test-command', 'node --test t.cjs'] });
  assert.equal(r.status, 2);
  assert.equal(r.calls.length, 0);
  assert.match(r.lines.join('\n'), /dentro la root/);
});

test('T1a: cartelle caronte-ubq-* orfane vengono tolte, quelle vive o senza .owner restano', () => {
  const mk = (n, owner) => { const p = path.join(os.tmpdir(), `caronte-ubq-test-${process.pid}-${n}`); fs.mkdirSync(p); if (owner !== undefined) fs.writeFileSync(path.join(p, '.owner'), owner); return p; };
  const dead = mk('dead', '999999'); const none = mk('none'); const mine = mk('mine', String(process.pid));
  runA();
  assert.equal(fs.existsSync(dead), false);
  assert.equal(fs.existsSync(none), true);
  assert.equal(fs.existsSync(mine), true);
  fs.rmSync(none, { recursive: true, force: true }); fs.rmSync(mine, { recursive: true, force: true });
});

function receiptDir() {
  const rootDir = tmp();
  fs.mkdirSync(path.join(rootDir, 'ph', 'output'), { recursive: true });
  const q = path.join(rootDir, 'ph', 'output', 'quality.json');
  fs.writeFileSync(q, '{}');
  return { rootDir, q };
}

test('T2: byte insufficienti prima -> exit 1, il mutator non parte, ricevuta vecchia tolta', () => {
  const { rootDir, q } = receiptDir();
  const low = { ...FREE, bavail: 1073741823 };
  const r = runA({ root: rootDir, files: ['a.py'], deps: { statfs: () => low } });
  assert.equal(r.status, 1);
  assert.equal(r.calls.filter((c) => c.args.includes('--max-workers')).length, 0);
  assert.match(r.lines.join('\n'), /spazio insufficiente su .*: 1073741823 byte liberi \(minimo 1073741824\)/);
  assert.equal(fs.existsSync(q), true, 'senza --receipt la ricevuta non viene toccata');
});

test('T2: soglia byte e inode esatte passano, inode contati solo se files > 0', () => {
  const ok = runA({ deps: { statfs: () => ({ bavail: 1073741824, bsize: 1, files: 10, ffree: 200000 }) } });
  assert.equal(ok.status, 0);
  assert.ok(ok.lines.includes('ub-quality: minimo libero 1073741824 byte, 200000 inode'), ok.lines.join('\n'));
  const noInodes = runA({ deps: { statfs: () => ({ bavail: 2e9, bsize: 1, files: 0, ffree: 0 }) } });
  assert.equal(noInodes.status, 0);
  assert.ok(noInodes.lines.includes('ub-quality: minimo libero 2000000000 byte, n/d inode'));
  const few = runA({ deps: { statfs: () => ({ bavail: 2e9, bsize: 1, files: 10, ffree: 199999 }) } });
  assert.equal(few.status, 1);
  assert.match(few.lines.join('\n'), /inode insufficienti su .*: 199999 liberi \(minimo 200000\)/);
});

test('T2: bavail * bsize, statfs che lancia, misura dopo il mutator', () => {
  const big = runA({ deps: { statfs: () => ({ bavail: 1e6, bsize: 4096, files: 1, ffree: 1e6 }) } });
  assert.equal(big.status, 0);
  const boom = runA({ deps: { statfs: () => { throw new Error('guasto'); } } });
  assert.equal(boom.status, 1);
  assert.match(boom.lines.join('\n'), /misura dello spazio non riuscita su .*: guasto/);
  let n = 0;
  const after = runA({ deps: { statfs: () => ({ ...FREE, bavail: ++n > 2 ? 1 : 4e9 }) } });
  assert.equal(after.status, 1);
  assert.match(after.lines.join('\n'), /1 byte liberi/);
});

test('T2: la stringa di disco pieno nel log del mutator o in UB_BAIL_LOG ferma il run', () => {
  const words = ['ENO' + 'SPC', 'No space left on ' + 'device', 'There is not enough space on the ' + 'disk'];
  for (const w of words) {
    const r = runA({ onSpawn: (c, a) => (a.includes('--max-workers') ? { status: 0, stdout: `x ${w.toLowerCase()} y`, stderr: '' } : undefined) });
    assert.equal(r.status, 1, w);
    assert.match(r.lines.join('\n'), /^ub-quality: .* nel log .*mutator/m);
  }
  const viaBail = runA({ onSpawn: (c, a, o) => { if (a.includes('--max-workers')) fs.appendFileSync(o.env.UB_BAIL_LOG, `${words[0].toLowerCase()} 1 x\n`); } });
  assert.equal(viaBail.status, 1);
  assert.match(viaBail.lines.join('\n'), /nel log .*bail\.log/);
  const clean = runA({ onSpawn: (c, a) => (a.includes('--max-workers') ? { status: 0, stdout: 'tutto bene', stderr: '' } : undefined) });
  assert.equal(clean.status, 0);
});

// ---- blocco D: --compare ----

const { compareReceipts, cmdCompare } = require(cli);
const oc = (o) => Object.entries(o).map(([id, outcome]) => ({ id, outcome }));
function cmpFile({ workers, mode = 'full', outcomes = { m1: 'killed', m2: 'survived' }, fingerprint = 'fp', executed = 0, timeouts = 0, command = 'canon', sites = 10, sha256 = 'h', tests = { selected: ['a', 'b'], excluded: ['c'] } }) {
  return { path: 'src/x.cjs', sha256, mutation: { workers, mode, outcomes: oc(outcomes), fingerprint, executed, timeouts, command, sites, tests } };
}
const rcpt = (f) => ({ testCommand: 'canon', host: { cpus: 2 }, startedAt: 1, finishedAt: 2, files: [f] });
function trio(over = {}) {
  return [
    rcpt(cmpFile({ workers: 1, timeouts: null, ...over.a })),
    rcpt(cmpFile({ workers: 2, command: 'bail', ...over.b })),
    rcpt(cmpFile({ workers: 2, mode: 'incremental', command: 'bail', executed: 1, ...over.c })),
  ];
}

test('--compare: terna coerente -> nessun motivo e exit 0', () => {
  assert.deepEqual(compareReceipts(...trio()), []);
  const lines = [];
  assert.equal(cmdCompare(['a', 'b', 'c'], (x) => lines.push(x), (p) => trio()['abc'.indexOf(p)]), 0);
  assert.deepEqual(lines, ['ub-quality: confronto riuscito']);
});

test('--compare: ogni condizione A4 rossa produce il suo motivo', () => {
  const bad = (over, re) => assert.match(compareReceipts(...trio(over)).join('\n'), re, JSON.stringify(over));
  bad({ b: { sha256: 'x' } }, /sha256 diverso/);
  bad({ a: { sites: 60 } }, /siti non inferiori a 60/);
  bad({ a: { workers: 2 } }, /A .*workers 1/);
  bad({ a: { mode: 'lines' } }, /A .*mode full/);
  bad({ a: { command: 'bail' } }, /comando canonico/);
  bad({ b: { workers: 1 } }, /B .*workers >= 2/);
  bad({ b: { mode: 'lines' } }, /B .*mode full/);
  bad({ b: { outcomes: { m1: 'survived', m2: 'survived' } } }, /mutante m1 ucciso in A e sopravvissuto in B/);
  bad({ b: { outcomes: { m1: 'killed', m2: 'killed' } } }, /esito diverso per m2/);
  bad({ b: { outcomes: { m1: 'killed' } } }, /id degli esiti diversi/);
  bad({ c: { mode: 'full' } }, /C .*incremental/);
  bad({ c: { fingerprint: 'zz' } }, /fingerprint diverso da B/);
  bad({ c: { outcomes: { m1: 'killed', m2: 'killed' } } }, /C .*esiti diversi da B/);
  bad({ c: { executed: 2 } }, /executed 2 diverso dai sopravvissuti di B \(1\)/);
  bad({ b: { timeouts: 1 } }, /B .*timeouts 1/);
  bad({ c: { timeouts: null } }, /C .*timeouts null/);
  bad({ b: { tests: { selected: ['a', 'b'], excluded: [] } } }, /almeno 1 test escluso/);
  bad({ b: { tests: { selected: ['a'], excluded: ['c'] } } }, /2 selezionati/);
});

test('--compare: set di file diversi, host mancante, uso e file illeggibile', () => {
  const t = trio();
  t[1].files[0].path = 'src/y.cjs';
  assert.match(compareReceipts(...t).join('\n'), /insiemi di file diversi/);
  const u = trio();
  delete u[2].host;
  assert.match(compareReceipts(...u).join('\n'), /C: mancano host/);
  const v = trio();
  delete v[0].finishedAt;
  assert.match(compareReceipts(...v).join('\n'), /A: mancano host, startedAt o finishedAt/);
  const lines = [];
  assert.equal(cmdCompare(['a'], (x) => lines.push(x)), 2);
  assert.equal(cmdCompare(['a', 'b', 'c'], (x) => lines.push(x), () => { throw new Error('no'); }), 2);
  assert.match(lines.join('\n'), /illeggibile: no/);
  assert.equal(cmdCompare(['a', 'b', 'c'], () => {}, (p) => { const q = trio({ b: { timeouts: 1 } }); return q['abc'.indexOf(p)]; }), 1);
});

// ---- blocco B: mutator per file, selezione, modi, timeouts, cache ----

const { selectTests, planMode, deriveLines, timeoutsOf, cacheOf, mutatorArgs, reuseOf, rangesOf, snapshotSha } = require(cli);

const FORMS = [{ line: 2, endLine: 4 }, { line: 6, endLine: 8 }];

test('deriveLines: unione degli intervalli delle forme toccate, estremi inclusi (criterio 2)', () => {
  assert.deepEqual(deriveLines(FORMS, [[3, 3]]), [2, 3, 4]);
  assert.deepEqual(deriveLines(FORMS, [[2, 2]]), [2, 3, 4]);
  assert.deepEqual(deriveLines(FORMS, [[4, 4]]), [2, 3, 4]);
  assert.deepEqual(deriveLines(FORMS, [[8, 9]]), [6, 7, 8]);
  assert.deepEqual(deriveLines(FORMS, [[4, 6]]), [2, 3, 4, 6, 7, 8]);
  assert.deepEqual(deriveLines(FORMS, [[7, 7], [3, 3]]), [2, 3, 4, 6, 7, 8]);
});

test('deriveLines: nessuna forma toccata, forme senza righe o intervalli non derivabili danno null', () => {
  assert.equal(deriveLines(FORMS, [[5, 5]]), null);
  assert.equal(deriveLines(FORMS, [[1, 1]]), null);
  assert.equal(deriveLines(FORMS, [[9, 9]]), null);
  assert.equal(deriveLines([], [[1, 9]]), null);
  assert.equal(deriveLines([{ line: null, endLine: 4 }], [[1, 9]]), null);
  assert.equal(deriveLines([{ line: 1, endLine: null }], [[1, 9]]), null);
  assert.equal(deriveLines(FORMS, 'new'), null);
  assert.equal(deriveLines(FORMS, null), null);
});

test('mutatorArgs per modo: full, lines, incremental con e senza lines (I9)', () => {
  assert.deepEqual(mutatorArgs({ mode: 'full', lines: null }, 'a.js'), ['--use-existing-coverage', '--mutate-all', 'a.js']);
  assert.deepEqual(mutatorArgs({ mode: 'lines', lines: [2, 3, 4, 6] }, 'a.js'), ['--use-existing-coverage', '--mutate-all', '--lines', '2,3,4,6', 'a.js']);
  assert.deepEqual(mutatorArgs({ mode: 'incremental', lines: null }, 'a.js'), ['--use-existing-coverage', '--since-last-run', 'a.js']);
  assert.deepEqual(mutatorArgs({ mode: 'incremental', lines: [2, 3] }, 'a.js'), ['--use-existing-coverage', '--since-last-run', '--lines', '2,3', 'a.js']);
});

test('timeoutsOf conta gli start senza end; null con il comando canonico (criterio 5)', () => {
  assert.equal(timeoutsOf('', false), 0);
  assert.equal(timeoutsOf('start 1-1\nend 1-1\n', false), 0);
  assert.equal(timeoutsOf('start 1-1\n', false), 1);
  assert.equal(timeoutsOf('start 1-1\nstart 1-2\nend 1-1\nenospc x\n', false), 1);
  assert.equal(timeoutsOf('start 1-1\nstart 1-2\n', false), 2);
  assert.equal(timeoutsOf('start 1-1\n', true), null);
  assert.equal(timeoutsOf('', true), null);
});

test('rangesOf: new, coppie di interi, altrimenti null', () => {
  const rev = [{ path: 'a.js', ranges: [[1, 2]] }, { path: 'n.js', ranges: 'new' }, { path: 'b.js', ranges: [[1]] }, { path: 'c.js', ranges: [[1, 'x']] }, { path: 'd.js' }];
  assert.deepEqual(rangesOf(rev, 'a.js'), [[1, 2]]);
  assert.equal(rangesOf(rev, 'n.js'), 'new');
  for (const f of ['b.js', 'c.js', 'd.js', 'zz.js']) assert.equal(rangesOf(rev, f), null);
  assert.equal(rangesOf(null, 'a.js'), null);
});

function selFixture(files) {
  const root = tmp();
  for (const [f, t] of Object.entries(files)) putFile(root, f, t);
  return root;
}

test('selectTests (D4): esclude solo il provato estraneo; require diretti e transitivi inclusi', () => {
  const root = selFixture({
    'src/a.cjs': 'module.exports = 1;\n',
    'src/mid.cjs': "module.exports = require('./a.cjs');\n",
    'tests/direct.test.cjs': "require('../src/a.cjs');\n",
    'tests/trans.test.cjs': "require('../src/mid');\n",
    'tests/other.test.cjs': "require('node:assert');\nrequire('./helper.cjs');\n",
    'tests/helper.cjs': 'module.exports = 2;\n',
  });
  const all = ['tests/direct.test.cjs', 'tests/trans.test.cjs', 'tests/other.test.cjs'];
  const r = selectTests(root, 'src/a.cjs', all);
  assert.deepEqual(r.selected, ['tests/direct.test.cjs', 'tests/trans.test.cjs']);
  assert.deepEqual(r.excluded, ['tests/other.test.cjs']);
});

test('selectTests: nel dubbio include (processi figli, require dinamico, file mancante, import dinamico)', () => {
  const root = selFixture({
    'src/a.cjs': 'x\n',
    'tests/ok.test.cjs': "require('../src/a.cjs');\n",
    'tests/child.test.cjs': "require('node:child_process').spawnSync('x');\n",
    'tests/dyn.test.cjs': 'require(process.argv[2]);\n',
    'tests/miss.test.cjs': "require('./non-esiste.cjs');\n",
    'tests/imp.test.cjs': "import('../src/a.cjs');\n",
    'tests/worker.test.cjs': "require('node:worker_threads');\n",
    'tests/plain.test.cjs': 'const x = 1;\n',
  });
  const all = ['tests/ok.test.cjs', 'tests/child.test.cjs', 'tests/dyn.test.cjs', 'tests/miss.test.cjs', 'tests/imp.test.cjs', 'tests/worker.test.cjs', 'tests/plain.test.cjs'];
  const r = selectTests(root, 'src/a.cjs', all);
  assert.deepEqual(r.excluded, ['tests/plain.test.cjs']);
  assert.equal(r.selected.length, 6);
});

test('selectTests: dipendenza indiretta che spawna processi o non e leggibile include il test; selezione vuota prende tutto', () => {
  const root = selFixture({
    'src/a.cjs': 'x\n',
    'lib/h.cjs': "require('child_process');\n",
    'tests/via.test.cjs': "require('../lib/h.cjs');\n",
    'tests/esm.test.mjs': "import '../src/a.cjs';\nexport {};\n",
    'tests/none.test.cjs': 'y\n',
  });
  const r = selectTests(root, 'src/a.cjs', ['tests/via.test.cjs', 'tests/esm.test.mjs', 'tests/none.test.cjs']);
  assert.deepEqual(r.selected, ['tests/via.test.cjs', 'tests/esm.test.mjs']);
  const none = selectTests(root, 'src/a.cjs', ['tests/none.test.cjs']);
  assert.deepEqual(none.selected, ['tests/none.test.cjs']);
  assert.deepEqual(none.excluded, []);
  const idx = selFixture({ 'src/a.cjs': 'x\n', 'src/idx/index.js': "require('../a.cjs');\n", 'tests/i.test.cjs': "require('../src/idx');\n", 'tests/o.test.cjs': 'z\n' });
  assert.deepEqual(selectTests(idx, 'src/a.cjs', ['tests/i.test.cjs', 'tests/o.test.cjs']).selected, ['tests/i.test.cjs']);
});

function fpOf(root, over = {}, testText = 'abc\n') {
  putFile(root, 'tests/t.cjs', testText);
  const buf = Buffer.from(testText);
  return { mutator: 'm', source: 's1', command: 'c', node: 'v', timeoutFactor: 10, tests: { 'tests/t.cjs': { size: buf.length, sha256: sha(buf) } }, deps: 'd', ...over };
}
const PLAN_FORMS = FORMS;

function plan(root, o) {
  return planMode({ root, full: false, ranges: [[3, 3]], forms: PLAN_FORMS, ...o });
}

test('planMode criterio 3: stessa impronta -> incremental/same con previous', () => {
  const root = tmp();
  const fp = fpOf(root);
  const p = plan(root, { fp, saved: { fingerprint: fp, lines: null } });
  assert.equal(p.mode, 'incremental');
  assert.deepEqual(p.reuse, { kind: 'same', previous: fp });
  assert.equal(p.lines, null);
});

test('planMode criterio 3: test esteso in coda -> incremental/test-prefix', () => {
  const root = tmp();
  const prev = fpOf(root);
  const cur = fpOf(root, {}, 'abc\nnuovo\n');
  const p = plan(root, { fp: cur, saved: { fingerprint: prev, lines: null } });
  assert.equal(p.mode, 'incremental');
  assert.equal(p.reuse.kind, 'test-prefix');
  assert.deepEqual(p.reuse.previous, prev);
});

test('planMode criterio 3: test modificato a meta, dipendenza cambiata, impronta null -> full senza reuse', () => {
  const root = tmp();
  const prev = fpOf(root);
  const mid = fpOf(root, {}, 'aXc\nnuovo\n');
  assert.deepEqual(plan(root, { fp: mid, saved: { fingerprint: prev, lines: null } }), { mode: 'full', lines: null, reuse: null });
  const cur = fpOf(root);
  for (const key of ['deps', 'mutator', 'command', 'node', 'timeoutFactor']) {
    const other = { ...cur, [key]: key === 'timeoutFactor' ? 99 : 'altro' };
    assert.deepEqual(plan(root, { fp: other, saved: { fingerprint: prev, lines: null } }), { mode: 'full', lines: null, reuse: null }, key);
  }
  assert.deepEqual(plan(root, { fp: null, saved: { fingerprint: prev, lines: null } }), { mode: 'full', lines: null, reuse: null });
  assert.deepEqual(plan(root, { fp: cur, saved: null, forms: [] }), { mode: 'full', lines: null, reuse: null });
});

test('planMode criterio 3: sorgente cambiato con il resto uguale -> lines, mai incremental', () => {
  const root = tmp();
  const prev = fpOf(root);
  const cur = { ...prev, source: 's2' };
  const p = plan(root, { fp: cur, saved: { fingerprint: prev, lines: null } });
  assert.deepEqual(p, { mode: 'lines', lines: [2, 3, 4], reuse: null });
  const prefixed = fpOf(root, { source: 's2' }, 'abc\nnuovo\n');
  assert.equal(plan(root, { fp: prefixed, saved: { fingerprint: prev, lines: null } }).mode, 'lines');
});

test('planMode criterio 2: full per --full, file nuovo, review mancante, intervalli non derivabili o righe oltre 8000 caratteri', () => {
  const root = tmp();
  const fp = fpOf(root);
  const FULL = { mode: 'full', lines: null, reuse: null };
  assert.deepEqual(plan(root, { fp, saved: null }), { mode: 'lines', lines: [2, 3, 4], reuse: null });
  assert.deepEqual(plan(root, { fp, saved: null, full: true }), FULL);
  assert.deepEqual(plan(root, { fp, saved: null, ranges: 'new' }), FULL);
  assert.deepEqual(plan(root, { fp, saved: null, ranges: null }), FULL);
  assert.deepEqual(plan(root, { fp, saved: null, ranges: [[5, 5]] }), FULL);
  assert.deepEqual(plan(root, { fp, saved: null, forms: [] }), FULL);
  // 8000 caratteri: righe 1000..  (4 cifre + virgola = 5 per riga) -> 1600 righe = 7999 caratteri, 1601 righe = 8005
  const big = (n) => [{ line: 1000, endLine: 1000 + n - 1 }];
  assert.equal(plan(root, { fp, saved: null, forms: big(1600), ranges: [[1000, 1000]] }).mode, 'lines');
  assert.deepEqual(plan(root, { fp, saved: null, forms: big(1601), ranges: [[1000, 1000]] }), FULL);
});

test('planMode I9: dopo una run lines l incremental riusa le stesse lines; funzioni diverse -> nessun reuse', () => {
  const root = tmp();
  const fp = fpOf(root);
  const same = plan(root, { fp, saved: { fingerprint: fp, lines: [2, 3, 4, 6, 7, 8] } });
  assert.equal(same.mode, 'incremental');
  assert.deepEqual(same.lines, [2, 3, 4, 6, 7, 8]);
  const sub = plan(root, { fp, saved: { fingerprint: fp, lines: [2, 3, 4] } });
  assert.deepEqual(sub.lines, [2, 3, 4]);
  const other = plan(root, { fp, saved: { fingerprint: fp, lines: [6, 7, 8] }, ranges: [[3, 3]] });
  assert.equal(other.mode, 'lines');
  assert.deepEqual(other.lines, [2, 3, 4]);
  assert.equal(other.reuse, null);
  const none = plan(root, { fp, saved: { fingerprint: fp, lines: [6, 7, 8] }, ranges: [[5, 5]] });
  assert.equal(none.mode, 'incremental');
  assert.deepEqual(none.lines, [6, 7, 8]);
});

test('reuseOf: same, test-prefix, test rimosso o troncato -> null', () => {
  const root = tmp();
  const prev = fpOf(root);
  assert.deepEqual(reuseOf(root, prev, prev), { kind: 'same', previous: prev });
  const ext = fpOf(root, {}, 'abc\nxyz\n');
  assert.equal(reuseOf(root, prev, ext).kind, 'test-prefix');
  const shorter = fpOf(root, {}, 'ab');
  assert.equal(reuseOf(root, prev, shorter), null);
  assert.equal(reuseOf(root, prev, { ...ext, tests: {} }), null);
  assert.equal(reuseOf(root, prev, { ...ext, deps: 'x' }), null);
});

test('cacheOf (I6): .caronte -> condivisa; git -> common dir; senza git -> null', () => {
  const withCaronte = tmp();
  fs.mkdirSync(path.join(withCaronte, '.caronte'));
  const never = () => assert.fail('git non va chiamato con .caronte');
  assert.deepEqual(cacheOf(withCaronte, never), { shared: true });
  const root = tmp();
  const seen = [];
  const ok = (cmd, args, opts) => { seen.push({ cmd, args, cwd: opts.cwd }); return { status: 0, stdout: '.git\n' }; };
  assert.deepEqual(cacheOf(root, ok), { dir: path.join(root, '.git', 'caronte-ub-quality') });
  assert.deepEqual(seen, [{ cmd: 'git', args: ['rev-parse', '--git-common-dir'], cwd: root }]);
  const abs = path.join(os.tmpdir(), 'comune');
  assert.deepEqual(cacheOf(root, () => ({ status: 0, stdout: `${abs}\n` })), { dir: path.join(abs, 'caronte-ub-quality') });
  assert.equal(cacheOf(root, () => ({ status: 128, stdout: '' })), null);
  assert.equal(cacheOf(root, () => ({ status: 0, stdout: '\n' })), null);
  assert.equal(cacheOf(root, () => ({ error: new Error('x'), status: null })), null);
});

test('snapshotSha (D7): impronta solo degli snapshot del sorgente, stabile e sensibile al contenuto', () => {
  const root = tmp();
  assert.equal(snapshotSha(root, 'src/a.cjs'), sha(''));
  putFile(root, '.metrics/mutate/a.edn', mutateEdn({ at: '2026-01-01T00:00:00+00:00', }));
  putFile(root, '.metrics/mutate/b.edn', mutateEdn({ at: '2026-01-01T00:00:00+00:00',  source: 'src/b.cjs' }));
  const one = snapshotSha(root, 'src/a.cjs');
  assert.equal(one, sha(mutateEdn({ at: '2026-01-01T00:00:00+00:00', })));
  assert.equal(snapshotSha(root, 'src/a.cjs'), one);
  putFile(root, '.metrics/mutate/b.edn', mutateEdn({ at: '2026-01-01T00:00:00+00:00',  source: 'src/b.cjs', forms: formEdn('defn/z', 1, 2, 1, 0, 0) }));
  assert.equal(snapshotSha(root, 'src/a.cjs'), one);
  putFile(root, '.metrics/mutate/a.edn', mutateEdn({ at: '2026-01-01T00:00:00+00:00',  forms: formEdn('defn/z', 1, 2, 1, 0, 0) }));
  assert.notEqual(snapshotSha(root, 'src/a.cjs'), one);
});

function mutatorCalls(r) {
  return r.calls.filter((c) => path.basename(c.cmd) === 'mutator');
}

test('--receipt: un invocazione del mutator per file, log mutator-<n>.log, bail-runner e coverage esistente (criterio 4)', () => {
  const root = tmp();
  putFile(root, 'src/b.cjs', 'b\n');
  const r = receiptRun({ rootDir: root, extra: ['--run', '--receipt', 'phase', '--test-command', 'node --test tests/a.test.cjs', '--workers', '3', 'src/a.cjs', 'src/b.cjs', 'tests/a.test.cjs'] });
  assert.equal(r.status, 0, r.lines.join('\n'));
  const calls = mutatorCalls(r);
  assert.equal(calls.length, 2);
  const a = calls[0].args;
  assert.ok(a.includes('--use-existing-coverage'));
  assert.ok(a.includes('--mutate-all'));
  assert.equal(a[a.length - 1], 'src/a.cjs');
  assert.equal(calls[1].args[calls[1].args.length - 1], 'src/b.cjs');
  const tc = a[a.indexOf('--test-command') + 1];
  assert.equal(tc, 'node tools/ub-quality/bail-runner.cjs tests/a.test.cjs');
  assert.equal(a[a.indexOf('--max-workers') + 1], '3');
  assert.equal(a.includes('--all-tests'), false);
  for (const n of [1, 2]) assert.equal(fs.existsSync(path.join(root, `phase/output/logs/mutator-${n}.log`)), true);
  const m = r.quality.files.find((f) => f.path === 'src/a.cjs').mutation;
  assert.equal(m.log.path, 'phase/output/logs/mutator-1.log');
  assert.equal(m.log.sha256, sha(fs.readFileSync(path.join(root, m.log.path))));
  assert.equal(r.quality.files.find((f) => f.path === 'src/b.cjs').mutation.log.path, 'phase/output/logs/mutator-2.log');
  assert.equal(m.exit, 0);
  assert.equal(m.workers, 3);
  assert.equal(m.timeoutFactor, 10);
  assert.equal(m.command, 'node tools/ub-quality/bail-runner.cjs tests/a.test.cjs');
  assert.deepEqual(m.tests, { selected: ['tests/a.test.cjs'], excluded: [] });
  assert.equal(m.timeouts, 0);
  assert.equal(m.mode, 'full');
  assert.equal(m.fingerprint, null);
  assert.equal(m.reuse, undefined);
});

const bailLog = (starts) => Array.from({ length: starts }, (_, i) => `start 1-${i + 1}\nend 1-${i + 1}\n`).join('');
const writeBail = (n) => (cmd, args, opts) => { if (path.basename(cmd) === 'mutator') fs.writeFileSync(opts.env.UB_BAIL_LOG, bailLog(n)); };

test('--receipt: l oggetto mutation riporta forme, conteggi, esiti ed executed dal registro (D7)', () => {
  const r = receiptRun({ onSpawn: writeBail(4), results: { mutator: { status: 3, stdout: 'SURVIVED  src/a.cjs:10 x\nKILLED    src/a.cjs:20 y\nKILLED src/a.cjs:3\nrumore src/a.cjs:3 z\n' } } });
  const m = r.quality.files[0].mutation;
  assert.equal(m.exit, 3);
  assert.equal(m.executed, 2);
  assert.equal(m.sites, 3 + 2 + 0);
  assert.equal(m.forms.length, 3);
  assert.equal(m.killed, 1 + 0 + 2);
  assert.equal(m.survived, 1);
  assert.equal(m.uncovered, 1);
  for (const f of m.forms) assert.equal(f.killed + f.survived + f.uncovered, f.sites);
  assert.deepEqual(m.outcomes.map((o) => o.outcome).sort(), ['killed', 'survived']);
  assert.ok(m.outcomes.every((o) => /^[0-9a-f]{12}$/.test(o.id)));
  assert.ok(m.snapshot.before !== m.snapshot.after);
  assert.equal(m.snapshot.before, sha(''));
  assert.equal(m.snapshot.after.length, 64);
});

test('--receipt --all-tests: comando canonico senza bail-runner, timeouts null; --full forza full', () => {
  const r = receiptRun({ flags: ['--all-tests'] });
  assert.equal(r.status, 0, r.lines.join('\n'));
  const a = mutatorCalls(r)[0].args;
  assert.equal(a[a.indexOf('--test-command') + 1], 'node --test tests/a.test.cjs');
  assert.equal(a.some((x) => String(x).includes('bail-runner')), false);
  const m = r.quality.files[0].mutation;
  assert.equal(m.command, 'node --test tests/a.test.cjs');
  assert.equal(m.timeouts, null);
  assert.deepEqual(m.tests, { selected: ['tests/a.test.cjs'], excluded: [] });
  const f = receiptRun({ flags: ['--full'] });
  assert.equal(f.status, 0);
  assert.equal(f.quality.files[0].mutation.mode, 'full');
  assert.ok(mutatorCalls(f)[0].args.includes('--mutate-all'));
  assert.equal(mutatorCalls(f)[0].args.includes('--since-last-run'), false);
  assert.deepEqual(parseRunArgs(['--all-tests', '--full', 'a.js']).allTests, true);
  assert.deepEqual(parseRunArgs(['--all-tests', '--full', 'a.js']).full, true);
  assert.equal(parseRunArgs(['a.js']).allTests, undefined);
  assert.equal(parseRunArgs(['a.js']).full, undefined);
});

test('--receipt: un file senza snapshot dopo l invocazione non lascia missing; mutator in errore -> exit 1 senza ricevuta (D7)', () => {
  const ok = receiptRun({ mutateDocs: {} });
  assert.equal(ok.status, 0);
  assert.deepEqual(ok.quality.survivors.map((x) => x.id), ['missing']);
  assert.equal(ok.quality.files[0].mutation.sites, 0);
  assert.deepEqual(ok.quality.files[0].mutation.forms, []);
  const bad = receiptRun({ results: { mutator: { error: new Error('boom'), status: null } } });
  assert.equal(bad.status, 1);
  assert.equal(bad.quality, null);
});

test('--receipt: i test del criterio 13 e 14 (selezione D4 nel comando) escludono un test provato estraneo', () => {
  const root = tmp();
  putFile(root, 'tests/b.test.cjs', 'const q = 1;\n');
  const r = receiptRun({ rootDir: root, extra: ['--run', '--receipt', 'phase', '--test-command', 'node --test tests/a.test.cjs tests/b.test.cjs', 'src/a.cjs', 'tests/a.test.cjs', 'tests/b.test.cjs'] });
  assert.equal(r.status, 0, r.lines.join('\n'));
  const m = r.quality.files.find((f) => f.path === 'src/a.cjs').mutation;
  assert.deepEqual(m.tests.selected, ['tests/a.test.cjs', 'tests/b.test.cjs']);
  putFile(root, 'src/a.cjs', 'x\r\ny\n');
});

// ---- sonda delle forme (correzione B2) ----
const SONDA_FORMS = `${formEdn('defn/hot', 2, 4, 1, 0, 0)} ${formEdn('defn/cold', 6, 8, 1, 0, 0)}`;

function gitRoot() {
  const root = tmp();
  putFile(root, '.gitignore', 'phase/output/\n');
  spawnSync('git', ['init', '-q'], { cwd: root });
  return root;
}

function writeSnapshot(root) {
  putFile(root, '.metrics/mutate/src.a.edn', mutateEdn({ forms: SONDA_FORMS }));
}

const REVIEW_LINES = { files: [{ path: 'src/a.cjs', ranges: [[3, 3]] }] };
const lineArg = (call) => call.args[call.args.indexOf('--lines') + 1];

test('sonda: righe slittate (nessuno snapshot) -> sonda --lines 1 poi un solo giro lines, mai full', () => {
  const root = gitRoot();
  const r = receiptRun({ rootDir: root, realGit: true, review: REVIEW_LINES, onMutator: (args, rt) => { writeSnapshot(rt); return { status: 0, stdout: '' }; } });
  assert.equal(r.status, 0, r.lines.join('\n'));
  const calls = mutatorCalls(r);
  assert.equal(calls.length, 2);
  assert.equal(lineArg(calls[0]), '1');
  assert.ok(calls[0].args.includes('--mutate-all'));
  assert.equal(lineArg(calls[1]), '2,3,4');
  assert.equal(r.quality.files.find((f) => f.path === 'src/a.cjs').mutation.mode, 'lines');
  assert.equal(fs.existsSync(path.join(root, 'phase/output/logs/mutator-1-sonda.log')), true);
  assert.equal(fs.existsSync(path.join(root, 'phase/output/logs/mutator-1.log')), true);
});

test('sonda: exit diverso da 0 e 3 -> full senza giro lines; exit 3 ammesso', () => {
  const bad = receiptRun({ rootDir: gitRoot(), realGit: true, review: REVIEW_LINES, onMutator: (args, rt, n) => { writeSnapshot(rt); return { status: n === 1 ? 2 : 0, stdout: '' }; } });
  const calls = mutatorCalls(bad);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].args.includes('--lines'), false);
  assert.equal(bad.quality.files.find((f) => f.path === 'src/a.cjs').mutation.mode, 'full');
  const three = receiptRun({ rootDir: gitRoot(), realGit: true, review: REVIEW_LINES, onMutator: (args, rt, n) => { writeSnapshot(rt); return { status: n === 1 ? 3 : 0, stdout: '' }; } });
  assert.equal(lineArg(mutatorCalls(three)[1]), '2,3,4');
});

test('sonda: niente sonda con --full, ranges new o review assente', () => {
  const hook = (args, rt) => { writeSnapshot(rt); return { status: 0, stdout: '' }; };
  assert.equal(mutatorCalls(receiptRun({ rootDir: gitRoot(), realGit: true, review: REVIEW_LINES, flags: ['--full'], onMutator: hook })).length, 1);
  assert.equal(mutatorCalls(receiptRun({ rootDir: gitRoot(), realGit: true, review: { files: [{ path: 'src/a.cjs', ranges: 'new' }] }, onMutator: hook })).length, 1);
  assert.equal(mutatorCalls(receiptRun({ rootDir: gitRoot(), realGit: true, onMutator: hook })).length, 1);
});

test('sonda: impronta uguale con stato salvato -> niente sonda, incremental', () => {
  const root = gitRoot();
  const hook = (args, rt) => { writeSnapshot(rt); return { status: 0, stdout: '' }; };
  receiptRun({ rootDir: root, realGit: true, review: REVIEW_LINES, onMutator: hook });
  const again = receiptRun({ rootDir: root, realGit: true, review: REVIEW_LINES, onMutator: hook });
  const calls = mutatorCalls(again);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].args.includes('--since-last-run'));
  assert.equal(again.quality.files.find((f) => f.path === 'src/a.cjs').mutation.mode, 'incremental');
});

test('sonda: sorgente cambiato rispetto allo stato salvato -> sonda e giro lines', () => {
  const root = gitRoot();
  const hook = (args, rt) => { writeSnapshot(rt); return { status: 0, stdout: '' }; };
  receiptRun({ rootDir: root, realGit: true, review: REVIEW_LINES, onMutator: hook });
  putFile(root, 'src/a.cjs', 'x\r\ny\nz\n');
  const again = receiptRun({ rootDir: root, realGit: true, review: REVIEW_LINES, onMutator: hook, keepSource: true });
  assert.equal(mutatorCalls(again).length, 2);
});

// ---- C: dryer su copie (DR1, DR2, DR4, DR7, DR10, criteri 8, 10, 11) ----
const qr = require(path.join(root, '.claude', 'routing', 'quality-receipt.cjs'));
const { corpusFiles, dryPairs, canaryRead, copyName } = require(cli);
const dryCall = (r) => r.calls.find((c) => path.basename(c.cmd) === 'dryer');
const CLI = (...f) => ['--run', '--receipt', 'phase', '--test-command', 'node --test tests/a.test.cjs', ...f];
const SIX = 'a\nb\nc\nd\ne\nf\n';

// Esegue il wrapper su un progetto git vero con il dryer finto; `seen` cattura cio' che il dryer riceve.
function dryRun(o = {}) {
  const rootDir = o.rootDir || gitRoot();
  for (const [rel, t] of Object.entries(o.files || {})) putFile(rootDir, rel, t);
  const seen = {};
  const pairs = (names, tmpRoot) => {
    seen.names = names;
    seen.tmp = tmpRoot;
    seen.copies = Object.fromEntries(names.map((n) => [n, fs.readFileSync(path.join(tmpRoot, n))]));
    return typeof o.pairs === 'function' ? o.pairs(names, tmpRoot, seen) : o.pairs || [];
  };
  const r = receiptRun({
    rootDir, realGit: o.realGit !== false, review: o.review, results: o.results,
    dry: { pairs, skip: o.skip, status: o.status }, onSpawn: o.onSpawn,
    extra: CLI(...(o.cli || ['src/a.cjs', 'tests/a.test.cjs'])),
  });
  return { ...r, seen };
}

const analyzedOf = (r, file) => r.quality.dry.analyzed.find((a) => a.file === file);

test('DR1: copie .cjs.ts / .jsx.tsx, .ts invariato, argomenti esatti, dry.edn in output/logs, tmp eliminata', () => {
  const r = dryRun({
    files: { 'src/b.jsx': 'z\n', 'lib/c.ts': 'q\n', 'src/a.js': 'k\n', 'x/b.js': 'j\n', 'x/b.cjs': 'c\n', 'doc/n.md': 'm\n' },
    cli: ['src/a.cjs', 'src/b.jsx', 'src/a.js', 'x/b.js', 'x/b.cjs'],
  });
  assert.equal(r.status, 0, r.lines.join('\n'));
  const names = r.seen.names;
  for (const n of ['src/a.cjs.ts', 'src/a.js.ts', 'src/b.jsx.tsx', 'lib/c.ts', 'x/b.js.ts', 'x/b.cjs.ts']) assert.ok(names.includes(n), n);
  assert.equal(names[names.length - 1], '__caronte_canary__.ts');
  assert.equal(names.some((n) => n.endsWith('.md')), false);
  assert.equal(new Set(names).size, names.length);
  const call = dryCall(r);
  const i = call.args.indexOf('--format');
  assert.deepEqual(call.args.slice(0, i + 2), ['--root', r.seen.tmp, '--threshold', '0.8', '--min-lines', '4', '--min-nodes', '20', '--format', 'edn']);
  assert.equal(call.opts.cwd, r.seen.tmp);
  assert.equal(path.basename(r.seen.tmp).startsWith('dry-'), true);
  assert.equal(fs.existsSync(r.seen.tmp), false);
  const edn = fs.readFileSync(path.join(r.root, 'phase/output/logs/dry.edn'));
  assert.equal(r.quality.dry.edn.sha256, sha(edn));
  assert.equal(r.quality.dry.edn.path, 'phase/output/logs/dry.edn');
  assert.equal(copyName('a/b.js'), 'a/b.js.ts');
  assert.equal(copyName('a/b.jsx'), 'a/b.jsx.tsx');
  assert.equal(copyName('a/b.mts'), 'a/b.mts');
});

test('DR1/T1: il dryer riceve TMPDIR, TMP e TEMP uguali a R e lavora sotto R; git status invariato', () => {
  const root1 = gitRoot();
  putFile(root1, 'src/a.cjs', 'x\n');
  const before = spawnSync('git', ['status', '--porcelain'], { cwd: root1, encoding: 'utf8' }).stdout;
  const r = dryRun({ rootDir: root1 });
  const env = dryCall(r).opts.env;
  assert.ok(env.TMPDIR);
  assert.equal(env.TMP, env.TMPDIR);
  assert.equal(env.TEMP, env.TMPDIR);
  assert.equal(path.dirname(r.seen.tmp), env.TMPDIR);
  const after = spawnSync('git', ['status', '--porcelain'], { cwd: root1, encoding: 'utf8' }).stdout;
  const strip = (t) => t.split('\n').filter((l) => !/phase|\.metrics|run\.json|coverage|src\/|tests\//.test(l)).join('\n');
  assert.equal(strip(after), strip(before));
  assert.equal(after.includes('dry-'), false);
});

test('DR2: il canarino e solo nei soggetti; i byte dei file di corpus restano identici', () => {
  const r = dryRun({ files: { 'lib/c.ts': 'q\r\nw\n' }, cli: ['src/a.cjs', 'tests/a.test.cjs'] });
  const has = (n) => r.seen.copies[n].toString().includes('function __caronteDryCanary__');
  assert.equal(has('src/a.cjs.ts'), true);
  assert.equal(has('tests/a.test.cjs.ts'), true);
  assert.equal(has('lib/c.ts'), false);
  assert.equal(r.seen.copies['lib/c.ts'].toString(), 'q\r\nw\n');
  assert.equal(r.seen.copies['__caronte_canary__.ts'].toString().includes('function __caronteDryCanary__'), true);
  assert.deepEqual(r.quality.dry.pairs, []);
  assert.equal(r.quality.dry.untouched, 0);
});

test('DR2: soggetto senza coppia canarino -> canary false; con coppia -> true', () => {
  const r = dryRun({ skip: ['src/a.cjs.ts'] });
  assert.equal(analyzedOf(r, 'src/a.cjs').canary, false);
  assert.equal(analyzedOf(r, 'tests/a.test.cjs').canary, true);
  assert.equal(analyzedOf(r, 'src/a.cjs').ext, '.cjs');
});

const canaryPair = (score, start, file = 'src/a.cjs.ts') => candEdn(score, { file, start, end: start + 8 }, { file: CANARY_NAME, start: 1, end: 9 });

test('DR2: sotto soglia (0.79) -> non letto, 0.8 -> letto; start sull ultima riga originale -> non letto', () => {
  const run = (pair) => dryRun({ skip: ['src/a.cjs.ts'], pairs: () => [pair] });
  assert.equal(analyzedOf(run(canaryPair(0.79, 3)), 'src/a.cjs').canary, false);
  assert.equal(analyzedOf(run(canaryPair(0.8, 3)), 'src/a.cjs').canary, true);
  // src/a.cjs ha 2 righe: start 2 e l'ultima riga originale, start 3 la prima del canarino
  assert.equal(analyzedOf(run(canaryPair(1.0, 2)), 'src/a.cjs').canary, false);
  assert.equal(analyzedOf(run(canaryPair(1.0, 3)), 'src/a.cjs').canary, true);
});

test('DR2: canaryRead da solo, con lato a destra e con file inesistente', () => {
  const lines = new Map([['a.cjs', 2]]);
  const side = (file, start) => ({ file, start, end: start + 8 });
  const cand = (l, r, score = 1) => ({ score, left: l, right: r });
  assert.deepEqual([...canaryRead([cand(side('a.cjs', 3), side(CANARY_NAME, 1))], lines)], ['a.cjs']);
  assert.deepEqual([...canaryRead([cand(side(CANARY_NAME, 1), side('a.cjs', 3))], lines)], ['a.cjs']);
  assert.deepEqual([...canaryRead([cand(side('a.cjs', 2), side(CANARY_NAME, 1))], lines)], []);
  assert.deepEqual([...canaryRead([cand(side('a.cjs', 3), side(CANARY_NAME, 1), 0.5)], lines)], []);
  assert.deepEqual([...canaryRead([cand(side('z.cjs', 3), side(CANARY_NAME, 1))], lines)], []);
  assert.deepEqual([...canaryRead([cand(side('a.cjs', 3), side('b.cjs', 1))], new Map([['a.cjs', 2], ['b.cjs', 2]]))], []);
});

test('DR2: nodeCheck 0 per sintassi valida, diverso da 0 se errata, null per .jsx e .ts', () => {
  const r = dryRun({
    files: { 'src/ok.mjs': 'export const a = 1;\n', 'src/bad.cjs': 'function (\n', 'src/c.jsx': 'x\n', 'src/d.ts': 'y\n' },
    cli: ['src/a.cjs', 'src/ok.mjs', 'src/bad.cjs', 'src/c.jsx', 'src/d.ts'],
  });
  assert.equal(r.status, 0, r.lines.join('\n'));
  assert.equal(analyzedOf(r, 'src/ok.mjs').nodeCheck, 0);
  assert.equal(analyzedOf(r, 'src/a.cjs').nodeCheck, 0);
  assert.notEqual(analyzedOf(r, 'src/bad.cjs').nodeCheck, 0);
  assert.equal(typeof analyzedOf(r, 'src/bad.cjs').nodeCheck, 'number');
  assert.equal(analyzedOf(r, 'src/c.jsx').nodeCheck, null);
  assert.equal(analyzedOf(r, 'src/d.ts').nodeCheck, null);
  assert.equal(analyzedOf(r, 'src/c.jsx').canary, true);
});

function corpusRoot(list, extra = {}) {
  const dir = tmp();
  for (const rel of [...list, ...Object.keys(extra)]) putFile(dir, rel, `// ${rel}\n`);
  const spawn = () => ({ status: 0, stdout: `${list.join('\0')}\0` });
  return { dir, spawn };
}

test('DR4: esclusioni una per una (.icm, coverage, target, .metrics, node_modules, estensioni senza canarino)', () => {
  const keep = ['src/a.cjs', 'lib/c.ts', 'p/q.mts', 'p/r.cts', 'p/s.tsx', 'p/t.jsx', 'p/u.mjs', 'x.py'];
  const skip = ['.icm/x/i.js', 'coverage/c.js', 'target/t.js', '.metrics/m.js', 'node_modules/n/i.js', 'a/node_modules/n.js', 'doc/n.md', 'x.rs', 'Makefile'];
  const { dir, spawn } = corpusRoot([...skip, ...keep]);
  assert.deepEqual(corpusFiles(dir, spawn, []).sort(), [...keep].sort());
  // il nome di cartella simile non e escluso
  const { dir: d2, spawn: s2 } = corpusRoot(['mycoverage/c.js', 'targets/t.js']);
  assert.deepEqual(corpusFiles(d2, s2, []), ['mycoverage/c.js', 'targets/t.js']);
});

test('DR4: git annidato escluso, link simbolici deduplicati, soggetti per primi', () => {
  const { dir, spawn } = corpusRoot(['clone/n.js', 'src/a.cjs', 'src/link.cjs', 'src/z.cjs']);
  fs.mkdirSync(path.join(dir, 'clone', '.git'));
  fs.rmSync(path.join(dir, 'src/link.cjs'));
  fs.symlinkSync(path.join(dir, 'src/a.cjs'), path.join(dir, 'src/link.cjs'));
  const out = corpusFiles(dir, spawn, ['src/link.cjs']);
  assert.deepEqual(out, ['src/link.cjs', 'src/z.cjs']);
  assert.equal(out.includes('clone/n.js'), false);
  // un file senza realpath (assente) non entra
  assert.deepEqual(corpusFiles(dir, () => ({ status: 0, stdout: 'gone.js\0' }), []), []);
});

test('DR4: git ls-files fallito -> messaggio, exit 1, nessuna ricevuta, results.dryer nullo', () => {
  const dir = tmp();
  assert.equal(corpusFiles(dir, () => ({ status: 128, stdout: '' }), []), null);
  assert.equal(corpusFiles(dir, () => ({ status: 0, stdout: undefined }), []), null);
  assert.equal(corpusFiles(dir, () => null, []), null);
  const r = receiptRun({ results: { git: { status: 128, stdout: '' } } });
  assert.equal(r.status, 1);
  assert.equal(r.quality, null);
  assert.ok(r.lines.some((l) => l.includes('git ls-files fallito')));
});

test('DR4: un file presente in review.json ma non sulla riga di comando entra in analyzed', () => {
  const r = dryRun({
    files: { 'src/r.cjs': 'r\n', 'src/gone.cjs': 'g\n' },
    review: { files: [{ path: 'src/r.cjs', ranges: 'new' }, { path: 'doc/x.md', ranges: 'new' }, { path: 'src/nofile.cjs', ranges: 'new' }, { path: '.icm/x.js', ranges: 'new' }] },
  });
  assert.equal(r.status, 0, r.lines.join('\n'));
  const files = r.quality.dry.analyzed.map((a) => a.file);
  assert.deepEqual(files.sort(), ['src/a.cjs', 'src/r.cjs', 'tests/a.test.cjs']);
});

test('DR4: il conteggio e lo sha del corpus coprono i file copiati', () => {
  const r = dryRun({ files: { 'lib/c.ts': 'q\n' } });
  const rows = ['lib/c.ts', 'src/a.cjs', 'tests/a.test.cjs'].map((f) => `${f}\t${sha(fs.readFileSync(path.join(r.root, f)))}`).sort();
  assert.deepEqual(r.quality.dry.corpus, { count: 3, sha256: sha(rows.join('\n')) });
});

test('DR7: solo coppie toccate, untouched contato, estremi inclusi, sha dei lati e id', () => {
  const dir = tmp();
  putFile(dir, 'a.cjs', SIX);
  putFile(dir, 'c.cjs', SIX);
  const lines = new Map([['a.cjs', 6]]);
  const rev = [{ path: 'a.cjs', ranges: [[3, 4]] }];
  const c = (s, e) => ({ score: 0.9, left: { file: 'a.cjs', start: s, end: e }, right: { file: 'c.cjs', start: 1, end: 4 } });
  const cands = [c(1, 2), c(1, 3), c(4, 5), c(5, 6), c(3, 4), c(2, 5)];
  const { pairs, untouched } = dryPairs(dir, cands, lines, rev);
  assert.deepEqual(pairs.map((p) => [p.left.start, p.left.end]), [[1, 3], [4, 5], [3, 4], [2, 5]]);
  assert.equal(untouched, 2);
  const p = pairs[2];
  assert.equal(p.touched, true);
  assert.equal(p.score, 0.9);
  assert.equal(p.left.sha256, sha('c\nd'));
  assert.equal(p.right.sha256, sha('a\nb\nc\nd'));
  const qrId = qr.dryPairId({ file: 'a.cjs', text: 'c\nd' }, { file: 'c.cjs', text: 'a\nb\nc\nd' });
  assert.equal(p.id, qrId);
  // coppie con un lato nel canarino scartate e non contate
  const canary = { score: 1, left: { file: 'a.cjs', start: 7, end: 9 }, right: { file: CANARY_NAME, start: 1, end: 3 } };
  assert.deepEqual(dryPairs(dir, [canary], lines, rev), { pairs: [], untouched: 0 });
  // senza review: tutto il soggetto e nuovo; un file non soggetto non e mai toccato
  assert.equal(dryPairs(dir, [c(1, 2)], lines, null).pairs.length, 1);
  assert.equal(dryPairs(dir, [{ score: 1, left: { file: 'c.cjs', start: 1, end: 4 }, right: { file: 'c.cjs', start: 3, end: 6 } }], lines, null).untouched, 1);
});

test('DR10: un soggetto .py ha canary true e nodeCheck null, nessun motivo dal check', () => {
  const r = dryRun({ files: { 'lib/m.py': 'x = 1\n' }, cli: ['src/a.cjs', 'lib/m.py'], pairs: (names) => (names.includes('lib/m.py') ? [candEdn(1.0, { file: 'lib/m.py', start: 3, end: 11 }, { file: '__caronte_canary__.py', start: 1, end: 9 })] : []) });
  assert.equal(r.status, 0, r.lines.join('\n'));
  assert.deepEqual(analyzedOf(r, 'lib/m.py'), { file: 'lib/m.py', ext: '.py', canary: true, nodeCheck: null });
  assert.deepEqual(qr.dryAnalyzedReasons(['lib/m.py'], r.quality.dry), []);
});

test('DR10: un soggetto con estensione senza canarino (.rs) non e letto; il check lo respinge', () => {
  const r = dryRun({ files: { 'lib/M.rs': 'class M {}\n' }, cli: ['src/a.cjs', 'lib/M.rs'] });
  assert.equal(r.status, 0, r.lines.join('\n'));
  const a = analyzedOf(r, 'lib/M.rs');
  assert.deepEqual(a && { ext: a.ext, canary: a.canary, nodeCheck: a.nodeCheck }, { ext: '.rs', canary: false, nodeCheck: null });
  assert.deepEqual(qr.dryAnalyzedReasons(['lib/M.rs'], r.quality.dry), ['dryer: lettura non provabile per .rs']);
});

test('negativo: errore di sintassi senza coppia -> canary false e la ricevuta non basta ai controlli', () => {
  const r = dryRun({ files: { 'src/bad.cjs': 'function (\n' }, cli: ['src/bad.cjs'], skip: ['src/bad.cjs.ts'] });
  const a = analyzedOf(r, 'src/bad.cjs');
  assert.equal(a.canary, false);
  assert.notEqual(a.nodeCheck, 0);
  const reasons = qr.dryAnalyzedReasons(['src/bad.cjs'], r.quality.dry);
  assert.equal(reasons.length, 2);
  assert.ok(reasons[0].includes('canarino non letto'));
  assert.ok(reasons[1].includes('node --check'));
});

test('negativo: dryer con exit 1 -> tools.dryer.exit diverso da 0, nessun dry, status 1', () => {
  const r = dryRun({ status: 1 });
  assert.equal(r.quality.tools.dryer.exit, 1); // la ricevuta registra l'exit e il check lo respinge (dryerExit)
  assert.equal(r.status, 0);
  assert.equal(r.quality && r.quality.dry, undefined);
});

test('negativo: dry.edn assente con exit 0 -> messaggio, exit 1, nessuna ricevuta', () => {
  const r = receiptRun({ results: { dryer: { status: 0, stdout: 'ok\n' } } });
  assert.equal(r.status, 1);
  assert.equal(r.quality, null);
  assert.ok(r.lines.some((l) => l.includes('dry.edn non leggibile')));
});

test('criterio 11: coppia toccata senza motivazione respinta, id cambiato dal lato non toccato, sintassi errata senza canarino, accettata dopo correzione e motivazione', () => {
  const rootDir = gitRoot();
  const body = (n) => `function f${n}(a, b) {\n  const out = [];\n  for (const x of a) {\n    if (x > b) { out.push(x * 2); }\n  }\n  return out;\n}\nmodule.exports = { f${n} };\n`;
  putFile(rootDir, 'src/a.cjs', 'x\r\ny\n');
  putFile(rootDir, 'src/c.cjs', body(1));
  putFile(rootDir, 'src/b.cjs', 'module.exports = 1;\n');
  putFile(rootDir, 'tests/a.test.cjs', 't\n');
  spawnSync('git', ['add', '-A'], { cwd: rootDir });
  spawnSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'base'], { cwd: rootDir });
  putFile(rootDir, 'src/a.cjs', body(2));
  putFile(rootDir, 'src/b.cjs', 'function (\n');
  const pairs = () => [candEdn(0.95, { file: 'src/a.cjs.ts', start: 1, end: 7 }, { file: 'src/c.cjs.ts', start: 1, end: 7 })];
  const first = receiptRun({
    rootDir, realGit: true, keepSource: true, dry: { pairs },
    extra: CLI('src/a.cjs', 'src/b.cjs', 'tests/a.test.cjs'),
  });
  assert.equal(first.status, 0, first.lines.join('\n'));
  const dry = first.quality.dry;
  assert.equal(first.quality.version, 2);
  assert.equal(dry.pairs.length, 1);
  assert.deepEqual([dry.pairs[0].left.file, dry.pairs[0].right.file], ['src/a.cjs', 'src/c.cjs']);
  assert.equal(dry.pairs[0].right.sha256, sha(body(1).split('\n').slice(0, 7).join('\n')));
  const bad = analyzedOf(first, 'src/b.cjs');
  assert.equal(bad.canary, false);
  assert.notEqual(bad.nodeCheck, 0);
  const reasons = qr.dryAnalyzedReasons(['src/a.cjs', 'src/b.cjs'], dry);
  assert.equal(reasons.length, 2);
  assert.ok(reasons.some((m) => /canarin/.test(m) && m.includes('src/b.cjs')), reasons.join('|'));
  assert.ok(reasons.some((m) => m.includes('node --check non riuscito per src/b.cjs')), reasons.join('|'));
  // la modifica del lato non toccato (c.cjs) cambia l'id
  const id1 = dry.pairs[0].id;
  putFile(rootDir, 'src/c.cjs', body(1).replace('x * 2', 'x * 3'));
  const second = receiptRun({ rootDir, realGit: true, keepSource: true, dry: { pairs }, extra: CLI('src/a.cjs', 'src/b.cjs', 'tests/a.test.cjs') });
  assert.notEqual(second.quality.dry.pairs[0].id, id1);
  // il check reale: review vera sul diff, poi ricevuta del wrapper; nessun motivo del dryer sul file corretto
  putFile(rootDir, 'src/b.cjs', 'module.exports = 2;\n');
  const manifest = { stages: [{ id: '02', contract: 'phase/CONTEXT.md', inputs: [], outputs: ['src/a.cjs', 'src/b.cjs', 'tests/a.test.cjs'] }] };
  putFile(rootDir, 'run.json', JSON.stringify(manifest));
  qr.review(rootDir, 'phase', { base: 'HEAD' });
  const third = receiptRun({ rootDir, realGit: true, keepSource: true, noManifest: true, dry: { pairs }, extra: CLI('src/a.cjs', 'src/b.cjs', 'tests/a.test.cjs') });
  assert.equal(third.status, 0, third.lines.join('\n'));
  assert.equal(qr.dryAnalyzedReasons(['src/a.cjs', 'src/b.cjs'], third.quality.dry).length, 0);
  const dryReasons = (x) => x.reasons.filter((m) => /^dry[.:]|^dryer|canarin|node --check/.test(m));
  const res = qr.check(rootDir, 'phase', ['tests/a.test.cjs']);
  assert.deepEqual(dryReasons(res).map((m) => m.slice(0, 44)), ['dry.pairs: coppia toccata d226b78e8ee3 senza']); // id stabile: sha dei lati
  assert.ok(res.reasons.includes(`dry.pairs: coppia toccata ${third.quality.dry.pairs[0].id} senza equivalente motivato in review.json`));
  qr.review(rootDir, 'phase', { base: 'HEAD', equivalent: [{ id: third.quality.dry.pairs[0].id, reason: 'duplicazione voluta nel fixture' }] });
  assert.deepEqual(dryReasons(qr.check(rootDir, 'phase', ['tests/a.test.cjs'])), []);
});

// ---- regressioni dei difetti 1-2 e criteri 13/14 con --receipt ----

const DISK_FULL = ['ENO' + 'SPC', 'No space left on ' + 'device', 'There is not enough space on the ' + 'disk'];
const TWO_FILES = ['--run', '--receipt', 'phase', '--test-command', 'node --test tests/a.test.cjs', 'src/a.cjs', 'src/b.cjs', 'tests/a.test.cjs'];
const STATFS_FREE = { statfs: () => FREE };

function rootWithOld(files = {}) {
  const root = tmp();
  putFile(root, 'src/b.cjs', 'z\n');
  for (const [p, t] of Object.entries(files)) putFile(root, p, t);
  putFile(root, 'phase/output/quality.json', '{"vecchia":1}\n');
  return root;
}
const oldGone = (root) => fs.existsSync(path.join(root, 'phase', 'output', 'quality.json')) === false;

test('difetto 1: con --receipt la riga minimo libero compare e la ricevuta e scritta', () => {
  const r = receiptRun({ deps: STATFS_FREE });
  assert.equal(r.status, 0);
  assert.ok(r.quality, 'ricevuta scritta');
  assert.ok(r.lines.includes('ub-quality: minimo libero 4000000000 byte, 1000000 inode'), r.lines.join('\n'));
});

test('difetto 1: con --receipt un run interrotto non stampa minimo libero e toglie la ricevuta', () => {
  const root = rootWithOld();
  const r = receiptRun({ rootDir: root, extra: TWO_FILES, deps: { statfs: () => ({ ...FREE, bavail: 5 }) } });
  assert.equal(r.status, 1);
  assert.equal(r.lines.some((l) => l.startsWith('ub-quality: minimo libero')), false);
  assert.equal(oldGone(root), true);
});

test('difetto 2: sul bail-runner mutato il comando e canonico, tutti i test, nessuna esclusione, timeouts null', () => {
  const rel = 'tools/ub-quality/bail-runner.cjs';
  const root = tmp();
  putFile(root, rel, 'x\n');
  const mk = (ns, src) => mutateEdn({ ns, source: src, outcomes: `${ednKey('defn/f', 1, 2)} :killed`, forms: formEdn('defn/f', 1, 2, 1, 1, 0) });
  const r = receiptRun({ rootDir: root, deps: STATFS_FREE, mutateDocs: { 'bail.edn': mk('tools.ub-quality.bail-runner', rel) },
    extra: ['--run', '--receipt', 'phase', '--test-command', 'node --test tests/a.test.cjs', rel, 'tests/a.test.cjs'] });
  assert.equal(r.status, 0, r.lines.join('\n'));
  const m = r.quality.files.find((f) => f.path === rel).mutation;
  assert.equal(m.command, 'node --test tests/a.test.cjs');
  assert.deepEqual(m.tests, { selected: ['tests/a.test.cjs'], excluded: [] });
  assert.equal(m.timeouts, null);
  const mutCall = r.calls.find((c) => path.basename(c.cmd) === 'mutator');
  assert.equal(mutCall.args[mutCall.args.indexOf('--test-command') + 1], 'node --test tests/a.test.cjs');
  const a = receiptRun({ deps: STATFS_FREE }).quality.files.find((f) => f.path === 'src/a.cjs').mutation;
  assert.match(a.command, /^node tools\/ub-quality\/bail-runner\.cjs /);
});

test('criterio 13: M e tolta prima della seconda invocazione anche se la prima esce con codice non zero', () => {
  const root = rootWithOld();
  const ms = [];
  const r = receiptRun({ rootDir: root, extra: TWO_FILES, deps: STATFS_FREE, onMutator: (args, rt, n, opts) => {
    if (n === 2) assert.equal(fs.existsSync(ms[0]), false, 'M della prima invocazione ancora presente');
    ms.push(opts.env.TMPDIR);
    return { status: n === 1 ? 1 : 0, stdout: '', stderr: '' };
  } });
  assert.equal(ms.length, 2, `invocazioni: ${r.lines.join('\n')}`);
  assert.notEqual(ms[0], ms[1]);
  ms.forEach((m) => assert.equal(fs.existsSync(m), false));
});

test('criterio 13: R tolta dopo exit 1 e dopo un errore dello strumento', () => {
  let scratch;
  const note = (cmd, args, opts) => { scratch = scratch || opts.env.TMPDIR; return undefined; };
  const r = receiptRun({ deps: STATFS_FREE, results: { crapper: { status: null, signal: 'SIGKILL' } }, onSpawn: note });
  assert.equal(r.status, 1);
  assert.match(path.basename(scratch), /^caronte-ubq-/);
  assert.equal(fs.existsSync(scratch), false);
  scratch = undefined;
  assert.throws(() => receiptRun({ deps: STATFS_FREE, onSpawn: (cmd, args, opts) => {
    note(cmd, args, opts);
    if (path.basename(cmd) === 'crapper') throw new Error('guasto dello strumento');
    return undefined;
  } }), /guasto dello strumento/);
  assert.match(path.basename(scratch), /^caronte-ubq-/);
  assert.equal(fs.existsSync(scratch), false);
});

test('criterio 13: rmSync che fallisce su R -> avviso con il percorso e stesso exit', () => {
  const base = receiptRun({ deps: STATFS_FREE });
  let scratch;
  const real = fs.rmSync;
  fs.rmSync = (p, o) => {
    if (scratch && p === scratch) { const e = new Error('negato'); e.code = 'EBUSY'; throw e; }
    return real(p, o);
  };
  let r;
  try {
    r = receiptRun({ deps: STATFS_FREE, onSpawn: (cmd, args, opts) => { scratch = scratch || opts.env.TMPDIR; return undefined; } });
  } finally { fs.rmSync = real; }
  try {
    assert.equal(r.status, base.status);
    assert.ok(r.lines.includes(`avviso: cartella temporanea non rimossa: ${scratch} (EBUSY)`), r.lines.join('\n'));
  } finally { fs.rmSync(scratch, { recursive: true, force: true }); }
});

test('criterio 13: os.tmpdir() dentro la root con --receipt -> exit 2, nessun tool, ricevuta vecchia cancellata', () => {
  const root = rootWithOld();
  const inner = path.join(root, 'tt');
  fs.mkdirSync(inner);
  const VARS = ['TMPDIR', 'TEMP', 'TMP'];
  const saved = VARS.map((k) => process.env[k]);
  for (const k of VARS) process.env[k] = inner;
  let r;
  try { r = receiptRun({ rootDir: root, deps: STATFS_FREE }); } finally {
    VARS.forEach((k, i) => { if (saved[i] === undefined) delete process.env[k]; else process.env[k] = saved[i]; });
  }
  assert.equal(r.status, 2);
  assert.equal(r.calls.length, 0);
  assert.match(r.lines.join('\n'), /dentro la root/);
  assert.equal(oldGone(root), true);
  assert.deepEqual(fs.readdirSync(inner).filter((n) => n.startsWith('caronte-ubq-')), []);
});

test('criterio 14 con --receipt: byte sotto soglia prima -> exit 1, ricevuta vecchia cancellata e non riscritta', () => {
  const root = rootWithOld();
  const r = receiptRun({ rootDir: root, extra: TWO_FILES, deps: { statfs: () => ({ ...FREE, bavail: 1 }) } });
  assert.equal(r.status, 1);
  assert.equal(r.calls.filter((c) => path.basename(c.cmd) === 'mutator').length, 0);
  assert.equal(oldGone(root), true);
});

test('criterio 14 con --receipt: inode sotto soglia tra la prima e la seconda invocazione, la seconda non parte', () => {
  const root = rootWithOld();
  let n = 0;
  const r = receiptRun({ rootDir: root, extra: TWO_FILES, deps: { statfs: () => ({ ...FREE, ffree: ++n > 4 ? 10 : 1e6 }) } });
  assert.equal(r.status, 1);
  assert.equal(r.calls.filter((c) => path.basename(c.cmd) === 'mutator').length, 1);
  assert.match(r.lines.join('\n'), /inode insufficienti su .*: 10 liberi/);
  assert.equal(oldGone(root), true);
});

test('criterio 14 con --receipt: statfs che lancia -> exit 1, ricevuta vecchia cancellata', () => {
  const root = rootWithOld();
  const r = receiptRun({ rootDir: root, extra: TWO_FILES, deps: { statfs: () => { throw new Error('guasto statfs'); } } });
  assert.equal(r.status, 1);
  assert.match(r.lines.join('\n'), /misura dello spazio non riuscita su .*: guasto statfs/);
  assert.equal(oldGone(root), true);
});

test('criterio 14 con --receipt: disco pieno nel log del mutator o in UB_BAIL_LOG -> exit 1, ricevuta vecchia cancellata', () => {
  for (const w of DISK_FULL) {
    const root = rootWithOld();
    const r = receiptRun({ rootDir: root, extra: TWO_FILES, deps: STATFS_FREE, onMutator: () => ({ status: 0, stdout: `x ${w} y`, stderr: '' }) });
    assert.equal(r.status, 1);
    assert.match(r.lines.join('\n'), /nel log /);
    assert.equal(oldGone(root), true);
  }
  const root = rootWithOld();
  const r = receiptRun({ rootDir: root, extra: TWO_FILES, deps: STATFS_FREE, onMutator: (a, rt, n, opts) => {
    fs.appendFileSync(opts.env.UB_BAIL_LOG, `${DISK_FULL[0].toLowerCase()} 1 x\n`);
    return { status: 0, stdout: '', stderr: '' };
  } });
  assert.equal(r.status, 1);
  assert.match(r.lines.join('\n'), /nel log .*bail\.log/);
  assert.equal(oldGone(root), true);
});

// ---- E: il messaggio di disco pieno indica il log vero ----
test('E: il messaggio di disco pieno indica mutator-<n>.log del file che ha scritto la stringa', () => {
  const root = rootWithOld();
  let calls = 0;
  const r = receiptRun({ rootDir: root, extra: TWO_FILES, deps: STATFS_FREE, onMutator: () => {
    calls += 1;
    return { status: 0, stdout: calls === 2 ? `x ${DISK_FULL[0]} y` : 'ok', stderr: '' };
  } });
  assert.equal(r.status, 1);
  const msg = r.lines.join('\n');
  assert.ok(msg.includes(`${path.join('output', 'logs', 'mutator-2.log')}`), msg);
  assert.ok(!msg.includes('mutator.log'), msg);
});

// ---- D3 ----
test('D3: b.js e b.cjs nello stesso run danno due copie distinte, entrambe analizzate', () => {
  const r = dryRun({ files: { 'src/b.js': 'a\n', 'src/b.cjs': 'c\n' }, cli: ['src/b.js', 'src/b.cjs'] });
  assert.equal(r.status, 0, r.lines.join('\n'));
  assert.ok(r.seen.names.includes('src/b.js.ts') && r.seen.names.includes('src/b.cjs.ts'), r.seen.names.join(','));
  assert.equal(r.seen.names.filter((n) => /^src\/b\./.test(n)).length, 2);
  assert.deepEqual(r.quality.dry.analyzed.map((a) => a.file).sort(), ['src/b.cjs', 'src/b.js']);
});

test('D3: un test modificato che duplica un sorgente non modificato da una coppia toccata', () => {
  const rootDir = gitRoot();
  const body = (n) => `function f${n}(a, b) {\n  const out = [];\n  for (const x of a) {\n    if (x > b) { out.push(x * 2); }\n  }\n  return out;\n}\nmodule.exports = { f${n} };\n`;
  putFile(rootDir, 'src/c.cjs', body(1));
  putFile(rootDir, 'tests/a.test.cjs', 't\n');
  putFile(rootDir, 'src/a.cjs', 'p\n');
  spawnSync('git', ['add', '-A'], { cwd: rootDir });
  spawnSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'base'], { cwd: rootDir });
  putFile(rootDir, 'tests/a.test.cjs', body(2));
  putFile(rootDir, 'src/a.cjs', 'q\n');
  const r = receiptRun({ rootDir, realGit: true, keepSource: true,
    dry: { pairs: [candEdn(0.95, { file: 'tests/a.test.cjs.ts', start: 1, end: 7 }, { file: 'src/c.cjs.ts', start: 1, end: 7 })] },
    extra: CLI('src/a.cjs', 'tests/a.test.cjs') });
  assert.equal(r.status, 0, r.lines.join('\n'));
  const pairs = r.quality.dry.pairs;
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].touched, true);
  assert.deepEqual([pairs[0].left.file, pairs[0].right.file], ['tests/a.test.cjs', 'src/c.cjs']);
});

// ---- D2: ricevuta v2 completa del wrapper accettata da qr.check, poi due manomissioni ----
const D2_BASE = "'use strict';\nfunction oldFn() {\n  return 1;\n}\n\nfunction target() {\n  return 1;\n}\n\nfunction outer() {\n  function inner() {\n    return 1;\n  }\n  return inner();\n}\n";
const D2_NEW = D2_BASE.replace('return 1;\n}\n\nfunction outer', 'return 2;\n}\n\nfunction outer').replace('    return 1;', '    return 2;');
const D2_DIR = '.icm/r/02';
const D2_HAND = `${D2_DIR}/output/handoff.md`;
const d2FormEdn = ([n, s, e]) => `{:id "defn/${n}" :kind "defn" :file "x" :line ${s} :end-line ${e} :hash "h" :killed 1 :survived 0 :uncovered 0 :sites 1}`;
const d2Doc = (source, ns, forms) => `{:version 1 :tested-at "${new Date().toISOString()}" :source "${source}" :namespace "${ns}" :outcomes {} :forms [${forms.map(d2FormEdn).join(' ')}]}`;
const d2EntryEdn = ([n, ns, c]) => `{:name "${n}", :namespace "${ns}", :complexity 1, :coverage 1.0, :crap ${c}.0}`;
const d2Crap = (entries) => `{:entries [${entries.map(d2EntryEdn).join(' ')}]}`;

function d2Repo() {
  const root = tmp();
  const g = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd: root, encoding: 'utf8' });
  g('init', '-q');
  const outputs = ['src/a.cjs', 'src/b.cjs', 'tests/a.test.cjs', D2_HAND];
  putFile(root, '.icm/r/run.json', JSON.stringify({ stages: [{ id: '02', contract: `${D2_DIR}/CONTEXT.md`, inputs: [], outputs }] }));
  putFile(root, 'src/a.cjs', D2_BASE);
  putFile(root, 'tests/a.test.cjs', "'use strict';\n");
  g('add', '-A');
  g('commit', '-q', '-m', 'base');
  putFile(root, 'src/a.cjs', D2_NEW);
  putFile(root, 'src/b.cjs', "'use strict';\nfunction b() {\n  return 1;\n}\n");
  putFile(root, 'tests/a.test.cjs', "'use strict';\nrequire('node:test')('ok', () => {});\n");
  return root;
}

function d2Wrapper(root, toolsDir, mutOut = '') {
  for (const t of ['crapper', 'dryer', 'mutator']) fs.mkdirSync(path.join(toolsDir, t), { recursive: true });
  const spawn = (cmd, args, opts) => {
    const base = path.basename(cmd);
    // il passo lint e' provato in tests/ub-quality-lint.test.cjs
    if (String(args && args[0]).endsWith('lint.cjs')) return { status: 0, stdout: `${checkOutput(root, args[args.indexOf('--base') + 1], args.slice(args.indexOf('--json') + 1))}\n` };
    if (cmd === process.execPath) {
      putFile(root, 'coverage/lcov.info', `SF:${root}/src/a.cjs\nend_of_record\nSF:${root}/src/b.cjs\nend_of_record\n`);
      return { status: 0, stdout: '' };
    }
    if (base === 'crapper') {
      putFile(root, '.metrics/crap.edn', d2Crap([['oldFn', 'src.a', 1], ['target', 'src.a', 2], ['outer', 'src.a', 3], ['inner', 'src.a', 2], ['b', 'src.b', 2]]));
      return { status: 0, stdout: '' };
    }
    if (base === 'mutator') {
      putFile(root, '.metrics/mutate/src.a.edn', d2Doc('src/a.cjs', 'src.a', [['oldFn', 2, 4], ['target', 6, 8], ['outer', 10, 15], ['inner', 11, 13]]));
      putFile(root, '.metrics/mutate/src.b.edn', d2Doc('src/b.cjs', 'src.b', [['b', 2, 4]]));
      return { status: 0, stdout: mutOut };
    }
    if (base === 'dryer') return fakeDryerRun(args);
    return spawnSync(cmd, args, opts);
  };
  const lines = [];
  const status = main(['--run', '--receipt', D2_DIR, '--test-command', 'node --test tests/a.test.cjs', 'src/a.cjs', 'src/b.cjs', 'tests/a.test.cjs'],
    { UB_TOOLS_DIR: toolsDir }, (s) => lines.push(s), { spawn, platform: 'linux', exists: () => true, root, statfs: () => FREE });
  return { status, lines };
}

test('criterio 8/11: ricevuta v2 completa accettata da qr.check, poi somma degli esiti e lines manomesse respinte', () => {
  const root = d2Repo();
  const toolsDir = tmp();
  putFile(toolsDir, 'mutator/src/mutator/engine.py', 'x = 1\n');
  putFile(toolsDir, 'mutator/src/mutator/cli.py', 'y = 2\n');
  const fspawn = (cmd, args, opts) => (cmd === process.execPath ? { status: 0 } : spawnSync(cmd, args, opts));
  qr.review(root, D2_DIR, { spawn: fspawn });
  const made = d2Wrapper(root, toolsDir);
  assert.equal(made.status, 0, made.lines.join('\n'));
  const qp = path.join(root, D2_DIR, 'output', 'quality.json');
  const original = fs.readFileSync(qp, 'utf8');
  const q = JSON.parse(original);
  assert.equal(q.version, 2);
  const dryLine = `Dryer: 0 coppie toccate, 0 motivate, 0 non toccate, log ${q.dry.edn.sha256.slice(0, 12)}\n`;
  putFile(root, D2_HAND, `# handoff\n${dryLine}`);
  const verdict = () => qr.check(root, D2_DIR, ['tests/a.test.cjs'], { spawn: fspawn, toolsDir });
  const res = verdict();
  assert.deepEqual(res.reasons, []);
  assert.equal(res.ok, true);
  const tamper = (fn) => { const x = JSON.parse(original); fn(x); fs.writeFileSync(qp, JSON.stringify(x)); };
  const aMut = (x) => x.files.find((f) => f.path === 'src/a.cjs').mutation;
  tamper((x) => { aMut(x).forms.find((f) => f.id === 'defn/target').killed += 1; });
  const sum = verdict();
  assert.equal(sum.ok, false);
  assert.ok(sum.reasons.some((m) => m.includes('src/a.cjs: defn/target killed+survived+uncovered diverso da sites')), sum.reasons.join('\n'));
  tamper((x) => { Object.assign(aMut(x), { mode: 'lines', lines: [1] }); });
  const ln = verdict();
  assert.equal(ln.ok, false);
  assert.ok(ln.reasons.some((m) => m.includes('fuori da lines')), ln.reasons.join('\n'));
  fs.writeFileSync(qp, original);
  assert.deepEqual(verdict().reasons, []);
});

// ---- sopravvissuti del mutator sul wrapper (fase 02_wrapper-veloce) ----
const { testsArePrefix, relInTmp, hasNestedGit, resolveAll, measure, noteMin, gitList, abortRun, syncParts, nodeCheck } = require(cli);
const mqSha = (b) => require('crypto').createHash('sha256').update(b).digest('hex');
const mqOk = { status: 0, stdout: '' };
// .metrics non resta nella root: lo stato vive nella cache sotto la git-common-dir
const mqPart = (root, ...p) => path.join(root, '.git', 'caronte-ub-quality', ...p);
const mqStates = (root) => (fs.existsSync(mqPart(root, 'ub-fp')) ? fs.readdirSync(mqPart(root, 'ub-fp')) : []);
const mqLow = { ...FREE, bavail: 5 };

// scrive lo snapshot a ogni giro; con shift dal secondo giro la forma hot arriva a riga 6 (fuori da lines [2,3,4])
function mqHook(shift) {
  return (args, rt, n) => {
    putFile(rt, '.metrics/mutate/src.a.edn', mutateEdn({ forms: `${formEdn('defn/hot', 2, n >= 2 && shift ? 6 : 4, 1, 0, 0)} ${formEdn('defn/cold', 8, 9, 1, 0, 0)}` }));
    return mqOk;
  };
}
const mqGit = (o) => receiptRun({ rootDir: gitRoot(), realGit: true, ...o });

test('touchedUncovered: forma toccata fuori da plan.lines dopo il giro -> secondo giro full e ricevuta full', () => {
  const r = mqGit({ review: REVIEW_LINES, onMutator: mqHook(true) });
  assert.equal(r.status, 0, r.lines.join('\n'));
  const calls = mutatorCalls(r);
  assert.equal(calls.length, 3);
  assert.equal(calls[2].args.includes('--lines'), false);
  assert.equal(r.quality.files.find((f) => f.path === 'src/a.cjs').mutation.mode, 'full');
});

test('touchedUncovered: forme dentro plan.lines -> nessun secondo giro, mode lines', () => {
  const r = mqGit({ review: REVIEW_LINES, onMutator: mqHook(false) });
  assert.equal(mutatorCalls(r).length, 2);
  assert.equal(r.quality.files.find((f) => f.path === 'src/a.cjs').mutation.mode, 'lines');
});

test('mutateFile: run interrotto dopo la forma spostata -> nessun secondo giro, un solo messaggio', () => {
  let low = false;
  const hook = mqHook(true);
  const r = mqGit({ review: REVIEW_LINES, deps: { statfs: () => (low ? mqLow : FREE) }, onMutator: (a, rt, n) => { const x = hook(a, rt, n); if (n === 2) low = true; return x; } });
  assert.equal(r.status, 1);
  assert.equal(r.lines.filter((l) => /spazio insufficiente/.test(l)).length, 1, r.lines.join('\n'));
  assert.equal(mutatorCalls(r).length, 2);
});

function mqPrimed() {
  const root = gitRoot();
  const hook = (a, rt) => { writeSnapshot(rt); return mqOk; };
  const first = receiptRun({ rootDir: root, realGit: true, review: REVIEW_LINES, onMutator: hook });
  assert.equal(first.status, 0, first.lines.join('\n'));
  return { root, hook };
}
const mqAgain = ({ root, hook }) => mutatorCalls(receiptRun({ rootDir: root, realGit: true, review: REVIEW_LINES, onMutator: hook, keepSource: true }));

test('needsProbe: ogni condizione da sola avvia la sonda, nessuna condizione no', () => {
  const none = mqPrimed();
  assert.equal(mqAgain(none).length, 1, 'stato e snapshot validi: nessuna sonda');
  const noForms = mqPrimed();
  fs.rmSync(mqPart(noForms.root, 'mutate'), { recursive: true, force: true });
  const a = mqAgain(noForms);
  assert.equal(a.length, 2, 'senza forme');
  assert.equal(lineArg(a[0]), '1');
  const noSaved = mqPrimed();
  fs.rmSync(mqPart(noSaved.root, 'ub-fp'), { recursive: true, force: true });
  assert.equal(mqAgain(noSaved).length, 2, 'senza stato salvato');
  const noFp = mqPrimed();
  for (const f of mqStates(noFp.root)) fs.writeFileSync(mqPart(noFp.root, 'ub-fp', f), '{"lines":null}');
  assert.equal(mqAgain(noFp).length, 2, 'stato senza impronta');
  const changed = mqPrimed();
  putFile(changed.root, 'src/a.cjs', 'x\r\ny\nz\n');
  assert.equal(mutatorCalls(receiptRun({ rootDir: changed.root, realGit: true, review: REVIEW_LINES, onMutator: changed.hook, keepSource: true })).length, 2, 'sorgente cambiato');
});

test('mutateFile: lo stato e salvato con exit 0 e 3, non con altri exit', () => {
  for (const [status, saved] of [[0, true], [3, true], [2, false]]) {
    const r = mqGit({ review: REVIEW_LINES, onMutator: (a, rt) => { writeSnapshot(rt); return { status, stdout: '' }; } });
    assert.equal(mqStates(r.root).length > 0, saved, `exit ${status}`);
  }
});

test('mutateFile/runMutators: mutator senza codice di uscita -> nessuno stato, nessuna ricevuta', () => {
  const r = mqGit({ onMutator: () => ({ status: null, signal: 'SIGKILL', stdout: '' }) });
  assert.equal(r.status, 1);
  assert.equal(r.quality, null);
  assert.equal(mqStates(r.root).length, 0);
});

test('invokeMutator: il log bail del giro arriva ai timeouts della ricevuta', () => {
  const r = mqGit({ onMutator: (a, rt, n, opts) => { fs.writeFileSync(opts.env.UB_BAIL_LOG, 'start 1-1\n'); return mqOk; } });
  assert.equal(r.status, 0, r.lines.join('\n'));
  assert.equal(r.quality.files.find((f) => f.path === 'src/a.cjs').mutation.timeouts, 1);
  assert.equal(r.quality.files.find((f) => f.path === 'src/a.cjs').mutation.executed, null);
});

test('runGuarded: cartella TMPDIR del giro gia rimossa dal mutator -> nessuna eccezione', () => {
  const r = mqGit({ onMutator: (a, rt, n, opts) => { fs.rmSync(opts.env.TMPDIR, { recursive: true, force: true }); return mqOk; } });
  assert.equal(r.status, 0, r.lines.join('\n'));
});

test('withScratch: cartella scratch gia rimossa -> nessun avviso di pulizia', () => {
  const r = mqGit({ onMutator: (a, rt, n, opts) => { fs.rmSync(path.dirname(opts.env.UB_BAIL_LOG), { recursive: true, force: true }); return mqOk; } });
  assert.equal(r.lines.some((l) => l.startsWith('avviso:')), false, r.lines.join('\n'));
});

test('runDryer: cartella temporanea gia rimossa dal dryer -> stesso status del giro di controllo, nessun ENOENT', () => {
  const failing = (remove, seen) => (cmd, args, opts) => {
    if (path.basename(cmd) !== 'dryer') return null;
    seen.cwd = opts.cwd;
    if (remove) fs.rmSync(opts.cwd, { recursive: true, force: true });
    return { status: 1, stdout: '', stderr: '' };
  };
  const ctl = {};
  const control = dryRun({ onSpawn: failing(false, ctl) });
  const gone = {};
  const r = dryRun({ onSpawn: failing(true, gone) });
  assert.match(path.basename(gone.cwd), /^dry-/);
  assert.equal(path.basename(path.dirname(gone.cwd)).startsWith('caronte-ubq-'), true, gone.cwd);
  assert.equal(r.status, control.status, r.lines.join('\n'));
  assert.equal(r.lines.some((l) => l.includes('ENOENT')), false, r.lines.join('\n'));
  assert.equal(fs.existsSync(gone.cwd), false);
  assert.equal(fs.existsSync(ctl.cwd), false);
});

test('orderTests: suffisso e poi prefisso, entrambi (test_x.test.cjs corrisponde a x.cjs)', () => {
  const r = tmp();
  assert.deepEqual(orderTests(r, 'src/x.cjs', ['tests/other.cjs', 'tests/test_x.test.cjs']), ['tests/test_x.test.cjs', 'tests/other.cjs']);
});

test('difetto 1 (distinguente): run interrotto dopo una misura valida non stampa minimo libero e toglie la ricevuta', () => {
  const root = rootWithOld();
  let low = false;
  const r = receiptRun({ rootDir: root, extra: TWO_FILES, deps: { statfs: () => (low ? mqLow : FREE) }, onMutator: (a, rt, n) => { if (n === 2) low = true; return mqOk; } });
  assert.equal(r.status, 1, r.lines.join('\n'));
  assert.equal(r.lines.some((l) => l.startsWith('ub-quality: minimo libero')), false);
  assert.equal(oldGone(root), true);
});

test('deriveLines: ordine numerico con forme fuori ordine', () => {
  assert.deepEqual(deriveLines([{ line: 10, endLine: 11 }, { line: 2, endLine: 3 }], [[1, 20]]), [2, 3, 10, 11]);
});

test('planMode: righe di esattamente 8000 caratteri -> lines, 8001 -> full', () => {
  const root = tmp();
  const fp = fpOf(root);
  const at = (first, last) => plan(root, { fp, saved: null, forms: [{ line: first, endLine: last }], ranges: [[first, first]] });
  const exact = at(8401, 10000);
  assert.equal(exact.lines.join(',').length, 8000);
  assert.equal(exact.mode, 'lines');
  assert.equal(at(8402, 10001).mode, 'full'); // 8001 caratteri
});

test('testsArePrefix: stessa lunghezza accettata, file mancante o cur assente rifiutati', () => {
  const root = tmp();
  putFile(root, 'tests/t.cjs', 'abc\n');
  const b = Buffer.from('abc\n');
  const saved = { 'tests/t.cjs': { size: b.length, sha256: mqSha(b) } };
  const cur = { 'tests/t.cjs': {} };
  assert.equal(testsArePrefix(root, saved, cur), true);
  assert.equal(testsArePrefix(root, saved, null), false);
  assert.equal(testsArePrefix(root, saved, undefined), false);
  assert.equal(testsArePrefix(root, saved, {}), false);
  assert.equal(testsArePrefix(root, { 'tests/gone.cjs': { size: 0, sha256: mqSha(Buffer.alloc(0)) } }, { 'tests/gone.cjs': {} }), false);
  assert.equal(testsArePrefix(root, null, null), true);
  putFile(root, 'tests/t.cjs', 'abc\nd');
  assert.equal(testsArePrefix(root, saved, cur), true);
  putFile(root, 'tests/t.cjs', 'ab');
  assert.equal(testsArePrefix(root, saved, cur), false);
});

test('cacheOf: risposta assente o con exit diverso da 0 -> null', () => {
  const root = tmp();
  assert.equal(cacheOf(root, () => undefined), null);
  assert.equal(cacheOf(root, () => ({ status: 1, stdout: '.git\n' })), null);
  assert.ok(cacheOf(root, () => ({ status: 0, stdout: '.git\n' })).dir);
});

test('syncParts: una parte che e un link simbolico e copiata come cartella vera', { skip: process.platform === 'win32' }, () => {
  const from = tmp();
  const to = tmp();
  const real = tmp();
  putFile(real, 'e.edn', 'dato');
  fs.symlinkSync(real, path.join(from, 'mutate'), 'dir');
  syncParts(from, to);
  assert.equal(fs.lstatSync(path.join(to, 'mutate')).isSymbolicLink(), false);
  assert.equal(fs.readFileSync(path.join(to, 'mutate', 'e.edn'), 'utf8'), 'dato');
});

test('resolveAll: estensioni e index risolti, assente -> lista vuota', () => {
  const dir = tmp();
  for (const f of ['lib.js', 'c.cjs', 'm.mjs', 'j.json', 'd/index.js', 'e/index.cjs', 'g/index.mjs']) putFile(dir, f, 'x');
  const from = path.join(dir, 'from.cjs');
  for (const [spec, want] of [['./lib', 'lib.js'], ['./c', 'c.cjs'], ['./m', 'm.mjs'], ['./j', 'j.json'], ['./d', 'd/index.js'], ['./e', 'e/index.cjs'], ['./g', 'g/index.mjs'], ['./lib.js', 'lib.js']]) {
    assert.equal(resolveAll(from, spec)[0], path.join(dir, ...want.split('/')), spec);
  }
  assert.deepEqual(resolveAll(from, './nope'), []);
});

test('hasNestedGit: controlla tutte le cartelle sopra il file, non il file stesso', () => {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, 'a', 'b', '.git'), { recursive: true });
  assert.equal(hasNestedGit(dir, 'a/b/f.js'), true);
  assert.equal(hasNestedGit(dir, 'a/b/c/f.js'), true);
  assert.equal(hasNestedGit(dir, 'a/f.js'), false);
  assert.equal(hasNestedGit(dir, 'f.js'), false);
});

test('gitList: maxBuffer ampio (1<<28) e voci separate da NUL', () => {
  let seen;
  assert.deepEqual(gitList(tmp(), (cmd, args, opts) => { seen = opts; return { status: 0, stdout: 'a\0b\0' }; }), ['a', 'b']);
  assert.equal(seen.maxBuffer, 1 << 28);
});

test('relInTmp: toglie la cartella e il separatore, altrimenti invariato', () => {
  assert.equal(relInTmp(['/t/d'], '/t/d/x/y.js'), 'x/y.js');
  assert.equal(relInTmp(['/o', '/t/d/'], '/t/d/x/y.js'), 'x/y.js');
  assert.equal(relInTmp(['/t/d'], '/t/dd/y.js'), '/t/dd/y.js');
});

test('nodeCheck: senza codice di uscita numerico -> 1', () => {
  const dir = tmp();
  putFile(dir, 'a.cjs', 'let a = 1;\n');
  assert.equal(nodeCheck(dir, 'a.cjs', { ...process.env }), 0);
  const realExec = process.execPath;
  process.execPath = path.join(dir, 'node-inesistente');
  try {
    assert.equal(nodeCheck(dir, 'a.cjs', { ...process.env }), 1);
  } finally {
    process.execPath = realExec;
  }
});

test('measure: inode contati con files 1, nulli con files 0', () => {
  const at = (files) => measure(() => ({ bavail: 2, bsize: 3, files, ffree: 5 }), 'p');
  assert.deepEqual(at(1), { path: 'p', bytes: 6, inodes: 5 });
  assert.equal(at(0).inodes, null);
});

test('noteMin: primo valore e minimo successivo per byte e inode, inode nulli ignorati', () => {
  const ctx = {};
  noteMin(ctx, [{ bytes: 5, inodes: 7 }, { bytes: 3, inodes: 9 }, { bytes: 8, inodes: null }]);
  assert.equal(ctx.minBytes, 3);
  assert.equal(ctx.minInodes, 7);
  const none = {};
  noteMin(none, [{ bytes: 4, inodes: null }]);
  assert.equal(none.minBytes, 4);
  assert.equal(none.minInodes, undefined);
});

test('abortRun: ricevuta inesistente senza eccezioni, esistente rimossa, exit 1', () => {
  const dir = tmp();
  const out = [];
  const gone = { out: (s) => out.push(s), receiptFile: path.join(dir, 'nope.json') };
  assert.equal(abortRun(gone, 'm'), 1);
  assert.equal(gone.aborted, true);
  putFile(dir, 'q.json', '{}');
  abortRun({ out: () => {}, receiptFile: path.join(dir, 'q.json') }, 'm');
  assert.equal(fs.existsSync(path.join(dir, 'q.json')), false);
});

test('--compare: i sopravvissuti sono gli esiti survived; esito diverso senza killed->survived', () => {
  const o3 = { m1: 'killed', m2: 'survived', m3: 'killed' };
  assert.deepEqual(compareReceipts(...trio({ a: { outcomes: o3 }, b: { outcomes: o3 }, c: { outcomes: o3, executed: 1 } })), []);
  const why = compareReceipts(...trio({ b: { outcomes: { m1: 'timeout', m2: 'survived' } } })).join('\n');
  assert.match(why, /esito diverso per m1/);
  assert.doesNotMatch(why, /ucciso in A/);
});

test('--compare: host, startedAt e finishedAt mancanti sono segnalati ciascuno', () => {
  for (const k of ['host', 'startedAt', 'finishedAt']) {
    const t = trio();
    delete t[1][k];
    assert.match(compareReceipts(...t).join('\n'), /mancano host, startedAt o finishedAt/, k);
  }
});

test('--compare: timeouts undefined -> il motivo riporta undefined, non null; B senza tests -> motivo sui test', () => {
  const t = trio();
  delete t[1].files[0].mutation.timeouts;
  assert.ok(compareReceipts(...t).includes('B src/x.cjs: timeouts undefined, atteso 0'));
  const u = trio();
  delete u[1].files[0].mutation.tests;
  assert.match(compareReceipts(...u).join('\n'), /B .*almeno 1 test escluso/);
});

// ---- O1: ordine dei test ----

const { orderTests } = require(cli);
const sizedRoot = (sizes) => { const r = tmp(); for (const [f, n] of Object.entries(sizes)) putFile(r, f, 'x'.repeat(n)); return r; };

test('orderTests (o1): il test omonimo del sorgente viene per primo anche se e il piu grande', () => {
  const r = sizedRoot({ 'tests/ub-quality.test.cjs': 50, 'tests/ub-quality-metrics.test.cjs': 5, 'tests/quality-receipt.test.cjs': 20 });
  const ins = ['tests/quality-receipt.test.cjs', 'tests/ub-quality-metrics.test.cjs', 'tests/ub-quality.test.cjs'];
  assert.deepEqual(orderTests(r, 'tools/ub-quality/ub-quality.cjs', ins), ['tests/ub-quality.test.cjs', 'tests/ub-quality-metrics.test.cjs', 'tests/quality-receipt.test.cjs']);
});

test('orderTests (o2): varianti di nome del test corrispondono, quelle diverse no', () => {
  const r = tmp();
  for (const v of ['tests/x.spec.js', 'tests/x_test.cjs', 'tests/test_x.cjs', 'tests/x-test.cjs', 'TESTS/X.TEST.CJS', 'tests\\x.test.cjs']) {
    assert.deepEqual(orderTests(r, 'src/x.cjs', ['tests/x-metrics.test.cjs', v]), [v, 'tests/x-metrics.test.cjs'], v);
  }
  for (const v of ['tests/test-x.cjs', 'tests/xtest.cjs', 'tests/x.cjs.bak']) {
    assert.deepEqual(orderTests(r, 'src/x.cjs', [v, 'tests/x.test.cjs']), ['tests/x.test.cjs', v], v);
  }
});

test('orderTests (o3): un sorgente che e esso stesso un test mette se stesso per primo', () => {
  const r = sizedRoot({ 'tests/a.test.cjs': 10, 'tests/b.test.cjs': 1 });
  assert.deepEqual(orderTests(r, 'tests/a.test.cjs', ['tests/b.test.cjs', 'tests/a.test.cjs']), ['tests/a.test.cjs', 'tests/b.test.cjs']);
});

test('orderTests (o4): a pari rango per dimensione, poi ordine di ingresso; mancante e vuoto valgono 0', () => {
  const r = sizedRoot({ 'tests/x.test.cjs': 10, 'tests/x.spec.cjs': 3, 'tests/x_test.cjs': 4, 'tests/empty.test.cjs': 0, 'tests/o.test.cjs': 2, 'tests/p.test.cjs': 2 });
  assert.deepEqual(orderTests(r, 'src/x.cjs', ['tests/x.test.cjs', 'tests/x.spec.cjs']), ['tests/x.spec.cjs', 'tests/x.test.cjs']);
  assert.deepEqual(orderTests(r, 'src/x.cjs', ['tests/x_test.cjs', 'tests/x.spec.cjs', 'tests/x.test.cjs']), ['tests/x.spec.cjs', 'tests/x_test.cjs', 'tests/x.test.cjs']);
  assert.deepEqual(orderTests(r, 'src/q.cjs', ['tests/p.test.cjs', 'tests/o.test.cjs']), ['tests/p.test.cjs', 'tests/o.test.cjs']);
  assert.deepEqual(orderTests(r, 'src/q.cjs', ['tests/missing.test.cjs', 'tests/empty.test.cjs']), ['tests/missing.test.cjs', 'tests/empty.test.cjs']);
  assert.deepEqual(orderTests(r, 'src/q.cjs', ['tests/empty.test.cjs', 'tests/missing.test.cjs']), ['tests/empty.test.cjs', 'tests/missing.test.cjs']);
  assert.deepEqual(orderTests(r, 'src/q.cjs', ['tests/o.test.cjs', 'tests/missing.test.cjs']), ['tests/missing.test.cjs', 'tests/o.test.cjs']);
});

test('orderTests: x-metrics.test.cjs per x.cjs ha rango 1; uno stem vuoto non da rango 0', () => {
  const r = sizedRoot({ 'tests/x-metrics.test.cjs': 10, 'tests/other.test.cjs': 1, 'tests/a.test.cjs': 1, 'tests/.test.cjs': 9 });
  assert.deepEqual(orderTests(r, 'src/x.cjs', ['tests/x-metrics.test.cjs', 'tests/other.test.cjs']), ['tests/other.test.cjs', 'tests/x-metrics.test.cjs']);
  assert.deepEqual(orderTests(r, 'src/.cjs', ['tests/.test.cjs', 'tests/a.test.cjs']), ['tests/a.test.cjs', 'tests/.test.cjs']);
});

test('orderTests (o5): il command in ricevuta e mutation.tests.selected hanno lo stesso ordine', () => {
  const root = tmp();
  putFile(root, 'tests/b.test.cjs', "require('../src/a.cjs');\n");
  putFile(root, 'tests/a.spec.cjs', "require('../src/a.cjs');\n// riempimento per renderlo piu grande\n");
  const r = receiptRun({ rootDir: root, extra: ['--run', '--receipt', 'phase', '--test-command', 'node --test tests/b.test.cjs tests/a.spec.cjs', 'src/a.cjs'] });
  assert.equal(r.status, 0, r.lines.join('\n'));
  const m = r.quality.files.find((f) => f.path === 'src/a.cjs').mutation;
  assert.deepEqual(m.tests.selected, ['tests/a.spec.cjs', 'tests/b.test.cjs']);
  assert.equal(m.command, 'node tools/ub-quality/bail-runner.cjs tests/a.spec.cjs tests/b.test.cjs');
  const a = mutatorCalls(r)[0].args;
  assert.equal(a[a.indexOf('--test-command') + 1], m.command);
});

test('--compare: files o mutation assenti nelle tre ricevute -> motivi esatti, nessuna eccezione', () => {
  const why = (mut) => { const t = trio(); mut(t); return compareReceipts(...t); };
  assert.deepEqual(why((t) => { delete t[0].files; }), [
    'insiemi di file diversi tra A e B', 'insiemi di file diversi tra A e C',
  ]);
  assert.deepEqual(why((t) => { delete t[1].files; }), [
    'insiemi di file diversi tra A e B',
  ]);
  assert.deepEqual(why((t) => { delete t[2].files; }), [
    'insiemi di file diversi tra A e C',
  ]);
  assert.deepEqual(why((t) => { delete t[0].files[0].mutation; }), [
    'src/x.cjs: siti non inferiori a 60 o assenti',
    'A src/x.cjs: attesi workers 1, mode full, comando canonico',
    'src/x.cjs: id degli esiti diversi tra A e B',
  ]);
  assert.deepEqual(why((t) => { delete t[1].files[0].mutation; }), [
    'B src/x.cjs: attesi workers >= 2 e mode full',
    'B src/x.cjs: servono almeno 1 test escluso e 2 selezionati',
    'src/x.cjs: id degli esiti diversi tra A e B',
    'C src/x.cjs: fingerprint diverso da B',
    'C src/x.cjs: esiti diversi da B',
    'C src/x.cjs: executed 1 diverso dai sopravvissuti di B (0)',
    'B src/x.cjs: timeouts undefined, atteso 0',
  ]);
  assert.deepEqual(why((t) => { delete t[2].files[0].mutation; }), [
    'C src/x.cjs: atteso mode incremental',
    'C src/x.cjs: fingerprint diverso da B',
    'C src/x.cjs: esiti diversi da B',
    'C src/x.cjs: executed undefined diverso dai sopravvissuti di B (1)',
    'C src/x.cjs: timeouts undefined, atteso 0',
  ]);
  assert.deepEqual(why((t) => { delete t[0].files[0].mutation.outcomes; delete t[1].files[0].mutation.outcomes; }), [
    'C src/x.cjs: esiti diversi da B',
    'C src/x.cjs: executed 1 diverso dai sopravvissuti di B (0)',
  ]);
});

// ---- riapertura A7: executed dal registro del bail runner (criteri 16-16c) ----
const { startsOf, outcomeLinesOf, executedOf, canonicalPlan } = require(cli);

test('startsOf: conta solo le righe start, anche senza id e con spazi', () => {
  assert.equal(startsOf('start 1-1\nend 1-1\nstart 1-2\nenospc 1-2 x\n\nstart\n  start 9-9  \n'), 4);
  assert.equal(startsOf(''), 0);
  assert.equal(startsOf(undefined), 0);
  assert.equal(startsOf('end 1-1\nend 1-2\n'), 0);
});

const outText = (killed, survived, from = 1) => [
  ...Array.from({ length: killed }, (_, i) => `KILLED src/a.cjs:${from + i} d`),
  ...Array.from({ length: survived }, (_, i) => `SURVIVED src/a.cjs:${from + killed + i} d`),
].join('\n') + '\n';

test('outcomeLinesOf: separa covered e survived, filtra per righe, ignora descrizioni mancanti e rumore', () => {
  const t = 'KILLED src/a.cjs:10 x\nSURVIVED src/a.cjs:11 y\nKILLED src/a.cjs:30 z\nKILLED src/a.cjs:3\nrumore src/a.cjs:10 q\n';
  assert.deepEqual(outcomeLinesOf(t, [10, 11]), { covered: 2, survived: 1 });
  assert.deepEqual(outcomeLinesOf(t, null), { covered: 3, survived: 1 });
  assert.deepEqual(outcomeLinesOf(t), { covered: 3, survived: 1 });
  assert.deepEqual(outcomeLinesOf('', null), { covered: 0, survived: 0 });
});

const FULLP = { mode: 'full', lines: null };
const INCR = { mode: 'incremental', lines: [1, 2] };
const INCN = { mode: 'incremental', lines: null };
const L1011 = { mode: 'lines', lines: [10, 11] };
const TS = 'KILLED src/a.cjs:1 a\nSURVIVED src/a.cjs:2 b\n';
const EXECUTED_CASES = [
  ['c1', bailLog(28), outText(24, 2), FULLP, false, 26],
  ['c2', bailLog(4), outText(24, 2), INCN, false, 2],
  ['c3', '', '', FULLP, false, 0],
  ['c4', '', outText(24, 2), FULLP, false, null],
  ['c5', 'start 1-1\n', '', FULLP, false, null],
  ['c6', bailLog(4), outText(24, 2), FULLP, false, null],
  ['c7', bailLog(2), outText(24, 2), INCN, false, null],
  ['c8', bailLog(30), outText(24, 2), INCN, false, null],
  ['c9a', bailLog(4), outText(24, 2), INCN, false, 2],
  ['c9b', bailLog(3), outText(24, 2), INCN, false, null],
  ['c10a', bailLog(28), outText(24, 2), INCN, false, 26],
  ['c10b', bailLog(29), outText(24, 2), INCN, false, null],
  ['x1', bailLog(4), outText(24, 2), INCR, false, 2],
  ['x2', bailLog(2), TS, INCR, false, null],
  ['x3', bailLog(5), TS, INCR, false, null],
  ['x4', bailLog(3), TS, INCR, false, 1],
  ['x5', bailLog(4), TS, INCR, false, 2],
  ['x6', bailLog(28), outText(24, 2), FULLP, false, 26],
  ['x7', bailLog(29), outText(24, 2), FULLP, false, null],
  ['x8', bailLog(27), outText(24, 2), FULLP, false, null],
  ['c11', bailLog(4), 'KILLED src/a.cjs:10 a\nKILLED src/a.cjs:11 b\nKILLED src/a.cjs:30 c\n', L1011, false, 2],
  ['c12', '', 'KILLED src/a.cjs:10 a\nKILLED src/a.cjs:11 b\nKILLED src/a.cjs:30 c\n', L1011, true, 2],
  ['c13', '', outText(24, 2), FULLP, true, 26],
  ['c14', '', outText(24, 2), INCN, true, null],
  ['c15', bailLog(2), '', FULLP, false, 0],
  ['c16', bailLog(4), 'KILLED src/a.cjs:1 a\nSURVIVED src/a.cjs:2 b\nKILLED src/a.cjs:3\nrumore\n', FULLP, false, 2],
];

test('executedOf: tabella c1-c16 con i due lati dei limiti', () => {
  for (const [name, bail, text, plan, canonical, expected] of EXECUTED_CASES) {
    assert.equal(executedOf({ bail, text, plan, canonical }), expected, name);
  }
});

test('canonicalPlan: solo il canonico incremental cambia', () => {
  assert.deepEqual(canonicalPlan(INCR, true), { mode: 'lines', lines: [1, 2], reuse: null });
  assert.deepEqual(canonicalPlan({ mode: 'incremental', lines: null, reuse: { kind: 'same' } }, true), { mode: 'full', lines: null, reuse: null });
  assert.deepEqual(canonicalPlan(L1011, true), L1011);
  assert.deepEqual(canonicalPlan(FULLP, true), FULLP);
  assert.deepEqual(canonicalPlan(INCR, false), INCR);
});

test('R4 integrazione: con --all-tests la seconda corsa non e incremental; senza resta incremental', () => {
  const hook = (a, rt) => { writeSnapshot(rt); return mqOk; };
  const second = (flags) => {
    const root = gitRoot();
    receiptRun({ rootDir: root, realGit: true, review: REVIEW_LINES, flags, onMutator: hook });
    return receiptRun({ rootDir: root, realGit: true, review: REVIEW_LINES, flags, onMutator: hook, keepSource: true });
  };
  const canon = second(['--all-tests']);
  const call = mutatorCalls(canon)[0];
  assert.ok(call.args.includes('--mutate-all'));
  assert.equal(call.args.includes('--since-last-run'), false);
  const m = canon.quality.files.find((f) => f.path === 'src/a.cjs').mutation;
  assert.equal(m.mode, 'lines');
  assert.equal(m.reuse, undefined);
  const bailRun = second([]);
  assert.ok(mutatorCalls(bailRun)[0].args.includes('--since-last-run'));
  assert.equal(bailRun.quality.files.find((f) => f.path === 'src/a.cjs').mutation.mode, 'incremental');
});

test('R5 integrazione: corsa incrementale con 4 avvii dal registro -> executed 2, nessuna riga non misurabile', () => {
  const root = gitRoot();
  const prime = (a, rt) => { writeSnapshot(rt); return mqOk; };
  receiptRun({ rootDir: root, realGit: true, review: REVIEW_LINES, onMutator: prime });
  const stdout = `${Array(24).fill('KILLED src/a.cjs:2 k').join('\n')}\nSURVIVED src/a.cjs:3 s\nSURVIVED src/a.cjs:3 s\n`;
  const hook = (a, rt, n, opts) => { writeSnapshot(rt); fs.writeFileSync(opts.env.UB_BAIL_LOG, bailLog(4)); return { status: 0, stdout }; };
  const r = receiptRun({ rootDir: root, realGit: true, review: REVIEW_LINES, onMutator: hook, keepSource: true });
  const m = r.quality.files.find((f) => f.path === 'src/a.cjs').mutation;
  assert.equal(m.mode, 'incremental');
  assert.equal(m.executed, 2);
  assert.equal(r.lines.some((l) => l.includes('executed non misurabile')), false, r.lines.join('\n'));
});

test('R5 integrazione: registro vuoto con esiti -> executed null, riga di avviso, exit invariato, check fallisce su executed', () => {
  const root = d2Repo();
  const toolsDir = tmp();
  putFile(toolsDir, 'mutator/src/mutator/engine.py', 'x = 1\n');
  putFile(toolsDir, 'mutator/src/mutator/cli.py', 'y = 2\n');
  const fspawn = (cmd, args, opts) => (cmd === process.execPath ? { status: 0 } : spawnSync(cmd, args, opts));
  qr.review(root, D2_DIR, { spawn: fspawn });
  const made = d2Wrapper(root, toolsDir, 'KILLED src/a.cjs:7 x\n');
  assert.equal(made.status, 0, made.lines.join('\n'));
  const a = JSON.parse(fs.readFileSync(path.join(root, D2_DIR, 'output', 'quality.json'), 'utf8')).files.find((f) => f.path === 'src/a.cjs').mutation;
  assert.equal(a.executed, null);
  assert.ok(made.lines.some((l) => l === `ub-quality: executed non misurabile per src/a.cjs: avvii 0, coperti 1, sopravvissuti 0, mode ${a.mode}`), made.lines.join('\n'));
  putFile(root, D2_HAND, '# handoff\n');
  const res = qr.check(root, D2_DIR, ['tests/a.test.cjs'], { spawn: fspawn, toolsDir });
  assert.equal(res.ok, false);
  assert.ok(res.reasons.includes('src/a.cjs: mutation.executed non intero o negativo'), res.reasons.join('\n'));
});

test('--compare: C con executed null -> exit 1 con il motivo di checkBC', () => {
  const lines = [];
  const t = trio({ c: { executed: null } });
  assert.equal(cmdCompare(['a', 'b', 'c'], (x) => lines.push(x), (p) => t['abc'.indexOf(p)]), 1);
  assert.ok(lines.join('\n').includes('C src/x.cjs: executed null diverso dai sopravvissuti di B (1)'), lines.join('\n'));
});
