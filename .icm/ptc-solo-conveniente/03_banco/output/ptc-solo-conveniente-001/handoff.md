# Handoff 03_banco

Base a5e3d1c. Codice e test di implementazione-sonnet; diff letto dall'orchestratore.

## Azioni e motivi
- `openPtcForBudget(root)` toglie `mcp__ptc__ptc_run` dal matcher delle sole voci PreToolUse che lanciano coordinator-budget, nella copia temporanea del banco. `setupProject` la chiama solo per la variante C, dopo l'installazione e prima del commit di base, così la variante resta misurabile anche se il kit distribuito nega la PTC al coordinatore.
- Nessuna variabile d'ambiente e nessuna via di fuga nel kit distribuito.
- Banco live non eseguito: nessuna chiamata al modello.

## Criteri
- c1: installazione reale in directory temporanea. c2: variante A identica byte per byte. c3: file assente, nessun file creato. c4, c5: voci estranee invariate, seconda chiamata senza effetti. JSON non valido: SyntaxError e file intatto.
- c6: sotto.

## Verifiche
- `node --test tests/ptc-bench-v3-live.test.cjs`: superato.
- Crapper: massimo 6.0 sulle funzioni toccate.
- Mutator sulle funzioni toccate (launchesBudget, dropPtc, openPtcForBudget, setupProject): 17 eliminati, 0 sopravvissuti, 0 non coperti, 0 timeout. La prima esecuzione aveva 2 sopravvissuti, eliminati con due test nuovi.
- Dopo l'aggiunta dei test ub-quality ripeteva l'intero file (sorgente uguale, test cambiati). Le ripetizioni sono state interrotte; la voce locale di questo file in `.git/caronte-ub-quality` è stata tolta e l'esecuzione valida è ripartita da zero sulle sole funzioni toccate. Le funzioni non toccate non sono state provate; tra queste restano mutazioni non coperte preesistenti.

## Dryer
Dryer: 0 coppie toccate, 0 motivate, 98 non toccate, log c89b73b4f5af
