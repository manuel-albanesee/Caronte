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

test('--plan filtra test e documentazione', () => {
  const dir = tmp();
  const r = run(['--plan', 'src/a.js', 'tests/a.test.js', 'README.md', 'lib/b.py', 'spec/c_test.py'], dir);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /\.\/crapper src\/a\.js lib\/b\.py/);
  assert.match(r.stdout, /\.\/dryer src\/a\.js lib\/b\.py/);
  assert.match(r.stdout, /\.\/mutator src\/a\.js lib\/b\.py/);
  const cmds = r.stdout.split('\n').filter((l) => l.startsWith('./'));
  assert.equal(cmds.length, 3);
  assert.doesNotMatch(cmds.join('\n'), /a\.test\.js|README|c_test/);
});

test('--plan scarta i file senza estensione supportata con messaggio', () => {
  const r = run(['--plan', 'x.txt', 'y.cjs'], tmp());
  assert.match(r.stdout + r.stderr, /x\.txt/);
  assert.match(r.stdout, /\.\/crapper y\.cjs/);
  assert.doesNotMatch(r.stdout, /crapper .*x\.txt/);
});

test('buildPlan e puro', () => {
  const input = { files: ['a.js', 'b.md'], toolsDir: '/t' };
  const snapshot = JSON.stringify(input);
  const p1 = buildPlan(input);
  const p2 = buildPlan(input);
  assert.deepEqual(p1, p2);
  assert.equal(JSON.stringify(input), snapshot);
  assert.deepEqual(p1.commands.map((c) => c.tool), ['crapper', 'dryer', 'mutator']);
  assert.deepEqual(p1.commands[0].args, ['a.js']);
  assert.deepEqual(p1.skipped, ['b.md']);
});

test('buildPlan senza file utili non produce comandi', () => {
  assert.deepEqual(buildPlan({ files: ['a.md'], toolsDir: '/t' }).commands, []);
});

test('--run con tool mancanti non esegue nulla', () => {
  const r = run(['--run', 'a.js'], tmp());
  assert.notEqual(r.status, 0);
  assert.match(r.stdout + r.stderr, /mancan/i);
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
