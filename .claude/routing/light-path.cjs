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

const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const OWN_MARKS = ['quality-ok.json', 'void.json', 'superseded.json', 'settled.json'];
const TOOLS = ['crapper', 'dryer', 'mutator'];
const CHECK_MARK = 'quality-receipt.cjs check';
const PATH_RE = /(?:[\w.-]+\/)*[\w-]+\.[A-Za-z][A-Za-z0-9]{0,4}\b/g;
const USAGE = 'Uso: light-path.cjs status | close <id> | settle <id>';

const deny = (message) => Object.assign(new Error(message), { reason: 'icm_gate' });
const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');

function git(root, args, env) {
  const r = spawnSync('git', ['--literal-pathspecs', ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, ...env } });
  if (r.status !== 0) throw new Error('git ' + args[0] + ': ' + (r.stderr || '').trim());
  return r.stdout;
}
const workRoot = (root) => path.join(git(root, ['rev-parse', '--absolute-git-dir']).trim(), 'claude-routing-work');
const dirOf = (root, id) => path.join(workRoot(root), id);
const stateFile = (root, id, name) => path.join(dirOf(root, id), name);
const has = (root, id, name) => fs.existsSync(stateFile(root, id, name));

function readJson(file) {
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
}
const state = (root, id, name) => readJson(stateFile(root, id, name));
function save(root, id, name, data) {
  const dir = dirOf(root, id), file = path.join(dir, name), tmp = file + '.' + crypto.randomUUID() + '.tmp';
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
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

// ---- debito
const hasReview = (root, id) => has(root, id, 'review.json');
const ownClosed = (root, id) => OWN_MARKS.some((m) => has(root, id, m));
const isClosed = ownClosed;
const transferOwner = (root, id) => chain(root, id).find((m) => has(root, m, 'transferred.json') && !has(root, m, 'settled.json'));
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
  const before = has(root, id, 'void.json');
  verdictOf(root, id, new Map());
  return !before && has(root, id, 'void.json');
}

