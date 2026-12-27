---
id: dec-20261227-analisi-statica
type: Decision
description: Analisi statica locale a versione fissata: ESLint con sonarjs, Ruff, SpotBugs, senza server SonarQube
status: attiva
revision: 4
validFrom: 2026-12-27
validTo:
supersedes:
sourceRef: conversazione con utente, 27/12/2026; issue 38
---

## Decisione

Analisi statica locale a versione fissata: ESLint con eslint-plugin-sonarjs per JavaScript e TypeScript, Ruff per Python, SpotBugs per Java. Nessun server SonarQube. Le regole su complessità e duplicati sono spente, perché le coprono crapper e dryer. Prima solo avvisi, misurati su Caronte; ora il blocco sul codice modificato è attivo: un problema nuovo ferma il giro di `ub-quality --receipt`, i vecchi vanno corretti nella stessa fase o citati nell'handoff, le eccezioni motivate stanno in `.caronte/lint/eslint-exceptions.json`.

L'analisi gira anche su tutto il codice: i problemi già presenti vanno in un elenco e poi si segnalano solo i nuovi. Caronte informa l'utente e chiede di lanciare un comando apposito per correggerli; altrimenti si correggono quando uno sviluppo tocca quei file.

## Motivo (documentato)

Si vuole vedere solo ciò che i nuovi sviluppi introducono.

## Conseguenze

Si sviluppa dopo TypeScript. La scansione iniziale dei progetti già avviati si studia nella issue 38.

Stato: c'è lo strumento per JavaScript e TypeScript (`tools/static-analysis/`, installato nei progetti dal kit), l'elenco dei problemi esistenti e il blocco dei problemi nuovi in ub-quality. A inizio sessione un avviso segnala se l'elenco cresce o cambiano le regole, e `/correggi-lint` corregge i problemi a piccoli gruppi solo su richiesta dell'utente. Dopo due correzioni fallite sulla stessa chiave lint si ferma il lavoro. La CI ha il lavoro `lint` su Linux e Windows.

Ruff è realizzato per Python: si installa con `node tools/static-analysis/lint-tools.cjs install ruff` (versione 0.16.9). L'elenco dei problemi esistenti è `.caronte/lint/ruff-baseline.json`, separato da quello di ESLint, e la ricevuta riporta il risultato in `lintPython`. Si bloccano i soli problemi nuovi. Misura su Caronte: 13 problemi in 6 file (0 alti, 12 medi, 1 basso). Un errore di sintassi ha il codice `invalid-syntax` e conta come problema.

SpotBugs è realizzato per Java: si installa con `node tools/static-analysis/lint-tools.cjs install spotbugs` (versione 4.10.5, zip con impronta controllata). L'elenco dei problemi esistenti è `.caronte/lint/spotbugs-baseline.json`, separato dagli altri, e la ricevuta riporta il risultato in `lintJava`. SpotBugs legge le classi compilate, non i sorgenti: se `target/classes` manca o è più vecchio del sorgente il giro si ferma, per evitare un falso verde. L'identità di un problema non usa la riga: è `analizzatore, regola, percorso, classe, metodo`. Due problemi uguali nello stesso metodo hanno quindi lo stesso id, e il confronto con la base conta a multinsieme: ogni voce vecchia consuma una unità dell'elenco e, finite le unità, la voce è nuova. Per ESLint e Ruff, con id unici, il risultato non cambia. Il confronto con la base non ricompila la base: per Java le voci vecchie vengono dall'elenco esistente, perché ricompilare la versione precedente costerebbe una build intera e richiederebbe di riportare il worktree indietro. Se l'elenco manca, o è di un'altra versione, il confronto non viene eseguito e chiede di lanciare `node tools/static-analysis/lint.cjs scan` prima di modificare il codice. Una rinomina conta come problema nuovo.

Regole spente dopo la misura su Caronte, perché oltre il 20% di falsi allarmi nei casi letti: `no-unenclosed-multiline-block` (34 casi su 34 voluti), `updated-loop-counter` (4 su 4) e `no-control-regex` (2 su 2, espressioni con caratteri di controllo scritte apposta).
