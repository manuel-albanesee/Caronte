# Misura di R1, R3, R4, R5 e R8 con `file_headers` e `match`

Run `ptc-headers-match-001`, fase 02_misura. Banco `live-v3`, suite reali, profilo lettura, 3 ripetizioni, casi R1, R3, R4, R5, R8, budget 2.5 USD. Risultati in `results.json`, riepilogo in `summary.txt`.

## Mediane di costUsd, prima e dopo

«Prima» viene dal profilo lettura di ptc-adoption (5 ripetizioni), «dopo» da questo run (3 ripetizioni).

| Caso | Prima A | Prima C | Dopo A | Dopo C |
|---|---|---|---|---|
| R1 | 0.0951 | 0.0791 | 0.0875 | 0.0383 |
| R3 | 0.0419 | 0.0371 | 0.0434 | 0.0379 |
| R4 | 0.0543 | 0.0724 | 0.0552 | 0.0731 |
| R5 | 0.0521 | 0.0381 | 0.0621 | 0.0389 |
| R8 | 0.0372 | 0.0373 | 0.0379 | 0.0381 |

R8 è il controllo negativo: A e C restano pari, come atteso.

## summaryLines

- righe pianificate: 30
- righe eseguite: 30
- righe valide: 30
- spesa costUsd: 1.6412 USD
- variante A: accuratezza 80.0%, costo per successo 0.0691 USD, p95 costo 0.0887
- variante C: accuratezza 100.0%, costo per successo 0.0442 USD, p95 costo 0.0731
- risparmio C su costUsd (metrics-v3): 36.1%, IC95 [8.0%, 60.7%], p95 ratio 0.82
- risparmio C su modelEquivalent (mediane): 22.6%
- decisione C (metrics-v3): abilitare in prova la famiglia
- R1: A 0/3, C 3/3, ricette 3, piani liberi 0
- R3: A 3/3, C 3/3, ricette 4, piani liberi 0
- R4: A 3/3, C 3/3, ricette 2, piani liberi 0
- R5: A 3/3, C 3/3, ricette 3, piani liberi 0
- R8: A 3/3, C 3/3, ricette 0, piani liberi 0
- profilo: lettura, reps 3, warm-up scartati 2
- R1 mediana costUsd: A 0.0875, C 0.0383
- R3 mediana costUsd: A 0.0434, C 0.0379
- R4 mediana costUsd: A 0.0552, C 0.0731
- R5 mediana costUsd: A 0.0621, C 0.0389
- R8 mediana costUsd: A 0.0379, C 0.0381

Il costo medio per sessione (costo per successo x accuratezza) è A 0.0553 e C 0.0442 USD, circa -20%. Nessun arresto per budget.

## Esito su R4

La correzione con `match` non è confermata. In 2 sessioni su 3 la variante C ha chiamato `file_headers` con `lines` 20 e senza `match` (17 KB), nella terza ha usato Grep. `match` non è mai stato usato, mentre nel prototipo era stato usato 3 volte su 3. La mediana di C su R4 resta più alta di A (0.0731 contro 0.0552).

## Limiti

- La correzione con `match` riguarda un solo caso (R4).
- La correzione è stata guidata dallo stesso caso che la misura, e i casi sono stati scelti anche dopo aver visto i risultati.
- 3 ripetizioni.
- Un solo profilo (lettura), un solo modello, un solo repository.
- Le differenze per caso sono mediane di 3 valori.

## Decisione su `file_headers`

Regola: `keep` è vero solo se nella riga `- R4 mediana costUsd: A x, C y` vale `y < x`. Qui y = 0.0731 e x = 0.0552, quindi `keep` è falso. `file_headers` va tolto dal punto «PTC locale» di `CLAUDE.md` e da `.claude/skills/ptc-locale/SKILL.md`. Per pochi campi iniziali di molti file si usa Grep. La ricetta e `match` restano disponibili e documentati in `docs/Caronte_PTC_Ricette.md`, ma non sono raccomandati.
