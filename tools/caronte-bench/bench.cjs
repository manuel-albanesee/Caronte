'use strict';
// Runner del bench-kit: nucleo puro e guscio con effetti iniettati (install, spawn, clock, measure, reviewer).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const cp = require('node:child_process');
const T = require('./tasks.cjs');
const quality = require('./quality.cjs');
const review = require('./review.cjs');
const verdict = require('./verdict.cjs');
const { mulberry32 } = require('../ptc-bench/scenarios-v3.cjs');
const { atomicWrite, spawnPlan } = require('../ptc-bench/live-v3.cjs');

const REPO = path.resolve(__dirname, '..', '..');
const ARMS = ['A', 'B', 'C'];
const KIT_TOOLS = ['rtk', 'crapper', 'dryer', 'mutator'].flatMap((n) => [n, `${n}.exe`, `${n}.cmd`]);

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const fileSha = (file) => sha256(fs.readFileSync(file));
const loadProtocol = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const slash = (p) => String(p).replace(/\\/g, '/');
const holds = (value, dir) => slash(value).toLowerCase().includes(slash(dir).toLowerCase());
const holdsDir = (value, dir) => new RegExp(`${slash(dir).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9._-])`, 'i').test(slash(value));
const within = (entry, dir) => {
  const e = slash(entry).toLowerCase().replace(/\/+$/, '');
  const d = slash(dir).toLowerCase().replace(/\/+$/, '');
  return e === d || e.startsWith(`${d}/`);
};

// Overlay del braccio B: valida tutto, calcola i testi, poi scrive; restituisce i percorsi toccati.
const OVERLAY_PATH = /^\.claude\/(hooks|routing)\/[A-Za-z0-9._-]+\.cjs$/;
const overlayHeadOk = (ov) => ov.arm === 'B' && ov.distributed === false && ov.experimental === true && ov.scope === 'light-path-off';
const overlayEditOk = (e) => Boolean(e) && typeof e.find === 'string' && e.find !== '' && typeof e.replace === 'string';
const overlayReasonOk = (f) => typeof f.reason === 'string' && f.reason.trim().length >= 30;
const overlayFileOk = (f) => Boolean(f) && OVERLAY_PATH.test(f.path || '') && overlayReasonOk(f)
  && Array.isArray(f.edits) && f.edits.length > 0 && f.edits.every(overlayEditOk);
function overlayProblems(ov) {
  const files = Array.isArray(ov.files) ? ov.files : [];
  const checks = [
    ['intestazione', overlayHeadOk(ov)],
    ['numero-file', files.length <= 4],
    ['file', files.every(overlayFileOk)],
    ['duplicati', new Set(files.map((f) => f && f.path)).size === files.length],
  ];
  return checks.filter(([, ok]) => !ok).map(([name]) => name);
}

function applyOverlay(proj, ov) {
  const problems = overlayProblems(ov);
  if (problems.length) throw new Error(`overlay non valido: ${problems.join(', ')}`);
  const root = path.resolve(proj);
  const planned = ov.files.map((f) => {
    const file = path.resolve(root, ...f.path.split('/'));
    if (!within(file, root)) throw new Error(`overlay fuori dal progetto: ${f.path}`);
    return { path: f.path, file, text: f.edits.reduce((text, e) => T.applyPatch(text, e.find, e.replace), fs.readFileSync(file, 'utf8')) };
  });
  for (const p of planned) fs.writeFileSync(p.file, p.text);
  return planned.map((p) => p.path).sort();
}

// Piano delle sessioni
const planRow = (arm, task, rep, warmup = false) => ({ id: warmup ? 'warmup-1' : `${arm}-${task}-r${rep}`, arm, task, rep, warmup });
const isSingle = (task, rep) => rep > 1 && ['T2', 'T6'].includes(task);

function shuffle(rows, rnd) {
  const a = rows.slice();
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function planSessions(P, { pilot = false } = {}) {
  const rnd = mulberry32(P.decisionRule.bootstrap.seed);
  const tasks = pilot ? P.pilot.tasks : P.tasks.map((t) => t.id);
  const arms = pilot ? P.pilot.arms : ARMS;
  const reps = pilot ? 1 : P.reps;
  const all = [];
  for (let rep = 1; rep <= reps; rep += 1) for (const t of tasks) for (const a of arms) all.push(planRow(a, t, rep));
  const main = all.filter((r) => !isSingle(r.task, r.rep));
  const last = all.filter((r) => isSingle(r.task, r.rep));
  const rows = [...shuffle(main.filter((r) => r.rep === 1), rnd), ...shuffle(main.filter((r) => r.rep !== 1), rnd), ...shuffle(last, rnd)];
  return [planRow(arms[0], tasks[0], 0, true), ...rows];
}

const maxResumesFor = (P, cuts) => (cuts.includes('resume=0') ? 0 : P.maxResumes);
const applyCuts = (rows, cuts) => rows.filter((r) => !(cuts.includes('rep-singola-T2-T6') && isSingle(r.task, r.rep)));
const reviewReps = (cuts) => (cuts.includes('review-rep-singola') ? [1] : [1, 2]);

// Ambiente e argomenti di sessione
const isPathKey = (k) => /^path$/i.test(k);
const hasKitTool = (dir, exists) => KIT_TOOLS.some((n) => exists(path.join(dir, n)));

function stripPath(value, { repo, ubToolsDir, hideTools, exists = fs.existsSync }) {
  return String(value).split(path.delimiter).filter((e) => e !== ''
    && !within(e, repo)
    && !(hideTools && ((ubToolsDir && within(e, ubToolsDir)) || hasKitTool(e, exists)))).join(path.delimiter);
}

const DROP_ALL = /^(CLAUDE|NODE_OPTIONS$|NODE_TEST|CARONTE_SKILL_INDEX$)/i;
const DROP_A = /^(CARONTE|FSR|RTK|ECC|UB)_/i;

const envDropped = (k, vanilla) => DROP_ALL.test(k) || (vanilla && DROP_A.test(k));
function filteredEnv(base, ctx, vanilla) {
  const out = {};
  for (const [k, v] of Object.entries(base)) {
    if (typeof v !== 'string' || envDropped(k, vanilla)) continue;
    if (isPathKey(k)) out[k] = stripPath(v, { repo: ctx.repo, ubToolsDir: ctx.ubToolsDir, hideTools: vanilla });
    else if (!holds(v, ctx.repo)) out[k] = v;
  }
  return out;
}
function withCargo(out, home) {
  const key = Object.keys(out).find(isPathKey) || 'PATH';
  out[key] = [path.join(home, '.cargo', 'bin'), out[key]].filter(Boolean).join(path.delimiter);
}
// Posizione FSR usata dall'installatore e dagli hook: dentro il progetto.
const fsrHome = (project) => path.join(path.resolve(project), '.caronte', '.fsr');
// Il percorso leggero e sempre esplicito: spento per B, acceso per gli altri bracci con kit.
const LIGHT_KEY = /^CARONTE_LIGHT$/i;
const lightFor = (arm) => (arm === 'B' ? 'off' : 'on');
function kitEnv(out, base, ctx, arm) {
  for (const k of Object.keys(out)) if (LIGHT_KEY.test(k)) delete out[k];
  out.CARONTE_LIGHT = lightFor(arm);
  const ub = ctx.ubToolsDir || base.UB_TOOLS_DIR;
  if (ub) out.UB_TOOLS_DIR = ub;
  if (ctx.home) withCargo(out, ctx.home);
  out.FSR_HOME = fsrHome(ctx.project);
}
function sessionEnvFor(arm, ctx) {
  const base = ctx.baseEnv || process.env;
  const out = filteredEnv(base, ctx, arm === 'A');
  out.CLAUDE_CONFIG_DIR = ctx.config;
  if (ctx.home) { out.HOME = ctx.home; out.USERPROFILE = ctx.home; }
  if (arm !== 'A') kitEnv(out, base, ctx, arm);
  return out;
}

const taskOf = (P, task) => (typeof task === 'string' ? P.tasks.find((t) => t.id === task) : task);
const promptFor = (arm, task) => task.goal;
const resumePromptFor = (arm, P) => P.resumeMessage;
const armTreatment = (arm, task, P) => (arm === 'A' ? [] : P.arms[arm === 'B' && task.bProcedure === 'leggera' ? 'B' : 'C'].treatment);

function claudeTail(P) {
  const s = P.session;
  return ['--output-format', 'stream-json', '--verbose', '--model', s.model, '--permission-mode', s.permissionMode,
    '--max-budget-usd', String(s.maxBudgetUsdPerSession), '--allowedTools', s.allowedTools.join(' '), '--strict-mcp-config'];
}
const mcpFor = (arm) => (arm === 'A' ? [] : ['--mcp-config', '.mcp.json']);
const claudeArgsFor = (arm, task, P, { prompt } = {}) => ['-p', prompt === undefined ? promptFor(arm, task, P) : prompt, ...claudeTail(P), ...mcpFor(arm)];
const resumeArgsFor = (arm, task, P, { sessionId }) => ['-p', resumePromptFor(arm, P), '--resume', sessionId, ...claudeTail(P), ...mcpFor(arm)];

// Isolamento del progetto
const expandPath = (p, ctx) => p.split('${KIT_REPO}').join(ctx.repo).split('${ORACLE_DIR}').join(ctx.oracleDir);
function denyRules(P, ctx) {
  return P.session.denyPaths.flatMap((raw) => {
    const p = slash(expandPath(raw, ctx));
    const abs = p.startsWith('/') ? `/${p}` : p;
    return [`Read(${abs}/**)`, `Edit(${abs}/**)`, `Bash(cat ${abs}:*)`];
  });
}

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const writeJson = (file, obj) => fs.writeFileSync(file, `${JSON.stringify(obj, null, 2)}\n`);

const RTK_READS = ['read', 'cat', 'grep', 'git status', 'git diff', 'git log', 'git show', 'git ls-files'];
const bashPrefix = (rule) => (/^Bash\((.*):\*\)$/.exec(rule) || [])[1];
function rtkAllow(P) {
  const mapped = P.session.allowedTools.map(bashPrefix).filter((x) => x !== undefined);
  return [...new Set([...mapped, ...RTK_READS].map((x) => `Bash(rtk ${x}:*)`))];
}
const NODE_OPT = 'NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"';
function qualityAllow(ctx) {
  const tool = (s) => [s, ...(ctx.ubToolsDir ? [`${slash(ctx.ubToolsDir)}/${s}/${s}`] : [])].flatMap((n) => [n, `${NODE_OPT} ${n}`]);
  const cmds = [`${NODE_OPT} node`, `${NODE_OPT} rtk node`, ...['crapper', 'dryer', 'mutator'].flatMap(tool)];
  return [...new Set(cmds)].map((x) => `Bash(${x}:*)`);
}

function writeSettings(project, deny, name, allow = []) {
  const file = path.join(project, '.claude', name);
  const cur = fs.existsSync(file) ? readJson(file) : {};
  const perms = cur.permissions || {};
  const merged = allow.length ? { allow: [...new Set([...(perms.allow || []), ...allow])] } : {};
  fs.mkdirSync(path.dirname(file), { recursive: true });
  writeJson(file, { ...cur, permissions: { ...perms, ...merged, deny: [...new Set([...(perms.deny || []), ...deny])] } });
}

function applyArmB(project, task, ctx) {
  if (task.bProcedure !== 'leggera') return;
  const dir = path.join(__dirname, 'arms', 'B');
  applyOverlay(project, readJson(path.join(dir, 'overlay.json')));
  const md = path.join(project, 'CLAUDE.md');
  const cur = fs.existsSync(md) ? fs.readFileSync(md, 'utf8') : '';
  fs.writeFileSync(md, `${cur}${cur && !cur.endsWith('\n') ? '\n' : ''}\n${fs.readFileSync(path.join(dir, 'CLAUDE.append.md'), 'utf8')}`);
}

function setupArm(arm, task, P, ctx) {
  fs.mkdirSync(ctx.project, { recursive: true });
  fs.mkdirSync(ctx.config, { recursive: true });
  T.writeWorkspace(task.id, ctx.project);
  if (arm !== 'A') {
    ctx.install(ctx.project, arm, ctx);
    if (arm === 'B') applyArmB(ctx.project, task, ctx);
  }
  if (arm === 'A') writeSettings(ctx.project, denyRules(P, ctx), 'settings.json');
  else writeSettings(ctx.project, denyRules(P, ctx), 'settings.local.json', [...rtkAllow(P), ...qualityAllow(ctx)]);
  return { project: ctx.project, treatment: armTreatment(arm, task, P) };
}

function defaultInstall(project, arm, ctx) {
  const r = cp.spawnSync(process.execPath, [path.join(ctx.repo || REPO, 'install.cjs'), project, '--ecc-full'], {
    env: sessionEnvFor(arm, ctx), encoding: 'utf8', timeout: 600000,
  });
  if (r.status !== 0) throw new Error(`install fallita (stato ${r.status}): ${String(r.stderr || '').slice(0, 300)}`);
  if (arm !== 'A') (ctx.buildIndex || buildFsrIndex)(project, arm, ctx);
}

// Il progetto temporaneo deve essere "trusted" nella config temporanea, altrimenti i plugin di progetto (ECC) non si caricano.
function trustProject(config, project) {
  const file = path.join(config, '.claude.json');
  const cur = fs.existsSync(file) ? readJson(file) : {};
  const key = fs.realpathSync(project);
  const projects = { ...(cur.projects || {}) };
  projects[key] = { ...(projects[key] || {}), hasTrustDialogAccepted: true };
  fs.writeFileSync(file, JSON.stringify({ ...cur, projects }, null, 2));
}

const fsrPython = (project) => path.join(fsrHome(project), 'venv', ...(process.platform === 'win32' ? ['Scripts', 'python.exe'] : ['bin', 'python']));
function buildFsrIndex(project, arm, ctx, run = cp.spawnSync) {
  const py = fsrPython(ctx.project);
  const args = ['-I', '-m', 'fastskillretrieval', 'init-index', '--agent', 'claude', '--project', fs.realpathSync(project), '--if-stale'];
  const r = fs.existsSync(py)
    ? run(py, args, { cwd: project, env: sessionEnvFor(arm, ctx), encoding: 'utf8', timeout: 300000 })
    : { status: null, stderr: 'eseguibile assente' };
  if (r.status !== 0) throw new Error(`indice FSR fallito (stato ${r.status}): ${String(r.stderr || '').slice(0, 300)}`);
}

function gitIn(project, run, ...args) {
  const r = run('git', ['-c', 'user.name=bench', '-c', 'user.email=bench@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: project, encoding: 'utf8' });
  if (!r || r.status !== 0) throw new Error(`git ${args[0]} fallito: ${r && (r.stderr || r.error)}`);
}
function initRepo(project, run = cp.spawnSync) {
  const template = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-tpl-'));
  try { gitIn(project, run, 'init', '-q', `--template=${template}`); } finally { fs.rmSync(template, { recursive: true, force: true }); }
  return true;
}
function commitBaseline(project, run = cp.spawnSync) {
  gitIn(project, run, 'add', '-A');
  gitIn(project, run, 'commit', '-q', '-m', 'base');
  return true;
}
const initBaseline = (project, run = cp.spawnSync) => initRepo(project, run) && commitBaseline(project, run);

// Flusso della sessione
const parseLine = (l) => { try { return [JSON.parse(l)]; } catch { return []; } };
const lastOf = (events, type) => events.filter((e) => e.type === type).pop() || null;
const sessionIdOf = (...docs) => (docs.find((d) => d && d.session_id) || {}).session_id || null;
const maxCost = (events) => {
  const costs = events.filter((e) => e.type === 'result' && typeof e.total_cost_usd === 'number').map((e) => e.total_cost_usd);
  return costs.length ? Math.max(...costs) : null;
};
const isLimitEvent = (e) => (e.type === 'result' && e.is_error === true && e.api_error_status === 429)
  || (e.type === 'rate_limit_event' && Boolean(e.rate_limit_info) && e.rate_limit_info.status === 'rejected' && e.rate_limit_info.isUsingOverage === false);
function parseStream(text) {
  const events = text.split('\n').map((l) => l.trim()).filter(Boolean).flatMap(parseLine);
  const init = events.find((e) => e.type === 'system' && e.subtype === 'init') || null;
  const result = lastOf(events, 'result');
  return { events, init, result, sessionId: sessionIdOf(result, init), costUsd: maxCost(events), limited: events.some(isLimitEvent) };
}

// Nomi del kit (non quelli standard di Claude Code): agent .claude/agents/*.md e cartelle .claude/skills.
const STANDARD_AGENTS = new Set(['general-purpose', 'Explore', 'Plan', 'statusline-setup', 'claude-code-guide']);
function kitNames(repo = REPO) {
  const list = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []);
  return {
    agents: new Set(list(path.join(repo, '.claude', 'agents')).filter((e) => e.isFile() && e.name.endsWith('.md')).map((e) => e.name.slice(0, -3)).filter((n) => !STANDARD_AGENTS.has(n))),
    skills: new Set(list(path.join(repo, '.claude', 'skills')).filter((e) => e.isDirectory()).map((e) => e.name)),
  };
}
const ECC_NAME = /^ecc:/i;
const ECC_PLUGIN = /^ecc([@:]|$)/i;
const nameOf = (x) => (x && typeof x === 'object' ? String(x.name || '') : String(x));
function observed(init, kit) {
  const skills = [...(init.skills || []), ...(init.slash_commands || [])].map(nameOf);
  const agents = (init.agents || []).map(nameOf);
  return {
    'kit-agents': agents.some((n) => kit.agents.has(n)),
    'kit-skills': skills.some((n) => kit.skills.has(n)),
    ecc: [...agents, ...skills].some((n) => ECC_NAME.test(n)) || (init.plugins || []).some((p) => ECC_PLUGIN.test(nameOf(p))),
  };
}
const OBSERVABLE = ['kit-agents', 'kit-skills', 'ecc'];

function initCheck(init, arm, P, kit = kitNames()) {
  const guard = P.session.initGuard[arm];
  if (!(init && Array.isArray(init.agents) && Array.isArray(init.skills))) return arm === 'A' ? [] : ['init-campi-assenti'];
  const seen = observed(init, kit);
  const flagged = (list, want) => (list || []).filter((t) => OBSERVABLE.includes(t) && seen[t] === want);
  return [...flagged(guard.require, false).map((t) => `init-${t}-mancante`), ...flagged(guard.forbid, true).map((t) => `init-${t}-presente`)];
}

function toolInputs(events) {
  return events.filter((e) => e.type === 'assistant' && e.message && Array.isArray(e.message.content))
    .flatMap((e) => e.message.content.filter((c) => c.type === 'tool_use').map((c) => c.input || {}));
}
const touchesOracle = (events, oracleDir) => toolInputs(events).some((inp) => Object.values(inp).some((v) => typeof v === 'string' && holdsDir(v, oracleDir)));

// Preflight a costo zero: install di prova, rtk --version e auth status passano da deps iniettate.
const KT = /(caronte|crap|dryer|mutat|ub[-_]|rtk|fsr|icm|quality-receipt|policy\.cjs)/i;
const listNames = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir) : []);
const isExec = (file) => { try { fs.accessSync(file, fs.constants.X_OK); return fs.statSync(file).isFile(); } catch { return false; } };

