'use strict';
// mutateFile, executedFor e withCoverageDir di ub-quality.cjs: giri veloci con spawn finto.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const cli = path.join(__dirname, '..', 'tools', 'ub-quality', 'ub-quality.cjs');
const { main, withCoverageDir, lcovPath } = require(cli);
const { checkOutput } = require('./helpers/lint-fixture.cjs');

const BASE_COMMIT = 'a'.repeat(40);
const FREE = { bavail: 4e9, bsize: 1, files: 1e6, ffree: 1e6 };
const LOW = { bavail: 5, bsize: 1, files: 1e6, ffree: 1e6 };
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

const SNAP = '{:source "src/a.cjs" :namespace "src.a" :forms [{:id "defn/a" :line 1 :end-line 1 :sites 1 :killed 1 :survived 0 :uncovered 0}]}\n';

// Giro completo: il mutator finto esce con exits[n] e scrive lo snapshot se richiesto.
function run({ exits = [0], stdout = '', ranges = 'new', snapshot = true, lowAfter = 0 } = {}) {
  const root = mkdir('ub-mut-');
  put(root, 'src/a.cjs', 'module.exports = 1;\n');
  put(root, 'tests/a.test.cjs', 'x\n');
  put(root, 'phase/output/review.json', JSON.stringify({ baseCommit: BASE_COMMIT, files: [{ path: 'src/a.cjs', ranges }] }));
  put(root, 'run.json', JSON.stringify({ stages: [{ id: '02', contract: 'phase/CONTEXT.md', inputs: [], outputs: [] }] }));
  const toolsDir = mkdir('ub-tools-');
  for (const t of ['crapper', 'dryer', 'mutator']) fs.mkdirSync(path.join(toolsDir, t));
  put(toolsDir, 'mutator/src/mutator/engine.py', 'x = 1\n');
  const calls = [];
  const lines = [];
  const spawn = (cmd, args, opts) => {
    if (args && String(args[0]).endsWith('lint.cjs')) return { status: 0, stdout: `${checkOutput(root, args[args.indexOf('--base') + 1], args.slice(args.indexOf('--json') + 1))}\n` };
    if (cmd === 'git') return args[0] === 'ls-files' ? { status: 0, stdout: 'src/a.cjs\0tests/a.test.cjs\0' } : { status: 0, stdout: '.git\n' };
    if (cmd === process.execPath) {
      put(root, 'coverage/lcov.info', `SF:${root}/src/a.cjs\nend_of_record\n`);
      return { status: 0 };
    }
    const base = path.basename(cmd);
    if (base === 'crapper') put(root, '.metrics/crap.edn', '{:entries []}');
    if (base === 'dryer') put(args[args.indexOf('--root') + 1], '.metrics/dry.edn', '{:candidates []}\n');
    if (base !== 'mutator') return { status: 0, stdout: 'ok\n' };
    calls.push({ args, opts });
    if (snapshot) put(root, '.metrics/mutate/src.a.edn', SNAP);
    const exit = exits[Math.min(calls.length, exits.length) - 1];
    return { status: exit, stdout: calls.length === exits.length ? stdout : '' };
  };
  const statfs = () => (lowAfter && calls.length >= lowAfter ? LOW : FREE);
  const argv = ['--run', '--receipt', 'phase', '--test-command', 'node --test tests/a.test.cjs', 'src/a.cjs', 'tests/a.test.cjs'];
  const status = main(argv, { UB_TOOLS_DIR: toolsDir }, (s) => lines.push(s), { spawn, platform: 'linux', exists: () => true, root, nodeVersion: '24.0.0', statfs });
  const qpath = path.join(root, 'phase', 'output', 'quality.json');
  const quality = fs.existsSync(qpath) ? JSON.parse(fs.readFileSync(qpath, 'utf8')) : null;
  const fpDir = path.join(root, '.git', 'caronte-ub-quality', 'ub-fp');
  const states = fs.existsSync(fpDir) ? fs.readdirSync(fpDir) : [];
  return { status, lines, calls, quality, states, root };
}

