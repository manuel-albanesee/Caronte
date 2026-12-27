'use strict';
// Aiuti condivisi dei test del percorso leggero (light-path.test.cjs, light-path-settle.test.cjs).
// Il modulo si carica in modo pigro (L()), cosi ogni test fallisce da solo finche il modulo manca.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');
const crypto = require('node:crypto');

Object.assign(process.env, {
  GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.invalid',
  GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.invalid',
  GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : os.devNull, GIT_CONFIG_NOSYSTEM: '1',
});

const ROOT = path.join(__dirname, '..', '..');
const MOD = path.join(ROOT, '.claude', 'routing', 'light-path.cjs');
const L = () => require(MOD);
const delivery = require(path.join(ROOT, '.claude', 'routing', 'delivery.cjs'));
const icm = require(path.join(ROOT, '.claude', 'routing', 'icm.cjs'));
const qr = require(path.join(ROOT, '.claude', 'routing', 'quality-receipt.cjs'));

const made = [];
process.on('exit', () => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
const tmp = (p) => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), p))); made.push(d); return d; };
const g = (root, args, env) => {
  const r = cp.spawnSync('git', ['--literal-pathspecs', ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, ...env } });
  if (r.status !== 0) throw Error('git ' + args.join(' ') + ': ' + r.stderr);
  return r.stdout;
};
const put = (root, rel, text) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
};

let template;
function repo() {
  if (!template) {
    template = tmp('lp-tpl-');
    g(template, ['init', '-q']);
    for (const f of ['src/a.js', 'src/b.js', 'src/c.js', 'src/d.js', 'src/e.js', 'src/x.cs', 'src/x.ts', 'src/x.rb',
      'docs/x.md', 'docs/y.md', 'docs/z.md', 'tests/a.test.cjs', 'tests/n1.test.cjs', 'tests/n2.test.cjs',
      '.claude/skills/x/SKILL.md']) put(template, f, 'base ' + f + '\n');
    g(template, ['add', '-A']);
    g(template, ['commit', '-q', '-m', 'base']);
  }
  const root = tmp('lp-');
  fs.cpSync(template, root, { recursive: true, dereference: true });
  const tools = tmp('lp-tools-');
  for (const t of ['crapper', 'dryer', 'mutator']) fs.writeFileSync(path.join(tools, t), '');
  return { root, tools };
}

const LP = {
  enabled: true, minReason: 20,
  thresholds: { balanced: { maxFiles: 4, maxCode: 2 }, strict: { maxFiles: 2, maxCode: 1 } },
  sensitivePrefixes: ['.claude/', '.icm/', '.github/', 'install.cjs', 'previous-files.json', 'package.json'],
  qualityExt: ['.js', '.cjs', '.mjs'], docExt: ['.md', '.txt', '.json', '.yml', '.yaml', '.toml'],
};
const LT = { keywords: ['migrazione', 'pipeline', 'fasi'], minPaths: 5, minLength: 1200 };
const POLICY = { lightPath: LP, largeTask: LT };
const REASON = 'correzione puntuale di un bug nel modulo';
const OBJ = 'Correggi il bug in src/a.js';
const NODE_TEST = { runner: 'node', file: 'tests/a.test.cjs', because: 'copre il modulo' };

function mkPlan(r, o = {}) {
  const spec = { profile: 'implementazione-sonnet', files: o.files || ['src/a.js'], tests: o.tests || [NODE_TEST] };
  if (o.criteria !== null) spec.criteria = o.criteria || [{ id: 'c1', description: 'funziona' }];
  if (o.noTests) { spec.tests = []; spec.noTestsReason = 'nessun test pertinente'; }
  return delivery.loadPlan(r.root, delivery.plan(r.root, spec).id);
}
function G(r, plan, o = {}) {
  const ctx = { write: true, objective: OBJ, mode: 'balanced', ...(o.ctx || {}) };
  const env = { UB_TOOLS_DIR: r.tools, ...(o.env || {}) };
  return L().gate(o.policy || POLICY, r.root, o.meta || { light: REASON }, plan, ctx, env);
}
function denied(fn, expected) {
  assert.throws(fn, (e) => {
    assert.equal(e.reason, 'icm_gate');
    if (expected instanceof RegExp) assert.match(e.message, expected); else assert.equal(e.message, expected);
    return true;
  });
}

const stateDir = (r, id) => path.join(r.root, '.git', 'claude-routing-work', id);
const setState = (r, id, name, data) => {
  fs.mkdirSync(stateDir(r, id), { recursive: true });
  fs.writeFileSync(path.join(stateDir(r, id), name), JSON.stringify(data));
};
const getState = (r, id, name) => JSON.parse(fs.readFileSync(path.join(stateDir(r, id), name), 'utf8'));
const hasState = (r, id, name) => fs.existsSync(path.join(stateDir(r, id), name));
const isCode = (f) => /^src\/[^/]+\.js$/.test(f);

