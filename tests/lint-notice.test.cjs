'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { put, tmpDir } = require('./helpers/lint-fixture.cjs');

delete process.env.CARONTE_ECC_FULL;
delete process.env.CARONTE_DELEGATION;
const real = fs.realpathSync.native(path.resolve(__dirname, '..'));
const HOOK = path.join(real, '.claude', 'hooks', 'lint-notice.cjs');
const hook = require(HOOK);

function project(notice) {
  const root = tmpDir('lint-notice project-');
  const body = notice === null ? null : `process.stdout.write(${JSON.stringify(notice)});`;
  if (body) put(root, 'tools/static-analysis/lint.cjs', body);
  return root;
}
function runHook(root, input, env = {}) {
  const home = tmpDir('lint-notice home-');
  const clean = { ...process.env };
  delete clean.CLAUDE_PROJECT_DIR;
  return spawnSync(process.execPath, [HOOK], {
    cwd: root, input, encoding: 'utf8', env: { ...clean, HOME: home, USERPROFILE: home, ...env },
  });
}

test('parseInput accetta solo oggetti JSON', () => {
  assert.deepEqual(hook.parseInput('{"a":1}'), { a: 1 });
  for (const bad of ['x', '', '[]', 'null', '3']) assert.equal(hook.parseInput(bad), null, bad);
});

test('projectDir preferisce CLAUDE_PROJECT_DIR poi cwd', () => {
  assert.equal(hook.projectDir({ CLAUDE_PROJECT_DIR: '/a' }, { cwd: '/b' }), '/a');
  assert.equal(hook.projectDir({}, { cwd: '/b' }), '/b');
  assert.equal(hook.projectDir({}, {}), '');
  assert.equal(hook.projectDir({}, null), '');
});

test('buildOutput: vuoto senza testo, JSON con testo e richiesta', () => {
  assert.equal(hook.buildOutput(''), '');
  const out = JSON.parse(hook.buildOutput('Avviso X'));
  assert.equal(out.hookSpecificOutput.hookEventName, 'SessionStart');
  const text = out.hookSpecificOutput.additionalContext;
  assert.ok(text.includes('Avviso X'));
  assert.ok(text.includes(hook.REQUEST));
  assert.match(text, /utente/);
});

test('noticeText usa lo spawn iniettato con timeout 3000 e tollera errori', () => {
  const calls = [];
  const ok = (cmd, args, opts) => { calls.push({ cmd, args, opts }); return { status: 0, stdout: ' testo \n' }; };
  assert.equal(hook.noticeText('/p', ok, () => true), 'testo');
  assert.equal(calls[0].opts.timeout, 3000);
  assert.equal(calls[0].opts.cwd, '/p');
  assert.equal(calls[0].args[1], 'notice');
  assert.match(calls[0].args[0], /tools[\\/]static-analysis[\\/]lint\.cjs$/);
  assert.equal(hook.noticeText('/p', () => ({ status: 1, stdout: 'x' }), () => true), '');
  assert.equal(hook.noticeText('/p', () => ({ error: new Error('t'), stdout: 'x' }), () => true), '');
  assert.equal(hook.noticeText('/p', () => undefined, () => true), '');
  assert.equal(hook.noticeText('/p', ok, () => false), '');
  assert.equal(hook.noticeText('', ok, () => true), '');
});

test('main non lancia mai', () => {
  const boom = () => { throw new Error('boom'); };
  assert.equal(hook.main('{}', { CLAUDE_PROJECT_DIR: '/p' }, boom), '');
  assert.equal(hook.main('x', {}, boom), '');
});

test('CLI: stampa il JSON con CLAUDE_PROJECT_DIR', () => {
  const root = project('Analisi statica: avviso di prova.');
  const run = runHook(root, '{}', { CLAUDE_PROJECT_DIR: root });
  assert.equal(run.status, 0, run.stderr);
  const out = JSON.parse(run.stdout);
  assert.equal(out.hookSpecificOutput.hookEventName, 'SessionStart');
  assert.ok(out.hookSpecificOutput.additionalContext.includes('Analisi statica: avviso di prova.'));
  assert.equal(run.stdout.trim().split('\n').length, 1);
});

test('CLI: senza CLAUDE_PROJECT_DIR usa il cwd dell\'evento', () => {
  const root = project('Avviso da cwd.');
  const other = tmpDir('lint-notice other-');
  const input = JSON.stringify({ hook_event_name: 'SessionStart', source: 'startup', cwd: root });
  const run = runHook(other, input);
  assert.equal(run.status, 0, run.stderr);
  assert.ok(JSON.parse(run.stdout).hookSpecificOutput.additionalContext.includes('Avviso da cwd.'));
});

test('CLI: silenzio e uscita 0 con lint.cjs assente, stdin non JSON o avviso vuoto', () => {
  const none = project(null);
  for (const [root, input, env] of [
    [none, '{}', { CLAUDE_PROJECT_DIR: none }],
    [none, 'x', {}],
    [none, '', {}],
    [project(''), '{}', {}],
  ]) {
    const e = env.CLAUDE_PROJECT_DIR ? env : { CLAUDE_PROJECT_DIR: root };
    const run = runHook(root, input, e);
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.stdout, '');
  }
});

test('CLI: lint.cjs che fallisce o scade lascia silenzio', () => {
  const root = tmpDir('lint-notice failing-');
  put(root, 'tools/static-analysis/lint.cjs', 'process.stdout.write("x"); process.exit(3);');
  const run = runHook(root, '{}', { CLAUDE_PROJECT_DIR: root });
  assert.equal(run.status, 0);
  assert.equal(run.stdout, '');
});

test('esempio di settings: seconda voce SessionStart con timeout 5', () => {
  const sample = JSON.parse(fs.readFileSync(path.join(real, '.claude/settings.routing.example.json'), 'utf8'));
  const groups = sample.hooks.SessionStart;
  assert.equal(groups.length, 2);
  assert.match(groups[0].hooks[0].args[0], /sync-dependencies\.cjs$/);
  assert.deepEqual(groups[1], {
    matcher: '^(startup|resume)$',
    hooks: [{ type: 'command', command: 'node', args: ['${CLAUDE_PROJECT_DIR}/.claude/hooks/lint-notice.cjs'], timeout: 5 }],
  });
});
