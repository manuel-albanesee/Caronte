# 01_codice - un solo diniego con tutti i requisiti mancanti del brief

Run: `.icm/brief-errori/run.json`, base Git `3de0d77`. Precondizione: nessuna (prima fase).
I comandi si eseguono dalla root del progetto.

## Obiettivo
Implementare D1-D12 di [decisione.md](../input/decisione.md) sui fatti di [fatti.md](../input/fatti.md).
Quando un brief viene negato, il diniego deve elencare insieme tutti i requisiti mancanti. Oggi ne
mostra uno per volta: nella prova di manuel la delega a `ecc:python-reviewer` è stata respinta
quattro volte di seguito. Nessun controllo si allenta e non cambia cosa è ammesso o negato.
`validate` resta identica e decide il diniego, il primo messaggio, `error.reason` e la telemetria,
che registra ancora un solo motivo. Gli altri problemi li raccoglie `extraProblems` usando solo
letture, e li aggiunge al testo del diniego.

## Input
- Di lavoro: [decisione.md](../input/decisione.md), [fatti.md](../input/fatti.md).
- Di riferimento: `tests/isolation-notice.test.cjs` (asserzioni sul testo di `hookOutput` da
  rispettare), `tests/helpers/fsr-index.cjs` (indice FSR finto per i test).

## Scelte confermate (sintesi, il testo vincolante è decisione.md)
- D1: `validate` non cambia, nemmeno di una riga.
- D2: l'unico aggancio è nel catch di `hookOutput`:
  `return denyOutput(error, extraProblems(event, root, env, error))`. `denyOutput(error, extra)`
  senza extra (o con extra vuoti) produce il testo di oggi.
- D3: la raccolta chiama solo funzioni di lettura: `parseBrief`, `inputMetadata`, `checkFsr`,
  `checkInputFiles`, `stageContext`, `checkArchitectCapability`, `writeContext`, `checkReuse` e,
  da `policyRules`, `checkStage`, `resolveClass`, `checkSpecialist`, `checkModel` e
  `checkWriteLimits`. Non chiama mai `checkRouting`, `writeGate`, `attempts.guard`, `authorize`,
  `recordReuse` né `registerArchitect`.
- D4: `parseBrief` si divide in `scanSections(prompt)` ed `emptySection(key, value)`, con gli
  stessi messaggi nello stesso ordine. Se mancano sezioni o ce ne sono di vuote, gli extra sono solo
  «Mancano: X, Y.» e un «Completa X con informazioni concrete.» per ogni sezione vuota. Se la
  struttura non si legge non c'è nessun extra.
- D5-D7: metadati duplicati, `classNote` con il testo esatto di D6 e le regole di salto di D7.
- D8: la raccolta non parte (`{ problems: [], notes: [] }`, testo di oggi) se manca l'evento o la
  root, se lo strumento non è Agent o Task, se il profilo è `ricerca-web-haiku`, se vale
  `isManagedWorker(root, event) && !isKitProfile(profile)`, se c'è un errore con reason `fsr_index`,
  se la policy non si carica, o dopo qualsiasi eccezione imprevista.
- D9-D11: `checkFsr` si chiama senza env. Il messaggio di D10 vale per un INPUT_FILES che non è
  JSON. D11 toglie i doppioni e i messaggi uguali al primo.
- D12: si modifica solo `.claude/hooks/validate-agent-brief.cjs`. `.claude/routing/policy.cjs` non
  cambia.
- Le firme seguono decisione.md, «Funzioni». In più:
  - `extraProblems(event, root, env, error)` restituisce `{ problems, notes }`.
  - `denyText(error, extra)` restituisce il testo di `permissionDecisionReason`, con `extra`
    facoltativo.
  - `denyText` applica la deduplicazione di D11.
  - Formato esatto (sezione «Testo del diniego»):
    `<primo> Correggi insieme anche: 1) <A> 2) <B> Nota: <nota> Brief: OBIETTIVO, INPUT, FATTI, VINCOLI, USCITA, VERIFICA. Conserva i letterali in blocchi di codice.`
  - Se c'è solo la nota: `<primo> Nota: <nota> Brief: ...`.
  - Il modulo non deve avere effetti quando viene caricato con `require`: resta la guardia
    `require.main === module`.

## Chi scrive cosa
- Worker: implementazione-sonnet (o ecc-tdd-guide), in TDD. Prima scrive `tests/brief-errori.test.cjs`
  con T1-T10, poi il codice.
- Orchestratore:
  - prepara baseline e piano (`delivery.cjs plan`) e rivede il diff;
  - lancia crapper e mutator in modalità light sul solo `.claude/hooks/validate-agent-brief.cjs`,
    con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"` e
    `--test-command "node --test tests/brief-errori.test.cjs"`. `tests/routing.test.cjs` non va
    usato nel comando del mutator;
  - esegue il check.
