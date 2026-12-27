# Handoff 02_regole_runner: analisi-statica-001

## Criteri di accettazione

- `node --test tests/eslint-rules.test.cjs tests/eslint-runner.test.cjs tests/lint-tools.test.cjs`: verde. Esito: verificato.
- A18 eseguita con ESLint 10.17.0 e sonarjs 4.2.3 veri. Esito: verificato.

## Azioni e motivi

- Aggiunto: `eslint-rules.cjs`, elenco chiuso di 25 regole con gravità, e regole spente con il motivo. Motivo: una regola nuova del plugin entra solo dopo averla misurata.
- Aggiunto: `eslint-runner.cjs`, processo figlio che riceve i testi da stdin. Motivo: il plugin si carica con import() e il resto di Caronte resta sincrono.
- Aggiunto: `analyzers.cjs`, registro con la sola voce eslint. Motivo: è il punto in cui entreranno Ruff e SpotBugs.

## Mutanti equivalenti

- 1d28d7469ebb: `ignore: false` in `lintAll`. Senza un elenco di esclusioni nella configurazione, ESLint si comporta allo stesso modo con true e con false (provato con `node_modules/` e `.git/`). Si tiene perché rende esplicita la scelta.

Dryer: 0 coppie toccate, 0 motivate, 123 non toccate, log f2c990dec641
