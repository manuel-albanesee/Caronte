'use strict';
// Scelta dei test per TypeScript e runner vitest/jest in ub-quality.cjs (casi C01-C11, C18, D6).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const cli = path.join(__dirname, '..', 'tools', 'ub-quality', 'ub-quality.cjs');
const crypto = require('node:crypto');
const { main, selectTests, normalizeLcov, parseTsc } = require(cli);
const rules = require('../.claude/routing/rules.cjs');
const { checkOutput } = require('./helpers/lint-fixture.cjs');

const BASE_COMMIT = 'a'.repeat(40);
const { keptModel } = require('../formal/ts-quality/queries.cjs');

const MADE = [];
function mkdir(prefix) {
  const d = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  MADE.push(d);
  return d;
}
test.after(() => { for (const d of MADE) fs.rmSync(d, { recursive: true, force: true }); });

function put(root, rel, text = '') {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
}

function project(files) {
  const root = mkdir('ub-select-');
  for (const [rel, text] of Object.entries(files)) put(root, rel, text);
  return root;
}

// Test scelti dalla regola in un progetto minimo.
function pick(files, source, tests, opts) {
  return selectTests(project(files), source, tests, opts).selected;
}

const SRC_TS = 'export const clamp = 1;\n';
const reaches = (code, name = 'tests/a.test.cjs') => [{ [name]: code, 'src/clamp.ts': SRC_TS, 'tests/other.test.cjs': 'x\n' }, [name, 'tests/other.test.cjs']];

function picked(code, name, opts) {
  const [files, tests] = reaches(code, name);
  return pick(files, 'src/clamp.ts', tests, opts);
}

test('C01: test .js e .ts che raggiungono src/clamp.ts sono scelti (D5)', () => {
  const files = {
    'src/clamp.ts': SRC_TS,
    'tests/a.test.js': "require('../src/clamp.ts');\n",
    'tests/b.test.ts': "import { clamp } from '../src/clamp.ts';\n",
    'tests/c.test.mts': "import '../src/clamp.ts';\n",
    'tests/other.test.cjs': 'x\n',
  };
  const tests = ['tests/a.test.js', 'tests/b.test.ts', 'tests/c.test.mts', 'tests/other.test.cjs'];
  assert.deepEqual(pick(files, 'src/clamp.ts', tests), tests.slice(0, 3));
});

test('C02: import ./clamp.js con solo clamp.ts e scelto', () => {
  assert.deepEqual(picked("import { clamp } from './../src/clamp.js';\n", 'tests/a.test.ts'), ['tests/a.test.ts']);
  assert.deepEqual(picked("import '../src/clamp.jsx';\n", 'tests/a.test.ts'), ['tests/a.test.ts']);
});

test('C03: cartella con index.ts, .mjs verso .mts e .cjs verso .cts sono scelti', () => {
  const table = [['src/dir/index.ts', "require('../src/dir');"], ['src/m.mts', "import '../src/m.mjs';"], ['src/c.cts', "require('../src/c.cjs');"]];
  for (const [src, code] of table) {
    const files = { [src]: SRC_TS, 'tests/a.test.cjs': code, 'tests/other.test.cjs': 'x\n' };
    assert.deepEqual(pick(files, src, ['tests/a.test.cjs', 'tests/other.test.cjs']), ['tests/a.test.cjs'], src);
  }
});

test('C04: x.js e x.ts presenti, bersaglio x.ts: scelto', () => {
  const files = { 'src/x.js': 'x\n', 'src/x.ts': SRC_TS, 'tests/a.test.cjs': "require('../src/x.js');", 'tests/other.test.cjs': 'x\n' };
  assert.deepEqual(pick(files, 'src/x.ts', ['tests/a.test.cjs', 'tests/other.test.cjs']), ['tests/a.test.cjs']);
});

function linkOrSkip(t, target, linkPath) {
  if (process.platform === 'win32') { t.skip('link su Windows'); return false; }
  fs.mkdirSync(path.dirname(linkPath), { recursive: true });
  fs.symlinkSync(target, linkPath, 'dir');
  return true;
}

test('C05: alias, #imports, pacchetto mancante tengono il test; builtin e pacchetto reale no', () => {
  const kept = ["import '@/clamp';", "import '#clamp';", "import 'mancante';", "import '@scope/mancante';", "import '@scope';"];
  for (const code of kept) assert.deepEqual(picked(code, 'tests/a.test.cjs'), ['tests/a.test.cjs'], code);
  const ignored = ["require('node:fs');", "require('fs');", "import 'pacchetto';", "import '@scope/x/sotto/file';"];
  for (const code of ignored) {
    const [files, tests] = reaches(code);
    const root = project({ ...files, 'src/clamp.ts': SRC_TS, 'tests/z.test.cjs': "require('../src/clamp.ts');", 'node_modules/pacchetto/index.js': 'x', 'node_modules/@scope/x/index.js': 'x' });
    assert.deepEqual(selectTests(root, 'src/clamp.ts', [...tests, 'tests/z.test.cjs']).selected, ['tests/z.test.cjs'], code);
  }
});

