# Input per la PR B dell'analisi statica
Base: lavoro della PR A più main 140bbb9. Decisione già presa in .icm/analisi-statica/input/decisione.md (sezioni 5, 6, 7, 9 e E1-E9), estratta qui.

PR B (blocco nella ricevuta, avviso, comando di correzione):
- `lint.cjs`: `classify(current, base, exceptions) -> { new, old, fixed, excepted }`, `prune`, `groups(root, { max })`, `testsFor`, `noticeText`; comandi `prune`, `groups`, `notice`.
- `ub-quality.cjs` scrive la chiave `lint`; `quality-receipt.cjs` aggiunge `lintReasons` in `collectReasons` subito dopo `typecheckReasons`.
- `.claude/hooks/delegation-context.cjs`: riga di avviso. `.claude/skills/correggi-lint/SKILL.md`: comando `/correggi-lint`.
- `.caronte/lint/eslint-exceptions.json`: `[{ id, rule, path, reason }]`; prima voce light-path.cjs:178 (memoizzazione voluta).
- `.claude/routing/CONSEGNA.md`: riga sulla chiave `lint:` nei tentativi.

## 2. Installazione
## 4. Impronta ed elenco

- Impronta: primi 16 caratteri di `sha256("eslint\0" + regola + "\0" + percorso posix + "\0" + riga normalizzata + "\0" + k)`. Riga normalizzata: CRLF in LF, spazi agli estremi tolti, spazi interni ridotti a uno. `k`: ordinale tra problemi con stessa regola, percorso e riga normalizzata, per riga e colonna. Numero di riga e messaggio non entrano.
- Errore di lettura del file: regola `fatal`, gravità alta, id `fatal:<percorso>`.
- Elenco `{ version: 1, analyzer, tool, rulesSha256, files, entries: [{ id, rule, severity, path, line, message }] }`, ordinato per percorso, riga, regola; nessuna data; in Git; non distribuito.
- `scan` riscrive tutto: solo se il file manca o se cambiano versione o regole. `prune` (B) toglie le voci sparite e non ne aggiunge. La ricevuta non scrive mai l'elenco. Regole o versione diverse: elenco obsoleto, indica `lint.cjs scan`.

## 5. Nuovo o vecchio (B)

C = problemi del testo corrente, B = problemi del testo alla revisione base (`git show <base>:<file>`, vuoto se il file è nuovo) con lo stesso strumento, E = eccezioni motivate. `new = C \ B \ E` blocca; `old = C ∩ B` si registra; `fixed = B \ C` e `excepted = C ∩ E` si riportano. Il confronto è con la base e non con l'elenco: non dipende dalla freschezza dell'elenco e prende anche i problemi nati fuori dalle righe cambiate.

## 6. Avviso e comando (B)

- Avviso all'inizio della sessione: `Analisi statica: <N> problemi esistenti in <M> file (alta <A>, media <B>, bassa <C>), elenco in .caronte/lint/eslint-baseline.json. Per correggerli a piccoli gruppi, dai più gravi, con test e commit separati, lancia /correggi-lint. Se non lo lanci, si correggono quando uno sviluppo tocca quei file.` Si ripete solo se il numero cresce o cambiano le regole (`~/.caronte/lint-notice.json`). Elenco obsoleto: `Analisi statica: elenco generato con altre regole o versione; esegui node tools/static-analysis/lint.cjs scan.`
- `/correggi-lint`: `groups --max 5` (stessa gravità, stesso file, al massimo 5 voci, con i test che richiamano il file); ordine alta, media, bassa, poi file con più voci. Per ogni gruppo una delega (Sonnet per alta e media, Haiku per bassa), test mirati, `check`, `prune`, revisione, crapper e mutator, commit separato `lint(<gravità>): <percorso> - <n> problemi (<regole>)`. Arresto: elenco vuoto, 10 gruppi, stop dell'utente, 3 gruppi saltati di fila; un gruppo si salta dopo due correzioni fallite.

## 7. Ricevuta (B)

