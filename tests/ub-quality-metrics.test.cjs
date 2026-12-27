'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const cli = path.join(__dirname, '..', 'tools', 'ub-quality', 'ub-quality.cjs');
const { main } = require(cli);
const { ensureCaronteDir } = require(path.join(__dirname, '..', '.claude', 'routing', 'caronte-home.cjs'));

const { checkOutput } = require('./helpers/lint-fixture.cjs');
const BASE_COMMIT = 'a'.repeat(40);

const MARK = '# Dati locali di Caronte: non versionare.\n*\n';
const posix = { skip: process.platform === 'win32' ? 'tool finti POSIX e git reale' : false };
const EDN = '{:entries []}';

const MADE = [];
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ub-metrics-')); MADE.push(d); return d; };
test.after(() => { for (const d of MADE) fs.rmSync(d, { recursive: true, force: true }); });

function put(root, rel, text) {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
}

function snap(p, base = p, acc = {}) {
  const st = fs.statSync(p);
  if (!st.isDirectory()) acc[path.relative(base, p) || '.'] = fs.readFileSync(p, 'utf8');
  else {
    acc[`${path.relative(base, p)}/`] = null;
    fs.readdirSync(p).forEach((n) => snap(path.join(p, n), base, acc));
  }
  return acc;
}

function toolsDir() {
  const dir = tmp();
  for (const t of ['crapper', 'dryer', 'mutator']) fs.mkdirSync(path.join(dir, t));
  return dir;
}

function fault(name, match, code) {
  return {
    ...fs,
    [name]: (...a) => {
      if (match(a)) throw Object.assign(new Error(code), { code });
      return fs[name](...a);
    },
  };
}

// Esegue --run con tool finti in-process. onTool(tool, root) simula i tool.
function scenario({ root = tmp(), caronte = false, pre, onTool, deps = {}, receipt = false, mutatorStatus = 0 } = {}) {
  if (caronte) put(root, '.caronte/.gitignore', MARK);
  put(root, 'a.cjs', 'x\n');
  if (pre) pre(root);
  const lines = [];
  const spawn = (cmd, args) => {
    if (args && String(args[0]).endsWith('lint.cjs')) return { status: 0, stdout: `${checkOutput(root, args[args.indexOf('--base') + 1], args.slice(args.indexOf('--json') + 1))}\n` };
    if (path.basename(cmd) === 'dryer') {
      if (!args.includes('--root')) return { status: 0, stdout: '' }; // passo senza --root: nessuna scrittura (prima creava a.cjs/ nella cwd)
      // C: dry.edn valido con la coppia canarino-copia per ogni copia ricevuta
      const dir = args[args.indexOf('--root') + 1];
      const cands = args.slice(args.indexOf('--format') + 2).filter((n) => n !== '__caronte_canary__.ts').map((n) => {
        const at = fs.readFileSync(path.join(dir, n), 'utf8').split('\n').findIndex((l) => l.includes('function __caronteDryCanary__')) + 1;
        return `{:score 1.0 :language "ts" :left-nodes 30 :right-nodes 30 :left {:file "${n}" :start-line ${at} :end-line ${at + 8}} :right {:file "__caronte_canary__.ts" :start-line 1 :end-line 9}}`;
      });
      put(dir, '.metrics/dry.edn', `{:candidates [${cands.join(' ')}]}\n`);
      return { status: 0, stdout: '' };
    }
    if (cmd === process.execPath) {
      put(root, 'coverage/lcov.info', `SF:${root}/a.cjs\nend_of_record\n`);
      return { status: 0 };
    }
    const tool = path.basename(cmd);
    if (onTool) onTool(tool, root);
    return { status: tool === 'mutator' ? mutatorStatus : 0, stdout: '' };
  };
  const argv = ['--run', ...(receipt ? ['--receipt', 'phase', '--test-command', 'node --test t.cjs'] : []), 'a.cjs'];
  if (receipt) put(root, 'phase/.keep', '');
  if (receipt) put(root, 'phase/output/review.json', JSON.stringify({ baseCommit: BASE_COMMIT }));
  if (receipt) put(root, 'run.json', JSON.stringify({ stages: [{ id: 'phase', contract: 'phase/CONTEXT.md', inputs: [], outputs: [] }] }));
  const status = main(argv, { UB_TOOLS_DIR: toolsDir() }, (s) => lines.push(s), { spawn, platform: 'linux', exists: () => true, root, ...deps });
  const q = path.join(root, 'phase', 'output', 'quality.json');
  const quality = fs.existsSync(q) ? JSON.parse(fs.readFileSync(q, 'utf8')) : null;
  return { status, lines, root, quality };
}

