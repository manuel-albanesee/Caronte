# Scelta di riuso scritta nella delega: elementi per la decisione

## Che cosa ha approvato l'utente (26/12/2026, proposta riuso passo 2)
«Scelta scritta nella delega. Il brief indica quale componente si riusa, oppure perché nessuno va bene. Il riuso resta un suggerimento: forzarlo legherebbe parti che devono restare separate.» «Il passo 2 modifica il controllo dei brief.»
Obiettivi: più coerenza e qualità, pochi token. Gli argomenti successivi: requisiti con versione, poi misura su Caronte (stessi lavori con e senza ricerca).

## Decisione registrata docs/decisioni/riuso-suggerimento-mai-vincolo.md
«La ricerca di codice da riusare dà suggerimenti. Non blocca mai e non obbliga a riusare.» Conseguenze: «Nessun hook o gate basato sul riuso. Chi sviluppa valuta i suggerimenti e decide.»
Da chiarire: obbligare a SCRIVERE la scelta non obbliga a riusare, ma il testo dice «nessun hook o gate». Se serve, proporre la nuova decisione che sostituisce la vecchia (campo supersedes).

## Strumento già presente
`node tools/ptc-local/reuse-search.cjs [--json] [--root DIR] [--limit N] <obiettivo>`: fino a 5 funzioni JavaScript, circa 1-2 secondi, uscite 0 risultati, 1 nessuno, 2 uso, 3 ambiente. Copre solo JavaScript; TypeScript/Python/Java no.

## Validatore dei brief (.claude/hooks/validate-agent-brief.cjs, estratti)
```js
function closesFence(mark, fence) { return Boolean(mark) && mark[1].startsWith(fence) && !mark[2].trim(); }
function metadataLine(line, keys) { return line.match(new RegExp('^(' + keys.join('|') + '):[ \\t]*(.*)$')); }
function inputMetadata(section, keys = ['INPUT_FILES', 'ICM_RUN', 'ICM_STAGE', 'ECC_TOOLS', 'ECC_QUERY', 'ICM_SKIP', 'FSR_SKIP', 'LAVORO_LEGGERO', 'RIMEDIO', 'PREMESSA']) {
  const meta = {}; let fence;
  for (const line of section.split('\n')) {
    const mark = line.match(FENCE_LINE);
    if (fence) { if (closesFence(mark, fence)) fence = null; continue; }
    if (mark) { fence = mark[1]; continue; }
    const m = metadataLine(line, keys);
    if (!m) continue;
    if (Object.hasOwn(meta, m[1])) throw Error('Metadato duplicato: ' + m[1]);
    meta[m[1]] = m[2].trim();
  }
  return meta;
}
// Ricerca nell'indice FastSkillRetrieval (CARONTE_SKILL_INDEX, FSR_HOME o <root>/.caronte/.fsr).
// Restituisce [{ name, kind }] oppure null se l'indice manca o non è leggibile.
function fsrHits(query, root, env = process.env) {
  try {
function checkWriteRequest(constraints, meta, profile) {
  const { CAPABILITY, REVIEW_ID } = constraints;
  if (readingProfiles.has(profile)) throw Error('Destinatario in sola lettura. Usa un worker implementazione.');
  if (CAPABILITY !== 'write' || (!REVIEW_ID && meta.LAVORO_LEGGERO === undefined)) throw Error('Una delega di scrittura richiede CAPABILITY: write e REVIEW_ID: <id>.');
}
function writeContext(constraints, meta, profile, root) {
  const { CAPABILITY, REVIEW_ID } = constraints;
  if (writingProfiles.has(profile) && CAPABILITY !== 'write') throw Error('Il profilo di sviluppo richiede CAPABILITY: write e REVIEW_ID.');
  const write = CAPABILITY === 'write' || REVIEW_ID !== undefined;
  if (!write) return { write, plan: null };
  checkWriteRequest(constraints, meta, profile);
  return { write, plan: loadPlanOrNull(root, REVIEW_ID) };
}
function validate(event, root, env = process.env) {
  if (!['Agent', 'Task'].includes(event.tool_name)) return;
  const { subagent_type: profile, prompt } = event.tool_input || {};
  // Routing obbligatorio: la policy deve esistere e ogni delega porta un brief completo.
  const policy = policyRules.load(root, env);
  const coexist = eccFull();
  checkWebIsolation(profile, root);
  if (coexist && skipsBrief(policy, root, event)) return;
  const sections = parseBrief(prompt), meta = inputMetadata(sections.INPUT);
  const fsrAgents = checkFsr(meta, sections, root);
  checkInputFiles(meta, root);
  const { stage, run } = stageContext(meta, profile, root);
  const constraints = inputMetadata(sections.VINCOLI, ['CAPABILITY', 'REVIEW_ID', 'ROUTING', 'ESCALATION']);
  checkArchitectCapability(profile === ARCHITECT_PROFILE, constraints);
  const { write, plan } = writeContext(constraints, meta, profile, root);
  // Prima di authorize, che registra la delega attiva: classe, specialista, modello, limiti e fase ICM.
  const admission = policyRules.checkRouting(policy, root, event, { constraints, meta, stage, run, plan, objective: sections.OBIETTIVO, activeRuns: write ? policyRules.activeRuns(root) : [], fsrAgents }, env);
  if (write) attempts.guard(root, plan, meta.PREMESSA);
  if (write) authorize(root, constraints.REVIEW_ID, event, admission);
  registerArchitect(profile, meta, root);
}
function denyReason(error) {
  const message = error.message;
  return error.reason || (/ICM|manifest|dipendenz/i.test(message) ? 'icm_gate'
    : /REVIEW_ID|piano|baseline|orchestratore|delega scrivibile/i.test(message) ? 'review_plan' : 'brief_invalid');
}
```
## CONSEGNA.md, Metadati del brief
## Metadati del brief e routing

