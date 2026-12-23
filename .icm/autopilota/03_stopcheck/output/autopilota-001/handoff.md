# Handoff 03_stopcheck (autopilota-001)

## Esito
- `stopCheck` vale anche con `stop_hook_active:true`; con `agent_id` resta null. `treeFile` esportato.
- 11 test mirati verdi. stopCheck da CRAP 26.8 a sotto 10; nessuna funzione toccata oltre la soglia.

## Azioni e motivi
- `policy.cjs` è un file di controllo: l'ha modificato l'orchestratore. I test li ha scritti ecc-tdd-guide (Sonnet 5.5 medium), diff letto dall'orchestratore.
- Scomposizione: openBaseline, pathKey, parseNumstat, diffTrees, coordinatorChanges, blockReason, writeTreeState (quest'ultima riusata da markBaseline).
- Rimossi due rami superflui: `now === saved.tree` (il diff di alberi uguali è vuoto) e `!changed.length` (zero file sta sempre entro le soglie).
- Nel secondo test l'asserzione con `stop_hook_active:true` passa da null a block; nessun test rimosso.

## Mutanti
- `5f1f82d2ae4f` diffTrees, `windowsHide true -> false`: equivalente, motivato in `review.json`. Gli altri 44 sopravvissuti sono in funzioni non toccate.

## Rosso atteso
- `tests/ptc-v3-install.test.cjs` fallisce fino a 07_kit, perché confronta `policy.cjs` con c6d3983.

## Ripresa
Prossima fase: 04_modulo.
