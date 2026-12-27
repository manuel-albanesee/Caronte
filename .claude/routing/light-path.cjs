'use strict';
// Percorso leggero: gate delle deleghe di scrittura piccole, debito di qualita e sua chiusura.
// Stato in <git-dir>/claude-routing-work/<id>/ (stesso albero di delivery.cjs).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const qr = require('./quality-receipt.cjs');
const icm = require('./icm.cjs');
const { RUNNER_NAMES, testFileOf } = require('./runners.cjs');

const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TOOLS = ['crapper', 'dryer', 'mutator'];
const HEX64 = /^[0-9a-f]{64}$/;
const PATH_RE = /(?:[\w.-]+\/)*[\w-]+\.[A-Za-z][A-Za-z0-9]{0,4}\b/g;
const USAGE = 'Uso: light-path.cjs status | close <id> | settle <id>';

const deny = (message) => Object.assign(new Error(message), { reason: 'icm_gate' });
const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');

function git(root, args, env) {
  const r = spawnSync('git', ['--literal-pathspecs', ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, ...env } });
  if (r.status !== 0) throw new Error('git ' + args[0] + ': ' + (r.stderr || '').trim());
  return r.stdout;
}
// La directory Git di una radice non cambia durante il processo: una sola chiamata a git per radice.
const workRoots = new Map();
function workRoot(root) {
  if (!workRoots.has(root)) workRoots.set(root, path.join(git(root, ['rev-parse', '--absolute-git-dir']).trim(), 'claude-routing-work'));
  return workRoots.get(root);
}
const dirOf = (root, id) => path.join(workRoot(root), id);
const stateFile = (root, id, name) => path.join(dirOf(root, id), name);
const has = (root, id, name) => fs.existsSync(stateFile(root, id, name));

function readJson(file) {
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
}
const state = (root, id, name) => readJson(stateFile(root, id, name));
const textOf = (data) => JSON.stringify(data, null, 2) + '\n';
function save(root, id, name, data) {
  const dir = dirOf(root, id), file = path.join(dir, name), tmp = file + '.' + crypto.randomUUID() + '.tmp';
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(tmp, textOf(data));
  fs.renameSync(tmp, file);
  return data;
}
function ids(root) {
  const dir = workRoot(root);
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => ID_PATTERN.test(n)).sort() : [];
}
function validId(id, make = (m) => new Error(m)) {
  if (!ID_PATTERN.test(String(id))) throw make('ID non valido: ' + id);
  return id;
}
function treeOf(root, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'light-path-index-'));
  try {
    const env = { GIT_INDEX_FILE: path.join(dir, 'index') };
    git(root, ['read-tree', '--empty'], env);
    const existing = files.filter((f) => fs.existsSync(path.join(root, f)));
    if (existing.length) git(root, ['add', '-f', '--', ...existing], env);
    return git(root, ['write-tree'], env).trim();
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
}

// ---- classificazione dei file e dell'obiettivo
const extOf = (f) => path.extname(f).toLowerCase();
const isTest = (f) => qr.TEST_PATTERN.test(f);
const isCodeFile = (f) => (qr.SUPPORTED.has(extOf(f)) || extOf(f) === '.cs') && !isTest(f);

function classify(policy, objective) {
  const t = policy.largeTask, text = String(objective);
  const word = t.keywords.find((k) => text.toLowerCase().includes(k.toLowerCase()));
  if (word) return { size: 'large', why: word };
  const paths = new Set(text.match(PATH_RE) || []);
  if (paths.size >= t.minPaths) return { size: 'large', why: paths.size + ' percorsi' };
  if (text.length >= t.minLength) return { size: 'large', why: 'lunghezza' };
  return { size: 'normal', why: '' };
}