test('C05: pacchetto collegato con link, anche @scope, tiene il test', (t) => {
  const root = project({ 'src/clamp.ts': SRC_TS, 'tests/a.test.cjs': "import 'ws-pkg'; import '@scope/ws';", 'tests/z.test.cjs': "require('../src/clamp.ts');", 'ws/ws-pkg/index.js': 'x', 'ws/ws/index.js': 'x' });
  if (!linkOrSkip(t, path.join(root, 'ws/ws-pkg'), path.join(root, 'node_modules/ws-pkg'))) return;
  fs.mkdirSync(path.join(root, 'node_modules/@scope'), { recursive: true });
  fs.symlinkSync(path.join(root, 'ws/ws'), path.join(root, 'node_modules/@scope/ws'), 'dir');
  assert.deepEqual(selectTests(root, 'src/clamp.ts', ['tests/a.test.cjs', 'tests/z.test.cjs']).selected, ['tests/a.test.cjs', 'tests/z.test.cjs']);
  put(root, 'tests/b.test.cjs', "import '@scope/ws';");
  assert.deepEqual(selectTests(root, 'src/clamp.ts', ['tests/b.test.cjs', 'tests/z.test.cjs']).selected, ['tests/b.test.cjs', 'tests/z.test.cjs']);
});

test('C06: import type, mock, glob e file non seguito tengono o scelgono il test', () => {
  assert.deepEqual(picked("import type { T } from '../src/clamp.ts';", 'tests/a.test.ts'), ['tests/a.test.ts']);
  const keep = ["vi.mock('x');", "jest.mock('x');", "vi.doMock('x');", "jest.doMock('x');", "mock.module('x', {});", "const m = import.meta.glob('./*.ts');",
    "const a = jest.requireActual('x');", "vi.importActual('x');", "require('child_process');", "require('worker_threads');"];
  for (const code of keep) assert.deepEqual(picked(code, 'tests/a.test.cjs'), ['tests/a.test.cjs'], code);
  const files = { 'src/clamp.ts': SRC_TS, 'tests/a.test.cjs': "require('./v.vue');", 'tests/v.vue': 'x', 'tests/other.test.cjs': 'x\n' };
  assert.deepEqual(pick(files, 'src/clamp.ts', ['tests/a.test.cjs', 'tests/other.test.cjs']), ['tests/a.test.cjs']);
});

test('C06: vitest.workspace tiene tutti i test per la sola presenza, con vitest e con jest', () => {
  const [files, tests] = reaches("require('../src/clamp.ts');", 'tests/a.test.cjs');
  for (const runner of ['vitest', 'jest']) {
    const root = project({ ...files, 'vitest.workspace.ts': 'export default [];' });
    assert.deepEqual(selectTests(root, 'src/clamp.ts', tests, { runner }), { selected: tests, excluded: [] }, runner);
  }
});

test('C06: un test con estensione non seguita e non foglia si tiene', () => {
  const files = { 'src/clamp.ts': SRC_TS, 'tests/a.test.vue': 'x', 'tests/z.test.cjs': "require('../src/clamp.ts');", 'tests/other.test.cjs': 'x\n' };
  assert.deepEqual(pick(files, 'src/clamp.ts', ['tests/a.test.vue', 'tests/z.test.cjs', 'tests/other.test.cjs']), ['tests/a.test.vue', 'tests/z.test.cjs']);
});

const CONFIGS = {
  'vitest.config.ts': "export default { resolve: { alias: { '@': 'src' } } };",
  'vite.config.js': "export default { test: { setupFiles: ['./setup.ts'] } };",
  'jest.config.cjs': "module.exports = { moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' } };",
  'jest.config.js': "module.exports = { globalSetup: './g.js' };",
  'vitest.workspace.ts': "export default ['a'];",
  'jest.config.mjs': "import base from './base.mjs'; export default base;",
  'package.json': JSON.stringify({ jest: { moduleNameMapper: { a: 'b' } } }),
};

test('C06: config con alias, setupFiles, jest in package.json o import relativo: tutti i test', () => {
  for (const [name, text] of Object.entries(CONFIGS)) {
    for (const runner of ['vitest', 'jest']) {
      const [files, tests] = reaches("require('../src/clamp.ts');", 'tests/a.test.cjs');
      const r = selectTests(project({ ...files, [name]: text }), 'src/clamp.ts', tests, { runner });
      assert.deepEqual(r, { selected: tests, excluded: [] }, `${name} ${runner}`);
    }
  }
  const [files, tests] = reaches("require('../src/clamp.ts');", 'tests/a.test.cjs');
  const plain = project({ ...files, 'vitest.config.ts': 'export default {};', 'package.json': '{"jest":{"verbose":true}}' });
  assert.deepEqual(selectTests(plain, 'src/clamp.ts', tests, { runner: 'vitest' }).selected, ['tests/a.test.cjs']);
  assert.deepEqual(selectTests(project({ ...files, 'jest.config.js': CONFIGS['jest.config.js'] }), 'src/clamp.ts', tests).selected, ['tests/a.test.cjs']);
});

