# Misura v3 delle ricette (reale)

## Sintesi

- righe pianificate: 24
- righe eseguite: 24
- righe valide: 24
- spesa costUsd: 2.8241 USD
- variante A: accuratezza 83.3%, costo per successo 0.1310 USD, p95 costo 0.1601
- variante C: accuratezza 83.3%, costo per successo 0.1514 USD, p95 costo 0.1686
- risparmio C su costUsd (metrics-v3): -15.5%, IC95 [-28.7%, -1.5%], p95 ratio 1.05
- risparmio C su modelEquivalent (mediane): -39.8%
- decisione C (metrics-v3): mantenere il nativo
- B01: A 3/3, C 3/3, ricette 0, piani liberi 0
- B02: A 3/3, C 3/3, ricette 4, piani liberi 0
- B03: A 3/3, C 3/3, ricette 3, piani liberi 4
- B04: A 1/3, C 1/3, ricette 3, piani liberi 0

Segno: un risparmio negativo significa che C costa di piu di A.

## Tabella

| Scenario | Variante | Accuratezza | Mediana costUsd | Mediana modelEquivalent | Mediana numTurns | ptc_run totali/ricette/liberi | Errori E_* |
|---|---|---|---|---|---|---|---|
| B01 | A | 3/3 | 0.0864 | 33913 | 4 | 0/0/0 | - |
| B01 | C | 3/3 | 0.0905 | 35012 | 5 | 0/0/0 | - |
| B02 | A | 3/3 | 0.0828 | 30358 | 3 | 0/0/0 | - |
| B02 | C | 3/3 | 0.1039 | 43194 | 7 | 4/4/0 | E_SCHEMA x1 |
| B03 | A | 3/3 | 0.1130 | 40847 | 5 | 0/0/0 | - |
| B03 | C | 3/3 | 0.1637 | 68008 | 10 | 7/3/4 | E_SCHEMA x3, E_TOOL x1 |
| B04 | A | 1/3 | 0.1541 | 71253 | 13 | 0/0/0 | - |
| B04 | C | 1/3 | 0.1630 | 71739 | 13 | 3/3/0 | - |

Scarto su modelEquivalent mediano, C rispetto ad A: B01 +3%, B02 +42%, B03 +66%, B04 +1%.

## Ricette

- grep_rank: 7 chiamate (B02 4, B04 3).
- json_extract: 2 chiamate (B03).
- json_fields: 1 chiamata (B03); la ricetta non esiste e ha dato E_SCHEMA.
- Le altre ricette non sono mai state usate.
- Righe C risolte solo con ricette (solo `ptc_run`): 0 su 12. Tutte hanno usato anche Bash, Grep, Glob o Read. In B01 `ptc_run` non e mai stato chiamato.
- ToolSearch compare in 11 righe C su 12, perche `ptc_run` e uno strumento differito.

Cause osservate nei transcript (osservazioni, non effetto misurato): la descrizione di `ptc_run` cita come ricetta solo grep_rank, quindi il modello non conosce i nomi delle altre; ha inventato json_fields e poi ha letto i sorgenti per cercarli. Il contratto `docs/Caronte_PTC_Locale_Contratto.md` citato nella descrizione non esiste nel progetto installato.

## Verdetto

- Risposta: nessun risparmio. In questa misura le ricette v3 non fanno risparmiare rispetto agli strumenti nativi: C costa di piu di A su entrambe le misure.
- costUsd (metrics-v3): -15.5%, IC95 [-28.7%, -1.5%], p95 ratio 1.05.
- modelEquivalent (mediane): -39.8%.
- Decisione di metrics-v3: mantenere il nativo. Soglie applicate: THRESHOLDS = {"savings":0.15,"p95Ratio":1.1,"minRuns":10,"minTail":100}. Il p95 ratio 1.05 rientra nel limite 1.1, ma il risparmio e negativo e non raggiunge il 15%.
- B04: i fallimenti sono uguali nelle due varianti (tre righe senza JSON per il limite di 12 turni, una C con JSON errato), quindi non spostano il confronto.
- Le celle per scenario (3 repliche) restano sotto minRuns=10; solo l'aggregato per variante (fino a 12 righe) supera la soglia dati. Le differenze per scenario sono quindi indicative.
- Il benchmark non mostra che le ricette non possano far risparmiare con una descrizione migliore: misura solo la configurazione attuale.

## Limiti

- 3 repliche per cella, quindi campione piccolo.
- Solo stato freddo.
- Un solo modello (claude-sonnet-5-5, claude 2.1.355), misura del 2026-12-22.
- IC bootstrap largo con pochi blocchi.
- costUsd con abbonamento e un equivalente a listino, non un addebito.
- Nessun arresto per budget; nessuna riga scartata (24 su 24 valide).
- La variante nativa include Bash per i comandi di sola lettura che passano senza permesso.
- Prompt scritti per questo benchmark.