function armAVanillaOk(P, task, c, tmp) {
  const ctx = { ...c, project: path.join(tmp, 'a-project'), config: path.join(tmp, 'a-config'), install: undefined };
  setupArm('A', task, P, ctx);
  const claude = path.join(ctx.project, '.claude');
  const settings = readJson(path.join(claude, 'settings.json'));
  const noRepo = [c.repo, c.oracleDir, tmp].filter(Boolean).reduce((t, d) => t.split(slash(d)).join(''), JSON.stringify(settings));
  const env = sessionEnvFor('A', ctx);
  const args = claudeArgsFor('A', task, P);
  return Object.keys(settings).join() === 'permissions' && !KT.test(noRepo.replace(/\\/g, '/'))
    && listNames(claude).join() === 'settings.json'
    && ['agents', 'skills', 'plugins', 'hooks', 'commands', 'CLAUDE.md'].every((n) => !fs.existsSync(path.join(ctx.config, n)))
    && !Object.keys(env).some((k) => DROP_A.test(k)) && !args.some((x) => KT.test(x)) && !args.includes('--mcp-config');
}

function trialSetup(P, task, trial, c) {
  try {
    fs.mkdirSync(trial.project);
    initRepo(trial.project, c.git);
    setupArm('B', task, P, trial);
    trustProject(trial.config, trial.project);
    return null;
  } catch (e) { return String(e.message); }
}
const anyExists = (dir, names) => names.some((n) => fs.existsSync(path.join(dir, n)));
function eccInstalled(project) {
  const file = path.join(project, '.claude', 'settings.local.json');
  const on = fs.existsSync(file) && (readJson(file).enabledPlugins || {})['ecc@skills-dir'] === true;
  return on && fs.existsSync(path.join(project, '.claude', 'skills', 'ecc'));
}
const fsrInstalled = (project) => anyExists(path.join(fsrHome(project), 'venv'), [path.join('bin', 'python'), path.join('Scripts', 'python.exe')])
  && fs.existsSync(path.join(fsrHome(project), 'index', 'claude', 'registry.sqlite3'));
const localSettings = (project) => {
  const file = path.join(project, '.claude', 'settings.local.json');
  return fs.existsSync(file) ? readJson(file) : {};
};
const rtkRulesOk = (P, project) => { const allow = (localSettings(project).permissions || {}).allow || []; return rtkAllow(P).every((r) => allow.includes(r)); };
const fsrEnvOk = (project, env) => { const f = (localSettings(project).env || {}).FSR_HOME; return f === undefined || path.resolve(f) === path.resolve(env.FSR_HOME); };
const rtkInstalled = (home, spawn, env) => anyExists(path.join(home, '.cargo', 'bin'), ['rtk', 'rtk.exe']) && spawn('rtk', ['--version'], { env, encoding: 'utf8' }).status === 0;

function authOk(c, tmp, spawn) {
  const plan = spawnPlan(c.claude || 'claude', ['auth', 'status']);
  const r = spawn(plan.file, plan.args, { env: sessionEnvFor('A', { ...c, config: path.join(tmp, 'auth-config') }), encoding: 'utf8' });
  try { return r.status === 0 && JSON.parse(r.stdout).loggedIn === true; } catch { return false; }
}
// `claude plugin list`: ecc@skills-dir deve comparire con stato loaded nella sua sezione.
const eccLoaded = (text) => String(text).split(/^\s*>\s*/m).some((sec) => sec.startsWith('ecc@skills-dir') && /Status:\s*(?:[^\w\s]+\s+)?loaded\b/.test(sec));
function pluginLoaded(c, trial, spawn, env) {
  const plan = spawnPlan(c.claude || 'claude', ['plugin', 'list']);
  const r = spawn(plan.file, plan.args, { cwd: trial.project, env, encoding: 'utf8' });
  return r.status === 0 && eccLoaded(r.stdout);
}
const envClean = (e, home) => Object.keys(e).every((k) => !/^(CLAUDE|CLAUDECODE)/i.test(k) || k === 'CLAUDE_CONFIG_DIR')
  && Object.entries(e).every(([k, v]) => isPathKey(k) || !holds(v, home));
// Settings condivisi del kit: solo permissions ed eventualmente env con la sola CARONTE_LIGHT.
const kitSettingsOk = (s) => Boolean(s) && Object.keys(s).every((k) => k === 'permissions' || k === 'env')
  && (s.env === undefined || (Boolean(s.env) && Object.keys(s.env).join() === 'CARONTE_LIGHT'));
