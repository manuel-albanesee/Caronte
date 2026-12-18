'use strict';
// P5: consegna isolata. Candidato congelato, patch derivata dall'host, ricevute, report del revisore,
// apply autorizzato con lock e journal, runner confinato sincrono iniettabile.
// Opt-in: nessun modulo esistente lo carica. Solo moduli node:, CommonJS.

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const iso = require('./isolation.cjs');

const DEFAULT_LIMITS = Object.freeze({ maxFiles: 200, maxFileBytes: 5 * 1024 * 1024, maxTotalBytes: 20 * 1024 * 1024 });
const OUTCOMES = Object.freeze(['APPROVATO', 'DA_CORREGGERE', 'NON_VERIFICATO']);
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const HEX64 = /^[0-9a-f]{64}$/;

function sha256(data) { return crypto.createHash('sha256').update(data).digest('hex'); }

// ---------------------------------------------------------------- git (host, deterministico)

let emptyConfig = null;
function emptyGitConfig() {
  if (!emptyConfig || !fs.existsSync(emptyConfig)) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-gitcfg-'));
    emptyConfig = path.join(dir, 'empty.gitconfig');
    fs.writeFileSync(emptyConfig, '');
    process.once('exit', () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* best effort */ } });
  }
  return emptyConfig;
}

const NULL_PATH = process.platform === 'win32' ? 'NUL' : '/dev/null';

/** Ambiente git dell'host: nessuna variabile GIT_* ereditata (GIT_DIR, GIT_WORK_TREE, GIT_EXEC_PATH, ...). */
function cleanGitEnv() {
  return iso.cleanGitEnv(process.env);
}

function gitRaw(cwd, args, { input, env } = {}) {
  const gitBin = iso.hostTool('git', { repoRoot: cwd });
  if (!gitBin) return { status: -1, stdout: Buffer.alloc(0), stderr: 'git non trovato nel PATH assoluto dell\'host', error: new Error('git non trovato') };
  const r = spawnSync(gitBin, ['-c', 'core.autocrlf=false', '-c', 'core.safecrlf=false', '-c', 'core.quotepath=false',
    '-c', 'core.fsmonitor=false', '-c', `core.attributesFile=${NULL_PATH}`, '-c', `core.hooksPath=${NULL_PATH}`, ...args], {
    cwd,
    input,
    maxBuffer: 512 * 1024 * 1024,
    windowsHide: true,
    env: { ...cleanGitEnv(), GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: emptyGitConfig(), LC_ALL: 'C', ...(env || {}) },
  });
  return { status: r.error ? -1 : r.status, stdout: r.stdout || Buffer.alloc(0), stderr: String((r.stderr || '')).trim(), error: r.error };
}

function git(cwd, args, opts) {
  const r = gitRaw(cwd, args, opts);
  if (r.status !== 0) throw new Error(`git ${args[0]} fallito: ${r.error ? r.error.message : r.stderr}`);
  return r.stdout;
}

// ---------------------------------------------------------------- candidato

function listRegular(dir) {
  const out = new Map();
  const walkDir = (rel) => {
    for (const name of fs.readdirSync(path.join(dir, rel)).sort()) {
      const r = rel ? `${rel}/${name}` : name;
      const full = path.join(dir, r);
      const st = fs.lstatSync(full);
      if (st.isDirectory()) walkDir(r);
      else out.set(r, st);
    }
  };
  walkDir('');
  return out;
}

function modeOf(st) {
  return process.platform !== 'win32' && (st.mode & 0o111) ? '100755' : '100644';
}

/**
 * Congela il candidato: scope, limiti, solo file regolari; deriva la patch dall'host.
 * Lancia un Error con motivo in caso di violazione.
 */
const PROTECTED_EXACT = Object.freeze(['.mcp.json', 'claude.md', '.gitattributes', '.gitmodules', '.gitignore']);
const PROTECTED_PREFIXES = Object.freeze(['.claude/routing', '.claude/hooks', '.claude/agents', '.claude/commands', '.claude/skills', '.icm', '.claude-routing-backups', '.git']);
const PROTECTED_GIT_NAMES = new Set(['.gitattributes', '.gitmodules', '.gitignore']);

/** Denylist condivisa da freezeCandidate e applyCandidate: percorso normalizzato, case-insensitive. */
function isProtectedPath(p) {
  const n = String(p).replace(/\\/g, '/').replace(/^(\.\/)+/, '').replace(/\/+/g, '/').toLowerCase();
  if (/^\.claude\/settings[^/]*\.json$/.test(n)) return true;
  if (PROTECTED_EXACT.includes(n)) return true;
  if (PROTECTED_PREFIXES.some((x) => n === x || n.startsWith(`${x}/`))) return true;
  // file git anche in sottocartelle; .git/ annidato
  if (PROTECTED_GIT_NAMES.has(n.split('/').pop())) return true;
  if (n.split('/').includes('.git')) return true;
  return false;
}

/** Ammesso solo con percorso ESATTO sia in allowedWrite sia in allowProtected. */
function protectedViolations(paths, allowedWrite = [], allowProtected = []) {
  const exact = (list, p) => Array.isArray(list) && list.includes(p);
  return paths.filter((p) => isProtectedPath(p) && !(exact(allowedWrite, p) && exact(allowProtected, p)));
}

function pathAllowed(p, allow) {
  if (!allow || allow.length === 0) return true;
  return allow.some((a) => { const b = a.replace(/\/+$/, ''); return p === b || p.startsWith(`${b}/`); });
}

function assertNoSecretsOrHardlinks(candStat) {
  const secrets = [...candStat.keys()].filter((p) => iso.isSecretPath(p));
  if (secrets.length) throw new Error(`candidato contiene segreti (rifiutato): ${secrets.join(', ')}`);
  for (const [p, st] of candStat) {
    if (st.isFile() && st.nlink > 1) throw new Error(`hardlink rifiutato (nlink=${st.nlink}): ${p}`);
  }
}

/** Solo cambio di bit eseguibile: verifyScope non lo vede (contenuto identico). Registrato come modifica di modo. */
function modeOnlyChanges(baseStat, candStat, known, allowedWrite) {
  const out = [];
  for (const [p, bst] of baseStat) {
    const cst = candStat.get(p);
    if (!cst || known.has(p) || !bst.isFile() || !cst.isFile()) continue;
    if (modeOf(bst) === modeOf(cst)) continue;
    if (!pathAllowed(p, allowedWrite)) throw new Error(`candidato fuori perimetro: ${p}`);
    out.push({ path: p, status: 'M' });
  }
  return out;
}

