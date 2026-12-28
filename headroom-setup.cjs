const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { planRepository } = require('./repository-setup.cjs');
const { filePath } = require('./.claude/routing/icm.cjs');

const location = require('./.claude/routing/caronte-home.cjs').relative.headroom;
const legacyLocation = '.claude/vendor/headroom';
const version = '0.44.0';
const spec = {
  name: 'Headroom', location,
  repository: 'https://github.com/headroomlabs-ai/headroom.git',
  release: 'v' + version,
  revision: 'b21479e0fa84db5f3e46bb79f96c962de4d5fdc6',
  shared: ['workspace', 'config'],
  validate: folder => /^name\s*=\s*"headroom-ai"\s*$/m.test(fs.readFileSync(path.join(folder, 'pyproject.toml'), 'utf8')),
};
const pythonCheck = 'import sys; sys.exit(not ((3, 11) <= sys.version_info[:2] < (4, 0)))';
const pythonEntry = ['-I', '-c', 'from headroom.cli import main; main()'];
const runtimeCheck = [
  'import importlib.metadata as m',
  'm.version("fastapi")',
  'm.version("uvicorn")',
  'print(m.version("headroom-ai"))',
].join('\n');

function resolveHeadroomPython(option) {
  let python = option;
  if (option === true) {
    const windows = process.platform === 'win32';
    const dataDir = windows
      ? process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming')
      : process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
    const toolsDir = process.env.UV_TOOL_DIR || path.join(dataDir, 'uv', 'tools');
    python = path.resolve(toolsDir, 'headroom-ai', windows ? 'Scripts/python.exe' : 'bin/python');
  }
  if (!path.isAbsolute(python)) throw Error('Usa --headroom-python senza valore o indica un percorso assoluto.');
  if (!fs.statSync(python, { throwIfNoEntry: false })?.isFile()) {
    throw Error('Interprete Python di Headroom non trovato: ' + python + '. Se è altrove, usa --headroom-python=<percorso assoluto>.');
  }
  return python;
}

function planHeadroom(root, explicitPath, python) {
  const executable = python ?? explicitPath;
  if (executable) {
    const external = probeHeadroom(root, executable, python ? pythonEntry : []);
    if (!external.version) {
      const error = Error('Headroom (' + executable + '): ' + external.error);
      error.code = external.code;
      throw error;
    }
    return { report: { executable, version: external.version, status: 'external', runtime: 'present', ...(python ? { launcher: 'python' } : {}) } };
  }
  const external = findExternalHeadroom(root);
  if (external?.version) return { report: { ...external, status: 'external', runtime: 'present' } };

  const plan = { report: { version, runtime: 'planned' } };
  setupHeadroom(root, plan, true);
  if (plan.report.runtime === 'planned' && external?.error) {
    return { report: { ...external, status: 'external', runtime: 'unavailable' } };
  }
  const repository = planRepository(root, spec);
  if (fs.existsSync(filePath(root, legacyLocation))) plan.report.legacy = legacyLocation;
  return { ...repository, report: { ...repository.report, ...plan.report } };
}

function execute(root, exe, args, timeout, live = false) {
  return spawnSync(exe, args, {
    cwd: root, encoding: 'utf8', windowsHide: true, timeout, maxBuffer: 8 * 1024 * 1024,
    stdio: live ? ['ignore', 2, 2] : 'pipe',
    env: { ...process.env, HEADROOM_UPDATE_CHECK: 'off', PYTHONDONTWRITEBYTECODE: '1' },
  });
}

function* externalHeadroomExecutables() {
  const name = process.platform === 'win32' ? 'headroom.exe' : 'headroom';
  const directories = new Set((process.env.PATH || '').split(path.delimiter).map(entry => entry.replace(/^"(.*)"$/, '$1')));
  directories.add(path.join(os.homedir(), '.local', 'bin'));
  for (const directory of directories) {
    if (path.isAbsolute(directory)) yield path.join(directory, name);
  }
}