// ---- marker di chiusura: contano solo se ben formati; un file presente ma malformato non chiude nulla
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const FIELD = {
  text: (v) => typeof v === 'string' && v !== '',
  hex: (v) => HEX64.test(String(v)),
  date: (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v)),
  list: (v) => Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'string'),
  icm: (v) => v === 'icm',
  ok: (v) => v === 'ok',
  why: (v) => v === 'deleted' || v === 'baseline',
};
const SETTLED_V1 = { esito: 'icm', manifest: 'text', stage: 'text', receiptSha256: 'hex', at: 'date' };
const SETTLED_V2 = {
  ...SETTLED_V1,
  'scope.debt': 'text', 'scope.owner': 'text', 'scope.root': 'text', 'scope.base': 'text', 'scope.files': 'list', 'scope.tests': 'list', 'scope.stageDir': 'text',
  'attempt.transferredSha256': 'hex', 'attempt.icmAt': 'date',
  'artifacts.quality': 'hex', 'artifacts.review': 'hex', 'artifacts.icmReceipt': 'hex', 'artifacts.policy': 'hex',
};
const valueAt = (data, key) => key.split('.').reduce((v, k) => (isObj(v) ? v[k] : undefined), data);
const badField = (data, shape) => {
  const key = Object.keys(shape).find((k) => !FIELD[shape[k]](valueAt(data, k)));
  return key ? 'campo ' + key + ' mancante o di tipo errato' : null;
};
function supersededReason(data, root, id) {
  if (!ID_PATTERN.test(String(data.by)) || data.by === id) return 'campo by mancante o di tipo errato';
  const light = state(root, data.by, 'light.json');
  return light && light.remediates === id ? null : 'il piano ' + data.by + ' non è un rimedio di questo debito';
}
function settledReason(data, root, id) {
  if (data.version === undefined) return badField(data, SETTLED_V1);
  if (data.version !== 2) return 'versione ' + data.version + ' non supportata';
  const bad = badField(data, SETTLED_V2);
  if (bad) return bad;
  const t = state(root, id, 'transferred.json');
  const same = data.scope.debt === id && t && t.manifest === data.manifest && t.stage === data.stage;
  return same ? null : 'scope di un altro debito';
}
const MARKER_REASON = {
  'quality-ok.json': (data) => badField(data, { esito: 'ok', sha: 'hex' }),
  'void.json': (data) => badField(data, { reason: 'why' }),
  'superseded.json': supersededReason,
  'settled.json': settledReason,
};
// { ok, data, reason }: reason spiega perché un marker presente non vale.
function readMarker(root, id, name) {
  if (!has(root, id, name)) return { ok: false, data: null, reason: null };
  let data = null;
  try { data = state(root, id, name); } catch { /* non JSON: motivo sotto */ }
  const reason = isObj(data) ? MARKER_REASON[name](data, root, id) : 'JSON non valido';
  return { ok: reason === null, data, reason };
}
const markerOk = (root, id, name) => readMarker(root, id, name).ok;
const isClosed = (root, id) => Object.keys(MARKER_REASON).some((name) => markerOk(root, id, name));
function markerProblems(root) {
  return ids(root).flatMap((id) => Object.keys(MARKER_REASON).flatMap((name) => {
    const { reason } = readMarker(root, id, name);
    return reason ? [id + '/' + name + ': marker malformato (' + reason + '); il debito non è considerato chiuso.'] : [];
  }));
}

// ---- debito
const hasReview = (root, id) => has(root, id, 'review.json');
const transferOwner = (root, id) => chain(root, id).find((m) => has(root, m, 'transferred.json') && !markerOk(root, m, 'settled.json'));
function chain(root, id) {
  const out = [];
  for (let c = id; c && !out.includes(c); c = (state(root, c, 'light.json') || {}).remediates) out.push(c);
  return out;
}
const rootOf = (root, id) => chain(root, id).slice(-1)[0];
const baselineOf = (root, id) => (state(root, rootOf(root, id), 'plan.json') || {}).baseline;
function allCode(root, id) {
  const files = chain(root, id).flatMap((m) => ((state(root, m, 'plan.json') || {}).files || []).filter(isCodeFile));
  return [...new Set(files)].sort();
}
function diffFiles(root, base, files) {
  return files.filter((f) => isCodeFile(f) && fs.existsSync(path.join(root, f)) && qr.differs(root, base, f));
}
const codeFilesOf = (root, id) => diffFiles(root, baselineOf(root, id), allCode(root, id));
const writeVoid = (root, id, reason) => { save(root, id, 'void.json', { reason }); return 'closed'; };

