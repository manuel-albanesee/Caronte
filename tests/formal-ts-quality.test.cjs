'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { spawnSync } = require('node:child_process');
const { main, loadData } = require('../formal/gate.cjs');
const rules = require('../.claude/routing/rules.cjs');
const { keptModel, queries } = require('../formal/ts-quality/queries.cjs');

const ROOT = path.join(__dirname, '..');
const SUITE = 'formal/suites/ts-quality.json';
const sha = (t) => crypto.createHash('sha256').update(t, 'utf8').digest('hex');

test('senza suite 29 casi e 184 query, con suite 6 casi e 8 query; sha uguali ai testi', () => {
  const def = loadData(ROOT);
  assert.equal(def.cases.length, 29);
  assert.equal(new Set(def.cases.map(c => c.id)).size, 29);
  const schedule = def.cases.filter(c => ['SCHEDULE', 'SCHEDULE_MUTANT'].includes(c.id));
  assert.deepEqual(schedule.map(c => [c.id, c.tipo, c.exit]), [['SCHEDULE', 'regge', 0], ['SCHEDULE_MUTANT', 'mutante', 12]]);
  assert.equal(def.cases.filter(c => !['SCHEDULE', 'SCHEDULE_MUTANT'].includes(c.id)).length, 27);
  assert.equal(def.queries.length, 184);
  assert.equal(def.tlaDir, 'formal/tla');
  const s = loadData(ROOT, SUITE);
  assert.equal(s.cases.length, 6);
  assert.equal(s.queries.length, 8);
  assert.deepEqual(Object.keys(s.props.properties), ['T01', 'T02']);
  assert.equal(s.tlaDir, 'formal/ts-quality/tla');
  assert.equal(s.expected.length, 8);
  s.queries.forEach((q, i) => {
    assert.equal(s.expected[i].id, q.id);
    assert.equal(s.expected[i].sha256, sha(q.text), q.id);
  });
});

// ---- main con dipendenze finte ----

function fakeChild(out, code) {
  const c = new EventEmitter();
  c.stdout = new EventEmitter();
  c.stderr = new EventEmitter();
  c.stdin = new EventEmitter();
  c.kill = () => {};
  c.stdin.end = (input) => setTimeout(() => { c.stdout.emit('data', typeof out === 'function' ? out(input) : out); c.emit('close', code); }, 30);
  return c;
}

// Una riga di esito «pass» per ogni voce {file,test} citata, senza duplicati e senza i titoli che iniziano con omit; «skip» per i titoli che iniziano con skip
function citedLines(props, omit, skip) {
  const seen = new Set();
  const out = [];
  for (const p of Object.values(props.properties)) {
    for (const list of Object.values(p.casi)) {
      for (const e of list) {
        const k = JSON.stringify([e.file, e.test]);
        if (seen.has(k) || (omit && e.test.startsWith(omit))) continue;
        seen.add(k);
        const status = skip && e.test.startsWith(skip) ? 'skip' : 'pass';
        out.push(JSON.stringify({ file: e.file, name: e.test, status }));
      }
    }
  }
  return out;
}

async function runMain(argv, loadSpy, omit, skip) {
  const tlcCwd = [];
  const data = {};
  const spawn = (cmd, args, opts) => {
    if (cmd === 'z3-finto') return fakeChild((inp) => `${data.q.find((x) => x.text === inp).expected}\n`, 0);
    const id = args[args.indexOf('-config') + 1].replace('.cfg', '');
    const c = data.cases.find((x) => x.id === id);
    tlcCwd.push(opts.cwd);
    return fakeChild(c.exit === 0 ? 'Model checking completed. No error has been found.\n1 states generated, 1 distinct states found, 0 states left on queue.' : c.marker, c.exit);
  };
  const wrapped = (...a) => {
    loadSpy.push(a);
    const d = loadData(...a);
    data.cases = d.cases;
    data.q = d.queries;
    data.props = d.props;
    return d;
  };
  const exit = await main(argv, {
    load: wrapped,
    spawn,
    tools: () => ({ java: 'java-finto', jar: 'tla.jar', z3: 'z3-finto' }),
    tests: async () => citedLines(data.props, omit, skip),
    cwd: ROOT, out: () => {}, err: () => {}, write: () => {},
  });
  return { exit, tlcCwd };
}

