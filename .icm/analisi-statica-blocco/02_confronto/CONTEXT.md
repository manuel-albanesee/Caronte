# 02_confronto - confronto con la base ed eccezioni

Run `analisi-statica-blocco-001`, PR B1. Base: `../input/base.txt`. La decisione è `../input/decisione.md`, fase 2, con le sezioni (c) e (h). Dipende da `01_distribuzione`.

## Obiettivo
`lint.cjs check --base <sha> --json` classifica i problemi in `new`, `old`, `fixed` ed `excepted` rispetto al commit base. I comandi `expected` e `old` e la costante `RULES_SINCE` esistono. Le cinque eccezioni sono registrate e valide.

## Input
- `../input/base.txt`, `../input/decisione.md` e l'handoff della fase 01.
- In sola lettura: `tools/static-analysis/eslint-runner.cjs` e `.caronte/lint/eslint-baseline.json`.

## Chi scrive cosa
- Il worker (ecc-tdd-guide) scrive codice, test, il file delle eccezioni e l'handoff con la riga Dryer e il log di azioni e motivi.
- L'orchestratore scrive `quality.json`, `review.json` e la ricevuta con `--tests tests/lint-compare.test.cjs tests/lint.test.cjs tests/eslint-rules.test.cjs`. Lancia anche crapper e mutator ed esegue `check`.

## File esatti
- `tools/static-analysis/lint-compare.cjs` (nuovo): esporta `classify`, `readExceptions`, `baseTexts` e `compare` (decisione, sezione c).
- `tools/static-analysis/lint.cjs`: aggiungi `check --base <sha> --json`, `expected` e `old`. Dividi `runAnalyzer` in lettura dei file e `analyzeSent`. `check` senza `--base` resta com'è.
- `tools/static-analysis/eslint-rules.cjs`: esporta `RULES_SINCE`, una data ISO. `rulesSha256()` non cambia.
- `.caronte/lint/eslint-exceptions.json` (nuovo): cinque voci `{ id, rule, path, reason }`, copiate da `lint.cjs old <file>` (decisione, sezione h).
- `.gitignore`: aggiungi soltanto `!/.caronte/lint/eslint-exceptions.json`, perché il file delle eccezioni deve stare in Git (F10). Il resto di `.caronte/` resta ignorato.
- Test: `tests/lint-compare.test.cjs` (nuovo), `tests/lint.test.cjs` e `tests/eslint-rules.test.cjs`.

## Firme e forme
Le firme sono quelle della decisione, sezione (c), più due precisazioni. Il terzo argomento di `classify` è l'array `entries` restituito da `readExceptions`. Un'eccezione vale solo se id, regola e percorso coincidono. Uscite di `check --base`: 0 eseguita, 1 non eseguita, 2 errore d'uso, 3 strumento mancante. Le chiavi JSON sono quelle della sezione (c). `expected` stampa soltanto `{ tool, rulesSha256, since }`.

## Casi (dalla riga «Casi di prova» della decisione)
1 nuovo su riga non cambiata: `new`. 2 problema spostato: `old`. 3 file nuovo: tutto `new`. 13 `fatal` sempre `new`. 17 file rinominato: `old`. 18 base assente: `compare` restituisce `{ status, reason }` e non lancia eccezioni. 19 l'eccezione si applica prima di `old`. 20 un'eccezione con regola o percorso diversi non vale.
Aggiungi due test di blocco: uno su `RULES_SINCE` insieme a `rulesSha256()`, uno che verifica che `check` non scriva mai l'elenco.

## Limiti
- Nei test unitari usa uno spawn finto per `git show`. Il confronto reale serve solo dove ESLint è installato.
- Nessun `skip`, `todo` od `only`.
- Non toccare i file della fase 01 né quelli della fase 03. Fra questi: `ub-quality.cjs`, `quality-receipt.cjs`, `lint-receipt.cjs` e i documenti.
- Non modificare `.caronte/lint/eslint-baseline.json`.

## Criteri di accettazione
- Il verify chiama `classify` sui casi 1-2, 13 e 19-20 e controlla il risultato.
- `readExceptions` restituisce 5 voci e nessun errore: 1 `no-element-overwrite`, 3 `hashing` e 1 `code-eval`. Ogni voce ha un motivo di almeno 20 caratteri e una voce di pari id, regola e percorso nell'elenco.
- `lint.cjs expected` corrisponde a `rulesSha256()` e `RULES_SINCE`.
- Con ESLint installato, `check --base` esce con 0 e produce la forma della sezione (c). L'elenco resta invariato.
- Il numero di `test(` e di righe con `assert.` di `lint.test.cjs` ed `eslint-rules.test.cjs` non scende rispetto alla base.
- Passano i tre test mirati. La ricevuta è valida.

## Criterio di arresto
Fermati quando i casi elencati passano, le eccezioni sono valide e la riga Dryer è nell'handoff.
