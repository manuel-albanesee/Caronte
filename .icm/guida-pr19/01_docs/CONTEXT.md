# Fase 01 - docs

Run: `.icm/guida-pr19/run.json` (runId `guida-pr19-001`). Base Git: `8a6ec4d` (PR 19), branch `claude/project-thread-0nr1e5`. Testi decisi da decisione-opus e riportati, con le lacune L1-L6 già risolte, in `../input/modifiche.md`.

## Obiettivo
`GUIDA.md` e `CHANGELOG.md` descrivono le novità della PR 19: percorso leggero e debito di qualità, autopilota ICM, ricevuta di qualità v2, ub-quality, installazione, PTC dopo la v3 e benchmark del kit. Si usano esattamente i testi di `../input/modifiche.md`. La versione del kit resta 2.4.0.

## Esenzione dai tool di qualità
Solo documentazione Markdown senza logica: crapper, dryer e mutator non si eseguono su questa fase, per l'esenzione prevista da `CLAUDE.md`. La fase non ha né `quality.json` né `review.json`. Il verify del manifest controlla in modo deterministico testi, hash e coerenza con il codice, e fallisce se il lavoro manca.

## Chi scrive cosa
- Il worker (implementazione-sonnet, classe sviluppo, CAPABILITY: write) scrive solo:
  - `../../../GUIDA.md`
  - `../../../CHANGELOG.md`
- Il coordinatore legge il diff, scrive `output/guida-pr19-001/handoff.md` e lancia `icm.cjs check`.

## File esatti
Modificabili: `GUIDA.md` e `CHANGELOG.md` nella root del repository.

Sola lettura:
- `../input/modifiche.md`: testi Prima/Dopo da applicare voce per voce (G0, M1-M10, L1, CHANGELOG). Cerca sempre il testo esatto; i numeri di riga servono solo a orientarsi.
- `../../../tests/regole-sviluppo.test.cjs` e `../../../tests/ptc-run-policy.test.cjs`: frasi richieste e vietate in `GUIDA.md` (per esempio «1 lettura di budget per invocazione», `values`, `concat`, `token-usage.cjs`, «token fatturati», «Sonnet 5.5 con effort medium»; nessuna soglia di letture per la PTC come «almeno 5 letture»).
- `../../../.claude/routing/policy.json`: `coordinator.balanced` e `coordinator.strict` hanno `maxEditLines` e `maxEditFiles` a 0; `lightPath` con `minReason` 20 e `qualityExt`.
- `../../../.claude/routing/light-path.cjs`: comandi `status`, `close`, `settle`; cartella `claude-routing-work`; `UB_TOOLS_DIR` di default `~/.caronte/ub-tools`.
- `../../../tools/ub-quality/ub-quality.cjs`: opzioni e comportamento del mutator citati nella voce «ub-quality» del CHANGELOG.
- `../../../tools/ptc-local/recipes.cjs`: ricette `icm_summary`, `file_stats`, `multi_grep`.
- `../../../.claude/hooks/validate-agent-brief.cjs`: regole di `ECC_TOOLS` e `FSR_SKIP` (righe 71-97) per la nota M2.
- `../../../.claude/routing/autopilot.cjs`: comandi `autopilota stato|stop|approva`, limiti di 24 ore (`VALID_MS`) e 3.000.000 di token (`MAX_TOKENS`).

## Criteri di accettazione
- C1. `GUIDA.md` dice che anche i task minimi passano da una delega e che il coordinatore non modifica file in `balanced` né in `strict`, citando `policy.json` (M1, M4). Il verify confronta i valori con la policy.
- C2. Il blocco del Contratto di delega contiene, dopo `INPUT_FILES`, le righe `ICM_RUN`, `ICM_STAGE`, `ECC_QUERY` ed `ECC_TOOLS` nell'ordine indicato, e quindi è accettabile dal gate. Dopo il blocco c'è la nota su `LAVORO_LEGGERO: <motivo di almeno 20 caratteri>`, `ECC_TOOLS: []` e `FSR_SKIP: <motivo di almeno 20 caratteri>`, usato solo quando FSR trova strumenti pertinenti e nessuno è incluso; senza indice la delega è respinta (M2). La frase «Se non puoi cercare» non compare più. Il verify confronta la nota con `validate-agent-brief.cjs` (soglia 20, motivo `fsr_index`, `/fsr-init-index`). L'elenco dei metadati comprende anche LAVORO_LEGGERO, RIMEDIO, ECC_QUERY, ECC_TOOLS e FSR_SKIP (M3).
- C3. La nuova sezione `## Percorso leggero` sta tra la policy e `## Copertura reale` (M7) e comprende:
  - interruttore: `CARONTE_LIGHT=off` citato una sola volta, `lightPath.enabled=false`, `.claude/settings.json`;
  - `delivery.cjs plan`, REVIEW_ID, soglie lette dalla chiave `lightPath` e requisiti di qualità (`.js`, `.cjs`, `.mjs`, crapper, dryer, mutator, `UB_TOOLS_DIR`);
  - debito con i quattro passi di chiusura, compreso il comando ub-quality con `--receipt <git-dir>/claude-routing-work/<id>/quality` (L3);
  - `RIMEDIO`, `settle` e link a `CONSEGNA.md`.
  Non restano frasi che impongono ICM a ogni scrittura: le righe M5, L1 e M6 nominano il percorso leggero come alternativa.
