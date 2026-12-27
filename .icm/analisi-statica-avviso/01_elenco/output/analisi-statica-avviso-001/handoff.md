# Handoff 01_elenco

Dryer: 1 coppie toccate, 1 motivate, 136 non toccate, log 4aec6cd32590

## Log (Keep a Log)
### Added
- `tools/static-analysis/lint-backlog.cjs`: `groups`, `noticeText`, `runNotice`, `testsFor`, `prune`, `runGroups` e helper (`readJson`, `toPosix`, `summaryLine`, `toolId`, `expectedHeader`). Non richiede lint.cjs: `prune` riceve `opts.analyze` (evita il require circolare).
- `tests/lint-backlog.test.cjs`: tabelle per gruppi e avviso, prune con analisi finta, runNotice con home temporanee, CLI via spawn (uso errato di `--max`, uscita 3 di prune senza ESLint).
- `tests/lint.test.cjs`: test `cli prune` (uscita 3, rimozione, uso errato).
### Changed
- `lint.cjs`: comandi `prune`, `groups`, `notice` e USAGE; `toolMissing` condiviso da `runCompare` e `runPrune`; `readJson`, `toPosix`, il riepilogo (`summaryLine`) e l'intestazione `expected` vengono dal nuovo modulo (niente duplicati). Il finale di `summary` resta quello di prima.
- `tests/lint.test.cjs`: tre attese dell'USAGE aggiornate al testo nuovo (stesso numero di assert).
### Decisioni
- Con elenco obsoleto l'avviso compare a ogni sessione (il contratto non lo lega a `seen`); con zero voci attive il testo è vuoto anche se obsoleto.
- La memoria dell'avviso si aggiorna sempre, anche quando il testo è vuoto (il conteggio sceso diventa il nuovo riferimento).
- `groups` CLI stampa una riga per gruppo più i test pertinenti (`testsFor`).

## Duplicazioni motivate

- 6a997b4b4ffc: scrittura atomica di poche righe, uguale in quality-receipt.cjs. Gli strumenti di `tools/static-analysis` non dipendono dal routing, quindi non la richiamano da lì.

## Mutanti equivalenti

- 86b8c513dd76, 495211bcc3a4 (`byCountThenPath`): i percorsi sono sempre diversi e il sort è stabile.
- fa0a6b7d3607 (`readMemory`): `remember` riscrive sempre la versione.
