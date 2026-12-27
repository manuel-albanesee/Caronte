---
name: correggi-lint
description: Corregge i problemi esistenti dell'analisi statica un gruppo alla volta, dai più gravi, con test e commit separati. Parte solo se lo chiede l'utente.
---

L'elenco comprende anche Ruff per i file `.py`: `groups` mostra i due analizzatori. I test dei `.py` si lanciano con pytest.

Esegui nel contesto del coordinatore, solo se l'utente lo ha chiesto: l'avviso di inizio sessione non basta. Un gruppo alla volta, con brief a sei sezioni (CLAUDE.md) e consegna secondo ../../routing/CONSEGNA.md.

Per ogni gruppo:

1. `node tools/static-analysis/lint.cjs groups --max 5` e prendi il primo gruppo (stessa gravità e stesso file, al massimo 5 voci). Se l'elenco è vuoto, fermati.
2. Cerca i test con `testsFor` (`tools/static-analysis/lint-backlog.cjs`); se non ce ne sono, il worker ne scrive uno prima di correggere.
3. Delega il gruppo: `implementazione-sonnet` per gravità alta e media, `implementazione-haiku` per la bassa. INPUT_FILES contiene solo il file indicato da `groups`; il perimetro modificabile è quel file e i suoi test. Il worker corregge soltanto le voci del gruppo e lancia i test mirati.
4. Esegui `node tools/static-analysis/lint.cjs check --base <commit> --json <file>`: nessuna voce nuova e quelle del gruppo risolte.
5. Leggi il diff Git. Poi `crapper` e `mutator` sulle funzioni toccate (ub-mode), con i test mirati.
6. `node tools/static-analysis/lint.cjs prune` toglie dall'elenco le voci risolte.
7. Commit separato, solo di quel gruppo e dell'elenco aggiornato: `lint(<gravità>): <percorso> - <n> problemi (<regole>)`.

Falso allarme: non correggere né ignorare. Proponi all'utente un'eccezione motivata in `.caronte/lint/eslint-exceptions.json` e scrivila solo con il suo ok.

Un gruppo si salta dopo due correzioni fallite: annulla le modifiche del gruppo, annota il motivo e passa al successivo.

Arresto: elenco vuoto, 10 gruppi trattati, stop dell'utente, 3 gruppi saltati di fila. Alla fine riassumi gruppi corretti, saltati e problemi rimasti.

Richiesta:
$ARGUMENTS
