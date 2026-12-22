# Misura 04_misura (run ptc-real-cases-001)

## Sintesi

Misura del 2026-12-22 con claude 2.1.355 e claude-sonnet-5-5: casi reali R1-R5, varianti A (nativo) e C (ricette), 3 repliche, stato freddo. Copia del repository al commit fisso 504c0903, esclusi .icm/ptc-bench*, .icm/ptc-recipes-desc, .icm/ptc-real-cases, docs/*Benchmark*, tools/ptc-local e CLAUDE.md (gli ultimi due reinstallati dal kit corrente).

- righe pianificate: 30
- righe eseguite: 30
- righe valide: 30
- spesa costUsd: 3.2489 USD
- variante A: accuratezza 93.3%, costo per successo 0.1173 USD, p95 costo 0.1669
- variante C: accuratezza 93.3%, costo per successo 0.1147 USD, p95 costo 0.1717
- risparmio C su costUsd (metrics-v3): 2.2%, IC95 [-6.3%, 9.9%], p95 ratio 1.03
- risparmio C su modelEquivalent (mediane): 6.4%
- decisione C (metrics-v3): restare opt-in
- R1: A 2/3, C 2/3, ricette 2, piani liberi 0
- R2: A 3/3, C 3/3, ricette 0, piani liberi 0
- R3: A 3/3, C 3/3, ricette 1, piani liberi 0
- R4: A 3/3, C 3/3, ricette 6, piani liberi 0
- R5: A 3/3, C 3/3, ricette 3, piani liberi 0

## Casi

- R1, stato run ICM: A 2/3, C 2/3 (1 risposta sbagliata per variante). In C `icm_summary` in 2 run su 3, ma poi anche Bash ripetuti. Mediane A -> C: costUsd 0.1642 -> 0.1683, modelEquivalent 66724 -> 68166, turni 9 -> 12. Permission_denials (Bash negato): A 10, C 14.
- R2, righe per file .cjs con isolationStrict|CARONTE_ISOLATION: A 3/3, C 3/3. In C `ptc_run` mai usato (Bash). Mediane: 0.0852 -> 0.0855, 28638 -> 28799, turni 2 -> 2.
- R3, conteggi in install.cjs e auto-update.cjs: A 3/3, C 3/3. In C 1 `ptc_run`. Mediane: 0.0939 -> 0.0857, 33185 -> 28905, turni 8 -> 4.
- R4, name/model degli agent: A 3/3, C 3/3. In C 6 `ptc_run` (file_headers e multi_grep) con 3 E_OUTPUT_TOO_LARGE, poi risposta corretta. Mediane: 0.0993 -> 0.1108, 34651 -> 42629, turni 3 -> 5. Qui C costa di piu.
- R5, byte e righe di tools/ptc-bench, scelto come controllo non conveniente per la PTC: A 3/3, C 3/3. In C 3 `ptc_run`, un solo piano per run: miglior risultato, contro l'attesa. Mediane: 0.1118 -> 0.0873, 47906 -> 32432, turni 7 -> 3.

Errori E_SCHEMA in questa misura: 0 (i valori ammessi ora sono nella descrizione).

## Tabella

Mediane per caso (A -> C), da 3 repliche.

| caso | costUsd A | costUsd C | modelEquivalent A | modelEquivalent C | turni A | turni C |
|---|---|---|---|---|---|---|
| R1 | 0.1642 | 0.1683 | 66724 | 68166 | 9 | 12 |
| R2 | 0.0852 | 0.0855 | 28638 | 28799 | 2 | 2 |
| R3 | 0.0939 | 0.0857 | 33185 | 28905 | 8 | 4 |
| R4 | 0.0993 | 0.1108 | 34651 | 42629 | 3 | 5 |
| R5 | 0.1118 | 0.0873 | 47906 | 32432 | 7 | 3 |

Le righe per replica sono in `.icm/ptc-real-cases/03_esecuzione/output/ptc-real-cases-001/tabella.md`.

## Verdetto

Decisione C (metrics-v3): restare opt-in. Il risparmio complessivo su costUsd e 2.2% con IC95 [-6.3%, 9.9%], che comprende lo zero: la differenza complessiva non e distinguibile dal rumore. Per caso, C costa meno in R3 e R5 (R5, il controllo scelto come non conveniente, ha il miglior risultato, contro l'attesa), pari in R2, di piu in R1 e R4.

Confronto qualitativo con la rimisura sintetica (`.icm/ptc-recipes-desc/03_misura/output/ptc-recipes-desc-001/misura.md`, scenari B01-B04): -10.6% su costUsd, IC95 [-41.1%, 4.7%], modelEquivalent 2.8%, decisione "correggere e ripetere". Le suite sono diverse e i numeri non si sommano ne si confrontano in modo quantitativo: in entrambe l'IC95 comprende lo zero. Qui E_SCHEMA e 0 e i piani liberi sono 0.

## Limiti

- 3 repliche per caso.
- 5 casi da un solo repository.
- L'IC95 comprende lo zero, quindi la differenza complessiva non e distinguibile dal rumore.
- Le differenze per caso sono mediane di 3 valori.
- Suite diversa dalla misura sintetica precedente: confronto solo qualitativo.
