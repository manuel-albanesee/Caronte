# Estratti da delivery.cjs (main 6fbe768)
```js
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
function plan(root, spec) {
  const repo = locate(root);
  if (!spec || typeof spec.profile !== 'string' || !/^[\w:.-]+$/.test(spec.profile) || readingProfiles.has(spec.profile)) throw Error('Profilo di scrittura mancante.');
  if (!Array.isArray(spec.files) || !spec.files.length || !Array.isArray(spec.tests)) throw Error('Indica i file scrivibili e il piano dei test.');
  for (const name of spec.files) relativeFile(repo.root, name, true);
  for (const test of spec.tests) testCommand(repo.root, test);
  if (!spec.tests.length && (typeof spec.noTestsReason !== 'string' || !spec.noTestsReason.trim())) {
    throw Error('Indica un motivo se la modifica non ha test applicativi pertinenti.');
  }
  if (spec.inputs !== undefined && !Array.isArray(spec.inputs)) throw Error('inputs deve essere un array di file.');
  if (spec.criteria !== undefined && (!Array.isArray(spec.criteria) || spec.criteria.some(c =>
    !c || typeof c.id !== 'string' || !/^[\w.-]{1,80}$/.test(c.id) ||
    typeof c.description !== 'string' || !c.description.trim()) ||
    new Set(spec.criteria.map(c => c.id)).size !== spec.criteria.length)) {
    throw Error('criteria deve contenere ID univoci e descrizioni non vuote.');
  }
  const files = [...new Set(spec.files)];
  const inputs = [...new Set([...files, ...spec.tests.map(t => t.file), ...(spec.inputs || [])])];
  const id = randomUUID();
  const baseline = tree(repo.root, files);
  for (const input of inputs) relativeFile(repo.root, input);
  const mod = isolationModule(repo.root);
  const isolation = mod ? prepareCandidate(repo, mod, spec, files, id) : null;
  fs.mkdirSync(path.join(repo.state, id), { recursive: true, mode: 0o700 });
  save(path.join(repo.state, id, 'plan.json'), { ...spec, id, files, inputs, baseline, ...(isolation ? { isolation } : {}) });
  return { id, files, tests: spec.tests, command: runner + ' check ' + id, ...(isolation ? { candidateDir: isolation.candidateDir } : {}) };
}
function handoff(root, id, report) {
  const repo = locate(root), spec = load(repo, id);
  if (!Array.isArray(spec.criteria) || !spec.criteria.length) throw Error('Il piano non dichiara criteri di accettazione.');
  if (!report || !Array.isArray(report.criteria)) throw Error('Il resoconto deve contenere l’esito di ogni criterio.');
  const expected = new Map(spec.criteria.map(item => [item.id, item]));
  if (report.criteria.length !== expected.size) throw Error('Il resoconto deve coprire tutti i criteri, senza duplicati.');
  const seen = new Set();
  const criteria = report.criteria.map(item => {
    if (!item || !expected.has(item.id) || seen.has(item.id)) throw Error('Criterio sconosciuto o duplicato: ' + item?.id);
    seen.add(item.id);
    if (!['soddisfatto', 'non soddisfatto', 'non verificato'].includes(item.outcome) ||
        typeof item.evidence !== 'string' || !item.evidence.trim() ||
        !(item.openConstraint === null || item.openConstraint === undefined ||
          (typeof item.openConstraint === 'string' && item.openConstraint.trim()))) {
      throw Error('Ogni criterio richiede outcome, prova e vincolo aperto (testo o null): ' + item.id);
    }
    return { id: item.id, description: expected.get(item.id).description, outcome: item.outcome,
      evidence: item.evidence.trim(), openConstraint: item.openConstraint ?? null };
  });
  const file = path.join(repo.state, id, 'worker-handoff.json');
  save(file, { criteria, reportedAt: new Date().toISOString() });
  return { file, criteria };
}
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
function expectedEvidence(repo, spec, record) {
  const { digest, effective } = loadPolicy({ root: repo.root });
  return { runId: spec.id, attemptId: record.attemptId, policyDigest: digest, testIds: spec.tests.map(testId),
    producerId: record.producerId, mode: effective.mode };
}
// Campi che il revisore riporta nel report: legano l'approvazione a queste prove e a nessun'altra.
function reviewBinding(mod, spec, receipt) {
  return { runId: receipt.runId, attemptId: receipt.attemptId, receiptDigest: receipt.receiptDigest, policyDigest: receipt.policyDigest,
    criteriaDigest: mod.criteriaDigestOf(spec.criteria.map(item => item.id)) };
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
function testGrant(repo, spec) {
  const grant = active(repo);
  if (grant?.id !== spec.id || !grant.agent || !spec.tests.length) throw Error('Nessun test mirato autorizzato per questo piano.');
  return grant;
}
function check(root, id) {
  const started = Date.now();
  const repo = locate(root), spec = load(repo, id);
  const grant = testGrant(repo, spec);
  if (spec.isolation) return checkIsolated(repo, spec, grant, isolationModule(root), started);
  const dir = path.join(repo.state, id);
  const receipt = path.join(dir, 'test.json');
  fs.rmSync(receipt, { force: true });
  const before = tree(repo.root, spec.inputs);
  const runDir = fs.mkdtempSync(path.join(dir, 'check-'));
  const results = spec.tests.map((test, index) => runTest(repo, id, test, { root: repo.root, base: path.join(runDir, String(index + 1)) }));
  const unchanged = before === tree(repo.root, spec.inputs);
  const ok = unchanged && results.every(passed);
  save(receipt, { tree: before, ok, ...(results.some(r => r.simulated) ? { simulated: true } : {}), results });
  deliveryEvent(repo.root, { type: 'test', session: grant.session, actor: grant.agent, profile: spec.profile,
    id, inputTree: before, outcome: !unchanged ? 'stale' : ok ? 'pass' : 'fail',
    durationMs: Date.now() - started, checks: results.length });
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
  if (report.tree !== tree(repo.root, spec.inputs)) return { checks: 'stale', freshness: 'obsolete', testEvidence };
  return { checks: report.ok ? 'pass' : 'fail', freshness: 'current', testEvidence };
}
function reviewDirect(repo, spec, dir) {
  const current = tree(repo.root, spec.files);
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
function attachCriteria(result, spec, dir, checks) {
  if (!Array.isArray(spec.criteria) || !spec.criteria.length) return;
  const report = readHandoff(dir);
  const reported = reportedCriteria(report);
  result.criteria = spec.criteria.map(item => reported.get(item.id) || {
    ...item, outcome: 'non verificato', evidence: null, openConstraint: 'handoff del worker non registrato',
  });
  const met = result.criteria.every(isMet);
  result.acceptance = met ? 'worker-reported-met-pending-coordinator-review' : 'blocked';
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
```
# procedure
# Bug: difetto riproducibile

