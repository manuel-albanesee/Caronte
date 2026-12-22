# Fase 03_misura: confronto prima/dopo della descrizione delle ricette

Run: `.icm/ptc-recipes-desc/run.json` (runId `ptc-recipes-desc-001`).
Profilo: implementazione-sonnet, classe `sviluppo`. La fase produce documentazione senza logica, quindi crapper e mutator non si applicano: non cambia codice.

## Obiettivo

Dire se la descrizione completa delle ricette cambia il risparmio di C rispetto ad A, con numeri calcolati da `summaryLines` e non trascritti a mano. Il confronto è tra «prima», cioè `ptc-bench-v3-live-001`, e «dopo», cioè questa rimisura.

## Input (sola lettura)

- dopo: `.icm/ptc-recipes-desc/02_esecuzione/output/ptc-recipes-desc-001/results.json` e il relativo `handoff.md`;
- prima: `.icm/ptc-bench-v3-live/02_esecuzione/output/ptc-bench-v3-live-001/results.json` e `.icm/ptc-bench-v3-live/03_misura/output/ptc-bench-v3-live-001/misura.md`, che serve da modello di formato;
- `tools/ptc-bench/live-v3.cjs` (`summaryLines`) e `tools/ptc-bench/metrics-v3.cjs` (`report`, `decisionTable`, `THRESHOLDS`);
- `tests/ptc-bench-doc.test.cjs`

## File modificabili (CAPABILITY: write)

- `.icm/ptc-recipes-desc/03_misura/output/ptc-recipes-desc-001/misura.md`
- `docs/Caronte_PTC_Benchmark.md`, solo per aggiungere la sottosezione indicata sotto.
- `.icm/ptc-recipes-desc/03_misura/output/ptc-recipes-desc-001/handoff.md`

## Formato obbligatorio di `misura.md`

1. `# Rimisura v3 con le ricette descritte`
2. `## Sintesi`: tutte le righe di `summaryLines` del «dopo», identiche, una per riga.
3. `## Confronto prima/dopo`, con due gruppi di righe:
   - per ogni riga di `summaryLines(prima)` che comincia con `- variante`, `- risparmio`, `- decisione` o `- B0`, la riga `- prima: ` seguita dalla riga senza il `- ` iniziale;
   - le stesse righe di `summaryLines(dopo)` con il prefisso `- dopo: `.

   Esempio: `- prima: decisione C (metrics-v3): mantenere il nativo`. Le righe si generano, non si scrivono a mano:

   ```
   node -e "const L=require('./tools/ptc-bench/live-v3.cjs'),fs=require('fs');const s=(p)=>L.summaryLines(JSON.parse(fs.readFileSync(p,'utf8')));const k=/^- (variante|risparmio|decisione|B0)/;const out=[];for(const [t,p] of [['prima','.icm/ptc-bench-v3-live/02_esecuzione/output/ptc-bench-v3-live-001/results.json'],['dopo','.icm/ptc-recipes-desc/02_esecuzione/output/ptc-recipes-desc-001/results.json']])for(const l of s(p))if(k.test(l))out.push('- '+t+': '+l.slice(2));console.log(out.join('\n'))"
   ```

4. `## Tabella`: B01-B04 × A/C del «dopo», con le stesse colonne della misura precedente:
   - accuratezza;
   - mediana `costUsd`;
   - mediana `modelEquivalent`;
   - mediana `numTurns`;
   - chiamate `ptc_run`, divise tra ricette e piani liberi;
   - errori `E_*`.
5. `## Ricette`: ricette usate, quante volte e in quali scenari; ricette inesistenti chiamate, come `json_fields`, prima e dopo; quota di righe C risolte solo con ricette, prima e dopo.
6. `## Verdetto`:
   - se la correzione cambia il risparmio, con costUsd (metrics-v3) e modelEquivalent;
   - la decisione di metrics-v3;
   - la nota che le celle per scenario (3 repliche) restano sotto `minRuns=10`.
7. `## Limiti`:
   - 3 repliche;
   - stato freddo;
   - un solo modello;
   - IC largo;
   - due misure in giorni o sessioni diversi;
   - `costUsd` equivalente a listino;
   - `meta.runId` del runner fisso a `ptc-bench-v3-live-001`;
   - le righe scartate.

## Documento `docs/Caronte_PTC_Benchmark.md`

- Aggiungere `### Rimisura con le ricette descritte` dentro `## Limiti`, dopo `### Misura v3 delle ricette (reale)`, che resta invariata.
- Non si aggiungono sezioni `##`: il test del documento ne richiede esattamente 7.
- La sottosezione contiene:
  - le righe `- risparmio C su ...` e `- decisione C (metrics-v3): ...` del «dopo», identiche a `summaryLines`;
  - una frase di confronto con il «prima»;
  - il rimando a `misura.md`.
- Non si toccano il blocco marcatore `ptc-bench` né le altre sezioni.

## Comandi dalla root

- Il worker esegue soltanto i due `node -e` di generazione e `node --test tests/ptc-bench-doc.test.cjs`.
- Il verify è il `node -e` del manifest. Controlla:
  - le righe di Sintesi e di Confronto in `misura.md`, le sezioni e B01-B04;
  - nel documento, le due sottosezioni e le righe del «dopo» nella nuova sottosezione;
  - il test del documento.

## Handoff (`output/ptc-recipes-desc-001/handoff.md`)

L'handoff contiene:

- il log Keep a Log;
- i comandi usati;
- l'esito del test del documento;
- la conclusione prima/dopo in due frasi.

## Criterio di arresto

La fase è chiusa quando il verify è verde e l'handoff è scritto. Se i `results.json` del «dopo» non superano `check-results`, il worker si ferma con `BLOCCATO`.
