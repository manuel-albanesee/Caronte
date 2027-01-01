const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { showLogo, installationProgress } = require('./terminal-ui.cjs');
const { filePath } = require('./.claude/routing/icm.cjs');
const { prepareGateGuard, retireRtk, retireRtkHooks, retireUserRtkHooks } = require('./rtk-setup.cjs');
const { syncPermissions } = require('./rtk-permissions.cjs');
const { location: eccLocation, planEcc, setupEccRuntime } = require('./ecc-setup.cjs');
const { location: headroomLocation, planHeadroom, resolveHeadroomPython, setupHeadroom } = require('./headroom-setup.cjs');
const { planFsr, setupFsr } = require('./fsr-setup.cjs');
const { applyRepositories, canonicalRoot } = require('./repository-setup.cjs');
const { DIR, caronteEnv, ensureCaronteDir } = require('./.claude/routing/caronte-home.cjs');
const hash = b => crypto.createHash('sha256').update(b).digest('hex');
const begin = '<!-- claude-routing-kit:begin -->', end = '<!-- claude-routing-kit:end -->';
const localSettingsFile = '.claude/settings.local.json';
const formalLocalFile = '.claude/formal.local.json';
const installationFile = '.claude-routing-backups/caronte-install.json';
const sidebarPath = '.claude/skills/caronte-panel/';
const ptcLocalPrefix = 'tools/ptc-local/';
const staticAnalysisPrefix = 'tools/static-analysis/';
// Dati generati dal runner (fixture, report, log) mai distribuiti insieme ai moduli.
const ptcLocalGenerated = /^tools\/ptc-local\/(?:.*\/)?(?:fixtures|reports)\/|\.(?:jsonl|log)$|\.report\./;
// Asset singoli fuori da .claude e da tools/ptc-local: solo i percorsi esatti, mai prefissi; includono i moduli richiesti con require relativo.
const extraAssets = new Set(['tools/ub-quality/ub-quality.cjs', 'tools/ub-quality/bail-runner.cjs', 'docs/Caronte_Autopilota.md',
  'tools/formal-tools/formal-tools.cjs', 'tools/formal-tools/zip.cjs', 'docs/Caronte_Formale.md',
  'formal/synthesis/check.cjs', 'formal/synthesis/reservation-check.cjs', 'formal/synthesis/budget-enumerate.cjs',
  'formal/synthesis/reservation.cjs', 'formal/synthesis/translation.cjs', 'formal/synthesis/core.cjs',
  'formal/synthesis/replay.cjs', 'formal/synthesis/b01.cjs', 'formal/synthesis/obligations.cjs',
  'formal/synthesis/spec.cjs', 'formal/synthesis/b01-source.json', 'formal/synthesis/scope.json',
  'evidence/F01.02.04/snapshot.json']);
function kitAsset(rel) {
  if (extraAssets.has(rel)) return true;
  if (rel.startsWith(ptcLocalPrefix)) return !ptcLocalGenerated.test(rel);
  if (rel.startsWith(staticAnalysisPrefix)) return !rel.split('/').includes('node_modules');
  return rel.startsWith('.claude/') &&
    !['.claude/settings.json', localSettingsFile, formalLocalFile].includes(rel.toLowerCase()) &&
    ![eccLocation, headroomLocation].some(location => rel.toLowerCase() === location || rel.toLowerCase().startsWith(location + '/')) &&
    !rel.startsWith('.claude/skills/caronte-panel/.claude-plugin/types/') &&
    rel !== '.claude/skills/caronte-panel/tsconfig.json';
}

function atomicWrite(file, content, mode = 0o666) {
  const temp = file + '.' + crypto.randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temp, content, { flag: 'wx', mode });
    fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