function collectChanged(scope, baseStat, candStat, allowedWrite) {
  const changed = [
    ...scope.added.map((p) => ({ path: p, status: 'A' })),
    ...scope.modified.map((p) => ({ path: p, status: 'M' })),
    ...scope.deleted.map((p) => ({ path: p, status: 'D' })),
  ];
  const known = new Set(changed.map((c) => c.path));
  changed.push(...modeOnlyChanges(baseStat, candStat, known, allowedWrite));
  return changed;
}

function checkChangedSet(changed, allowedWrite, allowProtected, lim) {
  const prot = protectedViolations(changed.map((c) => c.path), allowedWrite, allowProtected);
  if (prot.length) throw new Error(`file protetto fuori perimetro (serve allowedWrite e allowProtected esatti): ${prot.join(', ')}`);
  changed.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  if (changed.length > lim.maxFiles) throw new Error(`troppi file modificati: ${changed.length} > ${lim.maxFiles}`);
}

function assertRegularFiles(c, bst, cst) {
  for (const [label, st] of [['base', bst], ['candidato', cst]]) {
    if (st && !st.isFile()) throw new Error(`non e un file regolare (${label}): ${c.path}`);
  }
}

function shaOfFile(dir, relPath) {
  return sha256(fs.readFileSync(path.join(dir, ...relPath.split('/'))));
}

function fileEntry(c, ctx) {
  const why = iso.validateRelPath(c.path);
  if (why) throw new Error(`percorso rifiutato (${why}): ${c.path}`);
  const bst = ctx.baseStat.get(c.path);
  const cst = ctx.candStat.get(c.path);
  assertRegularFiles(c, bst, cst);
  if (cst && cst.size > ctx.lim.maxFileBytes) throw new Error(`file troppo grande: ${c.path}`);
  return {
    size: cst ? cst.size : 0,
    entry: {
      path: c.path,
      status: c.status,
      preimageMode: bst ? modeOf(bst) : null,
      mode: cst ? modeOf(cst) : null,
      preimage: bst ? shaOfFile(ctx.baseDir, c.path) : null,
      postimage: cst ? shaOfFile(ctx.candidateDir, c.path) : null,
    },
  };
}

function buildFileEntries(changed, ctx) {
  let total = 0;
  const files = [];
  for (const c of changed) {
    const r = fileEntry(c, ctx);
    total += r.size;
    files.push(r.entry);
  }
  if (total > ctx.lim.maxTotalBytes) throw new Error(`dimensione totale eccessiva: ${total}`);
  return files;
}

/**
 * IMPORTANTE: il worker deve essere terminato PRIMA del congelamento. Il digest dell'albero viene calcolato
 * prima e dopo la derivazione della patch: una modifica concorrente blocca il congelamento, ma non sostituisce
 * la terminazione del worker. hooks.afterPatch esiste solo per i test.
 */
function freezeCandidate({ baseDir, candidateDir, allowedWrite = [], allowProtected = [], limits = {}, hooks = {} } = {}) {
  if (!baseDir || !candidateDir) throw new Error('freezeCandidate: baseDir e candidateDir obbligatori');
  const lim = { ...DEFAULT_LIMITS, ...limits };
  const digestBefore = iso.digestTree(candidateDir);
  const scope = iso.verifyScope(baseDir, candidateDir, allowedWrite);
  if (!scope.ok) throw new Error(`candidato fuori perimetro: ${scope.violations.join(', ')}`);
  const baseStat = listRegular(baseDir);
  const candStat = listRegular(candidateDir);
  assertNoSecretsOrHardlinks(candStat);
  const changed = collectChanged(scope, baseStat, candStat, allowedWrite);
  checkChangedSet(changed, allowedWrite, allowProtected, lim);
  const files = buildFileEntries(changed, { baseDir, candidateDir, baseStat, candStat, lim });
  const patch = buildPatch(baseDir, candidateDir, files);
  if (hooks.afterPatch) hooks.afterPatch();
  const digestAfter = iso.digestTree(candidateDir);
  if (digestAfter !== digestBefore) throw new Error('candidato modificato durante il congelamento');
  return {
    candidateDigest: digestAfter,
    patch,
    patchDigest: sha256(patch),
    files,
  };
}

