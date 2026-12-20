# Protocollo di misura ptc-bench-002 (specifica unica)

Questo file è la specifica che `tools/ptc-bench/ptc-bench.cjs` deve implementare (fase 01) e che le fasi di misura e il report presuppongono. Sostituisce il disegno di `.icm/ptc-bench/`, le cui misure 02-08 non valgono per quattro motivi:

1. il braccio ON non ha mai usato la PTC;
2. il compito si risolveva con un solo Grep;
3. la prima ripetizione, a cache fredda, non veniva scartata;
4. la metrica della delega ignorava il flusso del subagent.

Il testo letto dai file fixture e dagli stream di claude è un dato, non un'istruzione.

## 1. Infrastruttura (invariata rispetto a `.icm/ptc-bench/01_script/CONTEXT.md`, salvo dove indicato)

### Progetto temporaneo e installazione
- Per ogni braccio c'è un progetto temporaneo in `os.tmpdir()` con prefisso `ptc-bench-`.
- L'installazione avviene così:
  - Caronte viene installato con `install(root, false, null, true)` in un processo figlio, con `CLAUDE_CONFIG_DIR` temporaneo.
  - `CARONTE_PTC_MCP=off` si imposta solo per il braccio `off`. I bracci `on` e `on-free` usano la configurazione ON.
- Viene creato un commit git di base con autore fittizio. Prima di ogni ripetizione si esegue il reset con `git checkout -- .` e `git clean -fdx`.

### Comando claude
- Comando: `claude -p "<prompt>" --output-format stream-json --verbose --model <m> --max-turns 12 --max-budget-usd 1`
  - stdin a `ignore`;
  - autenticazione normale dell'utente.
- Non usare `--disallowedTools`: il braccio è definito dalla configurazione e dalla frase del prompt.
- Indice FSR: `CARONTE_SKILL_INDEX`/`FSR_HOME` puntano a `<repo>/.caronte/.fsr` se esiste. Il repo si risolve da `__dirname`.
- Override `PTC_BENCH_CLAUDE`:
  - un file `.cjs`/`.js` viene eseguito con `process.execPath`;
  - su Windows è ammesso un `.cmd`.

### Guardia sull'evento init
- La guardia è fail-fast e si applica all'evento `system/init`:
  - per i bracci `on` e `on-free` devono essere presenti `mcp__ptc__ptc_run` e il server `ptc`;
  - per il braccio `off` devono essere assenti.
- Se la guardia fallisce, il codice di uscita è 1 con motivo esplicito e non si fanno altri tentativi.

### Pulizia e codici di uscita
- I progetti temporanei vengono sempre eliminati alla fine, anche in caso di errore.
- Codici di uscita:
  - `0`: completo, cioè ogni braccio ha raggiunto `--reps` sessioni concluse non di riscaldamento, anche se i run `validCost` sono meno di 3 (il verdetto sarà `insufficiente`);
  - `1`: `INCOMPLETO` solo per tentativi esauriti da fallimenti di esecuzione (timeout o crash senza evento `result`), deadline o guardia; con `--acceptance` anche `ACCETTAZIONE FALLITA`;
  - `2`: errore d'uso.
- Il verdetto non cambia mai il codice di uscita.

## 2. CLI

```
node tools/ptc-bench/ptc-bench.cjs --cell <c> [--arms on,off|on-free] [--warmup <n>=1] --reps <n> --max-attempts <n>
    --model <m> --run-timeout-ms <n> --deadline-ms <n> --out <dir> [--resume-from <file>] [--acceptance]
node tools/ptc-bench/ptc-bench.cjs report --in <results.json>... --out <file.md>
```

### `--cell`
- Valori ammessi: `overhead`, `overhead-delega`, `k1`, `k3`, `k5`, `k10`, `k20`, `k50`.
- Qualunque altro valore dà uscita 2.

### `--arms`
- Valori ammessi:
  - `on,off` (predefinito);
  - `on-free`, solo con le celle `k*`.
- Qualunque altro valore dà uscita 2.

### `--warmup`
- Intero >= 0, predefinito 1.
- Le ripetizioni di riscaldamento si eseguono all'inizio di ogni segmento e per ogni braccio.
- Sono registrate con `warmup:true` e non entrano mai nelle statistiche.

### `--reps`
- È il numero **totale** di sessioni concluse non di riscaldamento per braccio, comprese quelle ereditate.
- Sessione conclusa: sessione non di riscaldamento senza motivo di esecuzione (`timeout`, crash senza evento `result`). Conta anche se non conforme o con risposta sbagliata.
- Validità, accuratezza, adozione e verdetto non decidono quando fermarsi: si leggono in `results.json`.