// Esito di un piano con light.json: closed | none | pending | debt. Scrive solo con la review di consegna.
function ownerVerdict(root, id, reviewed) {
  const all = allCode(root, id);
  if (!all.length) return 'none';
  const files = codeFilesOf(root, id);
  if (!reviewed) return files.length ? 'debt' : 'none';
  if (!all.some((f) => fs.existsSync(path.join(root, f)))) return writeVoid(root, id, 'deleted');
  return files.length ? 'debt' : writeVoid(root, id, 'baseline');
}
const isOpenVerdict = (v) => v === 'debt' || v === 'pending';
function verdictOf(root, id, memo) {
  if (!memo.has(id)) {
    memo.set(id, 'none');
    memo.set(id, computeVerdict(root, id, memo));
  }
  return memo.get(id);
}
function computeVerdict(root, id, memo) {
  const light = state(root, id, 'light.json');
  if (!light) return 'none';
  if (isClosed(root, id)) return 'closed';
  const parent = light.remediates, parentOpen = Boolean(parent) && isOpenVerdict(verdictOf(root, parent, memo));
  if (!hasReview(root, id)) return parentOpen ? 'pending' : ownerVerdict(root, id, false);
  if (state(root, id, 'review.json').diff !== 'present') return 'none';
  if (parentOpen) {
    save(root, parent, 'superseded.json', { by: id });
    memo.set(parent, 'closed');
  }
  return ownerVerdict(root, id, true);
}
function debtOf(root, id) {
  const owner = transferOwner(root, id);
  const remediates = state(root, id, 'light.json').remediates;
  return {
    id,
    codeFiles: codeFilesOf(root, id),
    allCode: allCode(root, id),
    baseline: baselineOf(root, id),
    ...(remediates ? { remediates } : {}),
    ...(owner ? { transferred: state(root, owner, 'transferred.json') } : {}),
  };
}
function openDebts(root) {
  const memo = new Map();
  const all = ids(root);
  for (const id of all) verdictOf(root, id, memo);
  return all.filter((id) => memo.get(id) === 'debt').map((id) => debtOf(root, id));
}
const debt = (root) => openDebts(root)[0] || null;
function voidDebt(root, id) {
  validId(id);
  const before = markerOk(root, id, 'void.json');
  verdictOf(root, id, new Map());
  return !before && markerOk(root, id, 'void.json');
}

// ---- settle: debito trasferito a una fase ICM, chiuso solo rieseguendo il controllo di qualità della fase
const _deps = { check: qr.check };
const settleError = (id, why) => new Error('settle ' + id + ': ' + why + '; il debito resta aperto.');
const fileSha = (file) => (fs.existsSync(file) ? sha256(fs.readFileSync(file)) : null);
const POLICY_FILE = path.join('.claude', 'routing', 'policy.json');

