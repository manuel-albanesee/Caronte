const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { filePath } = require('./.claude/routing/icm.cjs');

function gitEnv(source) {
  const env = Object.fromEntries(Object.entries(source).filter(([key]) => !/^GIT_/i.test(key)));
  env.GIT_TERMINAL_PROMPT = '0';
  return env;
}

function git(cwd, args, timeout = 5000, live = false) {
  return spawnSync('git', args, { cwd, env: gitEnv(process.env), encoding: 'utf8', windowsHide: true, timeout, stdio: ['ignore', 'pipe', live ? 2 : 'pipe'] });
}

function normalizeUrl(url) {
  return url.trim().replace(/^git@github\.com:/i, 'https://github.com/').replace(/\.git$/i, '').toLowerCase();
}

function validHead(head) {
  return head.status === 0 && /^[a-f0-9]{40}$/.test(head.stdout.trim());
}

function inspect(folder, spec) {
  const metadata = fs.lstatSync(path.join(folder, '.git'), { throwIfNoEntry: false });
  const head = git(folder, ['rev-parse', '--verify', 'HEAD']);
  const origin = git(folder, ['config', '--local', '--get', 'remote.origin.url']);
  if (!metadata?.isDirectory() || !validHead(head) || origin.status !== 0 ||
      normalizeUrl(origin.stdout) !== normalizeUrl(spec.repository) || !spec.validate(folder)) {
    throw Error('Checkout ' + spec.name + ' non riconosciuto: ' + folder);
  }
  return head.stdout.trim();
}

function mergeable(folder, spec) {
  if (fs.existsSync(path.join(folder, '.git'))) return false;
  const shared = spec.shared ?? [];
  return fs.readdirSync(folder).every(name => shared.includes(name));
}

function findExclude(root, spec) {
  const top = git(root, ['rev-parse', '--show-toplevel']);
  if (top.status !== 0 || fs.realpathSync.native(top.stdout.trim()) !== fs.realpathSync.native(root) ||
      git(root, ['check-ignore', '--quiet', '--', spec.location + '/']).status !== 1) return null;
  const resolved = git(root, ['rev-parse', '--path-format=absolute', '--git-path', 'info/exclude']);
  if (resolved.status !== 0) throw Error('Impossibile individuare le esclusioni Git del progetto.');
  return resolved.stdout.trim();
}

function planRepository(root, spec) {
  const folder = filePath(root, spec.location);
  const entry = fs.lstatSync(folder, { throwIfNoEntry: false });
  if (entry && !entry.isDirectory()) throw Error('Percorso ' + spec.name + ' occupato: ' + spec.location);
  const installed = entry && !mergeable(folder, spec) ? inspect(folder, spec) : null;
  return {
    spec, folder, exclude: findExclude(root, spec),
    report: { status: installed ? 'present' : 'planned', path: spec.location, revision: installed ?? spec.revision },
  };
}

function placeCheckout(checkout, folder, record) {
  if (!fs.existsSync(folder)) {
    fs.mkdirSync(path.dirname(folder), { recursive: true });
    fs.renameSync(checkout, folder);
    record.created = true;
    return;
  }
  for (const name of fs.readdirSync(checkout)) {
    fs.renameSync(path.join(checkout, name), path.join(folder, name));
    record.entries.push(name);
  }
}

function assertNoCollision(checkouts) {
  for (const { plan, checkout } of checkouts) {
    const clash = fs.readdirSync(checkout).find(name => fs.existsSync(path.join(plan.folder, name)));
    if (clash) throw Error('Conflitto ' + plan.spec.name + ': ' + clash + ' esiste già in ' + plan.spec.location);
  }
}

function rollback(moved) {
  for (const record of [...moved].reverse()) {
    if (record.created) fs.rmSync(record.plan.folder, { recursive: true, force: true });
    else for (const name of record.entries) fs.rmSync(path.join(record.plan.folder, name), { recursive: true, force: true });
  }
}