// ---- settle: debito trasferito a una fase ICM chiusa con quality-receipt.cjs check
function receiptOf(root, t) {
  const run = icm.loadRun(root, t.manifest);
  const s = run.data.stages.find((x) => x.id === t.stage);
  const verify = [s.verify.command, ...s.verify.args].join(' ');
  if (!verify.includes(CHECK_MARK) || !icm.valid(run, t.stage).ok) return null;
  return path.join(run.stateDir, t.stage + '.json');
}
function settle(root, id) {
  validId(id);
  const t = state(root, id, 'transferred.json');
  if (!t) throw new Error('settle ' + id + ': nessun debito trasferito.');
  const receipt = receiptOf(root, t);
  if (!receipt) {
    throw new Error('settle ' + id + ': la fase ' + t.stage + ' di ' + t.manifest + ' non ha una ricevuta valida con quality-receipt.cjs check nel verify; il debito resta aperto.');
  }
  return save(root, id, 'settled.json', {
    esito: 'icm', manifest: t.manifest, stage: t.stage, receiptSha256: sha256(fs.readFileSync(receipt)), at: new Date().toISOString(),
  });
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
function qualityReady(plan, lp, toolsDir) {
  const nonTest = plan.files.filter((f) => !isTest(f));
  if (!nonTest.some((f) => !lp.docExt.includes(extOf(f)))) return { ok: true, motivi: [] };
  const motivi = [
    ...plan.tests.filter((t) => t.runner !== 'node').map((t) => 'test ' + t.file + ' con runner ' + t.runner),
    ...nonTest.filter((f) => !lp.docExt.includes(extOf(f)) && !lp.qualityExt.includes(extOf(f)))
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

function lightRef(root, rootId) {
  validId(rootId);
  const env = {};
  for (const who of ['AUTHOR', 'COMMITTER']) {
    Object.assign(env, { ['GIT_' + who + '_NAME']: 'caronte', ['GIT_' + who + '_EMAIL']: 'caronte@localhost', ['GIT_' + who + '_DATE']: '2000-01-01T00:00:00Z' });
  }
  const baseline = state(root, rootId, 'plan.json').baseline;
  const baseCommit = git(root, ['commit-tree', baseline, '-m', 'baseline del debito ' + rootId], env).trim();
  const ref = 'refs/caronte/light/' + rootId;
  git(root, ['update-ref', ref, baseCommit]);
  return { baseCommit, ref };
}
function icmRemedy(root, meta, plan, ctx) {
  const x = validId(meta.remedy, deny);
  const d = openDebts(root).find((o) => o.id === x);
  if (!d) throw notOpen(x);
  const stage = icm.loadRun(root, ctx.run).data.stages.find((s) => s.id === ctx.stage);
  const missing = d.codeFiles.filter((f) => !stage.outputs.includes(f));
  if (missing.length) throw deny('RIMEDIO via ICM: la fase ' + ctx.stage + ' di ' + ctx.run + ' deve dichiarare tra gli output ' + missing.join(', ') + '.');
  const { baseCommit, ref } = lightRef(root, rootOf(root, x));
  save(root, x, 'transferred.json', { manifest: ctx.run, stage: ctx.stage, baseCommit, ref });
  return { ok: true, mode: 'remedy-icm' };
}
function icmGate(root, meta, plan, ctx, debts) {
  if (meta.remedy) return icmRemedy(root, meta, plan, ctx);
  const blocked = debts.find((d) => !d.transferred || d.transferred.manifest !== ctx.run);
  if (blocked) throw deny(blocked.transferred ? transferredMessage(blocked) : openMessage(blocked));
  return { ok: true, mode: 'icm' };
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
  return Boolean(light) && light.remediates === x && !ownClosed(root, id) && !hasReview(root, id);
}
const nodeTests = (root, id) => ((state(root, id, 'plan.json') || {}).tests || []).filter((t) => t.runner === 'node').map((t) => t.file);
function requireIncluded(root, plan, d) {
  const files = d.codeFiles.filter((f) => !plan.files.includes(f));
  const own = new Set(plan.tests.map((t) => t.file));
  const tests = nodeTests(root, d.id).filter((f) => !own.has(f));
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
  throw deny('Lavoro non leggero: crapper e mutator non si possono eseguire sul piano ' + plan.id + ' (' + q.motivi.join('; ') + '). La ricevuta di qualità oggi richiede test node e codice ' + lp.qualityExt.join(', ') + '. Senza ricevuta il debito non si chiuderebbe. Usa una catena ICM: la fase di codice si chiude solo con una ricevuta di qualità valida.');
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
  if (meta.remedy) lightRef(root, rootOf(root, meta.remedy));
  save(root, plan.id, 'light.json', { id: plan.id, ...(meta.remedy ? { remediates: meta.remedy } : {}), codeFiles });
  return { ok: true, mode: meta.remedy ? 'remedy-light' : 'light' };
}
function missingMarker(ctx) {
  const lines = (ctx.activeRuns || []).map((r) => r.manifest + ' → ' + r.next + ' (' + r.profile + ')');
  return deny([MISSING, ...lines].join('\n'));
}
function gate(policy, root, meta, plan, ctx, env) {
  if (ctx.run && meta.light !== undefined) throw deny('Usa LAVORO_LEGGERO oppure ICM_RUN/ICM_STAGE, non entrambi.');
  const debts = refresh(root);
  if (ctx.run) return icmGate(root, meta, plan, ctx, debts);
  if (meta.light === undefined) throw missingMarker(ctx);
  return lightGate(policy, root, meta, plan, ctx, env, debts);
}

// ---- CLI
function runCommand(root, argv) {
  const [cmd, id] = argv;
  if (cmd === 'close') return close(root, id);
  if (cmd === 'settle') return settle(root, id);
  return { debts: openDebts(root) };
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

module.exports = { classify, gate, debt, debts: openDebts, qualityReady, close, void: voidDebt, settle, lightRef, main };

if (require.main === module) process.exitCode = main(process.argv.slice(2), process.env, console.log, console.error);