// Fase che ha preso il debito, con ricevuta ICM valida.
function stageOf(root, id, t) {
  const run = icm.loadRun(root, t.manifest);
  const stage = run.data.stages.find((x) => x.id === t.stage);
  const seen = stage ? icm.valid(run, t.stage) : { ok: false, reason: 'fase assente dal manifest' };
  if (!seen.ok) throw settleError(id, 'la fase ' + t.stage + ' di ' + t.manifest + ' non ha una ricevuta ICM valida (' + seen.reason + ')');
  return { stage, dir: path.posix.dirname(stage.contract), receipt: path.join(run.stateDir, t.stage + '.json') };
}
function artifactOf(root, id, dir, name) {
  try {
    const data = readJson(path.join(root, dir, 'output', name));
    if (isObj(data)) return data;
  } catch { /* illeggibile: stesso rifiuto di un file assente */ }
  throw settleError(id, dir + '/output/' + name + ' assente o illeggibile');
}
function requireCovered(root, id, ctx) {
  const measured = new Set((artifactOf(root, id, ctx.dir, 'quality.json').files || []).map((f) => f.path));
  const files = codeFilesOf(root, id);
  const missing = files.filter((f) => !ctx.stage.outputs.includes(f) || !measured.has(f));
  if (missing.length) throw settleError(id, 'file di codice del debito non coperti dalla fase o da quality.json: ' + missing.join(', '));
  return files;
}
function requireBase(root, id, ctx) {
  const base = 'light:' + rootOf(root, id), { baseRef } = artifactOf(root, id, ctx.dir, 'review.json');
  if (baseRef === base) return base;
  throw settleError(id, 'review della fase con base ' + (baseRef || 'assente') + ', attesa ' + base + '; rigenera con review ' + ctx.dir + ' --base ' + base + ' e poi check ' + ctx.dir);
}
// Artefatti a cui è legata la prova: servono a settle e alla diagnostica di status.
function artifactShas(root, dir, receipt) {
  return {
    quality: fileSha(path.join(root, dir, 'output', 'quality.json')),
    review: fileSha(path.join(root, dir, 'output', 'review.json')),
    icmReceipt: fileSha(receipt),
    policy: fileSha(path.join(root, POLICY_FILE)),
  };
}
function settle(root, id) {
  validId(id);
  const t = state(root, id, 'transferred.json');
  if (!t) throw new Error('settle ' + id + ': nessun debito trasferito.');
  const ctx = stageOf(root, id, t);
  const files = requireCovered(root, id, ctx), base = requireBase(root, id, ctx), tests = receiptTests(root, id);
  const res = _deps.check(root, ctx.dir, tests);
  if (!res.ok) throw settleError(id, 'prova di qualità non valida (quality-receipt.cjs check ' + ctx.dir + '): ' + res.reasons.join('; '));
  const artifacts = artifactShas(root, ctx.dir, ctx.receipt);
  const proof = {
    version: 2, esito: 'icm', manifest: t.manifest, stage: t.stage, receiptSha256: artifacts.icmReceipt, at: new Date().toISOString(),
    scope: { debt: id, owner: id, root: rootOf(root, id), base, files, tests, stageDir: ctx.dir },
    attempt: { transferredSha256: fileSha(stateFile(root, id, 'transferred.json')), icmAt: readJson(ctx.receipt).at },
    artifacts,
  };
  const bad = settledReason(proof, root, id);
  if (bad) throw settleError(id, 'prova incompleta (' + bad + ')');
  return save(root, id, 'settled.json', proof);
}
// La chiusura registrata resta valida nello storico; qui si dice se la prova descrive ancora i file attuali.
function proofCurrent(root, id) {
  const { ok, data } = readMarker(root, id, 'settled.json');
  if (!ok) return { ok: false, motivi: ['settled.json assente o malformato'] };
  if (data.version !== 2) return { ok: false, motivi: ['prova storica senza artefatti'] };
  let receipt = '';
  try { receipt = path.join(icm.loadRun(root, data.manifest).stateDir, data.stage + '.json'); } catch { /* run assente: ricevuta mancante */ }
  const now = artifactShas(root, data.scope.stageDir, receipt);
  const motivi = Object.keys(now).filter((k) => now[k] !== data.artifacts[k]).map((k) => k + ' cambiato dopo il settle');
  return { ok: motivi.length === 0, motivi };
}
function trySettle(root, d) {
  const owner = transferOwner(root, d.id);
  if (!owner) return;
  try { settle(root, owner); } catch { /* la fase non e ancora chiusa: il debito resta aperto */ }
}
function refresh(root) {
  for (const d of openDebts(root)) trySettle(root, d);
  return openDebts(root);
}