Ordine: tipi, lint, copertura, crapper, dryer, mutator. Chiave facoltativa `lint` in schema 2: `{ analyzer, tool, rulesSha256, command, exit, base, files, new, old, fixed, excepted, log, logSha256 }` oppure `{ skipped: 'strumento mancante' | 'nessun file JS/TS' }`. Il check non rilancia ESLint. Motivi:
- `lint mancante: rigenera la ricevuta`; `lint non valido: deve essere un oggetto`; `lint non eseguito: strumento mancante; esegui node tools/static-analysis/lint-tools.cjs install`; `lint.skipped non valido: <valore>`; `lint saltato ma il piano contiene file JS/TS: rigenera la ricevuta`; `lint non valido: servono analyzer, tool, rulesSha256, command, exit, base, files, new, old, excepted, log, logSha256`; `lint: regole o versione diverse da quelle attese: rigenera la ricevuta`; `lint: file del piano non analizzato: <percorso>`; `lint non eseguito su <percorso>: <messaggio>`; `lint: nuovo <regola> in <percorso>:<riga> (<id>)`; `lint: eccezione senza motivo valido: <id>` (motivo sotto 20 caratteri).
- Schema 1 e ricevute senza file JS/TS: invariate. Stop dopo due correzioni fallite con chiave `lint:<percorso>:<regola>`.

## 8. TLA+ e Z3
PR B: B1 problema nuovo su riga non cambiata: new; B2 problema spostato: old; B3 file nuovo: tutto new; B4 eccezione valida e motivo di 19 caratteri; B5 chiave assente con `.cjs` e con soli `.md`; B6 strumento mancante; B7 forma incompleta; B8 rulesSha256 diverso; B9 file non analizzato; B10 problema nuovo con percorso, riga, regola, id; B11 log alterato; B12 schema 1; B13 prune; B14 groups; B15 noticeText; B16 due fallimenti e PREMESSA.

Passaggio al blocco, tutte vere: scansione completa entro 60 s e 10 file con la base entro 5 s; su 30 problemi campione falsi positivi al massimo 10% e nessuna regola oltre 20%; nessun «nuovo» falso per l'impronta e mediana dei nuovi al massimo 2 per consegna; righe inserite in cima a 20 file, nessuna impronta cambia; nessun «non eseguito» spurio.

## 10. Fasi PR A
## Correzioni del coordinatore