const writer = (root) => (tool) => {
  if (tool === 'crapper') put(root, '.metrics/crap.edn', EDN);
  if (tool === 'mutator') put(root, '.metrics/mutate/a.edn', 'dati');
};
const writes = (tool, root) => writer(root)(tool);
const exists = (root, rel) => fs.existsSync(path.join(root, rel));
const read = (root, rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const stripTime = ({ createdAt, startedAt, finishedAt, ...rest }) => rest;

test('M1 senza .caronte la root non conserva .metrics e .caronte non nasce', () => {
  const r = scenario({ onTool: writes });
  assert.equal(r.status, 0);
  assert.equal(exists(r.root, '.metrics'), false);
  assert.equal(exists(r.root, '.caronte'), false);
});

test('M1 il codice di uscita e quello dei tool', () => {
  assert.equal(scenario({ onTool: writes, mutatorStatus: 3 }).status, 3);
});

test('M1 con --receipt quality.json contiene i dati dei tool', () => {
  const r = scenario({ onTool: writes, receipt: true });
  assert.equal(r.status, 0, r.lines.join('\n'));
  assert.ok(r.quality);
  assert.equal(exists(r.root, '.metrics'), false);
});

test('M2 con .caronte i dati finiscono in .caronte/.metrics e il resto non cambia', () => {
  const root = tmp();
  put(root, '.caronte/altro.txt', 'tieni');
  const before = snap(path.join(root, '.caronte'));
  const r = scenario({ root, onTool: writes });
  assert.equal(exists(r.root, '.metrics'), false);
  assert.equal(read(root, '.caronte/.metrics/mutate/a.edn'), 'dati');
  assert.equal(read(root, '.caronte/.metrics/crap.edn'), EDN);
  assert.equal(read(root, '.caronte/.metrics/.gitignore'), MARK);
  const after = snap(path.join(root, '.caronte'));
  for (const k of Object.keys(before)) assert.equal(after[k], before[k]);
  assert.deepEqual(Object.keys(after).filter((k) => !k.startsWith('.metrics') && !(k in before)), []);
});

test('M3 e M11 durante i tool il marcatore c e gia e coincide con ensureCaronteDir', () => {
  const seen = [];
  scenario({ onTool: (tool, root) => seen.push(read(root, '.metrics/.gitignore')) });
  assert.deepEqual(seen, [MARK, MARK]);
  const home = tmp();
  ensureCaronteDir(home);
  assert.equal(read(home, '.caronte/.gitignore'), seen[0]);
});

test('M4 i dati si riusano tra due esecuzioni tramite .caronte/.metrics', () => {
  const root = tmp();
  scenario({ root, caronte: true, onTool: writes });
  assert.equal(exists(root, '.metrics'), false);
  assert.equal(read(root, '.caronte/.metrics/mutate/a.edn'), 'dati');
  let seen;
  scenario({ root, onTool: (tool, r) => { if (tool === 'mutator') seen = read(r, '.metrics/mutate/a.edn'); } });
  assert.equal(seen, 'dati');
  assert.equal(exists(root, '.metrics'), false);
});

test('M5 il residuo marcato ha la precedenza e sostituisce la cache', () => {
  const root = tmp();
  put(root, '.metrics/.gitignore', MARK);
  put(root, '.metrics/mutate/x.edn', 'nuovo');
  put(root, '.caronte/.metrics/mutate/old.edn', 'vecchio');
  let seen;
  scenario({ root, caronte: true, onTool: (tool, r) => { if (tool === 'mutator') seen = read(r, '.metrics/mutate/x.edn'); } });
  assert.equal(seen, 'nuovo');
  assert.equal(exists(root, '.metrics'), false);
  assert.equal(read(root, '.caronte/.metrics/mutate/x.edn'), 'nuovo');
  assert.equal(exists(root, '.caronte/.metrics/mutate/old.edn'), false);
});

const userCases = {
  'senza gitignore': (root) => put(root, '.metrics/dato.txt', 'mio'),
  'gitignore diverso': (root) => { put(root, '.metrics/.gitignore', 'altro\n'); put(root, '.metrics/dato.txt', 'mio'); },
  'file': (root) => put(root, '.metrics', 'file mio'),
};

for (const [nome, prep] of Object.entries(userCases)) {
  for (const caronte of [false, true]) {
    test(`M6 cartella dell'utente (${nome}, caronte=${caronte}) resta intatta`, () => {
      const root = tmp();
      if (caronte) put(root, '.caronte/.metrics/mutate/c.edn', 'cache');
      prep(root);
      const before = snap(path.join(root, '.metrics'));
      const cacheBefore = caronte ? snap(path.join(root, '.caronte/.metrics')) : null;
      const r = scenario({ root, caronte: false });
      assert.deepEqual(snap(path.join(root, '.metrics')), before);
      assert.deepEqual(r.lines.filter((l) => l.includes('avviso')), []);
      if (caronte) assert.deepEqual(snap(path.join(root, '.caronte/.metrics')), cacheBefore);
      else assert.equal(exists(root, '.caronte/.metrics'), false);
    });
  }
}

test('M7 un errore del tool si propaga e la root resta pulita', () => {
  for (const caronte of [false, true]) {
    const root = tmp();
    assert.throws(() => scenario({ root, caronte, onTool: (tool, r) => { writes(tool, r); throw new Error('boom'); } }), /boom/);
    assert.equal(exists(root, '.metrics'), false);
    assert.equal(exists(root, '.caronte/.metrics'), caronte);
  }
});

const metricsPath = (a) => String(a[0]).endsWith(`${path.sep}.metrics`) || String(a[1]).endsWith(`${path.sep}.metrics`);

for (const [nome, caronte, name, code] of [
  ['rename EPERM', true, 'renameSync', 'EPERM'],
  ['rename EBUSY', true, 'renameSync', 'EBUSY'],
  ['rm senza .caronte', false, 'rmSync', 'EPERM'],
]) {
  test(`M8 ${nome}: .metrics resta marcata con i dati, esito invariato, un solo avviso`, () => {
    for (const status of [0, 3]) {
      const base = scenario({ caronte, onTool: writes, receipt: true, mutatorStatus: status });
      const root = tmp();
      const f = fault(name, metricsPath, code);
      const r = scenario({ root, caronte, onTool: writes, receipt: true, mutatorStatus: status, deps: { fs: f } });
      assert.equal(r.status, base.status);
      assert.equal(read(root, '.metrics/.gitignore'), MARK);
      assert.equal(read(root, '.metrics/mutate/a.edn'), 'dati');
      const warns = r.lines.filter((l) => l.includes('.metrics') && l.includes(code));
      assert.equal(warns.length, 1);
      assert.equal(r.lines.length, base.lines.length + 1);
      if (base.quality) assert.deepEqual(stripTime(r.quality).files, stripTime(base.quality).files);
      assert.deepEqual(Object.keys(r.quality || {}), Object.keys(base.quality || {}));
      scenario({ root, caronte, onTool: writes });
      assert.equal(exists(root, '.metrics'), false);
    }
  });
}

test('M8 con rm fallito la cartella parziale riceve di nuovo il marcatore', () => {
  const root = tmp();
  const f = { ...fs, rmSync: (p, o) => { fs.rmSync(path.join(p, '.gitignore'), { force: true }); throw Object.assign(new Error('x'), { code: 'EBUSY' }); } };
  const r = scenario({ root, onTool: writes, deps: { fs: f } });
  assert.equal(read(root, '.metrics/.gitignore'), MARK);
  assert.equal(r.lines.filter((l) => l.includes('avviso')).length, 1);
});

test('M10 errori di preparazione: avviso e stesso esito', () => {
  const casi = [
    ['writeFileSync', true, (a) => String(a[0]).endsWith('.gitignore') && a[1] === MARK && String(a[0]).includes('.metrics')],
    ['mkdirSync', false, (a) => String(a[0]).endsWith('.metrics')],
  ];
  for (const [name, caronte, match] of casi) {
    const base = scenario({ caronte, onTool: writes, receipt: true });
    const r = scenario({ caronte, onTool: writes, receipt: true, deps: { fs: fault(name, match, 'EPERM') } });
    assert.equal(r.status, base.status);
    assert.ok(r.lines.some((l) => l.includes('avviso') && l.includes('EPERM')), name);
  }
});

test('M10 ripresa fallita: tool su .metrics vuota e root pulita', () => {
  const root = tmp();
  put(root, '.caronte/.metrics/mutate/old.edn', 'vecchio');
  let seen;
  const f = fault('renameSync', (a) => String(a[0]).includes(`${path.sep}.caronte${path.sep}.metrics`) && String(a[1]).endsWith(`${path.sep}.metrics`) && !String(a[1]).includes('.caronte'), 'EPERM');
  const r = scenario({ root, caronte: true, deps: { fs: f }, onTool: (tool, rt) => { if (tool === 'mutator') seen = fs.readdirSync(path.join(rt, '.metrics')); } });
  assert.deepEqual(seen, ['.gitignore']);
  assert.equal(r.status, 0);
  assert.equal(exists(root, '.metrics'), false);
  assert.equal(r.lines.filter((l) => l.includes('avviso') && l.includes('EPERM')).length, 1);
});

test('M12 con tool mancanti non si tocca nulla', () => {
  const root = tmp();
  put(root, '.caronte/.metrics/mutate/c.edn', 'cache');
  const before = snap(path.join(root, '.caronte'));
  const status = main(['--run', 'a.cjs'], { UB_TOOLS_DIR: tmp() }, () => {}, { spawn: () => ({ status: 0 }), platform: 'linux', exists: () => true, root });
  assert.equal(status, 1);
  assert.equal(exists(root, '.metrics'), false);
  assert.deepEqual(snap(path.join(root, '.caronte')), before);
});

function git(root, ...args) {
  return spawnSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], { cwd: root, encoding: 'utf8' });
}