test('C06: flag node --import= --require= -r= --loader= tengono tutti i test', () => {
  const [files, tests] = reaches("require('../src/clamp.ts');");
  const root = project(files);
  for (const flag of ['--import=./h.mjs', '--require=./h.cjs', '-r=./h.cjs', '--loader=./l.mjs', '--experimental-loader=./l.mjs']) {
    assert.deepEqual(selectTests(root, 'src/clamp.ts', tests, { runner: 'node', flags: [flag] }).selected, tests, flag);
  }
  assert.deepEqual(selectTests(root, 'src/clamp.ts', tests, { runner: 'node', flags: ['--test-reporter=tap'] }).selected, ['tests/a.test.cjs']);
});

test('C07: test estraneo escluso; nessuno scelto: tutti', () => {
  const files = { 'src/clamp.ts': SRC_TS, 'tests/a.test.cjs': "require('../src/clamp.ts');", 'tests/e.test.cjs': "require('./h.cjs');require('./d.json');require('./s.css');", 'tests/h.cjs': "require('node:path');", 'tests/d.json': '{}', 'tests/s.css': 'a{}' };
  const root = project(files);
  assert.deepEqual(selectTests(root, 'src/clamp.ts', ['tests/a.test.cjs', 'tests/e.test.cjs']), { selected: ['tests/a.test.cjs'], excluded: ['tests/e.test.cjs'] });
  assert.deepEqual(selectTests(root, 'src/clamp.ts', ['tests/e.test.cjs']), { selected: ['tests/e.test.cjs'], excluded: [] });
});

test('D6: require non letterale o con piu argomenti e opaco; require con spazio e seguito', () => {
  const opaque = ["require('./' + nome);", "require('./a', x);", 'require(nome);', "require('./a' + x);"];
  for (const code of opaque) assert.deepEqual(picked(code, 'tests/a.test.cjs'), ['tests/a.test.cjs'], code);
  assert.deepEqual(picked("require ('../src/clamp.ts');", 'tests/a.test.cjs'), ['tests/a.test.cjs']);
  assert.deepEqual(picked("require ( './h.cjs' );", 'tests/a.test.cjs'), ['tests/a.test.cjs']);
});

// ---- C05b: confronto con il modello formale ----

function parseSmt(text) {
  const tokens = text.match(/\(|\)|[^\s()]+/g);
  let i = 0;
  const read = () => {
    const t = tokens[i++];
    if (t !== '(') return /^-?\d+$/.test(t) ? Number(t) : t;
    const list = [];
    while (tokens[i] !== ')') list.push(read());
    i++;
    return list;
  };
  return read();
}

const OPS = { and: (v) => v.every(Boolean), or: (v) => v.some(Boolean), not: (v) => !v[0], '=': (v) => v[0] === v[1] };
function evaluate(node, env) {
  if (Array.isArray(node)) return OPS[node[0]](node.slice(1).map((x) => evaluate(x, env)));
  if (typeof node === 'number') return node;
  if (node === 'true' || node === 'false') return node === 'true';
  return env[node];
}

const EXT = ['.js', '.cjs', '.mjs', '.jsx', '.ts', '.tsx', '.mts', '.cts', '.vue', '.json', '.css', '.node'];
const KINDS = ['REL_EXACT', 'REL_JS_TO_TS', 'REL_NOEXT', 'REL_INDEX', 'BARE_BUILTIN', 'BARE_INSTALLED', 'BARE_OTHER', 'DYNAMIC'];

// Come il progetto minimo scrive lo specificatore e dove mette il sorgente, per tipo.
const LAYOUT = {
  REL_EXACT: (s, t) => ({ src: `src/x${t}`, spec: `./x${s}` }),
  REL_JS_TO_TS: (s, t) => ({ src: `src/x${t}`, spec: `./x${s}` }),
  REL_NOEXT: (s, t) => ({ src: `src/x${t}`, spec: './x' }),
  REL_INDEX: (s, t) => ({ src: `src/x/index${t}`, spec: './x' }),
  BARE_BUILTIN: (s, t) => ({ src: `src/x${t}`, spec: 'node:fs' }),
  BARE_INSTALLED: (s, t) => ({ src: `src/x${t}`, spec: 'reale' }),
  BARE_OTHER: (s, t) => ({ src: `src/x${t}`, spec: 'assente' }),
  DYNAMIC: (s, t) => ({ src: `src/x${t}`, code: "require('./x' + nome);" }),
};

