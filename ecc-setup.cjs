const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createRequire } = require('node:module');
const { planRepository, canonicalRoot } = require('./repository-setup.cjs');

const location = '.claude/skills/ecc';
const gateFile = 'scripts/hooks/gateguard-fact-force.js';
const plugin = 'ecc@skills-dir';
const spec = {
  name: 'ECC', location,
  repository: 'https://github.com/affaan-m/ECC.git',
  release: 'v2.2.3',
  revision: 'c05b2d6614f62f6db0047669aa4eefb223d478f9',
  validate(folder) {
    const manifest = JSON.parse(fs.readFileSync(path.join(folder, '.claude-plugin/plugin.json'), 'utf8'));
    return manifest.name === 'ecc' && fs.statSync(path.join(folder, gateFile), { throwIfNoEntry: false })?.isFile();
  },
};

function readSettings(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return {};
  }
}

function enabledPlugin(configDir, settings, project) {
  const user = readSettings(path.join(configDir, 'settings.json'));
  return Object.entries({ ...user?.enabledPlugins, ...project.enabledPlugins, ...settings.enabledPlugins })
    .find(([id, enabled]) => /^ecc@/.test(id) && id !== plugin && enabled === true)?.[0] ?? plugin;
}

function readRegistry(configDir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(configDir, 'plugins', 'installed_plugins.json'), 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    // A missing or unreadable registry leaves the project checkout available.
    return null;
  }
}

function hasInstallPath(entry, scope) {
  return entry?.scope === scope && typeof entry.installPath === 'string' && path.isAbsolute(entry.installPath);
}

function belongsToProject(entry, scope, root) {
  if (scope === 'user') return true;
  return typeof entry.projectPath === 'string' && canonicalRoot(entry.projectPath) === root;
}

function usableEntry(entry, scope, root) {
  if (!hasInstallPath(entry, scope)) return null;
  try {
    return belongsToProject(entry, scope, root) && spec.validate(entry.installPath) ? fs.realpathSync(entry.installPath) : null;
  } catch {
    // Claude Code's registry can retain paths from removed checkouts.
    return null;
  }
}

function registeredEcc(configDir, root, active) {
  if (active === plugin) return null;
  const entries = readRegistry(configDir)?.plugins?.[active];
  if (!Array.isArray(entries)) return null;
  for (const scope of ['local', 'project', 'user']) {
    for (const entry of entries) {
      const found = usableEntry(entry, scope, root);
      if (found) return found;
    }
  }
  return null;
}

function planEcc(root, settings, project, explicitPath) {
  const configDir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  const active = enabledPlugin(configDir, settings, project);
  const existingPath = explicitPath || registeredEcc(configDir, root, active);
  if (existingPath) {
    if (active === plugin) throw Error('Per usare --ecc-path, abilita prima il plugin ECC esterno in Claude Code.');
    if (explicitPath && !spec.validate(explicitPath)) throw Error('Copia ECC priva di manifest o GateGuard: ' + explicitPath);
    settings.enabledPlugins = { ...settings.enabledPlugins, [plugin]: false };
    return {
      gateGuard: path.join(existingPath, gateFile),
      report: { status: 'external', path: existingPath, plugin: active },
    };
  }
  const plan = planRepository(root, spec);
  if (active === plugin) {
    plan.report.runtime = plan.report.status === 'present' && runtimeReady(plan.folder) ? 'present' : 'planned';
  }
  settings.enabledPlugins = { ...settings.enabledPlugins, [plugin]: active === plugin };
  return { ...plan, gateGuard: path.join(plan.folder, gateFile), report: { ...plan.report, plugin: active } };
}

function runtimeReady(folder) {
  const lock = readSettings(path.join(folder, 'package-lock.json'));
  const dependencies = Object.keys(lock.packages?.['']?.dependencies ?? {});
  const resolve = createRequire(path.join(folder, 'package.json')).resolve;
  return dependencies.length > 0 && dependencies.every(name => {
    const entry = 'node_modules/' + name;
    const directory = path.join(folder, entry);
    try {
      const installed = readSettings(path.join(directory, 'package.json'));
      return typeof installed?.version === 'string' && installed.version === lock.packages[entry]?.version &&
        resolve(name).startsWith(directory + path.sep);
    } catch (error) {
      if (['MODULE_NOT_FOUND', 'ENOENT'].includes(error.code) || error instanceof SyntaxError) return false;
      throw error;
    }
  });
}

function installNpmRuntime(staging) {
  const args = ['ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'];
  const options = { cwd: staging, encoding: 'utf8', windowsHide: true, timeout: 120000 };
  return process.platform === 'win32'
    ? spawnSync('npm.cmd ' + args.join(' '), { ...options, shell: true })
    : spawnSync('npm', args, options);
}

function setupEccRuntime(folder, { run = installNpmRuntime, progress } = {}) {
  if (runtimeReady(folder)) return false;
  const gitDir = path.join(folder, '.git');
  const lockFile = path.join(gitDir, 'caronte-npm-runtime.lock');
  const lock = fs.openSync(lockFile, 'wx');
  let staging;
  let preserveBackup = false;
  try {
    if (runtimeReady(folder)) return false;
    progress?.('ECC: installo le dipendenze Node dal lockfile.', undefined, 'ECC');
    staging = fs.mkdtempSync(path.join(gitDir, 'caronte-npm-'));
    for (const name of ['package.json', 'package-lock.json']) {
      fs.copyFileSync(path.join(folder, name), path.join(staging, name));
    }
    const result = run(staging);
    if (result.status !== 0 || !runtimeReady(staging)) {
      const detail = result.error?.message || result.stderr?.trim().split(/\r?\n/).slice(-3).join(' ');
      throw Error(detail || 'npm ci non ha preparato le dipendenze dichiarate.');
    }

    const modules = path.join(folder, 'node_modules');
    const backup = path.join(staging, 'previous-node_modules');
    const hadModules = fs.lstatSync(modules, { throwIfNoEntry: false });
    if (hadModules) fs.renameSync(modules, backup);
    try {
      fs.renameSync(path.join(staging, 'node_modules'), modules);
    } catch (error) {
      if (hadModules) {
        try { fs.renameSync(backup, modules); }
        catch {
          preserveBackup = true;
          throw Error('Ripristino delle dipendenze non riuscito. Backup: ' + backup, { cause: error });
        }
      }
      throw error;
    }
    return true;
  } finally {
    fs.closeSync(lock);
    fs.rmSync(lockFile, { force: true });
    if (staging && !preserveBackup) fs.rmSync(staging, { recursive: true, force: true });
  }
}

function repairManagedEccRuntime(root) {
  if (!fs.existsSync(path.join(root, location))) return false;
  const settings = readSettings(path.join(root, '.claude', 'settings.local.json'));
  const project = readSettings(path.join(root, '.claude', 'settings.json'));
  const configDir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  if (enabledPlugin(configDir, settings, project) !== plugin) return false;
  const plan = planRepository(fs.realpathSync(root), spec);
  try {
    return setupEccRuntime(plan.folder);
  } catch (error) {
    throw Error('Runtime Node di ECC: ' + error.message, { cause: error });
  }
}

module.exports = { location, planEcc, setupEccRuntime, repairManagedEccRuntime };
