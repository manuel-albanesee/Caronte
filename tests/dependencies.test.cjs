'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { sync, startSync, sessionApply } = require('../.claude/routing/dependencies.cjs');
const { planFsr } = require('../fsr-setup.cjs');

const temp = t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-deps-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const win = process.platform === 'win32';
const pythonIn = venv => path.join(venv, win ? 'Scripts/python.exe' : 'bin/python');
const touch = file => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, ''); };
const blob = text => {
  const bytes = Buffer.from(text);
  return { type: 'file', encoding: 'base64', content: bytes.toString('base64'),
    sha: createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex') };
};
// ECC fuori gioco: nessuna cache Git.
const quiet = { cache: null };

test('la SessionStart applica solo ECC; FastSkillRetrieval e Headroom sono segnalati', async t => {
  assert.deepEqual(sessionApply, ['ecc']);
  // Senza apply la verifica non lancia mai un gestore pacchetti.
  const exec = name => { throw Error('nessuna installazione attesa: ' + name); };
  const get = async () => { throw Object.assign(Error('GitHub HTTP 404'), { status: 404 }); };
  const result = await sync(temp(t), { ...quiet, get, exec, env: { FSR_HOME: temp(t) }, apply: [], platform: 'win32' });
  assert.equal(result.rtk, undefined);
});

test('FastSkillRetrieval senza release segue il ramo predefinito, solo in avanti, e reinstalla con caronte update', async t => {
  const home = temp(t);
  const venv = path.join(home, 'venv');
  touch(pythonIn(venv));
  const old = 'a'.repeat(40), next = 'b'.repeat(40);
  fs.writeFileSync(path.join(venv, 'caronte-fsr-revision'), old + '\n');
  let comparison = 'ahead', pyVersion = '0.3.0', major = '0.4.0';
  const calls = [];
  const exec = (exe, args) => {
    calls.push(args);
    if (args.includes('pip')) return { status: 0, stdout: '', stderr: '' };
    if (args.at(-1).includes('fastskillretrieval")')) return { status: 0, stdout: pyVersion + '\n' };
    return { status: 0, stdout: '' };
  };
  const get = async (repo, route) => {
    if (!repo.endsWith('FastSkillRetrieval')) throw Object.assign(Error('GitHub HTTP 404'), { status: 404 });
    if (route === 'releases/latest') throw Object.assign(Error('GitHub HTTP 404'), { status: 404 });
    if (route === '') return { default_branch: 'main' };
    if (route === 'commits/main') return { sha: next };
    if (route.startsWith('compare/')) { assert.equal(route, 'compare/' + old + '...' + next); return { status: comparison }; }
    if (route === 'contents/pyproject.toml?ref=' + next) return blob('[project]\nname = "fastskillretrieval"\nversion = "' + major + '"\n');
    throw Error('rotta inattesa ' + route);
  };
  const env = { FSR_HOME: home };
  const root = temp(t);
  const checked = await sync(root, { ...quiet, get, exec, env });
  assert.deepEqual(checked.fsr, { version: '0.3.0', revision: old, changed: false, pending: '0.4.0 (bbbbbbbbbbbb)' });
  assert.ok(!calls.some(args => args.includes('pip')), 'la sola verifica non installa');
  const applied = await sync(root, { ...quiet, get, exec, env, apply: ['fsr'] });
  assert.deepEqual(applied.fsr, { version: '0.3.0', revision: next, changed: true });
  const pip = calls.find(args => args.includes('pip'));
  assert.ok(pip.includes('git+https://github.com/manuel-albanesee/FastSkillRetrieval.git@' + next));
  assert.ok(pip.includes('--force-reinstall') && pip.includes('--no-deps'));
  assert.equal(fs.readFileSync(path.join(venv, 'caronte-fsr-revision'), 'utf8').trim(), next);
  // L'installer non riporta indietro una revisione successiva a quella fissata.
  assert.equal(planFsr({ env, run: () => ({ status: 0 }) }).report.revision, next);
  // Revisione divergente, ramo indietro o cambio di major: resta la copia in uso.
  fs.writeFileSync(path.join(venv, 'caronte-fsr-revision'), old + '\n');
  comparison = 'diverged';
  assert.match((await sync(root, { ...quiet, get, exec, env, apply: ['fsr'] })).fsr.error, /non precede main/);
  comparison = 'behind';
  assert.equal((await sync(root, { ...quiet, get, exec, env, apply: ['fsr'] })).fsr.changed, false);
  comparison = 'ahead'; major = '1.0.0';
  assert.match((await sync(root, { ...quiet, get, exec, env, apply: ['fsr'] })).fsr.error, /cambia major/);
  assert.equal(fs.readFileSync(path.join(venv, 'caronte-fsr-revision'), 'utf8').trim(), old);
  // Senza FastSkillRetrieval installato non fa nulla.
  assert.deepEqual((await sync(root, { ...quiet, get, exec, env: { FSR_HOME: temp(t) } })).fsr, { version: null, changed: false });
});

test('Headroom del progetto: release stabile, stessa major, installazione verificata con caronte update', async t => {
  const root = temp(t);
  const venv = path.join(root, '.caronte', '.headroom', '.venv');
  touch(pythonIn(venv));
  let installed = '0.44.0', pipStatus = 0, release = 'v0.45.0';
  const calls = [];
  const exec = (exe, args) => {
    calls.push([exe, ...args]);
    if (args.includes('pip')) { if (pipStatus === 0) installed = args.at(-1).split('==')[1]; return { status: pipStatus, stderr: 'file in uso' }; }
    if (args.at(-1).includes('headroom-ai")')) return { status: 0, stdout: installed + '\n' };
    return { status: 0, stdout: 'headroom ' + installed };
  };
  const get = async (repo, route) => {
    if (repo === 'headroomlabs-ai/headroom' && route === 'releases/latest') return { tag_name: release };
    throw Object.assign(Error('GitHub HTTP 404'), { status: 404 });
  };
  const env = { FSR_HOME: temp(t) };
  assert.deepEqual((await sync(root, { ...quiet, get, exec, env, platform: process.platform })).headroom,
    { version: '0.44.0', changed: false, pending: '0.45.0' });
  pipStatus = 1;
  const failed = (await sync(root, { ...quiet, get, exec, env, platform: process.platform, apply: ['headroom'] })).headroom;
  assert.match(failed.error, /fallita: file in uso.*caronte start/);
  assert.equal(failed.version, '0.44.0');
  pipStatus = 0;
  assert.deepEqual((await sync(root, { ...quiet, get, exec, env, platform: process.platform, apply: ['headroom'] })).headroom,
    { version: '0.45.0', changed: true });
  assert.ok(calls.some(call => call.includes('headroom-ai[proxy]==0.45.0') && call.includes('--only-binary=headroom-ai')));
  release = 'v1.0.0';
  assert.match((await sync(root, { ...quiet, get, exec, env, platform: process.platform })).headroom.error, /cambia major/);
  // Senza runtime del progetto (CLI esterna o assente) Headroom non è gestito qui.
  assert.deepEqual((await sync(temp(t), { ...quiet, get, exec, env })).headroom, { version: null, changed: false });
});

test('caronte update rifiuta un progetto senza installazione e opzioni sconosciute; l’aiuto lo documenta', t => {
  const cli = path.join(__dirname, '..', 'caronte.cjs');
  const run = (args, cwd) => spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8', windowsHide: true });
  const help = run(['--help'], temp(t));
  assert.match(help.stdout, /caronte update\n/);
  assert.match(help.stdout, /FastSkillRetrieval, and the project Headroom runtime/);
  const empty = run(['update'], temp(t));
  assert.equal(empty.status, 1);
  assert.match(empty.stderr, /Caronte non è installato in .*caronte install-project/);
  assert.match(run(['update', '--force'], temp(t)).stderr, /non accetta opzioni/);
});

// CLI Headroom installata con uv: exec e get finti, nessuna rete né uv reali.
function uvFake(t, { installed = '0.44.0', upgradeStatus = 0, release = 'v0.45.0', running = 0, queryFails = false,
  after, toolDir, binDir, powershell } = {}) {
  const bin = temp(t), tools = temp(t);
  const state = { installed, calls: [] };
  const exec = (exe, args) => {
    state.calls.push([exe, ...args]);
    if (exe === 'powershell' && powershell) return powershell;
    if (exe === 'powershell') return queryFails ? { status: 1, stdout: '', stderr: 'errore' } : { status: 0, stdout: String(running) + '\n' };
    if (exe !== 'uv') return { status: 1, stdout: '', stderr: '' };
    const line = args.join(' ');
    if (line === 'tool list' && state.installed === null) return { status: 0, stdout: '' };
    if (line === 'tool list') return { status: 0, stdout: 'headroom-ai v' + state.installed + '\n- headroom\n' };
    if (line === 'tool dir --bin' && binDir) return binDir;
    if (line === 'tool dir' && toolDir) return toolDir;
    if (line === 'tool dir --bin') return { status: 0, stdout: bin + '\n' };
    if (line === 'tool dir') return { status: 0, stdout: tools + '\n' };
    if (line === 'tool upgrade headroom-ai') {
      if (upgradeStatus === 0) state.installed = after === undefined ? release.slice(1) : after;
      return { status: upgradeStatus, stdout: '', stderr: 'file in uso' };
    }
    return { status: 1, stdout: '', stderr: '' };
  };
  const get = async (repo, route) => {
    if (repo === 'headroomlabs-ai/headroom' && route === 'releases/latest') return { tag_name: release };
    throw Object.assign(Error('GitHub HTTP 404'), { status: 404 });
  };
  const upgraded = () => state.calls.some(call => call.join(' ') === 'uv tool upgrade headroom-ai');
  return { bin, tools, exec, get, state, upgraded, cli: path.join(bin, win ? 'headroom.exe' : 'headroom') };
}
const uvOptions = (fake, t, platform = process.platform) => ({ get: fake.get, exec: fake.exec, env: { FSR_HOME: temp(t) }, platform });

test('startSync aggiorna la CLI Headroom installata con uv', async t => {
  const fake = uvFake(t);
  const result = await startSync(temp(t), fake.cli, uvOptions(fake, t));
  assert.deepEqual(result.headroomCli, { version: '0.45.0', changed: true });
  assert.ok(fake.upgraded());
});

test('startSync riconosce l’interprete sotto la cartella dei tool uv', async t => {
  const fake = uvFake(t);
  const python = path.join(fake.tools, 'headroom-ai', win ? 'Scripts' : 'bin', win ? 'python.exe' : 'python');
  const result = await startSync(temp(t), python, uvOptions(fake, t));
  assert.deepEqual(result.headroomCli, { version: '0.45.0', changed: true });
  assert.ok(fake.upgraded());
});

test('startSync non tocca un eseguibile non gestito da uv', async t => {
  const fake = uvFake(t);
  const other = path.join(temp(t), win ? 'headroom.exe' : 'headroom');
  const result = await startSync(temp(t), other, uvOptions(fake, t));
  assert.deepEqual(result.headroomCli, { version: null, changed: false });
  assert.ok(!fake.upgraded());
});

test('startSync rifiuta il cambio di major della CLI uv senza aggiornarla', async t => {
  const fake = uvFake(t, { release: 'v1.0.0' });
  const result = await startSync(temp(t), fake.cli, uvOptions(fake, t));
  assert.match(result.headroomCli.error, /cambia major/);
  assert.equal(result.headroomCli.changed, false);
  assert.ok(!fake.upgraded());
});

test('startSync segnala un upgrade uv fallito e mantiene la versione in uso', async t => {
  const fake = uvFake(t, { upgradeStatus: 1 });
  const result = await startSync(temp(t), fake.cli, uvOptions(fake, t));
  assert.equal(result.headroomCli.changed, false);
  assert.equal(result.headroomCli.version, '0.44.0');
  assert.equal(result.headroomCli.pending, '0.45.0');
  assert.match(result.headroomCli.error, /Aggiornamento di Headroom con uv non riuscito/);
  assert.ok(result.headroomCli.error.includes('uv tool upgrade --reinstall headroom-ai'));
  assert.ok(fake.upgraded());
});

// Su Windows l'upgrade con processi Headroom attivi danneggia l'ambiente uv: va rimandato.
test('startSync rimanda l’upgrade uv se Headroom è in uso (win32)', async t => {
  const fake = uvFake(t, { running: 2 });
  const result = await startSync(temp(t), path.join(fake.bin, 'headroom.exe'), uvOptions(fake, t, 'win32'));
  assert.ok(!fake.upgraded());
  assert.equal(result.headroomCli.changed, false);
  assert.equal(result.headroomCli.version, '0.44.0');
  assert.equal(result.headroomCli.pending, '0.45.0');
  assert.match(result.headroomCli.error, /in uso da 2 processi/);
});

test('startSync rimanda l’upgrade uv se non verifica i processi Headroom (win32)', async t => {
  const fake = uvFake(t, { queryFails: true });
  const result = await startSync(temp(t), path.join(fake.bin, 'headroom.exe'), uvOptions(fake, t, 'win32'));
  assert.ok(!fake.upgraded());
  assert.equal(result.headroomCli.changed, false);
  assert.match(result.headroomCli.error, /non è stato possibile verificare/);
});

test('startSync aggiorna la CLI uv senza processi attivi e controlla la cartella del tool (win32)', async t => {
  const fake = uvFake(t, { running: 0 });
  const result = await startSync(temp(t), path.join(fake.bin, 'headroom.exe'), uvOptions(fake, t, 'win32'));
  assert.deepEqual(result.headroomCli, { version: '0.45.0', changed: true });
  assert.ok(fake.upgraded());
  const query = fake.state.calls.find(call => call[0] === 'powershell');
  assert.ok(query.at(-1).includes(path.win32.join(fake.tools, 'headroom-ai') + '\\'));
});

test('startSync non interroga powershell fuori da Windows', async t => {
  const fake = uvFake(t);
  const result = await startSync(temp(t), path.join(fake.bin, 'headroom'), uvOptions(fake, t, 'linux'));
  assert.ok(!fake.state.calls.some(call => call[0] === 'powershell'));
  assert.deepEqual(result.headroomCli, { version: '0.45.0', changed: true });
  assert.ok(fake.upgraded());
});

test('startSync applica FastSkillRetrieval', async t => {
  const home = temp(t);
  const venv = path.join(home, 'venv');
  touch(pythonIn(venv));
  const old = 'a'.repeat(40), next = 'b'.repeat(40);
  fs.writeFileSync(path.join(venv, 'caronte-fsr-revision'), old + '\n');
  const calls = [];
  const exec = (exe, args) => {
    calls.push([exe, ...args]);
    if (args.includes('pip')) return { status: 0, stdout: '', stderr: '' };
    if (args.at(-1).includes('fastskillretrieval")')) return { status: 0, stdout: '0.3.0\n' };
    return { status: 0, stdout: '' };
  };
  const get = async (repo, route) => {
    if (!repo.endsWith('FastSkillRetrieval')) throw Object.assign(Error('GitHub HTTP 404'), { status: 404 });
    if (route === 'releases/latest') throw Object.assign(Error('GitHub HTTP 404'), { status: 404 });
    if (route === '') return { default_branch: 'main' };
    if (route === 'commits/main') return { sha: next };
    if (route.startsWith('compare/')) return { status: 'ahead' };
    if (route === 'contents/pyproject.toml?ref=' + next) return blob('[project]\nname = "fastskillretrieval"\nversion = "0.3.0"\n');
    throw Error('rotta inattesa ' + route);
  };
  const result = await startSync(temp(t), undefined, { get, exec, env: { FSR_HOME: home }, platform: process.platform });
  assert.deepEqual(result.fsr, { version: '0.3.0', revision: next, changed: true });
  assert.ok(calls.some(call => call.includes('pip')));
});

// Runtime Headroom del progetto con exec finto: percorsi scelti con platform esplicito, nessun pip reale.
function projectFake(t, platform, { release = 'v0.45.0', readouts = ['0.44.0\n', '0.45.0\n'], pip = { status: 0, stdout: '', stderr: '' }, commandStatus = 0 } = {}) {
  const root = temp(t);
  const base = path.join(root, '.caronte', '.headroom', '.venv');
  let python = path.join(base, 'bin', 'python'), command = path.join(base, 'bin', 'headroom');
  if (platform === 'win32') {
    python = path.join(base, 'Scripts', 'python.exe');
    command = path.join(base, 'Scripts', 'headroom.exe');
  }
  touch(python);
  const reads = [...readouts], calls = [];
  const exec = (exe, args, cwd, timeout) => {
    calls.push({ exe, args, cwd, timeout });
    if (exe === python && args.at(-1).includes('headroom-ai")')) return { status: 0, stdout: reads.shift() };
    if (exe === python) return pip;
    if (exe === command) return { status: commandStatus, stdout: 'headroom 0.45.0', stderr: '' };
    return { status: 1, stdout: '', stderr: '' };
  };
  const get = async (repo, route) => {
    if (repo === 'headroomlabs-ai/headroom' && route === 'releases/latest') return { tag_name: release };
    throw Object.assign(Error('GitHub HTTP 404'), { status: 404 });
  };
  const run = async (apply = ['headroom']) => (await sync(root, { cache: null, get, exec, platform, apply, env: { FSR_HOME: temp(t) } })).headroom;
  return { root, python, command, calls, run, exec, get };
}
const runtimeRead = (f, index) => ({ exe: f.python, args: f.calls.filter(call => call.exe === f.python)[index].args.slice(0, 3), cwd: f.root });
const installError = cause => 'Installazione Headroom 0.45.0 fallita: ' + cause + ' Chiudi le sessioni avviate con caronte start e riprova.';

for (const platform of ['win32', 'linux']) {
  const commandName = platform === 'win32' ? 'headroom.exe' : 'headroom';
  test('runtime Headroom del progetto (' + platform + '): già all’ultima versione', async t => {
    const f = projectFake(t, platform, { release: 'v0.44.0', readouts: ['0.44.0\n'] });
    assert.deepEqual(await f.run(), { version: '0.44.0', changed: false });
    assert.deepEqual(f.calls.map(call => [call.exe, call.cwd, call.timeout]), [[f.python, f.root, 15000]]);
    assert.deepEqual(runtimeRead(f, 0), { exe: f.python, args: ['-I', '-B', '-c'], cwd: f.root });
  });

  test('runtime Headroom del progetto (' + platform + '): installa e verifica ' + commandName, async t => {
    const f = projectFake(t, platform);
    assert.deepEqual(await f.run(), { version: '0.45.0', changed: true });
    assert.equal(path.basename(f.command), commandName);
    assert.deepEqual(f.calls.filter(call => call.exe === f.command), [{ exe: f.command, args: ['--version'], cwd: f.root, timeout: 15000 }]);
    const pip = f.calls.find(call => call.args.includes('install'));
    assert.deepEqual(pip, { exe: f.python, cwd: f.root, timeout: 600000,
      args: ['-I', '-m', 'pip', '--disable-pip-version-check', 'install', '--no-input', '--only-binary=headroom-ai', 'headroom-ai[proxy]==0.45.0'] });
    assert.deepEqual(f.calls.map(call => call.timeout), [15000, 600000, 15000, 15000]);
  });

  test('runtime Headroom del progetto (' + platform + '): ogni causa di fallimento da sola dà l’errore completo', async t => {
    const pending = '0.45.0';
    const cases = [
      ['pip con uscita 1', { pip: { status: 1, stdout: '', stderr: 'file in uso' } }, { version: '0.45.0', cause: 'file in uso' }],
      ['versione rimasta vecchia', { readouts: ['0.44.0\n', '0.44.0\n'] }, { version: '0.44.0', cause: 'codice 0' }],
      ['comando fallito', { commandStatus: 1 }, { version: '0.45.0', cause: 'codice 0' }],
      ['versione illeggibile', { readouts: ['0.44.0\n', 'boh\n'] }, { version: '0.44.0', cause: 'codice 0' }],
    ];
    for (const [name, options, expected] of cases) {
      const f = projectFake(t, platform, options);
      assert.deepEqual(await f.run(), { version: expected.version, changed: false, pending, error: installError(expected.cause) }, name);
    }
  });
}

test('runtime Headroom del progetto: la sola verifica e un runtime illeggibile non installano', async t => {
  const f = projectFake(t, 'linux');
  assert.deepEqual(await f.run([]), { version: '0.44.0', changed: false, pending: '0.45.0' });
  assert.ok(!f.calls.some(call => call.args.includes('install')));
  const broken = projectFake(t, 'linux', { readouts: ['boh\n'] });
  assert.deepEqual(await broken.run(), { changed: false, error: 'Runtime Headroom del progetto incompleto o con versione non riconosciuta.' });
});

const uvRun = (fake, t, apply, executable = fake.cli, platform = process.platform) =>
  sync(temp(t), { cache: null, get: fake.get, exec: fake.exec, platform, apply, env: { FSR_HOME: temp(t) }, headroomExecutable: executable }).then(result => result.headroomCli);
const uvError = reason => 'Aggiornamento di Headroom con uv non riuscito: ' + reason + ' Chiudi le sessioni Headroom aperte e riprova.' +
  ' Se Headroom non si avvia più, chiudi le sessioni Headroom ed esegui: uv tool upgrade --reinstall headroom-ai';

test('CLI uv: già all’ultima versione e sola verifica non lanciano upgrade', async t => {
  const latest = uvFake(t, { release: 'v0.44.0' });
  assert.deepEqual(await uvRun(latest, t, ['headroomCli']), { version: '0.44.0', changed: false });
  assert.ok(!latest.upgraded());
  const fake = uvFake(t);
  assert.deepEqual(await uvRun(fake, t, []), { version: '0.44.0', changed: false, pending: '0.45.0' });
  assert.ok(!fake.upgraded());
});

test('CLI uv: ogni esito di upgrade non riuscito dà l’errore completo', async t => {
  const cases = [
    ['uscita 1', { upgradeStatus: 1 }, { version: '0.44.0', reason: 'file in uso.' }],
    ['elenco vuoto', { after: null }, { version: '0.44.0', reason: 'versione installata non leggibile.' }],
    ['versione uguale', { after: '0.44.0' }, { version: '0.44.0', reason: 'versione installata 0.44.0.' }],
    ['major diverso', { after: '1.0.0' }, { version: '1.0.0', reason: 'versione installata 1.0.0.' }],
  ];
  for (const [name, options, expected] of cases) {
    const fake = uvFake(t, options);
    assert.deepEqual(await uvRun(fake, t, ['headroomCli']),
      { version: expected.version, changed: false, pending: '0.45.0', error: uvError(expected.reason) }, name);
    assert.ok(fake.upgraded(), name);
  }
});

test('CLI uv (win32): senza verifica dei processi l’upgrade è rinviato', async t => {
  const error = 'non è stato possibile verificare se Headroom è in uso: aggiornamento a 0.45.0 rimandato.' +
    ' Chiudi le sessioni Headroom aperte e rilancia caronte update.';
  const expected = { version: '0.44.0', changed: false, pending: '0.45.0', error };
  const cases = [
    ['tool dir fallito con stdout pieno', t => ({ toolDir: { status: 1, stdout: temp(t) + '\n', stderr: 'x' } })],
    ['tool dir riuscito con stdout vuoto', () => ({ toolDir: { status: 0, stdout: '', stderr: '' } })],
    ['powershell con uscita 1 e stdout 0', () => ({ powershell: { status: 1, stdout: '0\n', stderr: 'x' } })],
    ['powershell con stdout non numerico', () => ({ powershell: { status: 0, stdout: 'abc\n', stderr: '' } })],
  ];
  for (const [name, options] of cases) {
    const fake = uvFake(t, options(t));
    const executable = path.join(fake.bin, 'headroom.exe');
    assert.deepEqual(await uvRun(fake, t, ['headroomCli'], executable, 'win32'), expected, name);
    assert.ok(!fake.upgraded(), name);
  }
});

test('startSync senza eseguibile non gestisce nessuna CLI e aggiorna il runtime vecchio del progetto', async t => {
  const none = projectFake(t, 'linux', { readouts: ['0.45.0\n'] });
  const idle = await startSync(none.root, undefined, { get: none.get, exec: none.exec, env: { FSR_HOME: temp(t) }, platform: 'linux' });
  assert.deepEqual(idle.headroomCli, { version: null, changed: false });
  assert.deepEqual(idle.headroom, { version: '0.45.0', changed: false });
  const f = projectFake(t, 'linux');
  const result = await startSync(f.root, undefined, { get: f.get, exec: f.exec, env: { FSR_HOME: temp(t) }, platform: 'linux' });
  assert.deepEqual(result.headroom, { version: '0.45.0', changed: true });
  assert.deepEqual(result.headroomCli, { version: null, changed: false });
});

test('sync senza cache restituisce la versione ECC del manifest', async t => {
  const manifest = require('../.claude/routing/ecc/manifest.json');
  const result = await sync(temp(t), { cache: null, get: async () => { throw Error('nessuna rete'); }, exec: () => ({ status: 1, stdout: '', stderr: '' }),
    env: { FSR_HOME: temp(t) }, platform: 'linux', apply: [] });
  assert.deepEqual(result.ecc, { version: manifest.version, changed: false });
});

test('sync crea la cartella cache mancante e scrive status.json con checkedAt e gli stessi stati', async t => {
  const manifest = require('../.claude/routing/ecc/manifest.json');
  const cache = path.join(temp(t), 'non', 'esiste');
  const get = async (repo, route) => {
    if (route === 'releases/latest' && repo === 'affaan-m/ECC') return { tag_name: 'v' + manifest.version };
    throw Object.assign(Error('GitHub HTTP 404'), { status: 404 });
  };
  const result = await sync(temp(t), { cache, get, exec: () => ({ status: 1, stdout: '', stderr: '' }),
    env: { FSR_HOME: temp(t) }, platform: 'linux', apply: [] });
  assert.deepEqual(result.ecc, { version: manifest.version, changed: false });
  const { checkedAt, ...states } = JSON.parse(fs.readFileSync(path.join(cache, 'status.json'), 'utf8'));
  assert.equal(new Date(checkedAt).toISOString(), checkedAt);
  assert.deepEqual(states, result);
});