// Una foglia (.json, .css, .node) non e mai un sorgente: il bersaglio e src/altro.ts e la foglia resta importata.
function caseProject(base, n, kind, s, t) {
  const root = path.join(base, `c${n}`);
  const lay = LAYOUT[kind](s, t);
  const leaf = rules.LEAVES.includes(t);
  const src = leaf ? 'src/altro.ts' : lay.src;
  put(root, lay.src, 'x');
  if (leaf) put(root, src, 'x');
  put(root, 'node_modules/reale/index.js', 'x');
  put(root, 'src/t.test.cjs', lay.code || `require(${JSON.stringify(lay.spec)});`);
  put(root, 'src/dummy.test.cjs', `require(${JSON.stringify(path.join(root, src))});`);
  return { root, src };
}

// REL_JS_TO_TS con foglia scritta uguale al bersaglio (./x.json -> x.json) in realta e un import esatto (REL_EXACT): il modello lo tiene per via di MAP vuota.
const isExactLeaf = (kind, s, t) => kind === 'REL_JS_TO_TS' && s === t && rules.LEAVES.includes(t);

function pairsOf(kind) {
  const relative = kind.startsWith('REL_');
  return EXT.flatMap((s) => EXT.map((t) => [s, t])).filter(([s, t]) => !isExactLeaf(kind, s, t) && (relative || (s === EXT[0] && t !== undefined)));
}

test('C05b: selectTests coincide con keptModel per ogni tipo e coppia di estensioni', () => {
  const ast = parseSmt(keptModel(rules));
  const base = mkdir('ub-c05b-');
  const diffs = [];
  let n = 0;
  const t0 = Date.now();
  for (const kind of KINDS) {
    for (const [s, t] of pairsOf(kind)) {
      const { root, src } = caseProject(base, n++, kind, s, t);
      const kept = selectTests(root, src, ['src/t.test.cjs', 'src/dummy.test.cjs']).selected.includes('src/t.test.cjs');
      const env = { kind: KINDS.indexOf(kind), spec: EXT.indexOf(s), target: EXT.indexOf(t), dup: false, remap: false };
      if (kept !== evaluate(ast, env)) diffs.push(`${kind} ${s} ${t}: reale ${kept}, modello ${!kept}`);
    }
  }
  assert.deepEqual(diffs, []);
  // Completezza: devono essere stati provati tutti i casi previsti.
  // Il tempo non e un criterio: su Windows la creazione dei file puo superare 5 secondi.
  const total = KINDS.reduce((s, k) => s + pairsOf(k).length, 0);
  assert.equal(n, total, `casi provati ${n} su ${total}`);
  assert.ok(n > 100, `casi provati insufficienti: ${n}`);
  assert.ok(Date.now() - t0 < 60000, `possibile blocco: ${Date.now() - t0} ms`);
});

// ---- C19: controllo dei tipi con tsc prima della copertura ----

const TSC_FILE = 'node_modules/typescript/bin/tsc';
// tsc scrive sempre / anche su Windows, quindi normalizziamo la root.
const tsAbs = (root, rel) => `${root.replace(/\\/g, '/')}/${rel}`;

// Dryer finto: una coppia canarino-copia per ogni file analizzato (come in quality-receipt.test.cjs).
function fakeDryer(args) {
  const tmpRoot = args[args.indexOf('--root') + 1];
  const names = args.slice(args.indexOf('--format') + 2).filter((n) => n !== '__caronte_canary__.ts');
  const cands = [];
  for (const f of names) {
    const at = fs.readFileSync(path.join(tmpRoot, f), 'utf8').split('\n').findIndex((l) => l.includes('function __caronteDryCanary__')) + 1;
    if (at > 0) cands.push(`{:score 1.0 :language "ts" :left-nodes 30 :right-nodes 30 :left {:file "${f}" :start-line ${at} :end-line ${at + 8}} :right {:file "__caronte_canary__.ts" :start-line 1 :end-line 9}}`);
  }
  fs.mkdirSync(path.join(tmpRoot, '.metrics'), { recursive: true });
  fs.writeFileSync(path.join(tmpRoot, '.metrics', 'dry.edn'), `{:candidates [${cands.join(' ')}]}\n`);
}

