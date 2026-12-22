# Handoff fase 03_esecuzione

Run `ptc-adoption-001`, suite `reali`, modello claude-sonnet-5-5, casi R1-R8.

ripresa dopo arresto per budget: lettura

- Primo giro lettura: fermo per budget a 4.0206 USD con 66 righe su 80 e R8 assente.
- Ripresa (`--resume --budget-usd 5`): completata fino a 4.6389 USD, 80 righe.
- Motivo: R8 è il controllo negativo; senza R8 il risparmio risultava gonfiato (34,3% sul parziale contro 28,4% sul completo).
- Stato finale: `stoppedForBudget` false in entrambi i profili.

## Esito check-results

| profilo | check-results | pianificate | eseguite | spesa (warm-up compresi) |
|---|---|---|---|---|
| lettura | passa (uscita 0) | 80 | 80 | 4.6389 USD |
| bash | passa (uscita 0) | 48 | 48 | 4.4617 USD |

Warm-up: 2 per profilo, inclusi nella spesa. Spesa totale 9.1006 USD, sotto il tetto di 10.

## summaryLines

### Profilo lettura

- righe pianificate: 80
- righe eseguite: 80
- righe valide: 80
- spesa costUsd: 4.6389 USD
- variante A: accuratezza 72.5%, costo per successo 0.0820 USD, p95 costo 0.1028
- variante C: accuratezza 92.5%, costo per successo 0.0587 USD, p95 costo 0.0831
- risparmio C su costUsd (metrics-v3): 28.4%, IC95 [6.2%, 48.2%], p95 ratio 0.81
- risparmio C su modelEquivalent (mediane): 8.5%
- decisione C (metrics-v3): abilitare in prova la famiglia
- R1: A 0/5, C 3/5, ricette 5, piani liberi 0
- R2: A 5/5, C 5/5, ricette 2, piani liberi 0
- R3: A 5/5, C 5/5, ricette 5, piani liberi 0
- R4: A 5/5, C 5/5, ricette 4, piani liberi 0
- R5: A 1/5, C 5/5, ricette 5, piani liberi 0
- R6: A 3/5, C 4/5, ricette 0, piani liberi 0
- R7: A 5/5, C 5/5, ricette 2, piani liberi 0
- R8: A 5/5, C 5/5, ricette 0, piani liberi 0
- profilo: lettura, reps 5, warm-up scartati 2
- R1 mediana costUsd: A 0.0951, C 0.0791
- R2 mediana costUsd: A 0.0456, C 0.0485
- R3 mediana costUsd: A 0.0419, C 0.0371
- R4 mediana costUsd: A 0.0543, C 0.0724
- R5 mediana costUsd: A 0.0521, C 0.0381
- R6 mediana costUsd: A 0.0588, C 0.0594
- R7 mediana costUsd: A 0.0625, C 0.0723
- R8 mediana costUsd: A 0.0372, C 0.0373

### Profilo bash

- righe pianificate: 48
- righe eseguite: 48
- righe valide: 48
- spesa costUsd: 4.4617 USD
- variante A: accuratezza 100.0%, costo per successo 0.0880 USD, p95 costo 0.1005
- variante C: accuratezza 95.8%, costo per successo 0.0901 USD, p95 costo 0.1118
- risparmio C su costUsd (metrics-v3): -2.4%, IC95 [-17.8%, 9.9%], p95 ratio 1.11
- risparmio C su modelEquivalent (mediane): 0.6%
- decisione C (metrics-v3): correggere e ripetere
- R1: A 3/3, C 3/3, ricette 0, piani liberi 0
- R2: A 3/3, C 3/3, ricette 0, piani liberi 0
- R3: A 3/3, C 3/3, ricette 3, piani liberi 0
- R4: A 3/3, C 3/3, ricette 0, piani liberi 0
- R5: A 3/3, C 3/3, ricette 3, piani liberi 0
- R6: A 3/3, C 2/3, ricette 0, piani liberi 0
- R7: A 3/3, C 3/3, ricette 0, piani liberi 0
- R8: A 3/3, C 3/3, ricette 0, piani liberi 0
- profilo: bash, reps 3, warm-up scartati 2
- R1 mediana costUsd: A 0.0854, C 0.1037
- R2 mediana costUsd: A 0.0850, C 0.0856
- R3 mediana costUsd: A 0.0846, C 0.0790
- R4 mediana costUsd: A 0.0991, C 0.0886
- R5 mediana costUsd: A 0.0836, C 0.0804
- R6 mediana costUsd: A 0.0988, C 0.1099
- R7 mediana costUsd: A 0.0866, C 0.0872
- R8 mediana costUsd: A 0.0790, C 0.0789