test('main con --suite passa la suite al caricamento e lancia TLC nella cartella tla della suite', async () => {
  const spy = [];
  const r = await runMain(['--suite', SUITE], spy);
  assert.equal(r.exit, 0);
  assert.deepEqual(spy, [[ROOT, SUITE]]);
  assert.equal(r.tlcCwd.length, 6);
  for (const c of r.tlcCwd) assert.equal(c, path.join(ROOT, 'formal', 'ts-quality', 'tla'));
  const strict = await runMain(['--suite', SUITE, '--strict', '--property', 'T02'], []);
  assert.equal(strict.exit, 0);
  const senzaD6 = await runMain(['--suite', SUITE, '--property', 'T02'], [], 'D6: ');
  assert.equal(senzaD6.exit, 1);
  const saltato = await runMain(['--suite', SUITE, '--property', 'T02'], [], undefined, 'C02: ');
  assert.equal(saltato.exit, 0);
  const saltatoStrict = await runMain(['--suite', SUITE, '--strict', '--property', 'T02'], [], undefined, 'C02: ');
  assert.equal(saltatoStrict.exit, 1);
  const lento = await runMain(['--suite', SUITE, '--timeout-tlc', '0.12'], []);
  assert.equal(lento.exit, 0);
});

test('main senza suite lancia TLC in formal/tla', async () => {
  const spy = [];
  const r = await runMain(['--property', Object.keys(loadData(ROOT).props.properties)[0]], spy);
  assert.equal(spy[0][1], null);
  assert.ok(r.tlcCwd.length > 0);
  for (const c of r.tlcCwd) assert.equal(c, path.join(ROOT, 'formal', 'tla'));
});

// ---- errori della suite ----

const GOOD = JSON.parse(fs.readFileSync(path.join(ROOT, SUITE), 'utf8'));