function buildPatch(baseDir, candidateDir, files) {
  if (files.length === 0) return '';
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-patch-'));
  try {
    git(tmp, ['init', '-q']);
    const hashAll = (dir, list) => {
      if (list.length === 0) return [];
      const input = `${list.map((f) => path.join(dir, ...f.path.split('/'))).join('\n')}\n`;
      return git(tmp, ['hash-object', '-w', '--no-filters', '--stdin-paths'], { input }).toString('utf8').split('\n').filter(Boolean);
    };
    const baseList = files.filter((f) => f.preimage !== null);
    const candList = files.filter((f) => f.postimage !== null);
    const baseShas = hashAll(baseDir, baseList);
    const candShas = hashAll(candidateDir, candList);
    const tree = (name, list, shas, modeKey) => {
      const idx = path.join(tmp, name);
      const info = list.map((f, i) => `${f[modeKey]} ${shas[i]}\t${f.path}\n`).join('');
      if (info) git(tmp, ['update-index', '--add', '--index-info'], { input: info, env: { GIT_INDEX_FILE: idx } });
      return git(tmp, ['write-tree'], { env: { GIT_INDEX_FILE: idx } }).toString('utf8').trim();
    };
    const t1 = tree('idx-base', baseList, baseShas, 'preimageMode');
    const t2 = tree('idx-cand', candList, candShas, 'mode');
    return git(tmp, ['diff-tree', '-p', '-r', '--binary', '--full-index', '--no-renames', '--no-color', '--no-ext-diff', t1, t2]).toString('utf8');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/** Copia derivata per verifica e review: stesso digest del candidato, nessun symlink. */
function deriveVerifyCopy(candidateDir, destDir) {
  const src = path.resolve(candidateDir);
  const dest = path.resolve(destDir);
  fs.mkdirSync(dest, { recursive: true });
  if (fs.readdirSync(dest).length !== 0) throw new Error(`destinazione non vuota: ${dest}`);
  const copy = (rel) => {
    for (const name of fs.readdirSync(path.join(src, rel)).sort()) {
      const r = rel ? `${rel}/${name}` : name;
      const from = path.join(src, ...r.split('/'));
      const to = path.join(dest, ...r.split('/'));
      const st = fs.lstatSync(from);
      if (st.isSymbolicLink()) throw new Error(`symlink rifiutato: ${r}`);
      if (iso.isSecretPath(r)) throw new Error(`segreto rifiutato nella copia derivata: ${r}`);
      if (st.isDirectory()) { fs.mkdirSync(to, { recursive: true }); copy(r); } else {
        fs.copyFileSync(from, to);
        if (process.platform !== 'win32') fs.chmodSync(to, st.mode & 0o777);
      }
    }
  };
  copy('');
  const digest = iso.digestTree(dest);
  if (digest !== iso.digestTree(src)) throw new Error('copia derivata con digest diverso dal candidato');
  return { dir: dest, candidateDigest: digest };
}

// ---------------------------------------------------------------- runner confinato

/**
 * Compatibile con spawnSync: {status, signal, error, stdout, stderr}. Mai fallback non confinato.
 * Backend da opts.backendName o CARONTE_ISOLATION_BACKEND; fake solo con CARONTE_ISOLATION_ALLOW_FAKE=1.
 */
/**
 * True solo se .claude/settings.local.json della radice del progetto (opts.projectDir passato dall'host, altrimenti
 * CLAUDE_PROJECT_DIR) ha ALLOW_FAKE=1. Mai da opts.cwd (controllata dal worker). L'env ereditato non conta.
 */
function settingsAllowFake(opts) {
  const base = opts.projectDir || process.env.CLAUDE_PROJECT_DIR;
  if (!base) return false;
  try {
    const root = fs.realpathSync.native(base);
    const s = JSON.parse(fs.readFileSync(path.join(root, '.claude', 'settings.local.json'), 'utf8'));
    return !!(s && s.env && s.env.CARONTE_ISOLATION_ALLOW_FAKE === '1');
  } catch { return false; }
}

/** Legge una chiave SOLO da .claude/settings.local.json della radice del progetto: mai da opts.env ne da process.env. */
function settingFor(opts, key) {
  const base = opts.projectDir || process.env.CLAUDE_PROJECT_DIR;
  if (!base) return '';
  try {
    const root = fs.realpathSync.native(base);
    const s = JSON.parse(fs.readFileSync(path.join(root, '.claude', 'settings.local.json'), 'utf8'));
    const v = s && s.env && s.env[key];
    return typeof v === 'string' ? v : '';
  } catch { return ''; }
}

function blockedResult(category, detail) {
  const error = new Error(`BLOCCATO (${category}): ${detail}`);
  error.code = 'ECARONTE_BLOCCATO';
  error.category = category;
  return { status: null, signal: null, error, stdout: '', stderr: error.message, pid: 0, output: null, blocked: true, category };
}

/** Selezione backend: {backendName, allowFake, sandlockBin, sandlockSha} oppure {blocked} con il risultato BLOCCATO. */
function selectConfinedBackend(opts, env) {
  const backendName = opts.backendName || env.CARONTE_ISOLATION_BACKEND || '';
  // fake ammesso solo se il chiamante lo passa esplicitamente (opts.allowFake, da settings scritti da enable --allow-simulated)
  const allowFake = opts.allowFake === true || settingsAllowFake(opts);
  const bad = checkBackendName(backendName, allowFake);
  if (bad) return { blocked: bad };
  if (backendName !== 'sandlock') return { backendName, allowFake, sandlockBin: '', sandlockSha: '' };
  return pinSandlock(opts, backendName, allowFake);
}

function checkBackendName(backendName, allowFake) {
  if (!backendName) return blockedResult('backend-mancante', 'nessun backend configurato (CARONTE_ISOLATION_BACKEND)');
  if (!['sandlock', 'mxc', 'fake'].includes(backendName)) return blockedResult('backend-sconosciuto', backendName);
  if (backendName === 'fake' && !allowFake) return blockedResult('backend-fake-non-ammesso', 'fake richiede opts.allowFake da settings (enable --allow-simulated)');
  return null;
}

function pinSandlock(opts, backendName, allowFake) {
  const sandlockBin = settingFor(opts, 'CARONTE_ISOLATION_SANDLOCK_BIN');
  const sandlockSha = settingFor(opts, 'CARONTE_ISOLATION_SANDLOCK_SHA256');
  if (!sandlockBin || !sandlockSha) return { blocked: blockedResult('sandlock-non-fissato', 'rilancia caronte isolate enable per fissare il binario') };
  return { backendName, allowFake, sandlockBin, sandlockSha };
}

function confinedSpecDefaults(opts) {
  return {
    runId: opts.runId || 'confined',
    attemptId: opts.attemptId || iso.newAttemptId(),
    role: opts.role || 'verifica',
    cwd: path.resolve(opts.cwd || process.cwd()),
    envAllow: opts.envAllow || [],
    env: opts.extraEnv || {},
    visibleRoots: opts.visibleRoots || [],
  };
}

function buildConfinedSpec(command, args, opts, sel, timeoutMs) {
  const spec = {
    backendName: sel.backendName,
    allowFake: sel.allowFake,
    sandlockBin: sel.sandlockBin,
    sandlockSha256: sel.sandlockSha,
    ...confinedSpecDefaults(opts),
    command,
    args,
    timeoutMs,
  };
  if (opts.netAllow != null) spec.netAllow = opts.netAllow;
  return spec;
}

function confinedHostEnv(env) {
  const hostEnv = {};
  for (const k of ['PATH', 'Path', 'SystemRoot', 'SYSTEMROOT', 'TEMP', 'TMP', 'TMPDIR']) if (env[k] !== undefined) hostEnv[k] = env[k];
  return hostEnv;
}

function killedResult(res, code, signal, message) {
  const error = new Error(message);
  error.code = code;
  return { status: null, signal, error, stdout: res.stdout || '', stderr: res.stderr || '', pid: res.pid || 0, output: null };
}

/** Traduce la risposta JSON del runner nel risultato compatibile con spawnSync. */
const KILLED_STATES = {
  TIMEOUT: { code: 'ETIMEDOUT', signal: 'SIGTERM' },
  OUTPUT_LIMIT: { code: 'ENOBUFS', signal: 'SIGKILL' },
  ANNULLATO: { code: 'ECANCELED', signal: 'SIGKILL' },
};

function normalConfinedResult(res) {
  return {
    status: typeof res.childExit === 'number' ? res.childExit : null,
    signal: res.signal || null,
    error: undefined,
    stdout: res.stdout || '',
    stderr: res.stderr || '',
    pid: res.pid || 0,
    output: null,
    attested: res.attested === false ? false : undefined,
    simulated: res.simulated === true ? true : undefined,
  };
}

function translateConfinedResult(res) {
  if (res.status === 'BLOCCATO') return blockedResult(res.category || 'bloccato', res.detail || '');
  const killed = Object.prototype.hasOwnProperty.call(KILLED_STATES, res.status) ? KILLED_STATES[res.status] : null;
  if (killed) return killedResult(res, killed.code, killed.signal, `spawnSync ${res.status === 'TIMEOUT' ? 'ETIMEDOUT' : res.status}`);
  return normalConfinedResult(res);
}

function runConfinedRunner(specFile, timeoutMs, env) {
  const r = spawnSync(process.execPath, [__filename, 'run-confined', specFile], {
    encoding: 'utf8', timeout: timeoutMs + 15000, windowsHide: true, env: confinedHostEnv(env), maxBuffer: 16 * 1024 * 1024,
  });
  if (r.error) return blockedResult('runner-fallito', r.error.code || r.error.message);
  let res;
  try { res = JSON.parse(String(r.stdout || '').trim().split('\n').pop()); } catch {
    return blockedResult('runner-fallito', `risposta non valida (exit ${r.status}): ${String(r.stderr || '').slice(0, 200)}`);
  }
  return translateConfinedResult(res);
}

function confinedSpawnSync(command, args = [], opts = {}) {
  const env = opts.env || process.env;
  const sel = selectConfinedBackend(opts, env);
  if (sel.blocked) return sel.blocked;
  const timeoutMs = Number.isFinite(opts.timeoutMs) && opts.timeoutMs > 0 ? opts.timeoutMs : 30000;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-confined-'));
  const specFile = path.join(dir, 'spec.json');
  try {
    fs.writeFileSync(specFile, JSON.stringify(buildConfinedSpec(command, args, opts, sel, timeoutMs)), { mode: 0o600 });
    return runConfinedRunner(specFile, timeoutMs, env);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function backendFor(name, allowFake, pin = {}) {
  if (name === 'sandlock') {
    if (!pin.bin || !pin.sha256 || !path.isAbsolute(pin.bin)) return null;
    return iso.createSandlockAdapter({ bin: pin.bin, expectedSha256: pin.sha256 });
  }
  if (name === 'mxc') return iso.createMxcAdapter();
  if (name === 'fake' && allowFake) return iso.createFakeBackend();
  return null;
}

function runConfinedMain(specFile) {
  let out;
  try {
    const spec = JSON.parse(fs.readFileSync(specFile, 'utf8'));
    const backend = backendFor(spec.backendName, spec.allowFake === true, { bin: spec.sandlockBin, sha256: spec.sandlockSha256 });
    if (!backend) {
      out = iso.blocked({ role: 'launcher', phase: 'probe', category: spec.backendName === 'sandlock' ? 'sandlock-non-fissato' : 'backend-mancante', detail: String(spec.backendName), next: 'configurare un backend' });
    } else {
      iso.run(spec, backend, {}).then((res) => finishRun(res), (e) => finishRun(iso.blocked({ category: 'spawn-fallito', detail: e.message })));
      return;
    }
  } catch (e) {
    out = iso.blocked({ category: 'spec-non-valida', detail: e.message });
  }
  finishRun(out);
}

function finishRun(res) {
  process.stdout.write(`${JSON.stringify(res)}\n`, () => process.exit(res.exitCode === 0 ? 0 : (res.exitCode || 1) & 0xff));
}

// ---------------------------------------------------------------- ricevute host

/**
 * Chiave HMAC dell'host: 32 byte casuali in stateDir/host.key (0600, flag wx, mai nel repo).
 * Rischio residuo: un worker NON confinato con lo stesso utente potrebbe leggerla.
 */
function loadHostKey(stateDir, { create = false } = {}) {
  const file = path.join(stateDir, 'host.key');
  const read = () => { try { const k = fs.readFileSync(file); return k.length === 32 ? k : null; } catch { return null; } };
  const existing = read();
  if (existing || !create) return existing;
  fs.mkdirSync(stateDir, { recursive: true, mode: 0o700 });
  try {
    const fd = fs.openSync(file, 'wx', 0o600);
    try { fs.writeSync(fd, crypto.randomBytes(32)); } finally { fs.closeSync(fd); }
  } catch (e) { if (e.code !== 'EEXIST') throw e; }
  return read();
}

function hmacOf(key, obj) {
  const { signature, ...rest } = obj;
  return crypto.createHmac('sha256', key).update(iso.canonicalJson(rest)).digest('hex');
}

function signatureOk(key, obj) {
  if (!Buffer.isBuffer(key) || key.length !== 32) return false;
  if (!obj || typeof obj.signature !== 'string' || !HEX64.test(obj.signature)) return false;
  const a = Buffer.from(hmacOf(key, obj), 'hex');
  const b = Buffer.from(obj.signature, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function receiptDigestOf(receipt) {
  const { receiptDigest, signature, ...rest } = receipt;
  return sha256(iso.canonicalJson(rest));
}

function writeTestReceipt(stateDir, { runId, attemptId, candidateDigest, patchDigest, policyDigest, tests, ok, simulated } = {}) {
  if (!ID_RE.test(String(runId)) || !ID_RE.test(String(attemptId))) throw new Error('runId/attemptId non validi');
  for (const [k, v] of Object.entries({ candidateDigest, patchDigest })) if (!HEX64.test(String(v))) throw new Error(`ricevuta: ${k} non valido`);
  if (!Array.isArray(tests)) throw new Error('ricevuta: tests deve essere un array');
  const key = loadHostKey(stateDir, { create: true });
  if (!key) throw new Error('chiave host non valida');
  const receipt = {
    schemaVersion: iso.SCHEMA_VERSION,
    kind: 'caronte-test-receipt',
    producer: 'host',
    runId,
    attemptId,
    candidateDigest,
    patchDigest,
    policyDigest: policyDigest || null,
    tests,
    ok: ok === true,
    simulated: simulated === true,
    createdAt: new Date().toISOString(),
  };
  receipt.receiptDigest = receiptDigestOf(receipt);
  receipt.signature = hmacOf(key, receipt);
  const file = path.join(stateDir, `receipt-${runId}-${attemptId}.json`);
  fs.writeFileSync(file, JSON.stringify(receipt, null, 2), { mode: 0o600 });
  return { file, receipt };
}

/**
 * I digest attesi arrivano dal CHIAMANTE (mai dalla ricevuta). Firma HMAC obbligatoria.
 * Test: {id, status:'passed'|'failed', ran:number, expectMatch?:boolean}. Zero test eseguiti dove previsti => non valida.
 */
const isHexDigest = (v) => HEX64.test(String(v));

const ranAtLeastOne = (t) => Number.isInteger(t.ran) && t.ran > 0;

function testEntryReasons(t) {
  if (!t || typeof t !== 'object' || !t.id) return ['test non valido'];
  const out = [];
  if (t.status !== 'passed') out.push(`test non superato: ${t.id}`);
  if (t.expectMatch !== false && !ranAtLeastOne(t)) out.push(`zero test eseguiti: ${t.id}`);
  return out;
}

function receiptTestReasons(tests) {
  if (!Array.isArray(tests) || tests.length === 0) return ['nessun test registrato'];
  return tests.flatMap(testEntryReasons);
}

/** Regole in ordine: ogni voce restituisce il motivo oppure null. */
const RECEIPT_RULES = [
  (r, o) => (o.expectedRunId !== undefined && r.runId !== o.expectedRunId ? 'runId diverso da quello atteso' : null),
  (r) => (r.kind !== 'caronte-test-receipt' || r.producer !== 'host' ? 'ricevuta non prodotta dall\'host' : null),
  (r) => (!ID_RE.test(String(r.runId)) || !ID_RE.test(String(r.attemptId)) ? 'runId/attemptId non validi' : null),
  (r, o) => (!signatureOk(o.key, r) ? 'firma ricevuta non valida o chiave host mancante' : null),
  (r) => (r.receiptDigest !== receiptDigestOf(r) ? 'ricevuta alterata' : null),
  (r, o) => (!isHexDigest(o.expectedCandidateDigest) || r.candidateDigest !== o.expectedCandidateDigest ? 'digest del candidato diverso' : null),
  (r, o) => (!isHexDigest(o.expectedPatchDigest) || r.patchDigest !== o.expectedPatchDigest ? 'digest della patch diverso' : null),
  (r) => (r.ok !== true ? 'esito non ok' : null),
  (r, o) => (r.simulated === true && o.allowSimulated !== true ? 'ricevuta-simulata: backend simulato non ammesso' : null),
];

function validateReceipt(receipt, { expectedCandidateDigest, expectedPatchDigest, key, allowSimulated = false, expectedRunId } = {}) {
  if (!receipt || typeof receipt !== 'object') return { valid: false, reasons: ['ricevuta assente'] };
  const opts = { expectedCandidateDigest, expectedPatchDigest, key, allowSimulated, expectedRunId };
  const reasons = RECEIPT_RULES.map((rule) => rule(receipt, opts)).filter(Boolean);
  reasons.push(...receiptTestReasons(receipt.tests));
  return { valid: reasons.length === 0, reasons };
}

// ---------------------------------------------------------------- report revisore

function reportDigestOf(report) { const { signature, ...rest } = report; return sha256(iso.canonicalJson(rest)); }

/** Il report e firmato dall'host dopo averlo ricevuto dal revisore (coordinatore). */
function signReport(stateDir, report) {
  const key = loadHostKey(stateDir, { create: true });
  if (!key) throw new Error('chiave host non valida');
  return { ...report, signature: hmacOf(key, report) };
}

function criterionReasons(c, known, seen) {
  if (!c || typeof c !== 'object' || typeof c.id !== 'string') return ['criterio non valido'];
  const out = [];
  if (!known.has(c.id)) out.push(`criterio sconosciuto: ${c.id}`);
  if (seen.has(c.id)) out.push(`criterio duplicato: ${c.id}`);
  seen.add(c.id);
  if (!OUTCOMES.includes(c.outcome)) out.push(`esito non valido: ${c.id}`);
  return out;
}

function verdictConsistencyReasons(report) {
  const bad = report.verdict === 'APPROVATO' && report.criteria.some((c) => c && c.outcome !== 'APPROVATO');
  return bad ? ['verdict APPROVATO con criteri non approvati'] : [];
}

function criteriaListReasons(report, criteriaIds) {
  if (!Array.isArray(report.criteria)) return ['criteri mancanti'];
  const out = report.criteria.length === 0 ? ['nessun criterio valutato'] : [];
  const known = new Set(Array.isArray(criteriaIds) ? criteriaIds : []);
  const seen = new Set();
  for (const c of report.criteria) out.push(...criterionReasons(c, known, seen));
  for (const id of known) if (!seen.has(id)) out.push(`criterio non coperto: ${id}`);
  return [...out, ...verdictConsistencyReasons(report)];
}

/** Regole in ordine: ogni voce restituisce il motivo oppure null. */
const REPORT_RULES = [
  (r, o) => (!signatureOk(o.key, r) ? 'firma report non valida o chiave mancante' : null),
  (r, o) => (!isHexDigest(o.patchDigest) || !isHexDigest(o.candidateDigest) ? 'digest attesi non validi' : null),
  (r, o) => (!Array.isArray(o.criteriaIds) || o.criteriaIds.length === 0 ? 'criteri attesi assenti' : null),
  (r, o) => (r.patchDigest !== o.patchDigest ? 'patchDigest diverso' : null),
  (r, o) => (r.candidateDigest !== o.candidateDigest ? 'candidateDigest diverso' : null),
  (r) => (!OUTCOMES.includes(r.verdict) ? 'verdict non valido' : null),
];

/** criteriaIds: dal piano/orchestratore, mai dal report. Vuoti => report non valido. key: se fornita, firma obbligatoria. */
function validateReviewReport(report, { patchDigest, candidateDigest, criteriaIds = [], key } = {}) {
  if (!report || typeof report !== 'object') return { valid: false, approved: false, reasons: ['report assente'] };
  const opts = { patchDigest, candidateDigest, criteriaIds, key };
  const reasons = REPORT_RULES.map((rule) => rule(report, opts)).filter(Boolean);
  reasons.push(...criteriaListReasons(report, criteriaIds));
  const valid = reasons.length === 0;
  return { valid, approved: valid && report.verdict === 'APPROVATO', reasons };
}

// ---------------------------------------------------------------- apply

function sha256OfPath(root, rel) {
  const p = path.join(root, ...rel.split('/'));
  let st;
  try { st = fs.lstatSync(p); } catch { return null; }
  if (!st.isFile()) return `non-file:${st.isDirectory() ? 'dir' : 'altro'}`;
  return sha256(fs.readFileSync(p));
}

function fingerprints(root, files) {
  const out = {};
  for (const f of files) out[f.path] = sha256OfPath(root, f.path);
  return out;
}

function applyBlocked(category, detail, evidence = {}, next = 'verificare e ripetere') {
  return { ...iso.blocked({ role: 'delivery', phase: 'apply', category, detail, next }), evidence };
}

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

const LOCK_STALE_MS = 10 * 60 * 1000;

function createLockFile(file) {
  const fd = fs.openSync(file, 'wx', 0o600);
  fs.writeSync(fd, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
  fs.closeSync(fd);
  return { ok: true, file };
}

function readLockHolder(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; /* illeggibile: trattato come occupato */ }
}

function isStaleHolder(holder) {
  if (!holder || pidAlive(holder.pid)) return false;
  const age = holder.at ? Date.now() - Date.parse(holder.at) : NaN;
  return Number.isFinite(age) && age > LOCK_STALE_MS;
}

function sameHolder(file, holder) {
  try { const h2 = JSON.parse(fs.readFileSync(file, 'utf8')); return h2.pid === holder.pid && h2.at === holder.at; } catch { return false; }
}

function tryUnlink(file) {
  try { fs.unlinkSync(file); } catch { /* best effort */ }
}

/** Era un lock nuovo: ripristino se possibile, altrimenti lo scarto. */
function restoreLock(stale, file) {
  try { fs.linkSync(stale, file); fs.unlinkSync(stale); } catch { tryUnlink(stale); }
}

/** Sposta il lock stale e lo rimuove se e ancora quello letto. True se nel frattempo era un lock nuovo (occupato). */
function reclaimStaleLock(file, holder) {
  const stale = `${file}.stale-${process.pid}-${crypto.randomBytes(6).toString('hex')}`;
  try { fs.renameSync(file, stale); } catch { return false; /* conteso: riprova senza cancellare */ }
  if (sameHolder(stale, holder)) { tryUnlink(stale); return false; }
  restoreLock(stale, file);
  return true;
}

function lockBusy(file, holder) {
  return { ok: false, detail: 'lock occupato', category: 'lock-attivo', holder, file };
}

function acquireRepoLock(gitDir) {
  const file = path.join(gitDir, 'caronte-isolation-apply.lock');
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return createLockFile(file);
    } catch (e) {
      if (e.code !== 'EEXIST') return { ok: false, detail: e.message };
      const holder = readLockHolder(file);
      if (attempt !== 0 || !isStaleHolder(holder)) return lockBusy(file, holder);
      if (reclaimStaleLock(file, holder)) return lockBusy(file, holder);
    }
  }
  return { ok: false, detail: 'lock occupato' };
}

function releaseRepoLock(lock) {
  try { fs.unlinkSync(lock.file); } catch { /* gia rimosso */ }
}

function writeJournal(file, journal) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(journal, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

/**
 * patchDigest, expectedCandidateDigest e criteriaIds arrivano dal chiamante (piano/orchestratore).
 * stateDir contiene host.key: senza chiave valida o con firma errata => BLOCCATO.
 */
function applyCandidate(args = {}) {
  const p = normalizeApplyArgs(args);
  const early = checkApplyArgs(p) || checkApplyScope(p);
  if (early) return early;
  const hostKey = loadHostKey(p.stateDir);
  if (!hostKey) return applyBlocked('chiave-host-mancante', 'host.key assente o non valida');
  const repo = resolveApplyRepo(p.repoRoot);
  if (repo.early) return repo.early;
  const lock = acquireRepoLock(repo.gitDir);
  if (!lock.ok) return applyBlocked(lock.category || 'lock-occupato', lock.detail, { holder: lock.holder || null }, 'attendere la fine dell\'apply concorrente');
  try {
    return applyLocked(p, hostKey, repo.root);
  } finally {
    releaseRepoLock(lock);
  }
}

const applyDefaults = () => ({ allowedWrite: [], allowProtected: [], allowSimulated: false, hooks: {} });

function normalizeApplyArgs(args) {
  const out = { ...args };
  const defaults = applyDefaults();
  for (const k of Object.keys(defaults)) if (out[k] === undefined) out[k] = defaults[k];
  return out;
}

function imageOf(file, key) {
  return file[key] === undefined ? null : file[key];
}

function matchesImage(scopeFiles, fp, key) {
  return scopeFiles.every((f) => fp[f.path] === imageOf(f, key));
}

function normCase(p) {
  return process.platform === 'win32' ? p.toLowerCase() : p;
}

function checkApplyArgs(p) {
  if (p.confirm !== true) return applyBlocked('conferma-mancante', 'apply richiede confirm === true', {}, 'confermare esplicitamente');
  if (!p.repoRoot || !p.patchFile || !p.journalDir || !Array.isArray(p.scopeFiles)) return applyBlocked('parametri-non-validi', 'repoRoot, patchFile, journalDir, scopeFiles obbligatori');
  return null;
}

function checkApplyScope(p) {
  if (p.scopeFiles.length > 0 && (!Array.isArray(p.allowedWrite) || p.allowedWrite.length === 0)) return applyBlocked('parametri-non-validi', 'allowedWrite vuoto: perimetro di scrittura obbligatorio');
  if (!p.stateDir) return applyBlocked('chiave-host-mancante', 'stateDir obbligatorio');
  const prot = protectedViolations(p.scopeFiles.map((f) => f.path), p.allowedWrite, p.allowProtected);
  if (prot.length) return applyBlocked('percorso-protetto', prot.join(', '), { protectedPaths: prot }, 'serve allowedWrite e allowProtected con percorso esatto');
  return null;
}

/** Risolve radice e git dir canonici; {early} se il percorso non e la radice di un repository git. */
function resolveApplyRepo(repoRoot) {
  let root;
  try { root = fs.realpathSync.native(repoRoot); } catch (e) { return { early: applyBlocked('repo-non-valido', e.message) }; }
  const top = gitRaw(root, ['rev-parse', '--show-toplevel']);
  const gdir = gitRaw(root, ['rev-parse', '--absolute-git-dir']);
  if (top.status !== 0 || gdir.status !== 0) return { early: applyBlocked('repo-non-valido', 'non e un repository git') };
  const canon = (b) => normCase(fs.realpathSync.native(b.toString('utf8').trim()));
  if (canon(top.stdout) !== normCase(root)) return { early: applyBlocked('repo-non-valido', 'repoRoot non e la radice del repository') };
  return { root, gitDir: fs.realpathSync.native(gdir.stdout.toString('utf8').trim()) };
}

/** Sotto lock: evidenza, journal, copia privata della patch, poi applicazione transazionale. */
function applyLocked(p, hostKey, root) {
  if (p.hooks.afterLock) p.hooks.afterLock();
  const ev = validateApplyEvidence(p, hostKey);
  if (ev.early) return ev.early;
  const jr = loadApplyJournal(p);
  if (jr.early) return jr.early;
  // Copia privata: la stessa patchBuf verificata dal digest e quella usata da numstat, check, apply e rollback.
  const privDir = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-apply-'));
  const patchArg = path.join(privDir, 'patch.diff');
  fs.writeFileSync(patchArg, ev.patchBuf, { mode: 0o600 });
  try {
    return applyInPrivateCopy({ p, root, ev, jr, patchArg });
  } finally {
    fs.rmSync(privDir, { recursive: true, force: true });
  }
}

function readVerifiedPatch(p) {
  let patchBuf;
  try { patchBuf = fs.readFileSync(p.patchFile); } catch (e) { return { early: applyBlocked('patch-illeggibile', e.message) }; }
  if (!HEX64.test(String(p.patchDigest)) || sha256(patchBuf) !== p.patchDigest) return { early: applyBlocked('patch-digest-diverso', 'la patch non corrisponde al digest congelato') };
  return { patchBuf };
}

function checkApplyReceipt(p, hostKey) {
  if (!p.receipt) return applyBlocked('ricevuta-non-valida', 'ricevuta assente');
  const rv = validateReceipt(p.receipt, { expectedCandidateDigest: p.expectedCandidateDigest, expectedPatchDigest: p.patchDigest, key: hostKey, allowSimulated: p.allowSimulated });
  if (rv.valid) return null;
  return applyBlocked(p.receipt.simulated === true && p.allowSimulated !== true ? 'ricevuta-simulata' : 'ricevuta-non-valida', rv.reasons.join('; '), { reasons: rv.reasons });
}

function checkApplyReport(p, hostKey) {
  const rp = validateReviewReport(p.report, { patchDigest: p.patchDigest, candidateDigest: p.expectedCandidateDigest, criteriaIds: p.criteriaIds, key: hostKey });
  if (rp.approved) return null;
  return applyBlocked('report-non-approvato', rp.reasons.join('; ') || `verdict ${p.report && p.report.verdict}`, { reasons: rp.reasons });
}

/** Evidenza: patch, ricevuta, report. */
function validateApplyEvidence(p, hostKey) {
  const patch = readVerifiedPatch(p);
  if (patch.early) return patch;
  const bad = checkApplyReceipt(p, hostKey) || checkApplyReport(p, hostKey);
  if (bad) return { early: bad };
  return { patchBuf: patch.patchBuf, receiptDigest: p.receipt.receiptDigest, reportDigest: reportDigestOf(p.report) };
}

function resolveJournalPath(p) {
  if (!ID_RE.test(String(p.receipt.runId)) || !ID_RE.test(String(p.receipt.attemptId))) return { early: applyBlocked('id-non-validi', 'runId/attemptId non validi') };
  const jdir = path.resolve(p.journalDir);
  const jfile = path.resolve(jdir, `apply-${p.receipt.runId}-${p.receipt.attemptId}.json`);
  if (!jfile.startsWith(jdir.endsWith(path.sep) ? jdir : jdir + path.sep)) return { early: applyBlocked('journal-fuori-cartella', 'percorso del journal fuori da journalDir') };
  return { jdir, jfile };
}

function readJournal(jfile) {
  try { return JSON.parse(fs.readFileSync(jfile, 'utf8')); } catch { return null; /* nessun journal */ }
}

/** Replay / stato precedente: {early} per NOOP o blocco, altrimenti {jfile, journal}. */
function loadApplyJournal(p) {
  const loc = resolveJournalPath(p);
  if (loc.early) return loc;
  fs.mkdirSync(loc.jdir, { recursive: true, mode: 0o700 });
  const journal = readJournal(loc.jfile);
  if (journal && journal.state === 'applied' && journal.patchDigest === p.patchDigest) {
    return { early: { status: 'NOOP', replay: true, journal: loc.jfile, evidence: { appliedAt: journal.appliedAt } } };
  }
  return { jfile: loc.jfile, journal };
}

function applyInPrivateCopy(ctx) {
  const { p, root, jr, patchArg } = ctx;
  const head = git(root, ['rev-parse', 'HEAD']).toString('utf8').trim();
  const indexBefore = sha256(git(root, ['diff', '--cached', '--binary', '--full-index']));
  const recovered = recoverInterrupted({ p, root, jr, head, indexBefore });
  if (recovered) return recovered;
  const pre = checkApplyPreconditions(p, root, head, patchArg);
  if (pre.early) return pre.early;
  const journal = buildStartedJournal({ p, ev: ctx.ev, jr, head, before: pre.before, indexBefore });
  writeJournal(jr.jfile, journal);
  if (p.hooks.afterStarted) p.hooks.afterStarted();
  return executeAndVerify({ p, root, patchArg, jfile: jr.jfile, journal, head, before: pre.before, indexBefore });
}

/** Interruzione precedente: decisione basata sui contenuti, mai alla cieca. null se si puo ripartire. */
function recoverInterrupted({ p, root, jr, head, indexBefore }) {
  const { journal, jfile } = jr;
  if (!journal || journal.state !== 'started') return null;
  const nowFp = fingerprints(root, p.scopeFiles);
  const atPre = matchesImage(p.scopeFiles, nowFp, 'preimage');
  const atPost = matchesImage(p.scopeFiles, nowFp, 'postimage');
  if (atPost && !atPre) {
    writeJournal(jfile, { ...journal, state: 'applied', appliedAt: new Date().toISOString(), recovered: true, after: { head, fingerprints: nowFp, indexDigest: indexBefore } });
    return { status: 'RECOVERED', replay: true, journal: jfile, evidence: { fingerprints: nowFp } };
  }
  if (!atPre) {
    return applyBlocked('stato-ambiguo', 'apply interrotto: i contenuti non sono ne preimage ne postimage', { journal: jfile, fingerprints: nowFp },
      'decisione esplicita richiesta: ispezionare i file in scope');
  }
  return null; // atPre: nulla applicato, si puo ripartire
}

/** Controllo preimmagini: HEAD, conflitti, poi perimetro della patch. */
function checkApplyPreconditions(p, root, head, patchArg) {
  if (head !== p.baseCommit) return { early: applyBlocked('head-cambiato', `HEAD ${head} != base ${p.baseCommit}`, { expected: p.baseCommit, actual: head }, 'ricreare il candidato sulla nuova base') };
  const before = fingerprints(root, p.scopeFiles);
  const conflicts = p.scopeFiles.filter((f) => before[f.path] !== imageOf(f, 'preimage')).map((f) => f.path);
  if (conflicts.length) return { early: applyBlocked('conflitto', `file in scope modificati dopo la base: ${conflicts.join(', ')}`, { conflicts, fingerprints: before }, 'risolvere il conflitto e rigenerare il candidato') };
  const scope = checkPatchScope(p, root, patchArg);
  if (scope) return { early: scope };
  return { before };
}

function checkPatchScope(p, root, patchArg) {
  const names = gitRaw(root, ['apply', '--numstat', '-z', '--', patchArg]);
  if (names.status !== 0) return applyBlocked('patch-non-valida', names.stderr);
  const touched = names.stdout.toString('utf8').split('\0').filter(Boolean).map((l) => l.split('\t').slice(2).join('\t'));
  const allowed = new Set(p.scopeFiles.map((f) => f.path));
  const outside = touched.filter((t) => !allowed.has(t));
  if (outside.length) return applyBlocked('patch-fuori-scope', outside.join(', '), { outside });
  const protTouched = protectedViolations(touched, p.allowedWrite, p.allowProtected);
  if (protTouched.length) return applyBlocked('percorso-protetto', protTouched.join(', '), { protectedPaths: protTouched });
  const chk = gitRaw(root, ['apply', '--check', '--whitespace=nowarn', '--', patchArg]);
  if (chk.status !== 0) return applyBlocked('conflitto', `git apply --check fallito: ${chk.stderr}`, { stderr: chk.stderr });
  return null;
}

function buildStartedJournal({ p, ev, jr, head, before, indexBefore }) {
  const prev = jr.journal;
  return {
    schemaVersion: iso.SCHEMA_VERSION,
    runId: p.receipt.runId,
    attemptId: p.receipt.attemptId,
    state: 'started',
    startedAt: new Date().toISOString(),
    patchDigest: p.patchDigest,
    receiptDigest: ev.receiptDigest,
    reportDigest: ev.reportDigest,
    candidateDigest: p.receipt.candidateDigest,
    baseCommit: p.baseCommit,
    before: { head, fingerprints: before, indexDigest: indexBefore },
    history: prev && Array.isArray(prev.history) ? prev.history : [],
  };
}

/** Applica la patch, verifica postimmagini e indice, rollback verificato se divergono. */
function executeAndVerify(ctx) {
  const { p, root, patchArg, jfile, journal, head, before, indexBefore } = ctx;
  const ap = gitRaw(root, ['apply', '--whitespace=nowarn', '--', patchArg]);
  if (ap.status !== 0) {
    writeJournal(jfile, { ...journal, state: 'failed', failedAt: new Date().toISOString(), error: ap.stderr });
    return { status: 'FALLITO', evidence: { stderr: ap.stderr }, journal: jfile };
  }
  if (p.hooks.afterGitApply) p.hooks.afterGitApply();
  const after = fingerprints(root, p.scopeFiles);
  const indexAfter = sha256(git(root, ['diff', '--cached', '--binary', '--full-index']));
  const mismatch = p.scopeFiles.filter((f) => after[f.path] !== imageOf(f, 'postimage')).map((f) => f.path);
  if (mismatch.length || indexAfter !== indexBefore) return rollbackApply({ ...ctx, after, indexAfter, mismatch });
  writeJournal(jfile, { ...journal, state: 'applied', appliedAt: new Date().toISOString(), after: { head, fingerprints: after, indexDigest: indexAfter } });
  return { status: 'APPLIED', journal: jfile, evidence: { before, after, indexUnchanged: true } };
}

function rollbackApply({ p, root, patchArg, jfile, journal, indexBefore, after, indexAfter, mismatch }) {
  const rb = gitRaw(root, ['apply', '--reverse', '--whitespace=nowarn', '--', patchArg]);
  const afterRb = fingerprints(root, p.scopeFiles);
  const rolledBack = rb.status === 0 && matchesImage(p.scopeFiles, afterRb, 'preimage');
  writeJournal(jfile, { ...journal, state: 'failed', failedAt: new Date().toISOString(), after: { fingerprints: after, indexDigest: indexAfter }, mismatch, rollback: { attempted: true, verified: rolledBack, fingerprints: afterRb } });
  return { status: 'FALLITO', evidence: { mismatch, indexUnchanged: indexAfter === indexBefore, rollbackVerified: rolledBack }, journal: jfile };
}

module.exports = {
  DEFAULT_LIMITS,
  OUTCOMES,
  freezeCandidate,
  isProtectedPath,
  deriveVerifyCopy,
  confinedSpawnSync,
  writeTestReceipt,
  validateReceipt,
  validateReviewReport,
  signReport,
  loadHostKey,
  reportDigestOf,
  receiptDigestOf,
  applyCandidate,
  acquireRepoLock,
  releaseRepoLock,
  exportCommit: iso.exportCommit,
  digestTree: iso.digestTree,
};

if (require.main === module && process.argv[2] === 'run-confined') {
  runConfinedMain(process.argv[3]);
}
