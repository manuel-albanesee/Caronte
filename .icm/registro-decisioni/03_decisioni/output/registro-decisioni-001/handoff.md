# Handoff 03_decisioni

Dryer: 3 coppie toccate, 3 motivate, 109 non toccate, log ddf55ba45c4c

- 9a50c754b886 (`fail`) e 18e6381e73c5 (`main`): stesso schema di uscita di reuse-search.cjs, che il punto 1 della decisione vieta di modificare; dichiarate al punto 3.
- c173260dc081 (`hasAny`, 4 righe): reuse-search.cjs non la esporta; dichiarata al punto 3.

## Esito
- 12 file + README.md in docs/decisioni/ generati da uno script usa e getta in /tmp (cancellato); README identico al primo blocco text del punto 9.
- tests/decision-files.test.cjs: checkAll senza problemi (almeno 12 file), 10 richieste trovate, 4 estranee con uscita 1, primo posto con t.diagnostic (10 su 10).
- Tarature del modulo: nessuna. tools/ptc-local/decision-search.cjs invariato.
- Verifica: `--check` 0 (12 file); `node --test tests/decision-files.test.cjs tests/decision-search.test.cjs`: 62 pass, 0 fail.

## Keep a Log
- Generati i file; primo tentativo dello script fermato dal controllo righe (la tabella della misura ha lo stesso formato): filtro sul nome .md.
- Misura al primo tentativo, nessuna taratura.
