const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { spawnSync } = require('node:child_process');
const setup = require('../headroom-setup.cjs');
const { tempDir, put } = require('./helpers/formal-lab.cjs');

const kit = path.resolve(__dirname, '..');
const help028 = 'Options:\n  --verbose  Verbose\n  --no-context-tool, --no-rtk  Skip CLI context-tool setup\n';
const helpOld = 'Options:\n  --verbose  Verbose\n  --context-tool  Select tool\n';
const ok = stdout => ({ status: 0, stdout, stderr: '' });
const exe = '/opt/headroom';
function recorder(result) {
  const calls = [];
  const run = (root, executable, args, timeout) => { calls.push({ root, executable, args, timeout }); return result; };
  return { calls, run };
}
function launch(args, result, { entry = [], env = {} } = {}) {
  const { calls, run } = recorder(result);
  const logs = [];
  const out = setup.headroomLaunchArgs('/r', exe, entry, args, env, { run, log: m => logs.push(m) });
  return { out, calls, logs };
}

test('T1: aiuto 0.28 aggiunge --no-rtk dopo wrap claude con una sola prova', () => {
  const { out, calls, logs } = launch(['--verbose'], ok(help028));
  assert.deepEqual(out, ['wrap', 'claude', '--no-rtk', '--verbose']);
  assert.deepEqual(calls, [{ root: '/r', executable: exe, args: ['wrap', 'claude', '--help'], timeout: 10000 }]);
  assert.deepEqual(logs, []);
});

test('T2: aiuto senza opzione o con solo --no-rtk dentro una parola: invariato e muto', () => {
  for (const text of [helpOld, 'x--no-rtk\n', '--no-rtkx\n', '']) {
    const { out, logs } = launch(['--verbose'], ok(text));
    assert.deepEqual(out, ['wrap', 'claude', '--verbose']);
    assert.deepEqual(logs, []);
  }
  assert.equal(setup.supportsNoRtk({ status: 0, stdout: '', stderr: 'a\n  --no-rtk  x' }), true);
  assert.equal(setup.supportsNoRtk({ status: 0, stdout: help028, error: Error('x') }), false);
  assert.equal(setup.supportsNoRtk({ status: 1, stdout: help028, stderr: '' }), false);
  assert.equal(setup.supportsNoRtk({ status: 0 }), false);
});

test('T3: una scelta già fatta prima di -- evita la prova', () => {
  for (const option of ['--no-context-tool', '--no-rtk', '--context-tool', '--context-tool=lean-ctx']) {
    const { out, calls } = launch([option, '--verbose'], ok(help028));
    assert.deepEqual(out, ['wrap', 'claude', option, '--verbose']);
    assert.deepEqual(calls, []);
  }
  const dashed = launch(['--no-rtk', '--', 'x'], ok(help028));
  assert.deepEqual(dashed.out, ['wrap', 'claude', '--no-rtk', '--', 'x']);
  assert.deepEqual(dashed.calls, []);
});

test('T4: quello che segue -- non conta', () => {
  const { out } = launch(['-r', '--', '--no-rtk'], ok(help028));
  assert.deepEqual(out, ['wrap', 'claude', '--no-rtk', '-r', '--', '--no-rtk']);
  const second = launch(['--', '--context-tool'], ok(help028));
  assert.deepEqual(second.out, ['wrap', 'claude', '--no-rtk', '--', '--context-tool']);
});

test('T5: HEADROOM_CONTEXT_TOOL decide la prova', () => {
  const custom = launch(['-r'], ok(help028), { env: { HEADROOM_CONTEXT_TOOL: 'lean-ctx' } });
  assert.deepEqual(custom.out, ['wrap', 'claude', '-r']);
  assert.deepEqual(custom.calls, []);
  for (const value of ['rtk', 'RTK', '', undefined]) {
    const { out, calls } = launch(['-r'], ok(help028), { env: { HEADROOM_CONTEXT_TOOL: value } });
    assert.deepEqual(out, ['wrap', 'claude', '--no-rtk', '-r']);
    assert.equal(calls.length, 1);
  }
  assert.equal(setup.needsContextGuard([], { HEADROOM_CONTEXT_TOOL: 'x' }), false);
  assert.equal(setup.needsContextGuard(['--context-tool'], {}), false);
  assert.equal(setup.needsContextGuard([], {}), true);
});

