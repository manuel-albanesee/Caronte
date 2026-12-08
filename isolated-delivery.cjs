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

function gitRaw(cwd, args, { input, env } = {}) {
  const r = spawnSync('git', ['-c', 'core.autocrlf=false', '-c', 'core.safecrlf=false', '-c', 'core.quotepath=false',
    '-c', 'core.fsmonitor=false', ...args], {
    cwd,
    input,
    maxBuffer: 512 * 1024 * 1024,
    windowsHide: true,
    env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: emptyGitConfig(), LC_ALL: 'C', ...(env || {}) },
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
function freezeCandidate({ baseDir, candidateDir, allowedWrite = [], limits = {} } = {}) {
  if (!baseDir || !candidateDir) throw new Error('freezeCandidate: baseDir e candidateDir obbligatori');
  const lim = { ...DEFAULT_LIMITS, ...limits };
  const scope = iso.verifyScope(baseDir, candidateDir, allowedWrite);
  if (!scope.ok) throw new Error(`candidato fuori perimetro: ${scope.violations.join(', ')}`);
  const baseStat = listRegular(baseDir);
  const candStat = listRegular(candidateDir);
  const changed = [
    ...scope.added.map((p) => ({ path: p, status: 'A' })),
    ...scope.modified.map((p) => ({ path: p, status: 'M' })),
    ...scope.deleted.map((p) => ({ path: p, status: 'D' })),
  ].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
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
  // File con solo cambio di bit eseguibile: verifyScope non lo vede (contenuto identico); ignorato per scelta.

  const patch = buildPatch(baseDir, candidateDir, files);
  return {
    candidateDigest: iso.digestTree(candidateDir),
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
  if (backendName === 'fake' && env.CARONTE_ISOLATION_ALLOW_FAKE !== '1') {
    return fail('backend-fake-non-ammesso', 'fake richiede CARONTE_ISOLATION_ALLOW_FAKE=1');
  }
  const timeoutMs = Number.isFinite(opts.timeoutMs) && opts.timeoutMs > 0 ? opts.timeoutMs : 30000;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-confined-'));
  const specFile = path.join(dir, 'spec.json');
  try {
    const spec = {
      backendName,
      allowFake: env.CARONTE_ISOLATION_ALLOW_FAKE === '1',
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
    };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function backendFor(name, allowFake) {
  if (name === 'sandlock') return iso.createSandlockAdapter();
  if (name === 'mxc') return iso.createMxcAdapter();
  if (name === 'fake' && allowFake) return iso.createFakeBackend();
  return null;
}

function runConfinedMain(specFile) {
  let out;
  try {
    const spec = JSON.parse(fs.readFileSync(specFile, 'utf8'));
    const backend = backendFor(spec.backendName, spec.allowFake === true);
    if (!backend) {
      out = iso.blocked({ role: 'launcher', phase: 'probe', category: 'backend-mancante', detail: String(spec.backendName), next: 'configurare un backend' });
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

function receiptDigestOf(receipt) {
  const { receiptDigest, ...rest } = receipt;
  return sha256(iso.canonicalJson(rest));
}

function writeTestReceipt(stateDir, { runId, attemptId, candidateDigest, patchDigest, policyDigest, tests, ok } = {}) {
  if (!ID_RE.test(String(runId)) || !ID_RE.test(String(attemptId))) throw new Error('runId/attemptId non validi');
  for (const [k, v] of Object.entries({ candidateDigest, patchDigest })) if (!HEX64.test(String(v))) throw new Error(`ricevuta: ${k} non valido`);
  if (!Array.isArray(tests)) throw new Error('ricevuta: tests deve essere un array');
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
    createdAt: new Date().toISOString(),
  };
  receipt.receiptDigest = receiptDigestOf(receipt);
  fs.mkdirSync(stateDir, { recursive: true, mode: 0o700 });
  const file = path.join(stateDir, `receipt-${runId}-${attemptId}.json`);
  fs.writeFileSync(file, JSON.stringify(receipt, null, 2), { mode: 0o600 });
  return { file, receipt };
}

/** Test: {id, status:'passed'|'failed', ran:number, expectMatch?:boolean}. Zero test eseguiti dove previsti => non valida. */
function validateReceipt(receipt, currentCandidateDigest) {
  const reasons = [];
  if (!receipt || typeof receipt !== 'object') return { valid: false, reasons: ['ricevuta assente'] };
  if (receipt.kind !== 'caronte-test-receipt' || receipt.producer !== 'host') reasons.push('ricevuta non prodotta dall\'host');
  if (receipt.receiptDigest !== receiptDigestOf(receipt)) reasons.push('ricevuta alterata');
  if (!HEX64.test(String(currentCandidateDigest)) || receipt.candidateDigest !== currentCandidateDigest) reasons.push('digest del candidato diverso');
  if (receipt.ok !== true) reasons.push('esito non ok');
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

function reportDigestOf(report) { return sha256(iso.canonicalJson(report)); }

function validateReviewReport(report, { patchDigest, candidateDigest, criteriaIds = [] } = {}) {
  const reasons = [];
  if (!report || typeof report !== 'object') return { valid: false, approved: false, reasons: ['report assente'] };
  if (report.patchDigest !== patchDigest) reasons.push('patchDigest diverso');
  if (report.candidateDigest !== candidateDigest) reasons.push('candidateDigest diverso');
  if (!OUTCOMES.includes(report.verdict)) reasons.push('verdict non valido');
  if (!Array.isArray(report.criteria)) reasons.push('criteri mancanti');
  else {
    const known = new Set(criteriaIds);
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
      if (holder && !pidAlive(holder.pid) && attempt === 0) {
        try { fs.unlinkSync(file); } catch { /* conteso */ }
        continue;
      }
      return { ok: false, detail: 'lock occupato', holder, file };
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

function applyCandidate({ repoRoot, patchFile, patchDigest, baseCommit, scopeFiles, receipt, report, confirm, journalDir, hooks = {} } = {}) {
  if (confirm !== true) return applyBlocked('conferma-mancante', 'apply richiede confirm === true', {}, 'confermare esplicitamente');
  if (!repoRoot || !patchFile || !journalDir || !Array.isArray(scopeFiles)) return applyBlocked('parametri-non-validi', 'repoRoot, patchFile, journalDir, scopeFiles obbligatori');
  let root;
  try { root = fs.realpathSync.native(repoRoot); } catch (e) { return applyBlocked('repo-non-valido', e.message); }
  const top = gitRaw(root, ['rev-parse', '--show-toplevel']);
  const gdir = gitRaw(root, ['rev-parse', '--absolute-git-dir']);
  if (top.status !== 0 || gdir.status !== 0) return applyBlocked('repo-non-valido', 'non e un repository git');
  const canon = (p) => { const r = fs.realpathSync.native(p.toString('utf8').trim()); return process.platform === 'win32' ? r.toLowerCase() : r; };
  if (canon(top.stdout) !== (process.platform === 'win32' ? root.toLowerCase() : root)) return applyBlocked('repo-non-valido', 'repoRoot non e la radice del repository');
  const gitDir = fs.realpathSync.native(gdir.stdout.toString('utf8').trim());

  const lock = acquireRepoLock(gitDir);
  if (!lock.ok) return applyBlocked('lock-occupato', lock.detail, { holder: lock.holder || null }, 'attendere la fine dell\'apply concorrente');
  try {
    if (hooks.afterLock) hooks.afterLock();
    // ---- evidenza: patch, ricevuta, report
    let patchBuf;
    try { patchBuf = fs.readFileSync(patchFile); } catch (e) { return applyBlocked('patch-illeggibile', e.message); }
    if (!HEX64.test(String(patchDigest)) || sha256(patchBuf) !== patchDigest) return applyBlocked('patch-digest-diverso', 'la patch non corrisponde al digest congelato');
    if (!receipt || !receipt.candidateDigest) return applyBlocked('ricevuta-non-valida', 'ricevuta assente');
    const rv = validateReceipt(receipt, receipt.candidateDigest);
    if (!rv.valid) return applyBlocked('ricevuta-non-valida', rv.reasons.join('; '), { reasons: rv.reasons });
    if (receipt.patchDigest !== patchDigest) return applyBlocked('ricevuta-non-valida', 'ricevuta associata a un\'altra patch');
    const criteriaIds = report && Array.isArray(report.criteria) ? report.criteria.map((c) => c && c.id).filter(Boolean) : [];
    const rp = validateReviewReport(report, { patchDigest, candidateDigest: receipt.candidateDigest, criteriaIds });
    if (!rp.approved) return applyBlocked('report-non-approvato', rp.reasons.join('; ') || `verdict ${report && report.verdict}`, { reasons: rp.reasons });
    const receiptDigest = receipt.receiptDigest;
    const reportDigest = reportDigestOf(report);

    // ---- replay / stato precedente
    fs.mkdirSync(journalDir, { recursive: true, mode: 0o700 });
    const jfile = path.join(journalDir, `apply-${receipt.runId}-${receipt.attemptId}.json`);
    let journal = null;
    try { journal = JSON.parse(fs.readFileSync(jfile, 'utf8')); } catch { /* nessun journal */ }
    if (journal && journal.state === 'applied' && journal.patchDigest === patchDigest) {
      return { status: 'NOOP', replay: true, journal: jfile, evidence: { appliedAt: journal.appliedAt } };
    }

    const patchArg = path.resolve(patchFile);
    const check = () => gitRaw(root, ['apply', '--check', '--whitespace=nowarn', '--', patchArg]);
    const checkReverse = () => gitRaw(root, ['apply', '--check', '--reverse', '--whitespace=nowarn', '--', patchArg]);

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
      writeJournal(jfile, { ...journal, state: 'failed', failedAt: new Date().toISOString(), after: { fingerprints: after, indexDigest: indexAfter }, mismatch });
      return { status: 'FALLITO', evidence: { mismatch, indexUnchanged: indexAfter === indexBefore }, journal: jfile };
    }
    writeJournal(jfile, { ...journal, state: 'applied', appliedAt: new Date().toISOString(), after: { head, fingerprints: after, indexDigest: indexAfter } });
    return { status: 'APPLIED', journal: jfile, evidence: { before, after, indexUnchanged: true } };
  } finally {
    releaseRepoLock(lock);
  }
}

module.exports = {
  DEFAULT_LIMITS,
  OUTCOMES,
  freezeCandidate,
  deriveVerifyCopy,
  confinedSpawnSync,
  writeTestReceipt,
  validateReceipt,
  validateReviewReport,
  reportDigestOf,
  applyCandidate,
  acquireRepoLock,
  releaseRepoLock,
};

if (require.main === module && process.argv[2] === 'run-confined') {
  runConfinedMain(process.argv[3]);
}
