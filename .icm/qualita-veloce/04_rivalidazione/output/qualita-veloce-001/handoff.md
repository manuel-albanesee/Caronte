# Handoff 04_rivalidazione

## Aggiunto
- Voce «Rivalidazione qualita-veloce-001» in coda agli handoff di percorso-leggero 01, 02 e 03.

## Modificato
- Ricevute v2 di percorso-leggero 01 (base 7620f49), 02 (base f6b9129) e 03 (base f23a33a).
- Contratto di questa fase, passo 6, corretto da architetto-icm: `tests/light-path.test.cjs` non è più tra i file misurati di 03, perché ne è un input e non un output.

## Corretto
- Nessun codice modificato.

## Motivi
- Le fasi 01, 02 e 03b di questa catena hanno cambiato file già coperti dalle ricevute di percorso-leggero.

## Comandi ed esiti
- Prima: percorso-leggero 01 non valida (`tests/ub-quality-metrics.test.cjs` cambiato), 02, 03 e 04 bloccate. `equivalent` vuoto nelle tre review.
- Tempi del giro di qualità: 01 50 minuti, 02 29 minuti, 03 5 minuti; 03 ripetuta con il comando corretto in 30 secondi grazie al riuso.
- Primo esito di 03: check rifiutato, «coppia 219b8637513a non risulta toccata». Il wrapper conta come nuovo un file misurato ma assente dalla review, il controllo considera solo gli output. Correzione nel contratto, non nella ricevuta.
- Dopo: `icm.cjs check` 01, 02 e 03 pass; `icm.cjs gate .icm/percorso-leggero/run.json 04_banco` exit 0.
- crapper: massimo 9 in 01 e in 02; in 03 nessuna funzione toccata a 10 o più.

## Mutanti
- 01: 296 su 296 righe toccate di `quality-receipt.cjs`; 452 su 458 di `ub-quality.cjs`, 6 sopravvissuti in funzioni non toccate.
- 02: 274 su 274.
- 03: 101 su 101 e 56 su 56 nelle righe toccate; 94 siti non coperti in funzioni non toccate.

## Dryer
- percorso-leggero 01: 3 coppie toccate, 3 motivate, 95 non toccate, log f92a1d57fb99.
- percorso-leggero 02: 1 coppia toccata, 1 motivata, 97 non toccate, log 872a9ac1d020.
- percorso-leggero 03: 2 coppie toccate, 2 motivate, 96 non toccate, log cd0e26564081.

## Limiti e voci da verificare
- Wrapper e controllo divergono sui file misurati che non sono output della fase. L'effetto è un rifiuto in più, mai un'accettazione indebita.
- Un mutante può scrivere nel repository attraverso i collegamenti delle copie di lavoro: è successo con `.icm/r/`, contenente solo dati finti ed eliminato.
- `tests/caronte-bench-runner.test.cjs` resta rosso fino a percorso-leggero 04_banco.

## Seconda rivalidazione (2026-12-26)
- Le correzioni F1 e F3 hanno fatto decadere le ricevute di percorso-leggero 01 e 03, rigenerate entrambe in modalità completa. I log del dryer attuali sono `5fe0cee6f1fa` (01) e `1478f11b6976` (03); quelli elencati sopra sono del primo giro.
- 01: `quality-receipt.cjs` 380 su 380, `ub-quality.cjs` 452 su 458. 03: nessun sopravvissuto né sito non coperto nel codice toccato.
- Nota: una ricevuta incrementale decade a ogni modifica di codice nel repository, una completa no. Per una fase da tenere valida a lungo conviene `--full`.
- Il messaggio del commit 55a7c8c dà per rivalidata anche la 03: non lo era ancora, lo è da questo commit.