test('T6: con l’interprete Python la prova e l’avvio hanno pythonEntry davanti', () => {
  const { out, calls } = launch(['--verbose'], ok(help028), { entry: setup.pythonEntry });
  assert.deepEqual(calls[0].args, [...setup.pythonEntry, 'wrap', 'claude', '--help']);
  assert.deepEqual(out, [...setup.pythonEntry, 'wrap', 'claude', '--no-rtk', '--verbose']);
});

test('T7: una prova fallita non blocca e scrive una riga', () => {
  const cases = [
    [{ status: 2, stdout: '', stderr: 'boom\n' }, 'boom'],
    [{ status: null, error: Object.assign(Error('spawnSync x ETIMEDOUT'), { code: 'ETIMEDOUT' }) }, 'spawnSync x ETIMEDOUT'],
    [{ status: null, error: Object.assign(Error('spawnSync x EACCES'), { code: 'EACCES' }) }, 'spawnSync x EACCES'],
    [{ status: 3, stdout: help028, stderr: '' }, 'codice 3'],
  ];
  for (const [result, reason] of cases) {
    const { out, logs } = launch(['--verbose'], result);
    assert.deepEqual(out, ['wrap', 'claude', '--verbose']);
    assert.deepEqual(logs, ['Caronte | Aiuto di Headroom non disponibile (' + reason + '): avvio senza --no-rtk.']);
  }
});

const win = process.platform === 'win32';
function fakeHeadroom(t, dir) {
  const js = [
    'require("node:fs").appendFileSync("calls", JSON.stringify(process.argv.slice(2)) + "\\n");',
    'if (process.argv.includes("--help")) { console.log("  --no-context-tool, --no-rtk  Skip CLI context-tool setup"); process.exitCode = 0; } else process.exitCode = 23;',
    '',
  ].join('\n');
  const file = path.join(dir, 'bin', 'headroom' + (win ? '.exe' : ''));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!win) {
    fs.writeFileSync(file, '#!/usr/bin/env node\n' + js);
    fs.chmodSync(file, 0o755);
    return file;
  }
  const source = path.join(dir, 'stub.cs');
  fs.writeFileSync(source, fs.readFileSync(path.join(__dirname, 'fixtures', 'stub.cs'), 'utf8').replaceAll('__NODE__', JSON.stringify(process.execPath)));
  const csc = path.join(process.env.SystemRoot || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  assert.equal(spawnSync(csc, ['/nologo', '/target:exe', '/out:' + file, source], { encoding: 'utf8' }).status, 0);
  fs.writeFileSync(file + '.js', js);
  // Stesso criterio di routing: Windows può bloccare gli eseguibili non firmati.
  if (spawnSync(file, ['--help'], { windowsHide: true, cwd: dir }).error) return null;
  // La prova non conta tra le chiamate.
  fs.rmSync(path.join(dir, 'calls'), { force: true });
  return file;
}

test('T8: caronte start vero passa --no-rtk con un Headroom 0.28', t => {
  const root = tempDir(t);
  const file = fakeHeadroom(t, root);
  if (!file) return t.skip('Windows blocca gli eseguibili non firmati su questa macchina.');
  put(root, '.claude/settings.local.json', { env: { CARONTE_HEADROOM_PATH: file } });
  const env = { ...process.env, UV_TOOL_DIR: path.join(root, 'uv'), PATH: path.dirname(file) + path.delimiter + process.env.PATH };
  delete env.HEADROOM_CONTEXT_TOOL;
  const result = spawnSync(process.execPath, [path.join(kit, 'caronte.cjs'), 'start', '--verbose'], { cwd: root, encoding: 'utf8', env });
  assert.equal(result.status, 23, result.stderr);
  const lines = fs.readFileSync(path.join(root, 'calls'), 'utf8').trim().split('\n');
  assert.deepEqual(lines, ['["--version"]', '["wrap","claude","--help"]', '["wrap","claude","--no-rtk","--verbose"]']);
});

