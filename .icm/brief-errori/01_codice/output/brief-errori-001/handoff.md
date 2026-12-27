# Handoff 01_codice, brief-errori-001

## Esito
Quando un brief viene negato, il messaggio elenca insieme anche gli altri requisiti mancanti. `validate` è identica alla base: cosa è ammesso e cosa è negato non cambia, e senza altri problemi il testo è quello di prima.

- `.claude/hooks/validate-agent-brief.cjs`: `extraProblems` raccoglie i problemi in sola lettura, `denyText` li scrive nel diniego. `parseBrief` è divisa in funzioni piccole con gli stessi messaggi. `INPUT_FILES` non JSON ha un messaggio comprensibile.
- `readStage` (D13) fa i controlli di `gate` senza scrivere: `gate` lascia traccia su disco e la raccolta non deve farlo.
- `previous-files.json`: aggiunta l'impronta precedente del file distribuito.
- `tests/brief-errori.test.cjs`: 15 test.

## Verifiche
- Test mirati: tests/brief-errori più i sette file esistenti, non modificati.
- Mutator (light, funzioni toccate): sopravvissuti nelle funzioni toccate solo quattro mutanti equivalenti.
  - e65973ba7e4b (inFence) e 6f30bb266f2c (openFence): `mark[1][0]` diventa `mark[1][1]`. Una recinzione ha almeno tre caratteri uguali, quindi il valore è lo stesso.
  - d728de442356 (collectable): `!event || !root` diventa `&&`. Senza evento o senza radice le letture successive lanciano ed `extraProblems` restituisce comunque vuoto.
  - 4e69febf2241 (hookOutput): `event && root` diventa `||`. `root` è sempre valorizzata se c'è l'evento; senza evento `blockTelemetry` ignora l'eccezione.
- Gli altri sopravvissuti sono in funzioni non toccate da questo lavoro.
- Lint: 0 nuovi, 2 corretti. Resta un problema vecchio, efaae7da0d52c007 (espressione FENCE_LINE, solo spostata).

## Duplicazioni
Al primo giro 6 coppie riguardavano la funzione `temporary` del nuovo test: tolta, ora il test usa `tempDir` di tests/helpers/formal-lab.cjs.

Dryer: 0 coppie toccate, 0 motivate, 197 non toccate, log aaef51be8b45

## Log di azioni e motivi
- La prima bozza chiamava `gate` nella raccolta: il test sulla sola lettura l'ha scoperto, da cui D13.
- T7 e T12 avevano una preparazione sbagliata (indice FSR letto da process.env, id del piano non UUID): corretti i dati di prova, non le attese.
- Espressione HEADING resa lineare dopo una segnalazione del lint: gli spazi iniziali li toglie già il trim.
- Primo mutator: 13 sopravvissuti e hookOutput con CRAP 32. Aggiunti i casi mancanti.

## Limiti
- Se ICM_RUN o ICM_STAGE sono sbagliati, i problemi di ROUTING e modello non sono elencati insieme: dipendono dalla fase.
- L'obbligo di una fase ICM per scrivere e lo stop dopo due correzioni fallite escono ancora da soli.
- Suite completa locale non eseguita (scelta di manuel); la esegue la CI.