- In INPUT, su righe proprie e fuori dai blocchi di codice: `INPUT_FILES: ["percorso/relativo"]` per gli input necessari già esistenti; per una fase ICM `ICM_RUN: percorso/run.json` e `ICM_STAGE: id` su righe separate; in ogni delega `ECC_QUERY:` con 3-6 parole chiave in inglese (le descrizioni degli strumenti sono in inglese) ed `ECC_TOOLS: ["nome"]` con gli strumenti dell'indice FastSkillRetrieval (skill, agent e comandi, ECC compresi). Se FSR trova strumenti pertinenti, ECC_TOOLS ne include almeno uno, salvo `FSR_SKIP: <motivo concreto>`; `ECC_TOOLS: []` solo se la ricerca non trova nulla. Il subagent li usa prima di cercarne altri.
- In VINCOLI scrivi `ROUTING: <classe>`. Ogni agent installato (kit, utente, plugin ECC, integrati) è ammesso se il suo modello resta entro il tetto della classe, ma general-purpose e claude sono negati quando esiste uno specialista installato per la classe o trovato da FSR (elenco con modello e classi: `node .claude/routing/policy.cjs`). Per superare il tetto o il modello e l'effort dell'agent aggiungi `ESCALATION: <tentativo precedente e nuova evidenza>`; una ricevuta check ICM fallita della fase vale come evidenza.

## Percorso leggero e debito di qualità
## exports reuse-search
576:module.exports = {
577-  parseArgs, splitIdent, stem, wordsOf, queryConcepts, keepFile, listFiles, readSource, buildIndex, usageOf,
578-  docFreq, majorityKnown, scoreEntry, threshold, rank, formatText, formatJson, search, main, GLOSSARY, LIMITS,
579-};
580-
581-if (require.main === module) {
582-  process.exitCode = main(process.argv.slice(2), { stdout: process.stdout, stderr: process.stderr, cwd: process.cwd() });
## Vincoli
- Percorso full ICM, una PR piccola, test mirati, nessun test indebolito. TLA+ e Z3 solo se utili (dichiararlo).
- I progetti dove il kit è installato possono non avere tools/ptc-local, oppure non essere JavaScript.
- Il validatore gira a ogni delega: costo in tempo e token da tenere basso; niente ricerche lente nel hook.
- Deleghe di sole correzioni meccaniche, test o documenti non creano funzioni nuove.
- ESLint/sonarjs e crapper <10 per funzione.

## Domande
1. Forma esatta del metadato (nome, valori ammessi, sezione), a quali deleghe si applica e quali sono esenti.
2. Se la mancanza nega la delega, avvisa soltanto, o altro; coerenza con la decisione registrata.
3. Che cosa si controlla davvero (esistenza del simbolo indicato? file? lunghezza del motivo?) e che cosa no.
4. Se e come il messaggio mostra i risultati della ricerca; costo.
5. Dove si registra la scelta per la misura successiva (telemetria? plan.json? handoff?).
6. File da toccare, funzioni con firma, test con casi esatti (almeno un caso rosso per ogni regola), documenti, fasi ICM.
7. Serve un modello TLA+/Z3? Se no, motivo in una riga per docs/confronto-formale.md.