// ---- close
function testStatus(root, id) {
  const record = state(root, id, 'test.json');
  if (!record) return 'not-run';
  if (record.tree !== treeOf(root, state(root, id, 'plan.json').inputs)) return 'stale';
  return record.ok ? 'pass' : 'fail';
}
function filesDigest(root, files) {
  const existing = files.filter((f) => fs.existsSync(path.join(root, f)));
  return sha256(JSON.stringify(existing.map((f) => [f, sha256(fs.readFileSync(path.join(root, f)))])));
}
const planOutDir = (root, id) => path.join(workRoot(root), id, 'quality', 'output');
function remedyBaseReason(root, d) {
  if (!d.remediates) return null;
  const base = 'light:' + rootOf(root, d.id);
  let rev = null;
  try { rev = JSON.parse(fs.readFileSync(path.join(planOutDir(root, d.id), 'review.json'), 'utf8')); } catch { /* assente o illeggibile */ }
  if (rev && rev.baseRef === base) return null;
  return 'QUALITÀ: rigenera con review --plan ' + d.id + ' --base ' + base + ' e poi check --plan ' + d.id + '.';
}
function qualityReason(root, d) {
  const base = remedyBaseReason(root, d);
  if (base) return [base];
  const res = qr.check(root, '', undefined, { plan: d.id });
  return res.ok ? null : res.reasons;
}
function close(root, id) {
  validId(id);
  const d = openDebts(root).find((x) => x.id === id);
  if (!d) throw new Error('close ' + id + ': nessun debito aperto.');
  const status = testStatus(root, id);
  if (status !== 'pass') {
    throw new Error('close ' + id + ': la ricevuta di test è ' + status + '; il debito resta aperto. Delega il rimedio con RIMEDIO: ' + id + '.');
  }
  const reasons = qualityReason(root, d);
  if (reasons) {
    throw new Error('close ' + id + ': ricevuta di qualità del piano mancante o non valida (quality-receipt.cjs check --plan ' + id + '): ' + reasons.join('; ') + '; il debito resta aperto.');
  }
  return save(root, id, 'quality-ok.json', { esito: 'ok', sha: filesDigest(root, d.codeFiles) });
}

// ---- qualita del piano (c2)
const allowedRunners = (lp) => lp.qualityRunners || ['node'];
function runnerMotivi(plan, lp) {
  const allowed = allowedRunners(lp);
  const motivi = plan.tests.filter((t) => !allowed.includes(t.runner)).map((t) => 'test ' + t.file + ' con runner ' + t.runner);
  const used = [...new Set(plan.tests.map((t) => t.runner).filter((r) => allowed.includes(r)))];
  if (used.length > 1) motivi.push('runner diversi nello stesso piano: ' + used.join(', '));
  if (plan.tests.some((t) => t.runner === 'node' && extOf(t.file) === '.tsx')) motivi.push('node --test non esegue .tsx: usa vitest o jest');
  return motivi;
}
const MAVEN_MSG = 'Modifica a pom.xml o a più moduli Maven: serve la catena ICM';
const isPom = (f) => path.posix.basename(f.replace(/\\/g, '/')) === 'pom.xml';
const MAVEN_FILE = /(^|\/)(\.mvn\/|mvnw(\.cmd)?$)/;
const JAVA_MODULE = /^(?:(.*)\/)?src\/(?:main|test)\/java\//;
// Moduli toccati dai file Java e dai pom usati come test ('' e' la radice).
function mavenModules(all, testPoms) {
  return new Set([
    ...all.map((f) => JAVA_MODULE.exec(f)).filter(Boolean).map((m) => m[1] || ''),
    ...testPoms.map((d) => (d === '.' ? '' : d)),
  ]);
}
// pom.xml, wrapper o piu moduli Maven: solo la catena ICM, perche la ricevuta copre un modulo.
function mavenMotivi(plan) {
  const norm = (f) => f.replace(/\\/g, '/');
  const isTestPom = (t) => t.runner === 'maven' && isPom(t.file);
  const testPoms = plan.tests.filter(isTestPom).map((t) => path.posix.dirname(norm(t.file)));
  const all = [...plan.files, ...plan.tests.filter((t) => !isTestPom(t)).map((t) => t.file)].map(norm);
  const maven = all.filter((f) => isPom(f) || MAVEN_FILE.test(f));
  if (!maven.length && !testPoms.length && !all.some((f) => extOf(f) === '.java')) return [];
  return maven.length || mavenModules(all, testPoms).size > 1 ? [MAVEN_MSG] : [];
}
function qualityReady(plan, lp, toolsDir) {
  const nonTest = plan.files.filter((f) => !isTest(f));
  if (!nonTest.some((f) => !lp.docExt.includes(extOf(f)))) return { ok: true, motivi: [] };
  const motivi = [
    ...runnerMotivi(plan, lp),
    ...mavenMotivi(plan),
    ...nonTest.filter((f) => !isPom(f) && !lp.docExt.includes(extOf(f)) && !lp.qualityExt.includes(extOf(f)))
      .map((f) => f + ': estensione ' + extOf(f) + ' senza ricevuta di qualità'),
  ];
  const missing = TOOLS.filter((t) => !fs.existsSync(path.join(toolsDir, t)));
  if (missing.length) motivi.push('tool mancanti in ' + toolsDir + ': ' + missing.join(', '));
  return { ok: motivi.length === 0, motivi };
}
const defaultToolsDir = (env) => env.UB_TOOLS_DIR || path.join(os.homedir(), '.caronte', 'ub-tools');