// Progetto con sorgente e test .ts; il tsc finto risponde con `tsc(root)`; ritorna chiamate, righe di uscita e ricevuta.
function tscRun({ tsc, withTsc = true, tsconfig = true, files = ['src/a.ts', 'tests/a.test.ts'], testCommand = 'node --test tests/a.test.ts', extraFiles = {}, nodeVersion = '24.0.0' } = {}) {
  const root = project({ 'src/a.ts': 'export const a = 1;\n', 'tests/a.test.ts': 'x\n', 'src/b.js': 'x\n', 'tests/b.test.cjs': 'x\n', 'run.json': JSON.stringify({ stages: [{ id: '02', contract: 'phase/CONTEXT.md', inputs: [], outputs: [] }] }) });
  if (withTsc) put(root, TSC_FILE, '');
  for (const [rel, text] of Object.entries(extraFiles)) put(root, rel, text);
  if (tsconfig) put(root, 'tsconfig.json', '{}');
  const toolsDir = mkdir('ub-tools-');
  for (const t of ['crapper', 'dryer', 'mutator']) fs.mkdirSync(path.join(toolsDir, t));
  const calls = [];
  const lines = [];
  put(root, 'phase/output/review.json', JSON.stringify({ baseCommit: BASE_COMMIT }));
  const spawn = (cmd, args, opts) => {
    if (args && String(args[0]).endsWith('lint.cjs')) return { status: 0, stdout: `${checkOutput(root, args[args.indexOf('--base') + 1], args.slice(args.indexOf('--json') + 1))}\n` };
    calls.push({ cmd, args, opts });
    if (args && args[0] === TSC_FILE) return tsc ? tsc(root) : { status: 0, stdout: '' };
    if (cmd === process.execPath) {
      put(root, 'coverage/lcov.info', `SF:${root}/src/a.ts\nend_of_record\n`);
      return { status: 0 };
    }
    if (path.basename(cmd) === 'crapper') put(root, '.metrics/crap.edn', '{:entries []}');
    if (path.basename(cmd) === 'dryer') fakeDryer(args);
    return { status: 0, stdout: 'ok\n' };
  };
  const argv = ['--run', '--receipt', 'phase', '--test-command', testCommand, ...files];
  const status = main(argv, { UB_TOOLS_DIR: toolsDir }, (s) => lines.push(s), { spawn, platform: 'linux', exists: () => true, root, nodeVersion });
  const qpath = path.join(root, 'phase', 'output', 'quality.json');
  const quality = fs.existsSync(qpath) ? JSON.parse(fs.readFileSync(qpath, 'utf8')) : null;
  const tscCalls = calls.filter((c) => c.args && c.args[0] === TSC_FILE);
  return { status, lines, calls, tscCalls, quality, root };
}

const errLine = (rel, code = 'TS2322') => `${rel}(3,7): error ${code}: Type 'string' is not assignable to type 'number'.\n  continua qui\n`;
const hasLine = (r, re) => r.lines.some((l) => re.test(l));

test('C19: errore di tipo nel sorgente del piano blocca con exit 1 e log', () => {
  const r = tscRun({ tsc: (root) => ({ status: 2, stdout: `${errLine('src/a.ts')}${tsAbs(root, 'src/a.ts')}\n${tsAbs(root, 'tests/a.test.ts')}\n` }) });
  assert.equal(r.status, 1);
  assert.ok(hasLine(r, /^errori di tipo nei file del piano: 1, vedi phase\/output\/logs\/tsc\.log$/));
  assert.equal(r.quality, null);
  assert.match(fs.readFileSync(path.join(r.root, 'phase/output/logs/tsc.log'), 'utf8'), /TS2322/);
});

test('C19: errore di tipo nel test .ts del piano blocca', () => {
  const r = tscRun({ tsc: (root) => ({ status: 2, stdout: `${errLine('tests/a.test.ts')}${tsAbs(root, 'src/a.ts')}\n${tsAbs(root, 'tests/a.test.ts')}\n` }) });
  assert.equal(r.status, 1);
  assert.ok(hasLine(r, /^errori di tipo nei file del piano: 1,/));
});

test('C19: errore solo in altro file non blocca e il conteggio va in ricevuta', () => {
  const r = tscRun({ tsc: (root) => ({ status: 2, stdout: `${errLine('src/altro.ts')}${tsAbs(root, 'src/a.ts')}\n${tsAbs(root, 'tests/a.test.ts')}\n` }) });
  assert.equal(r.status, 0);
  assert.ok(hasLine(r, /^errori di tipo in altri file: 1, vedi phase\/output\/logs\/tsc\.log$/));
  const t = r.quality.typecheck;
  assert.equal(t.command, 'node node_modules/typescript/bin/tsc --noEmit --pretty false --listFiles -p tsconfig.json');
  assert.deepEqual([t.exit, t.errors, t.log], [2, { plan: 0, other: 1 }, 'phase/output/logs/tsc.log']);
  assert.equal(t.logSha256, crypto.createHash('sha256').update(fs.readFileSync(path.join(r.root, t.log))).digest('hex'));
});

