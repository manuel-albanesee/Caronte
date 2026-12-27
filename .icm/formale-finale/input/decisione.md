# PR 21: chiusura del piano di verifica formale

Decisione prodotta da decisione-opus il 27/12/2026. Il punto 2 è corretto dopo un controllo sul codice.

1. `gitRead(run, args)`: esegue `run()` e ripete una sola volta se `args[0] === 'rev-parse'`, senza errore di avvio, senza segnale, con stato diverso da 0 e stderr vuoto. Un errore vero di Git scrive sempre un messaggio e resta immediato. I comandi che scrivono non si ripetono mai.
2. Collocazione: `state.cjs` (per `delivery.cjs`, `stateDir`, `formal/budget.cjs`) e `isolated-delivery.cjs` (per sé). La proposta di una sola copia in `isolation.cjs` non regge: i moduli di isolamento stanno fuori dal repository del progetto e si caricano solo con l'impronta verificata (`isolation-guard.cjs`), quindi `.claude/routing` non può richiederlo; al contrario un modulo di isolamento non può dipendere da file che il worker può modificare. La duplicazione va motivata nella riga Dryer.
3. Messaggio di ripiego di `delivery.cjs`: `git <comando> non riuscito: stato <n>, stderr vuoto`. Gli altri messaggi restano uguali.
4. La ripetizione cura il sintomo: la causa del Git muto sui runner Windows non è nota. Se fallisce due volte di fila il controllo resta rosso, con un messaggio utile.
5. Fasi: `01_git` (codice e test, ricevuta di qualità), `02_mutanti` (soli test per i sopravvissuti veri del giro completo), `03_rapporto` (documento e test che lo confronta con `formal/properties.json`).
6. Scartati: ripetere ogni comando, più tentativi con attesa, un file nuovo da distribuire, adattare i test su Windows.

## Criteri
- 01: muto poi riuscito, due chiamate; muto due volte, due chiamate; una sola chiamata con altro comando, errore di avvio, segnale, stderr presente, stato 0; messaggio con comando e stato; test esistenti invariati.
- 02: ogni sopravvissuto del giro completo ucciso da un test oppure motivato nel rapporto.
- 03: T01–T32 tutti presenti e uguali a `formal/properties.json`; piattaforme non qualificate dichiarate; CRAP di `install()` dichiarato come preesistente.