Esito: test rosso prima e verde dopo. Worker: ecc-tdd-guide (ROUTING: regressione).

## Quando non usarla

- Il difetto non è riproducibile o la causa è ignota: prima /indaga.
- Il comportamento atteso non esiste ancora: usa feature.md.
- Cambia solo documentazione o configurazione senza logica.

## Passi

### P1 Riproduci

- Input: segnalazione, file sospetti trovati con Grep, comando che li esercita.
- Uscita: comando di riproduzione e output osservato, riportati nel brief come fatto.
- Verifica: il comando, rilanciato sulla baseline, mostra lo stesso errore.

### P2 Test rosso

- Input: riproduzione di P1 e file di test del piano.
- Uscita: un test mirato che descrive il comportamento corretto.
- Verifica: prima della correzione il test mirato fallisce sull'asserzione del difetto e l'handoff ne riporta il messaggio.

### P3 Correggi la causa

- Input: test rosso di P2 e file di codice del piano.
- Uscita: diff minimo sulla causa, senza guardie che nascondono l'errore.
- Verifica: test mirati verdi con ricevuta fresca e diff letto dall'orchestratore che tocca la causa (CONSEGNA.md, «Dopo la consegna»).

### P4 Qualità

- Input: diff della consegna, file di codice e test mirati del piano.
- Uscita: ricevuta di qualità e handoff con riga Dryer e log, come da ub-mode.
- Verifica: suite completa eseguita dall'orchestratore e ricevuta di qualità valida per il piano o per la fase.

## Quando fermarsi

- P1 non riproduce: BLOCCATO con i dati mancanti (versione, input, ambiente).
- Due correzioni fallite sullo stesso test: prima di un terzo tentativo serve una prova (CONSEGNA.md, «Stop dopo due correzioni fallite»; «Attack the Premise» di ub-mode).
- La correzione richiede file fuori piano: prepara un nuovo piano, non estendere quello attuale.
- Ricevuta di test o di qualità mancante o obsoleta: il lavoro resta aperto.
# Feature: nuova capacità

Esito: criteri di accettazione coperti. Worker: implementazione-sonnet o ecc-tdd-guide (ROUTING: sviluppo).

## Quando non usarla

- Il comportamento esiste ma è sbagliato: usa bug-fix.md.
- Il comportamento esterno non cambia: usa refactoring.md.
- La richiesta ha fasi dipendenti o una scelta di architettura aperta: prima sviluppo-icm o /decisione, poi questa procedura dentro ogni fase.

## Passi

### P1 Criteri

- Input: richiesta, fatti della conversazione e codice esistente letto in modo mirato; prima di prevedere funzioni nuove in JavaScript, `node tools/ptc-local/reuse-search.cjs "<obiettivo>"` elenca fino a 5 funzioni esistenti con file, uso e test (suggerimento, non vincolo; uscita 1 = nessun candidato).
- Uscita: da uno a cinque criteri osservabili nel piano di consegna, ciascuno con il suo test mirato.
- Verifica: ogni criterio nomina un test e un esito controllabile; nessun criterio generico come «funziona».

