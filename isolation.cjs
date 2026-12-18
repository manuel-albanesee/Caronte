'use strict';
// Nucleo dell'isolamento dei subagenti (tranche 1: P0, P2, P3 con backend simulato).
// Opt-in: nessun modulo esistente lo carica. Solo moduli node:, CommonJS.

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const SCHEMA_VERSION = 1;
const OUTPUT_LIMIT = 2 * 1024 * 1024;
// node --test lancia un processo figlio Node: con -m 1024M non parte (misurato)
const SANDLOCK_DEFAULT_MEMORY_MB = 4096;
const SANDLOCK_MAX_MEMORY_MB = 16384;
const EXIT = Object.freeze({
  OK: 0,
  FAILED: 1,
  BLOCCATO: 78,
  TIMEOUT: 124,
  OUTPUT_LIMIT: 125,
  CANCELLED: 130,
});

// ---------------------------------------------------------------- utilita

function sha256(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort()
      .filter((k) => value[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function blocked({ role = 'launcher', phase = 'probe', category, detail = '', next = '' }) {
  return {
    status: 'BLOCCATO',
    exitCode: EXIT.BLOCCATO,
    role,
    phase,
    category,
    detail,
    next,
    fallback: 'nessuna esecuzione alternativa non confinata',
  };
}

// ---------------------------------------------------------------- percorsi

const WIN_RESERVED = new Set(['CON', 'PRN', 'AUX', 'NUL',
  ...Array.from({ length: 9 }, (_, i) => `COM${i + 1}`),
  ...Array.from({ length: 9 }, (_, i) => `LPT${i + 1}`), 'CONIN$', 'CONOUT$']);

/** Ritorna null se il percorso (relativo, separatore "/") e accettabile, altrimenti il motivo. */
const REL_PATH_RULES = [
  ['assoluto-o-drive', (p) => p.startsWith('/') || p.startsWith('\\') || /^[A-Za-z]:/.test(p)],
  ['backslash', (p) => p.includes('\\')],
  // eslint-disable-next-line no-control-regex
  ['carattere-non-ammesso', (p) => /[\u0000-\u001f<>:"|?*]/.test(p)],
];

const REL_PART_RULES = [
  ['nome-8.3', (c) => /~\d/.test(c)],
  ['componente-vuoto', (c) => c === '' || c === '.'],
  ['parent-traversal', (c) => c === '..'],
  ['git-dir', (c) => c.toLowerCase() === '.git'],
  ['punto-o-spazio-finale', (c) => /[. ]$/.test(c)],
  ['nome-riservato-windows', (c) => WIN_RESERVED.has(c.split('.')[0].toUpperCase())],
];

/** Nome della prima regola violata dal soggetto, o null. */
function firstViolation(rules, subject) {
  const hit = rules.find(([, test]) => test(subject));
  return hit ? hit[0] : null;
}

function validateRelPath(p) {
  if (typeof p !== 'string' || p === '') return 'vuoto';
  const whole = firstViolation(REL_PATH_RULES, p);
  if (whole) return whole;
  for (const part of p.split('/')) {
    const why = firstViolation(REL_PART_RULES, part);
    if (why) return why;
  }
  return null;
}

const SECRET_PATH = /(^|[\\/])(\.env(\.(?!example$|sample$|template$)[^\\/]*)?|\.npmrc|\.netrc|\.pypirc|id_(rsa|dsa|ecdsa|ed25519)[^\\/]*|[^\\/]*\.(pem|key|p12|pfx|kdbx)|credentials(\.json)?|\.aws|\.ssh|\.gnupg|\.git-credentials|\.docker|\.kube|kubeconfig[^\\/]*|[^\\/]*\.(tfvars|tfstate)(\.backup)?|service-account[^\\/]*\.json|\.yarnrc\.yml)([\\/]|$)/i;

/** Funzione pura: true se il percorso relativo (qualunque profondità) è un segreto da non copiare in sandbox. */
function isSecretPath(relPosix) {
  return typeof relPosix === 'string' && SECRET_PATH.test(relPosix);
}

function foldKey(p) { return p.normalize('NFC').toLowerCase(); }

// ---------------------------------------------------------------- git / export

/** Ambiente git dell'host: nessuna variabile GIT_* ereditata (GIT_DIR, GIT_WORK_TREE, GIT_EXEC_PATH, ...). Unico punto di definizione. */
function cleanGitEnv(base = process.env) {
  const out = {};
  for (const [k, v] of Object.entries(base)) if (!/^GIT_/i.test(k)) out[k] = v;
  return out;
}

const GIT_NULL_PATH = process.platform === 'win32' ? 'NUL' : '/dev/null';

/**
 * Percorso ASSOLUTO e reale di un eseguibile dell'host, cercato solo nelle cartelle assolute del PATH
 * (mai cwd, mai cartelle relative, mai dentro repoRoot). Su win32 solo .exe/.com; taskkill e <SystemRoot>\System32\taskkill.exe.
 * Ritorna null se non trovato.
 */
function isValidToolName(name) {
  return typeof name === 'string' && name !== '' && !/[\\/\0]/.test(name);
}

function pathInside(child, parent, win) {
  const f = (p) => (win ? path.resolve(p).toLowerCase() : path.resolve(p));
  const c = f(child); const p = f(parent);
  return c === p || c.startsWith(p.endsWith(path.sep) ? p : p + path.sep);
}

function realOrSelf(p) {
  try { return fs.realpathSync.native(p); } catch { return path.resolve(p); }
}

/** taskkill: SystemRoot dell'ambiente ignorato (controllabile): unita di node.exe + \Windows. */
function taskkillPath() {
  const sr = path.join(path.parse(process.execPath).root || 'C:\\', 'Windows');
  const cand = path.join(sr, 'System32', 'taskkill.exe');
  try { return fs.statSync(cand).isFile() ? fs.realpathSync.native(cand) : null; } catch { return null; }
}

/** Percorso reale di <dir>/<fileName> se e un file fuori da root, altrimenti null. */
function realFileOutside(dir, fileName, root, win) {
  const cand = path.join(dir, fileName);
  try {
    if (!fs.statSync(cand).isFile()) return null;
    const real = fs.realpathSync.native(cand);
    return root && pathInside(real, root, win) ? null : real;
  } catch { return null; }
}

/** Cerca il tool in una voce del PATH: ignora voci vuote, relative o dentro root. */
function findToolInPathDir(dir, name, exts, root, win) {
  if (!dir || !path.isAbsolute(dir)) return null;
  const realDir = realOrSelf(dir);
  if (root && (pathInside(realDir, root, win) || pathInside(dir, root, win))) return null;
  for (const ext of exts) {
    const real = realFileOutside(realDir, name + ext, root, win);
    if (real) return real;
  }
  return null;
}

/** Cerca il tool nelle voci di PATH (env.PATH o env.Path); null se PATH non e una stringa o nessun esito. */
function searchToolInPath(env, name, root, win) {
  const pathVar = env.PATH !== undefined ? env.PATH : env.Path;
  if (typeof pathVar !== 'string') return null;
  const exts = win ? ['.exe', '.com'] : [''];
  for (const dir of pathVar.split(path.delimiter)) {
    const found = findToolInPathDir(dir, name, exts, root, win);
    if (found) return found;
  }
  return null;
}

function hostTool(name, { env = process.env, repoRoot = null } = {}) {
  if (!isValidToolName(name)) return null;
  const win = process.platform === 'win32';
  if (win && name.toLowerCase() === 'taskkill') return taskkillPath();
  const root = repoRoot ? realOrSelf(repoRoot) : null;
  return searchToolInPath(env, name, root, win);
}

function git(repoRoot, args, opts = {}) {
  const gitBin = hostTool('git', { repoRoot });
  if (!gitBin) throw new Error('git non trovato nel PATH assoluto dell\'host');
  const r = spawnSync(gitBin, ['-c', 'core.fsmonitor=false', '-c', `core.hooksPath=${GIT_NULL_PATH}`, '--literal-pathspecs', '-C', repoRoot, ...args], {
    maxBuffer: 512 * 1024 * 1024,
    windowsHide: true,
    ...opts,
    env: { ...cleanGitEnv(opts.env || process.env), GIT_CONFIG_NOSYSTEM: '1', LC_ALL: 'C' },
  });
  if (r.error || r.status !== 0) {
    const msg = r.error ? r.error.message : String(r.stderr || '').trim();
    throw new Error(`git ${args[0]} fallito: ${msg}`);
  }
  return r.stdout;
}

function inAllow(p, allow) {
  if (!allow || allow.length === 0) return true;
  return allow.some((a) => {
    const base = a.replace(/\/+$/, '');
    return p === base || p.startsWith(`${base}/`);
  });
}

/**
 * Esporta i blob regolari di un commit in destDir. Nessun .git, nessuno staging, nessun ignorato.
 * Rifiuta symlink, submodule, percorsi pericolosi e collisioni case-insensitive.
 */
/** Elenco ls-tree filtrato per allow e segreti: { entries, skippedSecrets }. */
function listExportEntries(raw, allow) {
  const entries = [];
  const skippedSecrets = [];
  for (const rec of raw.split('\0')) {
    if (!rec) continue;
    const tab = rec.indexOf('\t');
    const [mode, type, sha] = rec.slice(0, tab).split(' ');
    const p = rec.slice(tab + 1);
    if (!inAllow(p, allow)) continue;
    if (isSecretPath(p)) { skippedSecrets.push(p); continue; }
    entries.push({ mode, type, sha, path: p });
  }
  return { entries, skippedSecrets };
}

function assertEntryExportable(e) {
  if (e.mode === '120000') throw new Error(`symlink rifiutato: ${e.path}`);
  if (e.mode === '160000' || e.type === 'commit') throw new Error(`submodule rifiutato: ${e.path}`);
  if (e.mode !== '100644' && e.mode !== '100755') throw new Error(`modo non ammesso ${e.mode}: ${e.path}`);
  const why = validateRelPath(e.path);
  if (why) throw new Error(`percorso rifiutato (${why}): ${e.path}`);
}

/** Registra p in map (chiave foldata); lancia se un altro percorso ha la stessa chiave. */
function claimFoldedPath(map, p) {
  const k = foldKey(p);
  if (map.has(k) && map.get(k) !== p) throw new Error(`collisione case-insensitive: ${p} / ${map.get(k)}`);
  map.set(k, p);
}

function claimParentDirs(dirs, filePath) {
  const parts = filePath.split('/');
  for (let i = 1; i < parts.length; i += 1) claimFoldedPath(dirs, parts.slice(0, i).join('/'));
}

function assertNoExportCollisions(entries) {
  const seen = new Map(); // chiave foldata -> percorso originale
  const dirs = new Map();
  for (const e of entries) {
    assertEntryExportable(e);
    claimFoldedPath(seen, e.path);
    claimParentDirs(dirs, e.path);
  }
  for (const e of entries) {
    if (dirs.has(foldKey(e.path))) throw new Error(`collisione file/directory: ${e.path}`);
  }
}

function prepareEmptyDest(destDir) {
  const root = path.resolve(destDir);
  fs.mkdirSync(root, { recursive: true });
  if (fs.readdirSync(root).length !== 0) throw new Error(`destinazione non vuota: ${root}`);
  return root;
}

function writeExportEntry(repoRoot, root, e) {
  const target = path.join(root, ...e.path.split('/'));
  if (path.relative(root, target).startsWith('..')) throw new Error(`fuori destinazione: ${e.path}`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, git(repoRoot, ['cat-file', 'blob', e.sha]));
  if (e.mode === '100755') fs.chmodSync(target, 0o755);
  return { path: e.path, mode: e.mode, sha: e.sha };
}

function exportCommit(repoRoot, rev = 'HEAD', destDir, { allow } = {}) {
  const commit = git(repoRoot, ['rev-parse', '--verify', `${rev}^{commit}`]).toString().trim();
  const tree = git(repoRoot, ['rev-parse', '--verify', `${commit}^{tree}`]).toString().trim();
  const raw = git(repoRoot, ['ls-tree', '-r', '-z', commit]).toString('utf8');
  const { entries, skippedSecrets } = listExportEntries(raw, allow);
  assertNoExportCollisions(entries);
  const root = prepareEmptyDest(destDir);
  const files = entries.map((e) => writeExportEntry(repoRoot, root, e));
  return { commit, tree, files, skippedSecrets };
}

// ---------------------------------------------------------------- digest / scope

function walk(dir, rel = '', out = []) {
  for (const name of fs.readdirSync(path.join(dir, rel)).sort()) {
    const r = rel ? `${rel}/${name}` : name;
    const st = fs.lstatSync(path.join(dir, r));
    if (st.isSymbolicLink()) out.push({ path: r, type: 'link', data: Buffer.from(fs.readlinkSync(path.join(dir, r))) });
    else if (st.isDirectory()) walk(dir, r, out);
    else out.push({ path: r, type: 'file', data: fs.readFileSync(path.join(dir, r)) });
  }
  return out;
}

function sortedByPath(list) {
  return list.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

/** Mappa percorso -> {type, sha} con percorsi ordinati. */
function treeEntries(dir) {
  const map = new Map();
  for (const e of sortedByPath(walk(dir))) map.set(e.path, { type: e.type, sha: sha256(e.data) });
  return map;
}

/** SHA-256 su percorsi, tipo e byte, in ordine stabile. */
function digestTree(dir) {
  const h = crypto.createHash('sha256');
  for (const e of sortedByPath(walk(dir))) {
    h.update(`${e.type}\0${e.path}\0${e.data.length}\0`);
    h.update(e.data);
    h.update('\0');
  }
  return h.digest('hex');
}

/** Confronta baseDir e candidateDir e blocca ogni modifica fuori da allowedWrite. */
function entryChanged(a, b) { return a.sha !== b.sha || a.type !== b.type; }

/** Classifica i percorsi tra due mappe di voci: aggiunti, modificati, cancellati. */
function diffEntries(base, cand) {
  const added = [];
  const modified = [];
  for (const [p, v] of cand) {
    if (!base.has(p)) added.push(p);
    else if (entryChanged(base.get(p), v)) modified.push(p);
  }
  const deleted = [...base.keys()].filter((p) => !cand.has(p));
  return { added, modified, deleted };
}

function verifyScope(baseDir, candidateDir, allowedWrite = []) {
  const base = treeEntries(baseDir);
  const cand = treeEntries(candidateDir);
  const { added, modified, deleted } = diffEntries(base, cand);
  // fail-safe: allow vuoto = nessuna scrittura ammessa (a differenza di inAllow, usato da exportCommit)
  const allowed = Array.isArray(allowedWrite) && allowedWrite.length > 0;
  const violations = [...added, ...modified, ...deleted].filter((p) => !allowed || !inAllow(p, allowedWrite));
  for (const [p, v] of cand) if (v.type === 'link' && !violations.includes(p)) violations.push(p);
  return { ok: violations.length === 0, added, modified, deleted, violations };
}

// ---------------------------------------------------------------- manifesto

function buildManifest({ runId, attemptId, baseCommit, baseTree, read = [], write = [], profile, policy = {}, backend = {} } = {}) {
  for (const [k, v] of Object.entries({ runId, attemptId, baseCommit, baseTree, profile })) {
    if (!v) throw new Error(`manifesto: campo mancante ${k}`);
  }
  for (const p of [...read, ...write]) {
    const why = validateRelPath(p.replace(/\/+$/, ''));
    if (why) throw new Error(`manifesto: percorso rifiutato (${why}): ${p}`);
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    runId,
    attemptId,
    base: { commit: baseCommit, tree: baseTree },
    scope: { read: [...read], write: [...write] },
    profile,
    policyDigest: sha256(canonicalJson(policy)),
    backend: { name: backend.name || null, version: backend.version || null },
  };
}

// ---------------------------------------------------------------- ambiente

const FORBIDDEN_ENV = /^(NODE_OPTIONS|NODE_PATH|PATH|PATHEXT|COMSPEC|BASH_ENV|ENV|PYTHONPATH|PYTHONSTARTUP|JAVA_TOOL_OPTIONS|_JAVA_OPTIONS|GIT_.*|LD_.*|DYLD_.*|NPM_CONFIG_.*)$/i;

/** PATH del figlio costruito dall'host: solo directory di sistema assolute, mai copiato dal genitore. */
function safeSystemPath() {
  if (process.platform === 'win32') {
    const root = process.env.SystemRoot || process.env.SYSTEMROOT || 'C:\\Windows';
    return [path.join(root, 'System32'), root].join(';');
  }
  return '/usr/bin:/bin';
}

function assertNoForbiddenExtra(extra) {
  for (const k of Object.keys(extra || {})) {
    if (FORBIDDEN_ENV.test(k)) throw new Error(`minimalEnv: variabile vietata in extra: ${k}`);
  }
}

function copyAllowedEnv(allow, parentEnv) {
  const env = {};
  for (const k of allow) if (!FORBIDDEN_ENV.test(k) && parentEnv[k] !== undefined) env[k] = parentEnv[k];
  return env;
}

/** Variabili di sistema fisse: SystemRoot (solo win32), PATH sicuro e cartella temporanea privata. */
function systemEnvVars(parentEnv, tmpDir) {
  const win = process.platform === 'win32';
  const priv = tmpDir || fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-iso-tmp-'));
  fs.mkdirSync(priv, { recursive: true });
  const env = { PATH: safeSystemPath(), TEMP: priv, TMP: priv };
  if (win) env.SystemRoot = parentEnv.SystemRoot || parentEnv.SYSTEMROOT || 'C:\\Windows';
  else env.TMPDIR = priv;
  return env;
}

function minimalEnv(allow = [], extra = {}, { parentEnv = process.env, tmpDir } = {}) {
  assertNoForbiddenExtra(extra);
  const env = { ...copyAllowedEnv(allow, parentEnv), ...systemEnvVars(parentEnv, tmpDir) };
  return { ...env, ...extra };
}

// ---------------------------------------------------------------- stato privato

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

function newAttemptId() { return `att-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`; }

/** Directory privata per run/attempt sotto baseDir (scelta dal chiamante). */
function statePaths(baseDir, runId, attemptId) {
  if (!ID_RE.test(runId) || !ID_RE.test(attemptId)) throw new Error('runId/attemptId non validi');
  const dir = path.join(path.resolve(baseDir), runId, attemptId);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  return { dir, work: path.join(dir, 'work'), out: path.join(dir, 'out'), tmp: path.join(dir, 'tmp'), state: path.join(dir, 'state.json') };
}

function writeState(file, obj) {
  fs.writeFileSync(file, JSON.stringify(obj, null, 2), { mode: 0o600 });
  try { fs.chmodSync(file, 0o600); } catch { /* best effort su FS senza mode */ }
}

// ---------------------------------------------------------------- albero processi

function killTree(child) {
  if (!child || child.pid === undefined) return;
  if (process.platform === 'win32') {
    const tk = hostTool('taskkill');
    if (tk) spawnSync(tk, ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true });
  } else {
    try { process.kill(-child.pid, 'SIGKILL'); } catch { try { child.kill('SIGKILL'); } catch { /* gia terminato */ } }
  }
}

// ---------------------------------------------------------------- adapter

function probeBinary(bin, args, platform, label, { prefixArgs = [], hostPlatform = process.platform } = {}) {
  if (platform && hostPlatform !== platform) {
    return blocked({ category: 'backend-mancante', detail: `${label} richiede ${platform}`, next: 'usare un host supportato' });
  }
  const r = spawnSync(bin, [...prefixArgs, ...args], { encoding: 'utf8', windowsHide: true, timeout: 15000 });
  if (r.error) {
    return blocked({ category: 'backend-mancante', detail: `${label}: ${r.error.code || r.error.message}`, next: `installare ${label} e rieseguire il probe` });
  }
  if (r.status !== 0) {
    return blocked({ category: 'probe-fallito', detail: `${label} uscito con ${r.status}`, next: 'verificare postura e privilegi del backend' });
  }
  return { ok: true, backend: label, version: String(r.stdout || '').trim().split('\n')[0] || null, runAttested: false };
}

function notAttested(label) {
  return blocked({ phase: 'run', category: 'run-non-attestato', detail: `${label}: run reale non attestato in questa tranche`, next: 'completare P1 su host rappresentativo' });
}

// Verifica la capacita' del kernel: `sandlock check` esce 0 anche se UNSUPPORTED.
// Mai --allow-degraded: un kernel non idoneo deve restare bloccato.
function probeSandlock(bin, prefixArgs, hostPlatform) {
  const opts = { prefixArgs, hostPlatform };
  const v = probeBinary(bin, ['--version'], 'linux', 'sandlock', opts);
  if (!v.ok) return v;
  const r = spawnSync(bin, [...prefixArgs, 'check'], { encoding: 'utf8', windowsHide: true, timeout: 15000 });
  const fail = (detail) => blocked({ category: 'probe-fallito', detail: `sandlock check: ${detail}`, next: 'usare un kernel Linux con Landlock ABI >= 6 (>= 6.12)' });
  if (r.error) return fail(r.error.code || r.error.message);
  if (r.status !== 0) return fail(`uscito con ${r.status}`);
  const m = /^\s*Status:\s*(.*?)\s*$/im.exec(String(r.stdout || ''));
  if (!m) return fail('riga Status assente');
  if (!/^(supported|ok|ready)\b/i.test(m[1])) return fail(`Status: ${m[1]}`);
  return v;
}

const SANDLOCK_SYSTEM_RO = ['/usr', '/lib', '/lib64', '/bin'];
// Solo certificati pubblici e openssl.cnf: Node li legge all'avvio. Niente altro sotto /etc.
const SANDLOCK_SYSTEM_RO_EXTRA = ['/etc/ssl'];
const SANDLOCK_EXTRA_REAL_OK = ['/etc/ssl', '/usr/share/ca-certificates'];
const SANDLOCK_FAIL_RE =/confinement failed|sandlock child:/i;

function underPath(p, base) {
  const a = path.resolve(p);
  const b = path.resolve(base);
  const fa = process.platform === 'win32' ? a.toLowerCase() : a;
  const fb = process.platform === 'win32' ? b.toLowerCase() : b;
  return fa === fb || fa.startsWith(fb.endsWith(path.sep) ? fb : fb + path.sep);
}

/** Ritorna il motivo di rifiuto di un percorso di perimetro sandlock, o null. */
const SANDLOCK_PATH_RULES = [
  ['inizia-per-trattino', (p) => p.startsWith('-')],
  ['nul', (p) => p.includes('\0')],
  ['relativo', (p) => !path.isAbsolute(p)],
  ['git-dir', (p) => p.split(/[\\/]/).some((c) => c.toLowerCase() === '.git')],
  ['etc', (p) => underPath(p, '/etc')],
];

function isHomePath(p) {
  const home = os.homedir();
  return Boolean(home) && (path.resolve(p) === path.resolve(home) || underPath(p, path.join(home, '.claude')));
}

function existingDirProblem(p) {
  let st;
  try { st = fs.statSync(p); } catch { return 'inesistente'; }
  return st.isDirectory() ? null : 'non-directory';
}

function sandlockPathProblem(p, { mustExist = true } = {}) {
  if (typeof p !== 'string' || p === '') return 'vuoto';
  const rule = SANDLOCK_PATH_RULES.find(([, test]) => test(p));
  if (rule) return rule[0];
  if (isHomePath(p)) return 'home';
  return mustExist ? existingDirProblem(p) : null;
}

const NET_ALLOW_MAX = 8;
const DNS_HOST_RE = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/i;
const IPV4_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

/** Valida spec.netAllow (assente/vuoto => null). Ritorna { list } oppure { problem }. */
function netHostProblem(host) {
  const ip = IPV4_RE.exec(host);
  if (!ip) return !DNS_HOST_RE.test(host) || /^[0-9.]+$/.test(host) ? 'host non valido' : null;
  if (ip.slice(1).some((o) => Number(o) > 255)) return 'IPv4 non valido';
  return host === '0.0.0.0' ? '0.0.0.0 vietato' : null;
}

/** Valida una voce host:porta. Ritorna { problem } oppure { key } (host minuscolo:porta). */
function validateNetEntry(e) {
  if (typeof e !== 'string' || e === '') return { problem: 'voce non stringa o vuota' };
  if (e.startsWith('-')) return { problem: `voce ${e}: inizia per trattino` };
  const m = /^([A-Za-z0-9.-]+):([0-9]{1,5})$/.exec(e);
  if (!m) return { problem: `voce ${e}: formato atteso host:porta` };
  const [, host, portStr] = m;
  const port = Number(portStr);
  if (!(port >= 1 && port <= 65535)) return { problem: `voce ${e}: porta fuori 1..65535` };
  const hostProblem = netHostProblem(host);
  if (hostProblem) return { problem: `voce ${e}: ${hostProblem}` };
  return { key: `${host.toLowerCase()}:${port}` };
}

function netAllowShapeProblem(netAllow) {
  if (!Array.isArray(netAllow)) return 'deve essere un array';
  return netAllow.length > NET_ALLOW_MAX ? `massimo ${NET_ALLOW_MAX} voci` : null;
}

function validateNetAllow(netAllow) {
  if (netAllow === undefined || netAllow === null) return { list: [] };
  const shape = netAllowShapeProblem(netAllow);
  if (shape) return { problem: shape };
  const seen = new Set();
  for (const e of netAllow) {
    const r = validateNetEntry(e);
    if (r.problem) return { problem: r.problem };
    if (seen.has(r.key)) return { problem: `voce ${e}: duplicata` };
    seen.add(r.key);
  }
  return { list: [...netAllow] };
}

/** Costruisce l'argv di sandlock (solo array, mai shell). Lancia Error se la specifica non e valida. */
function failSpec(what, why) {
  const e = new Error(`${what}: ${why}`);
  e.specInvalid = true;
  throw e;
}

/** Lancia specInvalid se il percorso non e ammesso da sandlock. */
function assertSandlockPath(p, what) {
  const why = sandlockPathProblem(p);
  if (why) failSpec(what, why);
}

function systemReadOnlyPaths() {
  const out = SANDLOCK_SYSTEM_RO.filter((p) => fs.existsSync(p));
  for (const p of SANDLOCK_SYSTEM_RO_EXTRA) {
    let real;
    try { real = fs.realpathSync(p); } catch { continue; }
    if (SANDLOCK_EXTRA_REAL_OK.some((base) => underPath(real, base))) out.push(real);
  }
  return out;
}

function commandReadOnlyDir(command) {
  if (!path.isAbsolute(command) || underPath(command, '/usr')) return [];
  const dir = path.dirname(command);
  assertSandlockPath(dir, 'directory del comando');
  return [dir];
}

function visibleRootPaths(spec) {
  const roots = spec.visibleRoots || [];
  for (const p of roots) assertSandlockPath(p, `visibleRoots ${p}`);
  return roots;
}

/** Percorsi di sola lettura, senza duplicati, nell'ordine: sistema, visibleRoots, dir del comando. */
function sandlockReadOnlyPaths(spec) {
  const ro = [];
  const addRo = (p) => { if (!ro.includes(p)) ro.push(p); };
  systemReadOnlyPaths().forEach(addRo);
  visibleRootPaths(spec).forEach(addRo);
  commandReadOnlyDir(spec.command).forEach(addRo);
  return ro;
}

function validMemoryMb(m) {
  return Number.isInteger(m) && m > 0 && m <= SANDLOCK_MAX_MEMORY_MB;
}

function sandlockLimits(spec) {
  if (spec.memoryMb !== undefined && spec.memoryMb !== null && !validMemoryMb(spec.memoryMb)) {
    failSpec('memoryMb', `deve essere un intero tra 1 e ${SANDLOCK_MAX_MEMORY_MB}`);
  }
  return {
    memMb: spec.memoryMb || SANDLOCK_DEFAULT_MEMORY_MB,
    procs: Number.isInteger(spec.maxProcs) && spec.maxProcs > 0 ? spec.maxProcs : 64,
    secs: Math.max(1, Math.ceil((spec.timeoutMs || 30000) / 1000)),
  };
}

function sandlockNetList(netAllow) {
  const net = validateNetAllow(netAllow);
  if (net.problem) failSpec('netAllow', net.problem);
  return net.list;
}

function buildSandlockArgv(spec, env, prefixArgs) {
  assertSandlockPath(spec.cwd, 'cwd');
  const ro = sandlockReadOnlyPaths(spec);
  assertSandlockPath(env.TEMP, 'TEMP');
  const rw = env.TEMP !== spec.cwd ? [spec.cwd, env.TEMP] : [spec.cwd];
  const { memMb, procs, secs } = sandlockLimits(spec);
  const argv = [...prefixArgs, 'run', '--clean-env'];
  for (const p of ro) argv.push('-r', p);
  for (const p of rw) argv.push('-w', p);
  argv.push('-m', `${memMb}M`, '-P', String(procs), '-t', String(secs));
  for (const e of sandlockNetList(spec.netAllow)) argv.push('--net-allow', e);
  for (const [k, v] of Object.entries(env)) argv.push('--env', `${k}=${v}`);
  argv.push('--', spec.command, ...(spec.args || []).map(String));
  return argv;
}

const sha256Hex = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

function writePrivateCopy(dest, bytes) {
  fs.writeFileSync(dest, bytes, { flag: 'wx', mode: 0o500 });
}

function readCopyBytes(file) {
  try { return fs.readFileSync(file); } catch { return null; }
}

/**
 * Chiude il TOCTOU sul binario sandlock: legge i byte UNA volta, ne verifica lo sha256, li scrive in una
 * cartella privata (mkdtemp 0700 sotto os.tmpdir(), file 0500), ricalcola lo sha della copia e restituisce
 * { path, cleanup } da ESEGUIRE al posto del percorso originale. Alterazione => blocco `binario-alterato`.
 * Residuo: chi e lo stesso utente puo ancora manomettere la cartella privata (fuori dal modello di minaccia).
 * `write` e iniettabile per i test.
 */
function snapshotVerifiedBinary(bin, expectedSha256, { write = writePrivateCopy } = {}) {
  const alt = (detail) => blocked({ category: 'binario-alterato', detail, next: 'rilanciare caronte isolate enable' });
  let bytes;
  try { bytes = fs.readFileSync(bin); } catch (e) { return alt(`sandlock: binario illeggibile (${e.code || e.message})`); }
  if (String(expectedSha256).toLowerCase() !== sha256Hex(bytes)) return alt('sandlock: impronta del binario diversa da quella fissata');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-sandlock-'));
  const cleanup = () => { fs.rmSync(dir, { recursive: true, force: true }); };
  const copy = path.join(dir, 'sandlock');
  try {
    fs.chmodSync(dir, 0o700);
    write(copy, bytes);
    const back = readCopyBytes(copy);
    if (!back || sha256Hex(back) !== sha256Hex(bytes)) { cleanup(); return alt('sandlock: copia privata alterata'); }
  } catch (e) {
    cleanup();
    return alt(`sandlock: copia privata non creata (${e.code || e.message})`);
  }
  return { path: copy, cleanup };
}

const noopSnapshot = (bin) => ({ path: bin, cleanup: () => {} });

const specInvalidBlock = (e) => blocked({ phase: 'spec', category: 'spec-non-valida', detail: e.message, next: 'correggere la specifica' });
const spawnFailedBlock = (detail) => blocked({ phase: 'spawn', category: 'confinamento-fallito', detail, next: 'verificare sandlock e perimetro' });

/** Prepara env e argv: { env, argv, cleanTmp } oppure { res } con il blocco di specifica. */
function prepareSandlockRun(spec, ctx, prefixArgs) {
  let env;
  try {
    env = minimalEnv(spec.envAllow || [], spec.env || {}, { tmpDir: ctx.tmpDir });
  } catch (e) {
    return { res: specInvalidBlock(e) };
  }
  const ownTmp = ctx.tmpDir ? null : env.TEMP;
  const cleanTmp = () => { if (ownTmp) fs.rmSync(ownTmp, { recursive: true, force: true }); };
  try {
    return { env, argv: buildSandlockArgv(spec, env, prefixArgs), cleanTmp };
  } catch (e) {
    cleanTmp();
    return { res: specInvalidBlock(e) };
  }
}

function sandlockHostEnv() {
  const hostEnv = { PATH: process.env.PATH || '' };
  if (process.platform === 'win32') hostEnv.SystemRoot = process.env.SystemRoot || 'C:\\Windows';
  return hostEnv;
}

/** Lancia sandlock: { child } oppure { error } con il messaggio dello spawn sincrono fallito. */
function spawnSandlock(bin, argv, spec) {
  try {
    return {
      child: spawn(bin, argv, {
        cwd: spec.cwd, env: sandlockHostEnv(), shell: false, detached: process.platform !== 'win32', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      }),
    };
  } catch (e) {
    return { error: e.message };
  }
}

/** Raccoglie stdout/stderr fino a OUTPUT_LIMIT, poi segna overflow e uccide l'albero. */
function collectSandlockOutput(child, rec) {
  const buf = { out: Buffer.alloc(0), err: Buffer.alloc(0), size: 0 };
  const collect = (which) => (chunk) => {
    buf.size += chunk.length;
    if (buf.size > OUTPUT_LIMIT) {
      if (!rec.overflow) { rec.overflow = true; killTree(child); }
      return;
    }
    buf[which] = Buffer.concat([buf[which], chunk]);
  };
  child.stdout.on('data', collect('out'));
  child.stderr.on('data', collect('err'));
  return buf;
}

/** Esito finale alla chiusura del processo, secondo la priorita annullato/timeout/overflow/confinamento/exit. */
function classifySandlockClose(code, signal, rec, buf, p) {
  const stderrText = buf.err.toString('utf8');
  const base = { childExit: code, signal, stdout: buf.out.toString('utf8'), stderr: stderrText, pid: rec.child.pid };
  if (rec.cancelled) return { status: 'ANNULLATO', exitCode: EXIT.CANCELLED, ...base };
  if (rec.timedOut) return { status: 'TIMEOUT', exitCode: EXIT.TIMEOUT, ...base };
  if (rec.overflow) return { status: 'OUTPUT_LIMIT', exitCode: EXIT.OUTPUT_LIMIT, ...base };
  if (buf.out.length === 0 && SANDLOCK_FAIL_RE.test(stderrText)) {
    return blocked({ phase: 'spawn', category: 'confinamento-fallito', detail: stderrText.trim().split('\n')[0].slice(0, 300), next: 'usare un kernel Linux con Landlock ABI >= 6 (>= 6.12)' });
  }
  const att = { attested: true, simulated: false, backend: 'sandlock', sandlockVersion: p.version || null };
  return code === 0
    ? { status: 'OK', exitCode: EXIT.OK, ...base, ...att }
    : { status: 'FALLITO', exitCode: EXIT.FAILED, ...base, ...att };
}

/** Avvia l'esecuzione e risolve una sola volta con l'esito (resolve e la promessa di run). */
function startSandlockRun(ctxRun, resolve) {
  const { active, key, spec, ctx, bin, prefixArgs, p } = ctxRun;
  const prep = prepareSandlockRun(spec, ctx, prefixArgs);
  if (prep.res) { resolve(prep.res); return; }
  const { argv, cleanTmp } = prep;
  // TOCTOU chiuso per chi non e lo stesso utente: `bin` e qui la copia privata verificata (snapshotVerifiedBinary).
  // L'utente proprietario puo ancora manomettere la cartella privata (fuori dal modello di minaccia: stesso utente).
  const sp = spawnSandlock(bin, argv, spec);
  if (sp.error !== undefined) { cleanTmp(); resolve(spawnFailedBlock(sp.error)); return; }
  const child = sp.child;
  const rec = { child, cancelled: false, timedOut: false, overflow: false };
  active.set(key, rec);
  const buf = collectSandlockOutput(child, rec);
  // Timer host oltre a -t di sandlock: rete di sicurezza.
  const timer = setTimeout(() => { rec.timedOut = true; killTree(child); }, (spec.timeoutMs || 30000) + 500);
  let done = false;
  const finish = (res) => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    active.delete(key);
    cleanTmp();
    resolve(res);
  };
  child.on('error', (e) => finish(spawnFailedBlock(e.code || e.message)));
  child.on('close', (code, signal) => finish(classifySandlockClose(code, signal, rec, buf, p)));
}

function takeSnapshot({ bin, expectedSha256 }) {
  const hasPin = expectedSha256 !== undefined && expectedSha256 !== null;
  return hasPin ? snapshotVerifiedBinary(bin, expectedSha256) : noopSnapshot(bin);
}

/** Probe sulla copia verificata, poi afterVerify (solo test); la copia resta a carico del chiamante, salvo eccezione. */
function probeSnap(cfg, snap) {
  try {
    const p = probeSandlock(snap.path, cfg.prefixArgs, cfg.hostPlatform);
    if (p.ok && cfg.afterVerify) cfg.afterVerify();
    return p;
  } catch (e) { snap.cleanup(); throw e; }
}

function probeWithSnapshot(cfg) {
  const snap = takeSnapshot(cfg);
  if (snap.status) return snap;
  try { return probeSandlock(snap.path, cfg.prefixArgs, cfg.hostPlatform); } finally { snap.cleanup(); }
}

// Esegue sempre la copia verificata (snap.path), mai `bin`; la copia e rimossa in ogni esito.
function runWithSnapshot(cfg, active, spec, ctx) {
  const snap = takeSnapshot(cfg);
  if (snap.status) return Promise.resolve({ ...snap, phase: 'probe' });
  const p = probeSnap(cfg, snap);
  if (!p.ok) { snap.cleanup(); return Promise.resolve({ ...p, phase: 'probe' }); }
  const key = `${spec.runId}/${spec.attemptId}`;
  const run = { active, key, spec, ctx, bin: snap.path, prefixArgs: cfg.prefixArgs, p };
  return new Promise((resolve) => startSandlockRun(run, (r) => { snap.cleanup(); resolve(r); }));
}

function createSandlockAdapter({ bin = 'sandlock', prefixArgs = [], hostPlatform = process.platform, expectedSha256, afterVerify } = {}) {
  const active = new Map();
  const cfg = { bin, prefixArgs, hostPlatform, expectedSha256, afterVerify };
  return {
    name: 'sandlock',
    probe: () => probeWithSnapshot(cfg),
    run: (spec, ctx = {}) => runWithSnapshot(cfg, active, spec, ctx),
    cancel(runId, attemptId) {
      const rec = active.get(`${runId}/${attemptId}`);
      if (!rec) return false;
      rec.cancelled = true;
      killTree(rec.child);
      return true;
    },
  };
}

function netRequested(spec) {
  return !!spec && spec.netAllow !== undefined && spec.netAllow !== null
    && !(Array.isArray(spec.netAllow) && spec.netAllow.length === 0);
}

function createMxcAdapter({ bin = 'wxc-exec.exe' } = {}) {
  return {
    name: 'mxc',
    probe: () => probeBinary(bin, ['--probe'], 'win32', 'mxc'),
    run: async (spec) => (netRequested(spec)
      ? blocked({ phase: 'spec', category: 'rete-non-supportata', detail: 'netAllow non supportato dal backend mxc', next: 'usare sandlock' })
      : notAttested('mxc')),
    cancel: () => false,
  };
}

// Guard che simula il confinamento del filesystem nel backend fake (solo test).
const FAKE_GUARD = `'use strict';
const fs = require('node:fs'); const path = require('node:path');
const fold = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
const roots = (process.env.CARONTE_FAKE_ROOTS || '').split(path.delimiter).filter(Boolean).map((r) => fold(path.resolve(r)));
function check(p) {
  if (typeof p !== 'string' && !(p instanceof URL)) return;
  const abs = fold(path.resolve(p instanceof URL ? p.pathname : p));
  if (!roots.some((r) => abs === r || abs.startsWith(r + path.sep))) {
    const e = new Error('EACCES: fuori dal perimetro simulato: ' + String(p)); e.code = 'EACCES'; throw e;
  }
}
for (const name of ['readFileSync', 'openSync', 'statSync', 'lstatSync', 'existsSync', 'readdirSync', 'accessSync']) {
  const orig = fs[name];
  fs[name] = function guarded(p, ...rest) {
    if (name === 'existsSync') { try { check(p); } catch { return false; } return orig.call(fs, p, ...rest); }
    check(p); return orig.call(fs, p, ...rest);
  };
}
`;

/** Scrive il guard e imposta le variabili che lo caricano nel processo figlio (solo test). */
function installFakeGuard(env, roots) {
  const guardFile = path.join(env.TEMP, 'fake-guard.cjs');
  fs.writeFileSync(guardFile, FAKE_GUARD);
  env.CARONTE_FAKE_ROOTS = [...roots, guardFile].join(path.delimiter);
  env.NODE_OPTIONS = `--require=${guardFile.replace(/\\/g, '/')}`;
}

function spawnFakeChild(spec, env) {
  try {
    return { child: spawn(spec.command, spec.args || [], {
      cwd: spec.cwd, env, detached: process.platform !== 'win32', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    }) };
  } catch (err) {
    return { error: err.message };
  }
}

const fakeSpawnBlock = (detail) => blocked({ phase: 'spawn', category: 'spawn-fallito', detail, next: 'verificare comando e perimetro' });

function classifyFakeClose(code, signal, rec, buf) {
  const base = { childExit: code, signal, stdout: buf.out.toString('utf8'), stderr: buf.err.toString('utf8'), pid: rec.child.pid };
  if (rec.cancelled) return { status: 'ANNULLATO', exitCode: EXIT.CANCELLED, ...base };
  if (rec.timedOut) return { status: 'TIMEOUT', exitCode: EXIT.TIMEOUT, ...base };
  if (rec.overflow) return { status: 'OUTPUT_LIMIT', exitCode: EXIT.OUTPUT_LIMIT, ...base };
  return code === 0
    ? { status: 'OK', exitCode: EXIT.OK, ...base, attested: false, simulated: true }
    : { status: 'FALLITO', exitCode: EXIT.FAILED, ...base, attested: false, simulated: true };
}

/** Risolutore a una sola esecuzione: ferma il timer, toglie il run dagli attivi, pulisce il tmp e risolve. */
function makeFinisher({ active, key, timer, cleanTmp, resolve }) {
  let done = false;
  return (res) => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    active.delete(key);
    cleanTmp();
    resolve(res);
  };
}

/** Env del run simulato e funzione di pulizia della cartella privata (appartiene al run). */
function prepareFakeEnv(spec, ctx, simulateFs) {
  const roots = [spec.cwd, ...(spec.visibleRoots || []), path.dirname(process.execPath)];
  const env = minimalEnv(spec.envAllow || [], spec.env || {}, { tmpDir: ctx.tmpDir });
  roots.push(env.TEMP);
  const ownTmp = ctx.tmpDir ? null : env.TEMP;
  const cleanTmp = () => { if (ownTmp) fs.rmSync(ownTmp, { recursive: true, force: true }); };
  if (simulateFs) installFakeGuard(env, roots);
  return { env, cleanTmp };
}

function startFakeRun({ active, key, spec, ctx, simulateFs }, resolve) {
  const { env, cleanTmp } = prepareFakeEnv(spec, ctx, simulateFs);
  const sp = spawnFakeChild(spec, env);
  if (sp.error !== undefined) { cleanTmp(); resolve(fakeSpawnBlock(sp.error)); return; }
  const child = sp.child;
  const rec = { child, cancelled: false, timedOut: false, overflow: false };
  active.set(key, rec);
  const buf = collectSandlockOutput(child, rec);
  const timer = setTimeout(() => { rec.timedOut = true; killTree(child); }, spec.timeoutMs || 30000);
  const finish = makeFinisher({ active, key, timer, cleanTmp, resolve });
  child.on('error', (e) => finish(fakeSpawnBlock(e.code || e.message)));
  child.on('close', (code, signal) => finish(classifyFakeClose(code, signal, rec, buf)));
}

/** Backend simulato: solo per test. Esegue processi con env minimo, timeout, limite output e stop albero. */
function createFakeBackend({ available = true, probeOk = true, simulateFs = true } = {}) {
  const active = new Map();
  return {
    name: 'fake',
    available,
    probe() {
      if (!available) return blocked({ category: 'backend-mancante', detail: 'fake non disponibile', next: 'configurare un backend' });
      if (!probeOk) return blocked({ category: 'probe-fallito', detail: 'fake probe negativo', next: 'verificare postura' });
      return { ok: true, backend: 'fake', version: 'fake-1', tier: 'simulato', runAttested: false };
    },
    run(spec, ctx = {}) {
      const key = `${spec.runId}/${spec.attemptId}`;
      if (netRequested(spec)) {
        return Promise.resolve(blocked({ phase: 'spec', category: 'rete-non-supportata', detail: 'netAllow non supportato dal backend fake', next: 'usare sandlock' }));
      }
      return new Promise((resolve) => startFakeRun({ active, key, spec, ctx, simulateFs }, resolve));
    },
    cancel(runId, attemptId) {
      const rec = active.get(`${runId}/${attemptId}`);
      if (!rec) return false;
      rec.cancelled = true;
      killTree(rec.child);
      return true;
    },
  };
}

// ---------------------------------------------------------------- launcher

const activeRuns = new Map(); // "run/attempt" -> backend

function probe(policy, backend) {
  if (!backend || typeof backend.probe !== 'function') {
    return blocked({ category: 'backend-mancante', detail: 'nessun backend configurato', next: 'configurare sandlock (Linux) o mxc (Windows)' });
  }
  try {
    const res = backend.probe(policy);
    if (res && res.ok) return res;
    return res && res.status === 'BLOCCATO' ? res : blocked({ category: 'probe-fallito', detail: 'probe negativo', next: 'verificare backend' });
  } catch (e) {
    return blocked({ category: 'probe-fallito', detail: e.message, next: 'verificare backend' });
  }
}

function specIsComplete(spec) {
  return Boolean(spec && spec.runId && spec.attemptId && spec.command);
}

/** Esito di blocco prima dello spawn (spec incompleta, probe negativo, tentativo duplicato) oppure null. */
function preRunBlock(spec, backend, policy, role) {
  if (!specIsComplete(spec)) {
    return blocked({ role, phase: 'spec', category: 'spec-non-valida', detail: 'servono runId, attemptId, command', next: 'correggere la specifica' });
  }
  const p = probe(policy, backend);
  if (!p.ok) return { ...p, role, phase: p.phase || 'probe' }; // nessuno spawn
  const key = `${spec.runId}/${spec.attemptId}`;
  if (activeRuns.has(key)) {
    return blocked({ role, phase: 'run', category: 'tentativo-duplicato', detail: key, next: 'usare un nuovo attemptId' });
  }
  return null;
}

async function run(spec, backend, policy = {}) {
  const role = (spec && spec.role) || 'worker';
  const early = preRunBlock(spec, backend, policy, role);
  if (early) return early;
  const key = `${spec.runId}/${spec.attemptId}`;
  activeRuns.set(key, backend);
  try {
    const res = await backend.run(spec, { policy });
    return { role, runId: spec.runId, attemptId: spec.attemptId, ...res };
  } catch (e) {
    return blocked({ role, phase: 'spawn', category: 'spawn-fallito', detail: e.message, next: 'verificare backend' });
  } finally {
    activeRuns.delete(key);
  }
}

function cancel(runId, attemptId) {
  const backend = activeRuns.get(`${runId}/${attemptId}`);
  if (!backend || typeof backend.cancel !== 'function') return { cancelled: false };
  return { cancelled: Boolean(backend.cancel(runId, attemptId)) };
}

module.exports = {
  SCHEMA_VERSION,
  OUTPUT_LIMIT,
  EXIT,
  validateRelPath,
  isSecretPath,
  inAllow,
  cleanGitEnv,
  exportCommit,
  digestTree,
  verifyScope,
  buildManifest,
  canonicalJson,
  minimalEnv,
  newAttemptId,
  statePaths,
  writeState,
  killTree,
  probe,
  run,
  cancel,
  validateNetAllow,
  createSandlockAdapter,
  snapshotVerifiedBinary,
  hostTool,
  createMxcAdapter,
  createFakeBackend,
  blocked,
};
