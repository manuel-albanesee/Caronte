# Fase 03_misura: analisi e documentazione della misura reale

Run: `.icm/ptc-bench-v3-live/run.json` (runId `ptc-bench-v3-live-001`).
Profilo: implementazione-sonnet, classe `sviluppo`. La fase produce documentazione senza logica, quindi crapper e mutator non si applicano: non cambia codice.

## Obiettivo

Trasformare `results.json` in `misura.md` e in una sottosezione del documento di benchmark, con numeri calcolati e non trascritti a mano, e rispondere alla domanda dell'utente: quanto fanno risparmiare davvero le ricette v3 rispetto agli strumenti nativi.

## Input (sola lettura)

- `.icm/ptc-bench-v3-live/02_esecuzione/output/ptc-bench-v3-live-001/results.json`
- `.icm/ptc-bench-v3-live/02_esecuzione/output/ptc-bench-v3-live-001/handoff.md`
- `tools/ptc-bench/live-v3.cjs`: da qui vengono `summaryLines` e `checkResults`.
- `tools/ptc-bench/metrics-v3.cjs`: da qui vengono `report`, `decisionTable`, `THRESHOLDS` e `DECISIONS`.
- `tests/ptc-bench-doc.test.cjs`: i vincoli sul documento.

## File modificabili (CAPABILITY: write)

- `.icm/ptc-bench-v3-live/03_misura/output/ptc-bench-v3-live-001/misura.md`
- `docs/Caronte_PTC_Benchmark.md`, solo per aggiungere una sottosezione e aggiornare le frasi del Protocollo v3 che dicono «non eseguiti» o «non implementato».
- `.icm/ptc-bench-v3-live/03_misura/output/ptc-bench-v3-live-001/handoff.md`

## Formato obbligatorio di `misura.md`

1. `# Misura v3 delle ricette (reale)`
2. `## Sintesi`: tutte le righe restituite da `summaryLines(results)`, copiate identiche, una per riga. Si generano con:

   ```
   node -e "const L=require('./tools/ptc-bench/live-v3.cjs');console.log(L.summaryLines(JSON.parse(require('fs').readFileSync('.icm/ptc-bench-v3-live/02_esecuzione/output/ptc-bench-v3-live-001/results.json','utf8'))).join('\n'))"
   ```

3. `## Tabella`: una riga per ciascuna coppia scenario × variante (B01-B04 × A/C), con queste colonne:
   - accuratezza;
   - mediana `costUsd`;
   - mediana `modelEquivalent`;
   - mediana `numTurns`;
   - chiamate `ptc_run`, divise tra ricette e piani liberi;
   - errori `E_*`.
4. `## Ricette`: quali ricette sono state usate, quante volte e in quali scenari, e la quota di righe C risolte solo con ricette.
5. `## Verdetto`:
   - la risposta diretta, cioè risparmio sì, no oppure non determinabile, con le due misure (costUsd secondo metrics-v3 e modelEquivalent);
   - la decisione di metrics-v3 e la soglia applicata (`THRESHOLDS`);
   - la nota che le celle per scenario (3 repliche) restano sotto `minRuns=10`, per cui solo l'aggregato per variante (fino a 12 righe) supera la soglia dati.
6. `## Limiti`:
   - 3 repliche;
   - solo stato freddo;
   - un solo modello;
   - IC bootstrap largo con pochi blocchi;
   - `costUsd` con abbonamento è un equivalente a listino, non un addebito;
   - l'eventuale arresto per budget;
   - le righe scartate.

## Documento `docs/Caronte_PTC_Benchmark.md`

- Aggiungere `### Misura v3 delle ricette (reale)` dentro `## Limiti`, dopo `### Protocollo v3 (offline)`. Il test richiede esattamente 7 sezioni `##` fuori dal blocco marcatore, quindi non si aggiungono `##`.
- La sottosezione contiene le righe `- decisione C (metrics-v3): ...` e `- risparmio C su ...` identiche a quelle di `summaryLines`, più un rimando a `misura.md`.
- Nel Protocollo v3 si aggiornano solo le frasi superate: il runner reale ora esiste ed è in `live-v3.cjs`; Pilota e Conferma restano non eseguiti, mentre la misura A/C ridotta è stata eseguita.
- Non si toccano il blocco marcatore `ptc-bench` né la frase su `costUsd` con abbonamento.

## Comandi dalla root

Verify della fase: il `node -e` del manifest. Controlla che in `misura.md` ci siano le righe di `summaryLines`, le sezioni e B01-B04, che nel documento ci siano la sottosezione e la riga della decisione, e che `node --test tests/ptc-bench-doc.test.cjs` sia verde.

## Divisione del lavoro

- Worker: calcola, scrive `misura.md`, la sottosezione del documento e l'handoff, ed esegue `node --test tests/ptc-bench-doc.test.cjs`.
- Orchestratore: esegue gate e check e legge il diff del documento.

## Handoff (`output/ptc-bench-v3-live-001/handoff.md`)

L'handoff riporta:

- il log Keep a Log;
- i comandi usati per calcolare i numeri;
- l'esito del test del documento;
- le differenze tra la misura e le conclusioni v2 già presenti nel documento.

## Criterio di arresto

La fase è chiusa quando il verify è verde e l'handoff è scritto. Se `results.json` non supera `check-results`, il worker si ferma con `BLOCCATO`.