// ---- gate
const MISSING = 'Ogni delega di scrittura richiede un run ICM (ICM_RUN e ICM_STAGE) oppure, per un lavoro entro le soglie, LAVORO_LEGGERO: <motivo>.';
const modeOf = (ctx, env) => ((ctx.mode || env.CARONTE_DELEGATION) === 'strict' ? 'strict' : 'balanced');
const openMessage = (d) => 'Debito di qualità aperto sul piano ' + d.id + ' (' + d.codeFiles.join(', ') + '). Chiudilo con `node .claude/routing/light-path.cjs close ' + d.id + '` oppure delega il rimedio con RIMEDIO: ' + d.id + ' in INPUT.';
const transferredMessage = (d) => 'Debito di ' + d.id + ' trasferito alla fase ' + d.transferred.stage + ' di ' + d.transferred.manifest + ': sono ammesse solo deleghe di quel run o RIMEDIO: ' + d.id + '.';
const notOpen = (x) => deny('Il debito di ' + x + ' non esiste o è già chiuso.');

// Commit fisso della baseline: da solo è un oggetto Git senza riferimenti, quindi calcolarlo non cambia nulla.
function baseOf(root, rootId) {
  validId(rootId);
  const env = {};
  for (const who of ['AUTHOR', 'COMMITTER']) {
    Object.assign(env, { ['GIT_' + who + '_NAME']: 'caronte', ['GIT_' + who + '_EMAIL']: 'caronte@localhost', ['GIT_' + who + '_DATE']: '2000-01-01T00:00:00Z' });
  }
  const baseline = state(root, rootId, 'plan.json').baseline;
  const baseCommit = git(root, ['commit-tree', baseline, '-m', 'baseline del debito ' + rootId], env).trim();
  return { baseCommit, ref: 'refs/caronte/light/' + rootId };
}
function lightRef(root, rootId) {
  const base = baseOf(root, rootId);
  git(root, ['update-ref', base.ref, base.baseCommit]);
  return base;
}
// Effetti sul debito: la valutazione li elenca soltanto; li scrive chi apre la delega (o commitEffects per gate).
const refEffect = ({ ref, baseCommit }) => ({ type: 'ref', name: ref, value: baseCommit });
const fileEffect = (id, name, data) => ({ type: 'file', name: id + '/' + name, value: textOf(data) });
const WRITE = {
  ref: (root, { name, value }) => git(root, ['update-ref', name, value]),
  file: (root, { name, value }) => save(root, ...name.split('/'), JSON.parse(value)),
};
const commitEffects = (root, effects) => effects.forEach((e) => WRITE[e.type](root, e));
function icmRemedy(root, meta, plan, ctx) {
  const x = validId(meta.remedy, deny);
  const d = openDebts(root).find((o) => o.id === x);
  if (!d) throw notOpen(x);
  const { transferred: t } = d;
  if (t && (t.manifest !== ctx.run || t.stage !== ctx.stage)) throw deny(transferredMessage(d));
  const stage = icm.loadRun(root, ctx.run).data.stages.find((s) => s.id === ctx.stage);
  const missing = d.codeFiles.filter((f) => !stage.outputs.includes(f));
  if (missing.length) throw deny('RIMEDIO via ICM: la fase ' + ctx.stage + ' di ' + ctx.run + ' deve dichiarare tra gli output ' + missing.join(', ') + '.');
  const base = baseOf(root, rootOf(root, x));
  return { ok: true, mode: 'remedy-icm', effects: [refEffect(base), fileEffect(x, 'transferred.json', { manifest: ctx.run, stage: ctx.stage, ...base })] };
}
function icmGate(root, meta, plan, ctx, debts) {
  if (meta.remedy) return icmRemedy(root, meta, plan, ctx);
  const blocked = debts.find((d) => !d.transferred || d.transferred.manifest !== ctx.run);
  if (blocked) throw deny(blocked.transferred ? transferredMessage(blocked) : openMessage(blocked));
  return { ok: true, mode: 'icm', effects: [] };
}