- E1. Test in `tests/` alla radice, come tutto il repository: `lint-tools.test.cjs`, `eslint-rules.test.cjs`, `eslint-runner.test.cjs`, `lint.test.cjs`.
- E2. Problemi vecchi nel file toccato. L'utente ha confermato che senza il comando «si correggono quando i prossimi sviluppi toccano quei file». Quindi non sono facoltativi: il brief li elenca e il worker li corregge nella stessa fase, in un commit separato. Restano non bloccanti: se uno non rientra nel perimetro o rompe un test, l'handoff dice quale e perché.
- E3. La misura sulle consegne non aspetta dieci consegne nuove: si ripetono le ultime 10 PR di codice dalla storia di Git (file cambiati contro la loro base).
- E4. In A anche `scan` termina con il riepilogo e la frase dell'avviso, senza il comando che nasce in B.
- E5. La base della ricevuta è `base` in review.json, da confermare all'inizio di B.
- E6. In CI lo strumento non si installa in A; in B si decide con la durata misurata. La prova A18 va comunque eseguita in locale e riportata.
- E7. `lint-tools.cjs` non richiede `formal-tools.cjs`, che non è distribuito: ha una sua rinomina con pochi tentativi. In A il kit installato non riceve ancora `tools/static-analysis`: `ub-quality.cjs` prova a caricarlo e, se manca, scrive `lint non disponibile in questo progetto` e prosegue. La distribuzione (`install.cjs`, `kit-extra-assets`) è il primo passo della PR B, prima del blocco.
- E8. Confermate le scelte dell'architetto: `k` parte da 0, `files` è un numero, `tool` è `eslint@<versione>`, `rulesSha256(rules, testOff, pinned)`, `.gitignore` lascia passare solo `.caronte/lint/`, nessuna voce nell'elenco per i file nuovi della PR A.
- E9. Regole spente dopo la misura su Caronte (punto 9: oltre il 20% di falsi allarmi una regola si configura o si spegne con il motivo). `sonarjs/no-unenclosed-multiline-block`: 34 casi, tutti istruzioni volute sulla stessa riga (`if (x) y = 1; return y;`). `sonarjs/updated-loop-counter`: 4 casi, tutti lettori che avanzano apposta l'indice. `sonarjs/no-control-regex`: 2 casi, tutti controlli voluti sul carattere NUL o ESC. Passano da RULES a OFF, quindi 22 regole accese e 13 spente; sonarjs accese 21. Motivi in OFF: `Segnala istruzioni volute sulla stessa riga.`, `Segnala i lettori che avanzano apposta l'indice.`, `Segnala i controlli voluti sui caratteri di controllo.`

## Misure della PR A
# Misure su Caronte (27/12/2026, Linux, 4 processori)

Scansione completa: 6 s per 216 file; 208 problemi in 79 file (alta 8, media 79, bassa 121).
Dieci file con la base: 3,1 s (due analisi, versione attuale e precedente).
Falsi positivi: letti a campione circa 60 casi di 22 regole. Tre regole sopra il 20% sono state spente (E9): no-unenclosed-multiline-block 34 casi su 34 voluti, updated-loop-counter 4 su 4, no-control-regex 2 su 2. Tra le regole rimaste restano 5 falsi allarmi: no-element-overwrite 1 (light-path.cjs:178, memoria voluta), hashing 3 (sha1 richiesto dal formato di Git), code-eval 1 (in un test). Sono casi da eccezione motivata nella PR B.
Nuovi per consegna: ultime 10 PR di codice unite, confronto con la loro base: 0, 0, 1, 1, 1, 1, 3, 4, 7, 22; mediana 1. I 22 della PR 36 sono variabili di un'unica riga di un test mai usate, vere.
Righe inserite in cima: 60 file, 64 problemi, due righe aggiunte in testa a ogni file: tutte le impronte invariate.
Non eseguito spurio: nessuno su Linux. Windows non provato: la CI non installa lo strumento (E6).
A18: eseguita con ESLint 10.17.0 e sonarjs 4.2.3 veri, superata.

## Problemi veri trovati

- `tools/caronte-bench/bench.cjs:152`, `tools/ptc-local/compile-recipe.cjs:103` e `:105`: argomenti passati a funzioni che non li ricevono.
- `tests/quality-receipt.test.cjs:1119`: `delete` sul risultato di una funzione, che non cancella nulla.
- `tests/isolation.test.cjs:46`: condizione con due rami uguali.
- `tests/decision-search.test.cjs:598`: `2 / 2` scritto apposta nella formula, innocuo.

Test, crapper e mutator non li avevano segnalati.

## Codice: lint.cjs
```js
}

function runAnalyzer(root, files, opts = {}) {
  const { env = process.env, home = os.homedir(), spawn = spawnSync, check = lintTools.check, timeoutMs = 120000 } = opts;
  const tool = check({ env, home });
  if (!tool.ok) return notRun(tool.errors.join('\n'));
  const { sent, fatal } = readFiles(root, files);
  const input = JSON.stringify({ toolsDir: tool.dir, root, files: sent });
  const r = spawn(process.execPath, [RUNNER], { input, encoding: 'utf8', timeout: timeoutMs, maxBuffer: MAX_BUFFER });
  const out = parseOutput(r);
  if (out.reason) return notRun(out.reason);
  const texts = Object.fromEntries(sent.map(s => [s.path, s.text]));
  return { status: 'ok', findings: fingerprint([...out.list, ...fatal], texts), analyzed: files.length };
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function isCurrent(existing, header) {
  return Boolean(existing) && existing.version === 1 && existing.tool === header.tool && existing.rulesSha256 === header.rulesSha256;
}

function analyzeAll(root, opts) {
  const spawn = opts.spawn || spawnSync;
  try {
    return runAnalyzer(root, listFiles(root, spawn), { ...opts, spawn });
  } catch (e) {
    return notRun(e.message);
  }
}

function scan(root, opts = {}) {
  const run = analyzeAll(root, opts);
  if (run.status !== 'ok') return { written: false, count: 0, entries: [], status: run.status, reason: run.reason };
  const header = { version: 1, analyzer: 'eslint', tool: `eslint@${lintTools.PINNED.eslint}`, rulesSha256: rules.rulesSha256() };
  const file = path.join(root, BASELINE);
  const existing = readJson(file);
  if (isCurrent(existing, header) && Array.isArray(existing.entries)) {
    return { written: false, count: existing.entries.length, entries: existing.entries, status: 'ok' };
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ ...header, files: run.analyzed, entries: run.findings }, null, 2) + '\n');
  return { written: true, count: run.findings.length, entries: run.findings, status: 'ok' };
}