function cloneArgs(spec, checkout, live, platform) {
  const platformOptions = platform === 'win32' ? ['-c', 'core.longpaths=true'] : [];
  return ['-c', 'advice.detachedHead=false', 'clone', live ? '--progress' : '--quiet', ...platformOptions,
    '--depth=1', '--branch', spec.release, '--', spec.repository, checkout];
}

function downloadError(spec, result) {
  return Error('Download ' + spec.name + ' non riuscito: ' + (result.error?.message || result.stderr?.trim()));
}

function downloadCheckout(root, plan, checkout, progress) {
  const { spec } = plan;
  const ecc = spec.name === 'ECC';
  progress?.(spec.name + ': scarico il repository ' + spec.release + ' da GitHub.', ecc ? 3 : 4, spec.name, 0);
  const live = progress?.interactive;
  const result = git(root, cloneArgs(spec, checkout, live, process.platform), 180000, live);
  if (result.status !== 0) throw downloadError(spec, result);
  if (inspect(checkout, spec) !== spec.revision) throw Error('Revisione inattesa per la release ' + spec.name + '.');
  progress?.(spec.name + ': download verificato.', undefined, spec.name, ecc ? 75 : 25);
  return { plan, checkout };
}

function collectExclusions(plans) {
  const exclusions = new Map();
  for (const plan of plans.filter(item => item.exclude)) {
    exclusions.set(plan.exclude, [...(exclusions.get(plan.exclude) ?? []), '/' + plan.spec.location + '/']);
  }
  return exclusions;
}

function reportInstalled(moved, progress) {
  for (const { plan } of moved) {
    plan.report.status = 'installed';
    if (plan.spec.name === 'ECC') progress?.('ECC: repository installato nel progetto.', undefined, 'ECC', 100);
  }
}

function applyRepositories(root, plans, atomicWrite, progress) {
  const pending = plans.filter(plan => plan.report.status === 'planned');
  const staging = pending.length ? fs.mkdtempSync(path.join(filePath(root, '.claude-routing-backups'), 'repositories-')) : null;
  const moved = [];
  try {
    const checkouts = pending.map((plan, index) => downloadCheckout(root, plan, path.join(staging, String(index)), progress));
    assertNoCollision(checkouts);
    for (const { plan, checkout } of checkouts) {
      const record = { plan, created: false, entries: [] };
      moved.push(record);
      placeCheckout(checkout, plan.folder, record);
    }
    for (const [file, entries] of collectExclusions(plans)) ignoreCheckouts(file, entries, atomicWrite);
    reportInstalled(moved, progress);
  } catch (error) {
    rollback(moved);
    throw error;
  } finally {
    if (staging) fs.rmSync(staging, { recursive: true, force: true });
  }
}

function appendEntries(previous, entries) {
  const lines = previous.split(/\r?\n/);
  const missing = entries.filter(entry => !lines.includes(entry));
  if (!missing.length) return null;
  return previous + (previous && !previous.endsWith('\n') ? '\n' : '') + missing.join('\n') + '\n';
}

function ignoreCheckouts(file, entries, atomicWrite) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (stat && !stat.isFile()) throw Error('File delle esclusioni Git non regolare: ' + file);
  const text = appendEntries(stat ? fs.readFileSync(file, 'utf8') : '', entries);
  if (text !== null) atomicWrite(file, text, stat?.mode);
}

// Su Windows realpathSync conserva le maiuscole digitate, la variante native quelle su disco.
// Si usa native solo se differisce per le sole maiuscole: altrimenti un'unità mappata diventerebbe un percorso UNC.
function canonicalRoot(target, real = fs.realpathSync) {
  const typed = real(target);
  let onDisk;
  try { onDisk = real.native(target); } catch { return typed; }
  return onDisk.toLowerCase() === typed.toLowerCase() ? onDisk : typed;
}

module.exports = { canonicalRoot, planRepository, applyRepositories, ignoreCheckouts, cloneArgs, gitEnv };
