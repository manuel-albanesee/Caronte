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

---

# Riapertura: base e output del piano (criteri 11-20)

## Aggiunto
- `quality-receipt.cjs`: `differs` (esportata), `lightRefBase`, `planBase`, `planOutputs`, `staleReasons`; `review --plan <id> --base light:<X>` legge il ref `refs/caronte/light/<X>`; `review.json` registra `baseRef`.
- `tests/quality-receipt.test.cjs`: dieci test nuovi sui criteri 11-20.

## Modificato
- In modalità piano si misurano solo i file di codice esistenti che differiscono dalla base. Se non ce ne sono: «niente da misurare», exit 1, nessuna `review.json`.
- `check --plan` ricalcola base e output e rifiuta una `baseCommit` diversa o un file riportato alla base dopo la review.
- Tolta dal test `check --plan` la parte «nessuna riga cambiata»: in modalità piano il caso non esiste più. In modalità fase la regola resta coperta.

## Corretto
- Il debito leggero ora può essere misurato sulla base della radice anche quando il codice è già registrato in un commit.

## Motivi
- La ricevuta deve coprire tutto e solo ciò che è cambiato rispetto a una base che chi consegna non può scegliere.
- Test scritti prima del codice: esito iniziale riportato dal worker 43 riusciti e 10 falliti su 53. Il criterio 13 è rimasto rosso per un difetto della fixture, poi corretto.

## Comandi ed esiti (orchestratore)
- `node --test tests/quality-receipt.test.cjs tests/ub-quality.test.cjs tests/ub-quality-metrics.test.cjs`: 121 riusciti, 0 falliti.
- Review della fase con `--base 7620f49`. crapper: massimo 8 (`runTool`, non toccata). mutator: 265 uccisi su 270 (98,1%), 0 non coperti.
- `delivery.cjs handoff` e `review` su `762d5b6e-4e6e-4c4e-8f32-5e6689d73a31`: registrati, diff letto. `delivery.cjs check`: non eseguito, stesso motivo della prima consegna.
- Suite completa: non eseguita (spetta alla 06).

## Mutanti
- 5 sopravvissuti, tutti in `ub-quality.cjs` e in funzioni non toccate, gli stessi della prima consegna.

## Limiti e voci da verificare
- In `check --plan` gli errori di base e «niente da misurare» portano il prefisso «piano non risolvibile».

# Rivalidazione qualita-veloce-001 (2026-12-26)

Ricevuta rigenerata in v2, base `7620f49`, perché qualita-veloce 01 e 02 hanno cambiato i file di questa fase.
- crapper: massimo 9 (`checkSetAndHash`, `runMutators`).
- mutator, 50 minuti: `quality-receipt.cjs` 296 eliminati su 296 selezionati (380 siti nel file); `ub-quality.cjs` 452 su 458. 0 non coperti, 0 timeout.
- Mutanti: 6 sopravvissuti in `ub-quality.cjs`, in funzioni non toccate (`supportsTool`, `shellCandidates`, `isEperm`, `parseForms`).
- Un mutante ha scritto `.icm/r/02/output/review.json` (dati finti dei test) nel repository, attraverso un collegamento della copia di lavoro: residuo eliminato.

Dryer: 3 coppie toccate, 3 motivate, 95 non toccate, log 5fe0cee6f1fa
- b8e0a9e8f4ab (`.claude/routing/delivery.cjs:131-134`, `tools/ub-quality/ub-quality.cjs:1125-1128`) e 754bab528003 (`.claude/routing/isolation-guard.cjs:21-24`, stesse righe del wrapper): contenimento di un percorso, quattro righe. I file di controllo e `tools/` restano autonomi.
- 811f50a437f4 (`tests/isolated-delivery.test.cjs:12-16`, `tests/quality-receipt.test.cjs:14-18`): cartelle temporanee, cinque righe. Le suite sono autonome.

## Secondo giro (2026-12-26, 05:36 - 06:35 UTC)
- Perché: la correzione F3 ha cambiato `tests/ub-quality.test.cjs`, che fa parte di questa fase. Codice di produzione invariato.
- mutator su tutto il file: `quality-receipt.cjs` 380 eliminati su 380; `ub-quality.cjs` 452 su 458, con gli stessi 6 sopravvissuti in funzioni non toccate. 0 non coperti, 0 timeout.
- Di nuovo un mutante ha lasciato `.icm/r` (dati finti dei test) nel repository: residuo eliminato.
- La riga Dryer sopra è quella di questo giro: stesse 3 coppie, stessi motivi.
