# Handoff fase 07_fsr

## Azioni e motivi
- recipes.cjs: scheda (card) per le 14 ricette, necessaria all'indice generato; campi `access:'read'` e `revision:1`.
- recipe-index.cjs: buildCards, indexVersion (sha256 canonico), resolveLocal/resolve, evaluate; costanti THRESHOLD 3, MARGIN 2.
- Fixture recipe-queries.json: 70 voci it/en, gruppi separati fra dev e test, tutte le 14 ricette coperte.
- Test tests/ptc-recipe-index.test.cjs; sezione 13.4 del contratto.

## Mappa test -> criterio
- C0/C1: catalogo e indice; C2: allowed; C3: soglia/margine; C4-C5: 5 esempi; T23: casi FSR con spy e timer iniettato; C6: fixture; C7: metriche (mini-fixture esatta, test set); C8: nessun child_process.

## Metriche
- Test set: falsi positivi 0 e precisione >= 4/5 (asserito dal test). Valori numerici dev/test e latenza non misurati da me (nessun comando eseguibile oltre il check): da leggere con evaluate.

## Check
- `delivery.cjs check 6279919d-af76-4c91-99db-e20f81bf30fb`: ok, 4 file exit 0. Ricevuta: .git/claude-routing-work/6279919d-af76-4c91-99db-e20f81bf30fb/test.json

## Mutanti
- Primo giro dell'orchestratore: 84/108 (77,8%), 24 sopravvissuti. Aggiunti 13 test `M ...` in tests/ptc-recipe-index.test.cjs (registri sintetici, deepStrictEqual esatti) e export di `cmpStr` e `hasPhrase` da recipe-index.cjs.
- Mirati: cmpStr (16: valori -1/0/1 e ordine abc/ab), canonical annidato (riga 36), promptText (47), hasPhrase vuota/intera/in coda (59, 60), negazione in coda/in mezzo con resto (121, 123), LINE_WORDS (132), unit per ciascuna condizione (136), unit_mismatch (154), soglia e bloccato (173, 174), risposta FSR non valida (210), timeoutMs undefined/0 (230), evaluate vuoto (237).
- Equivalenti motivati: riga 121 `<`->`<=` (con i+len==tokens.length, tokens[len] e' undefined e verbs.has(undefined) e' falso); riga 170 `second.score > 0` (`>=`, 0->1): con best >= 3 il gap con second 0 o 1 e' >= 2 (MARGIN), e un punteggio 1 non e' raggiungibile coi pesi 3/2/-3 in modo utile; resta ambiguita testata a gap 1, 2, 3.
- Mutator non rieseguito da me (hook): da rilanciare dall'orchestratore.

## Limiti noti
- Resolver lessicale, non semantico; esportazione verso FSR rinviata finche' FSR non accetta un nuovo tipo.
- Euristica del tool nativo per parole chiave.

## File di controllo
- Nessuno modificato.