function locateHeadroom(root, configured) {
  if (configured) {
    const executable = path.resolve(root, configured);
    if (fs.statSync(executable, { throwIfNoEntry: false })) return executable;
  }
  for (const executable of externalHeadroomExecutables()) {
    if (fs.existsSync(executable)) return executable;
  }
  const command = process.platform === 'win32' ? 'Scripts/headroom.exe' : 'bin/headroom';
  for (const base of [location, legacyLocation]) {
    const local = filePath(root, base + '/.venv/' + command);
    if (fs.existsSync(local)) return local;
  }
}

// Windows reports an executable it refuses to run (policy, antivirus, corrupted file) as UNKNOWN or EFTYPE.
const blockedCodes = process.platform === 'win32' ? ['EPERM', 'EACCES', 'UNKNOWN', 'EFTYPE'] : ['EPERM', 'EACCES'];

function findExternalHeadroom(root) {
  let blocked = null;
  for (const executable of externalHeadroomExecutables()) {
    if (!fs.existsSync(executable)) continue;
    const probe = probeHeadroom(root, executable);
    if (probe.version) return { executable, version: probe.version };
    if (blockedCodes.includes(probe.code)) {
      blocked ??= { executable, error: 'Avvio di Headroom fallito (' + executable + '): ' + probe.error };
    }
  }
  return blocked;
}

function probeHeadroom(root, executable, entry = []) {
  const probe = execute(root, executable, [...entry, '--version'], 10000);
  if (probe.status !== 0) return { error: commandError(probe), code: probe.error?.code };
  const version = /^headroom(?:,?\s+version)?\s+v?(\d+(?:\.\d+)+[^\s]*)\s*$/im.exec((probe.stdout ?? '') + '\n' + (probe.stderr ?? ''))?.[1];
  if (!version) return { error: 'versione Headroom non riconosciuta' };
  const help = execute(root, executable, [...entry, 'wrap', 'claude', '--help'], 10000);
  if (help.status !== 0) return { error: commandError(help), code: help.error?.code };
  return { version };
}

function setupHeadroom(root, plan, dry, progress) {
  const win = process.platform === 'win32';
  const environment = filePath(root, location + '/.venv');
  const scripts = path.join(environment, win ? 'Scripts' : 'bin');
  const python = path.join(scripts, win ? 'python.exe' : 'python');
  const command = path.join(scripts, win ? 'headroom.exe' : 'headroom');
  const metadata = fs.lstatSync(environment, { throwIfNoEntry: false });
  const error = message => Object.assign(plan.report, { runtime: 'unavailable', error: message });
  if (metadata && !metadata.isDirectory()) return error('Percorso dell’ambiente Headroom occupato: ' + environment);
  const run = (exe, args, timeout) => execute(root, exe, args, timeout);
  function installedRuntime() {
    if (!fs.existsSync(command)) return null;
    const metadata = run(python, ['-I', '-B', '-c', runtimeCheck], 5000);
    const installedVersion = metadata.stdout?.trim();
    if (metadata.status !== 0 || !installedVersion) return null;
    const launched = run(command, ['--version'], 10000);
    return { version: installedVersion, error: launched.status === 0 ? null : commandError(launched) };
  }
  plan.report.executable = path.relative(root, command).split(path.sep).join('/');
  const existing = installedRuntime();
  if (existing) {
    if (existing.error) return error('Avvio di Headroom fallito: ' + existing.error);
    Object.assign(plan.report, { runtime: 'present', version: existing.version });
    return;
  }
  if (dry) return;

  if (run(python, ['-I', '-B', '-c', pythonCheck], 5000).status !== 0) {
    progress?.('Headroom: creo l’ambiente Python del progetto.', 5, 'Headroom', 25);
    const interpreters = win ? [['py', '-3.13'], ['py', '-3'], ['python']] : [['python3'], ['python']];
    const found = interpreters.find(([exe, ...args]) => run(exe, [...args, '-I', '-B', '-c', pythonCheck], 5000).status === 0);
    if (!found) return error('Serve Python 3.11 o successivo per installare Headroom.');
    const [exe, ...args] = found;
    const made = run(exe, [...args, '-I', '-m', 'venv', environment], 90000);
    if (made.status !== 0) return error('Creazione dell’ambiente Python Headroom fallita: ' + commandError(made));
  }
  progress?.('Headroom: installo la CLI e il proxy. Questa fase può richiedere alcuni minuti.', 6, 'Headroom', 50);
  const live = progress?.interactive;
  const pip = execute(root, python, ['-I', '-m', 'pip', '--disable-pip-version-check', 'install', '--no-input',
    '--progress-bar', live ? 'on' : 'off', '--only-binary=headroom-ai', 'headroom-ai[proxy]==' + version], 600000, live);
  if (pip.status !== 0) return error('Installazione Headroom fallita: ' + commandError(pip));
  progress?.('Headroom: verifico la CLI appena installata.', undefined, 'Headroom', 90);
  const installed = installedRuntime();
  if (!installed) return error('Il runtime Headroom installato risulta incompleto.');
  if (installed.error) return error('Avvio di Headroom fallito: ' + installed.error);
  Object.assign(plan.report, { runtime: 'installed', version: installed.version });
  progress?.('Headroom ' + installed.version + ': installazione verificata.', undefined, 'Headroom', 100);
}

