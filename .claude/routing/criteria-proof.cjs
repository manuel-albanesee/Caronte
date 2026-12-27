const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const EXPECTS = ['red-green', 'green-green', 'green'];
const RED_RUNNERS = new Set(['node', 'vitest', 'jest', 'pytest']);

const hasValue = value => value !== undefined;
const isLinked = criterion => hasValue(criterion.tests) || hasValue(criterion.untestable);
const isTestId = value => typeof value === 'string' && value !== '';

function checkUntestable(criterion) {
  const { id, tests, untestable } = criterion;
  if (hasValue(tests) && hasValue(untestable)) throw new Error('Criterio ' + id + ': indica tests oppure untestable, non entrambi.');
  if (!hasValue(untestable)) return;
  if (typeof untestable !== 'string' || !untestable.trim()) throw new Error('Criterio ' + id + ': untestable richiede un motivo non vuoto.');
}

function checkShape(criterion) {
  const { id, tests, expect } = criterion;
  if (!Array.isArray(tests) || !tests.length || !tests.every(isTestId)) {
    throw new Error('Criterio ' + id + ': tests deve elencare ID di test del piano (file#selettore).');
  }
  if (!EXPECTS.includes(expect)) throw new Error('Criterio ' + id + ': expect deve essere red-green, green-green o green.');
}

function checkKnown(criterion, runners) {
  for (const testId of criterion.tests) {
    if (!runners.has(testId)) throw new Error('Criterio ' + criterion.id + ': test sconosciuto ' + testId + '.');
  }
}

function checkRedGreen(criterion) {
  if (criterion.expect !== 'red-green') return;
  if (criterion.tests.some(testId => !testId.includes('#'))) {
    throw new Error('Criterio ' + criterion.id + ': red-green richiede un test con selettore.');
  }
}

function checkRunners(criterion, runners) {
  if (criterion.expect === 'green') return;
  for (const testId of criterion.tests) {
    const runner = runners.get(testId);
    if (!RED_RUNNERS.has(runner)) throw new Error('Criterio ' + criterion.id + ': prova rossa non disponibile per ' + runner + ': usa expect green.');
  }
}

function checkCriterion(criterion, runners) {
  checkUntestable(criterion);
  if (!isLinked(criterion) || hasValue(criterion.untestable)) return;
  checkShape(criterion);
  checkKnown(criterion, runners);
  checkRedGreen(criterion);
  checkRunners(criterion, runners);
}

function runnerMap(spec, testIdOf) {
  const runners = new Map();
  for (const entry of spec.tests) {
    const { id, runner } = testIdOf(entry);
    runners.set(id, runner);
  }
  return runners;
}

function checkMixed(criteria) {
  const seen = new Map();
  for (const criterion of criteria) {
    if (!EXPECTS.includes(criterion.expect) || !Array.isArray(criterion.tests)) continue;
    for (const testId of criterion.tests) {
      const kinds = seen.get(testId) || new Set();
      kinds.add(criterion.expect);
      seen.set(testId, kinds);
    }
  }
  for (const [testId, kinds] of seen) {
    if (kinds.has('red-green') && kinds.has('green-green')) throw new Error('Test ' + testId + ': legato a criteri red-green e green-green insieme.');
  }
}

function validateCriteria(spec, testIdOf) {
  if (!Array.isArray(spec.criteria)) return;
  const runners = runnerMap(spec, testIdOf);
  for (const criterion of spec.criteria) checkCriterion(criterion, runners);
  checkMixed(spec.criteria);
}

function linkedTests(spec, testIdOf) {
  const runners = runnerMap(spec, testIdOf);
  const links = new Map();
  for (const criterion of spec.criteria || []) {
    if (hasValue(criterion.untestable) || !Array.isArray(criterion.tests)) continue;
    for (const testId of criterion.tests) {
      const link = links.get(testId) || { testId, runner: runners.get(testId), criteria: [] };
      link.criteria.push(criterion.id);
      links.set(testId, link);
    }
  }
  return [...links.values()];
}