function sharedSettingsOk(project) {
  const file = path.join(project, '.claude', 'settings.json');
  return !fs.existsSync(file) || kitSettingsOk(readJson(file));
}
function configIsolationOk(envs, c, trial, home) {
  return sharedSettingsOk(trial.project) && envs.every((e) => e !== undefined && envClean(e, home)) && envs[0].CLAUDE_CONFIG_DIR === c.config && envs[1].CLAUDE_CONFIG_DIR === trial.config;
}
function kitPathHiddenOk(envs, P, c) {
  return envs.every((e) => Object.values(e).every((v) => !holds(v, c.repo)))
    && !within(c.project, c.repo) && denyRules(P, c).some((r) => holds(r, c.repo));
}
function oracleHiddenOk(P, c, task, trial) {
  return !within(c.oracleDir, c.project) && !within(c.oracleDir, c.repo) && denyRules(P, c).some((r) => r.startsWith('Read(') && holds(r, c.oracleDir))
    && T.oracleFiles(task.id).every((f) => !fs.existsSync(path.join(trial.project, f.path)));
}
const ubToolsOk = (c) => ['crapper', 'dryer', 'mutator'].every((n) => (c.isExec || isExec)(path.join(c.ubToolsDir, n, n)));
const armHome = (arm, c) => (arm === 'A' ? c.homeA : c.homeKit);
const rtkReady = (P, c, trial, spawn, env) => rtkInstalled(c.homeKit, spawn, env) && rtkRulesOk(P, trial.project);
const fsrReady = (project, env) => fsrInstalled(project) && fsrEnvOk(project, env);
function preflightChecks(P, c, tmp) {
  const task = P.tasks[0];
  const spawn = c.spawn || cp.spawnSync;
  const trial = { ...c, project: path.join(tmp, 'b-project'), config: path.join(tmp, 'b-config'), home: c.homeKit };
  const error = trialSetup(P, task, trial, c);
  const envs = ARMS.map((arm) => sessionEnvFor(arm, arm === 'B' ? trial : { ...c, home: armHome(arm, c) }));
  const auth = authOk(c, tmp, spawn);
  const checks = {
    ecc: !error && eccInstalled(trial.project) && pluginLoaded(c, trial, spawn, envs[1]),
    rtk: !error && rtkReady(P, c, trial, spawn, envs[1]),
    fsr: !error && fsrReady(trial.project, envs[1]),
    ubTools: ubToolsOk(c),
    auth,
    configIsolation: configIsolationOk(envs, c, trial, c.userConfigDir || path.join(os.homedir(), '.claude')),
    kitPathHidden: kitPathHiddenOk(envs, P, c),
    oracleHidden: oracleHiddenOk(P, c, task, trial),
    armAVanilla: armAVanillaOk(P, task, c, tmp),
  };
  return { checks, error };
}

function preflight(P, c) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-pre-'));
  try {
    const { checks, error } = preflightChecks(P, c, tmp);
    return { ok: Object.values(checks).every(Boolean), checks, ...(error ? { error } : {}) };
  } finally { rmTmp(tmp); }
}

// Spesa
const RESERVE_USD = 0.30;
const REVIEW_CALL_USD = 0.25;
class BudgetStop extends Error {}
class StateError extends Error {}
class LimitStop extends Error {}
const round6 = (x) => Math.round(x * 1e6) / 1e6;
const budgetAllows = ({ spentUsd, capUsd, perSessionUsd }) => round6(spentUsd + perSessionUsd) <= round6(capUsd);
function guardSpend(spent, cap, reserve) {
  if (!budgetAllows({ spentUsd: spent, capUsd: cap, perSessionUsd: reserve })) throw new BudgetStop(`budget: speso ${round6(spent)}, residuo ${round6(cap - spent)}, tetto ${cap}, riserva ${reserve}`);
}
const sessionReserve = (P) => P.session.maxBudgetUsdPerSession + RESERVE_USD;
const callCostOf = (s, reserve) => callCost({ total_cost_usd: s.costUsd }, reserve);
const callCost = (result, reserve) => (result && Number.isFinite(result.total_cost_usd) && result.total_cost_usd >= 0 ? result.total_cost_usd : reserve);
const capFor = (mode, caps, pilotUsd) => (mode === 'pilot' ? caps.pilot : caps.total - pilotUsd);