function baselineIds(root) {
  const base = readJson(path.join(root, BASELINE));
  return new Set(base && Array.isArray(base.entries) ? base.entries.map(e => e.id) : []);
}

function checkFiles(root, files, opts = {}) {
  const run = runAnalyzer(root, files.filter(f => analyzerFor(toPosix(f))), opts);
  if (run.status !== 'ok') return { status: run.status, reason: run.reason, findings: [], old: [], new: [] };
  const ids = baselineIds(root);
  return {
    status: 'ok',
    findings: run.findings,
    old: run.findings.filter(f => ids.has(f.id)),
    new: run.findings.filter(f => !ids.has(f.id)),
  };
}

function summary(entries) {
  const files = new Set(entries.map(e => e.path)).size;
  const n = s => entries.filter(e => e.severity === s).length;
  return `Analisi statica: ${entries.length} problemi esistenti in ${files} file (alta ${n('alta')}, media ${n('media')}, bassa ${n('bassa')}), elenco in .caronte/lint/eslint-baseline.json. ${NOTICE}`;
}

function runScan(root, io, opts) {
  const r = scan(root, opts);
  if (r.status !== 'ok') {
    io.err(r.reason);
    return 1;
  }
  io.out(summary(r.entries));
  return 0;
}

function runCheck(root, files, io, opts) {
  const r = checkFiles(root, files, opts);
  if (r.status !== 'ok') {
    io.err(r.reason);
    return 1;
  }
  for (const f of r.new) io.out(`${f.path}:${f.line} ${f.rule} [${f.severity}] ${f.message}`);
  io.out(`Analisi statica: ${r.new.length} nuovi, ${r.old.length} vecchi.`);
  return 0;
}

function cli(argv, io = {}, opts = {}) {
  const out = io.out || (s => process.stdout.write(s + '\n'));
  const err = io.err || (s => process.stderr.write(s + '\n'));
  const [command, ...files] = argv;
  const root = opts.root || process.cwd();
  if (command === 'scan' && files.length === 0) return runScan(root, { out, err }, opts);
  if (command === 'check' && files.length > 0) return runCheck(root, files, { out, err }, opts);
  err(USAGE);
  return 2;
}

module.exports = { normalizeLine, fingerprint, listFiles, runAnalyzer, scan, checkFiles, cli };

if (require.main === module) process.exitCode = cli(process.argv.slice(2));
```
## Codice: ub-quality.cjs
```js
function collectReceipt(plan, ctx, o, tests) {
  const startedAt = Date.now();
  const tc = typecheckStep(ctx, o, tests);
  if (tc.code) return tc.code;
  ctx.typecheck = tc.entry;
  lintStep(ctx, o, tests);
  if (!generateLcov(o.root, o, tests, ctx)) {
    ctx.out('copertura lcov non generata: test falliti o lcov assente');
    return 1;
  }
  removeStaleCrap(o.root);
  plan.commands.forEach((c) => {
    if (ctx.aborted) return;
    if (c.tool === 'mutator') runMutators(c, ctx, o, tests);
    else if (c.tool === 'dryer') runDryer(c, ctx, o);
    else runGuarded(c, ctx);
  });
  if (ctx.aborted || Object.values(ctx.results).includes(null)) return 1;
  fs.copyFileSync(path.join(o.root, 'coverage', 'lcov.info'), path.join(ctx.logDir, 'lcov.info'));
  const receipt = buildReceipt(o.root, o.receipt, { files: o.files, testCommand: o.testCommand, results: ctx.results, startedAt, mutations: ctx.mutations, dry: ctx.dry, typecheck: ctx.typecheck });
  writeAtomic(path.resolve(o.root, o.receipt, 'output', 'quality.json'), `${JSON.stringify(receipt, null, 2)}\n`);
  ctx.out(`ricevuta: ${toPosix(o.receipt)}/output/quality.json`);
  return 0;
}

