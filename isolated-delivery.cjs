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
  const secrets = [...candStat.keys()].filter((p) => iso.isSecretPath(p));
  if (secrets.length) throw new Error(`candidato contiene segreti (rifiutato): ${secrets.join(', ')}`);
  for (const [p, st] of candStat) {
    if (st.isFile() && st.nlink > 1) throw new Error(`hardlink rifiutato (nlink=${st.nlink}): ${p}`);
  }
  const changed = [
    ...scope.added.map((p) => ({ path: p, status: 'A' })),
    ...scope.modified.map((p) => ({ path: p, status: 'M' })),
    ...scope.deleted.map((p) => ({ path: p, status: 'D' })),
  ];
  // Solo cambio di bit eseguibile: verifyScope non lo vede (contenuto identico). Registrato come modifica di modo.
  const known = new Set(changed.map((c) => c.path));
  for (const [p, bst] of baseStat) {
    const cst = candStat.get(p);
    if (!cst || known.has(p) || !bst.isFile() || !cst.isFile()) continue;
    if (modeOf(bst) !== modeOf(cst)) {
      if (!pathAllowed(p, allowedWrite)) throw new Error(`candidato fuori perimetro: ${p}`);
      changed.push({ path: p, status: 'M' });
    }
  }
  const prot = protectedViolations(changed.map((c) => c.path), allowedWrite, allowProtected);
  if (prot.length) throw new Error(`file protetto fuori perimetro (serve allowedWrite e allowProtected esatti): ${prot.join(', ')}`);
  changed.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  if (changed.length > lim.maxFiles) throw new Error(`troppi file modificati: ${changed.length} > ${lim.maxFiles}`);
  let total = 0;
  const files = [];
  for (const c of changed) {
    const why = iso.validateRelPath(c.path);
    if (why) throw new Error(`percorso rifiutato (${why}): ${c.path}`);
    const bst = baseStat.get(c.path);
    const cst = candStat.get(c.path);
    for (const [label, st] of [['base', bst], ['candidato', cst]]) {
      if (st && !st.isFile()) throw new Error(`non e un file regolare (${label}): ${c.path}`);
    }
    if (cst) {
      if (cst.size > lim.maxFileBytes) throw new Error(`file troppo grande: ${c.path}`);
      total += cst.size;
    }
    files.push({
      path: c.path,
      status: c.status,
      preimageMode: bst ? modeOf(bst) : null,
      mode: cst ? modeOf(cst) : null,
      preimage: bst ? sha256(fs.readFileSync(path.join(baseDir, ...c.path.split('/')))) : null,
      postimage: cst ? sha256(fs.readFileSync(path.join(candidateDir, ...c.path.split('/')))) : null,
    });
  }
  if (total > lim.maxTotalBytes) throw new Error(`dimensione totale eccessiva: ${total}`);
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

/** Legge una chiave da opts.env (o process.env) e, se assente, da .claude/settings.local.json della radice del progetto. */
function settingFor(opts, key) {
  const env = opts.env || process.env;
  if (typeof env[key] === 'string' && env[key] !== '') return env[key];
  const base = opts.projectDir || process.env.CLAUDE_PROJECT_DIR;
  if (!base) return '';
  try {
    const root = fs.realpathSync.native(base);
    const s = JSON.parse(fs.readFileSync(path.join(root, '.claude', 'settings.local.json'), 'utf8'));
    const v = s && s.env && s.env[key];
    return typeof v === 'string' ? v : '';
  } catch { return ''; }
}