test('C19: senza errori la ricevuta ha typecheck e tsc e lanciato come richiesto', () => {
  const r = tscRun({ tsc: (root) => ({ status: 0, stdout: `${tsAbs(root, 'src/a.ts')}\n${tsAbs(root, 'tests/a.test.ts')}\n`, stderr: '' }) });
  assert.equal(r.status, 0);
  assert.deepEqual(r.quality.typecheck.errors, { plan: 0, other: 0 });
  const c = r.tscCalls[0];
  assert.equal(c.cmd, process.execPath);
  assert.deepEqual(c.args, [TSC_FILE, '--noEmit', '--pretty', 'false', '--listFiles', '-p', 'tsconfig.json']);
  assert.deepEqual([c.opts.cwd, c.opts.encoding, c.opts.maxBuffer, c.opts.shell], [r.root, 'utf8', 1 << 28, undefined]);
});

test('C19: errore di configurazione senza file blocca anche se manca listFiles', () => {
  const r = tscRun({ tsc: () => ({ status: 1, stdout: "error TS5023: Unknown compiler option 'x'.\n" }) });
  assert.equal(r.status, 1);
  assert.ok(hasLine(r, /^controllo dei tipi non riuscito: vedi phase\/output\/logs\/tsc\.log$/));
});

test('C19: exit 1 senza righe di errore o spawn fallito blocca', () => {
  for (const res of [{ status: 1, stdout: 'boh\n', stderr: 'crash\n' }, { status: null, error: new Error('x') }]) {
    const r = tscRun({ tsc: () => res });
    assert.equal(r.status, 1);
    assert.ok(hasLine(r, /^controllo dei tipi non riuscito: vedi /));
  }
});

test('C19: file del piano fuori da tsconfig blocca', () => {
  const r = tscRun({ tsc: (root) => ({ status: 0, stdout: `${tsAbs(root, 'tests/a.test.ts')}\n` }) });
  assert.equal(r.status, 1);
  assert.ok(hasLine(r, /^controllo dei tipi non riuscito: src\/a\.ts fuori da tsconfig\.json$/));
});

test('C19: tsc assente esce 2 senza lanciare nulla', () => {
  const r = tscRun({ withTsc: false });
  assert.equal(r.status, 2);
  assert.ok(hasLine(r, /^controllo dei tipi impossibile: manca node_modules\/typescript\/bin\/tsc nel progetto \(Caronte non installa dipendenze\)$/));
  assert.equal(r.calls.length, 0);
});

test('C19: tsconfig assente prosegue e lo dice, con typecheck skipped', () => {
  const r = tscRun({ tsconfig: false, withTsc: false });
  assert.equal(r.status, 0);
  assert.ok(hasLine(r, /^tipi non controllati: tsconfig\.json assente$/));
  assert.deepEqual(r.quality.typecheck, { skipped: 'tsconfig.json assente' });
  assert.equal(r.tscCalls.length, 0);
});

test('C19: soli file JavaScript con tsconfig presente non hanno typecheck e tsc non parte', () => {
  const r = tscRun({ files: ['src/b.js', 'tests/b.test.cjs'], testCommand: 'node --test tests/b.test.cjs' });
  assert.equal(r.status, 0);
  assert.equal(r.tscCalls.length, 0);
  assert.equal('typecheck' in r.quality, false);
});

test('C19: parseTsc con percorsi stile Windows e maiuscole diverse', () => {
  const text = [
    "src/A.ts(3,7): error TS2322: Type 'x' is not assignable.",
    '    riga di continuazione',
    'error TS5023: Unknown compiler option.',
    'C:/Proj/src/A.ts',
    'c:/proj/tests/a.test.ts',
    '/usr/lib/lib.d.ts',
  ].join('\r\n');
  assert.deepEqual(parseTsc('C:\\Proj', text), {
    errors: [{ file: 'src/A.ts', line: 3, code: 'TS2322' }, { file: null, line: null, code: 'TS5023' }],
    listed: ['src/A.ts', 'tests/a.test.ts', '/usr/lib/lib.d.ts'],
  });
  assert.deepEqual(parseTsc('/r', '/r/src/a.ts\n/R/src/b.ts\n').listed, ['src/a.ts', '/R/src/b.ts']);
});

function callKind(c) {
  if (c.args && c.args[0] === TSC_FILE) return 'tsc';
  return c.cmd === process.execPath ? 'cov' : 'altro';
}

test('C19: tsc parte prima della copertura', () => {
  const r = tscRun({ tsc: (root) => ({ status: 0, stdout: `${tsAbs(root, 'src/a.ts')}\n${tsAbs(root, 'tests/a.test.ts')}\n` }) });
  const order = r.calls.map(callKind);
  assert.equal(order[0], 'tsc');
  assert.equal(order[1], 'cov');
});

// ---- C09-C11, C18 e lcov: ricevuta con vitest/jest, prerequisiti, versioni di Node ----