function mkDebt(r, plan, o = {}) {
  const changed = o.changed || plan.files.filter(isCode);
  for (const f of changed) put(r.root, f, 'changed by ' + plan.id + '\n');
  setState(r, plan.id, 'light.json', { id: plan.id, ...(o.remediates ? { remediates: o.remediates } : {}), codeFiles: changed.filter(isCode) });
  if (!o.noReview) setState(r, plan.id, 'review.json', { changed, diff: o.diff || 'present', checks: o.checks || 'fail' });
  return plan.id;
}
function treeOf(root, files) {
  const index = path.join(tmp('lp-idx-'), 'index'), env = { GIT_INDEX_FILE: index };
  g(root, ['read-tree', '--empty'], env);
  const existing = files.filter((f) => fs.existsSync(path.join(root, f)));
  if (existing.length) g(root, ['add', '-f', '--', ...existing], env);
  return g(root, ['write-tree'], env).trim();
}
const testState = (r, plan, ok) => setState(r, plan.id, 'test.json', { tree: treeOf(r.root, plan.inputs), ok, results: [] });

function mkRun(r, o = {}) {
  const name = o.name || 'rim', dir = '.icm/' + name;
  put(r.root, dir + '/01_fix/CONTEXT.md', 'contratto\n');
  put(r.root, dir + '/run.json', JSON.stringify({
    version: 1, runId: name,
    stages: [{ id: '01_fix', dependsOn: [], ...(o.rules === null ? {} : { rules: o.rules || ['light.settle'] }), contract: dir + '/01_fix/CONTEXT.md', inputs: [], outputs: o.outputs || ['src/a.js', 'src/b.js'],
      verify: { command: 'node', args: o.args || ['-e', '', 'quality-receipt.cjs check'] } }],
  }));
  return { run: dir + '/run.json', stage: '01_fix', dir: dir + '/01_fix' };
}
const NOT_OPEN = (x) => 'Il debito di ' + x + ' non esiste o è già chiuso.';
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');

const light = (r, plan, o = {}) => { setState(r, plan.id, 'light.json', { id: plan.id, ...(o.remediates ? { remediates: o.remediates } : {}), codeFiles: [] }); return plan.id; };
const review = (r, id, diff = 'present') => setState(r, id, 'review.json', { changed: [], diff, checks: 'fail' });

const fakeSpawn = () => (cmd, args, opts) => cp.spawnSync(cmd, args, opts);
const realOut = (r, id) => path.join(r.root, '.git', 'claude-routing-work', id, 'quality', 'output');
function realReceipt(r, plan, base) {
  const rev = qr.review(r.root, null, { plan: plan.id, ...(base ? { base } : {}), spawn: fakeSpawn() });
  const dir = realOut(r, plan.id);
  put(dir, 'logs/crapper.log', 'crapper\n');
  put(dir, 'logs/mutator.log', 'mutator\n');
  put(dir, 'logs/lcov.info', rev.files.filter((f) => /^src\//.test(f.path)).map((f) => 'SF:' + f.path + '\nend_of_record\n').join(''));
  const log = (n) => path.join(dir, 'logs', n), sha = (n) => sha256(fs.readFileSync(log(n)));
  put(dir, 'quality.json', JSON.stringify({
    version: 1, testCommand: 'node --test ' + plan.tests.map((t) => t.file).join(' '),
    files: rev.files.map((f) => ({ path: f.path, sha256: qr.sha256Text(fs.readFileSync(path.join(r.root, f.path), 'utf8')) })),
    coverage: { log: log('lcov.info'), sha256: sha('lcov.info') },
    tools: { crapper: { exit: 0, log: log('crapper.log'), logSha256: sha('crapper.log') }, mutator: { exit: 0, log: log('mutator.log'), logSha256: sha('mutator.log') } },
    crap: rev.files.filter((f) => /^src\//.test(f.path)).map((f) => ({ file: f.path, name: 'f', line: 1, endLine: 1, crap: 1 })),
    survivors: [], uncovered: [],
  }));
  return rev;
}
function realDebt(r, files = ['src/a.js']) {
  put(r.root, 'tests/a.test.cjs', "require('node:test')('ok', () => {});\n");
  const plan = mkPlan(r, { files });
  const x = mkDebt(r, plan);
  testState(r, plan, true);
  return { plan, x };
}

// ---------------------------------------------------------------- rimedio leggero (9, 26, 16)
function remedyFixture(r, files = ['src/a.js', 'src/b.js', 'docs/x.md', 'docs/y.md']) {
  return mkDebt(r, mkPlan(r, { files }));
}
const RM = (x) => ({ light: REASON, remedy: x });

module.exports = {
  remedyFixture,
  RM,
  L,
  ROOT,
  MOD,
  delivery,
  icm,
  qr,
  tmp,
  g,
  put,
  repo,
  LP,
  LT,
  POLICY,
  REASON,
  OBJ,
  NODE_TEST,
  mkPlan,
  G,
  denied,
  stateDir,
  setState,
  getState,
  hasState,
  isCode,
  mkDebt,
  treeOf,
  testState,
  mkRun,
  NOT_OPEN,
  sha256,
  light,
  review,
  fakeSpawn,
  realOut,
  realReceipt,
  realDebt,
};
