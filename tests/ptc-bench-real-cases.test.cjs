'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const real = require(path.join(__dirname, '..', 'tools', 'ptc-bench', 'real-cases.cjs'));
const live = require(path.join(__dirname, '..', 'tools', 'ptc-bench', 'live-v3.cjs'));
const ICM = path.join(__dirname, '..', '.claude', 'routing', 'icm.cjs');

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const put = (root, rel, text) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
};
const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@e.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' });

function fixture() {
  const root = tmp('real-fx-');
  git(root, 'init', '-q');
  put(root, '.claude/routing/icm.cjs', fs.readFileSync(ICM, 'utf8'));
  put(root, '.claude/routing/formal/config.cjs', fs.readFileSync(path.join(path.dirname(ICM), 'formal', 'config.cjs'), 'utf8'));
  put(root, '.icm/ptc-locale-v2/run.json', JSON.stringify({ version: 1, runId: 'r-x', stages: [
    { id: 'a', dependsOn: [], inputs: [], outputs: ['o.txt'], contract: 'c.md', verify: { command: 'node', args: ['-v'] } },
    { id: 'b', dependsOn: ['a'], inputs: [], outputs: ['o.txt'], contract: 'c.md', verify: { command: 'node', args: ['-v'] } },
  ] }));
  put(root, 'c.md', 'c');
  put(root, 'o.txt', 'o');
  put(root, 'x/z.cjs', 'a isolationStrict\nb\nCARONTE_ISOLATION isolationStrict\n');
  put(root, 'x/a.cjs', 'nulla\n');
  put(root, 'x/b.cjs', 'CARONTE_ISOLATION');
  put(root, 'install.cjs', 'kitAsset kitAsset\nsnapshotAt\nprevious-files\nx\n');
  put(root, 'auto-update.cjs', 'previous-files\n');
  put(root, '.claude/agents/one.md', '---\nname: "uno"\nmodel: sonnet\n---\ncorpo name: no\n');
  put(root, '.claude/agents/two.md', '---\nname:\ndescription: d\n---\n');
  put(root, '.claude/agents/sub/three.md', '---\nname: x\n---\n');
  put(root, '.claude/agents/none.md', 'senza frontmatter\n');
  put(root, 'tools/ptc-bench/a.cjs', 'ab\ncd');
  put(root, 'tools/ptc-bench/b.cjs', '');
  put(root, 'tools/ptc-bench/c.cjs', 'x\n');
  put(root, 'tools/ptc-bench/sub/d.cjs', 'x\n');
  put(root, '.claude/hooks/a.cjs', 'nessun modulo\n');
  put(root, '.claude/hooks/b.cjs', "const a = require('./z');\nconst b = require(\"../lib/y\");\nrequire('./z');\nrequire('node:fs'); require('fs'); require('pkg/./x');\n");
  put(root, '.claude/hooks/p.cjs', "execSync('x')\n// spawnSync nel commento\nrmSync(a); unlinkSync(b)\nexecFileSync('y')\n");
  put(root, '.claude/hooks/q.cjs', 'fs.unlinkSync(x)\n');
  put(root, '.claude/hooks/sub/c.cjs', "require('./nascosto');\nspawnSync\n");
  put(root, '.claude/hooks/d.js', "require('./js');\n");
  put(root, '.claude/hooks/notes.txt', 'rmSync(a)\n');
  put(root, 'x/spawn.cjs', 'spawnSync(a)\n');
  put(root, '.claude/routing/policy.cjs', "x\nconst EFFORTS = ['low', \"high\"];\nconst Y = ['no'];\n");
  put(root, '.icm/ptc-bench-v3/r.json', '{}');
  put(root, '.icm/ptc-recipes-desc/r.json', '{}');
  put(root, '.icm/ptc-real-cases/r.json', '{}');
  put(root, 'docs/My Benchmark.md', 'b');
  put(root, 'docs/keep.md', 'k');
  put(root, 'tools/ptc-local/compile-recipe.cjs', 'old');
  put(root, 'CLAUDE.md', 'routing');
  put(root, '.claude/skills/ptc-locale/SKILL.md', 'nuova');
  put(root, '.claude/skills/altra/SKILL.md', 'altra');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'base');
  return { root, commit: git(root, 'rev-parse', 'HEAD').trim() };
}

