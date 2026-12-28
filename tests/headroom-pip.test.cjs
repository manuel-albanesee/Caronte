'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { sync, launcherPython } = require('../.claude/routing/dependencies.cjs');
const { headroomPaths } = require('../.claude/routing/caronte-home.cjs');

const win = process.platform === 'win32';
const temp = t => {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-hrpip-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const put = (file, content = '') => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, content); return file; };
const installArgs = (target, user) => ['-P', '-m', 'pip', '--disable-pip-version-check', 'install', ...(user ? ['--user'] : []),
  '--no-input', '--only-binary=headroom-ai', 'headroom-ai[proxy]==' + target];
const hintFor = file => 'installato con un altro gestore (' + file + '): aggiornalo con quello';
const tail = ' Chiudi le sessioni Headroom aperte e rilancia caronte update.';

// Headroom esterno con pip: interprete, launcher, exec e get finti, nessuna rete né pip reali.
function fake(t, { dir = 'bin', states, release = 'v0.46.0', versionOut = 'headroom, version 0.28.0', versionStatus = 0,
  install = { status: 0, stdout: '', stderr: '' }, onInstall, running = 0, launcher,
  uv = () => ({ status: 1, stdout: '', stderr: '' }) } = {}) {
  const home = temp(t);
  const python = put(path.join(home, dir, 'python'));
  const executable = put(path.join(home, dir, 'headroom'), launcher ?? '#!' + python + '\n');
  const queue = [...(states ?? [{ version: '0.28.0', installer: 'pip', user: false, direct: false }])];
  const calls = [];
  const exec = (exe, args, cwd) => {
    calls.push({ exe, args, cwd });
    if (exe === 'uv') return uv(args);
    if (exe === 'powershell') return running === 'fail' ? { status: 1, stdout: '', stderr: 'x' } : { status: 0, stdout: running + '\n' };
    if (exe === python && args[1] === '-c') {
      const state = queue.length > 1 ? queue.shift() : queue[0];
      return state === 'broken' ? { status: 0, stdout: 'non json' } : { status: 0, stdout: JSON.stringify(state) };
    }
    if (exe === python) {
      onInstall?.();
      return install;
    }
    if (exe === executable && args[0] === '--version') return !fs.existsSync(executable) ? { status: 1, stdout: '', stderr: '' } : { status: versionStatus, stdout: versionOut };
    return { status: 1, stdout: '', stderr: '' };
  };
  const get = async (repo, route) => {
    if (repo === 'headroomlabs-ai/headroom' && route === 'releases/latest') return { tag_name: release };
    throw Object.assign(Error('GitHub HTTP 404'), { status: 404 });
  };
  const run = async (apply, platform = process.platform, root = home) => (await sync(root, {
    cache: null, get, exec, platform, apply, env: { FSR_HOME: path.join(home, 'fsr') }, headroomExecutable: executable,
  })).headroomCli;
  return { home, python, executable, calls, run, get, exec };
}
const installs = fakeEnv => fakeEnv.calls.filter(call => call.exe === fakeEnv.python && call.args.includes('install'));
const pipless = fakeEnv => assert.deepEqual(installs(fakeEnv), []);

test('pip normale: installa la versione successiva con lo stesso interprete dalla cartella utente', async t => {
  const f = fake(t, { states: [{ version: '0.28.0', installer: 'pip', user: false, direct: false }, { version: '0.46.0', installer: 'pip', user: false, direct: false }] });
  assert.deepEqual(await f.run(['headroomCli']), { version: '0.46.0', changed: true });
  assert.deepEqual(installs(f).map(call => [call.exe, call.args, call.cwd]), [[f.python, installArgs('0.46.0', false), os.homedir()]]);
  const state = f.calls.find(call => call.exe === f.python && call.args[1] === '-c');
  assert.deepEqual([state.args[0], state.args[1], state.cwd], ['-P', '-c', os.homedir()]);
  assert.deepEqual(f.calls.filter(call => call.exe === f.executable).map(call => call.args), [['--version']]);
});

test('pip --user: --user segue subito install', async t => {
  const f = fake(t, { states: [{ version: '0.28.0', installer: 'pip', user: true, direct: false }, { version: '0.46.0', installer: 'pip', user: true, direct: false }] });
  assert.deepEqual(await f.run(['headroomCli']), { version: '0.46.0', changed: true });
  const args = installs(f)[0].args;
  assert.deepEqual(args, installArgs('0.46.0', true));
  assert.equal(args[args.indexOf('install') + 1], '--user');
});