// Prova rossa alla baseline: copia del progetto com'era prima del lavoro, esito dei test legati e cache in red.json.
const NEEDS_BASE = new Set(['red-green', 'green-green']);
const NO_MATCH_TEXT = 'Filtro senza test corrispondenti';
const DEFAULT_BUDGET_MS = 600000;
const LINK_TYPE = process.platform === 'win32' ? 'junction' : 'dir';

const testIdOf = test => test.file + (test.selector ? '#' + test.selector : '');
const entryOf = test => ({ id: testIdOf(test), runner: test.runner });
const fileOfId = testId => testId.split('#')[0];
const selectorOfId = testId => testId.slice(fileOfId(testId).length + 1);
const sha = data => crypto.createHash('sha256').update(data).digest('hex');
const inDir = (dir, name) => path.join(dir, ...name.split('/'));
const outcome = (kind, attributedTo = null) => ({ kind, attributedTo });

const isTestFile = name => /(?:^|\/)(?:tests?|__tests__)\//.test(name) || /\.(?:test|spec)\.[^/]*$/.test(name) || /(?:^|\/)test_[^/]*\.py$/.test(name);
const stripLead = name => name.replace(/^(?:\.{1,2}\/)+/, '');
const stripExt = name => name.replace(/\.[^./]+$/, '');
const MODULE_PATTERNS = [
  { re: /Cannot find module '([^']+)'/, dotted: false },
  { re: /The requested module '([^']+)' does not provide an export named/, dotted: false },
  { re: /Failed to resolve import "([^"]+)"/, dotted: false },
  { re: /No module named '([^']+)'/, dotted: true },
  { re: /ImportError: cannot import name '[^']+' from '([^']+)'/, dotted: true },
];

function missingModule(text) {
  for (const { re, dotted } of MODULE_PATTERNS) {
    const match = re.exec(text);
    if (match) return dotted ? match[1].split('.').join('/') : match[1];
  }
  return null;
}

const matchesModule = (file, wanted) => [file, stripExt(file)].some(name => name === wanted || name.endsWith('/' + wanted));

function attribute(missing, planFiles) {
  const wanted = stripLead(missing);
  const hit = planFiles.filter(file => !isTestFile(file)).find(file => matchesModule(file, wanted));
  return hit === undefined ? null : hit;
}

function loadFailure(text, planFiles) {
  const missing = missingModule(text);
  const file = missing === null ? null : attribute(missing, planFiles);
  return file === null ? outcome('load-env') : outcome('load-attributed', file);
}

