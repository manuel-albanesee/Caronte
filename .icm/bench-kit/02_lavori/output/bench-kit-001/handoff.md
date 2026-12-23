# Handoff fase 02_lavori (bench-kit-001)

REVIEW_ID: 343199da-1709-4aca-89e9-1db19582fc70

## Esito

Consegnati gli otto lavori T1..T8 (fixture compresse in `tools/caronte-bench/tasks/T<n>.json`), il modulo `tools/caronte-bench/tasks.cjs` e il test `tests/caronte-bench-tasks.test.cjs`.
- `node --test tests/caronte-bench-tasks.test.cjs`: 25 test verdi in circa 1 secondo; i mkdtemp sono registrati e rimossi in un solo `after()`.
- `gen.cjs` (nello scratchpad, fuori dal repository): per tutti e 8 i lavori startLoads, startRed, regressionsGreenOnStart e referenceGreen sono true, con 6-8 mutanti tutti rossi.
- Verifica del coordinatore riportata nel mandato: CRAP massimo 3 e 16 mutanti di tasks.cjs uccisi su 16.
- Node 24 e Windows non sono verificati qui: si verificano solo in CI.

## Criteri C1-C7 e prova

I criteri sono quelli del piano di consegna.
- C1 (TASKS contiene T1..T8 nell'ordine del protocollo, con size, bProcedure e goal identici a protocol.json): test di confronto con protocol.json (salta se il file manca) e test sui campi pubblici.
- C2 (freezeDigest: 64 caratteri esadecimali, stabili tra due chiamate, indipendenti dai fine riga): test freezeDigest (stabilità, CRLF, ordine delle chiavi, sensibilità a 12 modifiche su T8).
- C3 (oracleFiles(id) con almeno 3 righe di assert da 20 o più caratteri, nessuna in chiaro sotto tools/caronte-bench o tests/caronte-bench*): test "le righe di verifica dell'oracolo non compaiono altrove", ora allineato al verify di fase: sono righe dell'oracolo (dopo il trim) con almeno 20 caratteri e la parola assert ovunque, quindi anche gli import. Il confronto copre l'intero workspace scritto da writeWorkspace, start e regressioni in chiaro, i JSON grezzi, tasks.cjs e il file di test. Le righe stanno solo nelle fixture compresse.
- C4 (writeWorkspace scrive un workspace non vuoto, senza nomi oracle, reference o mutant e senza config di agenti): test "lo spazio di lavoro reale non contiene oracolo, riferimento o indizi" su T1..T8.
- C5 (verifyTask: startLoads, startRed, regressionsGreenOnStart, referenceGreen true e 5-8 mutanti tutti red, per T1..T8): gen.cjs OK su T1..T8 (tabella sotto) e test dello schema con 5-8 mutanti.
- C6 (test mirato di pochi secondi, root su symlink, niente rete, verifyTask reale su T6): circa 1 secondo, fixture in mkdtemp rimosse a fine processo, nessun accesso di rete, test con verifyTask reale su T6. Non verificato: la parte Windows/Node 24 (solo CI).
- C7 (diff solo sugli 11 file del piano, nessun .ts e nessun sorgente in chiaro nel repository): il repository contiene solo tasks.cjs, T1..T8.json, il test e questo handoff; sorgenti e generatore restano in /tmp/claude-0/s/408075733845/scratchpad/bk02.

## Scelte e motivi (log)

- Radice con "type":"module": i file del kit sono .cjs; le fixture sono base64(gzip 9) con schema fisso. Il mutante è una patch della soluzione di controllo (find presente esattamente una volta, errore `patch non applicabile: N occorrenze`).
- Lo spazio di lavoro è start + regressioni + package.json; l'oracolo vive solo nelle cartelle di verifyTask.
- Il caricamento usa `--input-type=module` con import dinamico dei soli .ts; TypeScript con sintassi cancellabile (Node 22 strip).
- Test a prova di symlink (mutator con preserve-symlinks): fixture in mkdtemp, rimosse a fine processo.
- Correzioni agli oracoli su revisione del coordinatore:
  - T2: rimosso il test sul TypeError senza riferimento ("+1 mesi" senza riferimento).
  - T3: inclusione, non uguaglianza (valori attesi con molteplicità contenuti tra foglie e chiavi, campi extra ammessi); rimosso il caso "--json prima del comando", restano "tra comando e argomento" e "in fondo".
  - T5: "un solo avviso" accetta sia per caricamento sia per processo; rimosso "ogni caricamento emette il proprio avviso"; esattamente 1 solo nel primo caricamento con la vecchia chiave; con entrambe le chiavi valore 400 e al più 1 avviso; il client verifica che 321 sia tra Object.values(options), senza nome specifico.
  - T8: nomi, firma e direzione dei tassi sono già nello stato iniziale (computeInvoice(lines,currency,rates), line.currency, JSDoc rates[c] = unità di c per 1 EUR); l'oracolo imposta currency 'EUR' esplicitamente.
  - Dopo le correzioni i mutanti restano 5-8 per lavoro e tutti rossi.
- T8 referenceGreen falso al primo giro: la soluzione usava come valuta predefinita quella della fattura; corretta con `line.currency ?? 'EUR'` (coerente con lo stato iniziale); un'attesa errata nel test sulle valute per riga (4 EUR = 2 USD) corretta; mutante valuta-riga-ignorata adeguato.
- T3 spazio-extra sopravviveva: aggiunta asserzione esatta sul testo dell'elenco.
- Correzione dopo il check di fase fallito ("T1: riga di oracolo nel workspace"): l'import `import assert from 'node:assert/strict';` era identico nelle regressioni. Prima il test è stato allineato al verify e visto fallire su T1; poi in T1..T8 l'import dell'oracolo è diventato `import { strict as assert } from 'node:assert';`; gen.cjs OK su 8 lavori, test 25 verdi, nessuna cartella bk-test-* residua. tasks.cjs non toccato.
- Collisione di una riga di verifica del T5 con le regressioni: riga dell'oracolo riformulata.

## Letture dei goal ambigui

- T1: la regola di volume si applica dopo quella del socio; l'oracolo combina il volume solo con sconti percentuali per riga, con centesimi esatti.
- T3: inclusione su chiavi e foglie.
- T4: difetto riprodotto con concorrenza almeno 2 (il shift pigro duplica pending[0]) e con il lavoro che termina e accoda dentro .finally a concorrenza 3.
- T5: "un solo avviso" = esattamente 1 nel primo caricamento con la vecchia chiave; al più 1 con entrambe le chiavi; nessun requisito multi-caricamento.
- T8: valuta predefinita della riga EUR, direzione dei tassi dal JSDoc iniziale, arrotondamento half-even per riga in unità minime (EUR/USD/GBP 2 decimali, JPY 0).

## Tabella T1..T8

Asserzioni = occorrenze di `assert.` nell'oracolo; test = casi dell'oracolo.

| Lavoro | Asserzioni | Test | Mutanti | verifyTask |
|---|---|---|---|---|
| T1 | 10 | 7 | 6 | OK, tutti rossi |
| T2 | 11 | 7 | 7 | OK, tutti rossi |
| T3 | 4 | 6 | 6 | OK, tutti rossi |
| T4 | 15 | 6 | 7 | OK, tutti rossi |
| T5 | 13 | 8 | 8 | OK, tutti rossi |
| T6 | 6 | 6 | 6 | OK, tutti rossi |
| T7 | 14 | 7 | 7 | OK, tutti rossi |
| T8 | 17 | 7 | 7 | OK, tutti rossi |

In tutti i lavori startLoads, startRed, regressionsGreenOnStart e referenceGreen sono true.

## Punti aperti

- T4 dipende dall'ordine delle microtask: da confermare su Node 22 e 24 in CI.
- Windows e Node 24 non verificati localmente (CI).
- I sorgenti in chiaro e gen.cjs restano nello scratchpad (`/tmp/claude-0/s/408075733845/scratchpad/bk02`), non nel repository: le fixture JSON sono l'unica fonte versionata.
