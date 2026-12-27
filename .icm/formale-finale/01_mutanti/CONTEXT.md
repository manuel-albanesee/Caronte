# 01_mutanti - test per i sopravvissuti veri del giro completo (PR 21)

Run `.icm/formale-finale/run.json` (runId `formale-finale-001`). Comandi dalla root. Nessuna dipendenza.
Input: `../input/decisione.md` (punto 2, criterio 01).

## Scopo
Uccidere con soli test i mutanti sopravvissuti veri del giro completo di mutator. Nessun file di codice cambia: un
sopravvissuto che richiederebbe di modificare il codice si motiva (equivalente o fuori portata) nell'handoff, che la
fase 02 riporta nel rapporto. I sopravvissuti su codice precedente al piano si contano e si dichiarano. Il giro
completo e l'elenco dei sopravvissuti li fornisce l'orchestratore nel brief.

## Chi scrive cosa
- implementazione-haiku: `tests/ptc-handles.test.cjs`, `tests/ptc-run-desc.test.cjs` (nuovi casi, casi esistenti
  invariati), handoff `output/formale-finale-001/handoff.md` con tabella mutante, file:riga, esito (ucciso dal test X
  oppure motivo), conteggio dei sopravvissuti su codice precedente al piano, riga `Dryer: ...` e log azioni e motivi.
- Orchestratore: rilancia mutator sui file di codice colpiti con i test della fase e confronta con la tabella.
- `tests/ptc-local.test.cjs` non appartiene a questa fase: la sua correzione sta nella PR 14.

## Ricevuta di qualita
Assente per scelta: la fase produce solo test, nessun file di codice, quindi crapper e mutator non hanno codice toccato da
misurare. Il verify esegue i test; l'efficacia si controlla rilanciando mutator sul codice gia esistente.

## File esatti
Solo gli outputs del manifest. Se a fine giro completo servono altri file di test, l'orchestratore li aggiunge agli
outputs tramite architetto-icm prima della delega: non scriverli senza quel passaggio.

## Test mirati
`node --test tests/ptc-handles.test.cjs tests/ptc-run-desc.test.cjs`

## Criteri
Ogni sopravvissuto del giro completo su righe del piano ucciso da un test oppure motivato nell'handoff; quelli su codice
precedente al piano contati e dichiarati; test esistenti invariati e verdi; nessun test saltato o todo.
Verify: `node --test tests/ptc-handles.test.cjs tests/ptc-run-desc.test.cjs`.

## Arresto
Fermarsi quando i test mirati passano e la tabella copre tutti i sopravvissuti; per modificare codice, un input o un file
fuori dagli outputs, fermarsi e chiedere. Non eseguire icm.cjs check ne la suite completa.
