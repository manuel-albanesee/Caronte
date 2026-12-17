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
function validateRelPath(p) {
  if (typeof p !== 'string' || p === '') return 'vuoto';
  if (p.startsWith('/') || p.startsWith('\\') || /^[A-Za-z]:/.test(p)) return 'assoluto-o-drive';
  if (p.includes('\\')) return 'backslash';
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f<>:"|?*]/.test(p)) return 'carattere-non-ammesso';
  for (const part of p.split('/')) {
    if (/~\d/.test(part)) return 'nome-8.3';
    if (part === '' || part === '.') return 'componente-vuoto';
    if (part === '..') return 'parent-traversal';
    if (part.toLowerCase() === '.git') return 'git-dir';
    if (/[. ]$/.test(part)) return 'punto-o-spazio-finale';
    if (WIN_RESERVED.has(part.split('.')[0].toUpperCase())) return 'nome-riservato-windows';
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
function hostTool(name, { env = process.env, repoRoot = null } = {}) {
  if (typeof name !== 'string' || name === '' || /[\\/\0]/.test(name)) return null;
  const win = process.platform === 'win32';
  const inside = (child, parent) => {
    const f = (p) => (win ? path.resolve(p).toLowerCase() : path.resolve(p));
    const c = f(child); const p = f(parent);
    return c === p || c.startsWith(p.endsWith(path.sep) ? p : p + path.sep);
  };
  const realOrSelf = (p) => { try { return fs.realpathSync.native(p); } catch { return path.resolve(p); } };
  const root = repoRoot ? realOrSelf(repoRoot) : null;
  if (win && name.toLowerCase() === 'taskkill') {
    // SystemRoot dell'ambiente ignorato (controllabile): unita di node.exe + \Windows.
    const sr = path.join(path.parse(process.execPath).root || 'C:\\', 'Windows');
    const cand = path.join(sr, 'System32', 'taskkill.exe');
    try { return fs.statSync(cand).isFile() ? fs.realpathSync.native(cand) : null; } catch { return null; }
  }
  const pathVar = env.PATH !== undefined ? env.PATH : env.Path;
  if (typeof pathVar !== 'string') return null;
  const exts = win ? ['.exe', '.com'] : [''];
  for (const dir of pathVar.split(path.delimiter)) {
    if (!dir || !path.isAbsolute(dir)) continue;
    const realDir = realOrSelf(dir);
    if (root && (inside(realDir, root) || inside(dir, root))) continue;
    for (const ext of exts) {
      const cand = path.join(realDir, name + ext);
      try {
        if (!fs.statSync(cand).isFile()) continue;
        const real = fs.realpathSync.native(cand);
        if (root && inside(real, root)) continue;
        return real;
      } catch { /* prossimo */ }
    }
  }
  return null;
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
function exportCommit(repoRoot, rev = 'HEAD', destDir, { allow } = {}) {
  const commit = git(repoRoot, ['rev-parse', '--verify', `${rev}^{commit}`]).toString().trim();
  const tree = git(repoRoot, ['rev-parse', '--verify', `${commit}^{tree}`]).toString().trim();
  const raw = git(repoRoot, ['ls-tree', '-r', '-z', commit]).toString('utf8');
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

  const seen = new Map(); // chiave foldata -> percorso originale
  const dirs = new Map();
  for (const e of entries) {
    if (e.mode === '120000') throw new Error(`symlink rifiutato: ${e.path}`);
    if (e.mode === '160000' || e.type === 'commit') throw new Error(`submodule rifiutato: ${e.path}`);
    if (e.mode !== '100644' && e.mode !== '100755') throw new Error(`modo non ammesso ${e.mode}: ${e.path}`);
    const why = validateRelPath(e.path);
    if (why) throw new Error(`percorso rifiutato (${why}): ${e.path}`);
    const k = foldKey(e.path);
    if (seen.has(k) && seen.get(k) !== e.path) throw new Error(`collisione case-insensitive: ${e.path} / ${seen.get(k)}`);
    seen.set(k, e.path);
    const parts = e.path.split('/');
    for (let i = 1; i < parts.length; i += 1) {
      const dir = parts.slice(0, i).join('/');
      const dk = foldKey(dir);
      if (dirs.has(dk) && dirs.get(dk) !== dir) throw new Error(`collisione case-insensitive: ${dir} / ${dirs.get(dk)}`);
      dirs.set(dk, dir);
    }
  }
  for (const e of entries) {
    const dk = foldKey(e.path);
    if (dirs.has(dk)) throw new Error(`collisione file/directory: ${e.path}`);
  }

  const root = path.resolve(destDir);
  fs.mkdirSync(root, { recursive: true });
  if (fs.readdirSync(root).length !== 0) throw new Error(`destinazione non vuota: ${root}`);
  const files = [];
  for (const e of entries) {
    const target = path.join(root, ...e.path.split('/'));
    if (path.relative(root, target).startsWith('..')) throw new Error(`fuori destinazione: ${e.path}`);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, git(repoRoot, ['cat-file', 'blob', e.sha]));
    if (e.mode === '100755') fs.chmodSync(target, 0o755);
    files.push({ path: e.path, mode: e.mode, sha: e.sha });
  }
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
function verifyScope(baseDir, candidateDir, allowedWrite = []) {
  const base = treeEntries(baseDir);
  const cand = treeEntries(candidateDir);
  const added = [];
  const modified = [];
  const deleted = [];
  for (const [p, v] of cand) {
    if (!base.has(p)) added.push(p);
    else if (base.get(p).sha !== v.sha || base.get(p).type !== v.type) modified.push(p);
  }
  for (const p of base.keys()) if (!cand.has(p)) deleted.push(p);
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

function minimalEnv(allow = [], extra = {}, { parentEnv = process.env, tmpDir } = {}) {
  for (const k of Object.keys(extra || {})) {
    if (FORBIDDEN_ENV.test(k)) throw new Error(`minimalEnv: variabile vietata in extra: ${k}`);
  }
  const env = {};
  for (const k of allow) if (!FORBIDDEN_ENV.test(k) && parentEnv[k] !== undefined) env[k] = parentEnv[k];
  if (process.platform === 'win32') {
    env.SystemRoot = parentEnv.SystemRoot || parentEnv.SYSTEMROOT || 'C:\\Windows';
  }
  env.PATH = safeSystemPath();
  const priv = tmpDir || fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-iso-tmp-'));
  fs.mkdirSync(priv, { recursive: true });
  env.TEMP = priv;
  env.TMP = priv;
  if (process.platform !== 'win32') env.TMPDIR = priv;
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
function sandlockPathProblem(p, { mustExist = true } = {}) {
  if (typeof p !== 'string' || p === '') return 'vuoto';
  if (p.startsWith('-')) return 'inizia-per-trattino';
  if (p.includes('\0')) return 'nul';
  if (!path.isAbsolute(p)) return 'relativo';
  if (p.split(/[\\/]/).some((c) => c.toLowerCase() === '.git')) return 'git-dir';
  if (underPath(p, '/etc')) return 'etc';
  const home = os.homedir();
  if (home && (path.resolve(p) === path.resolve(home) || underPath(p, path.join(home, '.claude')))) return 'home';
  if (mustExist) {
    let st;
    try { st = fs.statSync(p); } catch { return 'inesistente'; }
    if (!st.isDirectory()) return 'non-directory';
  }
  return null;
}

const NET_ALLOW_MAX = 8;
const DNS_HOST_RE = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/i;
const IPV4_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

/** Valida spec.netAllow (assente/vuoto => null). Ritorna { list } oppure { problem }. */
function validateNetAllow(netAllow) {
  if (netAllow === undefined || netAllow === null) return { list: [] };
  if (!Array.isArray(netAllow)) return { problem: 'deve essere un array' };
  if (netAllow.length > NET_ALLOW_MAX) return { problem: `massimo ${NET_ALLOW_MAX} voci` };
  const seen = new Set();
  for (const e of netAllow) {
    if (typeof e !== 'string' || e === '') return { problem: 'voce non stringa o vuota' };
    if (e.startsWith('-')) return { problem: `voce ${e}: inizia per trattino` };
    const m = /^([A-Za-z0-9.-]+):([0-9]{1,5})$/.exec(e);
    if (!m) return { problem: `voce ${e}: formato atteso host:porta` };
    const [, host, portStr] = m;
    const port = Number(portStr);
    if (!(port >= 1 && port <= 65535)) return { problem: `voce ${e}: porta fuori 1..65535` };
    const ip = IPV4_RE.exec(host);
    if (ip) {
      if (ip.slice(1).some((o) => Number(o) > 255)) return { problem: `voce ${e}: IPv4 non valido` };
      if (host === '0.0.0.0') return { problem: `voce ${e}: 0.0.0.0 vietato` };
    } else if (!DNS_HOST_RE.test(host) || /^[0-9.]+$/.test(host)) {
      return { problem: `voce ${e}: host non valido` };
    }
    const key = `${host.toLowerCase()}:${port}`;
    if (seen.has(key)) return { problem: `voce ${e}: duplicata` };
    seen.add(key);
  }
  return { list: [...netAllow] };
}

/** Costruisce l'argv di sandlock (solo array, mai shell). Lancia Error se la specifica non e valida. */
function buildSandlockArgv(spec, env, prefixArgs) {
  const bad = (what, why) => { const e = new Error(`${what}: ${why}`); e.specInvalid = true; throw e; };
  let why = sandlockPathProblem(spec.cwd);
  if (why) bad('cwd', why);
  const ro = [];
  const addRo = (p) => { if (!ro.includes(p)) ro.push(p); };
  for (const p of SANDLOCK_SYSTEM_RO) if (fs.existsSync(p)) addRo(p);
  for (const p of SANDLOCK_SYSTEM_RO_EXTRA) {
    let real;
    try { real = fs.realpathSync(p); } catch { continue; }
    if (SANDLOCK_EXTRA_REAL_OK.some((base) => underPath(real, base))) addRo(real);
  }
  for (const p of spec.visibleRoots || []) {
    why = sandlockPathProblem(p);
    if (why) bad(`visibleRoots ${p}`, why);
    addRo(p);
  }
  if (path.isAbsolute(spec.command) && !underPath(spec.command, '/usr')) {
    const dir = path.dirname(spec.command);
    why = sandlockPathProblem(dir);
    if (why) bad('directory del comando', why);
    addRo(dir);
  }
  why = sandlockPathProblem(env.TEMP);
  if (why) bad('TEMP', why);
  const rw = [spec.cwd];
  if (env.TEMP !== spec.cwd) rw.push(env.TEMP);
  if (spec.memoryMb !== undefined && spec.memoryMb !== null
    && !(Number.isInteger(spec.memoryMb) && spec.memoryMb > 0 && spec.memoryMb <= SANDLOCK_MAX_MEMORY_MB)) {
    bad('memoryMb', `deve essere un intero tra 1 e ${SANDLOCK_MAX_MEMORY_MB}`);
  }
  const memMb = spec.memoryMb || SANDLOCK_DEFAULT_MEMORY_MB;
  const procs = Number.isInteger(spec.maxProcs) && spec.maxProcs > 0 ? spec.maxProcs : 64;
  const secs = Math.max(1, Math.ceil((spec.timeoutMs || 30000) / 1000));
  const argv = [...prefixArgs, 'run', '--clean-env'];
  for (const p of ro) argv.push('-r', p);
  for (const p of rw) argv.push('-w', p);
  argv.push('-m', `${memMb}M`, '-P', String(procs), '-t', String(secs));
  const net = validateNetAllow(spec.netAllow);
  if (net.problem) bad('netAllow', net.problem);
  for (const e of net.list) argv.push('--net-allow', e);
  for (const [k, v] of Object.entries(env)) argv.push('--env', `${k}=${v}`);
  argv.push('--', spec.command, ...(spec.args || []).map(String));
  return argv;
}

/** Se expectedSha256 e dato, ricalcola lo sha256 del file bin: null se coincide, altrimenti un blocco `binario-alterato`. */
function checkPinnedBinary(bin, expectedSha256) {
  if (expectedSha256 === undefined || expectedSha256 === null) return null;
  const alt = (detail) => blocked({ category: 'binario-alterato', detail, next: 'rilanciare caronte isolate enable' });
  let actual;
  try { actual = crypto.createHash('sha256').update(fs.readFileSync(bin)).digest('hex'); } catch (e) { return alt(`sandlock: binario illeggibile (${e.code || e.message})`); }
  if (String(expectedSha256).toLowerCase() !== actual) return alt('sandlock: impronta del binario diversa da quella fissata');
  return null;
}

function createSandlockAdapter({ bin = 'sandlock', prefixArgs = [], hostPlatform = process.platform, expectedSha256 } = {}) {
  const active = new Map();
  const probeChecked = () => checkPinnedBinary(bin, expectedSha256) || probeSandlock(bin, prefixArgs, hostPlatform);
  return {
    name: 'sandlock',
    probe: () => probeChecked(),
    run(spec, ctx = {}) {
      const p = probeChecked();
      if (!p.ok) return Promise.resolve({ ...p, phase: 'probe' });
      const key = `${spec.runId}/${spec.attemptId}`;
      return new Promise((resolve) => {
        const timeoutMs = spec.timeoutMs || 30000;
        let env;
        try {
          env = minimalEnv(spec.envAllow || [], spec.env || {}, { tmpDir: ctx.tmpDir });
        } catch (e) {
          resolve(blocked({ phase: 'spec', category: 'spec-non-valida', detail: e.message, next: 'correggere la specifica' }));
          return;
        }
        const ownTmp = ctx.tmpDir ? null : env.TEMP;
        const cleanTmp = () => { if (ownTmp) fs.rmSync(ownTmp, { recursive: true, force: true }); };
        let argv;
        try {
          argv = buildSandlockArgv(spec, env, prefixArgs);
        } catch (e) {
          cleanTmp();
          resolve(blocked({ phase: 'spec', category: 'spec-non-valida', detail: e.message, next: 'correggere la specifica' }));
          return;
        }
        const hostEnv = { PATH: process.env.PATH || '' };
        if (process.platform === 'win32') hostEnv.SystemRoot = process.env.SystemRoot || 'C:\\Windows';
        // TOCTOU residuo dichiarato: lo sha e ricalcolato subito prima dello spawn, ma tra il ricalcolo e l'exec
        // un processo con diritti di scrittura sul binario potrebbe ancora sostituirlo. Nessuna ulteriore misura.
        const pre = checkPinnedBinary(bin, expectedSha256);
        if (pre) { cleanTmp(); resolve({ ...pre, phase: 'probe' }); return; }
        let child;
        try {
          child = spawn(bin, argv, {
            cwd: spec.cwd, env: hostEnv, shell: false, detached: process.platform !== 'win32', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
          });
        } catch (e) {
          cleanTmp();
          resolve(blocked({ phase: 'spawn', category: 'confinamento-fallito', detail: e.message, next: 'verificare sandlock e perimetro' }));
          return;
        }
        const rec = { child, cancelled: false, timedOut: false, overflow: false };
        active.set(key, rec);
        let out = Buffer.alloc(0);
        let err = Buffer.alloc(0);
        let size = 0;
        const collect = (which) => (chunk) => {
          size += chunk.length;
          if (size > OUTPUT_LIMIT) {
            if (!rec.overflow) { rec.overflow = true; killTree(child); }
            return;
          }
          if (which === 'out') out = Buffer.concat([out, chunk]); else err = Buffer.concat([err, chunk]);
        };
        child.stdout.on('data', collect('out'));
        child.stderr.on('data', collect('err'));
        // Timer host oltre a -t di sandlock: rete di sicurezza.
        const timer = setTimeout(() => { rec.timedOut = true; killTree(child); }, timeoutMs + 500);
        let done = false;
        const finish = (res) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          active.delete(key);
          cleanTmp();
          resolve(res);
        };
        child.on('error', (e) => finish(blocked({ phase: 'spawn', category: 'confinamento-fallito', detail: e.code || e.message, next: 'verificare sandlock e perimetro' })));
        child.on('close', (code, signal) => {
          const stderrText = err.toString('utf8');
          const base = { childExit: code, signal, stdout: out.toString('utf8'), stderr: stderrText, pid: child.pid };
          if (rec.cancelled) finish({ status: 'ANNULLATO', exitCode: EXIT.CANCELLED, ...base });
          else if (rec.timedOut) finish({ status: 'TIMEOUT', exitCode: EXIT.TIMEOUT, ...base });
          else if (rec.overflow) finish({ status: 'OUTPUT_LIMIT', exitCode: EXIT.OUTPUT_LIMIT, ...base });
          else if (out.length === 0 && SANDLOCK_FAIL_RE.test(stderrText)) {
            finish(blocked({ phase: 'spawn', category: 'confinamento-fallito', detail: stderrText.trim().split('\n')[0].slice(0, 300), next: 'usare un kernel Linux con Landlock ABI >= 6 (>= 6.12)' }));
          } else {
            const att = { attested: true, simulated: false, backend: 'sandlock', sandlockVersion: p.version || null };
            if (code === 0) finish({ status: 'OK', exitCode: EXIT.OK, ...base, ...att });
            else finish({ status: 'FALLITO', exitCode: EXIT.FAILED, ...base, ...att });
          }
        });
      });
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
      return new Promise((resolve) => {
        const timeoutMs = spec.timeoutMs || 30000;
        const roots = [spec.cwd, ...(spec.visibleRoots || []), path.dirname(process.execPath)];
        const env = minimalEnv(spec.envAllow || [], spec.env || {}, { tmpDir: ctx.tmpDir });
        roots.push(env.TEMP);
        // Cartella privata creata da minimalEnv: appartiene al run e va rimossa a fine run.
        const ownTmp = ctx.tmpDir ? null : env.TEMP;
        const cleanTmp = () => { if (ownTmp) fs.rmSync(ownTmp, { recursive: true, force: true }); };
        let guardFile = null;
        if (simulateFs) {
          guardFile = path.join(env.TEMP, 'fake-guard.cjs');
          fs.writeFileSync(guardFile, FAKE_GUARD);
          env.CARONTE_FAKE_ROOTS = [...roots, guardFile].join(path.delimiter);
          env.NODE_OPTIONS = `--require=${guardFile.replace(/\\/g, '/')}`;
        }
        let child;
        try {
          child = spawn(spec.command, spec.args || [], {
            cwd: spec.cwd, env, detached: process.platform !== 'win32', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
          });
        } catch (err) {
          cleanTmp();
          resolve(blocked({ phase: 'spawn', category: 'spawn-fallito', detail: err.message, next: 'verificare comando e perimetro' }));
          return;
        }
        const rec = { child, cancelled: false, timedOut: false, overflow: false };
        active.set(key, rec);
        let out = Buffer.alloc(0);
        let err = Buffer.alloc(0);
        let size = 0;
        const collect = (which) => (chunk) => {
          size += chunk.length;
          if (size > OUTPUT_LIMIT) {
            if (!rec.overflow) { rec.overflow = true; killTree(child); }
            return;
          }
          if (which === 'out') out = Buffer.concat([out, chunk]); else err = Buffer.concat([err, chunk]);
        };
        child.stdout.on('data', collect('out'));
        child.stderr.on('data', collect('err'));
        const timer = setTimeout(() => { rec.timedOut = true; killTree(child); }, timeoutMs);
        let done = false;
        const finish = (res) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          active.delete(key);
          cleanTmp();
          resolve(res);
        };
        child.on('error', (e) => finish(blocked({ phase: 'spawn', category: 'spawn-fallito', detail: e.code || e.message, next: 'verificare comando e perimetro' })));
        child.on('close', (code, signal) => {
          const base = { childExit: code, signal, stdout: out.toString('utf8'), stderr: err.toString('utf8'), pid: child.pid };
          if (rec.cancelled) finish({ status: 'ANNULLATO', exitCode: EXIT.CANCELLED, ...base });
          else if (rec.timedOut) finish({ status: 'TIMEOUT', exitCode: EXIT.TIMEOUT, ...base });
          else if (rec.overflow) finish({ status: 'OUTPUT_LIMIT', exitCode: EXIT.OUTPUT_LIMIT, ...base });
          else if (code === 0) finish({ status: 'OK', exitCode: EXIT.OK, ...base, attested: false, simulated: true });
          else finish({ status: 'FALLITO', exitCode: EXIT.FAILED, ...base, attested: false, simulated: true });
        });
      });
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

async function run(spec, backend, policy = {}) {
  const role = (spec && spec.role) || 'worker';
  if (!spec || !spec.runId || !spec.attemptId || !spec.command) {
    return blocked({ role, phase: 'spec', category: 'spec-non-valida', detail: 'servono runId, attemptId, command', next: 'correggere la specifica' });
  }
  const p = probe(policy, backend);
  if (!p.ok) return { ...p, role, phase: p.phase || 'probe' }; // nessuno spawn
  const key = `${spec.runId}/${spec.attemptId}`;
  if (activeRuns.has(key)) {
    return blocked({ role, phase: 'run', category: 'tentativo-duplicato', detail: key, next: 'usare un nuovo attemptId' });
  }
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
  hostTool,
  createMxcAdapter,
  createFakeBackend,
  blocked,
};
