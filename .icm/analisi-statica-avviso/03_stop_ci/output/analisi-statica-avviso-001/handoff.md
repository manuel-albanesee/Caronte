# Handoff 03_stop_ci (parte di codice)

Dryer: 0 coppie toccate, 0 motivate, 137 non toccate, log 3494f5a0384e

## Log di azioni e motivi
- attempts.cjs: readReviewed legge `lint-failed.json` e `quality.json` di ogni piano; le chiavi lint entrano nelle catene dei test con runner `lint` e file = chiave. Una lint completa (tutti i campi, `files` array) senza la chiave azzera, l'incompleta no. Messaggio di blocco dedicato, stessa via di uscita PREMESSA.
- tests/attempts.test.cjs: casi 37, 38 e un caso limite; nessun assert tolto.
- tests.yml: lavoro `lint` solo su pull_request, matrice ubuntu/windows, base con `git merge-base` passata via `env:`, file JS/TS da `git diff`, uscita su file, `node -e` fallisce se `new` non e' vuoto.
- Documenti e previous-files.json: fuori perimetro (altra delega).
- tests.yml: tolto `|| true` dopo `lint.cjs check`; se lo strumento non gira il lavoro fallisce.
- CHANGELOG.md, GUIDA.md, CONSEGNA.md, decisione (revision 4): descritti avviso, `/correggi-lint`, `lint-failed.json` nello stop.
- previous-files.json: aggiunti in `sidebarHashes` gli sha256 base di lint.cjs, settings.routing.example.json, attempts.cjs e CONSEGNA.md.