const RECEIPT_USAGE = [
}

// ---- passo lint di solo avviso: lancia static-analysis/lint.cjs per percorso, senza require ----

const LINT_EXT = /\.[cm]?[jt]sx?$/i;
const LINT_TIMEOUT = 180000;
const lintScript = () => path.join(__dirname, '..', 'static-analysis', 'lint.cjs'); // tools/static-analysis/lint.cjs

function lintFailure(res) {
  const first = String(res.stderr || '').split(/\r?\n/).find((l) => l.trim());
  if (first) return first;
  if (res.error) return res.error.message;
  return res.signal ? `terminato da ${res.signal}` : `uscita ${res.status}`;
}

function runLint(ctx, o, files) {
  try {
    const res = ctx.spawn(process.execPath, [lintScript(), 'check', ...files], { cwd: o.root, encoding: 'utf8', timeout: LINT_TIMEOUT, maxBuffer: 1 << 28 }) || {};
    const log = `${res.stdout || ''}${res.stderr || ''}`;
    if (res.status === 0) return { log, lines: String(res.stdout || '').split(/\r?\n/).filter((l) => l.trim()).map((l) => `avviso lint: ${l}`) };
    return { log, lines: [`lint non eseguito: ${lintFailure(res)}`] };
  } catch (e) {
    return { log: '', lines: [`lint non eseguito: ${e.message}`] };
  }
}

function writeLintLog(ctx, o, text) {
  try {
    fs.writeFileSync(path.resolve(o.root, o.receipt, 'output', 'logs', 'lint.log'), text);
  } catch (e) {
    ctx.out(`lint non eseguito: ${e.message}`);
  }
}

// Non cambia mai esito né ricevuta: stampa soltanto.
function lintStep(ctx, o, tests) {
  const files = planPaths([...tests, ...o.files]).filter((f) => LINT_EXT.test(f));
  if (!files.length) return;
  const exists = ctx.exists || fs.existsSync;
  const result = exists(lintScript()) ? runLint(ctx, o, files) : { log: '', lines: ['lint non disponibile in questo progetto'] };
  result.lines.forEach((l) => ctx.out(l));
  writeLintLog(ctx, o, `${result.lines.join('\n')}\n${result.log}`);
}