// Registra i server MCP del progetto in un solo .mcp.json: "fsr" solo con la dipendenza gestita, "ptc" di default (opt-out CARONTE_PTC_MCP=off).
// I moduli si caricano qui, in modo pigro.
function mcpSteps(root, withFsr, ptcOff) {
  const steps = [];
  if (withFsr) {
    const fsrMcp = require('./fsr-mcp.cjs');
    steps.push({ module: fsrMcp, entry: fsrMcp.serverEntry(root), remove: false });
  }
  const ptcMcp = require('./ptc-mcp.cjs');
  steps.push({ module: ptcMcp, entry: ptcMcp.serverEntry(root), remove: ptcOff });
  return steps;
}
function planMcp(root, settings, withFsr, plan) {
  const ptcOff = String(process.env.CARONTE_PTC_MCP ?? '').toLowerCase() === 'off';
  const mcpPath = filePath(root, '.mcp.json');
  const mcp = fs.existsSync(mcpPath) ? JSON.parse(fs.readFileSync(mcpPath, 'utf8').replace(/^﻿/, '')) : undefined;
  let merged = mcp;
  for (const { module, entry, remove } of mcpSteps(root, withFsr, ptcOff)) {
    merged = remove ? module.removeMcp(merged, entry) : module.mergeMcp(merged, entry);
    remove ? module.removeSettings(settings) : module.mergeSettings(settings);
  }
  if (merged !== mcp) plan('.mcp.json', Buffer.from(JSON.stringify(merged, null, 2) + '\n'));
}

const hashGroups = ['hashes', 'v2Hashes', 'v21Hashes', 'v232Hashes', 'v24Hashes', 'outputFilterHashes', 'dashboardHashes',
  'v25Hashes', 'v26Hashes', 'coordinatorStopHashes', 'preEccFullHashes', 'ptcDefaultHashes', 'ptcV3Hashes', 'sidebarHashes'];

// Hash noti di un file nelle versioni precedenti; sidebarHashes contiene elenchi.
function knownHashes(previous, rel) {
  return hashGroups.flatMap(group => previous[group]?.[rel] ?? []);
}

function staticAnalysisFiles(root) {
  const base = 'tools/static-analysis';
  if (!fs.existsSync(path.join(root, base))) return [];
  const list = folder => fs.readdirSync(path.join(root, folder), { withFileTypes: true }).flatMap(entry => {
    const rel = folder + '/' + entry.name;
    if (!kitAsset(rel)) return [];
    if (entry.isDirectory()) return list(rel);
    return entry.isFile() ? [rel] : [];
  });
  return list(base);
}

function presentExtraAssets(root) {
  return [...[...extraAssets].filter(rel => fs.existsSync(path.join(root, rel))), ...staticAnalysisFiles(root)];
}