function fakeDeps(root, events, over = {}) {
  const child = new EventEmitter();
  const deps = {
    hasGit: () => true,
    updateProject: () => { events.push('update'); return null; },
    repairManagedEccRuntime: () => { events.push('ecc'); return false; },
    startSync: async (r, e) => { events.push('sync:' + e); return {}; },
    showLogo: async () => { events.push('logo'); },
    run: () => { events.push('probe'); return ok(help028); },
    spawn: (e, args, options) => { events.push('spawn'); deps.spawned = { e, args, options }; return child; },
    log: m => events.push('log:' + m),
    ...over,
  };
  return { deps, child };
}
function localHeadroom(t) {
  const root = tempDir(t);
  const file = path.join(root, 'headroom');
  fs.writeFileSync(file, '');
  put(root, '.claude/settings.local.json', { env: { CARONTE_HEADROOM_PATH: file } });
  return { root, file };
}
test('T9: startHeadroom rispetta l’ordine e i messaggi', async t => {
  const { root, file } = localHeadroom(t);
  const events = [];
  const { deps } = fakeDeps(root, events, {
    updateProject: () => { events.push('update'); return { revision: 'a'.repeat(40) }; },
    repairManagedEccRuntime: () => { events.push('ecc'); return true; },
  });
  const child = await setup.startHeadroom(root, ['--verbose'], deps);
  assert.equal(typeof child.once, 'function');
  assert.deepEqual(events, [
    'update', 'log:Caronte | Caronte aggiornato alla revisione ' + 'a'.repeat(12) + '.',
    'ecc', 'log:Caronte | Ripristinate le dipendenze Node di ECC.',
    'sync:' + file, 'logo', 'log:Caronte | Avvio Headroom da ' + file, 'probe', 'spawn',
  ]);
  assert.equal(deps.spawned.e, file);
  assert.deepEqual(deps.spawned.args, ['wrap', 'claude', '--no-rtk', '--verbose']);
  assert.equal(deps.spawned.options.stdio, 'inherit');
  assert.equal(deps.spawned.options.env.HEADROOM_CODE_MEMORY, 'none');
});

test('T9: senza .git niente aggiornamento; doppio --headroom-python; eseguibile assente', async t => {
  const { root } = localHeadroom(t);
  const events = [];
  const { deps } = fakeDeps(root, events, { hasGit: () => false });
  await setup.startHeadroom(root, [], deps);
  assert.equal(events.includes('update'), false);
  await assert.rejects(setup.startHeadroom(root, ['--headroom-python', '--headroom-python=/x'], deps), { message: 'Usa --headroom-python una sola volta.' });
  const empty = tempDir(t);
  const saved = process.env.PATH;
  const home = process.env.HOME;
  const savedHeadroom = process.env.CARONTE_HEADROOM_PATH;
  process.env.PATH = empty;
  process.env.HOME = empty;
  try {
    delete process.env.CARONTE_HEADROOM_PATH;
    await assert.rejects(setup.startHeadroom(empty, [], fakeDeps(empty, []).deps), { message: 'Headroom assente. Esegui caronte install-project nella root del progetto.' });
    put(empty, '.claude/settings.local.json', { env: { CARONTE_HEADROOM_PATH: '' } });
    process.env.CARONTE_HEADROOM_PATH = localHeadroom(t).file;
    const none = fakeDeps(empty, []);
    await assert.rejects(setup.startHeadroom(empty, [], none.deps), { message: 'Headroom assente. Esegui caronte install-project nella root del progetto.' });
  } finally {
    process.env.PATH = saved;
    process.env.HOME = home;
    if (savedHeadroom === undefined) delete process.env.CARONTE_HEADROOM_PATH; else process.env.CARONTE_HEADROOM_PATH = savedHeadroom;
  }
});

test('T9: errore di startSync registrato e avvio che continua; stato di sync riportato', async t => {
  const { root } = localHeadroom(t);
  const events = [];
  const { deps } = fakeDeps(root, events, { startSync: async () => { throw Error('rete'); } });
  await setup.startHeadroom(root, [], deps);
  assert.ok(events.includes('log:Caronte | Aggiornamento delle dipendenze non riuscito: rete'));
  assert.equal(events.at(-1), 'spawn');
  const logs = [];
  setup.reportSync({ fsr: { version: '1.0.0', changed: true }, headroom: { version: '2.0.0' }, rtk: { changed: true }, ecc: { version: '3', pending: '4' } }, m => logs.push(m));
  assert.equal(logs.length, 2);
  assert.match(logs[0], /^Caronte \| .*1\.0\.0/);
  assert.match(logs[1], /^Caronte \| .*3/);
});

test('T9: python, close ed error del figlio, exitCodeFor', async t => {
  const { root, file } = localHeadroom(t);
  const events = [];
  const { deps, child } = fakeDeps(root, events);
  const saved = process.exitCode;
  t.after(() => { process.exitCode = saved; });
  await setup.startHeadroom(root, ['--headroom-python=' + file, '--verbose'], deps);
  assert.deepEqual(deps.spawned.args, [...setup.pythonEntry, 'wrap', 'claude', '--no-rtk', '--verbose']);
  assert.ok(events.includes('log:Caronte | Avvio Headroom tramite Python da ' + file));
  assert.ok(events.includes('sync:' + file));
  child.emit('error', Error('nope'));
  assert.equal(events.at(-1), 'log:Caronte | Avvio di Headroom fallito: nope');
  child.emit('close', 23, null);
  assert.equal(process.exitCode, 23);
  assert.equal(setup.exitCodeFor(23, null), 23);
  assert.equal(setup.exitCodeFor(0, null), 0);
  assert.equal(setup.exitCodeFor(-1, null), 1);
  assert.equal(setup.exitCodeFor(null, 'SIGINT'), 130);
  assert.equal(setup.exitCodeFor(null, 'SIGNOPE'), 128);
  assert.equal(setup.exitCodeFor(null, null), 1);
});

