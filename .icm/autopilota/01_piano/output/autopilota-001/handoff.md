# Handoff 01_piano: piano di consegna dell'autopilota (autopilota-001), revisione 2

## Decisioni e motivi
- **Ricevuta di qualità (02).** `quality-receipt.cjs` sta in `.claude/routing`, che è distribuito, ed è l'unica fonte di `SUPPORTED` e `TEST_PATTERN` (`/home/user/Caronte/tools/ub-quality/ub-quality.cjs:12`, `:16`). Né lui né `autopilot.cjs` dipendono da `tools/ub-quality`, che non è distribuito. Flusso di una fase di codice: `quality-receipt review` (commit base), poi `ub-quality --run --receipt`, poi `review --equivalent` per le motivazioni, poi `quality-receipt check`.
- **Copertura reale (rev. 2, dal fatto misurato 1).** Il kit non ha uno script di test, quindi senza lcov la copertura risulta 0% e il mutator non esegue nulla. `--receipt` genera `coverage/lcov.info` dai soli test di testCommand e lo copia nei log con il suo sha. Esce con 1 se lcov manca. `coverage/` non è in `.gitignore`, che ignora solo `.metrics/` (`/home/user/Caronte/.gitignore:16`), quindi ub-quality la rimuove a fine esecuzione invece di aggiungere un file fuori piano.
- **Solo funzioni toccate (rev. 2, fatti 2 e 3).** CRAP, sopravvissuti e siti `:uncovered` contano solo nella funzione più interna che contiene l'intervallo cambiato. Senza la regola "più interna", una modifica dentro `planAsset` toccherebbe anche `install()` (`/home/user/Caronte/install.cjs:86-105`, annidata). I siti non coperti hanno un id derivato da source e formId e si motivano come i sopravvissuti.
- **Namespace (rev. 2, fatto 5).** Il punto iniziale si conserva. Gli EDN si elencano con readdir, compresi i file nascosti, e si raggruppano per `:source` (le classi hanno un EDN separato). `:survived` è confermato.
- **CRAP delle funzioni da toccare (rev. 2, fatto 4).**
  - La fase 03 scompone `stopCheck` (`/home/user/Caronte/.claude/routing/policy.cjs:483`, crap 26.8) a comportamento invariato.
  - La fase 05 rende `main` testabile nel processo e riduce `run`.
  - Le fasi 02 e 04 testano le CLI nel processo.
  - Nella fase 07 gli hash diventano dati: `HASH_KEYS` più `knownHashes` a livello di modulo. Così `planAsset` perde i 13 rami `?.` delle righe 89-92 invece di guadagnarne uno.
- **Approvazione in due tempi (rev. 2, difetto 6).** Al prompt lo stato diventa `pending`, dopo i controlli che non dipendono dal transcript (impronta, controllo statico, Git pulito). Al primo Stop dello stesso turno il record umano è sicuramente scritto: se coincide con il prompt registrato si passa a `on`, altrimenti a `off`. La doppia prova resta intera e non dipende più dall'ordine di scrittura. `pending` scade dopo 10 minuti e un altro prompt umano lo annulla.
- **Prompt non umani (rev. 2, difetto 7).** Due prefissi noti non cambiano lo stato: la stringa '<' + 'task-notification>' e 'Another Claude session sent a message:'. Ogni altro prompt conta come umano e mette in pausa. Nel dubbio vince la pausa: non procede da sola e non approva mai, perché l'approvazione richiede comunque la conferma dal transcript.
- **03.** Tolgo `|| event.stop_hook_active` ed esporto `treeFile`, che oggi non è esportato (`policy.cjs:468-471`, `:569-572`). Il flag `blocked` impedisce cicli.
- **07.** Il worker non ha shell: gli hash si leggono dal messaggio di `deepStrictEqual` del test rosso.

## Fatti (misurati dal coordinatore o letti)
- Formati EDN: `.metrics/crap.edn` è un file unico senza righe; `:forms` contiene killed, survived, uncovered e sites; `:survived` è confermato.
- Crap attuali: stopCheck 26.8, coordinator-stop `run` 11.2 e `main` 12.0, runTool 8.1.
- `coverage/` non è ignorata da Git.

## Ipotesi (non fatti)
- Il namespace di crap.edn coincide con quello dell'EDN mutator dello stesso `:source`.
- crapper e mutator riportano le funzioni annidate (per esempio `planAsset`) come voci e form separate. Se non è così, in 07 la modifica ricade su `install()` e il worker risponde BLOCCATO con i valori (criterio C5 di 07).
- Con root a symlink, lcov generato con lo stesso `NODE_OPTIONS` del mutator produce righe SF: che i tool abbinano ai file.
- 9b69fd9 esiste nel clone ed è lo stato del kit prima della catena; HEAD attuale 46b717c.
- I prefissi dei prompt non umani sono solo i due noti; altri marcatori mettono in pausa (lato prudente).

## Rischi residui
- Scomporre `stopCheck` può cambiare il comportamento: i test di `coordinator-stop` vanno tenuti verdi a ogni passo.
- La qualità di 03 e 05 dipende da test che uccidono molti sopravvissuti (16 su 45 in stopCheck): fase lunga.
- Restano dichiarati in docs (06): forma b solo testuale, timeout Stop di 30 s su catene lunghe, Esc, `session_id` alla ripresa, limite di Stop consecutivi, record falsificabili via Bash.
- Un approvatore che preme Esc prima dello Stop lascia `pending`, che scade dopo 10 minuti.
- Il test ptc-v3 resta rosso tra le fasi 03 e 07 (fatto 7). `autopilot-install` (working tree) diventerà rosso alla prossima modifica del kit.

## Punto di ripresa per fase
- **02_ricevuta:** inizia dal test che sposta SUPPORTED e TEST_PATTERN; poi `changedRanges` con la regola della funzione più interna, `review`, generazione e rimozione di lcov, `parseMutateEdn` con `:uncovered`, `check`.
- **03_stopcheck:** l'asserzione della riga 48 di `tests/coordinator-stop.test.cjs` diventa block; poi export di `treeFile`, poi scomposizione di `stopCheck` sotto CRAP 10.
- **04_modulo:** prima `NON_HUMAN_PREFIXES`, `parseCommand` e `isHumanRecord`; poi `staticCheck`, `fingerprint` e CLI; poi `pending` e `confirmPending`, `onPrompt`, `onStop`.
- **05_hook:** solo `coordinator-stop.cjs` (`main` iniettabile, `run` come dispatch) e il nuovo test; BLOCCATO se serve toccare autopilot.cjs o policy.cjs.
- **06_doc:** stringhe del verify, pending, prompt non umani, lcov, `## Rischi`; esente dai tool di qualità.
- **07_kit:** test rosso, hash dal messaggio, `HASH_KEYS` e `knownHashes`, pin di ptc-v3 a `c6d3983..9b69fd9`.