function install(target, dry = false, configureGate = null, enableFullEcc = false, {
  snapshot, installedFiles, automatic = false, manageEcc = false, progress, dependencyPaths = {}, headroomPython,
} = {}) {
  const root = canonicalRoot(target), source = __dirname;
  if (root === canonicalRoot(source)) throw Error('Scegli la root del progetto, non la cartella del kit.');
  const readSource = rel => snapshot ? snapshot.files.get(rel) : fs.readFileSync(path.join(source, rel));
  const previous = JSON.parse(readSource('previous-files.json'));
  const changes = [];
  const backedUpSidebar = [];
  function readTarget(rel) {
    const p = filePath(root, rel);
    const stat = fs.lstatSync(p, { throwIfNoEntry: false });
    if (stat && !stat.isFile()) throw Error('Percorso di installazione non regolare: ' + rel);
    return { p, before: stat ? fs.readFileSync(p) : null, mode: stat?.mode };
  }
  function plan(rel, content, { p, before, mode } = readTarget(rel)) {
    if (before && before.equals(content)) return;
    changes.push({ rel, p, before, content, mode });
  }
  const claude = readTarget('CLAUDE.md');
  let text = claude.before?.toString('utf8') ?? '';
  const installed = text.indexOf(begin) >= 0 && text.indexOf(end) > text.indexOf(begin) &&
    (readTarget(installationFile).before !== null || readTarget('.claude/hooks/sync-dependencies.cjs').before !== null);
  function planAsset(rel) {
    const content = readSource(rel), target = readTarget(rel), { before } = target;
    if (before && !before.equals(content)) {
      const known = knownHashes(previous, rel);
      const installedAsset = installedFiles?.get(rel);
      if (installedAsset) known.push(hash(installedAsset), hash(installedAsset.toString('utf8').replace(/\r\n/g, '\n')));
      const digest = hash(before);
      const normalized = hash(before.toString('utf8').replace(/\r\n/g, '\n'));
      if (![digest, normalized].some(value => known.includes(value))) {
        if (!installed || !rel.startsWith(sidebarPath)) {
          throw Error('Conflitto, file personalizzato: ' + rel + '. Nessuna modifica applicata.');
        }
        backedUpSidebar.push(rel);
      }
    }
    plan(rel, content, target);
  }
  function walk(folder) {
    for (const entry of fs.readdirSync(path.join(source, folder), { withFileTypes: true })) {
      const rel = folder + '/' + entry.name;
      if (!kitAsset(rel) || rel === '.claude/skills/caronte-panel/.claude-plugin/types') continue;
      if (entry.isDirectory()) walk(rel);
      else if (entry.isFile()) planAsset(rel);
    }
  }
  if (snapshot) {
    for (const rel of snapshot.files.keys()) if (kitAsset(rel)) planAsset(rel);
  } else {
    walk('.claude');
    presentExtraAssets(source).forEach(planAsset);
    if (fs.existsSync(path.join(source, 'tools/ptc-local'))) walk('tools/ptc-local');
  }
  const block = begin + '\n' + readSource('CLAUDE.md').toString('utf8').trim() + '\n' + end;
  if (text.includes(begin) || text.includes(end)) {
    if (text.split(begin).length !== 2 || text.split(end).length !== 2 || text.indexOf(begin) > text.indexOf(end)) throw Error('Marker routing incoerenti in CLAUDE.md.');
    text = text.slice(0, text.indexOf(begin)) + block + text.slice(text.indexOf(end) + end.length);
  } else if (text.includes(previous.claude.trim())) text = text.replace(previous.claude.trim(), block);
  else {
    if (/^# Routing dei modelli e ICM\s*$/m.test(text)) throw Error('Blocco routing personalizzato in CLAUDE.md: integrare il diff prima di installare.');
    text = text.trimEnd() + (text.trim() ? '\n\n' : '') + block + '\n';
  }
  plan('CLAUDE.md', Buffer.from(text), claude);
  const settingsPath = filePath(root, localSettingsFile);
  const settings = fs.existsSync(settingsPath) ? JSON.parse(fs.readFileSync(settingsPath, 'utf8').replace(/^\uFEFF/, '')) : {};
  if (!settings || Array.isArray(settings) || typeof settings !== 'object') throw Error('settings.local.json deve essere un oggetto JSON.');
  const sample = JSON.parse(readSource('.claude/settings.routing.example.json'));
  const projectPath = filePath(root, '.claude/settings.json');
  const rtkHooks = { removed: [], manual: [] };
  let project = {};
  if (fs.existsSync(projectPath)) {
    project = JSON.parse(fs.readFileSync(projectPath, 'utf8').replace(/^\uFEFF/, ''));
    if (!project || Array.isArray(project) || typeof project !== 'object') throw Error('settings.json deve essere un oggetto.');
    const before = JSON.stringify(project);
    for (const [event, incoming] of Object.entries(sample.hooks)) {
      const names = incoming.flatMap(g => g.hooks.flatMap(h => h.args || [])).map(a => a.split('/').pop());
      if (project.hooks?.[event]) {
        if (!Array.isArray(project.hooks[event])) throw Error('Evento hook di progetto non valido.');
        project.hooks[event] = project.hooks[event].map(g => ({...g, hooks:(g.hooks || []).filter(h => !names.some(n => (h.args || []).some(a => a.replaceAll('\\', '/').endsWith('/' + n))))})).filter(g => g.hooks.length);
      }
    }
    retireRtkHooks(project, '.claude/settings.json', rtkHooks);
    if (JSON.stringify(project) !== before) plan('.claude/settings.json', Buffer.from(JSON.stringify(project, null, 2) + '\n'));
  }
  settings.model ??= sample.model; settings.effortLevel ??= sample.effortLevel;
  if (automatic) {
    settings.autoCompactEnabled ??= sample.autoCompactEnabled;
    settings.autoCompactWindow ??= sample.autoCompactWindow;
  } else {
    settings.autoCompactEnabled = sample.autoCompactEnabled;
    settings.autoCompactWindow = sample.autoCompactWindow;
    for (const model of Object.values(settings.modelSettings || {})) {
      if (model && Object.hasOwn(model, 'autoCompactWindow')) model.autoCompactWindow = sample.autoCompactWindow;
    }
  }
  const configuredPaths = {};
  if (manageEcc) {
    for (const name of ['ecc', 'headroom']) {
      const key = 'CARONTE_' + name.toUpperCase() + '_PATH';
      const value = dependencyPaths[name] ?? settings.env?.[key] ?? process.env[key];
      if (value) configuredPaths[name] = path.resolve(root, value);
      if (dependencyPaths[name]) settings.env = { ...settings.env, [key]: configuredPaths[name] };
    }
  }
  const ecc = manageEcc ? planEcc(root, settings, project, configuredPaths.ecc) : null;
  if (headroomPython) progress?.('Headroom: verifico il runtime tramite Python da ' + headroomPython + '.', undefined, 'Headroom', 0);
  const headroom = manageEcc ? planHeadroom(root, configuredPaths.headroom, headroomPython) : null;
  const fsr = manageEcc ? planFsr({ root }) : null;
  const repositories = [ecc, headroom].filter(plan => plan?.spec);
  for (const repo of repositories) {
    if (repo.report.status === 'present') progress?.(repo.spec.name + ': repository già presente, riuso la copia locale.', undefined, repo.spec.name, repo.spec.name === 'ECC' ? 100 : 25);
  }
  if (enableFullEcc || ecc) settings.env = { ...settings.env, CARONTE_ECC_FULL: '1' };
  const fullEcc = (settings.env?.CARONTE_ECC_FULL ?? project.env?.CARONTE_ECC_FULL) === '1';
  settings.env = fullEcc ? { ...settings.env } : automatic
    ? { ...sample.env, ...settings.env } : { ...settings.env, ...sample.env };
  settings.env = { ...settings.env, ...caronteEnv(root) };
  retireRtk(root, settings, rtkHooks);
  const overrides = ['CLAUDE_CODE_AUTO_COMPACT_WINDOW', 'CLAUDE_AUTOCOMPACT_PCT_OVERRIDE', 'DISABLE_AUTO_COMPACT', 'DISABLE_COMPACT']
    .filter(key => [process.env, settings.env, project.env].some(env => env?.[key]));
  const summary = { model: settings.model, autoCompactWindow: settings.autoCompactWindow, caronte: DIR };
  if (fullEcc) summary.eccFull = true;
  if (ecc) {
    summary.ecc = ecc.report;
    if (ecc.report.status === 'external') progress?.('ECC: riuso il plugin già abilitato da ' + ecc.report.path + '.', undefined, 'ECC', 100);
  }
  if (headroom) {
    summary.headroom = headroom.report;
    if (headroom.report.runtime === 'present') {
      const detail = headroom.report.status === 'external' ? 'riuso ' + headroom.report.executable + '.' : 'ambiente Python già installato.';
      progress?.('Headroom ' + headroom.report.version + ': ' + detail, undefined, 'Headroom', 100);
    } else if (headroom.report.runtime === 'planned') {
      progress?.('Headroom: runtime del progetto da completare.');
    }
  }
  if (fsr) {
    summary.fsr = fsr.report;
    if (fsr.report.status === 'present') progress?.('FastSkillRetrieval: già installato all’ultima revisione verificata.', undefined, 'FSR', 100);
  }
  if (overrides.length) summary.checkEnvironmentOverrides = overrides;
  settings.hooks ??= {};
  if (Array.isArray(settings.hooks) || typeof settings.hooks !== 'object') throw Error('hooks non valido.');
  for (const [event, incoming] of Object.entries(sample.hooks)) {
    const old = settings.hooks[event] || [];
    if (!Array.isArray(old)) throw Error('Evento hook non valido: ' + event);
    const ownNames = incoming.flatMap(x => x.hooks.flatMap(h => h.args || [])).map(x => x.split('/').pop());
    const retained = old.map(group => ({ ...group, hooks: (group.hooks || []).filter(h => !ownNames.some(n => (h.args || []).some(a => a.replaceAll('\\', '/').endsWith('/' + n)))) })).filter(g => g.hooks.length);
    settings.hooks[event] = [...retained, ...incoming];
  }
  if (sample.permissions?.ask?.length) {
    if (settings.permissions !== undefined && (!settings.permissions || Array.isArray(settings.permissions) || typeof settings.permissions !== 'object')) throw Error('permissions non valido.');
    settings.permissions ??= {};
    const ask = settings.permissions.ask ?? [];
    if (!Array.isArray(ask)) throw Error('permissions.ask non valido.');
    settings.permissions.ask = [...ask, ...sample.permissions.ask.filter(rule => !ask.includes(rule))];
  }
  if (configureGate) {
    progress?.('Controllo GateGuard.', 1, 'GateGuard', 0);
    const { entry, ...status } = configureGate({ dry, settings, bundledGateGuard: ecc?.gateGuard });
    if (entry) settings.hooks.PreToolUse.unshift(entry);
    summary.gateGuard = status;
  }
  summary.rtkHooks = rtkHooks;
  syncPermissions(settings);
  planMcp(root, settings, !!fsr, plan);
  plan(localSettingsFile, Buffer.from(JSON.stringify(settings, null, 2) + '\n'));
  if (snapshot) plan(installationFile, Buffer.from(JSON.stringify({ revision: snapshot.revision }) + '\n'));
  summary.changed = changes.map(x => x.rel);
  if (snapshot) summary.revision = snapshot.revision;
  if (backedUpSidebar.length) summary.backedUpSidebar = backedUpSidebar;
  for (const repo of repositories) {
    if (repo.report.status === 'planned' || repo.exclude || repo.report.runtime === 'planned') summary.changed.push(repo.spec.location);
  }
  if (!dry) ensureCaronteDir(root);
  if (dry || !summary.changed.length) {
    // FastSkillRetrieval è opzionale: si installa dal repository ufficiale anche quando i file del kit non cambiano.
    if (!dry && fsr?.report.status === 'planned') setupFsr(fsr, { progress });
    return { dryRun: dry, ...summary };
  }
  if (changes.length) progress?.('Aggiorno i file di Caronte nel progetto.', 2);
  const backupName = '.claude-routing-backups/' + new Date().toISOString().replace(/[:.]/g, '-') + '-' + process.pid;
  const backup = filePath(root, backupName); fs.mkdirSync(backup, { recursive: true });
  fs.writeFileSync(path.join(backup, 'manifest.json'), JSON.stringify(changes.map(x => ({ path: x.rel, existed: !!x.before })), null, 2));
  for (const c of changes) if (c.before) { const p = path.join(backup, c.rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, c.before); }
  const applied = [];
  try {
    for (const c of changes) {
      fs.mkdirSync(path.dirname(c.p), { recursive: true });
      atomicWrite(c.p, c.content, c.mode);
      applied.push(c);
    }
    if (repositories.length) applyRepositories(root, repositories, atomicWrite, progress);
  } catch (e) {
    for (const c of applied.reverse()) {
      if (c.before) atomicWrite(c.p, c.before, c.mode);
      else fs.rmSync(c.p, { force: true });
    }
    throw e;
  }
  if (ecc?.report.runtime === 'planned') {
    try {
      setupEccRuntime(ecc.folder, { progress });
      ecc.report.runtime = 'present';
    } catch (error) {
      ecc.report.error = 'Runtime Node di ECC: ' + error.message;
    }
  }
  if (headroom?.report.runtime === 'planned') setupHeadroom(root, headroom, false, progress);
  if (fsr?.report.status === 'planned') setupFsr(fsr, { progress });
  return { ...summary, backup: backupName };
}
// A installazione riuscita il manifest del backup riceve l'impronta di ogni file: caronte rollback riconosce così le modifiche fatte dopo.
function installRecorded(target, ...options) {
  const result = install(target, ...options);
  if (result.backup) recordFingerprints(canonicalRoot(target), result.backup);
  return result;
}
function recordFingerprints(root, backup) {
  const file = path.join(root, backup, 'manifest.json');
  const entries = JSON.parse(fs.readFileSync(file, 'utf8')).map(entry => ({ ...entry, installed: hash(fs.readFileSync(path.join(root, entry.path))) }));
  atomicWrite(file, JSON.stringify({ version: 2, createdAt: new Date().toISOString(), entries }, null, 2));
}

const USAGE = 'Caronte — node install.cjs <project-root> [--dry-run | --verify] [--ecc-full] [--gate-rtk=<percorso-gateguard>]\n' +
  '         [--ecc-path=<directory>] [--headroom-path=<eseguibile>]\n' +
  '         [--headroom-python[=<percorso assoluto>]]\n' +
  '         node install.cjs --enable-auto-update | --disable-auto-update';
const RTK_PATH_GONE = 'L’opzione --rtk-path non è più supportata: Caronte non gestisce più RTK, l’output lo comprime Headroom.';
const FLAGS = ['--dry-run', '--verify', '--ecc-full', '--headroom-python'];
function splitArgs(args) {
  const named = {}, flags = [], targets = [];
  for (const arg of args) {
    const option = /^--(gate-rtk|ecc-path|headroom-path|headroom-python)=(.*)$/.exec(arg);
    if (option) {
      const [, name, value] = option;
      if (!value.trim() || Object.hasOwn(named, name)) throw Error(USAGE);
      named[name] = value;
    } else if (/^--rtk-path(=|$)/.test(arg)) throw Error(RTK_PATH_GONE);
    else (arg.startsWith('--') ? flags : targets).push(arg);
  }
  return { named, flags, targets };
}
function checkArgs({ named, flags, targets }) {
  const both = (first, second) => first && second;
  if (targets.length !== 1 || new Set(flags).size !== flags.length || !flags.every(flag => FLAGS.includes(flag)) ||
      both(flags.includes('--dry-run'), flags.includes('--verify')) ||
      both(flags.includes('--headroom-python'), named['headroom-python'])) throw Error(USAGE);
}
function parseCli(args) {
  const parts = splitArgs(args), { named, flags, targets } = parts;
  checkArgs(parts);
  const python = named['headroom-python'] ?? flags.includes('--headroom-python');
  if (python && named['headroom-path']) throw Error('Scegli --headroom-path oppure --headroom-python.');
  return {
    target: targets[0], verify: flags.includes('--verify'), readOnly: flags.includes('--dry-run') || flags.includes('--verify'),
    fullEcc: flags.includes('--ecc-full'), gateGuard: named['gate-rtk'], python,
    dependencyPaths: { ecc: named['ecc-path'], headroom: named['headroom-path'] },
  };
}
const rtkHooksClear = ({ removed, manual, user }) => !removed.length && !manual.length &&
  ['nessun hook', 'rimosso'].includes(user.status) && !user.manual;
const isComplete = ({ changed, headroom, fsr, gateGuard, rtkHooks, formal }) => changed.length === 0 && headroom.runtime === 'present' &&
  fsr?.status === 'present' && gateGuard?.hook === 'reused' && rtkHooksClear(rtkHooks) && formal.status === 'present';
// Messaggio finale e uscita di un'installazione vera: 1 se una dipendenza ha dato errore.
function installOutcome({ changed, ecc, headroom, fsr, formal, gateGuard, rtkHooks }) {
  if ([ecc, headroom, fsr, formal, gateGuard, rtkHooks.user].some(part => part?.error)) return { exit: 1, message: ['Installazione incompleta. Il riepilogo indica le dipendenze da verificare.'] };
  return { exit: 0, message: [changed.length ? 'Installazione completata.' : 'Installazione già aggiornata.', 7] };
}
function retireUser(result, readOnly, tools) {
  const retire = tools.retireUserRtkHooks ?? retireUserRtkHooks;
  try {
    result.rtkHooks.user = retire({ dry: readOnly, headroom: result.headroom, write: atomicWrite });
  } catch (error) {
    result.rtkHooks.user = { status: 'errore', error: error.message };
  }
}
function reportUserRtk({ rtkHooks }, progress) {
  const user = rtkHooks.user;
  if (user.status === 'rimosso') progress('RTK: hook autonomo tolto da ' + user.file + ' (copia: ' + user.backup + ').');
  if (user.note) progress('RTK: ' + user.note);
}
async function runInstall(options, tools) {
  const { installFromCheckout, setupFormal } = tools;
  const { target, readOnly, fullEcc, gateGuard, python, dependencyPaths } = options;
  const headroomPython = python ? resolveHeadroomPython(python) : undefined;
  const progress = readOnly ? undefined : installationProgress();
  if (progress) await showLogo();
  progress?.('Preparo l’installazione in ' + target + '.');
  const result = installFromCheckout(target, readOnly, config => prepareGateGuard({ ...config, gateGuard }), fullEcc,
    { manageEcc: true, progress, dependencyPaths, headroomPython });
  retireUser(result, readOnly, tools);
  if (progress) reportUserRtk(result, progress);
  result.formal = setupFormal({ dry: readOnly, progress });
  return { result, progress };
}
function conclude({ verify, readOnly }, { result, progress }) {
  if (verify) {
    result.verified = isComplete(result);
    return result.verified ? 0 : 1;
  }
  if (readOnly) return 0;
  const { exit, message } = installOutcome(result);
  progress(...message);
  return exit;
}
const AUTO_UPDATE = ['--enable-auto-update', '--disable-auto-update'];
async function cli(args, tools = { ...require('./auto-update.cjs'), ...require('./formal-setup.cjs') }) {
  if (args.includes('--help') || args.includes('-h')) return console.log(USAGE);
  if (Number(process.versions.node.split('.')[0]) < 22) throw Error('Caronte requires Node.js 22 or later.');
  if (args.length === 1 && AUTO_UPDATE.includes(args[0])) {
    return console.log(JSON.stringify(tools.configureAutoUpdate(args[0] === AUTO_UPDATE[0]), null, 2));
  }
  const options = parseCli(args), done = await runInstall(options, tools);
  if (conclude(options, done)) process.exitCode = 1;
  console.log(JSON.stringify(done.result, null, 2));
}
module.exports = { install: installRecorded, atomicWrite, kitAsset, extraAssets, presentExtraAssets, knownHashes, installationFile, begin, end, parseCli, cli };
if (require.main === module) {
  cli(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1; });
}
