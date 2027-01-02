const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { deliveryEvent } = require('./telemetry.cjs');
const { filePath } = require('./icm.cjs');
const state = require('./state.cjs');
const budget = require('./formal/budget.cjs');
const { planRequirement } = require('./requirements.cjs');
const { superviseSync, stopSync } = require('./supervise.cjs');
const { digestOf, loadPolicy } = require('./formal/config.cjs');
const { validateCriteria, proveRed, contentTree, hasLinked, coversRequired, linkedCriteria, acceptanceOf, redDigestOf } = require('./criteria-proof.cjs');

const runner = 'node .claude/routing/delivery.cjs';
const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const writingProfiles = new Set(['implementazione-haiku', 'implementazione-sonnet', 'ecc-tdd-guide', 'ecc-build-error-resolver', 'ecc-java-build-resolver']);
const readingProfiles = new Set(['ricerca-haiku', 'ricerca-web-haiku', 'decisione-opus', 'ecc-typescript-reviewer', 'ecc-java-reviewer', 'ecc-csharp-reviewer', 'ecc-code-reviewer']);
const eccFull = () => process.env.CARONTE_ECC_FULL === '1';
// Profilo che esegue una catena ICM: sola lettura più i comandi icm.cjs status|gate|check (checkpoint di avanzamento).
const CHAIN_PROFILE = 'catena-icm';
const CHAIN_COMMAND = /^node \.claude\/routing\/icm\.cjs (status|gate|check) [\w@+=:,.\/-]+\.json(?: [\w.-]+)?$/;
// Profilo che scrive la catena ICM (Opus): solo run.json, CONTEXT.md e input sotto .icm, più icm.cjs status|gate.
const ARCHITECT_PROFILE = 'architetto-icm';
const ARCHITECT_COMMAND = /^node \.claude\/routing\/icm\.cjs (status|gate) [\w@+=:,.\/-]+\.json(?: [\w.-]+)?$/;
const isKitProfile = profile => writingProfiles.has(profile) || readingProfiles.has(profile) || profile === CHAIN_PROFILE || profile === ARCHITECT_PROFILE;
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
function save(file, data) {
  const tmp = file + '.' + randomUUID() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
}
function git(root, args, env = process.env, input) {
  const result = spawnSync('git', ['--literal-pathspecs', ...args], {
    cwd: root, env, input, encoding: 'utf8', timeout: 20000, maxBuffer: 24 * 1024 * 1024, windowsHide: true,
  });
  if (result.status !== 0) throw Error((result.stderr || result.error?.message || 'Git non riuscito').trim());
  return result.stdout;
}
function locate(root) {
  root = fs.realpathSync.native(root);
  const gitRoot = fs.realpathSync.native(git(root, ['rev-parse', '--show-toplevel']).trim());
  if (gitRoot !== root) throw Error('Esegui dalla root del worktree Git del progetto.');
  return { root, state: path.join(git(root, ['rev-parse', '--absolute-git-dir']).trim(), 'claude-routing-work') };
}
function relativeFile(root, name, write = false) {
  if (typeof name !== 'string' || /[\\\x00-\x1f]/.test(name) || name.split('/').some(part => ['', '.', '..'].includes(part))) {
    throw Error('Usa un percorso file relativo con slash: ' + name);
  }
  if (/^\.git(?:\/|$)/i.test(name) ||
      (write && /^\.claude\/(?:routing\/|hooks\/|settings[^/]*\.json$)/i.test(name))) {
    throw Error('File di controllo riservato all’orchestratore: ' + name);
  }
  const file = filePath(root, name);
  if (fs.existsSync(file) && (!fs.lstatSync(file).isFile() || fs.realpathSync(file) !== file)) {
    throw Error('Il piano richiede file regolari, senza link: ' + name);
  }
  return file;
}
function tree(root, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-routing-index-'));
  try {
    const env = { ...process.env, GIT_INDEX_FILE: path.join(dir, 'index') };
    git(root, ['read-tree', '--empty'], env);
    const existing = files.filter(name => fs.existsSync(relativeFile(root, name)));
    if (existing.length) git(root, ['add', '-f', '--', ...existing], env);
    return git(root, ['write-tree'], env).trim();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
// Baseline v3: gli oggetti Git contengono i byte effettivi del worktree.
// Non consultare attributi o filtri definiti dal repository.
function rawTree(root, files, temporaryObjects = false) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-routing-raw-index-'));
  try {
    const env = { ...process.env, GIT_INDEX_FILE: path.join(dir, 'index') };
    // Le verifiche non devono scrivere nel database oggetti del repository.
    // La creazione della baseline conserva invece gli oggetti per il diff successivo.
    if (temporaryObjects) {
      env.GIT_OBJECT_DIRECTORY = path.join(dir, 'objects');
      fs.mkdirSync(env.GIT_OBJECT_DIRECTORY);
    }
    git(root, ['read-tree', '--empty'], env);
    for (const name of files) {
      const file = relativeFile(root, name);
      if (!fs.existsSync(file)) continue;
      const stat = fs.statSync(file);
      const blob = git(root, ['hash-object', '-w', '--no-filters', '--stdin'], env, fs.readFileSync(file)).trim();
      const mode = stat.mode & 0o111 ? '100755' : '100644';
      git(root, ['update-index', '-z', '--index-info'], env, `${mode} ${blob}\t${name}\0`);
    }
    return git(root, ['write-tree'], env).trim();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const planTree = (root, spec, files) => spec.baselineVersion === 3 ? rawTree(root, files) : tree(root, files);
// Node esegue i test TypeScript senza opzioni dalla 22.18; dalla 22.6 alla 22.17 serve l'opzione sperimentale.
function nodeTypeScriptFlags(file, features = process.features, version = process.versions.node) {
  if (!/\.[cm]?ts$/i.test(file) || features.typescript) return [];
  const [major, minor] = version.split('.').map(Number);
  if (major === 22 && minor >= 6 && minor < 18) return ['--experimental-strip-types'];
  throw Error('Node ' + version + ' non esegue test TypeScript: serve Node 22.18 o successivo.');
}
function testCommand(root, test) {
  if (!test || typeof test.because !== 'string' || !test.because.trim()) throw Error('Indica perché ogni test è impattato.');
  const identified = (value, pattern) => {
    if (typeof value !== 'string' || !pattern.test(value)) throw Error('Selettore di test mancante o troppo ampio.');
    return value;
  };
  const fullName = /^[A-Za-z_][\w$]*(?:\.[A-Za-z_][\w$]*)+$/;
  const exactName = () => {
    const text = identified(test.selector, /^[^\x00-\x1f]{1,200}$/);
    return '^' + text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$';
  };
  const fileFor = suffix => {
    const file = relativeFile(root, test.file);
    if (!suffix.test(test.file)) throw Error('File test/progetto inadatto a ' + test.runner);
    return file;
  };
  switch (test.runner) {
    case 'node': {
      const file = fileFor(/\.[cm]?[jt]s$/i);
      return [process.execPath, [...nodeTypeScriptFlags(test.file), '--test', '--test-reporter=tap', ...(test.selector ? ['--test-name-pattern', exactName()] : []), file], root];
    }
    case 'vitest':
      return [process.execPath, [path.join(root, 'node_modules/vitest/vitest.mjs'), 'run', ...(test.selector ? ['-t', exactName()] : []), fileFor(/\.[cm]?[jt]sx?$/i)], root];
    case 'jest':
      return [process.execPath, [path.join(root, 'node_modules/jest/bin/jest.js'), '--runInBand', '--runTestsByPath', ...(test.selector ? ['-t', exactName()] : []), fileFor(/\.[cm]?[jt]sx?$/i)], root];
    case 'pytest':
      return [process.platform === 'win32' ? 'python' : 'python3', ['-m', 'pytest', fileFor(/\.py$/i) +
        (test.selector ? '::' + identified(test.selector, /^[A-Za-z_]\w*(?:::[A-Za-z_]\w*)?$/) : '')], root];
    case 'dotnet':
      return ['dotnet', ['test', fileFor(/\.(?:cs|fs|vb)proj$/i), '--filter', 'FullyQualifiedName=' + identified(test.selector, fullName)], root];
    case 'maven': {
      const dir = path.dirname(fileFor(/(?:^|\/)pom\.xml$/i));
      const selector = identified(test.selector, /^[A-Za-z_][\w.]*(?:#[A-Za-z_]\w*)?$/);
      const args = ['-Dtest=' + selector, 'test'];
      return process.platform === 'win32' ? ['cmd.exe', ['/d', '/c', 'mvn', ...args], dir] : ['mvn', args, dir];
    }
    case 'gradle': {
      const dir = path.dirname(fileFor(/(?:^|\/)gradlew(?:\.bat)?$/));
      const task = identified(test.task, /^(?::[A-Za-z][\w-]*)*:test$/);
      const args = [task, '--tests', identified(test.selector, fullName)];
      return process.platform === 'win32'
        ? ['cmd.exe', ['/d', '/c', 'gradlew.bat', ...args], dir]
        : [path.join(dir, 'gradlew'), args, dir];
    }
    default:
      throw Error('Runner mirato non previsto: ' + test.runner + '. La verifica alternativa spetta all’orchestratore.');
  }
}

// ---------------------------------------------------------------- consegna isolata (opt-in, vedi .icm/isolamento/DESIGN-L3.md)
// Con CARONTE_ISOLATION=1 il worker scrive solo in una copia candidata fuori dal repository; check e review congelano il
// candidato, apply (solo coordinatore) applica la patch verificata. Senza isolamento nulla di questo viene eseguito.
function isolationModule(root) {
  const loaded = require('./isolation-guard.cjs').loadIsolation(root);
  if (!loaded.active) return null;
  if (loaded.error) throw loaded.error;
  return loaded.module;
}
const within = (child, parent) => {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
};
// Percorso reale anche se il file non esiste ancora: risolve l'antenato esistente più profondo (segue i symlink).
function realResolve(target) {
  let current = path.resolve(target);
  const tail = [];
  while (!fs.existsSync(current)) {
    const parent = path.dirname(current);
    if (parent === current) break;
    tail.unshift(path.basename(current));
    current = parent;
  }
  return path.join(fs.realpathSync.native(current), ...tail);
}
function candidateRoot(repo) {
  const given = process.env.CARONTE_ISOLATION_WORK;
  if (given && path.isAbsolute(given) && !within(realResolve(given), repo.root)) return path.resolve(given);
  const home = os.homedir();
  const base = process.platform === 'win32' ? (process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'))
    : (process.env.XDG_STATE_HOME || path.join(home, '.local', 'state'));
  return path.join(base, 'caronte', 'candidates');
}
function hostStateDir(repo) {
  const dir = path.join(repo.state, 'isolation');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}
function prepareCandidate(repo, mod, spec, files, id) {
  if (!spec.tests.length) throw Error('Modalità isolata: il piano richiede almeno un test mirato.');
  if (!Array.isArray(spec.criteria) || !spec.criteria.length) throw Error('Modalità isolata: il piano richiede criteri di accettazione.');
  const inHead = new Set(git(repo.root, ['ls-tree', '-r', '--name-only', '-z', 'HEAD', '--', ...files]).split('\0').filter(Boolean));
  for (const name of files) {
    if (mod.isProtectedPath(name) || SECRET_PATH.test(name)) throw Error('Modalità isolata: file protetto o segreto non scrivibile da un worker: ' + name);
    if (fs.existsSync(filePath(repo.root, name)) && !inHead.has(name)) throw Error('Modalità isolata: il file non è in HEAD (esegui il commit prima del piano): ' + name);
  }
  const tracked = files.filter(name => inHead.has(name));
  const dirty = tracked.length ? git(repo.root, ['diff', '--name-only', '-z', 'HEAD', '--', ...tracked]).split('\0').filter(Boolean) : [];
  if (dirty.length) throw Error('Modalità isolata: file con modifiche non committate (esegui il commit prima del piano): ' + dirty.join(', '));
  const base = candidateRoot(repo);
  fs.mkdirSync(base, { recursive: true, mode: 0o700 });
  const hash = require('node:crypto').createHash('sha256').update(repo.root).digest('hex').slice(0, 8);
  const candidateDir = fs.mkdtempSync(path.join(base, hash + '-' + id.slice(0, 8) + '-'));
  try {
    fs.chmodSync(candidateDir, 0o700);
    const baseCommit = git(repo.root, ['rev-parse', '--verify', 'HEAD^{commit}']).trim();
    mod.exportCommit(repo.root, baseCommit, candidateDir);
    return { candidateDir: fs.realpathSync.native(candidateDir), baseCommit, exportDigest: mod.digestTree(candidateDir) };
  } catch (error) {
    fs.rmSync(candidateDir, { recursive: true, force: true });
    throw error;
  }
}
// fresh: la copia deve essere ancora quella esportata (prima della delega); altrimenti basta che esista (ripresa).
function verifyCandidate(root, spec, fresh = true) {
  const mod = isolationModule(root);
  if (!mod) throw Error('Isolamento disattivato a metà consegna: ricrea il piano.');
  if (!fs.existsSync(spec.isolation.candidateDir)) throw Error('Copia candidata mancante: ricrea il piano.');
  if (fresh && mod.digestTree(spec.isolation.candidateDir) !== spec.isolation.exportDigest) {
    throw Error('La copia candidata è stata modificata prima della delega: ricrea il piano.');
  }
}

// Profilo scrivibile: stringa ammessa e non di sola lettura.
function validPlanProfile(spec) {
  return !!spec && typeof spec.profile === 'string' && /^[\w:.-]+$/.test(spec.profile) && !readingProfiles.has(spec.profile);
}
function checkPlanShape(spec) {
  if (!validPlanProfile(spec)) throw Error('Profilo di scrittura mancante.');
  if (!Array.isArray(spec.files) || !spec.files.length || !Array.isArray(spec.tests)) throw Error('Indica i file scrivibili e il piano dei test.');
  if (spec.capabilities !== undefined && !require('./icm.cjs').validCapabilities(spec.capabilities)) throw Error('capabilities deve essere una lista di nomi univoci.');
}
function checkNoTestsReason(spec) {
  if (!spec.tests.length && (typeof spec.noTestsReason !== 'string' || !spec.noTestsReason.trim())) {
    throw Error('Indica un motivo se la modifica non ha test applicativi pertinenti.');
  }
}
function checkPlanInputs(spec) {
  if (spec.inputs !== undefined && !Array.isArray(spec.inputs)) throw Error('inputs deve essere un array di file.');
}
// Un criterio valido ha ID ammesso (1-80 caratteri) e descrizione non vuota.
function validCriterionShape(c) {
  return !!c && typeof c.id === 'string' && /^[\w.-]{1,80}$/.test(c.id) && typeof c.description === 'string' && !!c.description.trim();
}
function hasDuplicateIds(criteria) {
  return new Set(criteria.map(c => c.id)).size !== criteria.length;
}
function checkPlanCriteria(spec) {
  if (spec.criteria === undefined) return;
  if (!Array.isArray(spec.criteria) || !spec.criteria.every(validCriterionShape) || hasDuplicateIds(spec.criteria)) {
    throw Error('criteria deve contenere ID univoci e descrizioni non vuote.');
  }
}
function planInputs(spec, files) {
  return [...new Set([...files, ...spec.tests.map(t => t.file), ...(spec.inputs || [])])];
}
function candidateFor(repo, spec, files, id) {
  const mod = isolationModule(repo.root);
  return mod ? prepareCandidate(repo, mod, spec, files, id) : null;
}
// Il riferimento al requisito lo calcola Caronte: quello scritto da chi delega si scarta.
function withoutRef(spec) {
  const rest = { ...spec };
  delete rest.requirementRef;
  return rest;
}
function plan(root, spec) {
  const repo = locate(root);
  checkPlanShape(spec);
  for (const name of spec.files) relativeFile(repo.root, name, true);
  for (const test of spec.tests) testCommand(repo.root, test);
  checkNoTestsReason(spec);
  checkPlanInputs(spec);
  checkPlanCriteria(spec);
  validateCriteria(spec, test => ({ id: testId(test), runner: test.runner }));
  const requirementRef = planRequirement(repo.root, spec);
  const files = [...new Set(spec.files)];
  const inputs = planInputs(spec, files);
  // Mantiene separati gli input espliciti dai file aggiunti implicitamente a
  // planInputs perché scrivibili; i piani storici non attestano tale distinzione.
  const identity = name => {
    const file = relativeFile(repo.root, name);
    return fs.existsSync(file) ? fs.realpathSync(file) : file;
  };
  const outputs = new Set(files.map(identity));
  // Un test elencato come output può essere corretto nel ciclo red-green.
  // Gli input dichiarati esplicitamente restano vincolanti anche se coincidono.
  const admissionInputs = [...new Set([...(spec.inputs || []), ...spec.tests.map(t => t.file).filter(name => !outputs.has(identity(name)))])];
  const id = randomUUID();
  const baseline = rawTree(repo.root, files);
  for (const input of inputs) relativeFile(repo.root, input);
  const isolation = candidateFor(repo, spec, files, id);
  fs.mkdirSync(path.join(repo.state, id), { recursive: true, mode: 0o700 });
  save(path.join(repo.state, id, 'plan.json'), { ...withoutRef(spec), id, files, inputs, admissionInputs, admissionInputVersion: 2, baselineVersion: 3, baseline, ...(isolation ? { isolation } : {}), ...(requirementRef ? { requirementRef } : {}) });
  return { id, files, tests: spec.tests, command: runner + ' check ' + id, ...(isolation ? { candidateDir: isolation.candidateDir } : {}) };
}
// Vincolo aperto: null, undefined o testo non vuoto.
function validConstraint(value) {
  return value === null || value === undefined || (typeof value === 'string' && !!value.trim());
}
function validClaim(item) {
  return ['soddisfatto', 'non soddisfatto', 'non verificato'].includes(item.outcome) &&
    typeof item.evidence === 'string' && !!item.evidence.trim() && validConstraint(item.openConstraint);
}
function handoffEntry(item, expected, seen) {
  if (!item || !expected.has(item.id) || seen.has(item.id)) throw Error('Criterio sconosciuto o duplicato: ' + item?.id);
  seen.add(item.id);
  if (!validClaim(item)) throw Error('Ogni criterio richiede outcome, prova e vincolo aperto (testo o null): ' + item.id);
  return { id: item.id, description: expected.get(item.id).description, outcome: item.outcome,
    evidence: item.evidence.trim(), openConstraint: item.openConstraint ?? null };
}
function handoff(root, id, report) {
  const repo = locate(root), spec = load(repo, id);
  if (!Array.isArray(spec.criteria) || !spec.criteria.length) throw Error('Il piano non dichiara criteri di accettazione.');
  if (!report || !Array.isArray(report.criteria)) throw Error('Il resoconto deve contenere l’esito di ogni criterio.');
  const expected = new Map(spec.criteria.map(item => [item.id, item]));
  if (!coversRequired(spec, report.criteria)) throw Error('Il resoconto deve coprire tutti i criteri, senza duplicati.');
  const seen = new Set();
  const criteria = report.criteria.map(item => handoffEntry(item, expected, seen));
  const file = path.join(repo.state, id, 'worker-handoff.json');
  save(file, { criteria, reportedAt: new Date().toISOString() });
  return { file, criteria };
}
function loadReview(root, id) {
  if (!idPattern.test(id || '')) throw Error('REVIEW_ID non valido.');
  return readOrNull(path.join(locate(root).state, id, 'review.json'));
}
function load(repo, id) {
  if (!idPattern.test(id || '')) throw Error('REVIEW_ID non valido.');
  return read(path.join(repo.state, id, 'plan.json'));
}
function loadPlan(root, id) {
  return { ...load(locate(root), id), id };
}
const active = repo => state.readGrant(repo.state);
function assignmentFor(repo, event) {
  const grant = active(repo);
  if (!grant || grant.session !== event.session_id) return null;
  return { grant, spec: load(repo, grant.id) };
}
function matchesAssignment(assignment, event) {
  if (!assignment) return false;
  return assignment.spec.profile === event.agent_type || assignment.grant.agent === event.agent_id;
}
function isManagedWorker(root, event) {
  if (!event.agent_id) return false;
  if (isKitProfile(event.agent_type)) return true;
  return matchesAssignment(assignmentFor(locate(root), event), event);
}
function requireUnreviewed(repo, id) {
  if (fs.existsSync(path.join(repo.state, id, 'review.json'))) throw Error('Piano già revisionato. Prepara un nuovo REVIEW_ID.');
}
// Identità della richiesta: la stessa chiamata ripetuta è un nuovo tentativo, una chiamata diversa chiede un secondo permesso.
function requestOf(id, event) {
  const { subagent_type: profile, prompt = '' } = event.tool_input;
  const requestDigest = digestOf({ id, session: event.session_id, profile, prompt: String(prompt) });
  return { id, session: event.session_id, requestId: event.tool_use_id || requestDigest, requestDigest };
}
// Chi può aprire una delega scrivibile: solo la sessione principale, nello stesso worktree e con il profilo del piano.
function requireOrchestrator(spec, { agent_id: agent, session_id: session, tool_input: input = {} }) {
  if (agent || !session) throw Error('Solo la sessione orchestratore può aprire una delega scrivibile.');
  if (input.isolation === 'worktree') throw Error('Prepara ed esegui il piano nello stesso worktree del worker.');
  if (spec.profile !== input.subagent_type) throw Error('Il profilo della delega deve corrispondere al piano.');
}
// Solo la risorsa locale "main" è mappata dall'host: alias arbitrari non identificano worktree reali.
function checkScheduleRequest(root, spec, profile, stage, current, requestedInputs = [], requestedCapabilities = []) {
  const task = current.input.effectivePlan.tasks.find(item => item.stage === stage.id);
  const choice = task && current.solution.schedule.witness[task.taskId];
  const fail = (code, message) => { throw Object.assign(Error(message), { code }); };
  if (!task || !choice) fail('FV_SCHEDULE_INVALID', 'Task della soluzione assente.');
  if (choice.profile !== profile || choice.profile !== spec.profile)
    fail('FV_DISPATCH_PROFILE', 'Profilo del worker diverso dalla soluzione.');
  const actual = fs.realpathSync(git(root, ['rev-parse', '--show-toplevel']).trim());
  if (actual !== fs.realpathSync(root) || task.worktreeId !== 'main')
    fail('FV_DISPATCH_WORKTREE', 'Worktree non mappato alla risorsa del piano.');
  if (task.access !== 'write') fail('FV_PLAN_READ_ONLY', 'La fase formale è in sola lettura.');
  const validCapabilities = require('./icm.cjs').validCapabilities;
  const stageCaps = stage.capabilities ?? [], deliveryCaps = spec.capabilities ?? [];
  if (!validCapabilities(stageCaps) || !validCapabilities(deliveryCaps) || !validCapabilities(requestedCapabilities))
    fail('FV_DISPATCH_CAPABILITY', 'Contratto delle capacità non valido.');
  const stageSet = new Set(stageCaps), deliverySet = new Set(deliveryCaps);
  if (deliveryCaps.some(name => !stageSet.has(name)) || requestedCapabilities.some(name => !stageSet.has(name) || !deliverySet.has(name)))
    fail('FV_DISPATCH_CAPABILITY', 'Capacità non attestata dal contratto ICM e dalla consegna.');
  const allowed = new Set(stage.outputs.map(file => require('./icm.cjs').filePath(root, file)));
  if (spec.files.some(file => !allowed.has(require('./icm.cjs').filePath(root, file))))
    fail('FV_DISPATCH_SCOPE', 'File di consegna fuori dagli output della fase ICM.');
  const icmInputs = new Set([stage.contract, ...stage.inputs, ...stage.outputs].map(file => require('./icm.cjs').filePath(root, file)));
  const deliveryInputs = new Set((spec.inputs || []).map(file => require('./icm.cjs').filePath(root, file)));
  if (requestedInputs.some(file => !icmInputs.has(require('./icm.cjs').filePath(root, file)) || !deliveryInputs.has(require('./icm.cjs').filePath(root, file))))
    fail('FV_DISPATCH_SCOPE', 'Input richiesto fuori dal contratto ICM o dalla consegna.');
}
// Uno snapshot locale è soltanto un confronto di premesse: non costituisce
// autorità host e non può sostituire la verifica del broker.
function prepareAdmissionSnapshot(root, reviewId, manifest, stageId, requestDigest) {
  const icm = require('./icm.cjs'), repo = locate(root), spec = load(repo, reviewId);
  const run = icm.loadRun(repo.root, manifest);
  const stage = run.data.stages.find(item => item.id === stageId);
  if (!stage) throw Error('Fase sconosciuta.');
  if (spec.baselineVersion !== 3 || ![1, 2].includes(spec.admissionInputVersion) || !Array.isArray(spec.admissionInputs) ||
      !spec.admissionInputs.every(name => typeof name === 'string') || new Set(spec.admissionInputs).size !== spec.admissionInputs.length)
    throw Object.assign(Error('Piano privo di distinzione attestata tra input e output.'), { code: 'FV_ADMISSION_INPUT_CONTRACT' });
  // planInputs include automaticamente i file scrivibili; il contratto
  // versionato conserva separatamente quelli richiesti come input.
  const declared = [stage.contract, ...stage.inputs];
  const outputPaths = new Set([...stage.outputs, ...spec.files].map(name => {
    const file = icm.filePath(repo.root, name);
    return fs.existsSync(file) ? fs.realpathSync(file) : file;
  }));
  const inputs = [...new Set([...declared, ...spec.admissionInputs])].sort();
  const contents = inputs.map(name => {
    const file = icm.filePath(repo.root, name), real = fs.existsSync(file) ? fs.realpathSync(file) : file;
    if (outputPaths.has(file) || outputPaths.has(real))
      throw Object.assign(Error('Input e output sovrapposti senza snapshot distinto.'), { code: 'FV_ADMISSION_AMBIGUOUS_INPUT' });
    icm.filePath(repo.root, name, true);
    return [name, fs.readFileSync(file).toString('base64')];
  });
  const current = read(path.join(run.stateDir, 'schedule-active.json'));
  const fresh = require('./formal/planner.cjs').checkSchedulePremises(run, stageId, current);
  const receipts = stage.dependsOn.map(id => {
    if (!icm.valid(fresh, id).ok) throw Object.assign(Error('Ricevuta non valida.'), { code: 'FV_DISPATCH_WAIT' });
    return [id, read(path.join(fresh.stateDir, id + '.json'))];
  });
  // La copia serializzata non condivide oggetti mutabili con il chiamante.
  return JSON.parse(JSON.stringify({ root: repo.root, reviewId, manifest: path.relative(repo.root, run.manifest), stageId,
    runId: run.data.runId, requestDigest, plan: spec, manifestData: run.data,
    solution: current.solution, policyDigest: loadPolicy({ root: repo.root }).digest,
    inputs: contents, receipts, baseline: rawTree(repo.root, spec.files, true) }));
}
function checkAdmissionSnapshot(snapshot) {
  const current = prepareAdmissionSnapshot(snapshot.root, snapshot.reviewId, snapshot.manifest, snapshot.stageId, snapshot.requestDigest);
  if (digestOf(snapshot) !== digestOf(current))
    throw Object.assign(Error('Premesse di ammissione cambiate.'), { code: 'FV_ADMISSION_STALE' });
}
// Costruisce un valore diagnostico dai dati osservati nel processo host. Non
// registra né autorizza: il canale chiamante deve autenticare l'evento.
function buildHostAdmission(root, reviewId, event, manifest, stageId) {
  const repo = locate(root), spec = load(repo, reviewId);
  requireOrchestrator(spec, event);
  const request = requestOf(reviewId, event);
  return buildAdmissionFromIdentity(repo.root, reviewId, { ...request, profile: event.tool_input.subagent_type }, manifest, stageId, true);
}
// Il chiamante deve ottenere identity dal record protetto; questo calcolo non è autorità.
function buildAdmissionFromIdentity(root, reviewId, identity, manifest, stageId, checkBaseline = false) {
  const icm = require('./icm.cjs');
  const repo = locate(root), spec = load(repo, reviewId);
  requireUnreviewed(repo, reviewId);
  const run = icm.loadRun(repo.root, manifest);
  const stage = run.data.stages.find(item => item.id === stageId);
  if (!stage) throw Error('Fase sconosciuta.');
  if (spec.baselineVersion !== 3 || ![1, 2].includes(spec.admissionInputVersion) || !Array.isArray(spec.admissionInputs) ||
      !spec.admissionInputs.every(name => typeof name === 'string') || new Set(spec.admissionInputs).size !== spec.admissionInputs.length)
    throw Object.assign(Error('Piano privo di distinzione attestata tra input e output.'), { code: 'FV_ADMISSION_INPUT_CONTRACT' });
  const resolved = name => {
    const file = icm.filePath(repo.root, name);
    return fs.existsSync(file) ? fs.realpathSync(file) : file;
  };
  const outputs = new Set([...stage.outputs, ...spec.files].map(resolved));
  if ([stage.contract, ...stage.inputs, ...spec.admissionInputs].some(name => outputs.has(resolved(name))))
    throw Object.assign(Error('Input e output sovrapposti senza snapshot distinto.'), { code: 'FV_ADMISSION_AMBIGUOUS_INPUT' });
  const current = read(path.join(run.stateDir, 'schedule-active.json'));
  const fresh = require('./formal/planner.cjs').checkSchedulePremises(run, stageId, current);
  checkScheduleRequest(repo.root, spec, identity.profile, stage, current);
  if (checkBaseline && spec.baseline !== rawTree(repo.root, spec.files, true)) throw Error('Baseline superata.');
  const task = current.input.effectivePlan.tasks.find(item => item.stage === stageId);
  if (!task || current.input.effectivePlan.tasks.filter(item => item.stage === stageId).length !== 1) throw Error('Task della soluzione non univoco.');
  const binding = { runId: current.solution.schedule.runId, revision: current.solution.schedule.revision, solutionDigest: current.solution.digest };
  const stages = new Map(current.input.effectivePlan.tasks.map(item => [item.taskId, item.stage]));
  const readiness = require('./formal/dispatch.cjs').readiness(current.input, task.taskId, {
    passed: predecessor => stages.has(predecessor) && icm.valid(fresh, stages.get(predecessor)).ok,
    released: predecessor => require('./formal/dispatch-state.cjs').isReleased(repo.state, binding, predecessor),
  });
  if (readiness.code !== 'FV_DISPATCH_READY') throw Object.assign(Error('Dispatch non pronto.'), { code: readiness.code });
  const request = identity;
  const files = [...new Set([stage.contract, ...stage.inputs, ...spec.admissionInputs])].sort();
  const inputs = files.map(name => [name, fs.readFileSync(icm.filePath(repo.root, name, true)).toString('base64')]);
  const receipts = stage.dependsOn.map(id => {
    if (!icm.valid(fresh, id).ok) throw Error('Ricevuta non valida.');
    return [id, read(path.join(fresh.stateDir, id + '.json'))];
  });
  const certificate = { schemaVersion: 1, runId: fresh.data.runId, stageId, session: request.session,
    requestId: request.requestId, reviewId, solutionDigest: current.solution.digest,
    baselineDigest: digestOf(spec.baseline), policyDigest: loadPolicy({ root: repo.root }).digest,
    inputDigest: digestOf({ requestDigest: request.requestDigest, inputs, plan: spec }), receiptsDigest: digestOf(receipts) };
  const checked = require('./formal/admission.cjs').validateAdmission(certificate);
  if (!checked.ok) throw Object.assign(Error('Dati host non validi: ' + checked.field), { code: 'FV_ADMISSION_INVALID' });
  return checked.admission;
}
// Transizione separata dal broker: state.authorize verifica nuovamente sotto
// lock il record host, la richiesta, le premesse e il binding. Il chiamante
// deve aver già preparato i controlli del piano e il binding di schedule.
// Il percorso di produzione rimane bloccato in requireGrantReady.
function publishCertifiedGrant(dir, request, admissionContext, certificate, validate, verify, binding) {
  const parsed = require('./formal/admission.cjs').validateAdmission(certificate);
  if (!parsed.ok || !admissionContext || !binding || typeof validate !== 'function' || typeof verify !== 'function')
    throw Object.assign(Error('Ammissione certificata incompleta.'), { code: 'FV_ADMISSION_INVALID' });
  return state.authorize(dir, { ...request, admission: parsed.admission, admissionContext }, validate, verify, binding);
}
// Esperimento isolato: la produzione non chiama questo punto di ingresso.
// La richiesta contabile è derivata dal riferimento host, mai da decisionDigest esterno.
function publishBudgetedCertifiedGrant(dir, request, context, certificate, validate, verify, binding) {
  const admissions = require('./formal/admission.cjs');
  const checked = admissions.validateAdmission(certificate);
  if (!checked.ok) throw Object.assign(Error('Certificato non valido.'), { code: 'FV_ADMISSION_INVALID' });
  const authority = admissions.readAuthority(checked.admission, context), host = authority.host;
  const identity = host?.identity;
  if (!host?.root || path.resolve(state.stateDir(host.root)) !== path.resolve(dir) || !identity ||
      identity.session !== request.session || identity.requestId !== request.requestId || identity.requestDigest !== request.requestDigest ||
      checked.admission.session !== request.session || checked.admission.requestId !== request.requestId || checked.admission.reviewId !== request.id)
    throw Object.assign(Error('Identità contabile non attestata.'), { code: 'FV_ADMISSION_MISMATCH' });
  const config = budget.configOf(host.root);
  if (config.mode !== 'enforce' || config.budgetMode !== 'reserve')
    throw Object.assign(Error('Budget enforce/reserve richiesto.'), { code: 'BUDGET_UNCERTAIN' });
  const booking = { session: identity.session, requestId: identity.requestId, requestDigest: identity.requestDigest,
    decisionDigest: checked.digest, kind: 'delega' };
  const beforeCommit = grant => {
    try { return validate(grant); } catch (error) {
      if (!grant && error && typeof error === 'object') error.budgetNotStarted = true;
      throw error;
    }
  };
  return budget.guarded(host.root, booking, () => publishCertifiedGrant(dir, request, context, checked.admission, beforeCommit, verify, binding), config).value;
}
// admission() ripete sotto lock la valutazione del percorso leggero e ritorna { effects }: il debito cambia solo se la delega nasce.
function authorize(root, id, event, admission = () => ({}), scheduleRef = null) {
  require('./formal/effects.cjs').ensureEffect(root, 'host.apply');
  const repo = locate(root), spec = load(repo, id);
  requireOrchestrator(spec, event);
  requireUnreviewed(repo, id);
  if (spec.isolation) verifyCandidate(root, spec, !active(repo)?.agent);
  const request = requestOf(id, event);
  let preparedSnapshot = null;
  // Verifica prima di riservare quota; la stessa verifica viene ripetuta sotto lock.
  if (scheduleRef) {
    const current = JSON.parse(fs.readFileSync(path.join(scheduleRef.run.stateDir, 'schedule-active.json'), 'utf8'));
    require('./formal/planner.cjs').checkSchedulePremises(scheduleRef.run, scheduleRef.stage.id, current);
    checkScheduleRequest(root, spec, event.tool_input.subagent_type, scheduleRef.stage, current, scheduleRef.requestedInputs, scheduleRef.requestedCapabilities);
    preparedSnapshot = prepareAdmissionSnapshot(repo.root, id, path.relative(repo.root, scheduleRef.run.manifest), scheduleRef.stage.id, request.requestDigest);
    require('./formal/admission.cjs').requireGrantReady({ root: repo.root, reviewId: id, event,
      manifest: path.relative(repo.root, scheduleRef.run.manifest), stageId: scheduleRef.stage.id });
  }
  // Prima la prenotazione, poi la delega: i due lock non sono mai annidati.
  let scheduleCheck = () => {}, scheduleBinding = null;
  const authorizeState = () => state.authorize(repo.state, request, grant => {
    if (preparedSnapshot) checkAdmissionSnapshot(preparedSnapshot);
    scheduleCheck();
    if (scheduleBinding) require('./formal/dispatch-state.cjs').requireFreshAttempt(repo.state, scheduleBinding, grant);
    const { effects } = admission();
    requireUnreviewed(repo, id);
    if (!grant && spec.baseline !== planTree(repo.root, spec, spec.files)) throw Object.assign(Error('Baseline superata. Ricrea il piano prima di delegare.'), { budgetNotStarted: true });
    return effects;
  }, () => require('./formal/effects.cjs').checkEffect(root, 'host.apply'), scheduleBinding);
  const guarded = () => {
    if (!scheduleRef) return authorizeState();
    const { run, stage, solution } = scheduleRef;
    const active = JSON.parse(fs.readFileSync(path.join(run.stateDir, 'schedule-active.json'), 'utf8'));
    const taskId = active.input.effectivePlan.tasks.find(item => item.stage === stage.id)?.taskId;
    if (!taskId) throw Object.assign(Error('Task della soluzione assente.'), { code: 'FV_SCHEDULE_INVALID' });
    return require('./formal/schedule.cjs').withStarted(run.stateDir, solution.digest, taskId, current => {
      scheduleBinding = { runId: current.solution.schedule.runId, taskId, revision: current.solution.schedule.revision, solutionDigest: current.solution.digest };
      scheduleCheck = () => {
        const fresh = require('./formal/planner.cjs').checkSchedulePremises(run, stage.id, current);
        checkScheduleRequest(root, spec, event.tool_input.subagent_type, stage, current, scheduleRef.requestedInputs, scheduleRef.requestedCapabilities);
        const stages = new Map(current.input.effectivePlan.tasks.map(item => [item.taskId, item.stage]));
        const result = require('./formal/dispatch.cjs').readiness(current.input, taskId, {
          passed: predecessor => stages.has(predecessor) && require('./icm.cjs').valid(fresh, stages.get(predecessor)).ok,
          released: predecessor => require('./formal/dispatch-state.cjs').isReleased(repo.state, scheduleBinding, predecessor),
        });
        if (result.code !== 'FV_DISPATCH_READY') throw Object.assign(Error('Dispatch in attesa dei predecessori.'), result);
      };
      scheduleCheck();
    }, authorizeState);
  };
  return budget.guarded(repo.root, { ...request, kind: 'delega' }, guarded).warning;
}
// Modalità isolata (opt-in, CARONTE_ISOLATION=1): ogni worker è default-deny, anche un agent ECC nativo o non del kit.
// Se l'isolamento è richiesto ma il modulo non è valido, loadIsolation restituisce l'errore e si nega (mai fallback).
const LEGACY_WORKER_TOOLS = new Set(['Bash', 'PowerShell', 'Monitor', 'Skill', 'Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const SECRET_PATH = /(^|[\\/])(\.env(\.(?!example$|sample$|template$)[^\\/]*)?|\.npmrc|\.netrc|\.pypirc|id_(rsa|dsa|ecdsa|ed25519)[^\\/]*|[^\\/]*\.(pem|key|p12|pfx|kdbx)|\.?credentials(\.json)?|\.git-credentials|\.docker|\.aws|\.ssh|\.gnupg)([\\/]|$)/i;
function isolationStrict(root) {
  const loaded = require('./isolation-guard.cjs').loadIsolation(root);
  if (!loaded.active) return false;
  if (loaded.error) throw loaded.error;
  return true;
}
// Cartelle dell'utente (relative alla home) mai leggibili dal worker isolato: trascrizioni, cronologia, configurazioni e credenziali.
const HOME_PRIVATE = ['.claude/projects', '.claude/history.jsonl', '.claude/settings.json', '.claude/settings.local.json', '.claude/.credentials.json', '.claude.json', '.config/gh', '.gitconfig', '.kube', '.terraform.d'];
// Stessi strumenti di sola lettura che fsr-mcp.cjs ammette senza conferma (READ_TOOLS).
const FSR_READ_TOOLS = new Set(['search_capabilities', 'plan_capabilities', 'prepare_capability_use', 'load_capability', 'read_capability_resource', 'registry_diagnostics']);
// Tool MCP del runner PTC locale (server "ptc", sola lettura): ammessi ai worker fuori dall'isolamento strict; in strict negati perché il server
// legge la root reale e non la copia candidata. Qualsiasi altro nome con quel prefisso è negato.
// Fuori dall'isolamento il tool è riservato ai lettori senza Bash (PTC_PROFILES): con Bash la misura non mostra vantaggio.
const PTC_MCP_TOOLS = new Set(['mcp__ptc__ptc_run', 'mcp__ptc__ptc_validate']);
// Agent ammessi ai tool PTC: lettori senza Bash (readingProfiles senza il profilo web) più Explore; ogni altro tipo, anche assente o sconosciuto, è negato.
const PTC_PROFILES = new Set([...[...readingProfiles].filter(n => n !== 'ricerca-web-haiku'), 'Explore']);
function enforcePtcMcp(root, event) {
  const name = String(event.tool_name || '');
  if (!/^mcp__ptc__/.test(name)) return false;
  if (!PTC_MCP_TOOLS.has(name)) throw Error('Strumento ptc non riconosciuto negato al worker (' + name + ').');
  if (isolationStrict(root)) throw Error('Modalità isolata: il runner PTC legge la root reale, non la copia del worker; strumento negato (' + name + ').');
  if (!PTC_PROFILES.has(event.agent_type)) throw Error('Strumento PTC riservato agli agent di sola lettura senza Bash: negato a ' + event.agent_type + ' (' + name + ').');
  return true;
}
function enforceStrictTool(event, root) {
  const name = String(event.tool_name || '');
  if (['Read', 'Grep', 'Glob'].includes(name)) {
    const input = event.tool_input || {};
    for (const key of ['file_path', 'path', 'pattern', 'glob']) {
      if (typeof input[key] === 'string' && SECRET_PATH.test(input[key])) throw Error('Modalità isolata: percorso di segreti non leggibile dal worker (' + key + ').');
    }
    for (const key of ['file_path', 'path']) {
      if (typeof input[key] !== 'string') continue;
      const target = realResolve(path.resolve(event.cwd || root || process.cwd(), input[key]));
      if (HOME_PRIVATE.some(rel => within(target, path.join(os.homedir(), ...rel.split('/'))))) {
        throw Error('Modalità isolata: dati privati dell\'utente non leggibili dal worker (' + key + ').');
      }
    }
    // Glob.pattern e Grep.glob sono glob di percorsi: un segmento .git (anche con caratteri jolly) raggiungerebbe lo stato host.
    for (const key of name === 'Glob' ? ['pattern'] : name === 'Grep' ? ['glob'] : []) {
      if (typeof input[key] === 'string' && /(^|[\\/*?{,[])\.?\*?git(\*|[\\/*?},\]]|$)/i.test(input[key])) {
        throw Error('Modalità isolata: lo stato host (.git) non è raggiungibile dal worker (' + key + ').');
      }
    }
    // Lo stato host (.git: chiave HMAC, ricevute) non è leggibile dal worker, anche con percorso relativo o symlink.
    if (root) {
      const gitDir = realResolve(git(root, ['rev-parse', '--absolute-git-dir']).trim());
      for (const key of ['file_path', 'path']) {
        if (typeof input[key] === 'string' && within(realResolve(path.resolve(event.cwd || root, input[key])), gitDir)) {
          throw Error('Modalità isolata: lo stato host (.git) non è leggibile dal worker (' + key + ').');
        }
      }
    }
    return true;
  }
  if (/^mcp__fsr__/.test(name)) {
    if (FSR_READ_TOOLS.has(name.slice('mcp__fsr__'.length))) return true;
    throw Error('Modalità isolata: strumento FSR non di sola lettura negato al worker (' + name + ').');
  }
  throw Error('Modalità isolata: strumento non consentito al worker (' + name + ').');
}
// Strumenti web: solo il profilo di sola lettura dedicato, solo con isolamento attivo e valido. Per ogni altro subagent sono negati sempre.
const WEB_PROFILE = 'ricerca-web-haiku';
const WEB_TOOLS = new Set(['WebFetch', 'WebSearch']);
const WEB_PROFILE_TOOLS = new Set(['Read', 'Grep', 'Glob', 'WebFetch', 'WebSearch']);
const PRIVATE_HOST = /^(localhost|.*\.local|.*\.internal|.*\.localhost)$|^\[|^\d{1,3}(\.\d{1,3}){3}$|^0x|^\d+$/i;
function webInputProblem(event) {
  const input = event.tool_input || {};
  if (event.tool_name === 'WebSearch') {
    if (typeof input.query !== 'string' || !input.query.trim()) return 'query mancante';
    if (input.query.length > 300) return 'query oltre 300 caratteri (limite anti-esfiltrazione)';
    return null;
  }
  let url;
  try { url = new URL(String(input.url)); } catch { return 'URL non valido'; }
  if (url.protocol !== 'https:') return 'solo https';
  if (url.username || url.password) return 'credenziali nell\'URL non ammesse';
  if (PRIVATE_HOST.test(url.hostname)) return 'host locale, privato o numerico non ammesso';
  if (String(input.url).length > 1024) return 'URL oltre 1024 caratteri (limite anti-esfiltrazione)';
  if (typeof input.prompt === 'string' && input.prompt.length > 2000) return 'prompt oltre 2000 caratteri';
  return null;
}
function enforceWeb(root, event) {
  if (!isolationStrict(root)) throw Error('Strumenti web negati: richiedono la modalità isolata attiva (caronte isolate enable).');
  if (event.agent_type !== WEB_PROFILE) throw Error('Strumenti web negati: solo il profilo ' + WEB_PROFILE + ' (sola lettura) può usarli.');
  const why = webInputProblem(event);
  if (why) throw Error('Strumento web negato: ' + why + '.');
}
function enforceChain(root, event) {
  const name = String(event.tool_name || '');
  if (['Read', 'Grep', 'Glob'].includes(name) || /^mcp__fsr__/.test(name)) { if (isolationStrict(root)) enforceStrictTool(event, root); return; }
  if (!['Bash', 'PowerShell'].includes(name)) throw Error('Il profilo ' + CHAIN_PROFILE + ' può solo leggere ed eseguire icm.cjs status|gate|check: strumento non consentito (' + name + ').');
  if (typeof event.tool_input?.command !== 'string' || !CHAIN_COMMAND.test(event.tool_input.command)) {
    throw Error('Il profilo ' + CHAIN_PROFILE + ' esegue solo: node .claude/routing/icm.cjs status|gate|check <manifest> [fase], senza altro.');
  }
  if (event.tool_input?.run_in_background) throw Error('Il comando di fase deve terminare in primo piano.');
  if (fs.realpathSync.native(event.cwd || root) !== fs.realpathSync.native(root)) throw Error('Esegui il comando dalla root del progetto.');
}
// Realpath di un percorso che può non esistere: risolve l'antenato esistente più vicino (symlink compresi).
// Un symlink pendente esiste per lstat ma non per realpath: l'errore nega la scrittura.
function realTarget(target) {
  const missing = [];
  let current = target;
  while (!lexists(current)) {
    const parent = path.dirname(current);
    if (parent === current) break;
    missing.unshift(path.basename(current));
    current = parent;
  }
  return path.join(fs.realpathSync.native(current), ...missing);
}
function lexists(file) {
  try { fs.lstatSync(file); return true; } catch { return false; }
}
// Parti di .icm/<run>/... del percorso reale, o null se fuori da un run o in output/.state-* (senza distinzione di maiuscole).
function architectParts(root, target) {
  if (typeof target !== 'string' || !target || /\x00/.test(target)) return null;
  const base = fs.realpathSync.native(root);
  const relative = path.relative(base, realTarget(path.resolve(base, target)));
  const parts = relative.split(path.sep);
  if (path.isAbsolute(relative) || parts[0] !== '.icm' || parts.length < 3 || parts.some(forbiddenPart)) return null;
  return parts;
}
function forbiddenPart(part) {
  const lower = part.toLowerCase();
  return lower === '..' || lower === 'output' || lower.startsWith('.state-');
}
// Run registrati dal validatore per i brief di architetto-icm: cartella .icm/<run> -> istante di registrazione.
const ARCHITECT_TTL_MS = 4 * 60 * 60 * 1000;
const architectRunsFile = root => path.join(locate(root).state, 'architect-runs.json');
function architectRuns(root, now = Date.now()) {
  let runs = {};
  try { runs = read(architectRunsFile(root)); } catch { /* nessun run registrato */ }
  return Object.fromEntries(Object.entries(runs).filter(([, at]) => typeof at === 'number' && now - at <= ARCHITECT_TTL_MS));
}
function registerArchitectRun(root, runPath, now = Date.now()) {
  const parts = String(runPath).split('/');
  if (parts[0] !== '.icm' || parts.length !== 3 || parts.at(-1) !== 'run.json' || parts.some(p => ['', '.', '..'].includes(p))) {
    throw Error('Percorso del run non valido: ' + runPath);
  }
  const file = architectRunsFile(root);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  save(file, { ...architectRuns(root), [parts[0] + '/' + parts[1]]: now });
}
function enforceArchitectWrite(root, event) {
  if (isolationStrict(root)) throw Error('Isolamento strict attivo: il profilo ' + ARCHITECT_PROFILE + ' non scrive; la catena ICM la scrive il coordinatore.');
  const parts = architectParts(root, event.tool_input?.file_path);
  if (!parts || (parts.at(-1) === 'run.json' && parts.length !== 3)) throw Error('Il profilo ' + ARCHITECT_PROFILE + ' scrive solo run.json, CONTEXT.md e input sotto .icm/<run>/, mai in output o .state-*.');
  if (!(parts[0] + '/' + parts[1] in architectRuns(root))) {
    throw Error('Il profilo ' + ARCHITECT_PROFILE + ' scrive solo nel run del brief: ' + parts[0] + '/' + parts[1] + ' non è registrato o è scaduto.');
  }
}
function enforceArchitectShell(root, event) {
  if (typeof event.tool_input?.command !== 'string' || !ARCHITECT_COMMAND.test(event.tool_input.command)) {
    throw Error('Il profilo ' + ARCHITECT_PROFILE + ' esegue solo: node .claude/routing/icm.cjs status|gate <manifest> [fase], senza altro.');
  }
  if (event.tool_input?.run_in_background) throw Error('Il comando deve terminare in primo piano.');
  if (fs.realpathSync.native(event.cwd || root) !== fs.realpathSync.native(root)) throw Error('Esegui il comando dalla root del progetto.');
}
function enforceArchitect(root, event) {
  const name = String(event.tool_name || '');
  if (['Read', 'Grep', 'Glob'].includes(name) || /^mcp__fsr__/.test(name)) { if (isolationStrict(root)) enforceStrictTool(event, root); return; }
  if (['Write', 'Edit', 'MultiEdit'].includes(name)) { enforceArchitectWrite(root, event); return; }
  if (['Bash', 'PowerShell'].includes(name)) { enforceArchitectShell(root, event); return; }
  throw Error('Il profilo ' + ARCHITECT_PROFILE + ' può leggere, scrivere la catena in .icm ed eseguire icm.cjs status|gate: strumento non consentito (' + name + ').');
}
// Profili e strumenti con regole proprie. true: la richiesta è già decisa e non serve una delega scrivibile.
function routeSpecialProfile(root, event) {
  if (event.agent_type === CHAIN_PROFILE) { enforceChain(root, event); return true; }
  if (event.agent_type === ARCHITECT_PROFILE) { enforceArchitect(root, event); return true; }
  if (WEB_TOOLS.has(event.tool_name)) { enforceWeb(root, event); return true; }
  if (event.agent_type !== WEB_PROFILE) return enforcePtcMcp(root, event);
  if (!WEB_PROFILE_TOOLS.has(event.tool_name) && !/^mcp__fsr__/.test(String(event.tool_name))) {
    throw Error('Il profilo ' + WEB_PROFILE + ' è di sola lettura: strumento non consentito (' + event.tool_name + ').');
  }
  return false;
}
// skip: nessun limite; strict: regole della modalità isolata; grant: serve una delega scrivibile.
function toolClass(event, strict) {
  if (LEGACY_WORKER_TOOLS.has(event.tool_name)) return 'grant';
  return strict ? 'strict' : 'skip';
}
const SHELL_TOOLS = ['Bash', 'PowerShell'];
const EDIT_TOOLS = ['Edit', 'Write', 'MultiEdit', 'NotebookEdit'];
function requireOwnAssignment(assignment, event, strict) {
  if (!assignment) throw Error('Nessun piano scrivibile attivo per questo worker.');
  const { grant, spec } = assignment;
  if (spec.profile !== event.agent_type || (grant.agent && grant.agent !== event.agent_id)) throw Error('Il piano è assegnato a un altro worker.');
  if (spec.isolation && !strict) throw Error('Isolamento disattivato a metà consegna: il piano è isolato, ricrealo.');
  if (strict && !spec.isolation) throw Error('Modalità isolata attiva ma il piano non è isolato: ricrea il piano.');
}
// Delega del worker, oppure null per un agent estraneo al kit in modalità ECC completo.
function resolveAssignment(root, event, strict) {
  const repo = locate(root);
  const assignment = assignmentFor(repo, event);
  if (!strict && eccFull() && !isKitProfile(event.agent_type) && !matchesAssignment(assignment, event)) return null;
  const shell = SHELL_TOOLS.includes(event.tool_name);
  if (!shell && !EDIT_TOOLS.includes(event.tool_name)) throw Error('Usa gli strumenti del profilo; per shell e test usa il piano mirato dell’orchestratore.');
  requireOwnAssignment(assignment, event, strict);
  return { repo, shell, ...assignment };
}
function checkRemoveCommand(root, event, { repo, spec }, removePrefix) {
  const rel = String(event.tool_input.command).slice(removePrefix.length);
  if (!spec.files.includes(rel)) throw Error('Cancellazione fuori dal perimetro del piano: ' + rel);
  if (!/^[\w@+=:,./-]+$/.test(rel)) throw Error('Nome file con caratteri non ammessi nel comando remove: ' + rel);
  if (fs.realpathSync.native(event.cwd || root) !== repo.root) throw Error('Esegui il comando dalla root del piano.');
  if (event.tool_input?.run_in_background) throw Error('Il comando deve terminare prima della consegna.');
}
function checkTestCommand(root, event, { repo, grant, spec }) {
  if (!spec.tests.length || event.tool_input?.command !== runner + ' check ' + grant.id) {
    throw Error('Il worker può eseguire solo il comando di test mirato del brief. La suite completa spetta all’orchestratore.');
  }
  if (fs.realpathSync.native(event.cwd || root) !== repo.root) throw Error('Esegui il test dalla root del piano.');
  if (event.tool_input?.run_in_background) throw Error('Il test mirato deve terminare prima della consegna.');
}
function checkShell(root, event, assignment) {
  const removePrefix = runner + ' remove ' + assignment.grant.id + ' ';
  if (assignment.spec.isolation && String(event.tool_input?.command).startsWith(removePrefix)) checkRemoveCommand(root, event, assignment, removePrefix);
  else checkTestCommand(root, event, assignment);
}
function editTarget(event) {
  const target = event.tool_input?.file_path ?? event.tool_input?.notebook_path;
  if (typeof target !== 'string') throw Error('Percorso di modifica mancante.');
  return target;
}
function rejectSymlink(absolute, rel) {
  try {
    if (fs.lstatSync(absolute).isSymbolicLink()) throw Error('Modalità isolata: symlink non ammesso: ' + rel);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}
// Isolamento: si scrive solo nella copia candidata, sui file del piano; mai nell'albero reale.
function checkIsolatedEdit(root, event, { repo, grant, spec }) {
  const target = editTarget(event);
  const candidate = spec.isolation.candidateDir;
  const absolute = path.resolve(event.cwd || repo.root, target);
  const real = realResolve(absolute);
  if (!within(real, candidate)) throw Error('Modalità isolata: si scrive solo nella copia candidata (' + candidate + '): ' + target);
  const rel = path.relative(candidate, real).split(path.sep).join('/');
  if (!rel || !spec.files.includes(rel)) throw Error('File fuori dal perimetro scrivibile: ' + rel);
  if (SECRET_PATH.test(rel) || isolationModule(root).isProtectedPath(rel)) throw Error('Modalità isolata: percorso protetto o segreto: ' + rel);
  rejectSymlink(absolute, rel);
  verifyCandidate(root, spec, !grant.agent);
}
function checkDirectEdit(event, { repo, spec }) {
  const target = editTarget(event);
  const absolute = path.resolve(event.cwd || repo.root, target);
  if (!spec.files.some(file => relativeFile(repo.root, file, true) === absolute)) throw Error('File fuori dal perimetro scrivibile: ' + target);
}
// Difficoltà nel solo registrare l'operazione: in osservazione non fermano un worker già legato.
const TRACKING_ONLY = new Set(['FV_BUSY', 'FV_LIMIT']);
// Ultimo passo e unico punto che lega la delega: fallisce se nel frattempo è cambiata o un altro worker l'ha presa.
function beginOperation({ repo, grant, shell }, event) {
  const { mode } = loadPolicy({ root: repo.root }).effective;
  const op = mode !== 'off' && event.tool_use_id ? { id: event.tool_use_id, tool: event.tool_name, kind: shell ? 'shell' : 'edit' } : null;
  try { state.begin(repo.state, grant, event.agent_id, op, () => require('./formal/effects.cjs').checkEffect(repo.root, event.tool_name)); } catch (error) {
    if (mode === 'enforce' || grant.agent !== event.agent_id || !TRACKING_ONLY.has(error.code)) throw error;
  }
}
// Conclusione osservata da un hook successivo allo strumento, riuscito, fallito o negato da altri.
function completeOperation(root, event) {
  if (!event.agent_id || !event.tool_use_id) return false;
  return state.complete(locate(root).state, { agent: event.agent_id, toolUseId: event.tool_use_id });
}
// Prima di misurare o scartare il lavoro nulla deve essere ancora in corso. In osservazione si segnala soltanto;
// in blocco si attende, si fermano i processi rimasti e senza prova della loro fine la delega resta sospesa.
function settleOperations(repo, id) {
  const { mode, drainTimeoutMs } = loadPolicy({ root: repo.root }).effective;
  if (mode === 'enforce') {
    const stop = proc => (state.sameProcess(proc) ? stopSync(proc.pid) : 'non-provato');
    state.drain(repo.state, id, { timeoutMs: drainTimeoutMs, stop });
    return {};
  }
  const grant = active(repo);
  const pending = mode === 'observe' && grant?.id === id ? state.pendingOf(grant) : [];
  return pending.length ? { drain: { mode, pending } } : {};
}
// Fine di un worker (SubagentStop) o della sessione (SessionEnd).
function stopOperations(root, event) {
  const who = event.agent_id ? { agent: event.agent_id } : { session: event.session_id };
  return state.reconcile(locate(root).state, who);
}
function enforceWorker(root, event) {
  if (event.agent_id) {
    const effects = require('./formal/effects.cjs');
    // Le letture non devono interrogare la guardia che revoca i grant in caso
    // di degrado: la revoca è essa stessa una modifica dello stato.
    if (effects.classifyEffect(event.tool_name).protected) effects.ensureEffect(root, event.tool_name);
  }
  if (!event.agent_id || routeSpecialProfile(root, event)) return;
  const strict = isolationStrict(root);
  const kind = toolClass(event, strict);
  if (kind === 'strict') enforceStrictTool(event, root);
  if (kind !== 'grant') return;
  const assignment = resolveAssignment(root, event, strict);
  if (!assignment) return;
  if (assignment.shell) checkShell(root, event, assignment);
  else if (assignment.spec.isolation) checkIsolatedEdit(root, event, assignment);
  else checkDirectEdit(event, assignment);
  beginOperation(assignment, event);
}
// Cancellazione di un file del piano nella copia candidata (il worker non ha altri strumenti per cancellare).
function remove(root, id, rel) {
  const repo = locate(root), spec = load(repo, id);
  const grant = active(repo);
  if (!spec.isolation) throw Error('Il piano non è isolato: cancella con lo strumento di modifica.');
  if (grant?.id !== id || !grant.agent) throw Error('Nessuna delega scrivibile attiva per questo piano.');
  if (!spec.files.includes(rel)) throw Error('File fuori dal perimetro del piano: ' + rel);
  verifyCandidate(root, spec, false);
  const target = path.join(spec.isolation.candidateDir, ...rel.split('/'));
  if (!within(realResolve(target), spec.isolation.candidateDir)) throw Error('Percorso fuori dalla copia candidata.');
  if (!fs.existsSync(target)) return { removed: false, file: rel };
  if (fs.lstatSync(target).isSymbolicLink() || !fs.lstatSync(target).isFile()) throw Error('Solo i file regolari si cancellano: ' + rel);
  fs.rmSync(target);
  return { removed: true, file: rel };
}
// Congela la copia candidata rispetto a un export pulito del commit di base. Il worker deve essere terminato (review) o fermo
// sulla Bash sincrona (check). Ritorna il congelamento e la funzione che rimuove la cartella temporanea di base.
function freezeIsolated(mod, repo, spec, dir) {
  const baseDir = fs.mkdtempSync(path.join(dir, 'base-'));
  try {
    const tree = path.join(baseDir, 'tree');
    mod.exportCommit(repo.root, spec.isolation.baseCommit, tree);
    const frozen = mod.freezeCandidate({ baseDir: tree, candidateDir: spec.isolation.candidateDir, allowedWrite: spec.files });
    return { frozen, cleanup: () => fs.rmSync(baseDir, { recursive: true, force: true }) };
  } catch (error) {
    fs.rmSync(baseDir, { recursive: true, force: true });
    throw error;
  }
}
// Vitest e Jest dicono quanti test sono passati solo nel report JSON.
const REPORT_ARGS = { vitest: file => ['--reporter=json', '--outputFile', file], jest: file => ['--json', '--outputFile', file] };
function readTail(log) {
  const end = fs.statSync(log).size, length = Math.min(end, 8192), last = Buffer.alloc(length), fd = fs.openSync(log, 'r');
  try { fs.readSync(fd, last, 0, length, end - length); } finally { fs.closeSync(fd); }
  return last.toString('utf8');
}
// Un filtro senza test corrispondenti può terminare con 0: non vale come prova.
const NO_MATCHES = {
  node: ({ tail }) => /^1\.\.0\r?$/m.test(tail) || !/^# pass [1-9]\d*\r?$/m.test(tail),
  dotnet: ({ tail }) => /no test matches|no test is available|total:\s*0\b/i.test(tail),
  vitest: ({ status, report }) => status === 0 && (!fs.existsSync(report) || !(read(report).numPassedTests > 0)),
};
NO_MATCHES.jest = NO_MATCHES.vitest;
function testEnv(runner) {
  const env = { ...process.env, DOTNET_CLI_UI_LANGUAGE: 'en-US' };
  if (runner === 'node') delete env.NODE_TEST_CONTEXT;
  return env;
}
// Esegue un test mirato nella radice data (progetto o copia di verifica) e ne descrive l'esito per la ricevuta.
function runTest(repo, id, test, { root, base }) {
  const [command, args, cwd] = testCommand(root, test);
  const report = base + '.json', log = base + '.log';
  fs.writeFileSync(log, '', { mode: 0o600 });
  const track = { dir: repo.state, id, runId: randomUUID() };
  const result = testSpawn(repo.root)(command, [...args, ...(REPORT_ARGS[test.runner]?.(report) ?? [])],
    { cwd, log, track, timeout: 300000, windowsHide: true, env: testEnv(test.runner) });
  if (typeof result.stdout === 'string') fs.appendFileSync(log, result.stdout + (result.stderr || ''));
  return describeRun(test, result, { log, report });
}
function describeRun(test, result, { log, report }) {
  const tail = readTail(log);
  const error = result.error?.code || (NO_MATCHES[test.runner]?.({ status: result.status, tail, report }) ? 'Filtro senza test corrispondenti' : undefined);
  const run = { runner: test.runner, file: test.file, selector: test.selector, exitCode: result.status, error, log, ran: ranCount(test, tail) };
  if (result.simulated) run.simulated = true;
  if (!passed(run) && tail) run.tail = tail.slice(-1200);
  return run;
}
const passed = result => result.exitCode === 0 && !result.error;
const testId = test => test.file + (test.selector ? '#' + test.selector : '');
// Numero di test eseguiti letto dall'output TAP di node; per gli altri runner il filtro senza corrispondenze è già un errore.
function ranCount(test, tail) {
  if (test.runner !== 'node') return 1;
  const match = /^# pass (\d+)\r?$/m.exec(tail || '');
  return match ? Number(match[1]) : 0;
}
// Esegue i test su una copia derivata dal candidato congelato: la copia candidata resta intatta.
function runInVerifyCopy(repo, spec, mod, dir, frozen) {
  const verify = path.join(dir, 'verify-' + Date.now().toString(36));
  try {
    const derived = mod.deriveVerifyCopy(spec.isolation.candidateDir, verify);
    if (derived.candidateDigest !== frozen.candidateDigest) throw Error('Il candidato è cambiato durante il check: ripeti il check.');
    const runDir = fs.mkdtempSync(path.join(dir, 'check-'));
    return spec.tests.map((test, index) => runTest(repo, spec.id, test, { root: verify, base: path.join(runDir, String(index + 1)) }));
  } finally {
    fs.rmSync(verify, { recursive: true, force: true });
  }
}
function checkIsolated(repo, spec, grant, mod, started) {
  const dir = path.join(repo.state, spec.id);
  const receipt = path.join(dir, 'test.json');
  fs.rmSync(receipt, { force: true });
  const { frozen, cleanup } = freezeIsolated(mod, repo, spec, dir);
  let results;
  try { results = runInVerifyCopy(repo, spec, mod, dir, frozen); } finally { cleanup(); }
  const { candidateDigest, patchDigest } = frozen;
  const ok = results.every(passed);
  const simulated = results.some(r => r.simulated);
  const attemptId = 'chk-' + Date.now().toString(36);
  const { file: receiptFile } = mod.writeTestReceipt(hostStateDir(repo), {
    runId: spec.id, attemptId, candidateDigest, patchDigest,
    tests: results.map((r, i) => ({ id: testId(spec.tests[i]), status: passed(r) ? 'passed' : 'failed', ran: r.ran })),
    ok, simulated, policyDigest: loadPolicy({ root: repo.root }).digest,
  });
  save(receipt, { isolated: true, attemptId, producerId: grant.agent, candidateDigest, patchDigest, receiptFile, ok, simulated, results });
  deliveryEvent(repo.root, { type: 'test', session: grant.session, actor: grant.agent, profile: spec.profile,
    id: spec.id, inputTree: candidateDigest, outcome: ok ? 'pass' : 'fail', durationMs: Date.now() - started, checks: results.length });
  if (ok) proveRed(repo, spec, { runTest, git, tree: contentTree, sourceRoot: spec.isolation.candidateDir, tmpRoot: dir });
  return { ok, unchanged: true, isolated: true, candidateDigest, results, receipt };
}
// Review di una consegna isolata: congelamento definitivo, patch e ricevuta firmata; mai il diff dell'albero reale.
function reviewIsolated(repo, spec, mod, dir) {
  let frozenResult;
  try { frozenResult = freezeIsolated(mod, repo, spec, dir); } catch (error) { return { rejected: rejectedReview(spec, error.message) }; }
  const { frozen, cleanup } = frozenResult;
  cleanup();
  const { candidateDigest, patchDigest, files } = frozen;
  const patch = path.join(dir, 'candidate.patch');
  fs.writeFileSync(patch, frozen.patch, { mode: 0o600 });
  save(path.join(dir, 'frozen.json'), { baseCommit: spec.isolation.baseCommit, candidateDigest, patchDigest, files });
  return { patch, changed: files.map(file => file.path), ...isolatedChecks(repo, spec, mod, dir, frozen), candidateDigest, patchDigest };
}
function rejectedReview(spec, reason) {
  return { isolated: true, patch: null, changed: [], diff: 'rejected', checks: 'not-run', reason, testEvidence: [], suite: 'not-run',
    freshness: 'unverified', nextCheck: 'ispezionare la copia candidata: ' + spec.isolation.candidateDir, noTestsReason: spec.noTestsReason };
}
// Esito dell'ultimo check rispetto al candidato appena congelato: senza ricevuta firmata e valida non è mai un successo.
function isolatedChecks(repo, spec, mod, dir, frozen) {
  const record = path.join(dir, 'test.json');
  if (!fs.existsSync(record)) return { checks: 'not-run', freshness: 'unverified', simulated: false, testEvidence: [], binding: null };
  const report = read(record);
  const receipt = readOrNull(report.receiptFile);
  const current = report.candidateDigest === frozen.candidateDigest && report.patchDigest === frozen.patchDigest;
  return { ...receiptOutcome(repo, spec, mod, frozen, receipt), ...(current ? { freshness: 'current' } : { checks: 'stale', freshness: 'obsolete' }),
    testEvidence: testEvidenceFrom(report), receiptPath: report.receiptFile };
}
function readOrNull(file) {
  try { return read(file); } catch { return null; }
}
function receiptOutcome(repo, spec, mod, frozen, receipt) {
  if (!receipt) return { checks: 'fail', simulated: false, binding: null };
  const verdict = mod.validateReceipt(receipt, { expectedCandidateDigest: frozen.candidateDigest,
    expectedPatchDigest: frozen.patchDigest, key: mod.loadHostKey(hostStateDir(repo)), allowSimulated: true });
  return { checks: verdict.valid ? 'pass' : 'fail', simulated: receipt.simulated === true, binding: reviewBinding(repo, mod, spec, receipt) };
}
// Valori attesi dall'orchestratore: vengono da piano, registro del check e policy correnti, mai da ricevuta o report.
function expectedEvidence(repo, spec, record) {
  const { digest, effective } = loadPolicy({ root: repo.root });
  return { runId: spec.id, attemptId: record.attemptId, policyDigest: digest, testIds: spec.tests.map(testId),
    producerId: record.producerId, mode: effective.mode };
}
// Campi che il revisore riporta nel report: legano l'approvazione a queste prove e a nessun'altra.
const redFileOf = (repo, spec) => path.join(repo.state, spec.id, 'red.json');
function reviewBinding(repo, mod, spec, receipt) {
  return { runId: receipt.runId, attemptId: receipt.attemptId, receiptDigest: receipt.receiptDigest, policyDigest: receipt.policyDigest,
    criteriaDigest: mod.criteriaDigestOf(spec.criteria.map(item => item.id)), ...redDigestOf(redFileOf(repo, spec)) };
}
// Il report firmato deve provenire dal revisore, mai da un percorso scrivibile dal worker.
function reviewerReport(repo, reportFile) {
  if (within(realResolve(path.resolve(reportFile)), realResolve(candidateRoot(repo)))) throw Error('Il report non può stare nelle copie candidate: salvalo fuori dalla radice dei candidati.');
  return read(reportFile);
}
function frozenDelivery(dir, spec) {
  if (!fs.existsSync(path.join(dir, 'frozen.json'))) throw Error('Esegui prima review: manca il congelamento (frozen.json).');
  const frozen = read(path.join(dir, 'frozen.json'));
  if (!Array.isArray(frozen.files) || !frozen.files.every(file => spec.files.includes(file && file.path))) throw Error('Il congelamento tocca file fuori dal piano: rifai review.');
  return frozen;
}
const sortedIds = tests => JSON.stringify(tests.map(test => test.id).sort());
function isolatedReceipt(record, spec) {
  if (!record.receiptFile) return null;
  const receipt = read(record.receiptFile);
  const planned = spec.tests.map(test => ({ id: testId(test) }));
  if (receipt.runId !== spec.id || sortedIds(receipt.tests) !== sortedIds(planned)) throw Error('La ricevuta dei test non corrisponde a questo piano: ripeti il check.');
  return receipt;
}
// Applica al repository reale la patch congelata e verificata (solo coordinatore, con --confirm). Mai chiamabile dal worker:
// l'hook gli consente soltanto check e remove.
function applyIsolated(root, id, reportFile, confirm, allowSimulated = false) {
  const repo = locate(root), spec = load(repo, id);
  if (!spec.isolation) throw Error('Il piano non è isolato: non c\'è nulla da applicare.');
  const mod = isolationModule(root);
  if (!mod) throw Error('Isolamento disattivato: apply richiede la modalità isolata attiva.');
  const dir = path.join(repo.state, id);
  const hostDir = hostStateDir(repo);
  const frozen = frozenDelivery(dir, spec);
  const record = read(path.join(dir, 'test.json'));
  const reported = reviewerReport(repo, reportFile);
  const receipt = isolatedReceipt(record, spec);
  const expected = expectedEvidence(repo, spec, record);
  const report = mod.signReport(hostDir, reported, { producerId: expected.producerId });
  const result = mod.applyCandidate({
    repoRoot: repo.root, patchFile: path.join(dir, 'candidate.patch'), patchDigest: frozen.patchDigest,
    expectedCandidateDigest: frozen.candidateDigest, criteriaIds: spec.criteria.map(item => item.id), stateDir: hostDir,
    baseCommit: frozen.baseCommit, scopeFiles: frozen.files, receipt, report, confirm: confirm === true,
    journalDir: path.join(dir, 'journal'), allowedWrite: spec.files, allowProtected: [], allowSimulated: allowSimulated === true,
    expected, readPolicy: () => loadPolicy({ root: repo.root }),
  });
  save(path.join(dir, 'apply.json'), result);
  if (['APPLIED', 'NOOP', 'RECOVERED'].includes(result.status)) fs.rmSync(spec.isolation.candidateDir, { recursive: true, force: true });
  return result;
}
// Abbandona una consegna isolata: rimuove la copia candidata e libera la delega attiva.
function discard(root, id) {
  const repo = locate(root), spec = load(repo, id);
  if (!spec.isolation) throw Error('Il piano non è isolato.');
  settleOperations(repo, id);
  fs.rmSync(spec.isolation.candidateDir, { recursive: true, force: true });
  state.release(repo.state, id);
  return { discarded: true, candidateDir: spec.isolation.candidateDir };
}
// Opt-in (CARONTE_ISOLATION=1): i test passano dal runner confinato. Senza modulo valido si blocca, senza fallback.
function testSpawn(root) { return require("./isolation-guard.cjs").confinedOrPlain(root, superviseSync); }
// La delega aperta per questo piano, presa da un worker e con test dichiarati; altrimenti il check non parte.
function testGrant(repo, spec) {
  const grant = active(repo);
  if (grant?.id !== spec.id || !grant.agent || !spec.tests.length) throw Error('Nessun test mirato autorizzato per questo piano.');
  return grant;
}
// Esito dell'evento di test: albero cambiato, poi riuscito o no.
function testOutcome(unchanged, ok) {
  if (!unchanged) return 'stale';
  return ok ? 'pass' : 'fail';
}
function check(root, id) {
  const started = Date.now();
  const repo = locate(root), spec = load(repo, id);
  const grant = testGrant(repo, spec);
  if (spec.isolation) return checkIsolated(repo, spec, grant, isolationModule(root), started);
  const dir = path.join(repo.state, id);
  const receipt = path.join(dir, 'test.json');
  fs.rmSync(receipt, { force: true });
  const before = planTree(repo.root, spec, spec.inputs);
  const runDir = fs.mkdtempSync(path.join(dir, 'check-'));
  const results = spec.tests.map((test, index) => runTest(repo, id, test, { root: repo.root, base: path.join(runDir, String(index + 1)) }));
  const unchanged = before === planTree(repo.root, spec, spec.inputs);
  const ok = unchanged && results.every(passed);
  save(receipt, { tree: before, ok, ...(results.some(r => r.simulated) ? { simulated: true } : {}), results });
  deliveryEvent(repo.root, { type: 'test', session: grant.session, actor: grant.agent, profile: spec.profile,
    id, inputTree: before, outcome: testOutcome(unchanged, ok),
    durationMs: Date.now() - started, checks: results.length });
  if (ok) proveRed(repo, spec, { runTest, git, tree });
  return { ok, unchanged, results, receipt };
}
// Prove dei test nella forma usata dalla revisione: runner, file, selettore, esito e log.
function testEvidenceFrom(report) {
  return (report.results || []).map(result => ({
    runner: result.runner, file: result.file, selector: result.selector || null, ...(result.simulated ? { simulated: true } : {}),
    outcome: result.exitCode === 0 && !result.error ? 'pass' : 'fail',
    exitCode: Number.isInteger(result.exitCode) ? result.exitCode : null,
    error: result.error || null,
    log: result.log,
  }));
}
function directChecks(repo, spec, receipt) {
  if (!spec.tests.length) return { checks: 'not-applicable', freshness: 'unverified', testEvidence: [] };
  if (!fs.existsSync(receipt)) return { checks: 'not-run', freshness: 'unverified', testEvidence: [] };
  const report = read(receipt);
  const testEvidence = testEvidenceFrom(report);
  if (report.tree !== planTree(repo.root, spec, spec.inputs)) return { checks: 'stale', freshness: 'obsolete', testEvidence };
  return { checks: report.ok ? 'pass' : 'fail', freshness: 'current', testEvidence };
}
function reviewDirect(repo, spec, dir) {
  const current = planTree(repo.root, spec, spec.files);
  const patch = path.join(dir, 'review.diff');
  fs.writeFileSync(patch, git(repo.root, ['diff', '--no-ext-diff', '--no-textconv', '--binary', spec.baseline, current]), { mode: 0o600 });
  const outcome = directChecks(repo, spec, path.join(dir, 'test.json'));
  const changed = git(repo.root, ['diff', '--name-only', '-z', spec.baseline, current]).split('\0').filter(Boolean);
  return { current, patch, changed, simulated: false, extra: {}, ...outcome };
}
function isolatedOutcome(iso) {
  return { ...iso, current: iso.candidateDigest,
    extra: { isolated: true, candidateDigest: iso.candidateDigest, patchDigest: iso.patchDigest, binding: iso.binding } };
}
const NEXT_CHECK = {
  pass: 'orchestratore: revisione del diff; poi suite completa se pertinente',
  stale: 'ripetere i test mirati dopo le modifiche successive',
  fail: 'risolvere il fallimento e ripetere i test mirati',
};
function nextCheckFor(checks, spec) {
  if (NEXT_CHECK[checks]) return NEXT_CHECK[checks];
  return spec.tests.length ? 'eseguire i test mirati dichiarati nel piano' : 'nessun test applicativo: ' + (spec.noTestsReason || 'motivo non disponibile');
}
function readHandoff(dir) {
  return readOrNull(path.join(dir, 'worker-handoff.json'));
}
function reportedCriteria(report) {
  return new Map((Array.isArray(report?.criteria) ? report.criteria : [])
    .filter(item => item && typeof item.id === 'string').map(item => [item.id, item]));
}
const isMet = item => item.outcome === 'soddisfatto' && item.evidence && !item.openConstraint;
function attachCriteria(result, spec, dir, checks, repo) {
  if (!Array.isArray(spec.criteria) || !spec.criteria.length) return;
  const report = readHandoff(dir);
  const reported = reportedCriteria(report);
  const fallback = item => reported.get(item.id) || {
    ...item, outcome: 'non verificato', evidence: null, openConstraint: 'handoff del worker non registrato',
  };
  result.criteria = hasLinked(spec) ? linkedCriteria(repo, spec, dir, { result, reported, fallback, tree }) : spec.criteria.map(fallback);
  const met = result.criteria.every(isMet);
  result.acceptance = acceptanceOf(spec, result.criteria, isMet);
  if (!met && ['pass', 'not-applicable'].includes(checks)) {
    result.nextCheck = 'chiarire o verificare i criteri di accettazione aperti prima di accettare il lavoro';
  }
  result.workerHandoff = report ? path.join(dir, 'worker-handoff.json') : null;
}
function review(root, id) {
  const repo = locate(root), spec = load(repo, id);
  const dir = path.join(repo.state, id);
  const drain = settleOperations(repo, id);
  const iso = spec.isolation ? reviewIsolated(repo, spec, isolationModule(root), dir) : null;
  if (iso?.rejected) {
    state.release(repo.state, id, () => save(path.join(dir, 'review.json'), iso.rejected));
    return iso.rejected;
  }
  const { current, patch, changed, checks, simulated, testEvidence, freshness, extra } = iso ? isolatedOutcome(iso) : reviewDirect(repo, spec, dir);
  const receipt = path.join(dir, 'test.json');
  const result = {
    patch, changed, diff: changed.length ? 'present' : 'empty', checks, simulated, testEvidence, suite: 'not-run', freshness,
    nextCheck: nextCheckFor(checks, spec), ...extra, ...drain,
    ...(fs.existsSync(receipt) ? { receipt } : {}), noTestsReason: spec.noTestsReason,
  };
  attachCriteria(result, spec, dir, checks, repo);
  // Prima la revisione su disco, poi il rilascio, sotto lo stesso lock: un arresto a metà non lascia una delega chiusa senza esito.
  const grant = state.release(repo.state, id, () => save(path.join(dir, 'review.json'), result));
  if (grant && changed.length) deliveryEvent(repo.root, { type: 'review', session: grant.session, id, inputTree: current, outcome: checks });
  return result;
}
if (require.main === module) {
  try {
    const [action, value, reportPath] = process.argv.slice(2), root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
    let result;
    if (action === 'plan') result = plan(root, read(value === '-' ? 0 : value));
    else if (action === 'check') {
      result = check(root, value);
      if (!result.ok) process.exitCode = 1;
    } else if (action === 'review') result = review(root, value);
    else if (action === 'apply') {
      if (!reportPath) throw Error('Uso: ' + runner + ' apply <id> <report.json> --confirm [--allow-simulated]');
      result = applyIsolated(root, value, reportPath, process.argv.includes('--confirm'), process.argv.includes('--allow-simulated'));
      if (result.status !== 'APPLIED' && result.status !== 'NOOP' && result.status !== 'RECOVERED') process.exitCode = 1;
    } else if (action === 'discard') result = discard(root, value);
    else if (action === 'remove') {
      if (!reportPath) throw Error('Uso: ' + runner + ' remove <id> <percorso>');
      result = remove(root, value, reportPath);
    }
    else if (action === 'handoff') {
      if (!reportPath) throw Error('Uso: ' + runner + ' handoff <id> <file.json>');
      result = handoff(root, value, read(reportPath));
    }
    else throw Error('Uso: ' + runner + ' plan <file.json|-> | check <id> | handoff <id> <file.json> | review <id> | remove <id> <percorso> | apply <id> <report.json> --confirm | discard <id>');
    console.log(JSON.stringify(result, null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = {
  plan, authorize, buildHostAdmission, buildAdmissionFromIdentity, publishCertifiedGrant, publishBudgetedCertifiedGrant, prepareAdmissionSnapshot, checkAdmissionSnapshot, enforceWorker, completeOperation, stopOperations, enforceStrictTool, CHAIN_PROFILE, ARCHITECT_PROFILE, ARCHITECT_TTL_MS, registerArchitectRun, check, handoff, review, remove, applyIsolated, discard, readingProfiles, writingProfiles,
  eccFull, isKitProfile, isManagedWorker, loadPlan, loadReview, nodeTypeScriptFlags, testCommand,
};