const runnersMod = require('../.claude/routing/runners.cjs');
const VITEST_FILES = { 'node_modules/vitest/vitest.mjs': '', 'node_modules/@vitest/coverage-v8/package.json': '{}' };
const JEST_FILES = { 'node_modules/jest/bin/jest.js': '' };
const VITEST_CMD = 'node node_modules/vitest/vitest.mjs run tests/a.test.ts';
const JEST_CMD = 'node node_modules/jest/bin/jest.js --runInBand --runTestsByPath tests/a.test.ts';
const coverageCall = (r) => r.calls.find((c) => c.cmd === process.execPath && c.args[0] !== TSC_FILE);
const mutatorCalls = (r) => r.calls.filter((c) => path.basename(c.cmd) === 'mutator');
const BIN_MSG = (name, bin) => `${name} non trovato: manca ${bin} nel progetto; installalo come dipendenza di sviluppo (Caronte non installa dipendenze)`;

for (const [name, extraFiles, testCommand] of [['vitest', VITEST_FILES, VITEST_CMD], ['jest', JEST_FILES, JEST_CMD]]) {
  test(`C09: ricevuta con ${name}`, () => {
    const r = tscRun({ tsconfig: false, extraFiles, testCommand });
    assert.equal(r.status, 0);
    assert.equal(r.quality.testCommand, testCommand);
    assert.deepEqual(coverageCall(r).args, runnersMod.coverageArgs(name, ['tests/a.test.ts'], ['src/a.ts'], r.root, '24.0.0'));
    const prefix = `node tools/ub-quality/bail-runner.cjs --runner=${name} `;
    const muts = mutatorCalls(r);
    assert.ok(muts.length >= 1);
    assert.ok(muts.some((c) => c.args[c.args.indexOf('--test-command') + 1].startsWith(prefix)));
    assert.match(fs.readFileSync(path.join(r.root, 'phase/output/logs/lcov.info'), 'utf8'), /SF:src\/a\.ts/);
  });
}

test('C10: vitest assente', () => {
  const r = tscRun({ tsconfig: false, testCommand: VITEST_CMD });
  assert.equal(r.status, 2);
  assert.ok(r.lines.includes(BIN_MSG('vitest', 'node_modules/vitest/vitest.mjs')));
  assert.deepEqual(r.calls, []);
});

test('C10: plugin di copertura vitest assente', () => {
  const r = tscRun({ tsconfig: false, testCommand: VITEST_CMD, extraFiles: { 'node_modules/vitest/vitest.mjs': '' } });
  assert.equal(r.status, 2);
  assert.ok(r.lines.includes('copertura vitest non disponibile: serve @vitest/coverage-v8 o @vitest/coverage-istanbul nel progetto (Caronte non installa dipendenze)'));
  assert.deepEqual(r.calls, []);
});

test('C10: jest assente', () => {
  const r = tscRun({ tsconfig: false, testCommand: JEST_CMD });
  assert.equal(r.status, 2);
  assert.ok(r.lines.includes(BIN_MSG('jest', 'node_modules/jest/bin/jest.js')));
  assert.deepEqual(r.calls, []);
});

test('C11: comando di test non riconosciuto mostra l\'uso', () => {
  const r = tscRun({ tsconfig: false, files: ['src/a.ts'], testCommand: 'npx vitest run tests/a.test.ts' });
  assert.equal(r.status, 2);
  assert.equal(r.lines[0], '--receipt richiede --test-command "node --test <file...>"');
  assert.ok(r.lines[1].startsWith('oppure: '));
  assert.deepEqual(r.calls, []);
});

test('C18: Node 22.10.0 usa --experimental-strip-types', () => {
  const r = tscRun({ tsconfig: false, nodeVersion: '22.10.0' });
  assert.equal(r.status, 0);
  assert.equal(coverageCall(r).args[0], '--experimental-strip-types');
});

test('C18: Node 22.24.0 esegue TypeScript senza opzioni', () => {
  const r = tscRun({ tsconfig: false, nodeVersion: '22.24.0' });
  assert.equal(r.status, 0);
  assert.equal(coverageCall(r).args[0], '--test');
});

test('C18: Node 20.0.0 non esegue TypeScript', () => {
  const r = tscRun({ tsconfig: false, nodeVersion: '20.0.0' });
  assert.equal(r.status, 2);
  assert.ok(r.lines.includes('Node 20.0.0 non esegue TypeScript: serve Node >= 22.6'));
});

test('C18: node --test non esegue .tsx', () => {
  const r = tscRun({ tsconfig: false, files: ['src/a.ts', 'tests/a.test.tsx'], testCommand: 'node --test tests/a.test.tsx' });
  assert.equal(r.status, 2);
  assert.ok(r.lines.includes('node --test non esegue .tsx: usa vitest o jest'));
});