function commandError(result) {
  const output = result.stderr?.trim().split(/\r?\n/).filter(Boolean);
  return result.error?.message || output?.slice(-3).join(' ').slice(0, 600) || 'codice ' + result.status;
}

function startDependencies() {
  return {
    updateProject: root => require('./auto-update.cjs').updateProject(root),
    startSync: (root, executable) => require('./.claude/routing/dependencies.cjs').startSync(root, executable),
    showLogo: () => require('./terminal-ui.cjs').showLogo(),
    repairManagedEccRuntime: root => require('./ecc-setup.cjs').repairManagedEccRuntime(root),
    spawn: (...args) => require('node:child_process').spawn(...args),
    log: message => console.error(message),
    hasGit: () => fs.existsSync(path.join(__dirname, '.git')),
    run: execute,
  };
}

function splitPythonOption(args) {
  const separator = args.indexOf('--');
  const wrapOptions = separator < 0 ? args : args.slice(0, separator);
  const found = wrapOptions.filter(arg => arg === '--headroom-python' || arg.startsWith('--headroom-python='));
  if (found.length > 1) throw Error('Usa --headroom-python una sola volta.');
  if (!found.length) return { args, wrapOptions, pythonOption: undefined };
  const rest = separator < 0 ? [] : args.slice(separator);
  const pythonOption = found[0] === '--headroom-python' || found[0].slice('--headroom-python='.length);
  return { args: [...wrapOptions.filter(arg => arg !== found[0]), ...rest], wrapOptions, pythonOption };
}

function readLocalSettings(root) {
  const file = path.join(root, '.claude', 'settings.local.json');
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) : {};
}

function launchEnvironment(root, settings, wrapOptions, base = process.env) {
  const { caronteEnv } = require('./.claude/routing/caronte-home.cjs');
  const own = caronteEnv(root);
  const env = { ...base, ...own };
  for (const key of Object.keys(own)) {
    if (typeof settings.env?.[key] === 'string') env[key] = settings.env[key];
  }
  if (!wrapOptions.some(arg => ['--code-memory', '--serena', '--no-serena'].includes(arg.split('=')[0]))) {
    env.HEADROOM_CODE_MEMORY = 'none';
  }
  return addRtkToPath(env, settings.env?.CARONTE_RTK_EXECUTABLE);
}

function addRtkToPath(env, rtk) {
  if (!rtk || !path.isAbsolute(rtk) || !fs.existsSync(rtk)) return env;
  const key = Object.keys(env).find(name => name.toLowerCase() === 'path') ?? 'PATH';
  env[key] = [path.dirname(rtk), env[key]].filter(Boolean).join(path.delimiter);
  return env;
}

const contextOptions = ['--no-context-tool', '--no-rtk', '--context-tool'];

function needsContextGuard(wrapOptions, env) {
  const chosen = wrapOptions.some(arg => contextOptions.includes(arg) || arg.startsWith('--context-tool='));
  const tool = env.HEADROOM_CONTEXT_TOOL;
  return !chosen && (!tool || tool.toLowerCase() === 'rtk');
}

