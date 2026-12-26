# Handoff 02b_test-collegati

Fase aggiunta dopo la 02: i contratti 01 e 02 non avevano previsto quattro test di altri file legati al comportamento precedente. Solo test, nessun codice di produzione: crapper, dryer e mutator non hanno soggetti.

## Asserzioni, prima e dopo
- ptc-matrix T20: `ptc_run` ammesso a 24 e negato a 25 -> negato con 0, 24 e 25 letture, contatore invariato. Il confine 24/25 si prova con il CLI via Bash. `ptc_validate` mai negato, contatore invariato.
- ptc-v3-install «T20 coordinatore»: stesso cambio, con il testo completo del diniego e il confine maxReads sul CLI.
- ptc-v3-install «T20 worker»: ammesso ricerca-haiku; negati ecc-tdd-guide e `plugin:x` con il motivo. L'asserzione sullo strict era stata accorciata dal primo worker: ripristinata identica alla base.
- ptc-mcp-install «profili agent»: da 12 a 7 profili con i tool PTC, elencati per nome; gli altri 8 senza.

## Verifiche
- `node --test` sui tre file: tutti superati, nessuno saltato.