test('costanti: commit fisso e id dei casi', () => {
  assert.equal(real.FIXED_COMMIT, '504c0903bf3d9e7f4f7f5589cd18719b8da05901');
  assert.deepEqual(real.CASE_IDS, ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8']);
});

test('writeCopy esclude i percorsi con risposte e tiene il resto', () => {
  const fx = fixture();
  const dest = path.join(tmp('real-dst-'), 'copy');
  real.writeCopy(dest, fx.root, fx.commit);
  assert.ok(fs.existsSync(path.join(dest, 'docs', 'keep.md')));
  assert.ok(fs.existsSync(path.join(dest, 'install.cjs')));
  for (const p of ['.icm/ptc-bench-v3', '.icm/ptc-recipes-desc', '.icm/ptc-real-cases', 'docs/My Benchmark.md', 'tools/ptc-local', 'CLAUDE.md', '.claude/skills/ptc-locale/SKILL.md']) assert.equal(fs.existsSync(path.join(dest, p)), false, p);
  assert.ok(fs.existsSync(path.join(dest, '.claude', 'skills', 'altra', 'SKILL.md')));
});

test('writeCopy conserva i fine riga LF anche con core.autocrlf=true globale', () => {
  const fx = fixture();
  const cfg = path.join(tmp('real-cfg-'), 'gitconfig');
  fs.writeFileSync(cfg, '[core]\n\tautocrlf = true\n');
  const had = Object.prototype.hasOwnProperty.call(process.env, 'GIT_CONFIG_GLOBAL');
  const prev = process.env.GIT_CONFIG_GLOBAL;
  process.env.GIT_CONFIG_GLOBAL = cfg;
  try {
    const dest = path.join(tmp('real-lf-'), 'copy');
    real.writeCopy(dest, fx.root, fx.commit);
    assert.equal(fs.readFileSync(path.join(dest, 'tools', 'ptc-bench', 'a.cjs')).toString('latin1'), 'ab\ncd');
    assert.equal(fs.readFileSync(path.join(dest, 'tools', 'ptc-bench', 'c.cjs')).toString('latin1'), 'x\n');
    assert.equal(fs.readFileSync(path.join(dest, 'x', 'z.cjs')).toString('latin1'), 'a isolationStrict\nb\nCARONTE_ISOLATION isolationStrict\n');
  } finally {
    if (had) process.env.GIT_CONFIG_GLOBAL = prev;
    else delete process.env.GIT_CONFIG_GLOBAL;
  }
});

function repoOf(fx) {
  const dest = tmp('real-cp-');
  real.writeCopy(dest, fx.root, fx.commit);
  git(dest, 'init', '-q');
  git(dest, 'add', '-A');
  return dest;
}

test('oracoli R1-R5 con forma e ordine delle chiavi', () => {
  const root = repoOf(fixture());
  assert.equal(JSON.stringify(real.oracleFor('R1', root)), '{"runId":"r-x","next":"a","stages":[{"id":"a","ok":false},{"id":"b","ok":false}]}');
  const r2 = real.oracleFor('R2', root);
  assert.ok(r2.some((r) => r.path === '.claude/routing/icm.cjs' && r.righe > 0));
  assert.equal(JSON.stringify(r2.filter((r) => r.path !== '.claude/routing/icm.cjs')), '[{"path":"x/b.cjs","righe":1},{"path":"x/z.cjs","righe":2}]');
  assert.equal(JSON.stringify(real.oracleFor('R3', root)),
    '{"install.cjs":{"kitAsset":1,"snapshotAt":1,"previous-files":1},"auto-update.cjs":{"kitAsset":0,"snapshotAt":0,"previous-files":1}}');
  assert.equal(JSON.stringify(real.oracleFor('R4', root)),
    '[{"file":".claude/agents/none.md","name":null,"model":null},{"file":".claude/agents/one.md","name":"uno","model":"sonnet"},{"file":".claude/agents/two.md","name":null,"model":null}]');
  assert.equal(JSON.stringify(real.oracleFor('R5', root)),
    '[{"path":"tools/ptc-bench/a.cjs","bytes":5,"righe":2},{"path":"tools/ptc-bench/b.cjs","bytes":0,"righe":0},{"path":"tools/ptc-bench/c.cjs","bytes":2,"righe":1}]');
});

test('oracoli R6-R8 con confini', () => {
  const root = repoOf(fixture());
  assert.equal(JSON.stringify(real.oracleFor('R6', root)),
    '[{"path":".claude/hooks/a.cjs","moduli":[]},{"path":".claude/hooks/b.cjs","moduli":["../lib/y","./z"]},{"path":".claude/hooks/p.cjs","moduli":[]},{"path":".claude/hooks/q.cjs","moduli":[]}]');
  const r7 = real.oracleFor('R7', root).filter((r) => r.path !== '.claude/routing/icm.cjs');
  assert.equal(JSON.stringify(r7),
    '[{"path":".claude/hooks/p.cjs","processi":[1,2,4],"cancellazioni":[3]},{"path":".claude/hooks/q.cjs","processi":[],"cancellazioni":[1]},{"path":".claude/hooks/sub/c.cjs","processi":[2],"cancellazioni":[]}]');
  assert.equal(JSON.stringify(real.oracleFor('R8', root)), '{"riga":2,"valori":["low","high"]}');
});

test('oracolo R8: costante assente o file mancante', () => {
  const root = repoOf(fixture());
  fs.writeFileSync(path.join(root, '.claude', 'routing', 'policy.cjs'), "// const EFFORTS = ['a'];\n");
  assert.equal(JSON.stringify(real.oracleFor('R8', root)), '{"riga":null,"valori":[]}');
  fs.writeFileSync(path.join(root, '.claude', 'routing', 'policy.cjs'), "const EFFORTS = ['a'];\n");
  assert.equal(JSON.stringify(real.oracleFor('R8', root)), '{"riga":1,"valori":["a"]}');
  fs.rmSync(path.join(root, '.claude', 'routing', 'policy.cjs'));
  assert.equal(JSON.stringify(real.oracleFor('R8', root)), '{"riga":null,"valori":[]}');
});

test('FORMS R6-R8: nessuno strumento nominato e vincoli presenti', () => {
  for (const id of ['R6', 'R7', 'R8']) assert.ok(!/Grep|Read|Glob|Bash|ptc/.test(live.promptFor(id, 'A')), id);
  assert.match(live.promptFor('R7', 'A'), /sottostringh/);
  assert.match(live.promptFor('R7', 'A'), /commenti/);
});

test('oracleFor rifiuta un caso sconosciuto', () => {
  assert.throws(() => real.oracleFor('R9', os.tmpdir()), /sconosciuto/);
});

test('lineCount, frontmatter e fmValue', () => {
  assert.equal(real.lineCount(''), 0);
  assert.equal(real.lineCount('a'), 1);
  assert.equal(real.lineCount('a\n'), 1);
  assert.equal(real.lineCount('a\nb'), 2);
  assert.deepEqual(real.frontmatter('x\n---\na: 1\n---\n'), []);
  assert.deepEqual(real.frontmatter('---\na: 1\n'), []);
  assert.deepEqual(real.frontmatter('---\r\na: 1\r\n---\r\n'), ['a: 1']);
  assert.equal(real.fmValue(["k: 'v'"], 'k'), 'v');
  assert.equal(real.fmValue(['k: "'], 'k'), '"');
  assert.equal(real.fmValue(['k:  '], 'k'), null);
  assert.equal(real.fmValue(['name: ""'], 'name'), null);
  assert.equal(real.fmValue(["name: ''"], 'name'), null);
  assert.equal(real.fmValue(['kk: 1'], 'k'), null);
});

test('piani: 48 righe reali, 24 sintetici; prompt senza risposta', () => {
  assert.equal(live.planLive(20260512, 'reali').length, 48);
  assert.equal(live.planLive(20260512).length, 24);
  assert.equal(live.planLive(20260512, 'sintetici').length, 24);
  for (const id of real.CASE_IDS) {
    assert.match(live.promptFor(id, 'A'), /JSON/);
    assert.ok(live.promptFor(id, 'C').includes('mcp__ptc__ptc_run'));
    assert.equal(live.promptFor(id, 'A').includes('mcp__ptc__ptc_run'), false);
  }
});

test('runLive reali: meta.suite, expected per riga, check-results e riepilogo', async () => {
  const fx = fixture();
  const dir = tmp('real-run-');
  const stub = path.join(dir, 'stub.cjs');
  fs.writeFileSync(stub, `
const a = process.argv.slice(2);
if (a.includes('--version')) { console.log('stub'); process.exit(0); }
const c = a.includes('--mcp-config');
console.log(JSON.stringify({ type: 'system', subtype: 'init', tools: c ? ['mcp__ptc__ptc_run'] : ['Read'] }));
console.log(JSON.stringify({ type: 'result', is_error: false, result: '[]', total_cost_usd: 0.1, num_turns: 1 }));
`);
  const logs = [];
  const out = path.join(dir, 'res', 'results.json');
  const over = {
    env: { ...process.env, PTC_BENCH_V3_LIVE: '1', PTC_BENCH_CLAUDE: stub }, install: async () => {}, tmpRoot: dir, log: (m) => logs.push(m),
    copy: (root) => real.writeCopy(root, fx.root, fx.commit),
  };
  assert.equal(await live.runLive(['run', '--suite', 'reali', '--budget-usd', '10', '--out', out], over), 0);
  const res = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.equal(res.meta.suite, 'reali');
  assert.equal(res.meta.runId, 'ptc-real-cases-001');
  assert.equal(res.meta.planned, 48);
  assert.equal(res.rows.length, 48);
  assert.ok(res.rows.every((r) => r.expected !== undefined && r.exact === false));
  assert.equal(res.meta.stub, true);
  res.meta.live = true;
  res.meta.stub = false;
  fs.writeFileSync(out, JSON.stringify(res));
  assert.equal(await live.runLive(['check-results', '--in', out], over), 0, logs.join('\n'));
  assert.ok(live.summaryLines(res).some((l) => l.startsWith('- R1: A 0/3, C 0/3')));
  res.rows[0].expected = { diverso: 1 };
  fs.writeFileSync(out, JSON.stringify(res));
  assert.equal(await live.runLive(['check-results', '--in', out], over), 1);
  assert.ok(logs.some((l) => /non uniforme/.test(l)));
});

test('runLive: --suite sconosciuta rifiutata', async () => {
  const logs = [];
  const env = { ...process.env, PTC_BENCH_V3_LIVE: '1' };
  assert.equal(await live.runLive(['run', '--suite', 'x', '--budget-usd', '1', '--out', '/tmp/x.json'], { env, log: (m) => logs.push(m) }), 2);
});