function supportsNoRtk(result) {
  if (result.error || result.status !== 0) return false;
  return /(^|\s)--no-rtk\b/m.test((result.stdout ?? '') + '\n' + (result.stderr ?? ''));
}

function headroomLaunchArgs(root, executable, entry, args, env, { run = execute, log = message => console.error(message) } = {}) {
  const separator = args.indexOf('--');
  const wrapOptions = separator < 0 ? args : args.slice(0, separator);
  const base = [...entry, 'wrap', 'claude'];
  if (!needsContextGuard(wrapOptions, env)) return [...base, ...args];
  const help = run(root, executable, [...base, '--help'], 10000);
  if (help.error || help.status !== 0) {
    log('Caronte | Aiuto di Headroom non disponibile (' + commandError(help) + '): avvio senza --no-rtk.');
    return [...base, ...args];
  }
  return supportsNoRtk(help) ? [...base, '--no-rtk', ...args] : [...base, ...args];
}

function reportUpdate(root, deps) {
  if (!deps.hasGit()) return;
  const update = deps.updateProject(root);
  if (update) deps.log('Caronte | ' + require('./auto-update.cjs').updateMessage(update));
}

function reportSync(results, log) {
  const { describe } = require('./update-cli.cjs');
  for (const [name, status] of Object.entries(results)) {
    if (status.version && (status.changed || status.error || status.pending)) log('Caronte | ' + describe(name, status));
  }
}

async function syncDependencies(root, executable, deps) {
  try {
    reportSync(await deps.startSync(root, executable), deps.log);
  } catch (error) {
    deps.log('Caronte | Aggiornamento delle dipendenze non riuscito: ' + error.message);
  }
}

function exitCodeFor(code, signal) {
  const { constants } = os;
  return code !== null && code >= 0 ? code : signal ? 128 + (constants.signals[signal] ?? 0) : 1;
}

function watchChild(child, log) {
  // The foreground child receives Ctrl+C directly from the shared terminal.
  const waitForHeadroom = () => {};
  if (process.stdin.isTTY) process.on('SIGINT', waitForHeadroom);
  child.once('error', error => log('Caronte | Avvio di Headroom fallito: ' + error.message));
  child.once('close', (code, signal) => {
    process.off('SIGINT', waitForHeadroom);
    process.exitCode = exitCodeFor(code, signal);
  });
  return child;
}

function selectExecutable(root, settings, python) {
  const configured = settings.env?.CARONTE_HEADROOM_PATH ?? process.env.CARONTE_HEADROOM_PATH;
  const executable = python ?? locateHeadroom(root, configured);
  if (!executable) throw Error('Headroom assente. Esegui caronte install-project nella root del progetto.');
  return executable;
}

async function startHeadroom(root, args, deps = startDependencies()) {
  reportUpdate(root, deps);
  const settings = readLocalSettings(root);
  const split = splitPythonOption(args);
  const python = split.pythonOption === undefined ? undefined : resolveHeadroomPython(split.pythonOption);
  const executable = selectExecutable(root, settings, python);
  if (deps.repairManagedEccRuntime(root)) deps.log('Caronte | Ripristinate le dipendenze Node di ECC.');
  await syncDependencies(root, python ?? executable, deps);
  await deps.showLogo();
  deps.log('Caronte | Avvio Headroom ' + (python ? 'tramite Python da ' : 'da ') + executable);
  const env = launchEnvironment(root, settings, split.wrapOptions);
  const launch = headroomLaunchArgs(root, executable, python ? pythonEntry : [], split.args, env, { run: deps.run, log: deps.log });
  return watchChild(deps.spawn(executable, launch, { stdio: 'inherit', env }), deps.log);
}

module.exports = {
  repositorySpec: spec, location, legacyLocation, locateHeadroom, planHeadroom, pythonEntry, resolveHeadroomPython, setupHeadroom,
  startHeadroom, startDependencies, splitPythonOption, launchEnvironment, needsContextGuard, supportsNoRtk, headroomLaunchArgs,
  reportSync, exitCodeFor,
};
