# Decisione (decisione-opus, 28/12/2026, due passaggi)

- D1. `validate` non cambia: decide lei il diniego, il primo messaggio e `error.reason`. La telemetria registra ancora un motivo solo.
- D2. Unico aggancio nel catch di `hookOutput`: `return denyOutput(error, extraProblems(event, root, env, error))`. `denyOutput(error, extra)`: senza extra il testo è quello di oggi.
- D3. La raccolta usa solo letture: parseBrief, inputMetadata, checkFsr, checkInputFiles, stageContext, checkArchitectCapability, writeContext, checkReuse e, da policyRules, checkStage, resolveClass, checkSpecialist, checkModel, checkWriteLimits. Mai checkRouting, writeGate, attempts.guard, authorize, recordReuse, registerArchitect. Quindi l'obbligo di una fase ICM per le scritture esce come oggi, da `validate`, e non fra gli extra.
- D4. Struttura: `parseBrief` si divide in `scanSections(prompt)` (sezioni grezze) ed `emptySection(key, value)`, con gli stessi messaggi nello stesso ordine. Se mancano sezioni o sono vuote, gli extra sono solo «Mancano: X, Y.» e «Completa X con informazioni concrete.» per ognuna, senza controlli sui metadati. Se la struttura non si legge (inizio sbagliato, fuori ordine, blocco non chiuso) nessun extra.
- D5. Metadato duplicato in INPUT: nessun altro extra. In VINCOLI: restano gli extra di INPUT.
- D6. Classe mancante o sconosciuta: niente checkSpecialist, checkModel, checkWriteLimits, ma una nota da `classNote`: prova checkModel per ogni classe della policy ed elenca quelle superate dal modello attuale. Testo: `con il modello attuale superano il tetto le classi revisione (sonnet), ricerca (haiku): per queste passa anche model nella chiamata.` Con effort massimo: `(haiku, effort low)`. Nessuna classe superata: nessuna nota. La nota è solo informativa.
- D7. checkSpecialist si salta se checkFsr è fallito; checkReuse si salta se writeContext è fallito; il routing si salta se stageContext è fallito o se c'è ICM_SKIP; checkWriteLimits si salta se checkModel è fallito.
- D8. Nessuna raccolta: evento o root assenti, strumento diverso da Agent o Task, profilo ricerca-web-haiku, `isManagedWorker(root, event) && !isKitProfile(profile)`, errore con reason `fsr_index` (primo o raccolto), policy non caricabile, qualsiasi eccezione imprevista. In questi casi il testo è quello di oggi.
- D9. checkFsr si chiama senza env, come in validate; le funzioni di policyRules con l'env ricevuta.
- D10. `checkInputFiles`: JSON non valido dà `INPUT_FILES non è JSON valido: usa un array JSON di percorsi, per esempio INPUT_FILES: ["src/a.js"].` Il resto non cambia.
- D11. Messaggi doppi o uguali al primo tolti.
- D12. Tutto in `.claude/hooks/validate-agent-brief.cjs`; `policy.cjs` non cambia.

## Funzioni
```js
const SKIP = Symbol('skip');
function attempt(errors, fn) { try { return fn(); } catch (e) { errors.push(e); return SKIP; } }
// name: come in checkRouting
const name = c.profile || 'general-purpose';
policyRules.checkStage(stage, c.profile, plan);
policyRules.resolveClass(c.policy, constraints, stage);
policyRules.checkSpecialist(c.policy, c.root, cls, name, c.fsrAgents, c.env);
policyRules.checkModel(c.policy, c.root, { input: c.event.tool_input, name, cls, constraints, run, stage }, c.env); // restituisce eff
policyRules.checkWriteLimits(c.policy, eff, plan);
```
Funzioni: scanSections, emptySection, structureProblems, attempt, collectable, inputProblems, vincoliProblems, routingProblems, classNote, collectProblems (`{ problems, notes }`), extraProblems (`{ problems, notes }`, vuoti se la raccolta non parte), denyText. Ognuna con CRAP sotto 10. Export aggiunti: extraProblems, denyText.

## Testo del diniego
- Senza extra: `<primo> Brief: OBIETTIVO, INPUT, FATTI, VINCOLI, USCITA, VERIFICA. Conserva i letterali in blocchi di codice.`
- Con extra: `<primo> Correggi insieme anche: 1) <A> 2) <B> Nota: <nota> Brief: ...` (la parte «Nota» solo se c'è; se c'è solo la nota, senza «Correggi insieme anche»).

## Test: `tests/brief-errori.test.cjs` (nuovo, nessun altro test cambia)
- T1 un solo errore: testo identico a oggi.
- T2 caso di manuel: sei sezioni, agent di plugin senza modello proprio, INPUT con `INPUT_FILES: prova.py` e senza ECC_QUERY, VINCOLI senza ROUTING, nessun model: il diniego inizia con l'errore di ECC_QUERY, elenca INPUT_FILES e ROUTING e la nota con revisione (sonnet); non contiene «Unexpected token».
- T3 dopo una sola correzione (ECC_QUERY, ECC_TOOLS, INPUT_FILES in JSON, ROUTING: revisione, model: sonnet) la delega passa. Con la classe ma senza model: l'errore del modello, nessuna nota.
- T4 con model haiku e classe mancante nessuna nota se nessun tetto è superato.
- T5 sezioni finali mancanti; più sezioni vuote; struttura illeggibile.
- T6 metadato duplicato in INPUT e in VINCOLI.
- T7 casi di D8: testo di oggi.
- T8 la raccolta non scrive: stato Git, cartelle di stato sotto .git identiche prima e dopo la chiamata a extraProblems con CAPABILITY: write.
- T9 scrittura senza RIUSO e con altri errori; fase ICM di un altro profilo; ICM_SKIP; specialista obbligatorio; limiti di scrittura.
- T10 unità: denyText con 0, 1, 2 extra e nota; dedup.

## Criteri
A1 brief-errori verde. A2 brief-reuse, attempts-hook, architect-profile, routing, isolation-notice, chain-profile, install-distribution verdi e invariati. A3 testo di `validate` identico a 3de0d77. A4 CRAP sotto 10 sulle funzioni toccate. A5 mutator light senza sopravvissuti non motivati. A6 impronta precedente in sidebarHashes. A7 Dryer riportato.

## Documenti
CHANGELOG.md, nuova prima sezione. Limite dichiarato: la fase ICM mancante per una scrittura e lo stop dopo due correzioni si segnalano ancora da soli.

## Precisazione D13 (dal test T8)
`gate` scrive (planner: plan-result.json e audit). Per rispettare D3 la raccolta non lo chiama: `stageContext(meta, profile, root, openStage = gate)` riceve una funzione, e la raccolta passa `readStage(run, id)`: trova la fase in `run.data.stages` (assente: `Fase ICM sconosciuta: <id>.`) e controlla le dipendenze con `valid` di icm.cjs, con lo stesso testo di gate (`ICM BLOCCATO <id>: <dipendenza>, <motivo>`). `validate` continua a usare `gate`.
