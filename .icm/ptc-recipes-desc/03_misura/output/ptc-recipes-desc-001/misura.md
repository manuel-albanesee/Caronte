# Rimisura v3 con le ricette descritte

## Sintesi

- righe pianificate: 24
- righe eseguite: 24
- righe valide: 24
- spesa costUsd: 2.6400 USD
- variante A: accuratezza 91.7%, costo per successo 0.1197 USD, p95 costo 0.1518
- variante C: accuratezza 83.3%, costo per successo 0.1324 USD, p95 costo 0.1622
- risparmio C su costUsd (metrics-v3): -10.6%, IC95 [-41.1%, 4.7%], p95 ratio 1.07
- risparmio C su modelEquivalent (mediane): 2.8%
- decisione C (metrics-v3): correggere e ripetere
- B01: A 3/3, C 3/3, ricette 3, piani liberi 0
- B02: A 3/3, C 3/3, ricette 13, piani liberi 0
- B03: A 3/3, C 3/3, ricette 6, piani liberi 0
- B04: A 2/3, C 1/3, ricette 10, piani liberi 0

Segno: nelle righe summaryLines un risparmio negativo significa che C costa di piu di A. Nello scarto per scenario sotto, invece, il segno meno significa che C costa di meno.

## Confronto prima/dopo

- prima: variante A: accuratezza 83.3%, costo per successo 0.1310 USD, p95 costo 0.1601
- prima: variante C: accuratezza 83.3%, costo per successo 0.1514 USD, p95 costo 0.1686
- prima: risparmio C su costUsd (metrics-v3): -15.5%, IC95 [-28.7%, -1.5%], p95 ratio 1.05
- prima: risparmio C su modelEquivalent (mediane): -39.8%
- prima: decisione C (metrics-v3): mantenere il nativo
- prima: B01: A 3/3, C 3/3, ricette 0, piani liberi 0
- prima: B02: A 3/3, C 3/3, ricette 4, piani liberi 0
- prima: B03: A 3/3, C 3/3, ricette 3, piani liberi 4
- prima: B04: A 1/3, C 1/3, ricette 3, piani liberi 0
- dopo: variante A: accuratezza 91.7%, costo per successo 0.1197 USD, p95 costo 0.1518
- dopo: variante C: accuratezza 83.3%, costo per successo 0.1324 USD, p95 costo 0.1622
- dopo: risparmio C su costUsd (metrics-v3): -10.6%, IC95 [-41.1%, 4.7%], p95 ratio 1.07
- dopo: risparmio C su modelEquivalent (mediane): 2.8%
- dopo: decisione C (metrics-v3): correggere e ripetere
- dopo: B01: A 3/3, C 3/3, ricette 3, piani liberi 0
- dopo: B02: A 3/3, C 3/3, ricette 13, piani liberi 0
- dopo: B03: A 3/3, C 3/3, ricette 6, piani liberi 0
- dopo: B04: A 2/3, C 1/3, ricette 10, piani liberi 0

Unica differenza tra le due misure: la descrizione di `ptc_run` ora elenca le 14 ricette come id(arg,...) e non rimanda piu al contratto.

## Tabella

| Scenario | Variante | Accuratezza | Mediana costUsd | Mediana modelEquivalent | Mediana numTurns | ptc_run totali/ricette/liberi | Errori E_* |
|---|---|---|---|---|---|---|---|
| B01 | A | 3/3 | 0.0871 | 34029 | 4 | 0/0/0 | - |
| B01 | C | 3/3 | 0.0817 | 30490 | 3 | 3/3/0 | - |
| B02 | A | 3/3 | 0.0895 | 31736 | 4 | 0/0/0 | - |
| B02 | C | 3/3 | 0.0967 | 38890 | 7 | 13/13/0 | E_SCHEMA x7 |
| B03 | A | 3/3 | 0.1138 | 40983 | 5 | 0/0/0 | - |
| B03 | C | 3/3 | 0.1055 | 34783 | 5 | 6/6/0 | - |
| B04 | A | 2/3 | 0.1508 | 66537 | 13 | 0/0/0 | - |
| B04 | C | 1/3 | 0.1616 | 70365 | 13 | 10/10/0 | E_SCHEMA x4 |

Scarto su modelEquivalent mediano, C rispetto ad A (meno = C costa di meno): dopo B01 -10%, B02 +23%, B03 -15%, B04 +6%; prima B01 +3%, B02 +42%, B03 +66%, B04 +1%.

## Ricette

- Dopo, per scenario: B01 file_headers x3; B02 grep_count x13; B03 json_extract x6; B04 grep_count x7, multi_grep x2, file_stats x1. Totale 32 chiamate a ricette.
- Prima: grep_rank 7 (B02 4, B04 3), json_extract 2 (B03), json_fields 1 (B03).
- Ricette inesistenti: prima json_fields (1 chiamata, E_SCHEMA); dopo nessuna ricetta inesistente tra quelle chiamate.
- Piani liberi in C: da 4 (B03) a 0.
- Righe C risolte solo con `ptc_run` e ToolSearch: dopo 5 su 12 (B01 2, B02 3); prima 0 su 12.
- E_SCHEMA in B02 (e in B04) per valori non ammessi (unit diverso da lines|occurrences, limit oltre 100): la descrizione elenca i nomi degli argomenti ma non i valori.
- B04: senza JSON per il limite di 12 turni 1 riga A e 2 righe C.

## Verdetto

- Risposta: la descrizione completa sposta il confronto ma non dimostra un risparmio. Su costUsd (metrics-v3) C passa da -15.5% a -10.6%, ma l'IC95 [-41.1%, 4.7%] comprende lo zero: la differenza complessiva non e distinguibile dal rumore.
- modelEquivalent (mediane): da -39.8% a +2.8%, quasi pari, a favore di C.
- Il costo per successo resta piu alto in C (0.1324 contro 0.1197 USD).
- La variante A, invariata, e passata da 83.3% a 91.7% di accuratezza: indica quanto varia un campione di 3 repliche.
- Decisione di metrics-v3: correggere e ripetere (prima: mantenere il nativo). Soglie: THRESHOLDS = {"savings":0.15,"p95Ratio":1.1,"minRuns":10,"minTail":100}.
- Le celle per scenario (3 repliche) restano sotto minRuns=10; le differenze per scenario sono indicative.
- Difetto noto, trovato fuori dal benchmark e non corretto: un glob con graffe (`{a,b}`) fa leggere 0 file alle ricette, con complete:true e nessun errore.

## Limiti

- 3 repliche per cella, quindi campione piccolo.
- Solo stato freddo.
- Un solo modello (claude-sonnet-5-5, claude 2.1.355).
- IC bootstrap largo, che comprende lo zero.
- Le due misure sono state fatte in giorni o sessioni diversi (la rimisura il 2026-12-22): il confronto prima/dopo non e a parita di sessione.
- costUsd e un equivalente a listino (spesa 2.64 USD), non un addebito.
- `meta.runId` del runner fisso a `ptc-bench-v3-live-001` in entrambe le misure.
- Nessuna riga scartata (24 su 24 valide).