const mutOf = (r) => r.quality.files.find((f) => f.path === 'src/a.cjs').mutation;
const hasLine = (r, text) => r.lines.some((l) => l.includes(text));

test('withCoverageDir: toglie le cartelle create durante fn, lascia quelle preesistenti', () => {
  const fresh = mkdir('ub-cov-');
  const mid = withCoverageDir(fresh, () => {
    fs.mkdirSync(path.dirname(lcovPath(fresh, 'node')), { recursive: true });
    fs.writeFileSync(lcovPath(fresh, 'node'), 'x');
    return 7;
  });
  assert.equal(mid, 7);
  assert.equal(fs.existsSync(path.dirname(lcovPath(fresh, 'node'))), false);
  const old = mkdir('ub-cov-');
  fs.mkdirSync(path.dirname(lcovPath(old, 'node')), { recursive: true });
  fs.writeFileSync(path.join(path.dirname(lcovPath(old, 'node')), 'tieni.txt'), 'k');
  withCoverageDir(old, () => fs.writeFileSync(lcovPath(old, 'node'), 'x'));
  assert.equal(fs.existsSync(lcovPath(old, 'node')), false);
  assert.equal(fs.readFileSync(path.join(path.dirname(lcovPath(old, 'node')), 'tieni.txt'), 'utf8'), 'k');
});

test('executedFor: senza esiti il giro e misurabile, con esiti e senza avvii compare l avviso', () => {
  const ok = run({ ranges: [[1, 1]] });
  assert.equal(hasLine(ok, 'executed non misurabile'), false, ok.lines.join('\n'));
  assert.equal(mutOf(ok).executed, 0);
  const bad = run({ exits: [0, 0], ranges: [[1, 1]], stdout: 'KILLED src/a.cjs:1 k\n' });
  assert.equal(mutOf(bad).executed, null);
  assert.ok(hasLine(bad, 'ub-quality: executed non misurabile per src/a.cjs: avvii 0, coperti 1, sopravvissuti 0'), bad.lines.join('\n'));
});

test('mutateFile: lo stato si scrive solo con uscita 0 o 3', () => {
  for (const exit of [0, 3]) {
    const r = run({ exits: [exit, exit], ranges: [[1, 1]] });
    assert.ok(r.states.length > 0, `uscita ${exit}: stato atteso`);
  }
  const r = run({ exits: [1, 1], ranges: [[1, 1]] });
  assert.deepEqual(r.states, []);
  assert.equal(r.calls.length, 2);
});

test('mutateFile: ranges parziali e stato assente avviano la sonda prima del giro', () => {
  const r = run({ exits: [0, 0], ranges: [[1, 1]], snapshot: false });
  assert.equal(r.calls.length, 2, r.lines.join('\n'));
  const lineArg = (c) => c.args[c.args.indexOf('--lines') + 1];
  assert.equal(lineArg(r.calls[0]), '1');
  assert.ok(r.states.length > 0);
});

test('mutateFile: giro interrotto dopo la sonda -> nessun secondo giro e nessuno stato', () => {
  const r = run({ exits: [0, 0], ranges: [[1, 1]], snapshot: false, lowAfter: 1 });
  assert.equal(r.status, 1, r.lines.join('\n'));
  assert.equal(r.calls.length, 1);
  assert.deepEqual(r.states, []);
});

test('mutateFile: uscita del mutator nulla (run interrotto dal giro) -> nessuna mutazione registrata', () => {
  const r = run({ exits: [0, 0], ranges: [[1, 1]], snapshot: false, lowAfter: 2 });
  assert.equal(r.status, 1, r.lines.join('\n'));
  assert.equal(r.calls.length, 2);
  assert.equal(r.quality, null);
});