test('T9: splitPythonOption e launchEnvironment', t => {
  assert.deepEqual(setup.splitPythonOption(['-a', '--', '--headroom-python']), { args: ['-a', '--', '--headroom-python'], wrapOptions: ['-a'], pythonOption: undefined });
  assert.deepEqual(setup.splitPythonOption(['-a', '--headroom-python', '--', 'x']), { args: ['-a', '--', 'x'], wrapOptions: ['-a', '--headroom-python'], pythonOption: true });
  assert.deepEqual(setup.splitPythonOption(['--headroom-python=/p', 'b']), { args: ['b'], wrapOptions: ['--headroom-python=/p', 'b'], pythonOption: '/p' });
  const root = tempDir(t);
  const rtk = path.join(root, 'rtkdir', 'rtk');
  put(root, 'rtkdir/rtk', '');
  const settings = { env: { CARONTE_RTK_EXECUTABLE: rtk } };
  const env = setup.launchEnvironment(root, settings, [], { PATH: '/usr/bin' });
  assert.equal(env.HEADROOM_CODE_MEMORY, 'none');
  assert.equal(env.PATH, '/usr/bin');
  assert.equal(env.FSR_HOME, path.join(root, '.caronte', '.fsr'));
  assert.equal(env.HEADROOM_CONFIG_DIR, path.join(root, '.caronte', '.headroom', 'config'));
  assert.equal(env.HEADROOM_WORKSPACE_DIR, path.join(root, '.caronte', '.headroom', 'workspace'));
  for (const tool of ['rtk', ' RTK ']) assert.equal('HEADROOM_CONTEXT_TOOL' in setup.launchEnvironment(root, {}, [], { HEADROOM_CONTEXT_TOOL: tool }), false, tool);
  assert.equal(setup.launchEnvironment(root, {}, [], { HEADROOM_CONTEXT_TOOL: 'lean-ctx' }).HEADROOM_CONTEXT_TOOL, 'lean-ctx');
  const kept = setup.launchEnvironment(root, {}, ['--code-memory=serena'], { Path: 'x', HEADROOM_CODE_MEMORY: 'serena' });
  assert.equal(kept.HEADROOM_CODE_MEMORY, 'serena');
  assert.equal(kept.Path, 'x');
  assert.equal(setup.launchEnvironment(root, { env: { CARONTE_RTK_EXECUTABLE: 'relativo' } }, [], { PATH: 'p' }).PATH, 'p');
  assert.deepEqual(setup.splitPythonOption(['--', '--headroom-python']), { args: ['--', '--headroom-python'], wrapOptions: [], pythonOption: undefined });
  assert.equal(typeof setup.startDependencies().run, 'function');
});

test('selectHeadroom: percorso salvato, ambiente, altrimenti null con PATH e casa vuoti', t => {
  const root = tempDir(t);
  const saved = put(root, 'saved/headroom', '');
  const fromEnv = put(root, 'envdir/headroom', '');
  put(root, '.claude/settings.local.json', JSON.stringify({ env: { CARONTE_HEADROOM_PATH: saved } }));
  const keys = ['PATH', 'HOME', 'USERPROFILE', 'CARONTE_HEADROOM_PATH'];
  const original = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  t.after(() => { for (const key of keys) { if (original[key] === undefined) delete process.env[key]; else process.env[key] = original[key]; } });
  const empty = tempDir(t);
  process.env.PATH = '';
  process.env.HOME = empty;
  if (process.platform === 'win32') process.env.USERPROFILE = empty;
  process.env.CARONTE_HEADROOM_PATH = fromEnv;
  assert.equal(setup.selectHeadroom(root), path.resolve(root, saved));
  fs.rmSync(path.join(root, '.claude', 'settings.local.json'));
  assert.equal(setup.selectHeadroom(root), path.resolve(root, fromEnv));
  delete process.env.CARONTE_HEADROOM_PATH;
  assert.equal(setup.selectHeadroom(root), null);
});
