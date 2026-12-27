# Handoff fase 03_ub_quality: scelta dei test, copertura per runner, tipi

## Criteri di accettazione

- `node --test tests/ub-quality-select-ts.test.cjs tests/ub-quality.test.cjs`: verde.
- `node formal/gate.cjs --suite formal/suites/ts-quality.json`: exit 0, T02 verificata (T01 aspetta la fase 04).
- Ricevute con `node --test` e soli file JavaScript: comandi e chiavi identici a prima (test esistenti verdi senza modifiche, salvo `resolveRequire` sostituita da `resolveAll`).

## Azioni e motivi

- Aggiunto: scelta dei test che segue `.ts .tsx .mts .cts .jsx`, gli import `.js` verso `.ts`, tutti i candidati e i file `index`. Motivo: difetto D5.
- Aggiunto: un import non provato tiene il test (alias, pacchetti collegati o mancanti, mock, `import.meta.glob`, config che rimappa). Motivo: escludere a torto falsa il punteggio del mutator.
- Aggiunto: copertura, prerequisiti e comando del mutator dal registro dei runner; righe `SF:` normalizzate.
- Aggiunto: controllo dei tipi con il tsc del progetto prima della copertura; bloccano solo gli errori nei file del piano.
- Cambiato: `rules.cjs` (fase 01) con `import.meta.glob`, `setupFiles`, `globalSetup`, `projects` (punto C10 della decisione).
- Rimosso: `resolveRequire`, `testFilesOf` e la copia locale di `coverageArgs`, sostituite dal registro.

## Difetti trovati

- D5: test `.ts` escluso a torto. Trovato leggendo il codice, riprodotto dal mutante Z3 no_ts_ext.
- D6: `require('./' + nome)` e `require('./a', x)` non erano né seguiti né opachi, quindi il test veniva escluso. Trovato leggendo il codice durante questa fase; valeva anche per JavaScript. Z3 non lo vede: il modello parte da import già classificati.
- Un solo confronto dei percorsi (`relToRoot`) al posto di due: il doppione distingueva le maiuscole su Windows. Trovato dal test `lcov:`.
- C05b (960 progetti minimi circa) coincide con il modello Z3. Le prime differenze venivano dal test: usava file .json, .css e .node come sorgente.

## Duplicazioni motivate

- 1a99d9662c0c: lettore di espressioni SMT in due file di test. Resta doppio: ogni test si legge da solo e un aiuto comune cambierebbe la ricevuta della fase 01.
- 8b34cac35a3a, 0d3804914cd8, db33627e0b3a: aiuti di poche righe per cartelle temporanee e file di prova, uguali per scelta in tutti i test del progetto.
- Corretto: `tsAbs` in `tests/ub-quality-select-ts.test.cjs`. Motivo: tsc scrive sempre `/`, il test usava percorsi misti e falliva solo su Windows.

Dryer: 4 coppie toccate, 4 motivate, 115 non toccate, log e2e6d18c5201