function requireEnabled(lp, env, remedy) {
  if (env.CARONTE_LIGHT !== 'off' && lp.enabled !== false) return;
  throw deny(remedy
    ? 'Percorso leggero disattivato: per il debito di ' + remedy + ' usa RIMEDIO: ' + remedy + ' con ICM_RUN/ICM_STAGE oppure `node .claude/routing/light-path.cjs close ' + remedy + '`.'
    : 'Percorso leggero disattivato (CARONTE_LIGHT=off o lightPath.enabled=false): usa una catena ICM.');
}
function requireScope(policy, plan, ctx) {
  const big = classify(policy, ctx.objective);
  if (big.size === 'large') throw deny("Lavoro non leggero: l'OBIETTIVO risulta ampio (" + big.why + '). Usa una catena ICM.');
  for (const f of plan.files) {
    const prefix = policy.lightPath.sensitivePrefixes.find((p) => f.startsWith(p));
    if (prefix) throw deny('Lavoro non leggero: ' + f + ' è un percorso sensibile (' + prefix + '). Usa una catena ICM.');
  }
}
function requirePlanComplete(plan) {
  if (!plan.tests.length) throw deny('Lavoro non leggero: il piano ' + plan.id + ' non ha test mirati.');
  if (!(plan.criteria || []).length) throw deny('Lavoro non leggero: il piano ' + plan.id + ' non dichiara criteri di accettazione.');
}
function requireThresholds(lp, mode, plan, codeFiles) {
  const t = lp.thresholds[mode];
  if (plan.files.length <= t.maxFiles && codeFiles.length <= t.maxCode) return;
  throw deny('Lavoro non leggero: il piano ' + plan.id + ' dichiara ' + plan.files.length + ' file (' + codeFiles.length + ' di codice), soglia ' + t.maxFiles + '/' + t.maxCode + ' in ' + mode + '. Usa una catena ICM (sviluppo-icm).');
}
function remedyOpen(root, id, x) {
  const light = state(root, id, 'light.json');
  return Boolean(light) && light.remediates === x && !isClosed(root, id) && !hasReview(root, id);
}
const receiptTests = (root, id) => [...new Set(((state(root, id, 'plan.json') || {}).tests || []).filter((t) => RUNNER_NAMES.includes(t.runner)).map((t) => testFileOf(root, t)))];
function ownTestFile(root, t) {
  try { return testFileOf(root, t); } catch { return t.file; }
}
function requireIncluded(root, plan, d) {
  const files = d.codeFiles.filter((f) => !plan.files.includes(f));
  const own = new Set(plan.tests.flatMap((t) => [t.file, ownTestFile(root, t)]));
  const tests = receiptTests(root, d.id).filter((f) => !own.has(f));
  if (!files.length && !tests.length) return;
  throw deny('RIMEDIO: ' + plan.id + ' deve includere tra i file ' + (files.join(', ') || 'nessuno') + ' e tra i test ' + (tests.join(', ') || 'nessuno') + '.');
}
function requireFreshLimit(lp, mode, x, d, codeFiles) {
  const fresh = codeFiles.filter((f) => !d.codeFiles.includes(f)), max = lp.thresholds[mode].maxCode;
  if (fresh.length <= max) return;
  throw deny('RIMEDIO: ' + x + ' ammette al massimo ' + max + ' file di codice nuovi oltre a quelli di ' + x + ' (fuori: ' + fresh.join(', ') + '); oltre, usa RIMEDIO: ' + x + ' con ICM_RUN/ICM_STAGE.');
}
function requireRemedy(root, lp, mode, meta, plan, codeFiles, debts) {
  const x = validId(meta.remedy, deny);
  const d = debts.find((o) => o.id === x);
  if (!d) throw notOpen(x);
  const other = ids(root).find((id) => id !== plan.id && remedyOpen(root, id, x));
  if (other) throw deny('Esiste già un rimedio aperto (' + other + ').');
  requireIncluded(root, plan, d);
  requireFreshLimit(lp, mode, x, d, codeFiles);
}
function requireQuality(lp, plan, env) {
  const q = qualityReady(plan, lp, defaultToolsDir(env));
  if (q.ok) return;
  throw deny('Lavoro non leggero: crapper e mutator non si possono eseguire sul piano ' + plan.id + ' (' + q.motivi.join('; ') + '). La ricevuta di qualità oggi richiede test ' + allowedRunners(lp).join(', ') + ' e codice ' + lp.qualityExt.join(', ') + '. Senza ricevuta il debito non si chiuderebbe. Usa una catena ICM: la fase di codice si chiude solo con una ricevuta di qualità valida.');
}
function lightGate(policy, root, meta, plan, ctx, env, debts) {
  const lp = policy.lightPath, mode = modeOf(ctx, env);
  if (String(meta.light).trim().length < lp.minReason) throw deny('LAVORO_LEGGERO richiede un motivo di almeno ' + lp.minReason + ' caratteri.');
  if (!plan) throw deny('LAVORO_LEGGERO richiede un piano di consegna: indica REVIEW_ID dopo `delivery.cjs plan`, oppure usa ICM_RUN/ICM_STAGE.');
  requireEnabled(lp, env, meta.remedy);
  if (!meta.remedy && debts.length) throw deny(openMessage(debts[0]));
  requireScope(policy, plan, ctx);
  requirePlanComplete(plan);
  const codeFiles = plan.files.filter(isCodeFile);
  if (meta.remedy) requireRemedy(root, lp, mode, meta, plan, codeFiles, debts); else requireThresholds(lp, mode, plan, codeFiles);
  requireQuality(lp, plan, env);
  const light = fileEffect(plan.id, 'light.json', { id: plan.id, ...(meta.remedy ? { remediates: meta.remedy } : {}), codeFiles });
  if (!meta.remedy) return { ok: true, mode: 'light', effects: [light] };
  return { ok: true, mode: 'remedy-light', effects: [refEffect(baseOf(root, rootOf(root, meta.remedy))), light] };
}
function missingMarker(ctx) {
  const lines = (ctx.activeRuns || []).map((r) => r.manifest + ' → ' + r.next + ' (' + r.profile + ')');
  return deny([MISSING, ...lines].join('\n'));
}
// Decide senza scrivere light.json, transferred.json o ref: ritorna { ok, mode, effects }. settle: false non ritenta la chiusura dei debiti trasferiti.
function evaluate(policy, root, meta, plan, ctx, env, { settle: retry = true } = {}) {
  if (ctx.run && meta.light !== undefined) throw deny('Usa LAVORO_LEGGERO oppure ICM_RUN/ICM_STAGE, non entrambi.');
  const debts = retry ? refresh(root) : openDebts(root);
  if (ctx.run) return icmGate(root, meta, plan, ctx, debts);
  if (meta.light === undefined) throw missingMarker(ctx);
  return lightGate(policy, root, meta, plan, ctx, env, debts);
}
function gate(...args) {
  const { effects, ...result } = evaluate(...args);
  commitEffects(args[1], effects);
  return result;
}

// ---- CLI
function runCommand(root, argv) {
  const [cmd, id] = argv;
  if (cmd === 'close') return close(root, id);
  if (cmd === 'settle') return settle(root, id);
  return statusOf(root);
}
function statusOf(root) {
  const debts = openDebts(root), marker = markerProblems(root);
  const storiche = ids(root).filter((id) => markerOk(root, id, 'settled.json')).map((id) => ({ id, ...proofCurrent(root, id) })).filter((p) => !p.ok);
  return { debts, ...(marker.length ? { marker } : {}), ...(storiche.length ? { storiche } : {}) };
}
function main(argv, env, out, err) {
  const arity = { status: 1, close: 2, settle: 2 }[argv[0]];
  if (arity !== argv.length) { err(USAGE); return 2; }
  try {
    out(JSON.stringify(runCommand(env.CLAUDE_PROJECT_DIR || process.cwd(), argv)));
    return 0;
  } catch (e) {
    err(e.message);
    return 1;
  }
}

module.exports = { classify, evaluate, gate, debt, debts: openDebts, qualityReady, close, void: voidDebt, settle, proofCurrent, lightRef, main, _deps };

if (require.main === module) process.exitCode = main(process.argv.slice(2), process.env, console.log, console.error);
