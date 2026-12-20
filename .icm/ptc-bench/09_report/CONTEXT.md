# 09_report: dossier del benchmark PTC

## Obiettivo

Scrivere `docs/Caronte_PTC_Benchmark.md`, il dossier che risponde con i dati delle fasi 02-08 a queste domande:

- quanto costa fisso la presenza del server `ptc`, sul coordinatore e su una delega a ricerca-haiku;
- a partire da quante letture `ptc_run` conviene (punto di pareggio);
- quanto si risparmia end to end su un fan-out ampio;
- perché con 1-4 letture convengono le chiamate dirette, oppure se i dati lo smentiscono;
- se la soglia «>= 5 letture» della regola in `CLAUDE.md` va mantenuta o cambiata.

Un esito negativo (la PTC non fa risparmiare) è un risultato valido e va scritto come tale.

## Fatti

- Ogni numero del dossier deriva dai sette `results.json`. Il blocco tabellare lo genera lo script:

  ```
  node tools/ptc-bench/ptc-bench.cjs report --in .icm/ptc-bench/02_overhead/output/ptc-bench-001/results.json .icm/ptc-bench/03_overhead_delega/output/ptc-bench-001/results.json .icm/ptc-bench/04_k1/output/ptc-bench-001/results.json .icm/ptc-bench/05_k3/output/ptc-bench-001/results.json .icm/ptc-bench/06_k5/output/ptc-bench-001/results.json .icm/ptc-bench/07_k10/output/ptc-bench-001/results.json .icm/ptc-bench/08_k20/output/ptc-bench-001/results.json --out <file temporaneo>
  ```

  Il blocco sta tra `<!-- ptc-bench:start -->` e `<!-- ptc-bench:end -->` (specifica in [01_script/CONTEXT.md](../01_script/CONTEXT.md)). Contiene le tabelle di overhead, la curva k e il pareggio, calcolato come il k più piccolo con mediana ON < OFF e `overlap` false, oppure «non raggiunto nell'intervallo misurato».
- La misura precedente ([misura.md](../../ptc-locale/03_misura/output/ptc-locale-001/misura.md)) contava byte, non token: riduzioni del 26,6%, 68,3% e 75,1% sui compiti di fan-out e -137,5% sul lookup singolo. Il dossier confronta quelle percentuali con i token reali e spiega la differenza, per esempio con gli schemi dei tool, la cache dei prompt e il testo del piano.
- Il dossier [Caronte_PTC_Default.md](../../../docs/Caronte_PTC_Default.md) descrive l'attivazione di default. Non va modificato. Il nuovo dossier lo cita.
- Il costo in abbonamento è nozionale: `total_cost_usd` è l'equivalente a listino, non una spesa addebitata.

## Input

Lo script e il suo test, i due dossier e la misura citati sopra, l'handoff della fase 01, e `results.json` e `table.md` delle fasi 02-08 (elenco esatto in `run.json`).

## Da fare

1. Generare il blocco con il comando qui sopra e incollarlo invariato in `docs/Caronte_PTC_Benchmark.md`.
2. Scrivere il dossier in italiano, con queste sezioni `##`, nell'ordine:
   - `Metodo`: celle, bracci ON/OFF, interleaving ABAB, ripetizioni, modello, metriche (`inputEquivalent` con pesi 1 / 1,25 / 0,1, `costUsd`, turni, durata), criteri di validità e versione di claude e commit dal `results.json`.
   - `Overhead fisso`: dati delle fasi 02 e 03, compreso il `modelUsage` per modello nella delega.
   - `Punto di pareggio`: k di pareggio dal blocco e risposta motivata sulla fascia 1-4 letture.
   - `Fan-out`: k10 e k20, risparmio end to end in token e costo, quale strumento il modello ha davvero usato (conteggio dei `tool_use`).
   - `Limiti`: almeno questi punti:
     - modello fisso sonnet;
     - costo nozionale in abbonamento;
     - configurazione globale dell'utente condivisa dai due bracci;
     - cache dei prompt, nonostante l'interleaving;
     - un solo repository e un solo commit;
     - byte contro token rispetto a misura.md;
     - fixture sintetiche;
     - 3 ripetizioni per cella e conseguente overlap.
   - `Conclusione`: raccomandazione esplicita sulla soglia (mantenere 5 o indicare un altro valore) e sul default ON. Ogni numero citato deve comparire nel blocco generato.
3. Scrivere `tests/ptc-bench-doc.test.cjs` (`node:test`). Il test:
   - rigenera il blocco dai sette `results.json` in una directory temporanea (`fs.mkdtempSync` sotto `os.tmpdir()`, rimossa alla fine) e lo confronta byte per byte con quello del dossier (fine riga normalizzata a `\n`);
   - controlla che le sei sezioni esistano nell'ordine indicato;
   - controlla che ogni numero (regex su cifre con separatori `.`/`,` e `%` opzionale) presente nella sezione `Conclusione` compaia anche nel blocco;
   - controlla che la sezione `Limiti` citi `sonnet`, `nozionale`, `cache`, `byte`.

   Usa percorsi risolti da `__dirname` e non dipende da rete né da `claude`.
4. Scrivere l'handoff `.icm/ptc-bench/09_report/output/ptc-bench-001/handoff.md` con: file creati, comando di generazione del blocco, sintesi dei risultati (pareggio, overhead, risparmio a k20), raccomandazione e Keep a Log.

## Vincoli

- CAPABILITY: write solo su `docs/Caronte_PTC_Benchmark.md`, `tests/ptc-bench-doc.test.cjs` e l'handoff. Non toccare `CLAUDE.md`, la regola PTC, altri dossier o gli output delle fasi 02-08. Un eventuale cambio di soglia è una raccomandazione da applicare in un run successivo.
- Non rilanciare misure con `claude`: se un `results.json` è incoerente, fermarsi con BLOCCATO e indicare la fase da riaprire.
- Tool di qualità: il dossier è documentazione senza logica. Il test è un controllo di coerenza senza codice di produzione da mutare, quindi crapper e mutator non si applicano. Il motivo va registrato nell'handoff.
- Test mirati del worker: solo `node --test --test-concurrency=1 tests/ptc-bench-doc.test.cjs tests/ptc-bench.test.cjs`.

## Output

- `docs/Caronte_PTC_Benchmark.md`
- `tests/ptc-bench-doc.test.cjs`
- `.icm/ptc-bench/09_report/output/ptc-bench-001/handoff.md`

## Verifica

`node --test --test-concurrency=1 tests/ptc-bench-doc.test.cjs tests/ptc-bench.test.cjs` fallisce se il blocco del dossier non coincide con quello rigenerato dai dati, se manca una sezione, se la conclusione cita numeri assenti dal blocco o se lo script è regredito.
