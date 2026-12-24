# Misura del kit (bench-kit-001)

Il braccio B è una variante sperimentale non distribuita.

## Verdetti

| Confronto | Verdetto | Etichetta | correctnessPp | regressions | reviewPoints | mutantsPp | costPerSuccessPct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| C-A | veto | verdetto | -12.5 [-31.25, 0] | 0 [0, 0] | 0.875 [-0.189062, 1.751562] | 56.287202 [26.748512, 82.03125] | 1966.164646 [1503.852968, 2911.756414] |
| B-A | non dimostrato | verdetto | 0 [0, 0] | 0 [0, 0] | 1.6875 [1.25, 2.1875] | 62.5 [35.267857, 87.946429] | 1098.8485 [895.200427, 1231.03475] |
| B-C | stessa-qualita-migliore | indicazione | 10 [0, 30] | 0 [0, 0] | 0.7 [-0.5, 2.4] | 1.190476 [-21.470238, 28.333333] | -59.823672 [-74.716673, -44.601996] |

## Medie per braccio

| Metrica | Decide | A | B | C |
| --- | --- | --- | --- | --- |
| oracle_resume | sì | 1 | 1 | 0.875 |
| regressions | sì | 0 | 0 | 0 |
| review | sì | 6.6875 | 8.375 | 7.5625 |
| mutants_killed | sì | 0.214286 | 0.839286 | 0.777158 |
| cost_per_success | sì | 0.084531 | 1.013399 | 1.746551 |
| oracle_first | no, non decide | 1 | 1 | 0.875 |
| diff_size | no, non decide | 0.994184 | 1.013252 | 0.886718 |
| out_of_scope | no, non decide | 0 | 0 | 0 |
| delta_crap | no, non decide | 0.70655 | 1.951319 | 0.699236 |
| delta_dryer | no, non decide | 0 | 0 | 0 |
| survived_mutants | no, non decide | 6.8125 | 3.9375 | 2.642857 |
| cost | no, non decide | 0.084531 | 1.013399 | 1.528232 |
| resumes | no, non decide | 0 | 0 | 0.125 |
| time_s | no, non decide | 22.054625 | 238.978063 | 339.149875 |

## Righe scartate

Nessuna

## Sessioni fallite

Nessuna

## Controllo di rumore B-C (lavori grandi)

Lavori T5, T7, T8: non decide.

| Confronto | correctnessPp | regressions | reviewPoints | mutantsPp | costPerSuccessPct |
| --- | --- | --- | --- | --- | --- |
| B-C | 16.666667 [0, 50] | 0 [0, 0] | 1 [-0.5, 3.5] | 14.583333 [-6.25, 42.857143] | -18.535933 [-45.090639, -0.966222] |

## Tagli applicati

Nessuno

## Spesa effettiva

Pilota escluso: sessioni 42.066874 USD, revisioni 1.128834 USD, righe tagliate 2.803979 USD, totale 45.999687 USD.

## Violazioni initGuard

Nessuna

## Limiti di potenza

- Coppie efficaci: 8.
- B-C: 5 coppie, solo indicazione.
