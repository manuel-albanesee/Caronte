# 02_mutanti - test per i sopravvissuti veri del giro completo (PR 21)

Run `.icm/formale-finale/run.json` (runId `formale-finale-001`). Comandi dalla root. Dipende da `01_git`.
Input: `../input/decisione.md` (punto 5, criterio 02) e `../01_git/output/formale-finale-001/handoff.md`.

## Scopo
Uccidere con soli test i mutanti sopravvissuti veri del giro completo di mutator. Nessun file di codice cambia: un
sopravvissuto che richiederebbe di modificare il codice si motiva (equivalente o fuori portata) nell'handoff, che la
fase 03 riporta nel rapporto. Il giro completo e l'elenco dei sopravvissuti li fornisce l'orchestratore nel brief.

## Chi scrive cosa
- implementazione-haiku: `tests/ptc-handles.test.cjs`, `tests/ptc-run-desc.test.cjs` (nuovi casi, casi esistenti
  invariati), handoff `output/formale-finale-001/handoff.md` con tabella mutante, file:riga, esito (ucciso dal test X
  oppure motivo), riga `Dryer: ...` e log azioni e motivi.
- implementazione-haiku: `tests/ptc-local.test.cjs`, solo il test «scadenza su regex bloccata via worker_thread»: la
  scadenza di 100 ms era più corta dell'avvio del worker su un runner Windows lento (CI fallita con calls 0 invece di 1);
  passa a 2000 ms con le stesse asserzioni.
- Orchestratore: rilancia mutator sui file di codice colpiti con i test della fase e confronta con la tabella.

## Ricevuta di qualita
Assente per scelta: la fase produce solo test, nessun file di codice, quindi crapper e mutator non hanno codice toccato da
misurare. Il verify esegue i test; l'efficacia si controlla rilanciando mutator sul codice gia esistente.

## File esatti
Solo gli outputs del manifest. Se a fine giro completo servono altri file di test, l'orchestratore li aggiunge agli
outputs tramite architetto-icm prima della delega: non scriverli senza quel passaggio.

## Test mirati
`node --test tests/ptc-handles.test.cjs tests/ptc-run-desc.test.cjs tests/ptc-local.test.cjs`

## Criteri
Ogni sopravvissuto del giro completo ucciso da un test oppure motivato nell'handoff; test esistenti invariati e verdi;
nessun test saltato o todo.
Verify: `node --test tests/ptc-handles.test.cjs tests/ptc-run-desc.test.cjs tests/ptc-local.test.cjs`.

## Arresto
Fermarsi quando i test mirati passano e la tabella copre tutti i sopravvissuti; per modificare codice, un input o un file
fuori dagli outputs, fermarsi e chiedere. Non eseguire icm.cjs check ne la suite completa.