test('lcov: normalizeLcov rende i percorsi SF relativi alla root', () => {
  const root = '/tmp/proj';
  const n = (sf) => normalizeLcov(root, `SF:${sf}\n`);
  assert.equal(n('/tmp/proj/src/a.ts'), 'SF:src/a.ts\n');
  assert.equal(n('/tmp/proj\\src\\a.ts'), 'SF:src/a.ts\n');
  assert.equal(n('./src/a.ts'), 'SF:src/a.ts\n');
  assert.equal(n('src/a.ts'), 'SF:src/a.ts\n');
  const same = 'SF:src/a.ts\nDA:1,1\nend_of_record\n';
  assert.equal(normalizeLcov(root, same), same);
  assert.equal(n('/altro/src/a.ts'), 'SF:/altro/src/a.ts\n');
  const da = 'SF:src/a.ts\nDA:/tmp/proj/src/a.ts,1\nend_of_record\n';
  assert.equal(normalizeLcov(root, da), da);
  assert.equal(normalizeLcov(root, 'SF:/tmp/proj/src/a.ts\r\nDA:1,1\r\nend_of_record\r\n'), 'SF:src/a.ts\r\nDA:1,1\r\nend_of_record\r\n');
  assert.equal(normalizeLcov('C:\\p', 'SF:c:\\P\\src\\a.ts\n'), 'SF:src/a.ts\n');
});

// ---- M: mutanti uccisi nelle funzioni nuove ----

test('M: un test inesistente sul disco resta selezionato', () => {
  const root = project({ 'src/clamp.ts': SRC_TS, 'tests/z.test.cjs': "require('../src/clamp.ts');" });
  assert.deepEqual(selectTests(root, 'src/clamp.ts', ['tests/z.test.cjs', 'tests/manca.test.cjs']).selected, ['tests/z.test.cjs', 'tests/manca.test.cjs']);
});

test('M: vitest senza package.json e senza config resta selettivo', () => {
  const [files, tests] = reaches("require('../src/clamp.ts');");
  assert.deepEqual(selectTests(project(files), 'src/clamp.ts', tests, { runner: 'vitest' }).selected, ['tests/a.test.cjs']);
});

test('M: package.json non valido tiene tutti i test solo con jest e parole di rimappatura', () => {
  const [files, tests] = reaches("require('../src/clamp.ts');");
  const run = (text) => selectTests(project({ ...files, 'package.json': text }), 'src/clamp.ts', tests, { runner: 'jest' }).selected;
  assert.deepEqual(run('{ "jest": { "moduleNameMapper": '), tests);
  assert.deepEqual(run('{ rotto "moduleNameMapper": '), ['tests/a.test.cjs']);
  assert.deepEqual(run('{ "jest": { "verbose": '), ['tests/a.test.cjs']);
});

test('M: tsc.log contiene stdout e stderr, solo stdout, o resta vuoto', () => {
  const logOf = (res) => {
    const r = tscRun({ tsc: (root) => ({ status: 0, ...res(root) }) });
    return fs.readFileSync(path.join(r.root, 'phase/output/logs/tsc.log'), 'utf8');
  };
  const list = (root) => `${tsAbs(root, 'src/a.ts')}\n${tsAbs(root, 'tests/a.test.ts')}\n`;
  assert.match(logOf((root) => ({ stdout: list(root), stderr: 'AVVISO\n' })), /src\/a\.ts\n[^]*tests\/a\.test\.ts\nAVVISO\n$/);
  assert.match(logOf((root) => ({ stdout: list(root) })), /tests\/a\.test\.ts\n$/);
  assert.doesNotMatch(logOf((root) => ({ stdout: list(root) })), /undefined/);
  assert.equal(logOf(() => ({})), '');
  assert.equal(logOf(() => ({ stderr: 'solo errore\n' })), 'solo errore\n');
});

test('M: --receipt con --import tiene entrambi i test, senza solo quello che raggiunge il sorgente', () => {
  const extraFiles = { 'tests/a.test.ts': "import { a } from '../src/a.ts';\n", 'tests/b.test.cjs': "require('./h.cjs');\n", 'tests/h.cjs': "require('node:path');\n", 'h.mjs': '' };
  const tsc = (root) => ({ status: 0, stdout: `${tsAbs(root, 'src/a.ts')}\n${tsAbs(root, 'tests/a.test.ts')}\n` });
  const cmdOf = (testCommand) => {
    const r = tscRun({ tsc, tsconfig: false, files: ['src/a.ts'], testCommand, extraFiles });
    assert.equal(r.status, 0);
    return mutatorCalls(r).map((c) => c.args[c.args.indexOf('--test-command') + 1]).join('\n');
  };
  const withFlag = cmdOf('node --test --import=./h.mjs tests/a.test.ts tests/b.test.cjs');
  assert.match(withFlag, /tests\/a\.test\.ts/);
  assert.match(withFlag, /tests\/b\.test\.cjs/);
  const plain = cmdOf('node --test tests/a.test.ts tests/b.test.cjs');
  assert.match(plain, /tests\/a\.test\.ts/);
  assert.doesNotMatch(plain, /tests\/b\.test\.cjs/);
});