### P2 Test per criterio

- Input: criteri di P1.
- Uscita: un test mirato per criterio, con il criterio richiamato nel titolo del test.
- Verifica: prima dell'implementazione i nuovi test falliscono per l'assenza della capacità.

### P3 Implementa il minimo

- Input: test di P2 e file di codice del piano.
- Uscita: diff che fa passare i test, senza capacità non richieste.
- Verifica: test mirati verdi con ricevuta fresca e handoff per criterio registrato (CONSEGNA.md, «Dopo la consegna»).

### P4 Qualità

- Input: diff della consegna, file di codice e test mirati del piano.
- Uscita: ricevuta di qualità e handoff con riga Dryer e log, come da ub-mode.
- Verifica: suite completa eseguita dall'orchestratore e ricevuta di qualità valida per il piano o per la fase.

## Quando fermarsi

- I criteri non si possono rendere osservabili: chiedi all'utente e non avviare il worker.
- Servono file o moduli non previsti dal piano: torna a P1 con un nuovo piano.
- Il requisito non entra nel disegno attuale: «Redesign From First Principles» di ub-mode, con /decisione.
- Ricevuta di test o di qualità mancante o obsoleta: il lavoro resta aperto.
# CONSEGNA.md
33:Il comando salva la baseline del contenuto corrente dei soli file dichiarati, anche se già modificati o nuovi. Un indice Git temporaneo mantiene intatto lo staging dell’utente. Il risultato include un ID e il comando di verifica. In VINCOLI inserisci `CAPABILITY: write`, `REVIEW_ID: <id>` e i percorsi. In VERIFICA includi il comando restituito dal piano e cosa dimostra. L’hook controlla che il piano corrisponda al profilo e che i file siano ancora alla baseline quando autorizza Agent. Se il task ha criteri espliciti, aggiungili al JSON di piano come `criteria: [{"id":"c1","description":"..."}]`; chiedi al worker di restituire per ciascuno esito (`soddisfatto`, `non soddisfatto` o `non verificato`), prova osservabile e vincolo aperto. Il coordinatore registra il resoconto worker prima della review con `node .claude/routing/delivery.cjs handoff <id> <file.json>`. La review espone i criteri uno per uno; un criterio senza prova o con stato non soddisfatto impedisce l’accettazione.
56:3. Controlla la ricevuta prodotta dal runner e il riepilogo JSON di `review`: diff presente/vuoto, esito di ogni test mirato, freschezza e prossimo controllo. `suite: not-run` indica che il comando di review non esegue la suite. Riporta a parte l’esito effettivo della suite nella consegna. `pass` riguarda i file e gli input dichiarati. `stale` significa che qualcosa è cambiato dopo i test. Per test mirati in stato `fail` o `not-run`, risolvi e ripeti una verifica mirata prima di accettare. Se un runner conserva un log su disco, apri il percorso indicato dalla ricevuta; altrimenti usa il riepilogo e il comando mirato per riprodurre il dettaglio. Il testo del worker è un segnale di stato. L’accettazione si fonda sul diff Git letto dall’orchestratore, sui risultati reali e sui criteri provati.
103:1. `plan` richiede almeno un test mirato e almeno un criterio di accettazione, file in HEAD e senza modifiche non committate, nessun file protetto o segreto. Esporta HEAD senza segreti in una **copia candidata fuori dal repository** (`CARONTE_ISOLATION_WORK` se assoluta e fuori dal repo; altrimenti `%LOCALAPPDATA%\caronte\candidates` o `$XDG_STATE_HOME/caronte/candidates`) e scrive in `plan.json` la chiave `isolation` (`candidateDir`, `baseCommit`, `exportDigest`). Il risultato riporta `candidateDir`: va nel brief del worker.
107:5. Dopo la revisione del diff e il report del revisore, solo l'orchestratore esegue `node .claude/routing/delivery.cjs apply <id> <report.json> --confirm`: firma il report con la chiave host e applica la patch congelata al repository reale, rifiutando HEAD cambiato, conflitti sui file e report non approvati; poi rimuove la copia. `discard <id>` abbandona la consegna e rimuove la copia. L'approvazione vale solo per le prove correnti: il revisore copia nel report i campi di `binding` restituiti da `review` (tentativo, ricevuta, policy, criteri) e il proprio `reviewerId`, diverso dal worker; un valore diverso, una policy host cambiata o una ricevuta di un altro tentativo bloccano `apply`, un campo mancante è un avviso in osservazione e un errore in `enforce`. Un `apply` ripetuto con le stesse prove restituisce NOOP, che è storico e non vale come verifica ICM; se i file sono cambiati dopo l'apply si blocca (`stato-divergente`). Un'interruzione a metà viene ripresa dal journal.