function confinedSpawnSync(command, args = [], opts = {}) {
  const env = opts.env || process.env;
  const backendName = opts.backendName || env.CARONTE_ISOLATION_BACKEND || '';
  const fail = (category, detail) => {
    const error = new Error(`BLOCCATO (${category}): ${detail}`);
    error.code = 'ECARONTE_BLOCCATO';
    error.category = category;
    return { status: null, signal: null, error, stdout: '', stderr: error.message, pid: 0, output: null, blocked: true, category };
  };
  if (!backendName) return fail('backend-mancante', 'nessun backend configurato (CARONTE_ISOLATION_BACKEND)');
  if (!['sandlock', 'mxc', 'fake'].includes(backendName)) return fail('backend-sconosciuto', backendName);
  // fake ammesso solo se il chiamante lo passa esplicitamente (opts.allowFake, da settings scritti da enable --allow-simulated)
  const allowFake = opts.allowFake === true || settingsAllowFake(opts);
  if (backendName === 'fake' && !allowFake) {
    return fail('backend-fake-non-ammesso', 'fake richiede opts.allowFake da settings (enable --allow-simulated)');
  }
  let sandlockBin = '';
  let sandlockSha = '';
  if (backendName === 'sandlock') {
    sandlockBin = settingFor(opts, 'CARONTE_ISOLATION_SANDLOCK_BIN');
    sandlockSha = settingFor(opts, 'CARONTE_ISOLATION_SANDLOCK_SHA256');
    if (!sandlockBin || !sandlockSha) return fail('sandlock-non-fissato', 'rilancia caronte isolate enable per fissare il binario');
  }
  const timeoutMs = Number.isFinite(opts.timeoutMs) && opts.timeoutMs > 0 ? opts.timeoutMs : 30000;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-confined-'));
  const specFile = path.join(dir, 'spec.json');
  try {
    const spec = {
      backendName,
      allowFake,
      sandlockBin,
      sandlockSha256: sandlockSha,
      runId: opts.runId || 'confined',
      attemptId: opts.attemptId || iso.newAttemptId(),
      role: opts.role || 'verifica',
      command,
      args,
      cwd: path.resolve(opts.cwd || process.cwd()),
      timeoutMs,
      envAllow: opts.envAllow || [],
      env: opts.extraEnv || {},
      visibleRoots: opts.visibleRoots || [],
    };
    if (opts.netAllow !== undefined && opts.netAllow !== null) spec.netAllow = opts.netAllow;
    fs.writeFileSync(specFile, JSON.stringify(spec), { mode: 0o600 });
    const hostEnv = {};
    for (const k of ['PATH', 'Path', 'SystemRoot', 'SYSTEMROOT', 'TEMP', 'TMP', 'TMPDIR']) if (env[k] !== undefined) hostEnv[k] = env[k];
    const r = spawnSync(process.execPath, [__filename, 'run-confined', specFile], {
      encoding: 'utf8', timeout: timeoutMs + 15000, windowsHide: true, env: hostEnv, maxBuffer: 16 * 1024 * 1024,
    });
    if (r.error) return fail('runner-fallito', r.error.code || r.error.message);
    let res;
    try { res = JSON.parse(String(r.stdout || '').trim().split('\n').pop()); } catch {
      return fail('runner-fallito', `risposta non valida (exit ${r.status}): ${String(r.stderr || '').slice(0, 200)}`);
    }
    if (res.status === 'BLOCCATO') return fail(res.category || 'bloccato', res.detail || '');
    if (res.status === 'TIMEOUT') {
      const error = new Error('spawnSync ETIMEDOUT');
      error.code = 'ETIMEDOUT';
      return { status: null, signal: 'SIGTERM', error, stdout: res.stdout || '', stderr: res.stderr || '', pid: res.pid || 0, output: null };
    }
    if (res.status === 'OUTPUT_LIMIT' || res.status === 'ANNULLATO') {
      const error = new Error(`spawnSync ${res.status}`);
      error.code = res.status === 'OUTPUT_LIMIT' ? 'ENOBUFS' : 'ECANCELED';
      return { status: null, signal: 'SIGKILL', error, stdout: res.stdout || '', stderr: res.stderr || '', pid: res.pid || 0, output: null };
    }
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
function validateReceipt(receipt, { expectedCandidateDigest, expectedPatchDigest, key, allowSimulated = false, expectedRunId } = {}) {
  const reasons = [];
  if (!receipt || typeof receipt !== 'object') return { valid: false, reasons: ['ricevuta assente'] };
  if (expectedRunId !== undefined && receipt.runId !== expectedRunId) reasons.push('runId diverso da quello atteso');
  if (receipt.kind !== 'caronte-test-receipt' || receipt.producer !== 'host') reasons.push('ricevuta non prodotta dall\'host');
  if (!ID_RE.test(String(receipt.runId)) || !ID_RE.test(String(receipt.attemptId))) reasons.push('runId/attemptId non validi');
  if (!signatureOk(key, receipt)) reasons.push('firma ricevuta non valida o chiave host mancante');
  if (receipt.receiptDigest !== receiptDigestOf(receipt)) reasons.push('ricevuta alterata');
  if (!HEX64.test(String(expectedCandidateDigest)) || receipt.candidateDigest !== expectedCandidateDigest) reasons.push('digest del candidato diverso');
  if (!HEX64.test(String(expectedPatchDigest)) || receipt.patchDigest !== expectedPatchDigest) reasons.push('digest della patch diverso');
  if (receipt.ok !== true) reasons.push('esito non ok');
  if (receipt.simulated === true && allowSimulated !== true) reasons.push('ricevuta-simulata: backend simulato non ammesso');
  if (!Array.isArray(receipt.tests) || receipt.tests.length === 0) reasons.push('nessun test registrato');
  else {
    for (const t of receipt.tests) {
      if (!t || typeof t !== 'object' || !t.id) { reasons.push('test non valido'); continue; }
      if (t.status !== 'passed') reasons.push(`test non superato: ${t.id}`);
      if (t.expectMatch !== false && !(Number.isInteger(t.ran) && t.ran > 0)) reasons.push(`zero test eseguiti: ${t.id}`);
    }
  }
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

/** criteriaIds: dal piano/orchestratore, mai dal report. Vuoti => report non valido. key: se fornita, firma obbligatoria. */
function validateReviewReport(report, { patchDigest, candidateDigest, criteriaIds = [], key } = {}) {
  const reasons = [];
  if (!report || typeof report !== 'object') return { valid: false, approved: false, reasons: ['report assente'] };
  if (!signatureOk(key, report)) reasons.push('firma report non valida o chiave mancante');
  if (!HEX64.test(String(patchDigest)) || !HEX64.test(String(candidateDigest))) reasons.push('digest attesi non validi');
  if (!Array.isArray(criteriaIds) || criteriaIds.length === 0) reasons.push('criteri attesi assenti');
  if (report.patchDigest !== patchDigest) reasons.push('patchDigest diverso');
  if (report.candidateDigest !== candidateDigest) reasons.push('candidateDigest diverso');
  if (!OUTCOMES.includes(report.verdict)) reasons.push('verdict non valido');
  if (!Array.isArray(report.criteria)) reasons.push('criteri mancanti');
  else {
    if (report.criteria.length === 0) reasons.push('nessun criterio valutato');
    const known = new Set(Array.isArray(criteriaIds) ? criteriaIds : []);
    const seen = new Set();
    for (const c of report.criteria) {
      if (!c || typeof c !== 'object' || typeof c.id !== 'string') { reasons.push('criterio non valido'); continue; }
      if (!known.has(c.id)) reasons.push(`criterio sconosciuto: ${c.id}`);
      if (seen.has(c.id)) reasons.push(`criterio duplicato: ${c.id}`);
      seen.add(c.id);
      if (!OUTCOMES.includes(c.outcome)) reasons.push(`esito non valido: ${c.id}`);
    }
    for (const id of known) if (!seen.has(id)) reasons.push(`criterio non coperto: ${id}`);
    if (report.verdict === 'APPROVATO' && report.criteria.some((c) => c && c.outcome !== 'APPROVATO')) {
      reasons.push('verdict APPROVATO con criteri non approvati');
    }
  }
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

function acquireRepoLock(gitDir) {
  const file = path.join(gitDir, 'caronte-isolation-apply.lock');
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const fd = fs.openSync(file, 'wx', 0o600);
      fs.writeSync(fd, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
      fs.closeSync(fd);
      return { ok: true, file };
    } catch (e) {
      if (e.code !== 'EEXIST') return { ok: false, detail: e.message };
      let holder = null;
      try { holder = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* lock illeggibile: trattato come occupato */ }
      const age = holder && holder.at ? Date.now() - Date.parse(holder.at) : NaN;
      if (holder && !pidAlive(holder.pid) && Number.isFinite(age) && age > LOCK_STALE_MS && attempt === 0) {
        const stale = `${file}.stale-${process.pid}-${crypto.randomBytes(6).toString('hex')}`;
        let moved = false;
        try { fs.renameSync(file, stale); moved = true; } catch { /* conteso: riprova senza cancellare */ }
        if (moved) {
          let same = false;
          try { const h2 = JSON.parse(fs.readFileSync(stale, 'utf8')); same = h2.pid === holder.pid && h2.at === holder.at; } catch { /* illeggibile */ }
          if (same) { try { fs.unlinkSync(stale); } catch { /* best effort */ } } else {
            // era un lock nuovo: ripristino se possibile, altrimenti occupato
            try { fs.linkSync(stale, file); fs.unlinkSync(stale); } catch { try { fs.unlinkSync(stale); } catch { /* */ } }
            return { ok: false, detail: 'lock occupato', category: 'lock-attivo', holder, file };
          }
        }
        continue;
      }
      return { ok: false, detail: 'lock occupato', category: 'lock-attivo', holder, file };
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
function applyCandidate({ repoRoot, patchFile, patchDigest, expectedCandidateDigest, criteriaIds, stateDir, baseCommit, scopeFiles, receipt, report, confirm, journalDir, allowedWrite = [], allowProtected = [], allowSimulated = false, hooks = {} } = {}) {
  if (confirm !== true) return applyBlocked('conferma-mancante', 'apply richiede confirm === true', {}, 'confermare esplicitamente');
  if (!repoRoot || !patchFile || !journalDir || !Array.isArray(scopeFiles)) return applyBlocked('parametri-non-validi', 'repoRoot, patchFile, journalDir, scopeFiles obbligatori');
  if (scopeFiles.length > 0 && (!Array.isArray(allowedWrite) || allowedWrite.length === 0)) return applyBlocked('parametri-non-validi', 'allowedWrite vuoto: perimetro di scrittura obbligatorio');
  if (!stateDir) return applyBlocked('chiave-host-mancante', 'stateDir obbligatorio');
  {
    const prot = protectedViolations(scopeFiles.map((f) => f.path), allowedWrite, allowProtected);
    if (prot.length) return applyBlocked('percorso-protetto', prot.join(', '), { protectedPaths: prot }, 'serve allowedWrite e allowProtected con percorso esatto');
  }
  const hostKey = loadHostKey(stateDir);
  if (!hostKey) return applyBlocked('chiave-host-mancante', 'host.key assente o non valida');
  let root;
  try { root = fs.realpathSync.native(repoRoot); } catch (e) { return applyBlocked('repo-non-valido', e.message); }
  const top = gitRaw(root, ['rev-parse', '--show-toplevel']);
  const gdir = gitRaw(root, ['rev-parse', '--absolute-git-dir']);
  if (top.status !== 0 || gdir.status !== 0) return applyBlocked('repo-non-valido', 'non e un repository git');
  const canon = (p) => { const r = fs.realpathSync.native(p.toString('utf8').trim()); return process.platform === 'win32' ? r.toLowerCase() : r; };
  if (canon(top.stdout) !== (process.platform === 'win32' ? root.toLowerCase() : root)) return applyBlocked('repo-non-valido', 'repoRoot non e la radice del repository');
  const gitDir = fs.realpathSync.native(gdir.stdout.toString('utf8').trim());

  const lock = acquireRepoLock(gitDir);
  if (!lock.ok) return applyBlocked(lock.category || 'lock-occupato', lock.detail, { holder: lock.holder || null }, 'attendere la fine dell\'apply concorrente');
  try {
    if (hooks.afterLock) hooks.afterLock();
    // ---- evidenza: patch, ricevuta, report
    let patchBuf;
    try { patchBuf = fs.readFileSync(patchFile); } catch (e) { return applyBlocked('patch-illeggibile', e.message); }
    if (!HEX64.test(String(patchDigest)) || sha256(patchBuf) !== patchDigest) return applyBlocked('patch-digest-diverso', 'la patch non corrisponde al digest congelato');
    if (!receipt) return applyBlocked('ricevuta-non-valida', 'ricevuta assente');
    const rv = validateReceipt(receipt, { expectedCandidateDigest, expectedPatchDigest: patchDigest, key: hostKey, allowSimulated });
    if (!rv.valid) return applyBlocked(receipt.simulated === true && allowSimulated !== true ? 'ricevuta-simulata' : 'ricevuta-non-valida', rv.reasons.join('; '), { reasons: rv.reasons });
    const rp = validateReviewReport(report, { patchDigest, candidateDigest: expectedCandidateDigest, criteriaIds, key: hostKey });
    if (!rp.approved) return applyBlocked('report-non-approvato', rp.reasons.join('; ') || `verdict ${report && report.verdict}`, { reasons: rp.reasons });
    const receiptDigest = receipt.receiptDigest;
    const reportDigest = reportDigestOf(report);

    // ---- replay / stato precedente
    if (!ID_RE.test(String(receipt.runId)) || !ID_RE.test(String(receipt.attemptId))) return applyBlocked('id-non-validi', 'runId/attemptId non validi');
    const jdir = path.resolve(journalDir);
    const jfile = path.resolve(jdir, `apply-${receipt.runId}-${receipt.attemptId}.json`);
    if (!jfile.startsWith(jdir.endsWith(path.sep) ? jdir : jdir + path.sep)) return applyBlocked('journal-fuori-cartella', 'percorso del journal fuori da journalDir');
    fs.mkdirSync(jdir, { recursive: true, mode: 0o700 });
    let journal = null;
    try { journal = JSON.parse(fs.readFileSync(jfile, 'utf8')); } catch { /* nessun journal */ }
    if (journal && journal.state === 'applied' && journal.patchDigest === patchDigest) {
      return { status: 'NOOP', replay: true, journal: jfile, evidence: { appliedAt: journal.appliedAt } };
    }

    // Copia privata: la stessa patchBuf verificata dal digest e quella usata da numstat, check, apply e rollback.
    const privDir = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-apply-'));
    const patchArg = path.join(privDir, 'patch.diff');
    fs.writeFileSync(patchArg, patchBuf, { mode: 0o600 });
    try {
    const check = () => gitRaw(root, ['apply', '--check', '--whitespace=nowarn', '--', patchArg]);

    const head = git(root, ['rev-parse', 'HEAD']).toString('utf8').trim();
    const indexBefore = sha256(git(root, ['diff', '--cached', '--binary', '--full-index']));
    if (journal && journal.state === 'started') {
      // interruzione precedente: decisione basata sui contenuti, mai alla cieca
      const nowFp = fingerprints(root, scopeFiles);
      const atPre = scopeFiles.every((f) => nowFp[f.path] === (f.preimage === undefined ? null : f.preimage));
      const atPost = scopeFiles.every((f) => nowFp[f.path] === (f.postimage === undefined ? null : f.postimage));
      if (atPost && !atPre) {
        writeJournal(jfile, { ...journal, state: 'applied', appliedAt: new Date().toISOString(), recovered: true, after: { head, fingerprints: nowFp, indexDigest: indexBefore } });
        return { status: 'RECOVERED', replay: true, journal: jfile, evidence: { fingerprints: nowFp } };
      }
      if (!atPre) {
        return applyBlocked('stato-ambiguo', 'apply interrotto: i contenuti non sono ne preimage ne postimage', { journal: jfile, fingerprints: nowFp },
          'decisione esplicita richiesta: ispezionare i file in scope');
      }
      // atPre: nulla applicato, si puo ripartire
    }

    if (head !== baseCommit) return applyBlocked('head-cambiato', `HEAD ${head} != base ${baseCommit}`, { expected: baseCommit, actual: head }, 'ricreare il candidato sulla nuova base');
    const before = fingerprints(root, scopeFiles);
    const conflicts = scopeFiles.filter((f) => before[f.path] !== (f.preimage === undefined ? null : f.preimage)).map((f) => f.path);
    if (conflicts.length) return applyBlocked('conflitto', `file in scope modificati dopo la base: ${conflicts.join(', ')}`, { conflicts, fingerprints: before }, 'risolvere il conflitto e rigenerare il candidato');

    const names = gitRaw(root, ['apply', '--numstat', '-z', '--', patchArg]);
    if (names.status !== 0) return applyBlocked('patch-non-valida', names.stderr);
    const touched = names.stdout.toString('utf8').split('\0').filter(Boolean).map((l) => l.split('\t').slice(2).join('\t'));
    const allowed = new Set(scopeFiles.map((f) => f.path));
    const outside = touched.filter((p) => !allowed.has(p));
    if (outside.length) return applyBlocked('patch-fuori-scope', outside.join(', '), { outside });
    const protTouched = protectedViolations(touched, allowedWrite, allowProtected);
    if (protTouched.length) return applyBlocked('percorso-protetto', protTouched.join(', '), { protectedPaths: protTouched });
    const chk = check();
    if (chk.status !== 0) return applyBlocked('conflitto', `git apply --check fallito: ${chk.stderr}`, { stderr: chk.stderr });

    const history = journal && Array.isArray(journal.history) ? journal.history : [];
    const startedAt = new Date().toISOString();
    journal = {
      schemaVersion: iso.SCHEMA_VERSION,
      runId: receipt.runId,
      attemptId: receipt.attemptId,
      state: 'started',
      startedAt,
      patchDigest,
      receiptDigest,
      reportDigest,
      candidateDigest: receipt.candidateDigest,
      baseCommit,
      before: { head, fingerprints: before, indexDigest: indexBefore },
      history,
    };
    writeJournal(jfile, journal);
    if (hooks.afterStarted) hooks.afterStarted();
    const ap = gitRaw(root, ['apply', '--whitespace=nowarn', '--', patchArg]);
    if (ap.status !== 0) {
      writeJournal(jfile, { ...journal, state: 'failed', failedAt: new Date().toISOString(), error: ap.stderr });
      return { status: 'FALLITO', evidence: { stderr: ap.stderr }, journal: jfile };
    }
    if (hooks.afterGitApply) hooks.afterGitApply();
    const after = fingerprints(root, scopeFiles);
    const indexAfter = sha256(git(root, ['diff', '--cached', '--binary', '--full-index']));
    const mismatch = scopeFiles.filter((f) => after[f.path] !== (f.postimage === undefined ? null : f.postimage)).map((f) => f.path);
    if (mismatch.length || indexAfter !== indexBefore) {
      const rb = gitRaw(root, ['apply', '--reverse', '--whitespace=nowarn', '--', patchArg]);
      const afterRb = fingerprints(root, scopeFiles);
      const rolledBack = rb.status === 0 && scopeFiles.every((f) => afterRb[f.path] === (f.preimage === undefined ? null : f.preimage));
      writeJournal(jfile, { ...journal, state: 'failed', failedAt: new Date().toISOString(), after: { fingerprints: after, indexDigest: indexAfter }, mismatch, rollback: { attempted: true, verified: rolledBack, fingerprints: afterRb } });
      return { status: 'FALLITO', evidence: { mismatch, indexUnchanged: indexAfter === indexBefore, rollbackVerified: rolledBack }, journal: jfile };
    }
    writeJournal(jfile, { ...journal, state: 'applied', appliedAt: new Date().toISOString(), after: { head, fingerprints: after, indexDigest: indexAfter } });
    return { status: 'APPLIED', journal: jfile, evidence: { before, after, indexUnchanged: true } };
    } finally {
      fs.rmSync(privDir, { recursive: true, force: true });
    }
  } finally {
    releaseRepoLock(lock);
  }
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