async function suiteError(files, argv) {
  const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'tsq-')));
  try {
    for (const [f, t] of Object.entries(files)) fs.writeFileSync(path.join(tmp, f), t);
    const err = [];
    const exit = await main(argv, { cwd: tmp, err: (s) => err.push(s), out: () => {}, tools: () => { throw new Error('mai'); } });
    return { exit, err: err.join('\n') };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

test('--suite senza valore: exit 2', async () => {
  const r = await suiteError({}, ['--suite']);
  assert.equal(r.exit, 2);
  assert.match(r.err, /--suite/);
});

test('--suite con file assente, JSON non valido o null: exit 2 e nome del file', async () => {
  let r = await suiteError({}, ['--suite', 's.json']);
  assert.equal(r.exit, 2);
  assert.match(r.err, /s\.json/);
  r = await suiteError({ 's.json': '{no' }, ['--suite', 's.json']);
  assert.equal(r.exit, 2);
  assert.match(r.err, /s\.json/);
  r = await suiteError({ 's.json': 'null' }, ['--suite', 's.json']);
  assert.equal(r.exit, 2);
  assert.match(r.err, /s\.json/);
});

test('--suite con una chiave mancante: exit 2 e nome della chiave', async () => {
  for (const k of ['properties', 'findings', 'cases', 'queries', 'expected', 'tlaDir']) {
    const { [k]: _gone, ...rest } = GOOD;
    const r = await suiteError({ 's.json': JSON.stringify(rest) }, ['--suite', 's.json']);
    assert.equal(r.exit, 2, k);
    assert.ok(r.err.includes(k), `${k}: ${r.err}`);
  }
});

test('--suite o chiavi con percorso assoluto o con `..`: exit 2', async () => {
  for (const bad of [path.join(os.tmpdir(), 's.json'), 'a/../s.json']) {
    const r = await suiteError({}, ['--suite', bad]);
    assert.equal(r.exit, 2, bad);
    assert.ok(r.err.includes(bad), r.err);
  }
  for (const bad of ['/etc/x.json', '../x.json']) {
    const r = await suiteError({ 's.json': JSON.stringify({ ...GOOD, cases: bad }) }, ['--suite', 's.json']);
    assert.equal(r.exit, 2, String(bad));
    assert.ok(r.err.includes('cases'), r.err);
  }
  for (const bad of ['', 7]) {
    const r = await suiteError({ 's.json': JSON.stringify({ ...GOOD, cases: bad }) }, ['--suite', 's.json']);
    assert.equal(r.exit, 2, String(bad));
    assert.ok(r.err.includes('percorso non valido'), r.err);
    assert.ok(r.err.includes('cases'), r.err);
  }
});

// ---- rules.cjs ----

function deepFrozen(v) {
  return !v || typeof v !== 'object' || (Object.isFrozen(v) && Object.values(v).every(deepFrozen));
}

test('rules.cjs congelato in profondita con le tabelle attese', () => {
  assert.ok(deepFrozen(rules));
  assert.deepEqual(rules.FOLLOWED, ['.js', '.cjs', '.mjs', '.jsx', '.ts', '.tsx', '.mts', '.cts']);
  assert.deepEqual(rules.LEAVES, ['.json', '.css', '.node']);
  assert.deepEqual(rules.TS_MAP, { '.js': ['.ts', '.tsx'], '.jsx': ['.tsx'], '.mjs': ['.mts'], '.cjs': ['.cts'] });
  assert.deepEqual(rules.RUNNERS.node.prefix, ['node', '--test']);
  assert.deepEqual(rules.RUNNERS.vitest.prefix, ['node', 'node_modules/vitest/vitest.mjs', 'run']);
  assert.deepEqual(rules.RUNNERS.jest.prefix, ['node', 'node_modules/jest/bin/jest.js', '--runInBand', '--runTestsByPath']);
});

// ---- keptModel valutato in JavaScript ----

// Valutatore minimo di espressioni SMT: and, or, not, =, interi, true/false, simboli
function parse(text) {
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

function evaluate(node, env) {
  if (Array.isArray(node)) {
    const [op, ...a] = node;
    const v = a.map((x) => evaluate(x, env));
    if (op === 'and') return v.every(Boolean);
    if (op === 'or') return v.some(Boolean);
    if (op === 'not') return !v[0];
    if (op === '=') return v[0] === v[1];
    throw new Error(`operatore ${op}`);
  }
  if (typeof node === 'number') return node;
  if (node === 'true') return true;
  if (node === 'false') return false;
  if (!(node in env)) throw new Error(`simbolo ${node}`);
  return env[node];
}

const CODE = ['.js', '.cjs', '.mjs', '.jsx', '.ts', '.tsx', '.mts', '.cts', '.vue'];
const EXT = [...CODE, '.json', '.css', '.node'];
const REL = [0, 1, 2, 3];
const REAL = { '.js': ['.ts', '.tsx'], '.jsx': ['.tsx'], '.mjs': ['.mts'], '.cjs': ['.cts'] };
const range = (n) => [...Array(n).keys()];

function* envs() {
  for (const kind of range(8)) for (const spec of range(EXT.length)) for (const target of range(EXT.length)) {
    for (const dup of [false, true]) for (const remap of [false, true]) yield { kind, spec, target, dup, remap };
  }
}

// C9, a mano
function keptByHand(e) {
  const s = EXT[e.spec];
  const t = EXT[e.target];
  const isRel = REL.includes(e.kind);
  const cand = (e.kind === 0 && e.target === e.spec)
    || (e.kind === 1 && (REAL[s] || []).includes(t))
    || ([2, 3].includes(e.kind) && [...rules.FOLLOWED, '.json'].includes(t));
  return e.remap || e.kind >= 6 || (isRel && !cand) || (isRel && cand && !rules.LEAVES.includes(t));
}

// R scritto a mano: quando il runner carica il sorgente
function loads(e) {
  const s = EXT[e.spec];
  const t = EXT[e.target];
  const code = CODE.includes(t);
  return e.kind >= 6
    || (e.kind === 0 && e.target === e.spec && code)
    || (e.kind === 1 && (REAL[s] || []).includes(t))
    || ([2, 3].includes(e.kind) && code)
    || (e.remap && [0, 1, 2, 3, 5].includes(e.kind) && code);
}

test('keptModel coincide con C9 su tutte le combinazioni', () => {
  const ast = parse(keptModel(rules));
  let n = 0;
  for (const e of envs()) {
    assert.equal(evaluate(ast, e), keptByHand(e), JSON.stringify(e));
    n++;
  }
  assert.equal(n, 8 * 12 * 12 * 4);
});

test('il solo noJsMap resta sicuro e non esclude nulla in piu; con dropUnresolved si', () => {
  const base = parse(keptModel(rules));
  const noMap = parse(keptModel(rules, { noJsMap: true }));
  const drop = parse(keptModel(rules, { noJsMap: true, dropUnresolved: true }));
  let escluso = 0;
  for (const e of envs()) {
    assert.equal(evaluate(noMap, e), evaluate(base, e), JSON.stringify(e));
    if (loads(e)) assert.ok(evaluate(noMap, e), JSON.stringify(e));
    if (e.kind === 1 && (REAL[EXT[e.spec]] || []).includes(EXT[e.target])) {
      assert.ok(evaluate(noMap, e));
      if (!evaluate(drop, e)) escluso++;
    }
  }
  assert.ok(escluso > 0);
});

// ---- z3 vero, una volta ----

function realTools() {
  try { return require('../tools/formal-tools/formal-tools.cjs').resolve(); } catch { return null; }
}
const tools = realTools();

test('le 8 query con z3 vero', { skip: !tools && 'strumenti formal (tools) non disponibili' }, () => {
  const qs = queries();
  assert.equal(qs.length, 8);
  for (const q of qs) {
    const r = spawnSync(tools.z3, ['-smt2', '-in', '-T:30'], { input: q.text, encoding: 'utf8' });
    assert.equal(r.stdout.split('\n')[0].trim(), q.expected, q.id);
  }
});