- C4. La nuova sezione `## Autopilota ICM` sta tra la sezione ICM e `## PTC locale` (M8) e comprende:
  - `fingerprint`, `autopilota approva <manifest> <impronta8>` e «Solo tu puoi approvare»;
  - `autopilota stato` e `autopilota stop`;
  - pausa su un prompt qualsiasi negli stati `on` o `waiting` (L4);
  - i cinque arresti, con i limiti di 24 ore e 3.000.000 di token presi dal codice;
  - la ricevuta di qualità obbligatoria, la prova solo con eventi simulati e il link a `docs/Caronte_Autopilota.md`.
- C5. La PTC locale è limitata alle tre operazioni `icm_summary`, `file_stats` e `multi_grep`, da usare solo in un agent di sola lettura senza Bash (M9). I valori 63,8% e 82,9% sono accompagnati dai limiti della misura e dal benchmark che non ha trovato un punto di pareggio (M10). Il server resta di default con l'opt-out `CARONTE_PTC_MCP=off`.
- C6. `CHANGELOG.md`:
  - i primi 1527 byte (sezioni «## Correzioni del kit» e «## PTC v3») restano identici, con sha256 `7ccedbe8...`;
  - in coda si aggiungono le sette sezioni nuove, in ordine e senza intestazioni di versione;
  - la sezione «## ub-quality» contiene le quattro righe nuove di `../input/modifiche.md` (funzioni con righe cambiate secondo `review.json` o tutto il file; selezione dei test per file, non per riga; riuso solo con codice e test identici o test aggiunti in fondo, `--full` che lo disattiva; processori meno uno regolabili con `--workers`) e non contiene più «Misura solo le funzioni toccate»;
  - le opzioni citate (`--workers`, `UB_MUTATOR_WORKERS`, `--full`, `--all-tests`, `--compare`) e i comportamenti descritti (`'review.json'`, `Math.max(1, cpus - 1)`, `testsArePrefix`, `mode: 'full'`) esistono in `tools/ub-quality/ub-quality.cjs`.
- C7. Si modificano solo `GUIDA.md` e `CHANGELOG.md`. `package.json` resta alla 2.4.0, il titolo di `GUIDA.md` resta «2.4.0» e la data diventa «26 dicembre 2026» (L2). I test `tests/regole-sviluppo.test.cjs` e `tests/ptc-run-policy.test.cjs` restano verdi.

## Casi negativi
Il verify fallisce elencando i motivi se:
- resta una frase vecchia:
  - «I task minimi possono restare nel thread principale»;
  - «`strict` vieta anche» (L5);
  - «Serve quando un singolo Read o Grep non basta»;
  - «il benchmark A/B non ha mostrato risparmio»;
  - «lavorano sempre dentro una fase della catena ICM»;
  - «18 novembre 2026»;
  - «richiede `ICM_RUN` e `ICM_STAGE` |»;
  - «`ICM_STAGE`; `ICM_SKIP`»;
  - «poi `ub-quality`»;
- manca un testo Dopo, oppure una sezione nuova è assente, duplicata o fuori posto;
- un valore citato non coincide più con il codice:
  - i limiti di `autopilot.cjs`;
  - `qualityExt` e `maxEdit*` della policy;
  - i percorsi `ub-tools`, `claude-routing-work` e `quality.json` di light-path e ub-quality;
  - le ricette `recipes.cjs`;
  - `findExclude`;
- i primi 1527 byte del CHANGELOG cambiano, oppure compare un'intestazione di versione;
- un file citato non esiste (`bail-runner.cjs`, `tools/caronte-bench`, `doc/14-Benchmark.md`, `docs/Caronte_Autopilota.md`, `docs/Caronte_PTC_Benchmark.md`, `CONSEGNA.md`, ...);
- `package.json` non è alla 2.4.0;
- uno dei due test mirati fallisce.

## Esclusioni
- tutto il codice (`.cjs`, `.js`, `.mjs`), `package.json`, `policy.json`, `CLAUDE.md` e le skill;
- `docs/`, `doc/` e gli altri run ICM;
- nessuna riformulazione dei testi decisi e nessuna modifica ad altre sezioni di `GUIDA.md`.

## Handoff (stile Keep a Log)
`output/guida-pr19-001/handoff.md` contiene:
- le sezioni Aggiunto, Modificato e Motivi;
- per ogni file, le voci di `modifiche.md` applicate;
- il motivo dell'esenzione dai tool di qualità («solo documentazione Markdown senza logica»);
- l'esito dei due test mirati e del verify.

## Criterio di arresto
Fermati quando il verify del manifest passa. Se un testo Prima non si trova esattamente una volta, fermati e segnala BLOCCATO con la voce interessata, senza riformulare.