test('pip --user nella cartella di uv: uv installato ma senza headroom-ai, si aggiorna con pip', async t => {
  const f = fake(t, {
    states: [{ version: '0.28.0', installer: 'pip', user: true, direct: false }, { version: '0.46.0', installer: 'pip', user: true, direct: false }],
    uv: args => {
      const replies = {
        'tool dir --bin': { status: 0, stdout: path.dirname(f.executable) + '\n', stderr: '' },
        'tool list': { status: 0, stdout: 'altro v1.0.0\n', stderr: '' },
      };
      return replies[args.join(' ')] ?? { status: 1, stdout: '', stderr: '' };
    },
  });
  assert.deepEqual(await f.run(['headroomCli'], 'linux'), { version: '0.46.0', changed: true });
  const uvCalls = f.calls.filter(call => call.exe === 'uv').map(call => call.args.join(' '));
  assert.deepEqual(uvCalls, ['tool dir --bin', 'tool list']);
  assert.ok(!uvCalls.some(call => call.includes('upgrade')));
  assert.deepEqual(installs(f).map(call => call.args), [installArgs('0.46.0', true)]);
});

test('solo verifica: pending senza installare', async t => {
  const f = fake(t);
  assert.deepEqual(await f.run([]), { version: '0.28.0', changed: false, pending: '0.46.0' });
  pipless(f);
});

test('già all’ultima versione: nessuna azione', async t => {
  const f = fake(t, { release: 'v0.28.0' });
  assert.deepEqual(await f.run(['headroomCli']), { version: '0.28.0', changed: false });
  pipless(f);
});

test('altri gestori e installazione diretta: solo un suggerimento, mai pip', async t => {
  const cases = [{ installer: 'uv', direct: false }, { installer: 'conda', direct: false }, { installer: 'pipx', direct: false }, { installer: 'pip', direct: true }];
  for (const extra of cases) {
    const f = fake(t, { states: [{ version: '0.28.0', user: false, ...extra }] });
    assert.deepEqual(await f.run(['headroomCli']), { version: '0.28.0', changed: false, pending: '0.46.0', hint: hintFor(f.executable) }, JSON.stringify(extra));
    pipless(f);
  }
  for (const output of ['headroom, version 0.28.0', 'headroom 0.28.0']) {
    const f = fake(t, { states: [{ version: '9.9.9', installer: 'uv', user: false, direct: false }], versionOut: output });
    assert.deepEqual(await f.run([]), { version: '0.28.0', changed: false, pending: '0.46.0', hint: hintFor(f.executable) }, output);
    pipless(f);
  }
});

test('launcher senza python o file mancante: stesso suggerimento; --version illeggibile o fallito: versione nulla', async t => {
  const noPython = fake(t, { launcher: '#!/bin/sh\necho ciao\n' });
  assert.deepEqual(await noPython.run(['headroomCli']), { version: '0.28.0', changed: false, pending: '0.46.0', hint: hintFor(noPython.executable) });
  pipless(noPython);
  const missing = fake(t);
  fs.rmSync(missing.executable);
  assert.deepEqual(await missing.run(['headroomCli']), { version: null, changed: false });
  const unreadable = fake(t, { launcher: 'niente', versionOut: 'boh' });
  assert.deepEqual(await unreadable.run(['headroomCli']), { version: null, changed: false });
  const failing = fake(t, { launcher: 'niente', versionStatus: 2 });
  assert.deepEqual(await failing.run(['headroomCli']), { version: null, changed: false });
  pipless(failing);
});

test('major diverso: errore e nessun pip', async t => {
  const f = fake(t, { release: 'v1.0.0' });
  assert.deepEqual(await f.run(['headroomCli']), { changed: false, error: 'Headroom 1.0.0 cambia major. In uso Headroom 0.28.0.' });
  pipless(f);
});

test('installazione fallita: errore con causa e comando manuale, percorso con spazi tra virgolette', async t => {
  for (const platform of ['linux', 'win32']) {
    const f = fake(t, { dir: 'con spazi/bin', install: { status: 1, stdout: '', stderr: 'riga\nERROR: boom\nERROR: no.\n' } });
    const manual = '"' + f.python + '" -P -m pip --disable-pip-version-check install --no-input --only-binary=headroom-ai "headroom-ai[proxy]==0.46.0"';
    assert.deepEqual(await f.run(['headroomCli'], platform), {
      version: '0.28.0', changed: false, pending: '0.46.0',
      error: 'Installazione Headroom 0.46.0 con pip non riuscita: ERROR: boom ERROR: no.' +
        ' Per farlo a mano, a sessioni Headroom chiuse: ' + (platform === 'win32' ? '& ' : '') + manual,
    }, platform);
  }
  const plain = fake(t, { install: { status: 3, stdout: '', stderr: '' } });
  const { error } = await plain.run(['headroomCli']);
  assert.ok(error.startsWith('Installazione Headroom 0.46.0 con pip non riuscita: codice 3. Per farlo a mano'), error);
  assert.ok(error.endsWith(' install --no-input --only-binary=headroom-ai "headroom-ai[proxy]==0.46.0"'), error);
});

