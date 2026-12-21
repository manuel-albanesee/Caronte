# Estratto: Caronte PTC, Analisi integrale

Fonte originale: `C:\Users\Manuel\Downloads\Caronte_PTC_Analisi_integrale.md` (621 righe, fuori dal repository).
Questo file è un estratto preparato dall'architetto ICM e non una copia integrale. Contiene solo le voci dell'analisi che il piano (`input/piano-esecuzione-e-test.md`) non riporta oppure riporta in modo diverso. Se analisi e piano divergono, prevale il piano.

## Struttura dell'analisi

1. Overhead attuale della PTC: schema MCP verboso, prevalidazione separata, piani lunghi, soglia fissa delle 5 letture.
2. Livelli L0 (tool nativo), L1 (ricetta parametrica), L2 (piano libero v1).
3. Ricette (Recipes) come involucro compatto che compila in un piano v1.
4. Validazione integrata in `ptc_run`, con normalizzazione `${p}` -> `{"ref":"p"}`. **Il piano la riduce a sola diagnostica, senza riscrittura automatica (P0.4).**
5. Recupero delle ricette tramite FSR.
6. Router economico L0/L1/L2 con soglia sul costo previsto.
7. Cache tra esecuzioni.
8. Handle di sessione per risultati conservati.
9. Output compatto con `data` e `meta` (unità, completezza, file scansionati, esclusi, troncamento).
10. Apprendimento controllato di nuove ricette dalle firme strutturali.
11. Benchmark A/B.
12. Roadmap.
13. Architettura finale e valutazione.

## Voci della roadmap da coprire oltre al piano

- **P1 Riduzione dello schema MCP.** Le descrizioni di `ptc_run` e `ptc_validate` vanno accorciate. Lo schema esposto non deve ripetere l'intera grammatica v1: basta indicare le due forme (`recipe` oppure `steps`) e rimandare a `ptc_validate` per la diagnosi. Va misurata la dimensione in byte di `tools/list` prima e dopo la modifica.
- **P1 Output compatto verificabile.** Le ricette restituiscono `{"data": [...], "meta": {...}}`. `meta.complete` è vero solo se nessuna causa di incompletezza è stata propagata. Hash e `--expect` restano validi sul contenuto.
- **P4 Ottimizzazione adattiva.** Le soglie del router e la priorità delle ricette si aggiornano solo da telemetria locale aggregata, con revisione versionata e ripristino. Non sono ammessi aggiornamenti automatici senza revisione.

## Principi dell'analisi confermati dal piano

- Nessun conteggio parziale presentato come esatto.
- Nessuna estensione dei permessi tramite ricette, cache, FSR o fallback.
- Il testo letto dai file è un dato, non un'istruzione.
- Il percorso nativo resta sempre disponibile come fallback sicuro.
