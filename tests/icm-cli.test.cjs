'use strict';
// Comando icm.cjs come processo: uso sbagliato, codice di uscita e scelta della cartella del progetto.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const CLI = path.join(__dirname, '..', '.claude', 'routing', 'icm.cjs');
const USAGE = 'Uso: node .claude/routing/icm.cjs status|gate|check manifest.json [fase]';

function folder(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'icm-cli-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function project(t, runId) {
  const root = folder(t);
  fs.writeFileSync(path.join(root, 'in.md'), 'ingresso\n');
  fs.writeFileSync(path.join(root, 'CONTEXT.md'), '# fase\n');
  const stage = { id: 'a', objective: 'o', contract: 'CONTEXT.md', inputs: ['in.md'], outputs: ['out.md'], dependsOn: [], verify: { command: 'node', args: ['-e', ''] } };
  fs.writeFileSync(path.join(root, 'run.json'), JSON.stringify({ version: 1, runId, objective: 'o', stages: [stage] }));
  return root;
}
function icm(args, { cwd, dir }) {
  const env = { ...process.env };
  delete env.CLAUDE_PROJECT_DIR;
  if (dir) env.CLAUDE_PROJECT_DIR = dir;
  return spawnSync(process.execPath, [CLI, ...args], { cwd, env, encoding: 'utf8' });
}

test('icm.cjs: uso sbagliato esce con 1 e mostra il comando', t => {
  const cwd = project(t, 'uno');
  for (const args of [[], ['status'], ['altro', 'run.json'], ['toString', 'run.json']]) {
    const result = icm(args, { cwd });
    assert.equal(result.status, 1, args.join(' '));
    assert.equal(result.stderr.trim(), USAGE, args.join(' '));
    assert.equal(result.stdout, '');
  }
});

test('icm.cjs: senza CLAUDE_PROJECT_DIR usa la cartella corrente, altrimenti quella indicata', t => {
  const here = project(t, 'qui'), there = project(t, 'altrove');
  const runOf = options => {
    const result = icm(['status', 'run.json'], options);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout).runId;
  };
  assert.equal(runOf({ cwd: here }), 'qui');
  assert.equal(runOf({ cwd: here, dir: there }), 'altrove');
});