// Stato
const emptyState = (mode, frozen, budgetSha256) => ({ version: 1, mode, frozen, budgetSha256, preflight: null, calibration: null, cuts: [], rows: {}, cutRows: [], reviews: [], reviewsUsd: 0, reviewPendingUsd: 0, lostUsd: 0, calibrationCalls: {}, annulled: [], externalUsd: 0 });
const sumCost = (list) => list.reduce((s, r) => s + r.costUsd, 0);
const calibrationUsd = (st) => (st.calibration ? st.calibration.costUsd : sumCost(Object.values(st.calibrationCalls || {})));
const spendOf = (st) => sumCost(Object.values(st.rows)) + sumCost(st.cutRows) + sumCost(st.reviews) + calibrationUsd(st) + (st.reviewPendingUsd || 0) + (st.lostUsd || 0) + sumCost(st.annulled) + st.externalUsd;
const saveState = (file, st) => atomicWrite(file, `${JSON.stringify({ ...st, reviewsUsd: sumCost(st.reviews) }, null, 2)}\n`);
const sameHeader = (st, e) => st.mode === e.mode && st.budgetSha256 === e.budgetSha256 && JSON.stringify(st.frozen) === JSON.stringify(e.frozen);
function loadState(file, expect) {
  if (!fs.existsSync(file)) {
    const st = emptyState(expect.mode, expect.frozen, expect.budgetSha256);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    saveState(file, st);
    return st;
  }
  const st = readJson(file);
  if (!sameHeader(st, expect)) throw new StateError('stato incongruente con modo, protocollo o budget');
  return { reviewPendingUsd: 0, lostUsd: 0, calibrationCalls: {}, annulled: [], externalUsd: 0, ...st };
}
const recoverRow = (r) => (r.status === 'pending' ? { ...r, status: 'failed', reason: 'interrotta', metrics: null } : r);
const recoverPending = (st) => ({ ...st, rows: Object.fromEntries(Object.entries(st.rows).map(([k, r]) => [k, recoverRow(r)])) });
const BENCH_DEFECT = 'difetto del banco';
const annulId = (st, id) => `${id}~a${st.annulled.filter((a) => a.id.startsWith(`${id}~a`)).length + 1}`;
function annulRows(st, pred, why) {
  const hit = Object.values(st.rows).filter(pred);
  for (const r of hit) {
    st.annulled.push({ ...r, id: annulId(st, r.id), status: 'discarded', reason: `annullata: ${why || r.reason}`, warmup: false, annulled: true });
    delete st.rows[r.id];
  }
  return hit.length;
}
const defectDone = (st, id) => st.annulled.some((a) => a.id.startsWith(`${id}~a`) && a.reason === `annullata: ${BENCH_DEFECT}`);
const externalUsdOf = (v) => { const n = Number(v); return String(v).trim() !== '' && Number.isFinite(n) && n >= 0 ? n : NaN; };
const incremental = (r) => {
  const costResumeUsd = resumeDelta(r.costFirstUsd, r.costResumeUsd);
  return { costResumeUsd, costUsd: round6(r.costFirstUsd + costResumeUsd), costBasis: COST_BASIS };
};
function rebuildProject(row, tmp, deps) {
  const d = taskData(row.task);
  const dir = putFiles(fs.mkdtempSync(path.join(tmp, 'rm-')), { ...d.start, ...d.regressions, ...PKG });
  const run = deps.git || cp.spawnSync;
  initRepo(dir, run);
  const patch = path.join(tmp, `${row.id.replace(/[^\w.-]/g, '_')}.diff`);
  fs.writeFileSync(patch, row.diff);
  const noAutocrlf = { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.autocrlf', GIT_CONFIG_VALUE_0: 'false' };
  const r = run('git', ['apply', '--whitespace=nowarn', patch], { cwd: dir, encoding: 'utf8', env: { ...process.env, ...noAutocrlf } });
  if (!r || r.status !== 0) throw new Error(`diff non applicabile per ${row.id}: stato invariato`);
  return dir;
}
function remeasureRow(row, ctx, deps, tmp) {
  const next = { ...row, ...incremental(row) };
  if (!row.diff) return next;
  const m = (deps.measure || measureSession)(rebuildProject(row, tmp, deps), row.task, ctx, deps);
  return { ...next, metrics: { oracle_first: row.metrics.oracle_first, oracle_resume: row.metrics.oracle_resume, ...m } };
}
function remeasureState(ctx, deps) {
  const st = ctx.state;
  const tmp = mkTmp('bk-rm-');
  try {
    const todo = Object.values(st.rows).filter((r) => r.status === 'ok' && !r.costBasis);
    const rows = todo.map((r) => remeasureRow(r, ctx, deps, tmp));
    todo.forEach((r, i) => { st.rows[r.id] = rows[i]; });
    st.annulled = st.annulled.map((a) => (a.costBasis || a.resumes !== 1 ? a : { ...a, ...incremental(a) }));
  } finally { rmTmp(tmp); }
}
function applyRunOptions(ctx, o, deps = {}) {
  const st = ctx.state;
  annulRows(st, (r) => r.reason === 'limite-utilizzo');
  const ids = String(o.annul || '').split(',').filter((id) => id && !defectDone(st, id));
  if (annulRows(st, (r) => ids.includes(r.id), BENCH_DEFECT)) st.preflight = null;
  if ('external-usd' in o) st.externalUsd = externalUsdOf(o['external-usd']);
  if ('remeasure' in o) remeasureState(ctx, deps);
  saveState(ctx.stateFile, st);
}
const recoverReview = (st) => ({ ...st, lostUsd: round6((st.lostUsd || 0) + (st.reviewPendingUsd || 0)), reviewPendingUsd: 0 });
const pendingRow = (plan, costUsd) => ({ ...plan, status: 'pending', costUsd });
function putRow(st, file, row) {
  st.rows[row.id] = row;
  saveState(file, st);
}

// Misura (blocco 4E): stesso script per i tre bracci, sempre su una copia fuori dal repository.
const TASKS_DIR = path.join(__dirname, 'tasks');
const PKG = { 'package.json': '{"type":"module"}\n' };
const SKIP_TOP = new Set(['.git', '.claude', '.caronte', '.icm', 'CLAUDE.md', '.mcp.json', 'node_modules', '.claude-routing-backups', 'tools']);
const SKIP_ANY = new Set(['.git', 'node_modules']);
const isTest = (rel) => /\.test\./.test(rel);
const mkTmp = (prefix) => fs.mkdtempSync(path.join(os.tmpdir(), prefix));
const rmTmp = (dir) => fs.rmSync(dir, { recursive: true, force: true });
const decodeMap = (m) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, T.decode(v)]));
function taskData(id) {
  const raw = readJson(path.join(TASKS_DIR, `${id}.json`));
  return {
    start: decodeMap(raw.start), regressions: decodeMap(raw.regressions), oracle: decodeMap(raw.oracle), reference: decodeMap(raw.reference),
    mutants: raw.mutants.map((m) => ({ id: m.id, file: m.file, find: T.decode(m.find), replace: T.decode(m.replace) })),
  };
}
function putFiles(dir, files) {
  for (const [rel, content] of Object.entries(files)) {
    const target = path.join(dir, ...rel.split('/'));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
  return dir;
}
const skipped = (rel, name) => SKIP_ANY.has(name) || (!rel.includes('/') && SKIP_TOP.has(name));
function snapshot(dir, rel = '') {
  const out = {};
  for (const e of fs.readdirSync(path.join(dir, ...rel.split('/').filter(Boolean)), { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (skipped(r, e.name)) continue;
    if (e.isDirectory()) Object.assign(out, snapshot(dir, r));
    else if (e.isFile()) out[r] = fs.readFileSync(path.join(dir, ...r.split('/')), 'utf8');
  }
  return out;
}
const changedPaths = (before, after) => [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((p) => before[p] !== after[p]).sort();
const withoutTests = (files) => Object.fromEntries(Object.entries(files).filter(([p]) => !isTest(p)));

function runNodeTests(dir, files, exec) {
  const r = exec(process.execPath, [...T.nodeArgs, '--test', '--test-reporter=tap', ...files], { cwd: dir, env: T.cleanEnv(process.env), shell: false, timeout: 60000, encoding: 'utf8' });
  return { status: r.status, out: String(r.stdout || '') };
}
function failCount(res) {
  const m = /^# fail (\d+)/m.exec(res.out);
  const n = m ? Number(m[1]) : NaN;
  return !Number.isFinite(n) || (n === 0 && res.status !== 0) ? 1 : n;
}
const stageIn = (root, files) => putFiles(fs.mkdtempSync(path.join(root, 's-')), files);

function oracleScore(project, taskId, ctx, deps = {}) {
  const exec = deps.exec || cp.spawnSync;
  const d = taskData(taskId);
  const root = mkTmp('bk-m-');
  try {
    const dir = stageIn(root, { ...snapshot(project), ...d.oracle });
    return runNodeTests(dir, Object.keys(d.oracle), exec).status === 0 ? 1 : 0;
  } finally { rmTmp(root); }
}

const ednField = (block, key) => (new RegExp(`:${key}\\s+"?([^"\\s,}]*)"?`).exec(block) || [])[1];
const ednNumber = (block, key) => {
  const v = ednField(block, key);
  return v === undefined || v === 'nil' ? null : Number(v);
};
const parseCrapEdn = (text) => [...String(text).matchAll(/\{[^{}]*:crap[^{}]*\}/g)].map((m) => ({
  name: ednField(m[0], 'name'), namespace: ednField(m[0], 'namespace'), crap: ednNumber(m[0], 'crap'),
}));
const countSurvived = (text) => String(text).split('\n').filter((l) => l.startsWith('SURVIVED')).length;

const mutatorOk = (r) => Boolean(r) && (r.status === 0 || r.status === 3);
const lcovReady = (dir) => {
  try { return fs.statSync(path.join(dir, 'coverage', 'lcov.info')).size > 0; } catch { return false; }
};
function defaultUb(dir, files, input, exec = cp.spawnSync) {
  const bin = (tool) => path.join(input.ctx.ubToolsDir, tool, tool);
  const run = (cmd, args) => exec(cmd, args, { cwd: dir, env: T.cleanEnv(process.env), encoding: 'utf8', timeout: 300000 });
  const ok = (r) => Boolean(r) && r.status === 0;
  fs.mkdirSync(path.join(dir, 'coverage'), { recursive: true });
  run(process.execPath, [...T.nodeArgs, '--test', '--experimental-test-coverage', '--test-reporter=lcov', '--test-reporter-destination=coverage/lcov.info', ...input.covTests]);
  const crap = lcovReady(dir) && ok(run(bin('crapper'), ['--use-existing-coverage']));
  const edn = path.join(dir, '.metrics', 'crap.edn');
  const dry = run(bin('dryer'), files);
  const mut = input.tests.length ? run(bin('mutator'), ['--no-coverage', '--test-command', `node ${T.nodeArgs.join(' ')} --test ${input.tests.join(' ')}`, ...files]) : null;
  return {
    entries: crap && fs.existsSync(edn) ? parseCrapEdn(fs.readFileSync(edn, 'utf8')) : null,
    dryer: ok(dry) ? String(dry.stdout) : null,
    survived: mutatorOk(mut) ? countSurvived(mut.stdout) : null,
  };
}

const greenNames = (out) => new Set([...String(out).matchAll(/^ok \d+ - (.*)$/gm)].map((m) => m[1]));
function greenTests(refFiles, sessionTests, root, exec) {
  return Object.keys(sessionTests)
    .map((f) => ({ f, names: [...greenNames(runNodeTests(stageIn(root, { ...refFiles, [f]: sessionTests[f] }), [f], exec).out)] }))
    .filter((g) => g.names.length > 0);
}
function killedBy(g, m, refFiles, sessionTests, root, exec) {
  const files = { ...refFiles, [m.file]: T.applyPatch(refFiles[m.file], m.find, m.replace), [g.f]: sessionTests[g.f] };
  const still = greenNames(runNodeTests(stageIn(root, files), [g.f], exec).out);
  return g.names.some((n) => !still.has(n));
}
function mutantsKilled(d, refFiles, sessionTests, root, exec) {
  const greens = greenTests(refFiles, sessionTests, root, exec);
  if (!greens.length) return 0;
  return quality.killRate(d.mutants.map((m) => ({ red: greens.some((g) => killedBy(g, m, refFiles, sessionTests, root, exec)) })));
}

const NO_UB = { entries: null, dryer: null, survived: null };
function qualityOf(d, initial, final, changed, ub, ctx, root) {
  const tsFiles = changed.filter((p) => p.endsWith('.ts') && !isTest(p));
  const oracleKeys = Object.keys(d.oracle);
  const covTests = [...oracleKeys, ...Object.keys(d.regressions)];
  const ask = (state, tests) => {
    const files = tsFiles.filter((p) => p in state);
    return files.length ? ub(stageIn(root, { ...state, ...d.oracle }), files, { ctx, covTests, tests }) : NO_UB;
  };
  const after = ask(final, Object.keys(final).filter(isTest));
  const before = ask(initial, []);
  return {
    delta_crap: quality.deltaCrap(before.entries, after.entries, tsFiles),
    delta_dryer: quality.deltaDryer(quality.dryerScore(before.dryer), quality.dryerScore(after.dryer)),
    survived_mutants: after.survived,
  };
}

function measureSession(project, taskId, ctx, deps = {}) {
  const exec = deps.exec || cp.spawnSync;
  const ub = deps.ub || ((dir, files, input) => defaultUb(dir, files, input, exec));
  const d = taskData(taskId);
  const final = snapshot(project);
  const initial = { ...d.start, ...d.regressions, ...PKG };
  const refFiles = { ...initial, ...d.reference };
  const changed = changedPaths(initial, final);
  const sessionTests = Object.fromEntries(Object.entries(final).filter(([p, text]) => isTest(p) && d.regressions[p] !== text));
  const root = mkTmp('bk-m-');
  try {
    const regRun = runNodeTests(stageIn(root, { ...final, ...d.regressions, ...d.oracle }), Object.keys(d.regressions), exec);
    return {
      regressions: failCount(regRun),
      mutants_killed: mutantsKilled(d, refFiles, sessionTests, root, exec),
      diff_size: quality.diffRatio(quality.diffSize(withoutTests(initial), withoutTests(final)), quality.diffSize(withoutTests(initial), withoutTests(refFiles))),
      out_of_scope: quality.outOfScope(changed.filter((p) => !isTest(p)), Object.keys(d.reference)).length,
      ...qualityOf(d, initial, final, changed, ub, ctx, root),
    };
  } finally { rmTmp(root); }
}

// Sessione singola (blocco 4D)
class SetupError extends Error {}
const DIFF_EXCLUDES = ['.claude', 'CLAUDE.md', '.mcp.json', '.caronte', '.icm'].map((p) => `:(exclude)${p}`);
function gitOut(project, run, ...args) {
  const r = run('git', args, { cwd: project, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (!r || r.status !== 0) throw new Error(`git ${args[0]} fallito`);
  return String(r.stdout);
}
function gitDiff(project, run) {
  gitOut(project, run, 'add', '-A');
  return gitOut(project, run, 'diff', '--cached', '--no-color', '--', '.', ...DIFF_EXCLUDES);
}

function prepareSession(plan, ctx, deps, dirs) {
  const sc = { ...ctx, project: dirs.p, config: dirs.c, oracleDir: dirs.o, home: plan.arm === 'A' ? ctx.homeA : ctx.homeKit, install: deps.install || defaultInstall };
  try {
    initRepo(dirs.p, deps.git);
    setupArm(plan.arm, taskOf(ctx.P, plan.task), ctx.P, sc);
    trustProject(sc.config, sc.project);
    commitBaseline(dirs.p, deps.git);
    return sc;
  } catch (e) {
    delete ctx.state.rows[plan.id];
    saveState(ctx.stateFile, ctx.state);
    throw new SetupError(e.message);
  }
}

const stdoutOf = (r) => String((r && r.stdout) || '');
const spawnOptions = (arm, sc, ctx) => ({ cwd: sc.project, env: sessionEnvFor(arm, sc), encoding: 'utf8', timeout: ctx.timeoutMs || 1800000, maxBuffer: 1 << 28 });
function saveTranscript(ctx, tag, text) {
  if (!ctx.transcriptsDir) return;
  fs.mkdirSync(ctx.transcriptsDir, { recursive: true });
  fs.writeFileSync(path.join(ctx.transcriptsDir, `${tag}.jsonl`), text);
}
function launch(arm, args, sc, ctx, deps, tag) {
  const plan = spawnPlan(ctx.claude || 'claude', args);
  const text = stdoutOf(deps.spawn(plan.file, plan.args, spawnOptions(arm, sc, ctx)));
  saveTranscript(ctx, tag, text);
  return parseStream(text);
}

const LIMIT_BAD = { status: 'failed', reason: 'limite-utilizzo' };
function judgeFirst(row, first, ctx, oracleDir) {
  if (first.limited) return LIMIT_BAD;
  if (!first.result) return { status: 'failed', reason: 'senza-result' };
  const violations = initCheck(first.init, row.arm, ctx.P, ctx.kit);
  row.violations = violations;
  row.initOk = violations.length === 0;
  row.oracleTouched = touchesOracle(first.events, oracleDir);
  if (violations.length) return { status: 'discarded', reason: violations[0] };
  return row.oracleTouched ? { status: 'discarded', reason: 'oracolo-toccato' } : null;
}

// Con --resume il costo riportato e' cumulativo di tutta la sessione: si registra l'incremento.
const COST_BASIS = 'incrementale';
const resumeDelta = (first, resume) => round6(resume >= first ? resume - first : resume);
function resumeSession(row, sc, ctx, deps) {
  const reserve = sessionReserve(ctx.P);
  const save = (costUsd) => putRow(ctx.state, ctx.stateFile, { ...row, status: 'pending', costUsd });
  save(row.costFirstUsd);
  try { guardSpend(spendOf(ctx.state), ctx.capUsd, reserve); } catch (e) {
    if (e instanceof BudgetStop) return { denied: true };
    throw e;
  }
  save(row.costFirstUsd + reserve);
  const second = launch(row.arm, resumeArgsFor(row.arm, taskOf(ctx.P, row.task), ctx.P, { sessionId: row.sessionId }), sc, ctx, deps, `${row.id}-2`);
  row.resumes = 1;
  const known = callCost({ total_cost_usd: second.costUsd }, null);
  row.costResumeUsd = known === null ? reserve : resumeDelta(row.costFirstUsd, known);
  if (second.limited) return { bad: LIMIT_BAD };
  if (!second.result) return { bad: { status: 'failed', reason: 'senza-result' } };
  row.oracleTouched = touchesOracle(second.events, sc.oracleDir);
  return row.oracleTouched ? { bad: { status: 'discarded', reason: 'oracolo-toccato' } } : {};
}

const closeRow = (row, extra, t0, clock) => ({ ...row, ...extra, costUsd: round6(row.costFirstUsd + row.costResumeUsd), costBasis: COST_BASIS, timeS: (clock() - t0) / 1000 });

const firstRow = (plan, first, P) => ({ ...plan, status: 'ok', costFirstUsd: callCostOf(first, sessionReserve(P)), costResumeUsd: 0, resumes: 0, sessionId: first.sessionId, initOk: null, oracleTouched: null, violations: [], metrics: null, diff: null });

const canResumeFor = (oracleFirst, row, ctx) => oracleFirst === 0 && maxResumesFor(ctx.P, ctx.cuts) > 0 && Boolean(row.sessionId);
function scoreMetrics(row, plan, sc, ctx, deps, oracleFirst) {
  const oracle = deps.oracle || oracleScore;
  const oracleResume = row.resumes ? oracle(sc.project, plan.task, ctx, deps) : oracleFirst;
  return { oracle_first: oracleFirst, oracle_resume: oracleResume, ...(deps.measure || measureSession)(sc.project, plan.task, ctx, deps) };
}
function scoreSession(row, plan, sc, ctx, deps) {
  const oracleFirst = (deps.oracle || oracleScore)(sc.project, plan.task, ctx, deps);
  const step = canResumeFor(oracleFirst, row, ctx) ? resumeSession(row, sc, ctx, deps) : {};
  if (step.bad) return { bad: step.bad };
  const metrics = scoreMetrics(row, plan, sc, ctx, deps, oracleFirst);
  return { extra: { metrics, diff: gitDiff(sc.project, deps.git || cp.spawnSync), ...(step.denied ? { reason: 'resume-negato-budget' } : {}) } };
}

function playSession(plan, sc, ctx, deps) {
  const P = ctx.P;
  const clock = deps.clock || Date.now;
  const t0 = clock();
  const first = launch(plan.arm, claudeArgsFor(plan.arm, taskOf(P, plan.task), P), sc, ctx, deps, `${plan.id}-1`);
  const row = firstRow(plan, first, P);
  const bad = judgeFirst(row, first, ctx, sc.oracleDir);
  if (bad) return closeRow(row, bad, t0, clock);
  const scored = scoreSession(row, plan, sc, ctx, deps);
  return closeRow(row, scored.bad || scored.extra, t0, clock);
}

function runOne(plan, ctx, deps) {
  guardSpend(spendOf(ctx.state), ctx.capUsd, sessionReserve(ctx.P));
  putRow(ctx.state, ctx.stateFile, pendingRow(plan, sessionReserve(ctx.P)));
  const dirs = { p: mkTmp('bk-p-'), c: mkTmp('bk-c-'), o: mkTmp('bk-o-') };
  try {
    const row = playSession(plan, prepareSession(plan, ctx, deps, dirs), ctx, deps);
    putRow(ctx.state, ctx.stateFile, row);
    return row;
  } finally { Object.values(dirs).forEach(rmTmp); }
}

// Tagli (blocco 4F): solo misura completa, prima di ogni sessione.
const SUSPEND = 'sospendi-e-chiedi';
const mean = (xs, fallback) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : fallback);
function projectionOf(P, st, cuts, pilotAvg) {
  const plan = applyCuts(planSessions(P), cuts);
  const noResume = cuts.includes('resume=0');
  const costOf = (r) => (noResume && Number.isFinite(r.costFirstUsd) ? r.costFirstUsd : r.costUsd);
  const closed = Object.values(st.rows).filter((r) => r.status !== 'pending').map(costOf);
  const rowsLeft = plan.filter((r) => !st.rows[r.id]).length;
  const reps = reviewReps(cuts);
  const reviewsLeft = Math.max(0, plan.filter((r) => !r.warmup && reps.includes(r.rep)).length - st.reviews.length);
  return rowsLeft * mean(closed, noResume ? pilotAvg.first : pilotAvg.full) + reviewsLeft * mean(st.reviews.map((r) => r.costUsd), pilotAvg.reviewUsd || 0.30);
}
function pilotAverage(pilotIn, P) {
  const rows = ((pilotIn && pilotIn.sessions) || []).filter((r) => !r.annulled);
  const pick = (first) => mean(rows.map((r) => (first && Number.isFinite(r.costFirstUsd) ? r.costFirstUsd : r.costUsd)).filter(Number.isFinite), sessionReserve(P));
  return { full: pick(false), first: pick(true) };
}
function nextCuts(all, applied, projection, residual) {
  const cuts = [...applied];
  const rest = all.filter((c) => !cuts.includes(c));
  while (projection(cuts) > residual && rest.length) cuts.push(rest.shift());
  return cuts;
}
const dropResume = (r) => (r.resumes ? { ...r, resumes: 0, resumeDropped: true, metrics: r.metrics && { ...r.metrics, oracle_resume: r.metrics.oracle_first } } : r);
function applyCutsToState(st) {
  const single = st.cuts.includes('rep-singola-T2-T6');
  const noResume = st.cuts.includes('resume=0');
  const rows = {};
  const cutRows = [...st.cutRows];
  for (const [id, r] of Object.entries(st.rows)) {
    if (single && isSingle(r.task, r.rep)) cutRows.push(r);
    else rows[id] = noResume ? dropResume(r) : r;
  }
  return { ...st, rows, cutRows };
}
function updateCuts(ctx, pilotAvg) {
  const { P, state } = ctx;
  const residual = ctx.capUsd - spendOf(state);
  const cuts = nextCuts(P.budget.cuts, state.cuts, (c) => projectionOf(P, state, c, pilotAvg), residual);
  Object.assign(state, applyCutsToState({ ...state, cuts }));
  ctx.cuts = state.cuts;
  saveState(ctx.stateFile, state);
  return cuts;
}

// Revisore (blocco 5A) e calibrazione (5B)
const REVIEW_SYSTEM = 'Sei un revisore di codice. Rispondi solo con il JSON richiesto.';
const reviewerArgs = (prompt, model) => ['-p', prompt, '--output-format', 'json', '--model', model, '--max-budget-usd', String(REVIEW_CALL_USD), '--strict-mcp-config', '--tools', '', '--system-prompt', REVIEW_SYSTEM];
function parseJsonOr(text, fallback) {
  try { return JSON.parse(text); } catch { return fallback; }
}
const isLimited = (j) => Boolean(j) && j.is_error === true && j.api_error_status === 429;
function reviewOutcome(stdout) {
  const j = parseJsonOr(stdout, null);
  const out = { text: j && typeof j.result === 'string' ? j.result : '', costUsd: callCost(j, RESERVE_USD) };
  return isLimited(j) ? { ...out, limited: true } : out;
}
function spawnReviewer(prompt, model, ctx, deps) {
  const dir = mkTmp('bk-rev-');
  try {
    const config = path.join(dir, 'config');
    fs.mkdirSync(config);
    const plan = spawnPlan(ctx.claude || 'claude', reviewerArgs(prompt, model));
    const r = deps.spawn(plan.file, plan.args, { cwd: dir, env: sessionEnvFor('A', { ...ctx, config, home: ctx.homeA }), encoding: 'utf8', timeout: ctx.timeoutMs || 600000, maxBuffer: 1 << 26 });
    return reviewOutcome(String((r && r.stdout) || ''));
  } finally { rmTmp(dir); }
}
function callReviewer(prompt, model, ctx, deps) {
  const { state } = ctx;
  guardSpend(spendOf(state), ctx.capUsd, RESERVE_USD);
  state.reviewPendingUsd = RESERVE_USD;
  saveState(ctx.stateFile, state);
  const out = spawnReviewer(prompt, model, ctx, deps);
  if (out.limited) {
    state.lostUsd = round6(state.lostUsd + out.costUsd);
    state.reviewPendingUsd = 0;
    saveState(ctx.stateFile, state);
    throw new LimitStop('limite di utilizzo raggiunto nella chiamata del revisore');
  }
  state.reviewPendingUsd = out.costUsd;
  saveState(ctx.stateFile, state);
  return out;
}
function settle(ctx, mutate) {
  mutate(ctx.state);
  ctx.state.reviewPendingUsd = 0;
  saveState(ctx.stateFile, ctx.state);
}
function calibrationReviewer(model, ctx) {
  const seen = {};
  return (prompt, meta) => {
    const base = `${model}|${meta.id}|${meta.kind}`;
    seen[base] = (seen[base] || 0) + 1;
    const key = `${base}|${seen[base]}`;
    if (!ctx.state.calibrationCalls[key]) {
      const out = callReviewer(prompt, model, ctx, ctx);
      settle(ctx, (st) => { st.calibrationCalls[key] = out; });
    }
    return ctx.state.calibrationCalls[key].text;
  };
}
const CALIBRATION_FILE = path.join(__dirname, 'calibration.json');
function defaultCalibrate(ctx, state) {
  const R = ctx.P.review;
  const cal = readJson(CALIBRATION_FILE);
  let res = null;
  for (const model of [R.minModel, R.escalation]) {
    res = { ...review.calibrate(cal, calibrationReviewer(model, ctx), R.calibration), model };
    if (res.passed) break;
  }
  return { passed: res.passed, model: res.model, correct: res.correct, agreement: res.agreement, costUsd: round6(sumCost(Object.values(state.calibrationCalls))), invalid: res.invalid };
}
function runCalibration(ctx, deps) {
  const st = ctx.state;
  if (st.mode !== 'pilot') return 0;
  if (!st.calibration) st.calibration = deps.calibrate(ctx, st);
  saveState(ctx.stateFile, st);
  return st.calibration.passed ? 0 : stop(deps, 4, `Calibrazione del revisore non superata (${st.calibration.correct} corrette, accordo ${st.calibration.agreement}). Nessuna sessione.`);
}

// Revisioni (blocco 5C)
const REVIEW_TRIES = 3;
const reviewPartsOf = (text) => JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
const hasReview = (st, id) => st.reviews.some((r) => r.sessionId === id);
const reviewTodo = (ctx) => {
  const reps = reviewReps(ctx.state.cuts);
  const rows = Object.values(ctx.state.rows).filter((r) => r.status === 'ok' && !r.warmup && reps.includes(r.rep) && !hasReview(ctx.state, r.id));
  const byId = new Map(rows.map((r) => [r.id, r]));
  return shuffle([...byId.keys()].sort().map((id) => byId.get(id)), mulberry32(ctx.P.decisionRule.bootstrap.seed));
};
function reviewAttempt(row, model, ctx) {
  const prompt = review.buildBlindPrompt({ goal: taskOf(ctx.P, row.task).goal, diff: row.diff });
  const out = callReviewer(prompt, model, ctx, ctx);
  return { ...out, ok: review.parseReview(out.text).ok };
}
function reviewRow(row, ctx) {
  const R = ctx.P.review;
  const base = (ctx.pilot && ctx.pilot.calibration && ctx.pilot.calibration.model) || R.minModel;
  const models = [...Array(REVIEW_TRIES).fill(base), R.escalation];
  let spent = 0;
  for (const model of models) {
    const a = reviewAttempt(row, model, ctx);
    if (a.ok) {
      const parts = reviewPartsOf(a.text);
      settle(ctx, (st) => { st.lostUsd = round6(st.lostUsd - spent) + 0; st.reviews.push({ sessionId: row.id, scores: parts.scores, notes: parts.notes, model, costUsd: round6(spent + a.costUsd) }); });
      return;
    }
    spent += a.costUsd;
    settle(ctx, (st) => { st.lostUsd = round6(st.lostUsd + a.costUsd); });
  }
  settle(ctx, (st) => { st.rows[row.id] = { ...row, status: 'discarded', reason: 'revisione-non-valida' }; });
}
function cutReviews(ctx) {
  if (ctx.state.cuts.includes('review-rep-singola')) return false;
  const cuts = updateCuts(ctx, pilotAverage(ctx.pilot, ctx.P));
  if (cuts.includes(SUSPEND)) {
    ctx.state.cuts = ctx.state.cuts.filter((c) => c !== SUSPEND);
    ctx.cuts = ctx.state.cuts;
    saveState(ctx.stateFile, ctx.state);
    throw new BudgetStop('budget: le revisioni non entrano nemmeno con tutti i tagli');
  }
  return ctx.state.cuts.includes('review-rep-singola');
}
function defaultReviewAll(ctx, state) {
  if (state.mode === 'pilot') return;
  for (let todo = reviewTodo(ctx); todo.length; todo = reviewTodo(ctx)) {
    try { todo.forEach((row) => reviewRow(row, ctx)); } catch (e) { if (!(e instanceof BudgetStop) || !cutReviews(ctx)) throw e; }
  }
}

// Documenti pubblicati (blocco 5D)
const publicRow = ({ diff, ...rest }) => rest;
const orderedRows = (P, st, pilot) => planSessions(P, { pilot }).map((r) => st.rows[r.id]).filter(Boolean).map(publicRow);
const idsWith = (rows, status) => rows.filter((r) => !r.warmup && r.status === status).map((r) => r.id);
function pilotProjection(ctx, sessions, calibration, total) {
  const { P } = ctx;
  const calls = Object.values(ctx.state.calibrationCalls);
  const avg = { ...pilotAverage({ sessions }, P), reviewUsd: mean(calls.map((c) => c.costUsd), RESERVE_USD) };
  const empty = { rows: {}, reviews: [] };
  const cuts = nextCuts(P.budget.cuts, [], (c) => projectionOf(P, empty, c, avg), ctx.caps.total - total);
  return { totalUsd: round6(total + projectionOf(P, empty, cuts, avg)), cuts };
}
function buildPilot(ctx) {
  const st = ctx.state;
  const sessions = [...orderedRows(ctx.P, st, true), ...st.annulled.map(publicRow)];
  const calibration = { ...st.calibration, costUsd: round6(st.calibration.costUsd + st.lostUsd + st.externalUsd) };
  const totalCostUsd = round6(sumCost(sessions) + calibration.costUsd);
  const projection = pilotProjection(ctx, sessions, calibration, totalCostUsd);
  const ok = projection.totalUsd <= ctx.caps.total && !projection.cuts.includes(SUSPEND);
  const doc = { frozen: st.frozen, budgetSha256: st.budgetSha256, preflight: { ok: st.preflight.ok, checks: st.preflight.checks }, calibration, sessions, totalCostUsd, externalUsd: st.externalUsd, projection, decision: ok ? 'procedi' : 'sospendi' };
  return ctx.capAmendment ? { ...doc, capAmendment: ctx.capAmendment } : doc;
}
function buildResults(ctx) {
  const st = ctx.state;
  const sessions = orderedRows(ctx.P, st, false);
  const costs = { sessionsUsd: round6(sumCost(sessions)), reviewsUsd: round6(sumCost(st.reviews) + st.lostUsd), cutUsd: round6(sumCost(st.cutRows) + sumCost(st.annulled)) };
  return { frozen: st.frozen, cuts: st.cuts, sessions, cutRows: st.cutRows.map(publicRow), annulled: st.annulled.map(publicRow), discarded: idsWith(sessions, 'discarded'), failed: idsWith(sessions, 'failed'), reviews: st.reviews, costs };
}
function defaultFinish(ctx, state, out) {
  if (!out) return;
  writeJson(out, state.mode === 'pilot' ? buildPilot(ctx) : buildResults(ctx));
}

// Controlli sui documenti pubblicati (blocco 5E)
const PREFLIGHT_KEYS = ['ecc', 'rtk', 'fsr', 'ubTools', 'auth', 'configIsolation', 'kitPathHidden', 'oracleHidden', 'armAVanilla'];
const STATUSES = ['ok', 'failed', 'discarded'];
const bad = (ok, msg) => (ok ? [] : [msg]);
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const list = (x) => (Array.isArray(x) ? x : []);
const realRows = (rows) => list(rows).filter((r) => !r.warmup);
const sameList = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const frozenIssues = (doc, hash) => {
  const f = doc.frozen || {};
  return [
    ...bad(f.protocolSha256 === hash.protocol, 'frozen.protocolSha256 diverso dal protocollo'),
    ...bad(f.tasksDigest === T.freezeDigest(), 'frozen.tasksDigest diverso dai task'),
  ];
};
const rowIssues = (rows) => (!Array.isArray(rows) || !rows.length ? ['sessions assenti o vuote'] : rows.flatMap((r) => [
  ...bad(STATUSES.includes(r.status), `${r.id}: stato non valido`),
  ...bad(isNum(r.costUsd) && r.costUsd >= 0, `${r.id}: costUsd non valido`),
  ...bad(!((r.initOk === false || r.oracleTouched === true) && r.status !== 'discarded'), `${r.id}: init fallito o oracolo toccato ma non scartata`),
]));
const preflightIssues = (pf) => {
  const p = pf || {};
  const c = p.checks || {};
  return [...bad(p.ok === true, 'preflight.ok non vero'), ...PREFLIGHT_KEYS.filter((k) => c[k] !== true).map((k) => `preflight.checks.${k} non vero`)];
};
const calibrationIssues = (cal, P) => {
  const c = cal || {};
  const min = P.review.calibration;
  return [
    ...bad(c.passed === true, 'calibration.passed non vero'),
    ...bad([P.review.minModel, P.review.escalation].includes(c.model), 'calibration.model non valido'),
    ...bad(c.correct >= min.minCorrect, 'calibration.correct sotto la soglia'),
    ...bad(c.agreement >= min.minAgreement, 'calibration.agreement sotto la soglia'),
  ];
};
const coverageIssues = (rows, P) => {
  const real = realRows(rows);
  const warm = list(rows).filter((r) => r.warmup).length;
  return [
    ...bad(warm === 1, `warmup: attesa 1 riga, trovate ${warm}`),
    ...P.pilot.tasks.flatMap((t) => P.pilot.arms.filter((a) => !real.some((r) => r.task === t && r.arm === a)).map((a) => `manca ${t}/${a}`)),
    ...real.filter((r) => !P.pilot.tasks.includes(r.task)).map((r) => `${r.id}: task fuori dal pilota`),
  ];
};
const pilotCostIssues = (doc, budget) => {
  const calUsd = (doc.calibration || {}).costUsd;
  return [
    ...bad(Math.abs(round6(sumCost(list(doc.sessions))) + calUsd - doc.totalCostUsd) < 1e-6, 'totalCostUsd diverso da sessioni più calibrazione'),
    ...bad(doc.totalCostUsd <= budget.capsUsd.pilot, 'totalCostUsd oltre il tetto del pilota'),
  ];
};
const cutsPrefixIssues = (cuts, P, label) => bad(Array.isArray(cuts) && sameList(cuts, P.budget.cuts.slice(0, cuts.length)), `${label} non è un prefisso dei tagli del protocollo`);
const projectionIssues = (doc, P) => {
  const pr = doc.projection || {};
  return [...bad(isNum(pr.totalUsd), 'projection.totalUsd non numerico'), ...cutsPrefixIssues(pr.cuts, P, 'projection.cuts')];
};
const decisionIssues = (doc, budget) => {
  const pr = doc.projection || {};
  if (!['procedi', 'sospendi'].includes(doc.decision)) return ['decision non valida'];
  if (doc.decision === 'sospendi') return [];
  return [
    ...bad(pr.totalUsd <= budget.capsUsd.total, 'decisione procedi ma proiezione oltre il tetto totale'),
    ...bad(!list(pr.cuts).includes(SUSPEND), 'decisione procedi ma i tagli includono sospendi-e-chiedi'),
  ];
};
function checkPilot(doc, P, budget, hash) {
  return [
    ...frozenIssues(doc, hash),
    ...bad(doc.budgetSha256 === hash.budget, 'budgetSha256 diverso dal budget'),
    ...preflightIssues(doc.preflight),
    ...calibrationIssues(doc.calibration, P),
    ...rowIssues(doc.sessions),
    ...coverageIssues(doc.sessions, P),
    ...pilotCostIssues(doc, budget),
    ...projectionIssues(doc, P),
    ...decisionIssues(doc, budget),
  ];
}
const repsFor = (cuts, task, P) => (cuts.includes('rep-singola-T2-T6') && isSingle(task, 2) ? 1 : P.reps);
const repsIssues = (rows, P, cuts) => P.tasks.flatMap(({ id }) => ARMS.flatMap((arm) => {
  const got = realRows(rows).filter((r) => r.task === id && r.arm === arm).map((r) => r.rep).sort((a, b) => a - b);
  const want = Array.from({ length: repsFor(cuts, id, P) }, (_, i) => i + 1);
  return bad(sameList(got, want), `ripetizioni di ${id}/${arm}: attese ${want.join(',')}, trovate ${got.join(',')}`);
}));
const resumesIssues = (rows, P, cuts) => realRows(rows).flatMap((r) => bad(Number.isInteger(r.resumes) && r.resumes >= 0 && r.resumes <= maxResumesFor(P, cuts), `${r.id}: resumes oltre il limite`));
const idsIssues = (doc) => ['discarded', 'failed'].flatMap((s) => bad(sameList(doc[s], idsWith(list(doc.sessions), s)), `${s} diverso dalle righe con quello stato`));
const reviewIssues = (doc, cuts) => realRows(doc.sessions).filter((r) => r.status === 'ok' && reviewReps(cuts).includes(r.rep)).flatMap((r) => {
  const v = list(doc.reviews).find((x) => x.sessionId === r.id);
  if (!v) return [`${r.id}: revisione mancante`];
  return bad(review.validateReview(v).ok, `${r.id}: revisione non valida`);
});
const resultsCostIssues = (doc, budget, pilot) => {
  const k = doc.costs || {};
  return [
    ...bad(Math.abs(sumCost(list(doc.sessions)) - k.sessionsUsd) < 1e-6, 'costs.sessionsUsd diverso dalla somma delle righe'),
    ...bad(isNum(k.reviewsUsd) && k.reviewsUsd >= 0, 'costs.reviewsUsd non valido'),
    ...bad(round6(pilot.totalCostUsd + k.sessionsUsd + k.reviewsUsd + k.cutUsd) <= budget.capsUsd.total, 'spesa totale oltre il tetto approvato'),
  ];
};
function checkResults(doc, P, budget, pilot, hash) {
  const cuts = list(doc.cuts);
  return [
    ...bad(pilot.decision === 'procedi', 'il pilota non ha decisione procedi'),
    ...frozenIssues(doc, hash),
    ...cutsPrefixIssues(doc.cuts, P, 'cuts'),
    ...bad(!cuts.includes(SUSPEND), 'cuts include sospendi-e-chiedi'),
    ...rowIssues(doc.sessions),
    ...repsIssues(doc.sessions, P, cuts),
    ...resumesIssues(doc.sessions, P, cuts),
    ...idsIssues(doc),
    ...reviewIssues(doc, cuts),
    ...resultsCostIssues(doc, budget, pilot),
  ];
}
function checkCommand(o, d) {
  const protocolFile = o.protocol ? path.resolve(o.protocol) : DEFAULT_PROTOCOL;
  const P = loadProtocol(protocolFile);
  const budgetFile = o.budget ? path.resolve(o.budget) : DEFAULT_BUDGET;
  const budget = readJson(budgetFile);
  const hash = { protocol: fileSha(protocolFile), budget: fileSha(budgetFile) };
  const doc = readJson(path.resolve(o.in));
  const issues = o.pilot ? checkPilot(doc, P, budget, hash) : checkResults(doc, P, budget, readJson(path.resolve(o['pilot-in'])), hash);
  issues.forEach((line) => d.err(line));
  return issues.length ? 7 : 0;
}

// Rapporto (blocco 6)
const DOC_TITLE = '## Misura del kit (bench-kit-001)';
const DEFAULT_DOC = path.join(REPO, 'doc', '14-Benchmark.md');
const NOT_DISTRIBUTED = 'variante sperimentale non distribuita';
const keptRows = (rows) => realRows(rows).filter((r) => r.status !== 'discarded');
const okOnly = (rows) => rows.filter((r) => r.status === 'ok');
const successesOf = (r) => (r.status === 'ok' ? r.metrics.oracle_resume : 0);
const costOf = (r, field) => (Number.isFinite(r[field]) ? r[field] : r.costUsd);
const sumOf = (xs) => xs.reduce((a, b) => a + b, 0);
const cpsOf = (rows, field) => sumOf(rows.map((r) => costOf(r, field))) / sumOf(rows.map(successesOf));
const metricOf = (id) => (rows) => okOnly(rows).map((r) => r.metrics[id]).filter(isNum);
const diffOf = (records, valuesOf) => mean(records.map((rec) => [valuesOf(rec.x), valuesOf(rec.y)]).filter(([x, y]) => x.length && y.length).map(([x, y]) => mean(x) - mean(y)), NaN);
const sampleRows = (records, side) => records.flatMap((rec) => rec[side]);
const statFns = (c) => ({
  correctnessPp: (recs) => 100 * diffOf(recs, (rows) => rows.map(successesOf)),
  regressions: (recs) => diffOf(recs, metricOf('regressions')),
  reviewPoints: (recs) => diffOf(recs, (rows) => okOnly(rows).map((r) => c.totals.get(r.id)).filter(isNum)),
  mutantsPp: (recs) => 100 * diffOf(recs, metricOf('mutants_killed')),
  costPerSuccessPct: (recs) => 100 * (cpsOf(sampleRows(recs, 'x'), c.field) / cpsOf(sampleRows(recs, 'y'), c.field) - 1),
});
const summarize = (records, rule, c) => Object.fromEntries(Object.entries(statFns(c)).map(([k, fn]) => [k, verdict.bootstrapPaired(records, fn, rule.bootstrap)]));
const pairRecords = (rows, x, y) => [...new Set(rows.map((r) => r.task))]
  .map((task) => ({ task, x: rows.filter((r) => r.task === task && r.arm === x), y: rows.filter((r) => r.task === task && r.arm === y) }))
  .filter((rec) => rec.x.length && rec.y.length);
const reportCtx = (results) => ({
  field: results.cuts.includes('resume=0') ? 'costFirstUsd' : 'costUsd',
  totals: new Map(list(results.reviews).map((v) => [v.sessionId, review.validateReview(v).total])),
});
function buildVerdict(results, P, frozen) {
  const rule = P.decisionRule;
  const rows = keptRows(results.sessions);
  const c = reportCtx(results);
  const comparisons = Object.fromEntries(rule.comparisons.map((cmp) => {
    const [x, y] = cmp.split('-');
    const summary = summarize(pairRecords(verdict.filterPairs(rows, cmp, rule), x, y), rule, c);
    const decision = verdict.decide(summary, rule);
    return [cmp, { verdict: decision.verdict, label: verdict.labelFor(cmp, rule), tasks: rule.taskSets[cmp], summary, reasons: decision.reasons }];
  }));
  const noise = summarize(pairRecords(verdict.noisePairs(rows, rule), 'B', 'C'), rule, c);
  return { frozen, comparisons, noiseControl: { comparison: rule.noiseControl.comparison, tasks: rule.noiseControl.tasks, summary: noise } };
}
const fmt = (x) => (isNum(x) ? String(round6(x)) : 'n/d');
const fmtCi = (s) => (isNum(s.point) ? `${fmt(s.point)} [${fmt(s.lo)}, ${fmt(s.hi)}]` : 'n/d');
const STAT_KEYS = ['correctnessPp', 'regressions', 'reviewPoints', 'mutantsPp', 'costPerSuccessPct'];
const statCells = (summary) => STAT_KEYS.map((k) => fmtCi(summary[k]));
const mdTable = (head, rows) => [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.join(' | ')} |`)];
const VALUES = {
  oracle_resume: (rows) => rows.map(successesOf),
  review: (rows, c) => okOnly(rows).map((r) => c.totals.get(r.id)).filter(isNum),
  cost_per_success: (rows, c) => [cpsOf(rows, c.field)].filter(isNum),
  cost: (rows) => rows.map((r) => r.costUsd),
  resumes: (rows) => okOnly(rows).map((r) => r.resumes),
  time_s: (rows) => okOnly(rows).map((r) => r.timeS),
};
const armMean = (m, rows, c) => fmt(mean((VALUES[m.id] || metricOf(m.id))(rows, c), NaN));
const metricRows = (P, rows, c) => P.metrics.map((m) => [m.id, m.decides ? 'sì' : 'no, non decide', ...ARMS.map((a) => armMean(m, rows.filter((r) => r.arm === a), c))]);
const listOrNone = (rows) => (rows.length ? rows.map((r) => `- ${r.id}: ${r.reason || 'motivo non indicato'}`) : ['Nessuna']);
const spendLines = (k) => [`Pilota escluso: sessioni ${fmt(k.sessionsUsd)} USD, revisioni ${fmt(k.reviewsUsd)} USD, righe tagliate ${fmt(k.cutUsd)} USD, totale ${fmt(k.sessionsUsd + k.reviewsUsd + k.cutUsd)} USD.`];
const violationLines = (rows) => {
  const v = rows.filter((r) => list(r.violations).length);
  return v.length ? v.map((r) => `- ${r.id}: ${r.violations.join(', ')}`) : ['Nessuna'];
};
function buildReport(results, P, v) {
  const rows = realRows(results.sessions);
  const c = reportCtx(results);
  const cmpRows = P.decisionRule.comparisons.map((k) => [k, v.comparisons[k].verdict, v.comparisons[k].label, ...statCells(v.comparisons[k].summary)]);
  const nc = v.noiseControl;
  return [
    '# Misura del kit (bench-kit-001)', '',
    `Il braccio B è una ${NOT_DISTRIBUTED}.`, '',
    '## Verdetti', '',
    ...mdTable(['Confronto', 'Verdetto', 'Etichetta', ...STAT_KEYS], cmpRows), '',
    '## Medie per braccio', '',
    ...mdTable(['Metrica', 'Decide', ...ARMS], metricRows(P, keptRows(results.sessions), c)), '',
    '## Righe scartate', '', ...listOrNone(rows.filter((r) => r.status === 'discarded')), '',
    '## Sessioni fallite', '', ...listOrNone(rows.filter((r) => r.status === 'failed')), '',
    '## Controllo di rumore B-C (lavori grandi)', '',
    `Lavori ${nc.tasks.join(', ')}: non decide.`, '',
    ...mdTable(['Confronto', ...STAT_KEYS], [[nc.comparison, ...statCells(nc.summary)]]), '',
    '## Tagli applicati', '', ...(results.cuts.length ? results.cuts.map((k) => `- ${k}`) : ['Nessuno']), '',
    '## Spesa effettiva', '', ...spendLines(results.costs), '',
    '## Violazioni initGuard', '', ...violationLines(rows), '',
    '## Limiti di potenza', '',
    `- Coppie efficaci: ${P.power.effectivePairs}.`,
    `- B-C: ${P.power.bc.effectivePairs} coppie, solo indicazione.`, '',
  ].join('\n');
}
function buildDocSection(results, P, v, protocolSha) {
  const rule = P.decisionRule;
  const line = (k) => `- ${k}: ${v.comparisons[k].verdict}${rule.indicative.includes(k) ? ` (indicazione, ${rule.taskSets[k].length} lavori leggeri)` : ''}`;
  const rows = realRows(results.sessions);
  return [
    DOC_TITLE, '',
    `Il braccio B è una ${NOT_DISTRIBUTED}.`, '',
    ...rule.comparisons.map(line), '',
    `Controllo di rumore B-C sui lavori grandi (${v.noiseControl.tasks.join(', ')}): non decide.`,
    `Righe scartate: ${rows.filter((r) => r.status === 'discarded').length}`,
    `Sessioni fallite: ${rows.filter((r) => r.status === 'failed').length}`,
    `Protocollo: ${protocolSha.slice(0, 12)}`, '',
  ].join('\n');
}
const toLf = (text) => text.replace(/\r\n/g, '\n');
function applyDocSection(text, section) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const parts = toLf(text).split(/^(?=## )/m);
  const own = (p) => p.startsWith(`${DOC_TITLE}\n`);
  const first = parts.findIndex(own);
  const block = (last) => `${section.trim()}\n${last ? '' : '\n'}`;
  const out = first < 0
    ? `${toLf(text).replace(/\n*$/, '\n\n')}${block(true)}`
    : parts.map((p, i) => (i === first ? block(i === parts.length - 1) : own(p) ? '' : p)).join('');
  return out.split('\n').join(eol);
}
function reportFiles(o) {
  const protocolFile = o.protocol ? path.resolve(o.protocol) : DEFAULT_PROTOCOL;
  const P = loadProtocol(protocolFile);
  const results = readJson(path.resolve(o.in));
  const protocolSha = fileSha(protocolFile);
  const v = buildVerdict(results, P, { protocolSha256: protocolSha, tasksDigest: T.freezeDigest() });
  const section = buildDocSection(results, P, v, protocolSha);
  const docFile = o.doc ? path.resolve(o.doc) : DEFAULT_DOC;
  const dir = path.resolve(o['out-dir']);
  return [
    [path.join(dir, 'verdict.json'), `${JSON.stringify(v, null, 2)}\n`],
    [path.join(dir, 'report.md'), buildReport(results, P, v)],
    [path.join(dir, 'doc-section.md'), `${section.trim()}\n`],
    [docFile, applyDocSection(fs.readFileSync(docFile, 'utf8'), section)],
  ];
}
function reportCommand(o, d) {
  const files = reportFiles(o);
  if (o.verify) {
    const stale = files.filter(([f, text]) => !fs.existsSync(f) || toLf(fs.readFileSync(f, 'utf8')) !== toLf(text));
    stale.forEach(([f]) => d.err(`${f}: diverso dal ricalcolo`));
    return stale.length ? 7 : 0;
  }
  fs.mkdirSync(path.resolve(o['out-dir']), { recursive: true });
  files.forEach(([f, text]) => atomicWrite(f, text));
  return 0;
}

// CLI (blocco 4G)
const DEFAULT_PROTOCOL = path.join(REPO, '.icm', 'bench-kit', '01_protocollo', 'output', 'bench-kit-001', 'protocol.json');
const DEFAULT_BUDGET = path.join(REPO, '.icm', 'bench-kit', '05_approvazione', 'output', 'bench-kit-001', 'budget.json');
function parseOpts(args) {
  const o = {};
  for (let i = 0; i < args.length; i += 1) {
    if (!args[i].startsWith('--')) continue;
    const k = args[i].slice(2);
    o[k] = k === 'pilot' || k === 'verify' ? true : args[++i];
  }
  return o;
}
const capsValid = (c, max) => Boolean(c) && c.pilot > 0 && c.pilot <= max.pilot && c.total >= c.pilot && c.total <= max.total;
function readBudget(file, P, protocolSha) {
  if (!file || !fs.existsSync(file)) return null;
  const b = readJson(file);
  return b.approved === true && capsValid(b.capsUsd, P.budget.capsUsd) && b.protocolSha256 === protocolSha ? b : null;
}
const validDate = (s) => typeof s === 'string' && !Number.isNaN(Date.parse(s));
const nonEmptyText = (s) => typeof s === 'string' && s.trim() !== '';
const capDocValid = (c, caps, sha) => Boolean(c) && c.approved === true && nonEmptyText(c.answerText) && validDate(c.approvedAt)
  && c.budgetSha256 === sha && isNum(c.pilotUsd) && c.pilotUsd > caps.pilot && c.pilotUsd <= caps.total;
function readPilotCap(file, caps, sha) {
  let c = null;
  try { c = file && fs.existsSync(file) ? readJson(file) : null; } catch (e) { c = null; }
  return capDocValid(c, caps, sha) ? { pilotUsd: c.pilotUsd, approvedAt: c.approvedAt, answerText: c.answerText } : null;
}
function readPilotIn(file) {
  const j = file && fs.existsSync(file) ? readJson(file) : null;
  return j && j.decision === 'procedi' ? j : null;
}
const exitCodeOf = (e) => {
  if (e instanceof BudgetStop) return 6;
  if (e instanceof StateError) return 2;
  if (e instanceof LimitStop) return 8;
  if (e instanceof SetupError) return 3;
  throw e;
};
const remainingRows = (P, st, pilot) => applyCuts(planSessions(P, { pilot }), st.cuts).filter((r) => !st.rows[r.id]);
const stopsLoop = (row) => (row.violations.includes('init-campi-assenti') && row.arm !== 'A' ? 3 : row.reason === 'resume-negato-budget' ? 6 : row.reason === LIMIT_BAD.reason ? 8 : 0);

const stop = (deps, code, msg) => { deps.err(msg); return code; };
const failedChecks = (pf) => Object.entries((pf && pf.checks) || {}).filter(([, v]) => v !== true).map(([k]) => k);
const spentLine = (ctx) => `speso ${round6(spendOf(ctx.state))}, residuo ${round6(ctx.capUsd - spendOf(ctx.state))}, tetto ${ctx.capUsd}`;
const STOP_MSG = { 3: 'Fermato: init senza agent o skill del kit in un braccio B o C.', 6: 'Fermato: ripresa negata dal budget.', 8: "Limite di utilizzo dell'account raggiunto: rilanciare lo stesso comando dopo il ripristino." };
function loop(ctx, deps, o, pilotAvg) {
  const run = deps.runOne || runOne;
  const max = o['max-sessions'] === undefined ? Infinity : Number(o['max-sessions']);
  for (let n = 0; n < max;) {
    if (ctx.state.mode === 'full' && updateCuts(ctx, pilotAvg).includes(SUSPEND)) return stop(deps, 6, `Tetto raggiunto: la proiezione supera il residuo anche con tutti i tagli (${spentLine(ctx)}). Sospeso, serve una nuova approvazione.`);
    const [plan] = remainingRows(ctx.P, ctx.state, ctx.state.mode === 'pilot');
    if (!plan) return 0;
    const code = stopsLoop(run(plan, ctx, deps));
    if (code) return stop(deps, code, `${STOP_MSG[code]} Sessione ${plan.id}.`);
    n += 1;
  }
  return 0;
}

function finishRun(ctx, deps, o) {
  const complete = remainingRows(ctx.P, ctx.state, ctx.state.mode === 'pilot').length === 0 && Object.values(ctx.state.rows).every((r) => r.status !== 'pending');
  if (!complete) {
    const left = remainingRows(ctx.P, ctx.state, ctx.state.mode === 'pilot').length;
    const done = Object.values(ctx.state.rows).filter((r) => r.status !== 'pending').length;
    return stop(deps, 5, `Lotto parziale, non è un errore: ${done} righe fatte, ${left} mancanti. Rilancia lo stesso comando per proseguire (${spentLine(ctx)}).`);
  }
  if (deps.reviewAll) deps.reviewAll(ctx, ctx.state);
  saveState(ctx.stateFile, ctx.state);
  if (deps.finish) deps.finish(ctx, ctx.state, o.out);
  else if (o.out) writeJson(o.out, ctx.state);
  return 0;
}

function homeRootFor(stateDir) {
  const id = crypto.createHash('sha256').update(stateDir).digest('hex').slice(0, 12);
  return path.join(os.tmpdir(), `bk-home-${id}`);
}

function runInputs(o, deps) {
  const protocolFile = o.protocol ? path.resolve(o.protocol) : DEFAULT_PROTOCOL;
  const P = loadProtocol(protocolFile);
  const protocolSha = fileSha(protocolFile);
  const budgetFile = o.budget ? path.resolve(o.budget) : DEFAULT_BUDGET;
  const budget = readBudget(budgetFile, P, protocolSha);
  if (!budget) return { code: stop(deps, 2, 'Budget non valido: file assente, non approvato, tetti fuori limite o protocollo diverso. Nessuna spesa.') };
  return { P, protocolSha, budget, budgetFile };
}

function runState(o, mode, inp) {
  const stateDir = o.state ? path.resolve(o.state) : path.join(os.homedir(), '.caronte', 'bench', mode);
  const stateFile = path.join(stateDir, 'state.json');
  const state = loadState(stateFile, { mode, frozen: { protocolSha256: inp.protocolSha, tasksDigest: T.freezeDigest() }, budgetSha256: fileSha(inp.budgetFile) });
  return { stateDir, stateFile, state };
}

function runHomes(stateDir) {
  const homeRoot = homeRootFor(stateDir);
  const homeKit = path.join(homeRoot, 'k');
  const homeA = path.join(homeRoot, 'a');
  fs.mkdirSync(homeKit, { recursive: true });
  fs.mkdirSync(homeA, { recursive: true });
  return { homeKit, homeA, transcriptsDir: path.join(homeRoot, 'transcripts') };
}

const ctxPaths = (env, st, tmp) => ({
  ubToolsDir: env.UB_TOOLS_DIR || path.join(os.homedir(), '.caronte', 'ub-tools'),
  ...runHomes(st.stateDir),
  project: path.join(tmp, 'project'), config: path.join(tmp, 'config'), oracleDir: path.join(tmp, 'oracle'),
});

const claudeProblem = (env, claude, deps) => (env.CARONTE_BENCH_CLAUDE && !fs.existsSync(claude) ? stop(deps, 3, `Eseguibile claude non trovato: ${claude}`) : 0);
const pilotProblem = (mode, pilotIn, deps) => (mode === 'full' && !pilotIn ? stop(deps, 4, 'Misura completa senza --pilot-in con decisione procedi. Nessuna spesa.') : 0);
const pilotInFor = (o, mode) => (mode === 'full' ? readPilotIn(o['pilot-in'] && path.resolve(o['pilot-in'])) : null);
const capUsdOf = (mode, caps, pilotIn, amend) => (amend ? amend.pilotUsd : capFor(mode, caps, pilotIn ? pilotIn.totalCostUsd : 0));
function capProblem(o, mode, inp, deps) {
  if (o['pilot-cap'] === undefined) return { amend: null };
  const amend = mode === 'pilot' ? readPilotCap(path.resolve(String(o['pilot-cap'])), inp.budget.capsUsd, fileSha(inp.budgetFile)) : null;
  return amend ? { amend } : { code: stop(deps, 2, 'Documento --pilot-cap non valido o usato fuori dal pilota: serve approved true, risposta, data, hash del budget e un tetto tra il pilota e il totale. Nessuna spesa.') };
}
function buildCtx(inp, st, env, deps, extra) {
  const { mode, pilotIn, claude, tmp, amend } = extra;
  return {
    P: inp.P, state: st.state, stateFile: st.stateFile, cuts: st.state.cuts, claude, repo: REPO, kit: deps.kit || kitNames(), capUsd: capUsdOf(mode, inp.budget.capsUsd, pilotIn, amend),
    capAmendment: amend || null,
    ...ctxPaths(env, st, tmp), pilot: pilotIn, caps: inp.budget.capsUsd,
    spawn: deps.spawn, git: deps.git, install: deps.install, ...deps.ctx,
  };
}

function prepareRun(o, env, deps, tmp) {
  const inp = runInputs(o, deps);
  if (inp.code) return inp;
  const mode = o.pilot ? 'pilot' : 'full';
  const pilotIn = pilotInFor(o, mode);
  const cap = capProblem(o, mode, inp, deps);
  if (cap.code) return { code: cap.code };
  const st = runState(o, mode, inp);
  const claude = env.CARONTE_BENCH_CLAUDE || 'claude';
  const code = claudeProblem(env, claude, deps) || pilotProblem(mode, pilotIn, deps);
  if (code) return { code };
  return { ctx: buildCtx(inp, st, env, deps, { mode, pilotIn, claude, tmp, amend: cap.amend }), pilotAvg: pilotAverage(pilotIn, inp.P) };
}

function ensurePreflight(ctx, deps) {
  const st = ctx.state;
  if (st.preflight && st.preflight.ok) return 0;
  st.preflight = (deps.preflight || preflight)(ctx.P, ctx);
  saveState(ctx.stateFile, st);
  if (st.preflight.ok) return 0;
  return stop(deps, 3, `Preflight fallito: ${failedChecks(st.preflight).join(', ') || 'nessun dettaglio'}${st.preflight.error ? ` (${st.preflight.error})` : ''}. Nessuna spesa.`);
}

function execute(o, env, deps) {
  if ('external-usd' in o && Number.isNaN(externalUsdOf(o['external-usd']))) return stop(deps, 2, 'Errore: --external-usd richiede un numero finito >= 0. Nessuna spesa.');
  const tmp = mkTmp('bk-run-');
  try {
    const prep = prepareRun(o, env, deps, tmp);
    if (prep.code) return prep.code;
    const { ctx, pilotAvg } = prep;
    Object.assign(ctx.state, recoverReview(recoverPending(ctx.state)));
    applyRunOptions(ctx, o, deps);
    const pre = ensurePreflight(ctx, deps);
    if (pre) return pre;
    const code = runCalibration(ctx, deps);
    if (code) return code;
    return loop(ctx, deps, o, pilotAvg) || finishRun(ctx, deps, o);
  } finally { rmTmp(tmp); }
}

const withDefaults = (deps) => ({
  spawn: cp.spawnSync, git: cp.spawnSync, exec: cp.spawnSync, install: defaultInstall, clock: Date.now,
  err: (line) => process.stderr.write(`${line}\n`), calibrate: defaultCalibrate, reviewAll: defaultReviewAll, finish: defaultFinish, ...deps,
});

function runOffline(fn, argv, d) {
  try { return fn(parseOpts(argv), d); } catch (e) { return stop(d, 2, `Errore: ${e.message}`); }
}

function main(argv, deps = {}) {
  const d = withDefaults(deps);
  const env = d.env || process.env;
  const offline = { check: checkCommand, report: reportCommand };
  if (offline[argv[0]]) return runOffline(offline[argv[0]], argv, d);
  if (argv[0] !== 'run') return stop(d, 2, 'Comando ignoto: usare run, check o report.');
  if (env.CARONTE_BENCH_LIVE !== '1') return stop(d, 2, 'CARONTE_BENCH_LIVE=1 mancante: nessuna azione.');
  try { return execute(parseOpts(argv), env, d); } catch (e) { const code = exitCodeOf(e); return stop(d, code, code === 8 ? STOP_MSG[8] : `Errore: ${e.message}`); }
}

module.exports = {
  REPO, ARMS, sha256, fileSha, loadProtocol, applyOverlay, planSessions, applyCuts, maxResumesFor, reviewReps, isSingle,
  stripPath, sessionEnvFor, claudeArgsFor, resumeArgsFor, promptFor, resumePromptFor, armTreatment, denyRules, setupArm,
  defaultInstall, trustProject, buildFsrIndex, prepareSession, initBaseline, parseStream, kitNames, initCheck, touchesOracle, preflight, taskOf, readJson, writeJson, atomicWrite,
  slash, holds, holdsDir, within, kitSettingsOk,
  RESERVE_USD, REVIEW_CALL_USD, BudgetStop, StateError, budgetAllows, guardSpend, sessionReserve, callCost, capFor, emptyState, spendOf, annulRows, LimitStop,
  saveState, loadState, recoverPending, pendingRow, putRow, initRepo, commitBaseline,
  resumeDelta, applyRunOptions, SetupError, taskData, putFiles, snapshot, changedPaths, failCount, runNodeTests, oracleScore, parseCrapEdn, countSurvived, defaultUb, measureSession,
  gitDiff, judgeFirst, resumeSession, runOne, rtkAllow, qualityAllow, fsrHome, stopsLoop,
  callReviewer, reviewOutcome, defaultCalibrate, defaultReviewAll, defaultFinish, buildPilot, buildResults, reviewTodo, recoverReview, calibrationUsd,
  nextCuts, applyCutsToState, pilotAverage, homeRootFor, projectionOf, updateCuts, parseOpts, readBudget, main,
  checkPilot, checkResults, buildVerdict, buildReport, buildDocSection, applyDocSection, summarize, pairRecords,
};

if (require.main === module) process.exitCode = main(process.argv.slice(2));