function runReceipt(plan, ctx, o0) {
649:    const doc = JSON.parse(fs.readFileSync(path.resolve(root, receipt, 'output', 'review.json'), 'utf8'));
```
## Codice: quality-receipt.cjs
```js

function planTarget(root, id, spawn) {
  const plan = loadPlanOf(root, id);
  return {
    where: path.join(workDir(root, spawn, id), 'quality', 'output'),
    unresolved: 'piano non risolvibile',
    stage: () => id,
    outputs: (base) => planOutputs(root, plan, id, base, spawn),
    base: (ref) => planBase(spawn, root, plan, ref),
    recheck: (rev) => {
      const base = planBase(spawn, root, plan, rev.baseRef);
      if (base !== rev.baseCommit) throw new Error(`baseCommit di review.json non corrisponde alla base ammessa (${rev.baseRef || 'baseline del piano'})`);
      return base;
    },
    tests: (given) => planTests(plan, given),
  };
}

function checkTransferred(t, dir, stage) {
  const manifest = path.posix.normalize(toPosix(t.manifest || ''));
  if (manifest !== path.posix.join(toPosix(dir), '..', 'run.json')) throw new Error(`manifest di transferred.json non corrisponde alla fase: ${t.manifest}`);
  if (t.stage !== stage.id) throw new Error(`stage di transferred.json non corrisponde alla fase: ${t.stage}`);
}

function lightBase(root, spawn, id, dir, stage) {
  const t = readJson(path.join(workDir(root, spawn, id), 'transferred.json'));
  if (!t) throw new Error(`transferred.json mancante per ${id}`);
  checkTransferred(t, dir, stage);
  if (!OBJECT_ID.test(String(t.baseCommit))) throw new Error(`baseCommit assente o non valido in transferred.json per ${id}`);
  return revParse(spawn, root, t.baseCommit);
}

function phaseTarget(root, dir, spawn) {
  return {
    where: `${dir}/output`,
    unresolved: 'fase non risolvibile da run.json',
    stage: () => stageOf(root, dir).id,
    outputs: () => codeOutputs(stageOf(root, dir)),
    base: (base) => (typeof base === 'string' && base.startsWith(LIGHT)
      ? lightBase(root, spawn, base.slice(LIGHT.length), dir, stageOf(root, dir))
      : revParse(spawn, root, base || 'HEAD')),
    tests: (given) => given,
    out: path.resolve(root, dir, 'output'),
    handoff: () => stageOf(root, dir).outputs.find((o) => path.posix.basename(toPosix(o)) === 'handoff.md') || null,
  };
}

const targetOf = (root, dir, opts, spawn) => (opts.plan ? planTarget(root, opts.plan, spawn) : phaseTarget(root, dir, spawn));
const outDirOf = (t) => t.out || t.where;

function review(root, dir, opts = {}) {
  const spawn = opts.spawn || spawnSync;
  const t = targetOf(root, dir, opts, spawn);
  const stage = t.stage();
  const baseCommit = t.base(opts.base);
  const files = [...t.outputs(baseCommit)].sort().map((rel) => reviewEntry(root, baseCommit, rel, spawn));
  const data = {
    version: 1,
    stage,
    baseCommit,
    baseRef: opts.base || null,
    reviewedAt: new Date().toISOString(),
    files,
    diffSha256: diffDigest(files),
    equivalent: opts.equivalent || [],
  };
  const line = `Dryer: ${dry.pairs.length} coppie toccate, ${m} motivate, ${dry.untouched} non toccate, log ${dry.edn.sha256.slice(0, 12)}`;
  return [
    ...(text.split('\n').some((l) => l.startsWith(line)) ? [] : [`${rel}: riga attesa assente: ${line}`]),
    ...dry.pairs.filter((p) => !text.includes(p.id)).map((p) => `${rel}: non cita la coppia ${p.id}`),
  ];
}

function dryReasons(ctx) {
  const { quality, outputs } = ctx;
  const dry = quality.dry;
  if (!isObj(dry)) return ['dry mancante in quality.json v2'];
  const shape = dryShape(dry);
  if (shape.length) return shape;
  const subjects = new Set(outputs.map(toPosix));
  return [
    ...dryerExit(quality.tools.dryer),
    ...dryLimits(dry),
    ...dryAnalyzedReasons(outputs, dry),
    ...dryEdnReasons(ctx, subjects, dry),
    ...handoffReasons(ctx, dry),
  ];
}

const v2Reasons = (ctx) => [...sourceFiles(ctx.outputs).flatMap((rel) => mutationReasons(ctx, rel)), ...dryReasons(ctx)];

// ---- Typecheck (C2, C6): campo facoltativo, check non rilancia tsc ----
const TS_OUTPUT = /\.(ts|tsx|mts|cts)$/;
const SKIPPED = 'tsconfig.json assente';

function skippedReasons(tc, hasTsconfig) {
  if (tc.skipped !== SKIPPED) return [`typecheck.skipped non valido: ${tc.skipped}`];
  return hasTsconfig ? ['typecheck saltato ma tsconfig.json esiste: rigenera la ricevuta'] : [];
}

function typecheckShape(tc) {
  const e = tc.errors;
  const ok = isStr(tc.command) && isInt(tc.exit) && isObj(e) && isInt(e.plan) && isInt(e.other) && isStr(tc.log) && isStr(tc.logSha256);
  return ok ? [] : ['typecheck non valido: servono command, exit, errors {plan, other}, log, logSha256'];
}

function typecheckFullReasons(root, tc) {
  const shape = typecheckShape(tc);
  if (shape.length) return shape;
  const plan = tc.errors.plan === 0 ? [] : [`typecheck: ${tc.errors.plan} errori nei file del piano`];
  return [...plan, ...logReason('typecheck', readOpt(path.resolve(root, tc.log)), tc.logSha256)];
}

function typecheckReasons(root, quality, outputs) {
  const tc = quality.typecheck;
  const hasTsconfig = fs.existsSync(path.join(root, 'tsconfig.json'));
  if (tc === undefined) {
    const needed = quality.version === 2 && hasTsconfig && outputs.some((o) => TS_OUTPUT.test(o));
    return needed ? ['typecheck mancante: rigenera la ricevuta'] : [];
  }
  if (!isObj(tc)) return ['typecheck non valido: deve essere un oggetto'];
  return 'skipped' in tc ? skippedReasons(tc, hasTsconfig) : typecheckFullReasons(root, tc);
}

function collectReasons(root, t, given, spawn, toolsDir) {
  const tests = t.tests(given);
  const rc = loadReceipt(t);
  if (rc.reasons.length) return rc.reasons;
  const { quality, review: rev, outputs } = rc;
  if (quality.version !== 1 && quality.version !== 2) return [`versione della ricevuta non supportata: ${quality.version}`];
  const v2 = quality.version === 2;
  const ctx = { root, quality, review: rev, outputs, spawn, toolsDir: toolsDir || defaultToolsDir(), handoff: t.handoff };
  return [
    ...checkTestList(quality, tests),
    ...runTests(root, quality, tests, spawn),
    ...outputs.flatMap((rel) => checkOutput(root, quality, rev, rel)),
    ...(t.recheck ? staleReasons(rev, outputs) : []),
    ...outputs.flatMap((rel) => rangeReasons(root, rev, rel, spawn)),
    ...checkCoverage(root, quality, outputs),
    ...checkToolLogs(root, quality.tools, v2),
    ...checkCrap(quality, rev, outputs),
    ...checkForms(quality, rev),
    ...typecheckReasons(root, quality, outputs),
    ...(v2 ? v2Reasons(ctx) : []),
  ];
}

function check(root, dir, tests, opts = {}) {
  const spawn = opts.spawn || spawnSync;
  let reasons;
  try {
    reasons = collectReasons(root, targetOf(root, dir, opts, spawn), tests, spawn, opts.toolsDir);
  } catch (e) {
    reasons = [`ricevuta non valida: ${e.message}`];
  }
  return { ok: reasons.length === 0, reasons };
}
```
## Codice: install.cjs
```js
auto-update.cjs:35:  const tree = git(['ls-tree', '-rz', revision, '--', '.claude', 'tools/ptc-local', ...extraAssets, ...names]).stdout.toString('utf8');
auto-update.cjs:40:    if (!names.includes(name) && !kitAsset(name)) continue;
auto-update.cjs:6:const { install, atomicWrite, kitAsset, extraAssets, installationFile, begin, end } = require('./install.cjs');
install.cjs:130:      if (!kitAsset(rel) || rel === '.claude/skills/caronte-panel/.claude-plugin/types') continue;
install.cjs:136:    for (const rel of snapshot.files.keys()) if (kitAsset(rel)) planAsset(rel);
install.cjs:23:const extraAssets = new Set(['tools/ub-quality/ub-quality.cjs', 'tools/ub-quality/bail-runner.cjs', 'docs/Caronte_Autopilota.md']);
install.cjs:24:function kitAsset(rel) {
install.cjs:25:  if (extraAssets.has(rel)) return true;
install.cjs:351:module.exports = { install, atomicWrite, kitAsset, extraAssets, knownHashes, syncRtkPermissions, installationFile, begin, end, cli };
install.cjs:77:  return [...extraAssets].filter(rel => fs.existsSync(path.join(root, rel)));
23:const extraAssets = new Set(['tools/ub-quality/ub-quality.cjs', 'tools/ub-quality/bail-runner.cjs', 'docs/Caronte_Autopilota.md']);
24-function kitAsset(rel) {
25-  if (extraAssets.has(rel)) return true;
26-  if (rel.startsWith(ptcLocalPrefix)) return !ptcLocalGenerated.test(rel);
27-  return rel.startsWith('.claude/') &&
28-    !['.claude/settings.json', localSettingsFile, formalLocalFile].includes(rel.toLowerCase()) &&
29-    ![eccLocation, headroomLocation].some(location => rel.toLowerCase() === location || rel.toLowerCase().startsWith(location + '/')) &&
30-    !rel.startsWith('.claude/skills/caronte-panel/.claude-plugin/types/') &&
31-    rel !== '.claude/skills/caronte-panel/tsconfig.json';
32-}
33-
34-function atomicWrite(file, content, mode = 0o666) {
35-  const temp = file + '.' + crypto.randomUUID() + '.tmp';
```
## Hook SessionStart esistente
```json
            "command": "node",
            "args": [
              "${CLAUDE_PROJECT_DIR}/.claude/hooks/compact-focus.cjs"
            ],
            "timeout": 5
          }
        ]
      }
    ],
    "SessionStart": [
      {
        "matcher": "^(startup|resume)$",
        "hooks": [
          {
            "type": "command",
            "command": "node",
            "args": [
              "${CLAUDE_PROJECT_DIR}/.claude/hooks/sync-dependencies.cjs"
            ],
            "timeout": 125
          }
        ]
      }
    ],
    "PostToolUse": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "node",
            "args": [
```
## CONSEGNA.md, stop dopo due correzioni fallite
91:### Stop dopo due correzioni fallite
92-
93-Una correzione fallita è un piano revisionato che cambia almeno un file di codice e in cui un test mirato fallisce davvero (codice di uscita diverso da 0, senza errore di avvio). La causa è il test: runner e file, il selettore non conta. Dopo due correzioni fallite consecutive sullo stesso test, senza un suo pass in un piano di codice in mezzo, è negata la delega di scrittura che tocca quel test o i file di codice di quelle correzioni. Non contano timeout, errori di avvio, processi uccisi, ricevute obsolete o non eseguite, diff vuoto e piani di soli test (prova o fase rossa TDD).
94-
95-Per proseguire esegui una prova che dia esiti diversi se la premessa è falsa: un piano di soli test, chiuso con `delivery.cjs review` dopo l'ultimo fallimento. Poi scrivi in INPUT `PREMESSA: confermata|falsa <REVIEW_ID della prova> <strategia distinta o nuova ipotesi, almeno 20 caratteri>`. Con `incerta` lo stop resta e la domanda va all'utente. Se la correzione sbloccata fallisce ancora serve una nuova prova.
96-
97-Il conteggio riparte al primo pass del test in un piano di codice e considera gli ultimi 40 piani revisionati; un piano illeggibile è ignorato. ESCALATION non sblocca lo stop e PREMESSA non giustifica un modello superiore. L'autopilota conserva il proprio limite di due check falliti per fase.
98-
99-## Consegna isolata (opt-in)
100-
101-Con la modalità isolata attiva (`caronte isolate enable`, mai attiva di default) la consegna cambia così; senza isolamento resta tutto quanto sopra, identico.
102-
103-1. `plan` richiede almeno un test mirato e almeno un criterio di accettazione, file in HEAD e senza modifiche non committate, nessun file protetto o segreto. Esporta HEAD senza segreti in una **copia candidata fuori dal repository** (`CARONTE_ISOLATION_WORK` se assoluta e fuori dal repo; altrimenti `%LOCALAPPDATA%\caronte\candidates` o `$XDG_STATE_HOME/caronte/candidates`) e scrive in `plan.json` la chiave `isolation` (`candidateDir`, `baseCommit`, `exportDigest`). Il risultato riporta `candidateDir`: va nel brief del worker.
104-2. Il worker scrive **solo** nella copia candidata, sui file del piano, con Edit/Write; le scritture nell'albero reale sono negate, così `.git` (chiave HMAC e ricevute dell'host) non è leggibile e i segreti restano fuori. Per cancellare un file del piano usa `node .claude/routing/delivery.cjs remove <id> <percorso>`. Come shell ha soltanto `check` e `remove`.
105-3. `check` congela il candidato, esegue i test in una copia di verifica (confinata se il backend lo prevede) e scrive una ricevuta firmata HMAC legata ai digest del candidato e della patch; le copie temporanee vengono rimosse.