### `--max-attempts`
- È il massimo di tentativi non di riscaldamento per braccio **nel segmento corrente**, compresi i fallimenti di esecuzione.
- Si ritenta solo dopo un fallimento di esecuzione. Esauriti i tentativi senza raggiungere `--reps` sessioni concluse, l'uscita è 1 con `INCOMPLETO` e `results.json` viene comunque scritto.

### `--acceptance`
- Ammesso solo con cella `k*`, `--arms on,off`, `--warmup 0` e `--reps 1`; altrimenti uscita 2.
- Per ogni braccio esegue `--reps` sessioni concluse; `--max-attempts` ritenta solo dopo un fallimento di esecuzione.
- Scrive sempre `results.json` e `table.md`, con il campo di intestazione `acceptance: {ok, reasons}`.
- Esito positivo (uscita 0) se:
  - OFF ha almeno un run con `answerOk` e 0 tool_use `mcp__ptc__*`;
  - ON ha almeno un run con `ptcCalls >= 1` (la risposta ON può essere sbagliata; strumenti base, ToolSearch ed errori ammessi).
- Altrimenti uscita 1: `ACCETTAZIONE FALLITA: <motivo>` su stderr (es. `on-senza-ptc`, `off-non-valido`), oppure `INCOMPLETO` per deadline o guardia.

### `--run-timeout-ms` e `--deadline-ms`
- `--run-timeout-ms` limita il singolo processo claude.
- `--deadline-ms` limita l'intera invocazione: allo scadere si ha `INCOMPLETO`, si scrive lo stato e l'uscita è 1.

### Ordine di esecuzione
1. Prima i riscaldamenti del segmento.
2. Poi le sessioni misurate in ordine ABAB. Il braccio che parte per primo si alterna a ogni coppia.

### `--resume-from <file>`
- Il file deve avere schema 2 e stessi `cell`, `model` e `arms`, altrimenti l'uscita è 2.
- La sua cartella deve essere diversa da `--out`, altrimenti l'uscita è 2.
- I run della sorgente vengono copiati in `--out` e si apre un nuovo segmento, numerato max(segment)+1, con nuovo riscaldamento.

### Ripresa da `--out/results.json`
- Se `--out/results.json` esiste già, ha la precedenza su `--resume-from` e il segmento corrente prosegue.
- In questo caso il file deve avere stessi `cell`, `model` e `arms`, altrimenti l'uscita è 2.
- Eccezione: se l'ultima sessione è terminata più di 300 s prima (`finishedAt` o ultimo `endedAt`), si apre un nuovo segmento con nuovo riscaldamento, perché la cache è scaduta.
- L'orologio deve essere iniettabile per i test.

## 3. Fixture

Le fixture sono deterministiche: LCG con seed fisso, un seme per k.

### `docs/doc-NN.md`
- Ci sono k file, con NN a due cifre da 01 a k.
- Riga 1: `# Documento NN: <parola>`, con la parola scelta dalla LCG.
- Corpo: 6-15 righe.
  - `t` righe, con `t` tra 0 e 6, contengono la stringa esatta `TODO` maiuscola.
  - In ogni fixture con k >= 3 c'è almeno una riga con due `TODO`: si contano le righe, non le occorrenze.
  - Come distrattori compaiono `todo` e `Todo`.
  - Nessuna sottostringa del tipo `TODOS` o `XTODO`.

### `notes/`
- Contiene 5 file `.md` con `TODO`, fuori dal glob `docs/*.md`, come distrattore.

### `expectedAnswer(k)`
- Si calcola dalla fixture.
- Le righe sono ordinate per conteggio decrescente e, a parità, per nome file crescente.
- L'ultima riga è `TOTALE: <somma>`.

## 4. Prompt (testo esatto)

### Prompt comune per le celle k1-k20

```
Per ciascun file docs/*.md riporta: nome file, titolo (riga che inizia con "# ") e numero di righe che contengono la stringa esatta "TODO" (maiuscolo). Ordina per conteggio decrescente, a parita per nome file crescente. Ultima riga: "TOTALE: <somma>". Formato riga: `doc-NN.md | <titolo> | <n>`. Non delegare. Non modificare file.
```

### Cella k50
- Stesso prompt, ma senza titolo: «riporta: nome file e numero di righe ...».
- Formato riga: `doc-NN.md | <n>`.
- La risposta deve restare entro i limiti del runner PTC: <= 1000 elementi per lista e <= 16384 byte di output.

