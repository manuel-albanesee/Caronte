# Handoff 01_quality-plan-mode

## Aggiunto
- `quality-receipt.cjs`: `review --plan <id>` e `check --plan <id>`; test ricavati dal piano, `--tests` ammesso solo come sottoinsieme; base simbolica `--base light:<id>` letta da `transferred.json`.
- `tests/quality-receipt.test.cjs` e `tests/ub-quality.test.cjs`: casi validi e di rifiuto della modalità piano, prova in un worktree reale, prova da capo a fondo con il vero `ub-quality` e i tre tool finti, percorso relativo esatto.

## Modificato
- `ub-quality.cjs`: `--receipt` assoluto non viene più concatenato alla root; fuori da un manifest lo stage è il nome della cartella del piano.

## Corretto
- Nessun difetto preesistente corretto in questa fase.

## Motivi
- La ricevuta per piano sta sotto il git-dir: non sporca il repository e vale anche nei worktree.
- I test arrivano dal piano: chi consegna non può restringerli.
- Il worker ha scritto il codice prima dei test: l'ordine TDD non è stato rispettato. A posteriori i test sono stati eseguiti sui sorgenti originali: su 86, 72 riusciti e 14 falliti. Le tre prove rafforzate sono state aggiunte dopo la revisione del diff.

## Comandi ed esiti (orchestratore)
- `node --test tests/quality-receipt.test.cjs tests/ub-quality.test.cjs tests/ub-quality-metrics.test.cjs`: 111 riusciti, 0 falliti.
- crapper: massimo 8 (`runTool`, non toccata). mutator: 252 uccisi su 257, 0 non coperti.
- `delivery.cjs handoff` e `review` su `3a785cd4-07aa-43da-a181-51eec3719381`: registrati, diff letto. `delivery.cjs check`: non eseguito, il piano non aveva un worker associato perché le modifiche sono avvenute nel clone candidato. I test sono coperti dal comando sopra e dal verify del manifest.
- Suite completa: non eseguita in questa fase (spetta alla 06).

## Mutanti
- I 5 sopravvissuti sono in funzioni non toccate: `shellCandidates` (3), `isEperm` (1), `parseForms` (1). Nessuno nel codice della fase; nessuna equivalenza da motivare.

## Limiti e voci da verificare
- `quality-receipt.cjs` accetta solo `node --test`: i progetti con altri runner non possono ancora produrre la ricevuta.
- `planTests` confronta `--tests` come testo.
- `stageIdOf` tratta allo stesso modo qualsiasi errore di lettura del manifest per i percorsi assoluti.
- Un mutante di `quality-receipt.cjs` può scrivere una `review.json` nella cartella corrente: dopo ogni mutator controllare i residui.
