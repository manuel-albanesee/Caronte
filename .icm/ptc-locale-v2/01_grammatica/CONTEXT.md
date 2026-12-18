# Fase 01_grammatica: liste letterali e concatenazione nei piani (TDD, ub-mode)

Comandi dalla root. Input vincolanti:
- `.icm/ptc-locale/03_misura/output/ptc-locale-001/misura.md`, osservazioni (b) e (c): mancano un'op di unione e un fan-out su lista letterale, quindi un compito eterogeneo (stato di 2 run) richiede più passi o più invocazioni;
- `tests/ptc-local.test.cjs`: test di regressione della v1, da NON modificare;
- `.icm/ptc-locale-v2/01_grammatica/input/mutanti-sopravvissuti.tsv`: 102 mutanti sopravvissuti del runner v1 (commit 1a303fe, punteggio 76,2%, 327/429), con riga, funzione, mutazione e sorgente;
- stato corrente di `tools/ptc-local/ptc-local.cjs` e `docs/Caronte_PTC_Locale_Contratto.md`, che sono output di questa fase.

## Decisioni di grammatica (vincolanti, `version` resta 1)
1. Nuovo tipo di passo `values`: `{"id":"runs","values":[".icm/a/run.json",".icm/b/run.json"]}`.
   - Produce la lista letterale data, senza chiamate a tool: costa 0 su `maxCalls` e non scrive righe in `calls`.
   - Chiavi ammesse: solo `id` e `values`. `values` è un array non vuoto di al massimo 200 elementi JSON (stringhe, numeri, booleani, null o oggetti/array annidati). Un passo che mescola `values` con `tool` o `op` è E_SCHEMA.
   - Il fan-out resta quello della v1: `"each": "runs"` con `as` obbligatorio. `each` continua ad accettare solo un id di passo; non si introduce un `each` letterale (una sola via per le liste letterali).
2. Nuova op `concat`: `{"id":"tutto","op":"concat","from":["a","b.items"]}`.
   - Solo per `concat`, `from` è un array non vuoto di riferimenti; ognuno segue le regole di `from` della v1 (primo segmento = id già visto, altrimenti E_REF).
   - Semantica: concatena nell'ordine dato; un riferimento che risolve a lista contribuisce i suoi elementi, un valore non lista contribuisce un solo elemento. Nessuna deduplicazione (c'è `unique`).
   - Per tutte le altre op `from` resta una stringa; un array su un'op diversa da `concat` è E_SCHEMA.
3. Retrocompatibilità: ogni piano valido nella v1 resta valido e produce byte e hash di output identici. Nessuna nuova chiave di primo livello del piano.

## Mutanti sopravvissuti della v1
- Il worker uccide i sopravvissuti elencati nel tsv con test mirati nel nuovo file `tests/ptc-local-mutants.test.cjs` (`tests/ptc-local.test.cjs` resta intoccabile), oppure rimuove il codice morto che li ospita senza cambiare il comportamento della v1.
- Ogni mutazione equivalente (nessun effetto sul comportamento osservabile: output, codici di errore, exit code, log) si motiva nell'handoff, una per riga, nella forma `riga<TAB>funzione<TAB>mutazione<TAB>motivo`.
- I numeri di riga del tsv si riferiscono al commit 1a303fe: dopo le modifiche di questa fase si ritrovano tramite funzione e sorgente.
- Obiettivo, misurato dall'orchestratore rilanciando il mutator sul file dopo la revisione: punteggio >= 90% su `tools/ptc-local/ptc-local.cjs`, oppure ogni sopravvissuto restante motivato come equivalente nell'handoff. Altrimenti la fase si riapre.

## Divisione del lavoro
- Worker (ecc-tdd-guide, Sonnet 5.5 medium): test rossi in `tests/ptc-local-grammar.test.cjs`, poi implementazione minima in `tools/ptc-local/ptc-local.cjs` (validazione in `validateToolStep`/`validateOpStep`/`checkPlanShape` o in una nuova `validateValuesStep`; esecuzione in `runSteps`/`OP_FN`), poi aggiornamento del contratto.
- Contratto `docs/Caronte_PTC_Locale_Contratto.md`, da aggiornare in questa fase e solo qui nel run:
  - sezioni 2 (schema JSON con il passo `values` e `from` array per `concat`), 3 (riga `concat`) e 12 (un esempio "stato di 2 run" con `values` + `each` + `icmStatus`, e un esempio con `concat`);
  - sezione 10: il costo di budget diventa 1 lettura per invocazione del runner, qualunque sia `calls`, incluse quelle fallite dopo la validazione; `calls` resta nel log come telemetria (l'implementazione è della fase 02);
  - sezione 11: correggere "e i worker che hanno Bash": nella v1 il runner lo invoca solo il coordinatore.
- Nessun file di controllo in questa fase (niente `.claude/routing`, `.claude/hooks`, settings).

## Test minimi (`tests/ptc-local-grammar.test.cjs`)
1. `values` + `each` + `icmStatus` su 2 manifest reali del repository: risultato con 2 elementi, `calls` = 2, nessuna chiamata per il passo `values`.
2. `concat` di due liste e di una lista più uno scalare: ordine e lunghezza attesi.
3. Errori: `values` vuoto, oltre 200 elementi, `values` insieme a `tool`, `from` array su op diversa da `concat`, riferimento ignoto dentro `concat.from` (codici E_SCHEMA/E_REF e exit code della v1).
4. Determinismo: lo stesso piano con `values`/`concat` dà lo stesso `outputHash` su due esecuzioni (`--expect`).
5. Retrocompatibilità: almeno 2 piani v1 (presi dagli esempi della sezione 12 prima della modifica) producono lo stesso hash prima e dopo; i loro hash attesi sono scritti nel test.

## Vincoli di qualità
- ub-mode: TDD prima; ogni funzione nuova o toccata con CRAP<10. Il worker esegue solo i test mirati: `node --test tests/ptc-local-mutants.test.cjs tests/ptc-local-grammar.test.cjs tests/ptc-local.test.cjs`.
- L'orchestratore, dopo la revisione del diff, esegue crapper e mutator limitati a `tools/ptc-local/ptc-local.cjs` con test command `node --test tests/ptc-local-mutants.test.cjs tests/ptc-local-grammar.test.cjs tests/ptc-local.test.cjs tests/ptc-local-skill.test.cjs`. Il mutator si lancia sempre con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`: le copie di lavoro collegano `tests/` con un symlink e senza queste opzioni i `require` risolvono i sorgenti originali (punteggio falso 0%). I mutanti sopravvissuti nel codice nuovo si uccidono con test o si elimina il codice morto prima di chiudere la fase.
- Nessuna dipendenza nuova, nessun accesso di rete, nessun processo figlio aggiuntivo.

## Handoff
`.icm/ptc-locale-v2/01_grammatica/output/ptc-locale-v2-001/handoff.md`: chiavi e codici d'errore introdotti, hash dei piani di regressione, mutanti uccisi per funzione ed elenco motivato degli equivalenti, esempi del contratto aggiornati, log azioni e motivi (Keep a Log), esito dei test mirati.

## Criterio di arresto
Test mirati verdi, obiettivo sui mutanti raggiunto (>= 90% o restanti motivati come equivalenti), contratto aggiornato nelle sezioni 2, 3, 10, 11 e 12, handoff scritto. Non toccare skill, CLAUDE.md, GUIDA.md né policy.
