# Fatti: un solo errore con tutti i requisiti mancanti del brief

Base: 3de0d77. Richiesta di manuel (28/12/2026): il validatore deve elencare tutti i requisiti mancanti in un solo errore, senza allentare nessun controllo. Non si cambia cosa è ammesso o negato.

## Prova di manuel (Windows, Claude Code 2.1.358)
Una delega a `ecc:python-reviewer` è stata rifiutata quattro volte, un requisito alla volta:
1. `Aggiungi in INPUT ECC_QUERY: ... ed ECC_TOOLS ...`
2. `Unexpected token 'p', "prova.py" is not valid JSON` (INPUT_FILES scritto senza JSON: il messaggio non nomina INPUT_FILES)
3. `Indica in VINCOLI ROUTING: <classe> (...)`
4. `modello opus (modello ereditato dalla sessione) oltre il tetto sonnet della classe revisione. Passa nella chiamata model: sonnet, oppure ... ESCALATION`
Il primo tentativo aveva già le sei sezioni.

## Codice: `.claude/hooks/validate-agent-brief.cjs`
`validate(event, root, env)` lancia al primo errore, in quest'ordine: checkWebIsolation; skipsBrief (ECC completo, delega nativa senza brief: esce senza errore); parseBrief; inputMetadata(INPUT); checkFsr; checkInputFiles; stageContext; inputMetadata(VINCOLI, CAPABILITY REVIEW_ID ROUTING ESCALATION); checkArchitectCapability; writeContext; checkReuse; policyRules.checkRouting; attempts.guard; authorize; recordReuse; registerArchitect.
`hookOutput(text, env)` è l'unico punto che trasforma l'errore in diniego: `blockTelemetry(root, event, error)` (motivo da `denyReason(error)`: error.reason, oppure icm_gate, review_plan, brief_invalid dal testo) e `denyOutput(error)`: `${error.message} Brief: OBIETTIVO, INPUT, FATTI, VINCOLI, USCITA, VERIFICA. Conserva i letterali in blocchi di codice.`
- `parseBrief(prompt)`: errori di struttura («Inizia con OBIETTIVO:.», «Campi duplicati o fuori ordine.», «Mancano campi obbligatori.» senza dire quali, «Completa X con informazioni concrete.» solo per la prima sezione vuota).
- `checkFsr(meta, sections, root, env)`: ECC_QUERY, poi indice FSR, poi ECC_TOOLS, poi pertinenza. Sola lettura.
- `checkInputFiles(meta, root)`: `JSON.parse` nudo, poi tipo, poi `filePath(root, f, true)`. Sola lettura.
- `stageContext(meta, profile, root)`, `writeContext(constraints, meta, profile, root)`, `checkReuse(meta, write, root)`, `checkArchitectCapability`: sola lettura.

## Codice: `.claude/routing/policy.cjs` (esporta load, checkStage, resolveClass, checkSpecialist, checkModel, checkWriteLimits, checkRouting)
`checkRouting` fa: ICM_SKIP; gate anticipato `writeGate`; checkStage; resolveClass(policy, constraints, stage); checkSpecialist(policy, root, cls, name, fsrAgents, env); checkModel(policy, root, { input, name, cls, constraints, run, stage }, env); checkWriteLimits; per le scritture ancora `writeGate`.
`writeGate` (light-path) può chiudere debiti: NON è di sola lettura e non va chiamata per raccogliere errori. `attempts.guard`, `authorize`, `recordReuse`, `registerArchitect` scrivono stato: idem. checkStage, resolveClass, checkSpecialist, checkModel, checkWriteLimits leggono soltanto.
`checkModel` ha senso solo con una classe valida.

## Vincoli dai test esistenti
- `tests/brief-reuse.test.cjs`, `tests/attempts-hook.test.cjs`, `tests/architect-profile.test.cjs`, `tests/routing.test.cjs` pretendono messaggi esatti o prefissi da `validate`, con un solo errore alla volta e `error.reason`. `tests/isolation-notice.test.cjs` e `tests/attempts-hook.test.cjs` controllano `hookOutput` con espressioni sul testo (`/Inizia con OBIETTIVO:/`, `/Brief: OBIETTIVO, INPUT, FATTI, VINCOLI, USCITA, VERIFICA\. Conserva i letterali/`). Nessun test va cambiato o indebolito.
- La telemetria registra un solo motivo per diniego.
- Test con indice FSR finto: `tests/helpers/fsr-index.cjs` (`makeIndex(extra)`, env CARONTE_SKILL_INDEX).

## Regole del repository
- Funzioni toccate o nuove con CRAP<10; `validate` ha complessità media, `writeContext` e `checkReuse` sono già piccole. Mutator light sulle funzioni toccate, con un file di test dedicato (`tests/routing.test.cjs` nel comando del mutator non funziona).
- File distribuito cambiato: impronta precedente in fondo a `previous-files.json`, `sidebarHashes`. Per `validate-agent-brief.cjs` a 3de0d77: a60c3dca08f5b78306db433832a7e8bab15e3a5fcafcf435e07811c3cf861479.
- Solo CommonJS, nessuna dipendenza, messaggi in italiano. CHANGELOG da aggiornare.
- In un file distribuito nuovo va verificato che l'installatore lo copi: conviene restare nel file esistente.
