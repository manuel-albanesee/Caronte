const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const delivery = require('../.claude/routing/delivery.cjs');

const FLAG = ['--experimental-strip-types'];
const nodeFlags = (file, features, version) => delivery.nodeTypeScriptFlags(file, features, version);

test('A1 file js: nessun flag, qualunque versione', () => {
  for (const v of ['18.0.0', '22.5.0', '24.0.0']) assert.deepEqual(nodeFlags('a.test.js', {}, v), []);
  assert.deepEqual(nodeFlags('a.test.cjs', {}, '20.0.0'), []);
  assert.deepEqual(nodeFlags('a.test.mjs', {}, '20.0.0'), []);
});

test('A2 ts con supporto nativo: nessun flag', () => {
  assert.deepEqual(nodeFlags('a.test.ts', { typescript: 'strip' }, '22.18.0'), []);
  assert.deepEqual(nodeFlags('a.test.ts', { typescript: true }, '22.6.0'), []);
});

test('A3 ts su Node 22.6-22.17 senza supporto: flag strip-types', () => {
  for (const v of ['22.6.0', '22.10.3', '22.17.9']) assert.deepEqual(nodeFlags('a.test.ts', {}, v), FLAG, v);
  assert.deepEqual(nodeFlags('a.test.mts', { typescript: false }, '22.17.0'), FLAG);
  assert.deepEqual(nodeFlags('a.test.cts', {}, '22.7.0'), FLAG);
  assert.deepEqual(nodeFlags('A.TEST.TS', {}, '22.7.0'), FLAG);
});

test('A4 ts su versioni non supportate: errore con indicazione 22.18', () => {
  for (const v of ['22.5.9', '22.18.0', '21.7.0', '20.11.0', '24.0.0']) {
    assert.throws(() => nodeFlags('a.test.ts', {}, v), /22\.18/, v);
  }
  assert.throws(() => nodeFlags('a.test.ts', {}, '22.5.9'), { message: 'Node 22.5.9 non esegue test TypeScript: serve Node 22.18 o successivo.' });
  assert.throws(() => nodeFlags('a.test.ts', { typescript: false }, '21.0.0'), /22\.18/);
});

test('A5 il runner node compone gli argomenti attesi e rifiuta tsx e jsx', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'delivery ts-'));
  try {
    for (const file of ['tests/a.test.tsx', 'tests/a.test.jsx']) {
      assert.throws(() => delivery.testCommand(root, { runner: 'node', file, because: 'x' }), /File test\/progetto inadatto a node/, file);
    }
    for (const name of ['a.test.js', 'a.test.cjs', 'a.test.mjs', 'a.test.ts']) {
      const file = 'tests/' + name;
      const flags = delivery.nodeTypeScriptFlags(file);
      const [command, args, cwd] = delivery.testCommand(root, { runner: 'node', file, because: 'x' });
      const target = args[args.length - 1];
      assert.equal(command, process.execPath);
      assert.equal(cwd, root);
      assert.deepEqual(args, [...flags, '--test', '--test-reporter=tap', target]);
      assert.equal(path.basename(target), name);
      const selected = delivery.testCommand(root, { runner: 'node', file, selector: 'a. b', because: 'x' })[1];
      assert.deepEqual(selected, [...flags, '--test', '--test-reporter=tap', '--test-name-pattern', '^a\\. b$', target]);
    }
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

const runnable = process.features.typescript || (() => {
  const [major, minor] = process.versions.node.split('.').map(Number);
  return major > 22 || (major === 22 && minor >= 6);
})();

test('A13 check esegue un test TypeScript tipizzato e lo registra come passato', { skip: runnable ? false : 'Node senza supporto a TypeScript' }, t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'delivery ts check-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.cpSync(path.join(__dirname, '..', '.claude'), path.join(root, '.claude'), { recursive: true, dereference: true });
  fs.mkdirSync(path.join(root, 'tests'));
  fs.writeFileSync(path.join(root, 'tests', 'a.test.ts'),
    "const t=require('node:test');t('ok',()=>{const x: number = 1; if (x!==1) throw Error('no')});\n");
  const git = (...args) => execFileSync('git', args, { cwd: root, stdio: 'pipe' }).toString().trim();
  git('init', '-q');
  git('add', '-A');
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'base');
  const d = require(path.join(root, '.claude/routing/delivery.cjs'));
  const plan = d.plan(root, { profile: 'implementazione-sonnet', files: ['tests/a.test.ts'], tests: [{ runner: 'node', file: 'tests/a.test.ts', because: 'x' }] });
  d.authorize(root, plan.id, { session_id: 's', tool_input: { subagent_type: 'implementazione-sonnet' } });
  const gitDir = path.resolve(root, git('rev-parse', '--git-dir'));
  const active = path.join(gitDir, 'claude-routing-work', 'active.json');
  const state = JSON.parse(fs.readFileSync(active, 'utf8'));
  fs.writeFileSync(active, JSON.stringify({ ...state, agent: 'a1' }));
  const result = d.check(root, plan.id);
  assert.equal(result.ok, true);
  assert.equal(result.results[0].exitCode, 0);
});