- Test mirati:
  `node --test tests/brief-errori.test.cjs tests/brief-reuse.test.cjs tests/attempts-hook.test.cjs tests/architect-profile.test.cjs tests/routing.test.cjs tests/isolation-notice.test.cjs tests/chain-profile.test.cjs tests/install-distribution.test.cjs`.
  Niente suite completa in locale.

## File esatti
- `.claude/hooks/validate-agent-brief.cjs`:
  - funzioni nuove: `scanSections`, `emptySection`, `structureProblems`, `attempt` (con `SKIP`),
    `collectable`, `inputProblems`, `vincoliProblems`, `routingProblems`, `classNote`,
    `collectProblems`, `extraProblems` e `denyText`;
  - funzioni modificate: `parseBrief` (composta dalle due nuove), `denyOutput(error, extra)`, il
    catch di `hookOutput` e il messaggio di D10 in `checkInputFiles`;
  - export aggiunti: `extraProblems` e `denyText`. `validate` resta invariata.
- `previous-files.json`: in fondo a `sidebarHashes[".claude/hooks/validate-agent-brief.cjs"]` va
  accodata l'impronta del file a `3de0d77`
  (`a60c3dca08f5b78306db433832a7e8bab15e3a5fcafcf435e07811c3cf861479`). Nient'altro cambia.
- `tests/brief-errori.test.cjs` (nuovo): T1-T10 di decisione.md. È il file per ricevuta, crapper
  e mutator.
- Output di fase:
  - `output/quality.json` e `output/review.json`;
  - `output/brief-errori-001/handoff.md`, con il log di azioni e motivi e la riga
    `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <12 hex>`.
- Vietato toccare: `.claude/routing/policy.cjs` e i sette test esistenti (`tests/brief-reuse.test.cjs`,
  `tests/attempts-hook.test.cjs`, `tests/architect-profile.test.cjs`, `tests/routing.test.cjs`,
  `tests/isolation-notice.test.cjs`, `tests/chain-profile.test.cjs`,
  `tests/install-distribution.test.cjs`).

## Criteri di accettazione
A1-A7 di decisione.md. Il verify (in `run.json`) fallisce se:
- uno dei sette test elencati sopra, o `.claude/routing/policy.cjs`, differisce da `3de0d77`;
- il testo di `validate` differisce da quello a `3de0d77` (A3). Il testo va dalla riga che inizia
  con `function validate(` alla prima riga che contiene solo `}`;
- l'ultimo elemento di `sidebarHashes` per `validate-agent-brief.cjs` non è lo sha256 del file a
  `3de0d77`, oppure `previous-files.json` differisce dalla base anche dopo aver tolto
  quell'impronta (A6);
- il modulo non esporta `extraProblems` e `denyText` come funzioni;
- `denyOutput(error)`, `denyOutput(error, { problems: [], notes: [] })`, `denyText(error)` o
  `denyText(error, { problems: [], notes: [] })` non producono il testo di oggi;
- il formato con due extra e una nota, quello con la sola nota o la deduplicazione differiscono da
  quanto scritto sopra;
- `extraProblems` non restituisce `{ problems: [], notes: [] }` in tre casi di D8: evento e root
  assenti, strumento Bash, errore con reason `fsr_index`;
- `tests/brief-errori.test.cjs` manca, non usa `extraProblems` e `denyText` o non controlla
  `Unexpected token` (T2);
- l'handoff manca di una riga `Dryer:` nel formato indicato (A7);
- i test mirati falliscono (A1, A2);
- `node .claude/routing/quality-receipt.cjs check .icm/brief-errori/01_codice --tests tests/brief-errori.test.cjs`
  fallisce (A4, A5).

## Casi limite
- Il JSON dell'evento non è valido: `event` è indefinito, la raccolta non parte e il testo è
  quello di oggi.
- Il caso di manuel (T2): il diniego inizia con l'errore di ECC_QUERY, elenca anche INPUT_FILES e
  ROUTING, contiene la nota con `revisione (sonnet)` e non contiene «Unexpected token».
- Con CAPABILITY: write, la raccolta non lascia tracce in Git né nelle cartelle di stato sotto
  `.git` (T8).
- L'obbligo di una fase ICM per una scrittura e lo stop dopo due correzioni escono ancora soli,
  da `validate`.

## Criterio di arresto
Fermati quando:
- i test mirati passano;
- le funzioni toccate o nuove hanno CRAP sotto 10;
- i mutanti sono uccisi o motivati come equivalenti nell'handoff;
- l'handoff è scritto.

Restituisci BLOCCATO se per finire servirebbe una di queste modifiche:
- cambiare una riga di `validate`, `policy.cjs` o uno dei sette test esistenti;
- allentare un controllo;
- cambiare il testo del diniego quando non ci sono extra.
