const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const bundled = require('./ecc/manifest.json');

const { fsrPython } = require('./fsr-index.cjs');

const repositories = {
  ecc: 'affaan-m/ECC',
  fsr: 'manuel-albanesee/FastSkillRetrieval', headroom: 'headroomlabs-ai/headroom',
};
// Componenti che la SessionStart aggiorna da sola. FastSkillRetrieval (pip da Git, minuti) e Headroom
// (eseguibile in uso a sessione aperta) sono solo segnalati: li aggiorna startSync in caronte start, prima del proxy.
const sessionApply = ['ecc'];
const headroomVenv = require('./caronte-home.cjs').relative.headroom + '/.venv';
const fsrVerify = 'import fastskillretrieval.agent_index, fastskillretrieval.install_agent';
const headroomRuntime = 'import importlib.metadata as m\nm.version("fastapi")\nm.version("uvicorn")\nprint(m.version("headroom-ai"))';
const sha = /^[0-9a-f]{40}$/;
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
function version(value) {
  return typeof value === 'string' && /^v?\d+\.\d+\.\d+$/.test(value) ? value.replace(/^v/, '') : null;
}
function newer(candidate, current) {
  const left = candidate.split('.').map(Number), right = current.split('.').map(Number);
  for (let index = 0; index < 3; index++) {
    if (left[index] !== right[index]) return left[index] > right[index];
  }
  return false;
}
function run(command, args, cwd, timeout = 4000) {
  return spawnSync(command, args, { cwd, encoding: 'utf8', timeout, windowsHide: true, maxBuffer: 1024 * 1024 });
}
function cacheDirectory(root) {
  const git = run('git', ['rev-parse', '--absolute-git-dir'], root);
  return git.status === 0 ? path.join(git.stdout.trim(), 'claude-routing-deps') : null;
}
function currentFile(dir) { return path.join(dir, 'ecc-current.json'); }
function currentEcc(dir) {
  try {
    const current = read(currentFile(dir));
    if (version(current.version) === current.version && sha.test(current.commit)
        && newer(current.version, bundled.version)) return current;
  } catch (error) {
    if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
  }
  return bundled;
}
async function api(repo, route) {
  const response = await fetch('https://api.github.com/repos/' + repo + (route ? '/' + route : ''), {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'claude-routing-kit' },
    redirect: 'error',
    signal: AbortSignal.timeout(4000),
  });
  if (!response.ok) throw Object.assign(Error('GitHub HTTP ' + response.status), { status: response.status });
  return response.json();
}
async function stableRelease(get, repository) {
  const release = await get(repository, 'releases/latest');
  const tag = version(release.tag_name);
  if (!tag || release.draft || release.prerelease) throw Error('Release stabile non valida.');
  return { tag: release.tag_name, version: tag };
}
async function blob(get, file, commit, repo = repositories.ecc) {
  const entry = await get(repo, 'contents/' + file + '?ref=' + commit);
  if (entry.type !== 'file' || entry.encoding !== 'base64' || typeof entry.content !== 'string' || entry.content.length > 180000) {
    throw Error('File inatteso in ' + repo + ': ' + file);
  }
  const bytes = Buffer.from(entry.content, 'base64');
  const digest = crypto.createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
  if (digest !== entry.sha) throw Error('Hash Git incoerente: ' + file);
  return bytes;
}
async function updateEcc(dir, get, apply = true) {
  const current = currentEcc(dir);
  const candidate = await stableRelease(get, repositories.ecc);
  if (!newer(candidate.version, current.version)) return { version: current.version, changed: false };
  if (candidate.version.split('.')[0] !== bundled.version.split('.')[0]) {
    throw Error('ECC ' + candidate.version + ' cambia major. In uso ECC ' + current.version + '.');
  }
  if (!apply) return { version: current.version, changed: false, pending: candidate.version };

  const commit = (await get(repositories.ecc, 'commits/' + candidate.tag)).sha;
  if (!sha.test(commit || '')) throw Error('Commit ECC non valido.');
  const profiles = Object.entries(bundled.profiles);
  const [plugin, license, ...sources] = await Promise.all([
    blob(get, '.claude-plugin/plugin.json', commit),
    blob(get, 'LICENSE', commit),
    ...profiles.map(([, entry]) => blob(get, entry.path, commit)),
  ]);
  const pluginData = JSON.parse(plugin.toString('utf8'));
  if (pluginData.name !== 'ecc' || pluginData.version !== candidate.version || pluginData.license !== 'MIT' ||
      !license.toString('utf8').startsWith('MIT License')) throw Error('Manifest o licenza ECC incompatibili.');
  for (const [index, [name]] of profiles.entries()) {
    const match = sources[index].toString('utf8').match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
    if (!match || !match[1].split(/\r?\n/).some(line => line.trim() === 'name: ' + name) || !match[2].trim()) {
      throw Error('Profilo ECC incompatibile: ' + name);
    }
  }

  fs.mkdirSync(dir, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(dir, 'ecc-stage-'));
  try {
    fs.writeFileSync(path.join(tmp, 'LICENSE'), license);
    profiles.forEach(([name], index) => fs.writeFileSync(path.join(tmp, name + '.md'), sources[index]));
    const destination = path.join(dir, 'ecc-' + commit);
    if (!fs.existsSync(destination)) fs.renameSync(tmp, destination);
    const next = path.join(dir, 'ecc-' + crypto.randomUUID() + '.json');
    fs.writeFileSync(next, JSON.stringify({ version: candidate.version, commit }) + '\n');
    fs.renameSync(next, currentFile(dir));
    return { version: candidate.version, changed: true };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
// Motivo leggibile di un'installazione pip o uv fallita: le ultime due righe dell'errore.
function pipFailure(result) {
  const lines = String(result.stderr || result.error?.message || '').trim().split(/\r?\n/).filter(Boolean);
  return lines.slice(-2).join(' ').slice(0, 400) || 'codice ' + result.status;
}
// FastSkillRetrieval non pubblica release: senza una release stabile segue il ramo predefinito del repository ufficiale,
// solo in avanti rispetto alla revisione installata e senza cambio di major.
async function fsrCandidate(get) {
  try {
    const release = await stableRelease(get, repositories.fsr);
    return { ref: release.tag, commit: (await get(repositories.fsr, 'commits/' + release.tag)).sha };
  } catch (error) {
    if (error.status !== 404) throw error;
  }
  const branch = (await get(repositories.fsr, '')).default_branch;
  if (typeof branch !== 'string' || !branch) throw Error('Ramo predefinito di FastSkillRetrieval non valido.');
  return { ref: branch, commit: (await get(repositories.fsr, 'commits/' + branch)).sha };
}
async function updateFsr(env, get, exec, apply, root) {
  const python = fsrPython(env, process.platform, root);
  if (!fs.existsSync(python)) return { version: null, changed: false };
  const marker = path.join(path.dirname(path.dirname(python)), 'caronte-fsr-revision');
  let installed = null;
  try { installed = fs.readFileSync(marker, 'utf8').trim(); } catch { /* installazione senza marker */ }
  const home = os.homedir();
  const versionOf = () => {
    const result = exec(python, ['-I', '-c', 'import importlib.metadata as m; print(m.version("fastskillretrieval"))'], home, 15000);
    return result.status === 0 ? result.stdout.trim() : null;
  };
  const current = versionOf();
  if (!current) throw Error('FastSkillRetrieval installato ma non leggibile.');
  const state = { version: current, revision: sha.test(installed || '') ? installed : null, changed: false };
  const candidate = await fsrCandidate(get);
  if (!sha.test(candidate.commit || '')) throw Error('Commit FastSkillRetrieval non valido.');
  if (candidate.commit === state.revision) return state;
  if (state.revision) {
    const comparison = (await get(repositories.fsr, 'compare/' + state.revision + '...' + candidate.commit)).status;
    if (comparison === 'behind' || comparison === 'identical') return state;
    if (comparison !== 'ahead') throw Error('La revisione installata di FastSkillRetrieval non precede ' + candidate.ref + '.');
  }
  const project = (await blob(get, 'pyproject.toml', candidate.commit, repositories.fsr)).toString('utf8');
  const next = project.match(/^version\s*=\s*"([^"]+)"/m)?.[1];
  if (!/^name\s*=\s*"fastskillretrieval"/m.test(project) || !next) throw Error('pyproject di FastSkillRetrieval inatteso.');
  if (next.split('.')[0] !== current.split('.')[0]) throw Error('FastSkillRetrieval ' + next + ' cambia major. In uso ' + current + '.');
  const pending = next + ' (' + candidate.commit.slice(0, 12) + ')';
  if (!apply) return { ...state, pending };
  const url = 'git+https://github.com/' + repositories.fsr + '.git@' + candidate.commit;
  const pip = args => exec(python, ['-I', '-m', 'pip', '--disable-pip-version-check', 'install', '--no-input', ...args, url], home, 600000);
  const verify = () => exec(python, ['-I', '-c', fsrVerify], home, 15000).status === 0;
  // Stessa versione dichiarata con codice nuovo: reinstalla il pacchetto, poi completa le dipendenze solo se servono.
  let result = pip(['--upgrade', '--force-reinstall', '--no-deps']);
  if (result.status === 0 && !verify()) result = pip([]);
  if (result.status !== 0 || !verify()) return { ...state, pending, error: 'Installazione FastSkillRetrieval fallita: ' + pipFailure(result) };
  fs.writeFileSync(marker, candidate.commit + '\n');
  return { version: versionOf() || next, revision: candidate.commit, changed: true };
}
// Versione stabile successiva a quella in uso, senza cambio di major; null se non ce n'è.
async function headroomRelease(get, current) {
  const candidate = await stableRelease(get, repositories.headroom);
  if (!newer(candidate.version, current)) return null;
  if (candidate.version.split('.')[0] !== current.split('.')[0]) {
    throw Error('Headroom ' + candidate.version + ' cambia major. In uso Headroom ' + current + '.');
  }
  return candidate.version;
}
const headroomPip = target => ['-m', 'pip', '--disable-pip-version-check', 'install', '--no-input', '--only-binary=headroom-ai', 'headroom-ai[proxy]==' + target];
function projectHeadroom(root, platform) {
  const base = path.join(root, headroomVenv);
  return platform === 'win32'
    ? { python: path.join(base, 'Scripts', 'python.exe'), command: path.join(base, 'Scripts', 'headroom.exe') }
    : { python: path.join(base, 'bin', 'python'), command: path.join(base, 'bin', 'headroom') };
}
function runtimeVersion(python, exec, root) {
  const result = exec(python, ['-I', '-B', '-c', headroomRuntime], root, 15000);
  return result.status === 0 ? version(result.stdout.trim()) : null;
}
// Aggiorna solo il runtime Headroom installato dal kit nel progetto; una CLI esterna la segue updateExternalHeadroom.
async function updateHeadroom(root, get, exec, platform, apply) {
  const { python, command } = projectHeadroom(root, platform);
  if (!fs.existsSync(python)) return { version: null, changed: false };
  const current = runtimeVersion(python, exec, root);
  if (!current) throw Error('Runtime Headroom del progetto incompleto o con versione non riconosciuta.');
  const target = await headroomRelease(get, current);
  if (!target) return { version: current, changed: false };
  if (!apply) return { version: current, changed: false, pending: target };
  const result = exec(python, ['-I', ...headroomPip(target)], root, 600000);
  const installed = runtimeVersion(python, exec, root);
  if (result.status !== 0 || installed !== target || exec(command, ['--version'], root, 15000).status !== 0) {
    return { version: installed || current, changed: false, pending: target,
      error: 'Installazione Headroom ' + target + ' fallita: ' + pipFailure(result) + ' Chiudi le sessioni avviate con caronte start e riprova.' };
  }
  return { version: installed, changed: true };
}
// Windows non cancella file caricati da un processo: l'aggiornamento lascerebbe l'ambiente a metà. Null se si può procedere.
function busyError(running, target) {
  if (running === 0) return null;
  return (running === null
    ? 'non è stato possibile verificare se Headroom è in uso: aggiornamento a ' + target + ' rimandato.'
    : 'Headroom è in uso da ' + running + ' processi: aggiornamento a ' + target + ' rimandato.') +
    ' Chiudi le sessioni Headroom aperte e rilancia caronte update.';
}
// CLI Headroom installata con uv tool: si aggiorna solo se è l'eseguibile che caronte start sta per lanciare.
function uvHeadroomVersion(exec, root) {
  const list = exec('uv', ['tool', 'list'], root, 15000);
  return list.status === 0 ? version(String(list.stdout || '').match(/^headroom-ai\s+(v\d+\.\d+\.\d+)\s*$/m)?.[1]) : null;
}
function uvManaged(executable, exec, platform, root) {
  if (typeof executable !== 'string' || !executable) return false;
  const norm = value => { const full = path.resolve(value); return platform === 'win32' ? full.toLowerCase() : full; };
  const target = norm(executable);
  const bin = exec('uv', ['tool', 'dir', '--bin'], root, 15000);
  if (bin.status === 0 && String(bin.stdout || '').trim() &&
      target === norm(path.join(bin.stdout.trim(), platform === 'win32' ? 'headroom.exe' : 'headroom'))) return true;
  const tools = exec('uv', ['tool', 'dir'], root, 15000);
  if (tools.status !== 0 || !String(tools.stdout || '').trim()) return false;
  const relative = path.relative(norm(path.join(tools.stdout.trim(), 'headroom-ai')), target);
  return Boolean(relative) && !relative.startsWith('..') && !path.isAbsolute(relative);
}
// Motivo per cui l'aggiornamento uv non è riuscito, null se è riuscito.
function uvFailure(result, installed, current) {
  if (result.status !== 0) return pipFailure(result).replace(/\.?$/, '.');
  if (!installed) return 'versione installata non leggibile.';
  const upgraded = newer(installed, current) && installed.split('.')[0] === current.split('.')[0];
  return upgraded ? null : 'versione installata ' + installed + '.';
}
async function updateUvHeadroom(current, get, exec, platform, apply, root) {
  const target = await headroomRelease(get, current);
  if (!target) return { version: current, changed: false };
  if (!apply) return { version: current, changed: false, pending: target };
  if (platform === 'win32') {
    const error = busyError(uvHeadroomProcesses(exec, root), target);
    if (error) return { version: current, changed: false, pending: target, error };
  }
  const result = exec('uv', ['tool', 'upgrade', 'headroom-ai'], root, 600000);
  const installed = uvHeadroomVersion(exec, root);
  const reason = uvFailure(result, installed, current);
  if (reason) {
    return { version: installed || current, changed: false, pending: target,
      error: 'Aggiornamento di Headroom con uv non riuscito: ' + reason + ' Chiudi le sessioni Headroom aperte e riprova.' +
        ' Se Headroom non si avvia più, chiudi le sessioni Headroom ed esegui: uv tool upgrade --reinstall headroom-ai' };
  }
  return { version: installed, changed: true };
}
// Processi Windows avviati dall'ambiente uv di headroom-ai (proxy, wrap, mcp serve); null se non verificabile.
function uvHeadroomProcesses(exec, root) {
  const tools = exec('uv', ['tool', 'dir'], root, 15000);
  const dir = String(tools.stdout || '').trim();
  if (tools.status !== 0 || !dir) return null;
  return countProcesses(path.win32.join(dir, 'headroom-ai') + '\\', exec, root,
    '$_.ExecutablePath -and $_.ExecutablePath.StartsWith($p, [System.StringComparison]::OrdinalIgnoreCase)');
}
// Numero di processi Windows che soddisfano la condizione su $p; null se la query non riesce.
function countProcesses(value, exec, root, condition) {
  const script = "$p = '" + value.replace(/'/g, "''") + "'; @(Get-CimInstance Win32_Process | Where-Object { " + condition + ' }).Count';
  const result = exec('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], root, 15000);
  const count = String(result.stdout || '').trim();
  return result.status === 0 && /^\d+$/.test(count) ? Number(count) : null;
}
// Con pip il processo può essere il launcher headroom.exe oppure python con headroom nella riga di comando.
function pipHeadroomProcesses(executable, exec, root) {
  const python = "($_.Name -like 'python*' -and $_.CommandLine -like '*headroom*')";
  // L'interprete da solo non basta: può eseguire altri programmi dell'utente.
  return countProcesses(executable, exec, root, isPython(executable) ? python : '$_.ExecutablePath -eq $p -or ' + python);
}
const isPython = file => /^python[\d.]*(?:\.exe)?$/i.test(path.basename(file));
// Interprete scritto nel launcher: prima riga dello script su Unix, riga in coda all'eseguibile di pip su Windows.
function launcherPython(executable) {
  if (isPython(executable)) return executable;
  let content;
  try { content = fs.readFileSync(executable, 'latin1'); } catch { return null; }
  const candidates = content.split(/[\r\n]/).filter(line => line.includes('#!'))
    .map(line => line.slice(line.lastIndexOf('#!') + 2).replaceAll('"', '').trim());
  const python = Buffer.from(candidates.findLast(isPython) || '', 'latin1').toString('utf8');
  return path.isAbsolute(python) && fs.existsSync(python) ? python : null;
}
// pipx installa con pip ma tiene un proprio registro: vale come un altro gestore.
const pipState = [
  'import importlib.metadata as m, json, os, site, sys',
  'd = m.distribution("headroom-ai")',
  'user = os.path.normcase(os.path.realpath(site.getusersitepackages()))',
  'here = os.path.normcase(os.path.realpath(str(d.locate_file(""))))',
  'pipx = os.path.exists(os.path.join(sys.prefix, "pipx_metadata.json"))',
  'print(json.dumps({"version": d.version, "installer": "pipx" if pipx else (d.read_text("INSTALLER") or "").strip(),',
  '  "user": here == user, "direct": d.read_text("direct_url.json") is not None}))',
].join('\n');
function readPipState(python, exec) {
  if (!python) return null;
  // -P e non -I: un pacchetto installato con --user deve restare visibile.
  const result = exec(python, ['-P', '-c', pipState], os.homedir(), 15000);
  if (result.status !== 0) return null;
  try {
    const state = JSON.parse(result.stdout);
    return version(state.version) ? state : null;
  } catch { return null; }
}
function cliVersion(executable, exec, root) {
  const result = exec(executable, ['--version'], root, 15000);
  if (result.status !== 0) return null;
  return version(String(result.stdout || '').match(/\bheadroom\D{1,12}(\d+\.\d+\.\d+)\b/i)?.[1]);
}
function manualCommand(python, args, platform) {
  const quoted = [python, ...args].map(value => /^[\w.:\\/=-]+$/.test(value) ? value : '"' + value + '"').join(' ');
  // PowerShell esegue un percorso tra virgolette solo con &.
  return platform === 'win32' && quoted.startsWith('"') ? '& ' + quoted : quoted;
}
function pipArgs(target, user) {
  const args = ['-P', ...headroomPip(target)];
  if (user) args.splice(args.indexOf('install') + 1, 0, '--user');
  return args;
}
function pipBusy(executable, target, exec, platform, root) {
  return platform === 'win32' ? busyError(pipHeadroomProcesses(executable, exec, root), target) : null;
}
async function reportForeign(executable, get, exec, root) {
  const current = cliVersion(executable, exec, root);
  const target = current && await headroomRelease(get, current);
  if (!target) return { version: current, changed: false };
  return { version: current, changed: false, pending: target,
    hint: 'installato con un altro gestore (' + executable + '): aggiornalo con quello' };
}
function installPipHeadroom(executable, python, args, target, exec, root) {
  const result = exec(python, args, os.homedir(), 600000);
  const installed = readPipState(python, exec)?.version;
  const ready = installed === target && exec(executable, ['--version'], root, 15000).status === 0;
  if (result.status === 0 && ready) return { installed };
  return { installed, reason: result.status === 0 ? 'versione installata ' + (installed || 'non leggibile') : pipFailure(result).replace(/\.$/, '') };
}
// Headroom installato con pip, anche --user: lo aggiorna lo stesso interprete che lo esegue.
async function updatePipHeadroom(executable, get, exec, platform, apply, root) {
  const python = launcherPython(executable);
  const state = readPipState(python, exec);
  if (!state || state.installer !== 'pip' || state.direct) return reportForeign(executable, get, exec, root);
  const target = await headroomRelease(get, state.version);
  if (!target) return { version: state.version, changed: false };
  const waiting = { version: state.version, changed: false, pending: target };
  if (!apply) return waiting;
  const args = pipArgs(target, state.user);
  const manual = ' Per farlo a mano, a sessioni Headroom chiuse: ' + manualCommand(python, args, platform);
  const busy = pipBusy(executable, target, exec, platform, root);
  if (busy) return { ...waiting, error: busy + manual };
  const { installed, reason } = installPipHeadroom(executable, python, args, target, exec, root);
  if (reason) return { ...waiting, version: installed || state.version, error: 'Installazione Headroom ' + target + ' con pip non riuscita: ' + reason + '.' + manual };
  return { version: installed, changed: true };
}
// Headroom fuori dal progetto: uv o pip lo aggiornano, per gli altri gestori si segnala la versione disponibile.
async function updateExternalHeadroom(executable, get, exec, platform, apply, root) {
  if (!executable) return { version: null, changed: false };
  const relative = path.relative(path.join(root, headroomVenv), path.resolve(executable));
  if (!relative.startsWith('..') && !path.isAbsolute(relative)) return { version: null, changed: false };
  // Anche pip --user scrive in ~/.local/bin, la cartella di uv: decide l'elenco dei tool uv.
  const uv = uvManaged(executable, exec, platform, root) ? uvHeadroomVersion(exec, root) : null;
  return uv ? updateUvHeadroom(uv, get, exec, platform, apply, root) : updatePipHeadroom(executable, get, exec, platform, apply, root);
}
async function guard(operation) {
  try { return await operation(); }
  catch (error) { return { changed: false, error: error.message }; }
}
// caronte start, prima di avviare il proxy: niente timeout di hook e nessun eseguibile Headroom in uso da questa sessione.
// ECC resta alla SessionStart, come status.json.
async function startSync(root, executable, { get = api, exec = run, platform = process.platform, env = process.env } = {}) {
  return {
    fsr: await guard(() => updateFsr(env, get, exec, true, root)),
    headroom: await guard(() => updateHeadroom(root, get, exec, platform, true)),
    headroomCli: await guard(() => updateExternalHeadroom(executable, get, exec, platform, true, root)),
  };
}
async function sync(root, {
  get = api, exec = run, platform = process.platform, cache = cacheDirectory(root), env = process.env, apply = sessionApply,
  headroomExecutable,
} = {}) {
  const safe = guard;
  const results = {
    ecc: cache ? await safe(() => updateEcc(cache, get, apply.includes('ecc'))) : { version: bundled.version, changed: false },
    fsr: await safe(() => updateFsr(env, get, exec, apply.includes('fsr'), root)),
    headroom: await safe(() => updateHeadroom(root, get, exec, platform, apply.includes('headroom'))),
  };
  if (headroomExecutable) {
    results.headroomCli = await safe(() => updateExternalHeadroom(headroomExecutable, get, exec, platform, apply.includes('headroomCli'), root));
  }
  if (cache) {
    fs.mkdirSync(cache, { recursive: true });
    fs.writeFileSync(path.join(cache, 'status.json'), JSON.stringify({ checkedAt: new Date().toISOString(), ...results }, null, 2) + '\n');
  }
  return results;
}
function profileReference(root, type) {
  const name = typeof type === 'string' && type.startsWith('ecc-') ? type.slice(4) : '';
  if (!Object.hasOwn(bundled.profiles, name)) return null;
  try {
    const cache = cacheDirectory(root);
    if (cache) {
      const active = currentEcc(cache);
      const file = path.join(cache, 'ecc-' + active.commit, name + '.md');
      if (active !== bundled && fs.existsSync(file)) return file;
    }
  } catch {
    // The embedded reference stays available if the cache cannot be read.
  }
  return '.claude/routing/ecc/upstream/' + name + '.md';
}
if (require.main === module) {
  sync(process.env.CLAUDE_PROJECT_DIR || process.cwd())
    .then(result => console.log(JSON.stringify(result, null, 2)))
    .catch(error => { console.error(error.message); process.exitCode = 1; });
}
module.exports = { sync, startSync, profileReference, sessionApply, launcherPython };
