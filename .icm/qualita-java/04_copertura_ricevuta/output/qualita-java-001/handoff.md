# Handoff 04_copertura_ricevuta

Dryer: 8 coppie toccate, 8 motivate, 172 non toccate, log 1967aed81556

## Esito
Copertura JaCoCo e ricevuta di qualità estese a Java. Prova vera su un progetto Maven a due moduli: problema SpotBugs nuovo bloccato in 8 s, ricevuta valida in 31 s, 4 mutanti su 4 uccisi.

## Criteri di accettazione
- Passano i test di `tests/ub-quality-java.test.cjs`, `tests/quality-receipt-java.test.cjs`, `tests/ub-quality.test.cjs`, `tests/ub-quality-python.test.cjs`, `tests/ub-quality-lint.test.cjs`, `tests/quality-receipt.test.cjs`, `tests/quality-receipt-python.test.cjs`, `tests/quality-receipt-runners.test.cjs`: soddisfatto.
- Il verify della fase e la ricevuta restano all'orchestratore.

## Log di azioni e motivi
- ub-quality.cjs: la copertura JaCoCo viene misurata prima dell'analisi statica; per dryer c'è un canarino `.java`; al massimo 2 processi in parallelo; il passo lintJava può durare fino a 11 minuti.
- quality-receipt.cjs: l'impronta include le versioni di Java e Maven, la copertura jacoco e i file `.java`.
- Correzione trovata dalla prova vera: dryer rifiutava i file `.java`; ora li accetta.
- Aggiornati alcuni test esistenti (ub-quality-python, quality-receipt) solo per i nuovi campi, senza ridurre asserzioni.

## Mutanti equivalenti
- 8f20411cc46f: in `modulesOf` il blocco intero `<modules>...</modules>` contiene gli stessi tag `<module>` del suo contenuto, quindi `block[0]` e `block[1]` danno lo stesso elenco.

## Duplicazioni motivate
- 11a39be61788: `corpusOf` in `tests/ub-quality-java.test.cjs` e `tests/ub-quality-python.test.cjs`. Aiuto di tre righe che dipende dalla funzione `put` di ciascun file; un modulo comune per tre righe legherebbe i test di due linguaggi.
- c84939c223d0, 1f9f77e6dea2: `mkdir` di `tests/ub-quality-select-ts-mutate.test.cjs`, come in `ub-quality-select-ts` e `mutants-deliv`. Crea la cartella temporanea e la registra nell'elenco di pulizia del proprio file.
- 75259c750d49, 73ceebb97fd0, be6c03cea719, d30165239923, 80291aeb9085: `put` dello stesso file, come in `ub-quality-select-ts`, `helpers/lint-fixture`, `lint-compare`, `ub-quality-metrics` e `ub-quality`. Due righe di scrittura; le copie, quasi tutte già presenti, si unificano insieme nel giro finale.

## Problemi vecchi dell'analisi statica
Non introdotti dalla fase e fuori dalle funzioni che riguardano Java; si correggono con /correggi-lint.
- quality-receipt.cjs: f6cfcf644a42d996, eaf6b2c9b4b89c07, 2d4e6c971233a09d, 1f1b46716f076c85.
- ub-quality.cjs: c26cfa9ef9cd26c5, 5af7dec330db4c14, f2e0b874af2219d7.