// node scrive `\#` per `#` e `\\` per `\` nei titoli TAP.
const unescapeTap = title => title.replace(/\\([#\\])/g, '$1');
const notOkTitles = tail => [...tail.matchAll(/^[ \t]*not ok \d+ - (.+)$/gm)].map(match => unescapeTap(match[1].trim()));
const slashed = name => name.split('\\').join('/');
const isFileTitle = (title, file) => {
  const left = slashed(title), right = slashed(file);
  return left === right || right.endsWith('/' + left) || left.endsWith('/' + right);
};

function hasFailedTest(test, tail) {
  const titles = notOkTitles(tail);
  const selector = selectorOfId(test.testId);
  if (selector) return titles.includes(selector);
  return titles.some(title => !isFileTitle(title, fileOfId(test.testId)));
}

function nodeFailure(test, run, tail, planFiles) {
  return hasFailedTest(test, tail) ? outcome('assertion') : loadFailure(tail, planFiles);
}

function pytestFailure(test, run, tail, planFiles) {
  if (run.exitCode === 1) return outcome('assertion');
  return run.exitCode === 2 ? loadFailure(tail, planFiles) : outcome('load-env');
}

function readReport(log) {
  if (typeof log !== 'string') return null;
  try { return JSON.parse(fs.readFileSync(log.replace(/\.log$/, '.json'), 'utf8')); } catch { return null; }
}

const reportText = report => (report && Array.isArray(report.testResults) ? report.testResults.map(item => item.message || '').join('\n') : '');

function reportFailure(test, run, tail, planFiles) {
  const report = readReport(run.log);
  if (report && report.numFailedTests > 0) return outcome('assertion');
  return loadFailure(reportText(report) + '\n' + tail, planFiles);
}

const FAILURES = { node: nodeFailure, pytest: pytestFailure, vitest: reportFailure, jest: reportFailure };
const isTimeout = run => run.error === 'ETIMEDOUT' || (Boolean(run.error) && run.error.code === 'ETIMEDOUT');

function isNoMatch(test, run, tail) {
  if (/^1\.\.0\r?$/m.test(tail) || (run.exitCode === 0 && run.error === NO_MATCH_TEXT)) return true;
  if (test.runner === 'pytest' && (run.exitCode === 4 || run.exitCode === 5)) return true;
  return run.exitCode === 0 && !(run.ran >= 1);
}

// Classe dell'esito di un test alla baseline: sono rossi validi `assertion` e `load-attributed`.
function classifyBase(test, run, planFiles) {
  const tail = run.tail || '';
  if (isTimeout(run)) return outcome('timeout');
  if (isNoMatch(test, run, tail)) return outcome('no-match');
  if (run.exitCode === 0) return outcome('pass');
  const handler = FAILURES[test.runner];
  return handler ? handler(test, run, tail, planFiles) : outcome('load-env');
}

function exportTree(git, repoRoot, treeish, dest, tmpRoot) {
  const dir = fs.mkdtempSync(path.join(tmpRoot, 'caronte-red-idx-'));
  try {
    const env = { ...process.env, GIT_INDEX_FILE: path.join(dir, 'index') };
    git(repoRoot, ['read-tree', treeish], env);
    git(repoRoot, ['checkout-index', '-a', '-f', '--prefix=' + dest.split(path.sep).join('/') + '/'], env);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function modifiedOutside(git, repoRoot, planFiles) {
  const plan = new Set(planFiles);
  return git(repoRoot, ['diff', '--name-only', '--no-renames', '-z', 'HEAD']).split('\0').filter(name => name !== '' && !plan.has(name));
}

function syncCurrent(repoRoot, dir, names) {
  for (const name of names) {
    const source = inDir(repoRoot, name), target = inDir(dir, name);
    if (!fs.existsSync(source)) {
      fs.rmSync(target, { force: true });
      continue;
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(source, target);
  }
}

function linkNodeModules(repoRoot, dir) {
  const source = path.join(repoRoot, 'node_modules'), target = path.join(dir, 'node_modules');
  if (!fs.existsSync(source) || fs.lstatSync(target, { throwIfNoEntry: false })) return;
  fs.symlinkSync(source, target, LINK_TYPE);
}

// Prima si scioglie il collegamento a node_modules, poi si cancella la copia: l'originale resta intatto.
function cleanupBase(dir) {
  const link = path.join(dir, 'node_modules');
  const stat = fs.lstatSync(link, { throwIfNoEntry: false });
  if (stat && stat.isSymbolicLink()) fs.unlinkSync(link);
  fs.rmSync(dir, { recursive: true, force: true });
}

function populateBase(repo, spec, links, { git, tmpRoot, sourceRoot = repo.root }, dir) {
  exportTree(git, repo.root, 'HEAD', dir, tmpRoot);
  syncCurrent(repo.root, dir, modifiedOutside(git, repo.root, spec.files));
  for (const name of spec.files) fs.rmSync(inDir(dir, name), { force: true });
  exportTree(git, repo.root, spec.baseline, dir, tmpRoot);
  syncCurrent(sourceRoot, dir, links.map(link => fileOfId(link.testId)));
  linkNodeModules(repo.root, dir);
}

// Copia del progetto alla baseline: file del piano com'erano, test legati nella versione corrente. Senza git worktree.
function buildBase(repo, spec, links, { git, tmpRoot = os.tmpdir(), sourceRoot }) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(tmpRoot, 'caronte-red-')));
  try {
    populateBase(repo, spec, links, { git, tmpRoot, sourceRoot }, dir);
  } catch (error) {
    cleanupBase(dir);
    throw error;
  }
  return { dir, cleanup: () => cleanupBase(dir) };
}

function addWanted(wanted, criterion) {
  if (!NEEDS_BASE.has(criterion.expect) || !Array.isArray(criterion.tests)) return;
  for (const testId of criterion.tests) wanted.add(testId);
}

function redLinks(spec) {
  const wanted = new Set();
  for (const criterion of spec.criteria || []) addWanted(wanted, criterion);
  return linkedTests(spec, entryOf).filter(link => wanted.has(link.testId));
}

const testFor = (spec, link) => spec.tests.find(test => testIdOf(test) === link.testId);
const commandDigest = test => sha(JSON.stringify([test.runner, test.file, test.selector || '', test.task || '']));

function fileDigest(root, name) {
  const file = inDir(root, name);
  return fs.existsSync(file) ? sha(fs.readFileSync(file)) : 'absent';
}

function keyOf(sourceRoot, test, link) {
  return sha(JSON.stringify([link.runner, link.testId, commandDigest(test), fileDigest(sourceRoot, fileOfId(link.testId))]));
}

function expectedState(sourceRoot, spec, links, tree) {
  const files = [...new Set(links.map(link => fileOfId(link.testId)))];
  return { testDigest: tree(sourceRoot, files), keys: links.map(link => keyOf(sourceRoot, testFor(spec, link), link)) };
}

// Digest dei contenuti per una copia candidata che non è un repository Git.
function contentTree(root, files) {
  return sha(JSON.stringify([...files].sort().map(name => [name, fileDigest(root, name)])));
}

function matchesState(receipt, spec, expected) {
  if (!receipt || !Array.isArray(receipt.results)) return false;
  if (receipt.baseline !== spec.baseline || receipt.testDigest !== expected.testDigest) return false;
  const keys = receipt.results.map(result => result.key);
  return keys.length === expected.keys.length && expected.keys.every(key => keys.includes(key));
}

// La prova è fresca solo se baseline, digest dei test legati e chiavi dei risultati coincidono.
function redFreshness(repo, spec, receipt, tree, sourceRoot = repo.root) {
  return matchesState(receipt, spec, expectedState(sourceRoot, spec, redLinks(spec), tree));
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function writeJson(file, data) {
  const tmp = file + '.' + crypto.randomUUID() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
}

// Esiti passeggeri: non si tengono in cache e vanno rieseguiti al check successivo.
const TRANSIENT = new Set(['load-env', 'timeout']);
const isTransient = result => TRANSIENT.has(result.kind);
const hasTransient = receipt => receipt.results.some(isTransient);

function cacheOf(prior, spec) {
  const cache = new Map();
  if (!prior || prior.baseline !== spec.baseline || !Array.isArray(prior.results)) return cache;
  for (const result of prior.results) if (result.key && !isTransient(result)) cache.set(result.key, result);
  return cache;
}

function budgetOf(deps) {
  if (deps.budgetMs !== undefined) return deps.budgetMs;
  const fromEnv = Number(process.env.CARONTE_RED_BUDGET_MS);
  return fromEnv > 0 ? fromEnv : DEFAULT_BUDGET_MS;
}

const clockOf = deps => deps.now || Date.now;
const overBudget = ctx => clockOf(ctx.deps)() - ctx.started >= budgetOf(ctx.deps);
const budgetResult = link => ({ testId: link.testId, runner: link.runner, kind: 'timeout', exitCode: null, ran: 0, log: null, attributedTo: null, key: null });

function ensureBase(ctx) {
  if (ctx.base) return ctx.base;
  ctx.base = buildBase(ctx.repo, ctx.spec, ctx.links, ctx.deps);
  ctx.runDir = fs.mkdtempSync(path.join(ctx.repo.state, ctx.spec.id, 'red-'));
  return ctx.base;
}

const LOG_LIMIT = 1024 * 1024;

function readLog(log) {
  if (typeof log !== 'string') return null;
  try { return fs.readFileSync(log).subarray(0, LOG_LIMIT).toString('utf8'); } catch { return null; }
}

function execute(ctx, link, test, key, index) {
  const base = ensureBase(ctx);
  const run = ctx.deps.runTest(ctx.repo, ctx.spec.id, test, { root: base.dir, base: path.join(ctx.runDir, String(index + 1)) });
  const text = readLog(run.log);
  const seen = text === null ? run : { ...run, tail: text };
  const { kind, attributedTo } = classifyBase(link, seen, ctx.spec.files);
  return { testId: link.testId, runner: link.runner, kind, exitCode: run.exitCode, ran: run.ran, log: run.log, attributedTo, key };
}

const sourceOf = (repo, deps) => deps.sourceRoot || repo.root;

function resultFor(ctx, link, index) {
  const test = testFor(ctx.spec, link);
  const key = keyOf(sourceOf(ctx.repo, ctx.deps), test, link);
  const cached = ctx.cache.get(key);
  if (cached) return cached;
  return overBudget(ctx) ? budgetResult(link) : execute(ctx, link, test, key, index);
}

function runLinks(repo, spec, links, deps, prior) {
  const ctx = { repo, spec, links, deps, prior, base: null, runDir: null, started: clockOf(deps)(), cache: cacheOf(prior, spec) };
  try {
    return links.map((link, index) => resultFor(ctx, link, index));
  } finally {
    if (ctx.base) ctx.base.cleanup();
  }
}

function proveOnce(repo, spec, deps, file) {
  const links = redLinks(spec);
  if (!links.length) return null;
  const expected = expectedState(sourceOf(repo, deps), spec, links, deps.tree);
  const prior = readJson(file);
  if (matchesState(prior, spec, expected) && !hasTransient(prior)) return prior;
  const results = runLinks(repo, spec, links, deps, prior);
  const receipt = { baseline: spec.baseline, testDigest: expected.testDigest, results, ranAt: new Date(clockOf(deps)()).toISOString() };
  writeJson(file, receipt);
  return receipt;
}

function recordError(file, error) {
  try { writeJson(file, { error: error.message }); } catch { /* il check non cambia esito: resta «non verificato» */ }
}

// Esegue alla baseline i test legati a criteri red-green o green-green; un errore si registra in red.json senza alterare il check.
function proveRed(repo, spec, deps) {
  const file = path.join(repo.state, spec.id, 'red.json');
  try {
    return proveOnce(repo, spec, deps, file);
  } catch (error) {
    recordError(file, error);
    return { error: error.message };
  }
}


// Stato dei criteri calcolato da Caronte: il resoconto del worker resta solo `workerClaim`.
const UNVERIFIED = 'non verificato';
const GREEN_ONLY = 'soddisfatto-solo-verde';
const SATISFIED = new Set(['soddisfatto', GREEN_ONLY]);
const NOT_RED = 'non soddisfatto: test già verde alla baseline';
const NOT_GREEN = 'non soddisfatto: test non verde alla baseline (non è un refactoring)';
const NOT_ATTRIBUTABLE = UNVERIFIED + ': rosso non attribuibile';
const VALID_RED = new Set(['assertion', 'load-attributed']);

const redResultOf = (red, testId) => (red && Array.isArray(red.results) ? red.results.find(item => item.testId === testId) : undefined);

function redGreenStatus(result) {
  if (VALID_RED.has(result.kind)) return 'soddisfatto';
  return result.kind === 'pass' ? NOT_RED : NOT_ATTRIBUTABLE;
}

function greenGreenStatus(result) {
  return result.kind === 'pass' && result.ran >= 1 ? 'soddisfatto' : NOT_GREEN;
}

const BASE_STATUS = { 'red-green': redGreenStatus, 'green-green': greenGreenStatus };

function testStatus(expect, result, fresh) {
  if (!fresh.check) return UNVERIFIED;
  if (expect === 'green') return GREEN_ONLY;
  if (!fresh.red || !result) return UNVERIFIED;
  return BASE_STATUS[expect](result);
}

function criterionStatus(criterion, red, fresh) {
  const all = criterion.tests.map(testId => testStatus(criterion.expect, redResultOf(red, testId), fresh));
  const open = all.find(status => !SATISFIED.has(status));
  if (open !== undefined) return open;
  return all.includes(GREEN_ONLY) ? GREEN_ONLY : 'soddisfatto';
}

const claimOf = (handoff, id) => (handoff && typeof handoff[id] === 'string' ? handoff[id] : null);

function computedItem(criterion, red, handoff, fresh) {
  const item = { id: criterion.id, status: 'non provabile', workerClaim: claimOf(handoff, criterion.id) };
  if (hasValue(criterion.untestable)) return { ...item, reason: criterion.untestable };
  return { ...item, status: criterionStatus(criterion, red, fresh) };
}

const isProvable = criterion => Array.isArray(criterion.tests);
const reviewOf = items => {
  const proven = items.filter(item => item.status !== 'non provabile');
  if (!proven.length) return null;
  return proven.every(item => SATISFIED.has(item.status)) ? 'proven-pending-coordinator-review' : 'blocked';
};

function computeCriteria(spec, checkReceipt, redReceipt, handoff, freshness) {
  const fresh = { check: Boolean(freshness && freshness.check && checkReceipt && checkReceipt.passed), red: Boolean(freshness && freshness.red) };
  const linked = (spec.criteria || []).filter(isLinked);
  const criteria = linked.map(criterion => computedItem(criterion, redReceipt, handoff, fresh));
  return { criteria, review: reviewOf(criteria.filter((item, index) => isProvable(linked[index]))) };
}

// Criteri che il worker deve ancora riferire: quelli senza `tests` né `untestable`.
const workerRequired = spec => (spec.criteria || []).filter(criterion => !hasValue(criterion.tests)).map(criterion => criterion.id);
const hasLinked = spec => Array.isArray(spec.criteria) && spec.criteria.some(isProvable);

// Vista per la revisione: legge red.json e ricava le due freschezze dai controlli già calcolati.
function criteriaView(repo, spec, dir, { checks, freshness, report, tree, isolated }) {
  const red = readJson(path.join(dir, 'red.json'));
  const sourceRoot = isolated ? spec.isolation.candidateDir : repo.root;
  const fresh = { check: checks === 'pass' && freshness === 'current', red: Boolean(red) && redFreshness(repo, spec, red, isolated ? contentTree : tree, sourceRoot) };
  return computeCriteria(spec, { passed: checks === 'pass' }, red, report, fresh);
}

// Aggancio al resoconto e alla revisione: l'esito dei criteri con `tests` lo calcola Caronte.
const outcomeOf = status => (SATISFIED.has(status) ? 'soddisfatto' : status.split(':')[0]);

// Il resoconto deve contenere i criteri obbligatori; senza criteri legati li vuole tutti, come prima.
function coversRequired(spec, items) {
  if (!hasLinked(spec)) return items.length === spec.criteria.length;
  const ids = new Set(items.map(item => item && item.id));
  return workerRequired(spec).every(id => ids.has(id));
}

function computedCriterion(criterion, item) {
  return { id: criterion.id, description: criterion.description, outcome: outcomeOf(item.status), status: item.status,
    evidence: 'calcolato da Caronte', openConstraint: null, workerClaim: item.workerClaim };
}

function mergeComputed(spec, computed, fallback) {
  const byId = new Map(computed.criteria.map(item => [item.id, item]));
  return spec.criteria.map(criterion => (isProvable(criterion) ? computedCriterion(criterion, byId.get(criterion.id)) : fallback(criterion)));
}

function reportTexts(reported) {
  const pairs = [...reported].map(([id, item]) => [id, item.evidence]);
  return Object.fromEntries(pairs.filter(([, text]) => typeof text === 'string'));
}

function linkedCriteria(repo, spec, dir, { result, reported, fallback, tree }) {
  const view = criteriaView(repo, spec, dir, { checks: result.checks, freshness: result.freshness,
    report: reportTexts(reported), tree, isolated: Boolean(spec.isolation) });
  return mergeComputed(spec, view, fallback);
}

function acceptanceOf(spec, criteria, isMet) {
  if (!criteria.every(isMet)) return 'blocked';
  return spec.criteria.every(isProvable) ? 'proven-pending-coordinator-review' : 'worker-reported-met-pending-coordinator-review';
}

function redDigestOf(file) {
  if (!fs.existsSync(file)) return {};
  return { redDigest: sha(fs.readFileSync(file)) };
}

module.exports = { validateCriteria, linkedTests, buildBase, classifyBase, proveRed, redFreshness, computeCriteria, contentTree, criteriaView, workerRequired, hasLinked,
  coversRequired, linkedCriteria, acceptanceOf, redDigestOf };