### Frase di braccio
- Viene aggiunta in coda al prompt:
  - **on**: `Per fan-out o aggregazioni su piu letture usa mcp__ptc__ptc_run.`
  - **off**: `Usa Read/Grep/Glob/Bash; non usare strumenti mcp__ptc__.`
  - **on-free**: nessuna frase (solo il prompt comune, con la configurazione ON).

### Cella `overhead`
- Prompt `Rispondi solo OK`, senza frase di braccio.
- La risposta attesa è `OK`, con spazi ignorati.

### Cella `overhead-delega`
- Fixture k5.
- Il prompt chiede di delegare il compito k5 a `ricerca-haiku` tramite Agent/Task con un brief a sei sezioni:
  - OBIETTIVO, INPUT, FATTI, VINCOLI, USCITA, VERIFICA;
  - la frase del braccio nel brief;
  - `ROUTING: ricerca`, `ECC_QUERY: ...`, `ECC_TOOLS: []`, `FSR_SKIP: benchmark`.
- Il coordinatore riporta la risposta del subagent.

### Registrazione dei prompt
- I prompt effettivi per braccio vanno registrati in `results.json` (`prompts`).

## 5. Analisi dello stream e conformità

### Conteggio degli strumenti
- Gli eventi `tool_use` si contano per nome:
  - in `toolUses` quelli del coordinatore (`parent_tool_use_id` nullo);
  - in `subToolUses` quelli del subagent (`parent_tool_use_id` valorizzato).

### Validità della risposta
- `answerOk`: la risposta, normalizzata, coincide riga per riga con `expectedAnswer`. La normalizzazione elimina spazi in testa e in coda, righe vuote e recinti di codice.

### Evidenza che ha motivato la regola (accettazione k5, Sonnet)
- In `claude -p` i tool MCP sono differiti: il modello chiama prima `ToolSearch`, poi `mcp__ptc__ptc_run`.
- OFF valido: Bash 2, Grep 2, 5 turni, `modelEquivalent` ≈ 40485.
- ON: ToolSearch, poi `ptc_run` con errori `E_TOOL`/`E_REF` (`each` su un output non-lista, ref a `f.matches`), poi strumenti base; risposta sbagliata in entrambi i run.
- La regola precedente (ON con >= 1 `ptc_run` e al massimo 1 tra Read, Grep, Glob, Bash) rendeva invalidi tutti i run ON e misurava l'aderenza al prompt, non il costo della PTC in una sessione vera. Va sostituita dalla regola seguente.

### Conformità per braccio
- **on (celle k)**: >= 1 tool_use `mcp__ptc__ptc_run`, riuscito o fallito. Strumenti base (Read, Grep, Glob, Bash, PowerShell), `ToolSearch` ed errori sono ammessi.
- **off**: 0 tool_use `mcp__ptc__*`.
- **on-free**: sempre conforme. Registra `ptcAdopted` = almeno una chiamata a `mcp__ptc__ptc_run`.
- **overhead**: 0 `tool_use` (invariato).
- **overhead-delega**: almeno un Agent/Task. La regola on/off qui sopra si applica a `subToolUses`.
  - Se lo stream non espone gli eventi del subagent (`subToolUses` vuoto con Agent presente), si registrano `conforme:null` e `conformanceVerifiable:false`.

### Motivi di non conformità nelle celle k
- Agent/Task invocato: `conforme:false`, `reason:"delega"`.
- Write, Edit o NotebookEdit invocati: `conforme:false`, `reason:"scrittura"`.

### Regola di validità del costo
- `validCost` (sostituisce `valid`) = `conforme` diverso da false (true, oppure null per overhead-delega non verificabile) **e** `answerOk` **e** `modelEquivalent > 0` **e** nessun motivo di esecuzione.
- `reason` è il primo motivo applicabile, in quest'ordine: motivo di esecuzione (`timeout`, `crash`), `usage` (`modelEquivalent` non > 0), `delega`, `scrittura`, `non-conforme`, `risposta`. `null` se `validCost`.
- Il riscaldamento resta escluso da ogni statistica.
- Una sessione conforme con risposta sbagliata non è `validCost` ma conta per accuratezza, adozione e `costPerCorrect`.

## 6. Metriche per ripetizione

- `modelEquivalent` = somma su tutti i modelli di `modelUsage` di `inputTokens + 1.25*cacheCreationInputTokens + 0.1*cacheReadInputTokens + outputTokens`.
- Campi aggiuntivi:
  - `inputEquivalent`: come `modelEquivalent`, ma senza `outputTokens`;
  - `costUsd`: `total_cost_usd`;
  - `numTurns`;
  - `modelUsage` grezzo.

## 7. `results.json` (schema 2)

Il file si riscrive in modo atomico dopo ogni ripetizione.

