# 99_report: documento del benchmark e test di coerenza

## Obiettivo

Scrivere `docs/Caronte_PTC_Benchmark.md` a partire dalle 9 misure finali: le 8 fasi "b" più 11_k10_free. Scrivere `tests/ptc-bench-doc.test.cjs`, che fallisce se il documento non corrisponde ai dati o se i dati non rispettano il protocollo.

## Fatti

- Il blocco tra `<!-- ptc-bench:start -->` e `<!-- ptc-bench:end -->` lo genera solo lo script, a byte deterministici (protocollo, sezione 8).
- Il testo fuori dal blocco lo scrive il worker. Non contiene numeri copiati a mano: cita il blocco.
- I risultati 02_accettazione e le fasi "a" non entrano nel report. Le fasi "b" contengono già i run delle fasi "a" (`--resume-from`).
- `docs/Caronte_PTC_Default.md` e `.icm/ptc-locale/03_misura/output/ptc-locale-001/misura.md` contengono le stime precedenti. Il documento le confronta con la misura reale, ma non le riscrive.
- Il documento è documentazione, mentre il test è codice. Al test si applica ub-mode: l'orchestratore esegue crapper e mutator sul test, con i test mirati del piano.

## Input

- `../../../tools/ptc-bench/ptc-bench.cjs`, `../../../tests/ptc-bench.test.cjs`
- `../../../docs/Caronte_PTC_Default.md`, `../../ptc-locale/03_misura/output/ptc-locale-001/misura.md`
- `../input/protocollo-misura.md`, `../01_script/output/ptc-bench-002/handoff.md`
- I `output/ptc-bench-002/results.json` di 03b_overhead, 04b_overhead_delega, 05b_k1, 06b_k3, 07b_k5, 08b_k10, 09b_k20, 10b_k50 e 11_k10_free

## Da fare

1. Generare il blocco dalla root con questo comando:
   ```
   node tools/ptc-bench/ptc-bench.cjs report --in .icm/ptc-bench-v2/03b_overhead/output/ptc-bench-002/results.json .icm/ptc-bench-v2/04b_overhead_delega/output/ptc-bench-002/results.json .icm/ptc-bench-v2/05b_k1/output/ptc-bench-002/results.json .icm/ptc-bench-v2/06b_k3/output/ptc-bench-002/results.json .icm/ptc-bench-v2/07b_k5/output/ptc-bench-002/results.json .icm/ptc-bench-v2/08b_k10/output/ptc-bench-002/results.json .icm/ptc-bench-v2/09b_k20/output/ptc-bench-002/results.json .icm/ptc-bench-v2/10b_k50/output/ptc-bench-002/results.json .icm/ptc-bench-v2/11_k10_free/output/ptc-bench-002/results.json --out docs/Caronte_PTC_Benchmark.md
   ```
2. Il blocco generato contiene, per ogni k, la tabella del §8 del protocollo: mediana ON e OFF sui run `validCost`, delta%, `costPerCorrect` ON e OFF, accuratezza ON e OFF come `c/n`, adozione ON, `ptcErrors` medi ON (2 decimali), mediana soloPtc ON con `(n)`, `p` e verdetto (`insufficiente`, `accuratezza-inferiore`, `risparmio`, `nessun-risparmio`). Token interi, `n/d` per null. `insufficiente` e l'adozione sono risultati da commentare, non da nascondere.
3. Scrivere attorno al blocco queste sezioni `##`, in quest'ordine:
   - `Metodo`: bracci, frasi, riscaldamento, segmenti, metrica `modelEquivalent`, `--reps` come sessioni concluse, la regola di validità del costo (`validCost`: ON conforme con >= 1 `ptc_run` anche fallito, strumenti base e ToolSearch ammessi; OFF con 0 `mcp__ptc__*`; risposta corretta), accuratezza, adozione, `costPerCorrect`, ordine dei verdetti e `breakEven`. Riportare l'evidenza che ha motivato la regola (accettazione k5: ToolSearch, errori `E_TOOL`/`E_REF`, ritorno agli strumenti base) e i difetti del run precedente che questo corregge;
   - `Overhead fisso`: include il costo di ToolSearch e dello schema MCP differito;
   - `Punto di pareggio`: perché da 1 a 4 letture convenga (o no) la chiamata iterata, citando le righe k1, k3 e k5 del blocco;
   - `Fan-out`;
   - `Delega`: include il caso `conformanceVerifiable:false`, se presente;
   - `Limiti`: modello unico sonnet, compito sintetico, n=5, analisi soloPtc secondaria; abbonamento Claude: la PTC locale funziona anche con l'abbonamento perché è un server MCP locale e non richiede API a pagamento, e `costUsd con abbonamento = equivalente a listino, non addebito`;
   - `Conclusione`: riporta la stessa riga `breakEven` del blocco; risponde se la PTC fa risparmiare token reali end-to-end in una sessione vera (mediana e `costPerCorrect`), se funziona con l'abbonamento Claude, perché da 1 a 4 letture convenga la chiamata iterata, e se la PTC di default è giustificata, tenendo conto di accuratezza e adozione.
4. Scrivere `tests/ptc-bench-doc.test.cjs` con questi controlli. Il test non avvia claude e non riscrive file del repository.
   - Il documento esiste e ha le 7 sezioni `##` nell'ordine indicato.
   - I marcatori compaiono una sola volta.
   - Per ognuno dei 9 results.json:
     - `schema` è 2;
     - `claudeSource` è `"path"`;
     - `model` è `"sonnet"`;
     - ogni braccio ha `summary.<arm>.nAttempts` >= 5 (per 11 il solo `on-free` >= 5);
     - ogni run con `validCost:true` rispetta la regola: non di riscaldamento, `answerOk:true`, nelle celle k ON `ptcCalls >= 1` e OFF con 0 tool_use `mcp__ptc__*`;
     - per le celle con verdetto, `verdict` è uno tra `insufficiente`, `accuratezza-inferiore`, `risparmio`, `nessun-risparmio`.
   - Il blocco nel documento è identico byte per byte a `buildReport` esportato dallo script, chiamato in memoria sui 9 file.
   - La sezione `Conclusione` contiene la riga `breakEven: ...` calcolata da `buildReport`.
   - La sezione `Limiti` contiene la nota `costUsd con abbonamento = equivalente a listino, non addebito`.
   - Le fixture eventuali stanno in directory temporanee (`cpSync` con `dereference: true`), così il test regge una root con symlink.
5. Non modificare `tools/ptc-bench/ptc-bench.cjs` né i results.json. Se il blocco generato è errato o incoerente, segnalare BLOCCATO e tornare a 01.
6. Scrivere l'handoff in stile Keep a Log: azioni, motivi, comandi eseguiti e il loro esito.

## Output

- `../../../docs/Caronte_PTC_Benchmark.md`
- `../../../tests/ptc-bench-doc.test.cjs`
- `output/ptc-bench-002/handoff.md`

## Verifica

Dalla root, comando con uscita 0 (timeout 300000 ms):

```
node --test --test-concurrency=1 tests/ptc-bench-doc.test.cjs tests/ptc-bench.test.cjs
```

Dopo il check l'orchestratore esegue crapper e mutator su `tests/ptc-bench-doc.test.cjs`, come prevede ub-mode.