for (const caronte of [false, true]) {
  test(`M9 git resta pulito anche a meta esecuzione (caronte=${caronte})`, posix, () => {
    const root = tmp();
    const tools = tmp();
    const log = path.join(tools, 'git.log');
    for (const t of ['crapper', 'dryer', 'mutator']) {
      fs.mkdirSync(path.join(tools, t));
      const body = t === 'dryer' ? '' : `mkdir -p .metrics/mutate\necho x > .metrics/crap.edn\necho x > .metrics/mutate/a.edn\ngit status --porcelain --untracked-files=all >> "${log}"\n`;
      fs.writeFileSync(path.join(tools, t, t), `#!/bin/sh\n${body}`, { mode: 0o755 });
    }
    put(root, 'a.cjs', 'x\n');
    if (caronte) put(root, '.caronte/.gitignore', MARK);
    git(root, 'init', '-q');
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'i');
    const status = main(['--run', 'a.cjs'], { UB_TOOLS_DIR: tools, PATH: process.env.PATH }, () => {}, { spawn: spawnSync, platform: process.platform, exists: fs.existsSync, root });
    assert.equal(status, 0);
    assert.equal(fs.readFileSync(log, 'utf8'), '');
    assert.equal(git(root, 'status', '--porcelain', '--untracked-files=all').stdout, '');
    assert.equal(exists(root, '.metrics'), false);
  });
}