test('pip riesce ma l’installazione non è verificabile', async t => {
  const old = { version: '0.28.0', installer: 'pip', user: false, direct: false };
  const fresh = { ...old, version: '0.46.0' };
  const expected = (f, reason, shown) => ({ version: shown, changed: false, pending: '0.46.0',
    error: 'Installazione Headroom 0.46.0 con pip non riuscita: ' + reason + '. Per farlo a mano, a sessioni Headroom chiuse: ' +
      f.python + ' -P -m pip --disable-pip-version-check install --no-input --only-binary=headroom-ai "headroom-ai[proxy]==0.46.0"' });
  const same = fake(t, { states: [old, old] });
  assert.deepEqual(await same.run(['headroomCli']), expected(same, 'versione installata 0.28.0', '0.28.0'));
  const noCli = fake(t, { states: [old, fresh], versionStatus: 1 });
  assert.deepEqual(await noCli.run(['headroomCli']), expected(noCli, 'versione installata 0.46.0', '0.46.0'));
  const unreadable = fake(t, { states: [old, 'broken'] });
  assert.deepEqual(await unreadable.run(['headroomCli']), expected(unreadable, 'versione installata non leggibile', '0.28.0'));
});

test('win32: installa solo se nessun processo Headroom è in uso; lo script PowerShell è esatto', async t => {
  const busy = tail;
  const old = { version: '0.28.0', installer: 'pip', user: false, direct: false };
  for (const [running, message] of [[2, 'Headroom è in uso da 2 processi: aggiornamento a 0.46.0 rimandato.'],
    ['fail', 'non è stato possibile verificare se Headroom è in uso: aggiornamento a 0.46.0 rimandato.']]) {
    const f = fake(t, { running });
    assert.deepEqual(await f.run(['headroomCli'], 'win32'), { version: '0.28.0', changed: false, pending: '0.46.0',
      error: message + busy + ' Per farlo a mano, a sessioni Headroom chiuse: ' + f.python +
        ' -P -m pip --disable-pip-version-check install --no-input --only-binary=headroom-ai "headroom-ai[proxy]==0.46.0"' });
    pipless(f);
  }
  const zero = fake(t, { dir: "o'brien/bin", running: 0, states: [old, { ...old, version: '0.46.0' }] });
  assert.deepEqual(await zero.run(['headroomCli'], 'win32'), { version: '0.46.0', changed: true });
  const query = zero.calls.filter(call => call.exe === 'powershell');
  const python = "($_.Name -like 'python*' -and $_.CommandLine -like '*headroom*')";
  assert.deepEqual(query.map(call => call.args), [['-NoProfile', '-NonInteractive', '-Command',
    "$p = '" + zero.executable.replace(/'/g, "''") + "'; @(Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -eq $p -or " + python + ' }).Count']]);
  assert.equal(installs(zero).length, 1);
  // Eseguibile che è già python: la condizione ExecutablePath non c'è.
  const bare = fake(t, { running: 0, states: [old, { ...old, version: '0.46.0' }] });
  const result = await sync(bare.home, { cache: null, get: bare.get, exec: bare.exec, platform: 'win32', apply: ['headroomCli'],
    env: { FSR_HOME: path.join(bare.home, 'fsr') }, headroomExecutable: bare.python });
  assert.deepEqual(result.headroomCli, { version: '0.46.0', changed: true });
  const script = bare.calls.find(call => call.exe === 'powershell').args[3];
  assert.equal(script, "$p = '" + bare.python.replace(/'/g, "''") + "'; @(Get-CimInstance Win32_Process | Where-Object { " + python + ' }).Count');
  assert.ok(!script.includes('ExecutablePath'));
  const unix = fake(t);
  await unix.run(['headroomCli'], 'linux');
  assert.ok(!unix.calls.some(call => call.exe === 'powershell'));
});

test('l’eseguibile nel venv di progetto non si tocca; una cartella simile sì', async t => {
  const f = fake(t);
  const venv = headroomPaths(f.home).venv;
  const inside = put(path.join(venv, 'bin', 'headroom'));
  const run = file => sync(f.home, { cache: null, get: f.get, exec: f.exec, platform: process.platform, apply: [],
    env: { FSR_HOME: path.join(f.home, 'fsr') }, headroomExecutable: file }).then(result => result.headroomCli);
  const before = f.calls.length;
  assert.deepEqual(await run(inside), { version: null, changed: false });
  assert.equal(f.calls.slice(before).length, 0);
  const beside = put(path.join(venv + '-old', 'bin', 'headroom'), '#!' + f.python + '\n');
  assert.deepEqual(await run(beside), { version: '0.28.0', changed: false, pending: '0.46.0' });
  assert.ok(f.calls.length > before);
});

test('launcherPython: script, binario con byte nulli, più #!, virgolette, nome non ASCII, env, inesistente, già python', t => {
  const dir = temp(t);
  const py = put(path.join(dir, 'è ü', 'python3.12' + (win ? '.exe' : '')));
  const other = put(path.join(dir, 'altro', 'python'));
  assert.equal(launcherPython(py), py);
  assert.equal(launcherPython(put(path.join(dir, 'a'), '#!' + py + '\nprint(1)\n')), py);
  assert.equal(launcherPython(put(path.join(dir, 'b'), Buffer.concat([Buffer.from('MZ\0\0\0\u0001\0\0', 'latin1'), Buffer.from('\0stub\0#!"' + py + '"\r\n', 'utf8')]))), py);
  assert.equal(launcherPython(put(path.join(dir, 'c'), '#!/non/esiste/python\n#!' + other + '\n#!/bin/sh\n')), other);
  assert.equal(launcherPython(put(path.join(dir, 'd'), '#!' + other + '\n#!' + py + '\n')), py);
  assert.equal(launcherPython(put(path.join(dir, 'e'), '#!"' + other + '"\n')), other);
  assert.equal(launcherPython(put(path.join(dir, 'f'), '#!/usr/bin/env python3\n')), null);
  assert.equal(launcherPython(put(path.join(dir, 'g'), '#!' + path.join(dir, 'manca', 'python') + '\n')), null);
  assert.equal(launcherPython(path.join(dir, 'assente')), null);
  assert.equal(launcherPython(py), py);
});

// Lo script di stato vero, eseguito da Python, su un finto pacchetto installato in un venv.
const probe = spawnSync('python3', ['-P', '-c', 'print(1)'], { encoding: 'utf8' });
const realOk = probe.status === 0 && probe.stdout.trim() === '1';
test('script di stato reale con python3', { skip: !realOk && 'python3 assente o senza -P' }, async t => {
  const get = async (repo, route) => {
    if (route === 'releases/latest') return { tag_name: 'v0.46.0' };
    throw Object.assign(Error('GitHub HTTP 404'), { status: 404 });
  };
  const build = (name, { installer = 'pip', direct = false, pipx = false } = {}) => {
    const root = temp(t);
    const venv = path.join(root, 'venv');
    const made = spawnSync('python3', ['-m', 'venv', '--without-pip', venv], { encoding: 'utf8' });
    assert.equal(made.status, 0, made.stderr);
    const python = path.join(venv, win ? 'Scripts' : 'bin', win ? 'python.exe' : 'python');
    const lib = spawnSync(python, ['-c', 'import sysconfig;print(sysconfig.get_paths()["purelib"])'], { encoding: 'utf8' }).stdout.trim();
    const info = path.join(lib, 'headroom_ai-0.28.0.dist-info');
    put(path.join(info, 'METADATA'), 'Metadata-Version: 2.1\nName: headroom-ai\nVersion: 0.28.0\n');
    put(path.join(info, 'INSTALLER'), installer + '\n');
    put(path.join(info, 'RECORD'));
    if (direct) put(path.join(info, 'direct_url.json'), '{"url":"file:///x"}');
    if (pipx) put(path.join(venv, 'pipx_metadata.json'), '{}');
    const calls = [];
    const exec = (exe, args, cwd, timeout) => {
      calls.push([exe, args]);
      if (exe === 'uv') return { status: 1, stdout: '', stderr: '' };
      if (args[0] === '--version') return { status: 0, stdout: 'headroom 0.28.0' };
      return spawnSync(exe, args, { cwd, encoding: 'utf8', timeout });
    };
    return { python, root, calls, run: () => sync(root, { cache: null, get, exec, apply: [], env: { FSR_HOME: path.join(root, 'fsr') }, headroomExecutable: python }).then(r => r.headroomCli), name };
  };
  const pip = build('pip');
  assert.deepEqual(await pip.run(), { version: '0.28.0', changed: false, pending: '0.46.0' });
  assert.ok(!pip.calls.some(call => call[1].includes('install')));
  for (const options of [{ installer: 'uv' }, { direct: true }, { pipx: true }]) {
    const other = build('x', options);
    assert.deepEqual(await other.run(), { version: '0.28.0', changed: false, pending: '0.46.0', hint: hintFor(other.python) }, JSON.stringify(options));
  }
});