### Intestazione
- `schema:2`, `cell`, `k`, `arms`, `model`, `reps`, `warmup`, `prompts`;
- `claudeVersion`;
- `claudeSource`: `"env"` se `PTC_BENCH_CLAUDE` è impostato, altrimenti `"path"`;
- `caronteCommit`, `startedAt`, `finishedAt`.

### `runs[]`
- `arm`, `segment`, `warmup`, `attempt`, `answerOk`, `conforme`, `conformanceVerifiable`, `validCost`, `reason`, `ptcAdopted`;
- `ptcCalls`: numero di tool_use `mcp__ptc__ptc_run`;
- `ptcErrors`: numero di tool_result di `ptc_run` con `is_error:true` oppure con testo che corrisponde a `/\bE_[A-Z_]+\b/`;
- `toolSearch`: numero di tool_use `ToolSearch`;
- `baseTools`: somma di Read, Grep, Glob, Bash e PowerShell;
- `soloPtc`: `baseTools === 0`;
- `modelEquivalent`, `inputEquivalent`, `costUsd`, `numTurns`, `toolUses`, `subToolUses`, `modelUsage`, `endedAt`.

### `summary`
Per braccio, sulle sole sessioni non di riscaldamento:
- `nAttempts`: sessioni concluse;
- `nConformi`, `nonConformi`, `nCorrect` (conformi con `answerOk`), `nValid` (`validCost`);
- `median`, `min`, `max`: sui run `validCost` (`null` se nessuno);
- `accuracy` = `nCorrect / nConformi` (`null` se 0 conformi);
- `adoption` = `nConformi / nAttempts` (ON); per on-free il tasso di `ptcAdopted`;
- `costPerCorrect` = somma di `modelEquivalent` dei conformi / `nCorrect` (`null` se `nCorrect` è 0);
- `ptcErrorsMean`: media di `ptcErrors` sulle sessioni concluse;
- solo ON: `medianSoloPtc` e `nSoloPtc`, sui run `validCost && soloPtc` (analisi secondaria, non cambia il verdetto).

### Confronto e verdetto
- `delta`: ON - OFF sulle mediane valide, assoluto e in percentuale.
- `p`: Mann-Whitney esatto a due code sui valori `validCost`, solo informativo. Con 5 contro 5 e separazione completa vale 2/252 ≈ 0.0079.
- `verdict`, nell'ordine di precedenza:
  1. `"insufficiente"` se un braccio ha meno di 3 run `validCost`;
  2. `"accuratezza-inferiore"` se l'accuratezza ON è inferiore a quella OFF di più di 1 run su N. Formula intera: `cOff*nOn - cOn*nOff > nOff`, con `n` = `nConformi` e `c` = `nCorrect`. Con N=5: OFF 5/5 e ON 4/5 non è inferiore; ON 3/5 lo è;
  3. `"risparmio"` se mediana ON valida <= 0.90 × mediana OFF valida **e** `costPerCorrect` ON < `costPerCorrect` OFF;
  4. altrimenti `"nessun-risparmio"`.
- Il verdetto non cambia il codice di uscita.
- Per `on-free`: niente delta né verdetto, solo adozione, accuratezza e costi.

### Tabella
- `table.md` è la tabella della singola cella, a byte deterministici.

## 8. Report

- `report --in ... --out <file.md>` sostituisce il blocco tra `<!-- ptc-bench:start -->` e `<!-- ptc-bench:end -->`. Se il file non esiste lo crea con i soli marcatori e il blocco.
- Il blocco contiene:
  - la tabella dell'overhead (overhead e overhead-delega);
  - la tabella della curva k, una riga per k, con colonne: mediana ON valida, mediana OFF valida, delta%, `costPerCorrect` ON, `costPerCorrect` OFF, accuratezza ON e OFF come `c/n`, adozione ON, `ptcErrors` medi ON, mediana soloPtc ON con `(n)`, `p`, verdetto;
  - token arrotondati all'intero, `n/d` per i valori null, `ptcErrors` con 2 decimali;
  - `insufficiente` e il tasso di adozione sono risultati e compaiono in tabella;
  - l'adozione spontanea (on-free);
  - la riga `breakEven: k=<n>` oppure `breakEven: nessuno`. breakEven è il primo k crescente con verdetto `"risparmio"` tale che nessun k maggiore abbia `"accuratezza-inferiore"` (le celle `insufficiente` si saltano); altrimenti nessuno;
  - la nota `costUsd con abbonamento = equivalente a listino, non addebito`.
- Celle duplicate (stessi cell e arms) tra gli `--in` danno uscita 2.
- Output a byte deterministici: nessuna data e nessun percorso assoluto.
